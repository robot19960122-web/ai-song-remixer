const eventName = /^[a-z][a-z0-9_]{1,39}$/;
const serverOnly = new Set(['purchase', 'refund', 'checkout_started', 'checkout_completed', 'checkout_error']);
const pages = /^\/(?:pricing|about|contact|terms|privacy|account)?\/?$/;
const json = (body, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
const newId = prefix => prefix + crypto.randomUUID().replaceAll('-', '').slice(0, 16);

async function insert(db, id, name, path, props) {
  await db.prepare('INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, NULL)')
    .bind(id, name, path, JSON.stringify(props), new Date().toISOString()).run();
}

export async function recordServerEvent(env, name, path, props) {
  try { await insert(env.DB, newId('evs_'), name, path, props); }
  catch { console.warn('site_event_write_failed', name); }
}

export async function receiveSiteEvent(request, env) {
  if (request.method !== 'POST') return json({ok: false}, 405);
  const origin = request.headers.get('Origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') return json({ok: false}, 403);
  const reader = request.body?.getReader();
  if (!reader) return json({ok: false}, 400);
  const decoder = new TextDecoder();
  let size = 0, text = '', event;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); return json({ok: false}, 413); }
      text += decoder.decode(value, {stream: true});
    }
    event = JSON.parse(text + decoder.decode());
  } catch { return json({ok: false}, 400); }
  if (typeof event?.name !== 'string' || !eventName.test(event.name) || serverOnly.has(event.name) || typeof event.path !== 'string' || !pages.test(event.path)) return json({ok: false}, 400);
  const path = event.path.replace(/\/$/, '') || '/';
  const props = {};
  // Only bounded, non-content values. No session identifiers in aggregate mode.
  for (const key of ['entrance', 'probe', 'test', 'value', 'ms', 'dur_s', 'kbps', 'count']) {
    const value = event.props?.[key];
    if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) props[key] = value;
  }
  for (const key of ['offer_id', 'variant', 'moment', 'plan_id', 'reason', 'source', 'format', 'remix_source', 'remix_variant', 'outcome', 'next', 'fmt', 'lane']) {
    const value = event.props?.[key];
    if (typeof value === 'string' && /^[a-z0-9][a-z0-9_.,:+-]{0,79}$/i.test(value)) props[key] = value;
  }
  const qaVisit = request.headers.get('x-shipsite-qa-visit');
  if (qaVisit || request.headers.has('x-shipsite-probe') || /bot\b|crawler|headless|playwright/i.test(request.headers.get('User-Agent') ?? '')) props.probe = 1;
  try {
    const window = Math.floor(Date.now() / 60000);
    const address = qaVisit && env.SHIPSITE_ENVIRONMENT === 'preview' ? qaVisit : request.headers.get('CF-Connecting-IP') ?? 'local';
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`site-events:${window}:${address}`));
    const visitor = 'events:' + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
    const limit = await env.DB.prepare('INSERT INTO contact_limits (visitor, window, count) VALUES (?, ?, 1) ON CONFLICT(visitor) DO UPDATE SET count = count + 1 WHERE count < 120')
      .bind(visitor, Math.floor(Date.now() / 900000)).run();
    if (!limit.meta.changes) return json({ok: false}, 429);
    // Use the contact limiter's existing window schema without storing an IP.
    if (limit.meta.changes && Math.random() < 0.01) await env.DB.prepare('DELETE FROM contact_limits WHERE window < ?').bind(Math.floor(Date.now() / 900000)).run();
    await insert(env.DB, newId('evt_'), event.name, path, props);
    return json({ok: true}, 201);
  } catch { return json({ok: false}, 503); }
}

export async function recentResults(request, env) {
  if (request.method !== 'GET') return json({ok: false}, 405);
  try {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const result = await env.DB.prepare(`SELECT COUNT(*) AS count FROM shipsite_events
      WHERE name = 'remix_export_success' AND path = '/' AND occurred_at >= ?
        AND json_extract(props, '$.remix_source') = 'upload'
        AND COALESCE(json_extract(props, '$.probe'), 0) = 0`).bind(since).first();
    return json({count: result.count});
  } catch { return json({ok: false}, 503); }
}
