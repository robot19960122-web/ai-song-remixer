import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { readSiteFunnel, receiveSiteEvent, reportSiteVisit, siteMeasurementBootstrap, siteRequestIsProbe, writeSiteEvent } from '../backend/site-events.mjs';

const origin = 'https://ai-song-remixer.com';
const endpoint = `${origin}/api/_site/events`;
const production = { SHIPSITE_ENVIRONMENT: 'production', NEXT_PUBLIC_SITE_URL: origin };

function database(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const migrate = name => sql.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  migrate('0008_site_events.sql');
  sql.prepare('INSERT INTO shipsite_events VALUES (?, ?, ?, ?, ?, ?)').run('evt_old', 'page_view', '/', '{}', '2026-01-01T00:00:00.000Z', '');
  migrate('0009_site_event_dedup.sql');
  const db = { prepare: query => ({ bind: (...values) => ({
    run: async () => sql.prepare(query).run(...values),
    all: async () => ({ results: sql.prepare(query).all(...values) }),
  }) }) };
  const metrics = () => sql.prepare('SELECT traffic, SUM(visits) AS visits FROM shipsite_daily_visits GROUP BY traffic ORDER BY traffic').all().map(({ traffic, visits }) => [traffic, visits]);
  return { sql, db, metrics };
}

function browser({ href = origin + '/', workerProbe = false, referrer = '', navigation = 'navigate', webdriver = false, storage = new Map(), fetch, windowExtras = {}, documentExtras = {} }) {
  const location = new URL(href);
  const beacons = [];
  const window = {
    fetch, crypto, setTimeout: callback => callback(),
    navigator: { webdriver, sendBeacon: (url, body) => { beacons.push({ url, body }); return true; } },
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    performance: { getEntriesByType: () => [{ type: navigation }] },
    ...windowExtras,
  };
  const document = { referrer, currentScript: { getAttribute: () => workerProbe ? '1' : '0' }, addEventListener() {}, ...documentExtras };
  window.document = document;
  window.location=location;
  runInNewContext(siteMeasurementBootstrap, { window, document, location, URL, Headers });
  return { window, beacons };
}

test('an anonymous entrance survives remount and a lost response without counting twice', async t => {
  const { sql, db, metrics } = database(t);
  const ids = [];
  const fetch = async (url, init) => {
    ids.push(JSON.parse(init.body).event_id);
    const result = await receiveSiteEvent(new Request(new URL(url, origin), init), { ...production, DB: db });
    if (ids.length === 1) throw new Error('response lost after commit');
    return result;
  };
  const { window } = browser({ fetch });
  const first = reportSiteVisit(window, () => true);
  assert.equal(reportSiteVisit(window, () => true), undefined);
  await first;
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  assert.deepEqual(metrics(), [['real', 1]]);
  await reportSiteVisit(browser({ fetch }).window, () => true);
  assert.notEqual(ids[1], ids[2]);
  assert.deepEqual(metrics(), [['real', 2]]);
  assert.equal(sql.prepare("SELECT props FROM shipsite_events WHERE id = 'evt_old'").get().props, '{}');
  assert.equal(sql.prepare("SELECT COUNT(*) AS count FROM shipsite_events WHERE sid <> ''").get().count, 0);
});

test('internal document links, reloads and opted-out visits do not send visit events', () => {
  const fetch = () => assert.fail('no visit should be sent');
  for (const options of [{ referrer: origin + '/pricing' }, { navigation: 'reload' }]) {
    assert.equal(reportSiteVisit(browser({ fetch, ...options }).window, () => true), undefined);
  }
  assert.equal(reportSiteVisit(browser({ fetch }).window, () => false), undefined);
  assert.equal(reportSiteVisit({ fetch }, () => true), undefined);
});

test('preview and marked QA reach the isolated slice; other first-party calls inherit the marker', async t => {
  const { sql, db, metrics } = database(t);
  const storage = new Map();
  for (const [mode, options] of [
    ['preview', { workerProbe: true }],
    ['production', { href: `${origin}/?shipsite_qa=1`, storage }],
    ['production', { webdriver: true }]
  ]) {
    const { window } = browser({ ...options, fetch: (url, init) => receiveSiteEvent(
      new Request(new URL(url, origin), init), { ...production, SHIPSITE_ENVIRONMENT: mode, DB: db }) });
    assert.equal(window.__shipsiteVisitContext.probe, true);
    await reportSiteVisit(window, () => true);
    const step = await window.fetch('/api/_site/events', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'cta_click', path: '/' })
    });
    assert.equal(step.status, 204);
  }
  const next = browser({ storage, href: `${origin}/pricing`, referrer: origin + '/' });
  assert.equal(next.window.__shipsiteVisitContext.probe, true);
  next.window.navigator.sendBeacon('/api/_site/events', 'test');
  assert.equal(new URL(next.beacons[0].url).searchParams.get('shipsite_qa'), '1');
  assert.deepEqual(metrics(), [['qa', 3]]);
  const steps = sql.prepare("SELECT props FROM shipsite_events WHERE name = 'cta_click'").all();
  assert.equal(steps.length, 3);
  assert.ok(steps.every(row => JSON.parse(row.props).probe === 1));
});

test('the Worker treats absent runtime configuration, alternate hosts and QA requests as probes', () => {
  assert.equal(siteRequestIsProbe(new Request(endpoint), production), false);
  assert.equal(siteRequestIsProbe(new Request(endpoint), {}), true);
  assert.equal(siteRequestIsProbe(new Request('https://sandbox.ai-song-remixer.com/'), production), true);
  assert.equal(siteRequestIsProbe(new Request(endpoint + '?shipsite_qa=1'), production), true);
  assert.equal(siteRequestIsProbe(new Request(endpoint, { headers: { 'x-shipsite-qa-visit': 'check' } }), production), true);
});

test('the public collector requires an event id for visits and cannot record paid orders', async t => {
  const { db, metrics } = database(t);
  const send = payload => receiveSiteEvent(new Request(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload)
  }), { ...production, DB: db });
  for (const event of [{ name: 'site_visit' }, { name: 'site_visit', event_id: 'not-an-id' }, { name: 'purchase' }]) {
    assert.equal((await send({ path: '/', ...event })).status, 400);
  }
  assert.deepEqual(metrics(), []);
});

test('bounded duration and ephemeral task references survive collection; arbitrary identifiers do not',async t=>{
 const {sql,db}=database(t);
 const response=await receiveSiteEvent(new Request(origin+'/api/_site/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'remix_first_preview',path:'/',props:{value:1200.4,duration_ms:-1,task_attempt:'50000000-0000-4000-8000-000000000000',email:'must-not-store',file:'must-not-store'}})}),{...production,DB:db});
 assert.equal(response.status,204);
 const row=sql.prepare("SELECT props FROM shipsite_events WHERE name='remix_first_preview'").get();const props=JSON.parse(row.props);
 assert.equal(props.value,1200);assert.equal(props.duration_ms,undefined);assert.equal(props.task_attempt,'50000000-0000-4000-8000-000000000000');assert.equal(props.email,undefined);assert.equal(props.file,undefined);
});

const slice = { startDay: '2026-02-01', endDay: '2026-02-02' };
const getStage = (report, name) => [...report.nodes, ...report.diagnostics].find(stage => stage.name === name);

test('browser payloads and equivalent historical rows reach the isolated funnel read without proxy events', async t => {
  const { sql, db } = database(t);
  // Only the table needed by the ALTER and the actual report views are needed
  // here. Checkout tests independently exercise the full billing schema.
  sql.exec('CREATE TABLE remix_checkout (attempt TEXT)');
  sql.exec(readFileSync(new URL('../migrations/0011_funnel_evidence.sql', import.meta.url), 'utf8'));
  const requests = [];
  const pending = [];
  let intersection;
  let allowed = true;
  const card = { isConnected: true, matches: () => true, closest: () => null, checkVisibility: () => true };
  const { window } = browser({
    href: origin + '/?shipsite_qa=1',
    fetch(url, init) {
      const payload = JSON.parse(init.body);
      requests.push(payload);
      const send = receiveSiteEvent(new Request(new URL(url, origin), init), { ...production, DB: db });
      pending.push(send);
      return send;
    },
    documentExtras: { documentElement: {}, querySelectorAll: () => [card] },
    windowExtras: {
      __shipsiteMeasurementAllowed: () => allowed,
      addEventListener() {}, getComputedStyle: () => ({ visibility: 'visible', opacity: '1' }),
      IntersectionObserver: class {
        constructor(callback, options) { intersection = callback; assert.equal(options.threshold, 0.01); }
        observe() {} unobserve() {}
      },
      MutationObserver: class { observe() {} },
    },
  });
  await reportSiteVisit(window, () => allowed);
  intersection([{ target: card, isIntersecting: false, intersectionRatio: 0 }]);
  const visible = [{ target: card, isIntersecting: true, intersectionRatio: 0.5 }];
  allowed = false;
  intersection(visible);
  assert.equal(requests.length, 1);
  allowed = true;
  intersection(visible);
  intersection(visible);
  const checkout = window.__shipsiteCheckout;
  const journey = checkout.begin('plus_monthly');
  assert.equal(checkout.begin('plus_monthly', journey), journey);
  await checkout.report('checkout_login_required', journey, 'plus_monthly');
  await checkout.report('checkout_redirect', journey, 'plus_monthly');
  const publish = payload => window.fetch('/api/_site/events', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  });
  await Promise.all(pending);
  assert.deepEqual(requests.map(event => event.name), ['site_visit', 'paywall_in_view', 'checkout_click', 'checkout_login_required', 'checkout_redirect']);
  for (const event of [...requests]) assert.equal((await publish(event)).status, 204);
  const taskAttempt = crypto.randomUUID();
  const taskProps = { tool: 'remix', source: 'file', task_attempt: taskAttempt, audio: 'not-collected' };
  for (const name of ['task_start', 'task_complete']) {
    // The kit sends name/path/props/sid, without a top-level event ID.
    for (let i = 0; i < 2; i++) assert.equal((await publish({ name, path: '/', props: taskProps, sid: 'not-collected' })).status, 204);
    // Pre-cutover row with the same attempt and semantics must not add a second count.
    await writeSiteEvent(db, name, '/', { tool: 'remix', source: 'file', task_attempt: taskAttempt, probe: 1 });
  }
  for (const name of ['page_view', 'tool_start', 'result', 'paywall_shown', 'cta_click', 'remix_first_preview', 'checkout_started', 'payment_success', 'paid_feature_used']) {
    await writeSiteEvent(db, name, '/', { probe: 1 });
  }
  assert.equal((await publish({ name: 'checkout_page_opened', path: '/', event_id: journey })).status, 400);
  // Canonical server emissions at the reader boundary. The separate billing
  // suite produces these with signed fixtures, including renewal exclusion,
  // a failed entitlement operation and duplicate Stripe deliveries.
  const trusted = { probe: 1, server_evidence: 'billing_v1' };
  const checkoutRef = 'fixture_checkout_ref';
  const entitlementRef = 'fixture_entitlement_ref';
  await writeSiteEvent(db, 'checkout_created', '/pricing', { ...trusted, journey, checkout_ref: checkoutRef }, 'fixture-session');
  for (let i = 0; i < 2; i++) {
    await writeSiteEvent(db, 'payment_success', '/pricing', { ...trusted, checkout_ref: checkoutRef, entitlement_ref: entitlementRef }, 'fixture-first-order');
  }
  await writeSiteEvent(db, 'billing_evidence_gap', '/pricing', { ...trusted, stage: 'paid_feature_used' }, 'fixture-use-gap');
  await writeSiteEvent(db, 'task_start', '/', { tool: 'remix' });
  sql.prepare("UPDATE shipsite_events SET occurred_at = ? WHERE id <> 'evt_old'").run(slice.startDay + 'T12:00:00.000Z');
  assert.equal(sql.prepare("SELECT journey FROM shipsite_funnel_server_evidence WHERE name='checkout_created'").get().journey, journey);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE name='checkout_click'").get().n, 1);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE sid <> '' OR json_extract(props,'$.audio') IS NOT NULL").get().n, 0);
  const qa = await readSiteFunnel(db, { ...slice, traffic: 'qa', completeStages: ['paid_feature_used', 'checkout_page_opened'] });
  assert.deepEqual(qa.nodes.map(({ name, count }) => [name, count]), [
    ['site_visit', 1], ['task_start', 1], ['task_complete', 1], ['paywall_in_view', 1], ['checkout_click', 1],
    ['checkout_page_opened', null], ['payment_success', 1], ['paid_feature_used', null],
  ]);
  for (const name of ['checkout_login_required', 'checkout_created', 'checkout_redirect']) assert.equal(getStage(qa, name).count, 1);
  assert.equal(getStage(qa, 'paid_feature_used').coverage, 'write_gap');
  assert.equal(getStage(qa, 'checkout_page_opened').state, 'unobservable');
  const real = await readSiteFunnel(db, { ...slice, completeStages: ['checkout_click'] });
  assert.equal(getStage(real, 'task_start').count, 1);
  assert.deepEqual(getStage(real, 'checkout_click'), { name: 'checkout_click', state: 'observed', count: 0, coverage: 'complete' });
  assert.deepEqual(getStage(real, 'payment_success'), { name: 'payment_success', state: 'missing', count: null, coverage: 'no_evidence' });
  sql.exec('DROP VIEW shipsite_funnel_server_daily');
  const unavailable = await readSiteFunnel(db, { ...slice, traffic: 'qa', completeStages: ['payment_success'] });
  assert.equal(getStage(unavailable, 'payment_success').coverage, 'source_unavailable');
  assert.equal(getStage(unavailable, 'payment_success').count, null);
  assert.equal(getStage(unavailable, 'checkout_page_opened').state, 'unobservable');
  assert.equal(getStage(unavailable, 'site_visit').count, 1);
});
