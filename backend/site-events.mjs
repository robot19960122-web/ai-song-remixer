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
const checkoutNames = new Set(['checkout_click', 'checkout_login_required', 'checkout_error']);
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

// Embedded separately from the generated kit: paywall_shown is a rendered-card signal,
// not a viewport signal. Keep the impression ID local to this document and card.
export function installPaywallViewportMeasurement(w, probe) {
  if (typeof w.IntersectionObserver !== 'function') return;
  const doc = w.document;
  const selector = '[data-shipsite-paywall]';
  const cards = new Map();
  const reported = new WeakSet();
  const allowed = () => w.__shipsiteMeasurementAllowed?.() === true;
  async function send(body) {
    for (let i = 0; i < 2 && allowed(); i++) {
      try {
        const response = await w.fetch('/api/_site/events', {
          method: 'POST', credentials: 'omit', keepalive: true, body,
          headers: {'Content-Type': 'application/json', ...(probe ? {'x-shipsite-qa-visit': 'browser'} : {})},
        });
        void response.body?.cancel().catch(() => {});
        if (response.status < 500) return;
      } catch { /* A retry must keep the ID of the original impression. */ }
      if (i === 0) await new Promise(resolve => w.setTimeout(resolve, 500));
    }
  }
  function reportVisible() {
    if (!allowed() || doc.visibilityState !== 'visible') return;
    for (const [card, entry] of cards) {
      if (!entry?.isIntersecting || entry.intersectionRect.width <= 0 || entry.intersectionRect.height <= 0
          || !card.isConnected || !card.matches(selector) || card.closest('[hidden],[aria-hidden=true]') || reported.has(card)) continue;
      const rect = card.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0
          && rect.top < doc.documentElement.clientHeight && rect.left < doc.documentElement.clientWidth)) continue;
      const style = w.getComputedStyle(card);
      if (style.visibility !== 'visible' || (card.checkVisibility
        ? !card.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})
        : !visibleAncestors(card))) continue;
      const eventId = w.crypto?.randomUUID?.();
      if (!eventId) continue;
      reported.add(card);
      void send(JSON.stringify({name: 'paywall_in_view', path: w.location.pathname || '/', event_id: eventId,
        props: probe ? {probe: 1} : {}}));
    }
  }
  function visibleAncestors(card) {
    for (let node = card; node; node = node.parentElement) {
      const style = w.getComputedStyle(node);
      if (style.display === 'none' || Number(style.opacity || 1) === 0) return false;
    }
    return true;
  }
  const observer = new w.IntersectionObserver(entries => {
    for (const entry of entries) if (cards.has(entry.target)) cards.set(entry.target, entry);
    reportVisible();
  }, {threshold: [0, 0.000001]});
  let pending = false;
  function refresh() {
    if (pending) return;
    pending = true;
    w.requestAnimationFrame(() => {
      pending = false;
      for (const card of cards.keys()) if (!card.isConnected || !card.matches(selector)) {
        observer.unobserve(card);
        cards.delete(card);
      }
      for (const card of doc.querySelectorAll(selector)) if (!cards.has(card) && !reported.has(card)) {
        cards.set(card, null);
        observer.observe(card);
      }
      reportVisible();
    });
  }
  new w.MutationObserver(refresh).observe(doc.documentElement, {subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-shipsite-paywall', 'hidden', 'aria-hidden', 'class', 'style', 'open', 'data-state']});
  doc.addEventListener('visibilitychange', refresh);
  doc.addEventListener('transitionend', refresh, true);
  doc.addEventListener('animationend', refresh, true);
  w.addEventListener('shipsite:analytics-consent', refresh);
  w.addEventListener('load', refresh);
  refresh();
}

// Inserted by the Worker ahead of app scripts. No third-party code or visitor identifiers.
export const siteMeasurementBootstrap = `(() => {
  const path = location.pathname || '/';
  const probe = document.currentScript.getAttribute('data-probe') !== '0'
    || navigatorIsAutomated() || new URL(location.href).searchParams.get('shipsite_qa') === '1'
    || rememberedProbe();
  let referrerHost = '';
  try { if (document.referrer) referrerHost = new URL(document.referrer).hostname; } catch {}
  const navigation = window.performance?.getEntriesByType?.('navigation')?.[0];
  window.__shipsiteVisitContext = { probe, path, entrance: referrerHost !== location.hostname && navigation?.type !== 'reload' };
  window.__shipsiteCheckout = (${installCheckoutMeasurement.toString()})(window, probe);
  (${installPaywallViewportMeasurement.toString()})(window, probe);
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
  remix_source: /^(file|sample)$/,
  remix_variant: /^(original|[a-h])$/,
  remix_preset: /^(punch|warm|clear|nightcore|slowed-reverb)$/,
  export_format: /^(mp3|wav)$/,
  export_scope: /^(full|clip)$/,
  feature: /^(wav|presets|versions|workspace|batch|pricing)$/,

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

async function keyedEventId(key) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return 'evt_' + Array.from(new Uint8Array(digest).slice(0, 8), byte => byte.toString(16).padStart(2, '0')).join('');
}

// All event writes use the same schema; only trusted callers may pass an order key.
export async function writeSiteEvent(db, name, path, props, orderKey) {
  const id = orderKey ? await keyedEventId(orderKey) : `evt_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
  await insertSiteEvent(db, id, name, path, props);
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
    || /^(purchase|refund|checkout_started|checkout_page_opened|payment_page_opened|checkout_created|payment_success|login_start|login_success|login_error)$/.test(event.name)
    || typeof event.path !== 'string' || !/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i.test(event.path)
    || event.path.length > 180 || event.path === route
    || (event.props != null && (typeof event.props !== 'object' || Array.isArray(event.props)))) return answer(400);

  // The approved mode is aggregate. Never persist the submitted sid, query or arbitrary props.
  const props = {};
  for (const [field, rule] of Object.entries(publicProps)) {
    const value = event.props?.[field];
    if (Array.isArray(rule) ? rule.includes(value) : typeof value === 'string' && rule.test(value)) props[field] = value;
  }
  if (siteRequestIsProbe(request, env)) props.probe = 1;
  const isVisit = event.name === visitName;
  const isViewport = event.name === 'paywall_in_view';
  const isCheckout = checkoutNames.has(event.name);
  if ((isVisit || isViewport || isCheckout) && !validCheckoutAttempt(event.event_id)) return answer(400);
  if (!env.DB) return answer(503);
  // These names used to be accepted as custom events. Keep the response compatible,
  // but do not write public rows using server-only evidence names.
  if (event.name === 'paid_use_success' || event.name === 'billing_evidence_gap') return answer(204);
  try {
    if (isVisit) await insertSiteEvent(env.DB, `evt_visit_${event.event_id}`, visitName, event.path, props.probe ? { probe: 1 } : {});
    else if (isViewport) await insertSiteEvent(env.DB, `evt_viewport_${props.probe ? 'qa' : 'real'}_${event.event_id}`,
      event.name, event.path, props.probe ? { probe: 1 } : {});
    else if (isCheckout) await recordCheckoutEvent(env.DB, event.name, event.path,
      {...(props.plan ? {plan:props.plan} : {}), ...(props.probe ? {probe:1} : {})}, event.event_id);
    else await writeSiteEvent(env.DB, event.name, event.path, props);
    return answer(204);
  } catch (error) {
    console.error('Site event could not be stored', error);
    return answer(503);
  }
}

const funnelSteps = ['site_visit', 'task_start', 'task_complete', 'paywall_in_view', 'checkout_click',
  'checkout_page_opened', 'payment_success', 'paid_use_success'];
const checkoutDiagnostics = ['checkout_login_required', 'checkout_created', 'checkout_error'];

function checkTraffic(traffic) {
  if (traffic !== 'real' && traffic !== 'qa') throw new RangeError('Invalid funnel traffic slice');
}

// Trusted report reader, not a public route. Whole UTC days, inclusive start and exclusive end.
// zeroIfCovered must describe this exact slice/window, based on independent coverage checks;
// the presence of a visit (or even a different billing fact) is not such a check.
export async function readShipsiteFunnel(db, {fromDay, toDay, traffic, zeroIfCovered = []}) {
  checkTraffic(traffic);
  const isDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
  if (!isDay(fromDay) || !isDay(toDay) || fromDay >= toDay) throw new RangeError('Invalid funnel UTC window');
  const from = `${fromDay}T00:00:00.000Z`, to = `${toDay}T00:00:00.000Z`;
  const {results} = await db.prepare(`
    SELECT 'site_visit' AS step, SUM(visits) AS count, 0 AS gap FROM shipsite_daily_visits
    WHERE day_utc >= ? AND day_utc < ? AND traffic = ?
    UNION ALL
    SELECT name, COUNT(*), 0 FROM shipsite_events
    WHERE occurred_at >= ? AND occurred_at < ?
      AND CASE WHEN json_extract(props, '$.probe') IS NULL THEN 'real' ELSE 'qa' END = ?
      AND (name IN ('task_start','task_complete','checkout_click','checkout_login_required','checkout_error')
        OR (name = 'paywall_in_view' AND id GLOB 'evt_viewport_*'))
    GROUP BY name
    UNION ALL
    SELECT event, CASE WHEN event = 'checkout_created' THEN COUNT(*) ELSE COUNT(DISTINCT purchase_ref) END, 0
    FROM shipsite_billing_funnel_evidence
    WHERE occurred_at >= ? AND occurred_at < ? AND traffic = ?
      AND (event = 'checkout_created' OR (event IN ('payment_success','paid_use_success') AND purchase_ref IS NOT NULL))
    GROUP BY event
    UNION ALL
    SELECT unavailable_step, COUNT(*), 1 FROM shipsite_billing_funnel_evidence
    WHERE occurred_at >= ? AND occurred_at < ? AND traffic = ? AND event = 'billing_evidence_gap'
    GROUP BY unavailable_step
  `).bind(fromDay, toDay, traffic, from, to, traffic, from, to, traffic, from, to, traffic).all();
  const counts = new Map(results.filter(row => !row.gap).map(row => [row.step, Number(row.count ?? 0)]));
  const gaps = results.filter(row => row.gap && row.step).map(row => row.step).sort();
  const covered = new Set(zeroIfCovered);
  const mapStep = step => {
    if (step === 'checkout_page_opened') return {step, status: 'unobservable', count: null};
    const observed = counts.get(step) ?? 0;
    if (gaps.includes(step)) return {step, status: 'missing', count: null, observedCount: observed};
    if (observed > 0 || covered.has(step)) return {step, status: 'observed', count: observed};
    return {step, status: 'missing', count: null};
  };
  return {fromDay, toDay, traffic, steps: funnelSteps.map(mapStep), diagnostics: checkoutDiagnostics.map(mapStep), gaps};
}

// Same attempt after login/redirect, then the same purchased entitlement after payment.
// Returns only positive evidence; aggregate visits/tool events have no journey identifier.
export async function readCheckoutFunnelAttempt(db, {attempt, traffic}) {
  checkTraffic(traffic);
  if (!validCheckoutAttempt(attempt)) throw new RangeError('Invalid funnel attempt');
  const ids = await Promise.all([...checkoutNames].map(name => keyedEventId(`checkout:${traffic}:${name}:${attempt}`)));
  const {results} = await db.prepare(`
    WITH linked AS (
      SELECT event, purchase_ref FROM shipsite_billing_funnel_evidence
      WHERE traffic = ? AND checkout_attempt = ? AND event IN ('checkout_created','payment_success')
    )
    SELECT name AS event FROM shipsite_events WHERE id IN (?, ?, ?)
    UNION SELECT event FROM linked
    UNION SELECT billed.event FROM shipsite_billing_funnel_evidence billed
      JOIN linked ON linked.event = 'payment_success' AND linked.purchase_ref = billed.purchase_ref
      WHERE billed.traffic = ? AND billed.event = 'paid_use_success'
    ORDER BY event
  `).bind(traffic, attempt, ...ids, traffic).all();
  return results.map(row => row.event);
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
