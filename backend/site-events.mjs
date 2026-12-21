const route = '/api/_site/events';
const maxBytes = 4096;
const limits = new Map();
const visitName = 'site_visit';
const visitIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function siteRequestIsProbe(request, env) {
  const url = new URL(request.url);
  return env.SHIPSITE_ENVIRONMENT !== 'production' || url.origin !== env.NEXT_PUBLIC_SITE_URL
    || request.headers.has('x-shipsite-qa-visit') || url.searchParams.get('shipsite_qa') === '1';
}

// Checkout attempts are random, scoped to one journey, and not a visitor or order ID.
const checkoutNames = new Set(['checkout_click', 'checkout_login_required', 'checkout_error', 'checkout_redirect']);
export const validCheckoutAttempt = value => typeof value === 'string' && visitIdPattern.test(value);
export const checkoutMetricPlan = choice => ({plus_month:'plus_monthly',plus_year:'plus_yearly',studio_month:'studio_monthly',studio_year:'studio_yearly',single:'single'})[choice];

export async function recordCheckoutEvent(db, name, path, props, attempt) {
  if (!checkoutNames.has(name) || !validCheckoutAttempt(attempt)) return;
  await writeSiteEvent(db, name, path, props, `checkout:${props.probe ? 'qa' : 'real'}:${name}:${attempt}`);
}

// This function is also embedded in the document bootstrap. Keep it self-contained.
export function installCheckoutMeasurement(w, probe) {
  const mayReport = () => w.__shipsiteMeasurementAllowed?.() === true;
  const legacy = new WeakMap();
  function report(name, attempt, plan) {
    if (!attempt || !mayReport()) return;
    const path = w.location.pathname || '/';
    const body = JSON.stringify({name, path, event_id:attempt, props:{plan, ...(probe ? {probe:1} : {})}});
    return (async () => {
      for (let i = 0; i < 2 && mayReport(); i++) {
        try {
          const response = await w.fetch('/api/_site/events', {method:'POST', credentials:'omit', keepalive:true,
            headers:{'Content-Type':'application/json', ...(probe ? {'x-shipsite-qa-visit':'browser'} : {})}, body});
          void response.body?.cancel().catch(() => {});
          if (response.status < 500) return;
        } catch { /* A lost response may already have committed the event. */ }
        if (i === 0) await new Promise(resolve => w.setTimeout(resolve,500));
      }
    })();
  }
  function begin(plan, previous) {
    if (!mayReport()) return '';
    if (previous) return previous;
    const attempt = w.crypto?.randomUUID?.() || '';
    void report('checkout_click',attempt,plan);
    return attempt;
  }
  function linkPressed(event) {
    if (!event.isTrusted || (event.type === 'auxclick' ? event.button !== 1 : event.button !== 0)) return;
    const link = event.target?.closest?.('a[href]');
    if (!link || link.hasAttribute('data-remix-native-checkout') || link.closest('[disabled],[aria-disabled=true]')) return;
    const url = new URL(link.href,w.location.href);
    if (url.origin !== w.location.origin || url.pathname !== '/api/pay/checkout') return;
    const plan = ({plus:'plus_monthly',studio:'studio_monthly','plus-annual':'plus_yearly','studio-annual':'studio_yearly'})[url.searchParams.get('plan')];
    if (typeof plan !== 'string') return;
    const last = legacy.get(link);
    const previous = event.detail > 1 && last?.plan === plan && event.timeStamp - last.at < 750 ? last.attempt : '';
    const attempt = begin(plan,previous);
    legacy.set(link,{plan,attempt,at:event.timeStamp});
    if (attempt) url.searchParams.set('checkout_attempt',attempt);
    if (probe) url.searchParams.set('shipsite_qa','1');
    if (!attempt && !probe) return;
    link.href = url.href;
    w.setTimeout(() => {
      const current = new URL(link.href,w.location.href);
      if (current.origin !== url.origin || current.pathname !== url.pathname || current.searchParams.get('plan') !== url.searchParams.get('plan')) return;
      if (attempt && current.searchParams.get('checkout_attempt') === attempt) current.searchParams.delete('checkout_attempt');
      if (probe && current.searchParams.get('shipsite_qa') === '1') current.searchParams.delete('shipsite_qa');
      link.href = current.href;
    },0);
  }
  w.document.addEventListener('click',linkPressed,true);
  w.document.addEventListener('auxclick',linkPressed,true);
  return {probe,begin,report};
}

// Inserted by the Worker ahead of app scripts. No third-party code or visitor identifiers.
export const siteMeasurementBootstrap = `(() => {
  // Wrangler keep_names decorates stringified functions with this helper.
  const __name = (target) => target;
  const path = location.pathname || '/';
  const probe = document.currentScript.getAttribute('data-probe') !== '0'
    || navigatorIsAutomated() || new URL(location.href).searchParams.get('shipsite_qa') === '1'
    || rememberedProbe();
  let referrerHost = '';
  try { if (document.referrer) referrerHost = new URL(document.referrer).hostname; } catch {}
  const navigation = window.performance?.getEntriesByType?.('navigation')?.[0];
  window.__shipsiteVisitContext = { probe, path, entrance: referrerHost !== location.hostname && navigation?.type !== 'reload' };
  window.__shipsiteCheckout = (${installCheckoutMeasurement.toString()})(window, probe);
  if (!probe) return;
  try { window.sessionStorage.setItem('shipsite_qa', '1'); } catch {}

  // The build-owned measurement kit and older first-party helpers use this
  // collector too. Stamp both transports before they can send their first event.
  const collect = '/api/_site/events';
  function collectorUrl(input) {
    try {
      const url = new URL(input?.url ?? input, location.href);
      if (url.origin === location.origin && url.pathname === collect) return url;
    } catch {}
    return null;
  }
  const fetch = window.fetch;
  window.fetch = function (input, init) {
    if (!collectorUrl(input)) return fetch.call(window, input, init);
    const headers = new Headers(init?.headers ?? input?.headers);
    headers.set('x-shipsite-qa-visit', 'browser');
    return fetch.call(window, input, { ...init, headers });
  };
  const beacon = window.navigator.sendBeacon;
  if (typeof beacon === 'function') window.navigator.sendBeacon = function (input, data) {
    const url = collectorUrl(input);
    if (!url) return beacon.call(window.navigator, input, data);
    url.searchParams.set('shipsite_qa', '1');
    return beacon.call(window.navigator, url.href, data);
  };
  function navigatorIsAutomated() { return window.navigator.webdriver === true; }
  function rememberedProbe() {
    try { return window.sessionStorage.getItem('shipsite_qa') === '1'; } catch { return false; }
  }
})();`;

// One entrance per qualifying document, not one per component mount or per
// browser. Only this event's retries share its randomly generated id.
export function reportSiteVisit(w, mayReport) {
  const context = w.__shipsiteVisitContext;
  if (!context?.entrance || context.sent || !mayReport()) return;
  if (!/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(context.path) || context.path.length > 180) return;
  const eventId = w.crypto?.randomUUID?.();
  if (!eventId) return;
  context.sent = true;
  const body = JSON.stringify({ name: visitName, path: context.path, event_id: eventId, props: context.probe ? { probe: 1 } : {} });
  return (async () => {
    for (let attempt = 0; attempt < 2 && mayReport(); attempt++) {
      try {
        const response = await w.fetch(route, {
          method: 'POST', credentials: 'omit', keepalive: true, headers: { 'content-type': 'application/json' }, body,
        });
        void response.body?.cancel().catch(() => {});
        if (response.status < 500) return;
      } catch { /* A lost response may already have committed the visit. */ }
      if (attempt === 0) await new Promise(resolve => w.setTimeout(resolve, 500));
    }
  })();
}
const publicProps = {
  task_attempt: /^[a-f0-9-]{36}$/,
  export_attempt: /^[a-f0-9-]{36}$/,
  outcome: /^(cancelled|interrupted|failed|success)$/,
  remix_source: /^(file|sample)$/,
  remix_variant: /^(original|[a-h])$/,
  remix_preset: /^(punch|warm|clear|nightcore|slowed-reverb)$/,
  export_format: /^(mp3|wav)$/,
  export_scope: /^(full|clip)$/,
  feature: /^(wav|presets|versions|workspace|batch|pricing|premium_mode)$/,

  source: /^(file|sample|upload|example)$/,
  tool: /^[a-z][a-z0-9_-]{0,63}$/,
  format: /^(mp3|wav)$/,
  plan: /^(free|plus|studio|plus_monthly|plus_yearly|studio_monthly|studio_yearly|single)$/,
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
  await insertSiteEvent(db, `evt_${key}`, name, path, props);
}

async function insertSiteEvent(db, id, name, path, props) {
  await db.prepare('INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
    .bind(id, name, path, JSON.stringify(props), new Date().toISOString(), '').run();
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
    || /^(purchase|refund|checkout_started|checkout_page_opened|payment_page_opened|checkout_return|checkout_created|payment_success|auth_request_rejected|login_start|login_success|login_error)$/.test(event.name)
    || typeof event.path !== 'string' || !/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(event.path)
    || event.path.length > 180 || event.path === route
    || (event.props != null && (typeof event.props !== 'object' || Array.isArray(event.props)))) return answer(400);

  // The approved mode is aggregate. Never persist the submitted sid, query or arbitrary props.
  const props = {};
  for(const field of ['value','duration_ms']){const v=event.props?.[field];if(typeof v==='number' && Number.isFinite(v) && v>=0 && v<=86400000)props[field]=Math.round(v);}
  for (const [field, rule] of Object.entries(publicProps)) {
    const value = event.props?.[field];
    if (Array.isArray(rule) ? rule.includes(value) : typeof value === 'string' && rule.test(value)) props[field] = value;
  }
  if (siteRequestIsProbe(request, env)) props.probe = 1;
  const isVisit = event.name === visitName;
  const isCheckout = checkoutNames.has(event.name);
  if ((isVisit || isCheckout) && !validCheckoutAttempt(event.event_id)) return answer(400);
  if (!env.DB) return answer(503);
  try {
    if (isVisit) await insertSiteEvent(env.DB, `evt_visit_${event.event_id}`, visitName, event.path, props.probe ? { probe: 1 } : {});
    else if (isCheckout) await recordCheckoutEvent(env.DB, event.name, event.path,
      {...(props.plan ? {plan:props.plan} : {}), ...(props.probe ? {probe:1} : {})}, event.event_id);
    else await writeSiteEvent(env.DB, event.name, event.path, props);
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
