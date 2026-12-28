import {checkoutChoices, oneTimeChoices} from '../lib/remix-plans.mjs';

const now = () => Math.floor(Date.now()/1000);
const objectId = value => typeof value === 'string' ? value : value?.id;
const available = `c.credits - (SELECT COUNT(*) FROM remix_wav_exports e
  WHERE e.credit_session = c.session_id AND (e.state='committed' OR (e.state='reserved' AND e.expires_at > ?)))`;

// Stripe can deliver a reversal before the paid event. Persist a distinct,
// non-Stripe event key as a tombstone even when no receipt exists yet.
const reversalKey = intent => 'credit-reversal:'+intent;
export async function revokeCredits(db, intent) {
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO remix_stripe_events (event_id,processed_at) VALUES (?,?)')
      .bind(reversalKey(intent),now()),
    db.prepare('UPDATE remix_export_credits SET revoked=1 WHERE payment_intent=?').bind(intent),
  ]);
}

export async function singleRemaining(db, sub) {
  const row = await db.prepare(`SELECT COALESCE(SUM(MAX(0, ${available})), 0) AS n
    FROM remix_export_credits c JOIN remix_billing_accounts b USING(google_sub)
    WHERE c.google_sub=? AND c.revoked=0 AND b.risk_hold=0`).bind(now(),sub).first();
  return row.n;
}

// Capacity check and reservation are one SQLite write. A pack always keeps
// its original payment reference so a single refund revokes every unused use.
export async function reserveSingle(db, sub, id, format='wav') {
  if (!['wav','mp3'].includes(format)) return false;
  const time = now();
  await db.prepare(`INSERT OR IGNORE INTO remix_wav_exports
    (export_id,google_sub,window_start,expires_at,state,credit_session,format)
    SELECT ?,c.google_sub,0,?,'reserved',c.session_id,?
    FROM remix_export_credits c JOIN remix_billing_accounts b USING(google_sub)
    WHERE c.google_sub=? AND c.revoked=0 AND b.risk_hold=0 AND ${available} > 0
    ORDER BY c.created_at,c.session_id LIMIT 1`).bind(id,time+300,format,sub,time).run();
  return !!await db.prepare(`SELECT e.export_id FROM remix_wav_exports e
    JOIN remix_export_credits c ON e.credit_session=c.session_id AND e.google_sub=c.google_sub
    JOIN remix_billing_accounts b ON b.google_sub=c.google_sub
    WHERE e.export_id=? AND e.google_sub=? AND e.format=? AND e.state='reserved'
    AND e.expires_at>? AND c.revoked=0 AND b.risk_hold=0`).bind(id,sub,format,time).first();
}

export async function settleSingle(db, sub, id, commit, onUse, format='wav') {
  if (commit) {
    const committed=await db.prepare(`UPDATE remix_wav_exports SET state='committed'
      WHERE export_id=? AND google_sub=? AND format=? AND state='reserved' AND expires_at>?
      AND EXISTS(SELECT 1 FROM remix_export_credits c JOIN remix_billing_accounts b USING(google_sub)
        WHERE c.session_id=remix_wav_exports.credit_session AND c.google_sub=? AND c.revoked=0 AND b.risk_hold=0)
      RETURNING credit_session`).bind(id,sub,format,now(),sub).first();
    if (committed?.credit_session) await onUse?.('single:'+committed.credit_session);
  } else {
    await db.prepare(`UPDATE remix_wav_exports SET state='released' WHERE export_id=? AND google_sub=?
      AND format=? AND state='reserved' AND credit_session IS NOT NULL`).bind(id,sub,format).run();
  }
  return (await db.prepare(`SELECT state FROM remix_wav_exports WHERE export_id=? AND google_sub=?
    AND format=? AND credit_session IS NOT NULL`).bind(id,sub,format).first())?.state === (commit?'committed':'released');
}

// Only called from a signature-checked webhook. Browser returns never grant credits.
export async function fulfillSingle(db, stripe, config, sessionId) {
  const session = await stripe.checkout.sessions.retrieve(sessionId,{expand:['line_items']});
  const item = session.line_items?.data?.[0];
  const customer=objectId(session.customer), pi=objectId(session.payment_intent);
  if (!customer || !pi || session.id!==sessionId || session.mode!=='payment' || session.status!=='complete'
      || session.payment_status!=='paid' || session.livemode!==config.livemode || session.currency!=='usd'
      || session.line_items?.has_more || session.line_items?.data?.length!==1 || item?.quantity!==1) return false;
  const billing=await db.prepare('SELECT google_sub FROM remix_billing_accounts WHERE customer_id=?').bind(customer).first();
  if (!billing) return false;
  const sub=billing.google_sub;
  // Historical single-WAV sessions used a configured fixed price. New
  // purchases use inline prices and must match the locally created order.
  const legacy=!!config.singlePrice && item.price?.id===config.singlePrice;
  const choice=legacy?'single':session.metadata?.remix_offer;
  if (!oneTimeChoices.includes(choice)) return false;
  const spec=checkoutChoices[choice];
  if (session.amount_subtotal!==spec.amount || (session.total_details?.amount_discount??0)!==0
      || (session.amount_total!=null && session.amount_total<spec.amount)) return false;
  if (!legacy && (session.metadata?.catalog!=='remix_exports_v1' || !session.client_reference_id
    || item.price?.type!=='one_time' || item.price.currency!=='usd' || item.price.unit_amount!==spec.amount
    || item.price.livemode!==config.livemode || item.currency!=='usd' || item.amount_subtotal!==spec.amount
    || session.total_details?.amount_discount!==0 || !(session.amount_total>=spec.amount))) return false;

  const receipt=()=>db.prepare(`SELECT session_id,payment_intent FROM remix_export_credits
    WHERE session_id=? AND payment_intent=? AND google_sub=? AND credits=?`)
    .bind(session.id,pi,sub,spec.exports).first();
  // Match the server-generated attempt even if the create response was lost.
  // After the first successful grant the checkout slot may have been removed.
  if (!legacy && !await receipt()) {
    const slot=await db.prepare(`SELECT attempt FROM remix_checkout WHERE google_sub=? AND choice=?
      AND attempt=? AND (stripe_id IS NULL OR stripe_id=?)`).bind(sub,choice,session.client_reference_id,session.id).first();
    if (!slot && !await receipt()) return false;
  }
  await db.prepare(`INSERT OR IGNORE INTO remix_export_credits(session_id,google_sub,payment_intent,created_at,credits,revoked)
    VALUES(?,?,?,?,?,EXISTS(SELECT 1 FROM remix_stripe_events WHERE event_id=?))`)
    .bind(session.id,sub,pi,now(),spec.exports,reversalKey(pi)).run();
  const order=await receipt();
  if (!order) return false;
  if (!legacy) await db.prepare('DELETE FROM remix_checkout WHERE attempt=? AND google_sub=? AND choice=?')
    .bind(session.client_reference_id,sub,choice).run();
  return {...order,choice};
}
