const now=()=>Math.floor(Date.now()/1000);
export async function singleRemaining(db,sub){const row=await db.prepare(`SELECT COUNT(*) AS n FROM remix_export_credits c JOIN remix_billing_accounts b USING(google_sub)
 WHERE c.google_sub=? AND c.revoked=0 AND b.risk_hold=0 AND NOT EXISTS(SELECT 1 FROM remix_wav_exports e WHERE e.credit_session=c.session_id
 AND (e.state='committed' OR (e.state='reserved' AND e.expires_at>?)))`).bind(sub,now()).first();return row.n;}
export async function reserveSingle(db,sub,id){const time=now();await db.prepare(`INSERT OR IGNORE INTO remix_wav_exports(export_id,google_sub,window_start,expires_at,state,credit_session)
 SELECT ?,c.google_sub,0,?,'reserved',c.session_id FROM remix_export_credits c JOIN remix_billing_accounts b USING(google_sub)
 WHERE c.google_sub=? AND c.revoked=0 AND b.risk_hold=0 AND NOT EXISTS(SELECT 1 FROM remix_wav_exports e WHERE e.credit_session=c.session_id
 AND (e.state='committed' OR(e.state='reserved' AND e.expires_at>?))) ORDER BY c.created_at,c.session_id LIMIT 1`).bind(id,time+300,sub,time).run();
 return !!await db.prepare(`SELECT export_id FROM remix_wav_exports WHERE export_id=? AND google_sub=? AND credit_session IS NOT NULL AND state='reserved' AND expires_at>?`).bind(id,sub,time).first();}
export async function settleSingle(db,sub,id,commit,onUse){if(commit){const committed=await db.prepare(`UPDATE remix_wav_exports SET state='committed' WHERE export_id=? AND google_sub=? AND state='reserved' AND expires_at>?
 AND EXISTS(SELECT 1 FROM remix_export_credits c JOIN remix_billing_accounts b USING(google_sub) WHERE c.session_id=remix_wav_exports.credit_session AND c.google_sub=? AND c.revoked=0 AND b.risk_hold=0)
 RETURNING credit_session`).bind(id,sub,now(),sub).first();
 if(committed?.credit_session)await onUse?.('single:'+committed.credit_session);}
 else await db.prepare("UPDATE remix_wav_exports SET state='released' WHERE export_id=? AND google_sub=? AND state='reserved' AND credit_session IS NOT NULL").bind(id,sub).run();
 return (await db.prepare('SELECT state FROM remix_wav_exports WHERE export_id=? AND google_sub=? AND credit_session IS NOT NULL').bind(id,sub).first())?.state===(commit?'committed':'released');}
export async function fulfillSingle(db,stripe,config,sessionId){const session=await stripe.checkout.sessions.retrieve(sessionId,{expand:['line_items']});
 if(session.id!==sessionId||session.mode!=='payment'||session.status!=='complete'||session.payment_status!=='paid'||session.livemode!==config.livemode||session.currency!=='usd'||session.amount_subtotal!==499||session.line_items?.has_more || session.line_items?.data?.length!==1||session.line_items.data[0].price?.id!==config.singlePrice||session.line_items.data[0].quantity!==1)return false;
 const customer=typeof session.customer==='string'?session.customer:session.customer?.id;
 const billing=await db.prepare('SELECT google_sub FROM remix_billing_accounts WHERE customer_id=?').bind(customer).first();
 const pi=typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent?.id;if(!billing||!pi)return false;
 await db.prepare('INSERT OR IGNORE INTO remix_export_credits(session_id,google_sub,payment_intent,created_at) VALUES(?,?,?,?)').bind(session.id,billing.google_sub,pi,now()).run();
 return await db.prepare('SELECT session_id,payment_intent FROM remix_export_credits WHERE payment_intent=? AND google_sub=?').bind(pi,billing.google_sub).first() ?? false;}
