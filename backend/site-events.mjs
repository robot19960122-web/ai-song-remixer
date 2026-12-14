const route = '/api/_site/events';
const maxBytes = 4096;
const limits = new Map();
const publicProps = {
  source: /^(file|sample|upload|example)$/,
  tool: /^[a-z][a-z0-9_-]{0,63}$/,
  format: /^(mp3|wav)$/,
  plan: /^(free|plus|studio|plus_monthly|plus_yearly|studio_monthly|studio_yearly)$/,
  stage: /^(decode|preview|export)$/,
  variant: /^(a|b|original|remix)$/i,
  where: /^(tool|pricing|download|home|header|footer)$/,
  moment: /^(download|export|tool|pricing|header|footer)$/,
  offer_id: /^[a-z][a-z0-9_-]{0,63}$/,
  probe: [1, true],
};

function limited(request) {
  const visitor = request.headers.get('cf-connecting-ip') || 'local';
  const now = Date.now();
  const entry = limits.get(visitor);
  if (entry && now < entry.until) return ++entry.count > 120;
  if (limits.size >= 4096) {
    for (const [key, value] of limits) if (value.until <= now) limits.delete(key);
    if (limits.size >= 4096) return true;
  }
  limits.set(visitor, { until: now + 60_000, count: 1 });
  return false;
}

function answer(status, headers) {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

// All event writes use the same schema; only trusted callers may pass an order key.
export async function writeSiteEvent(db, name, path, props, orderKey) {
  const key = orderKey
    ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(orderKey))), byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 16)
    : crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  await db.prepare('INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
    .bind(`evt_${key}`, name, path, JSON.stringify(props), new Date().toISOString(), '').run();
}

export async function receiveSiteEvent(request, env) {
  if (request.method !== 'POST') return answer(405, { Allow: 'POST' });
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') return answer(403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return answer(415);
  if (Number(request.headers.get('content-length')) > maxBytes) return answer(413);
  if (limited(request)) return answer(429, { 'Retry-After': '60' });

  let event;
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let body = '', size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.byteLength) > maxBytes) { await reader.cancel(); return answer(413); }
      body += decoder.decode(value, { stream: true });
    }
    event = JSON.parse(body + decoder.decode());
  } catch { return answer(400); }
  if (!event || typeof event.name !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(event.name)
    || /^(purchase|refund|checkout_started)$/.test(event.name)
    || typeof event.path !== 'string' || !/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(event.path)
    || event.path.length > 180 || event.path === route
    || (event.props != null && (typeof event.props !== 'object' || Array.isArray(event.props)))) return answer(400);

  // The approved mode is aggregate. Never persist the submitted sid, query or arbitrary props.
  const props = {};
  for (const [field, rule] of Object.entries(publicProps)) {
    const value = event.props?.[field];
    if (Array.isArray(rule) ? rule.includes(value) : typeof value === 'string' && rule.test(value)) props[field] = value;
  }
  if (!env.DB) return answer(503);
  try {
    await writeSiteEvent(env.DB, event.name, event.path, props);
    return answer(204);
  } catch (error) {
    console.error('Site event could not be stored', error);
    return answer(503);
  }
}

// Count successful first previews of visitor files, not demo plays or QA probes.
export async function recentRemixResults(request, env) {
  const headers = {'Cache-Control': 'no-store'};
  if (request.method !== 'GET') return answer(405, {Allow: 'GET'});
  if (!env.DB) return answer(503);
  const now = Date.now();
  try {
    const row = await env.DB.prepare(`SELECT COUNT(*) AS count FROM shipsite_events
      WHERE name = 'task_complete' AND path = '/' AND occurred_at >= ? AND occurred_at <= ?
      AND json_extract(props, '$.tool') = 'remix' AND json_extract(props, '$.source') = 'file'
      AND json_extract(props, '$.probe') IS NULL`)
      .bind(new Date(now - 7 * 86400000).toISOString(), new Date(now).toISOString()).first();
    return Response.json({count: Number(row.count)}, {headers});
  } catch (error) {
    console.error('Recent remix results could not be read', error);
    return answer(503);
  }
}
