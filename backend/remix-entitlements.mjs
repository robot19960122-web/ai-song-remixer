import {singleRemaining,reserveSingle,settleSingle} from './single-export.mjs';
import {freeVersions, paidPlans} from '../lib/remix-plans.mjs';

const nowSeconds = () => Math.floor(Date.now() / 1000);
const active = 'eligible = 1 AND risk_hold = 0 AND paid_until > ?';

export function quotaWindow(anchor, now) {
  const start = new Date(anchor * 1000);
  const current = new Date(now * 1000);
  function boundary(offset) {
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth() + offset;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Date.UTC(year, month, Math.min(start.getUTCDate(), lastDay), start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds()) / 1000;
  }
  const candidate = boundary(0);
  return candidate > now
    ? {start: Math.max(anchor, boundary(-1)), resets: candidate}
    : {start: Math.max(anchor, candidate), resets: boundary(1)};
}

async function paidState(db, sub, now) {
  const row = await db.prepare(`SELECT plan, cycle_anchor, revision, subscription_id FROM remix_billing_accounts WHERE google_sub = ? AND ${active}`).bind(sub, now).first();
  const limits = paidPlans[row?.plan];
  if (!limits || !row.cycle_anchor || row.cycle_anchor > now) return null;
  return {...row, limits, window:quotaWindow(row.cycle_anchor, now)};
}

export async function getRemixAccess(db, sub) {
  const now = nowSeconds();
  const state = await paidState(db, sub, now);
  const credits=await singleRemaining(db,sub);
  if (!state) return {plan:'free', wavRemaining:credits,singleCredits:credits,subscriptionWavRemaining:0, presets:[], resetAt:null, versionLimit:freeVersions, batchExport:false};
  const [usage, presets] = await db.batch([
    db.prepare("SELECT count(*) AS used FROM remix_wav_exports WHERE google_sub = ? AND window_start = ? AND (state = 'committed' OR (state = 'reserved' AND expires_at > ?))").bind(sub,state.window.start,now),
    db.prepare('SELECT name, direction, tempo, dynamics, volume, style, reverb, bass, keep_pitch AS keepPitch FROM remix_presets WHERE google_sub = ? ORDER BY name').bind(sub),
  ]);
  return {plan:state.plan, wavRemaining:Math.max(0,state.limits.wav-usage.results[0].used)+credits,singleCredits:credits,subscriptionWavRemaining:Math.max(0,state.limits.wav-usage.results[0].used), presets:presets.results.map(p=>({...p,keepPitch:p.keepPitch==null?p.style!=='nightcore':Boolean(p.keepPitch)})), resetAt:state.window.resets, versionLimit:state.limits.versions, batchExport:state.limits.batch};
}

export async function reserveWav(db, sub, id) {
  const now = nowSeconds();
  const state = await paidState(db,sub,now);
  if (!state) return await reserveSingle(db,sub,id);
  await db.prepare(`INSERT OR IGNORE INTO remix_wav_exports (export_id, google_sub, window_start, expires_at, state)
    SELECT ?, google_sub, ?, ?, 'reserved' FROM remix_billing_accounts
    WHERE google_sub = ? AND revision = ? AND ${active}
      AND (SELECT count(*) FROM remix_wav_exports WHERE google_sub = ? AND window_start = ?
        AND (state = 'committed' OR (state = 'reserved' AND expires_at > ?))) < ?`)
    .bind(id,state.window.start,now+300,sub,state.revision,now,sub,state.window.start,now,state.limits.wav).run();
  const row = await db.prepare(`SELECT e.export_id FROM remix_wav_exports e JOIN remix_billing_accounts b USING (google_sub)
    WHERE e.export_id = ? AND e.google_sub = ? AND e.window_start = ? AND e.state = 'reserved' AND e.expires_at > ? AND ${active}`)
    .bind(id,sub,state.window.start,now,now).first();
  return Boolean(row) || await reserveSingle(db,sub,id);
}

const subscriptionRef = subscription => subscription ? 'subscription:'+subscription : null;

export async function settleWav(db,sub,id,commit,onUse) {
  const now = nowSeconds();
  const credit = await db.prepare('SELECT credit_session,format FROM remix_wav_exports WHERE export_id=? AND google_sub=?').bind(id,sub).first();
  if(credit?.format !== 'wav')return false;
  if(credit.credit_session)return settleSingle(db,sub,id,commit,onUse);
  if (commit) {
    const committed=await db.prepare(`UPDATE remix_wav_exports SET state = 'committed' WHERE export_id = ? AND google_sub = ?
      AND state = 'reserved' AND expires_at > ?
      AND EXISTS (SELECT 1 FROM remix_billing_accounts b WHERE b.google_sub = remix_wav_exports.google_sub AND ${active})
      RETURNING (SELECT subscription_id FROM remix_billing_accounts WHERE google_sub=?) AS subscription_id`)
      .bind(id,sub,now,now,sub).first();
    if (committed) await onUse?.(subscriptionRef(committed.subscription_id));
  } else {
    await db.prepare("UPDATE remix_wav_exports SET state = 'released' WHERE export_id = ? AND google_sub = ? AND state = 'reserved'").bind(id,sub).run();
  }
  const row = await db.prepare('SELECT state FROM remix_wav_exports WHERE export_id = ? AND google_sub = ?').bind(id,sub).first();
  return row?.state === (commit ? 'committed' : 'released');
}

// Batch IDs use a separate namespace from single-download IDs. Each ZIP's
// WAV files reserve and commit their quota together, or none are committed.
export async function settleWavBatch(db, sub, id, count, action, onUse) {
  if (!Number.isInteger(count) || count < 2 || count > paidPlans.studio.versions) return false;
  const ids = JSON.stringify(Array.from({length:count}, (_, index) => `${id}:${count}:${index}`));
  const wanted = 'SELECT value FROM json_each(?)';
  const now = nowSeconds();
  if (action === 'release') {
    await db.prepare(`UPDATE remix_wav_exports SET state = 'released'
      WHERE google_sub = ? AND state = 'reserved' AND export_id IN (${wanted})`).bind(sub,ids).run();
    return true;
  }

  // A retry after a lost commit response can recover even if access ended.
  const committed = await db.prepare(`SELECT count(*) AS total FROM remix_wav_exports
    WHERE google_sub = ? AND state = 'committed' AND export_id IN (${wanted})`).bind(sub,ids).first();
  if (committed.total === count) return true;
  const state = await paidState(db,sub,now);
  if (!state?.limits.batch) return false;

  if (action === 'reserve') {
    await db.prepare(`WITH wanted(id) AS (${wanted})
      INSERT INTO remix_wav_exports (export_id, google_sub, window_start, expires_at, state)
      SELECT wanted.id, b.google_sub, ?, ?, 'reserved' FROM wanted CROSS JOIN remix_billing_accounts b
      WHERE b.google_sub = ? AND revision = ? AND ${active}
        AND NOT EXISTS (SELECT 1 FROM remix_wav_exports WHERE export_id IN (SELECT id FROM wanted))
        AND (SELECT count(*) FROM remix_wav_exports WHERE google_sub = ? AND window_start = ?
          AND (state = 'committed' OR (state = 'reserved' AND expires_at > ?))) + ? <= ?`)
      .bind(ids,state.window.start,now+300,sub,state.revision,now,sub,state.window.start,now,count,state.limits.wav).run();
  } else if (action === 'commit') {
    const update=await db.prepare(`WITH wanted(id) AS (${wanted}), allowed AS MATERIALIZED (
        SELECT count(*) AS total FROM remix_wav_exports
        WHERE google_sub = ? AND window_start = ? AND state = 'reserved' AND expires_at > ?
          AND export_id IN (SELECT id FROM wanted)
      )
      UPDATE remix_wav_exports SET state = 'committed'
      WHERE google_sub = ? AND window_start = ? AND state = 'reserved' AND expires_at > ?
        AND export_id IN (SELECT id FROM wanted) AND (SELECT total FROM allowed) = ?
        AND EXISTS (SELECT 1 FROM remix_billing_accounts WHERE google_sub = ? AND revision = ? AND ${active})`)
      .bind(ids,sub,state.window.start,now,sub,state.window.start,now,count,sub,state.revision,now).run();
    if (update.meta.changes === count) await onUse?.(subscriptionRef(state.subscription_id));
  } else return false;

  const result = await db.prepare(`SELECT
      count(CASE WHEN state = 'committed' THEN 1 END) AS committed,
      count(CASE WHEN state = 'reserved' AND expires_at > ? THEN 1 END) AS reserved
    FROM remix_wav_exports WHERE google_sub = ? AND window_start = ? AND export_id IN (${wanted})`)
    .bind(now,sub,state.window.start,ids).first();
  return result.committed === count || (action === 'reserve' && result.reserved === count);
}

export function parsePreset(input) {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 40 || /[\x00-\x1f\x7f]/.test(name)) return null;
  const {direction,tempo,dynamics,volume=100,style='classic',reverb=0,bass=0,keepPitch=style!=='nightcore'} = input;
  if (!['punch','warm','clear'].includes(direction) || !Number.isInteger(tempo) || tempo < 50 || tempo > 200
      || !Number.isInteger(dynamics) || dynamics < 0 || dynamics > 100
      || !Number.isInteger(volume) || volume < 0 || volume > 150
      || !['classic','slowed-reverb','nightcore'].includes(style)
      || !Number.isInteger(bass) || bass < -12 || bass > 12 || typeof keepPitch!=='boolean'
      || !Number.isInteger(reverb) || reverb < 0 || reverb > 100) return null;
  return {name,direction,tempo,dynamics,volume,style,reverb,bass,keepPitch};
}

export async function savePreset(db,sub,preset,onUse) {
  const now = nowSeconds();
  const state = await paidState(db,sub,now);
  if (!state) return false;
  const {name,direction,tempo,dynamics,volume=100,style='classic',reverb=0,bass=0,keepPitch=style!=='nightcore'} = preset;
  const result = await db.prepare(`INSERT INTO remix_presets (google_sub,name,direction,tempo,dynamics,volume,style,reverb,bass,keep_pitch)
    SELECT google_sub,?,?,?,?,?,?,?,?,? FROM remix_billing_accounts WHERE google_sub = ? AND revision = ? AND ${active}
      AND ((SELECT count(*) FROM remix_presets WHERE google_sub = ?) < ?
        OR EXISTS (SELECT 1 FROM remix_presets WHERE google_sub = ? AND name = ?))
    ON CONFLICT(google_sub,name) DO UPDATE SET direction = excluded.direction, tempo = excluded.tempo, dynamics = excluded.dynamics, volume = excluded.volume, style = excluded.style, reverb = excluded.reverb, bass = excluded.bass, keep_pitch = excluded.keep_pitch`)
    .bind(name,direction,tempo,dynamics,volume,style,reverb,bass,Number(keepPitch),sub,state.revision,now,sub,state.limits.presets,sub,name).run();
  if (result.meta.changes > 0) await onUse?.(subscriptionRef(state.subscription_id));
  return result.meta.changes > 0;
}
