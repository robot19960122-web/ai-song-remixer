import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { readCheckoutFunnelAttempt, readShipsiteFunnel, receiveSiteEvent, recordCheckoutEvent, reportSiteVisit, siteMeasurementBootstrap, siteRequestIsProbe, writeSiteEvent } from '../backend/site-events.mjs';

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
  migrate('0011_funnel_evidence.sql');
  const db = { prepare: query => ({ bind: (...values) => ({
    run: async () => sql.prepare(query).run(...values),
    all: async () => ({results: sql.prepare(query).all(...values)}),
  }) }) };
  const metrics = () => sql.prepare('SELECT traffic, SUM(visits) AS visits FROM shipsite_daily_visits GROUP BY traffic ORDER BY traffic').all().map(({ traffic, visits }) => [traffic, visits]);
  return { sql, db, metrics };
}

function browser({ href = origin + '/', workerProbe = false, referrer = '', navigation = 'navigate', webdriver = false, storage = new Map(), fetch, viewport = {} }) {
  const location = new URL(href);
  const beacons = [];
  const window = {
    fetch, crypto, setTimeout: callback => callback(),
    navigator: { webdriver, sendBeacon: (url, body) => { beacons.push({ url, body }); return true; } },
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    performance: { getEntriesByType: () => [{ type: navigation }] }
  };
  const document = { referrer, currentScript: { getAttribute: () => workerProbe ? '1' : '0' } };
  window.document={...document,addEventListener(){},...viewport.document};
  window.location=location;
  Object.assign(window, viewport.window);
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

const reportWindow = {fromDay: '2020-01-01', toDay: '2100-01-01', traffic: 'qa'};
const byStep = (report, step) => [...report.steps, ...report.diagnostics].find(row => row.step === step);

test('bootstrapped browser evidence survives collector retries and maps only equivalent facts', async t => {
  const {db, sql} = database(t);
  const pending = [];
  const captured = [];
  const rect = {width: 20, height: 20, top: 10, left: 10, right: 30, bottom: 30};
  const card = {isConnected: true, matches: () => true, closest: () => null, getBoundingClientRect: () => rect};
  let crossed, attempt;
  let permit = false;
  const viewport = {
    document: {visibilityState: 'visible', documentElement: {clientWidth: 100, clientHeight: 100}, querySelectorAll: () => [card]},
    window: {
      __shipsiteMeasurementAllowed: () => permit,
      IntersectionObserver: class {
        constructor(callback) { crossed = (visible, intersectionRect = rect) => callback([{target: card, isIntersecting: visible, intersectionRect}]); }
        observe(target) { assert.equal(target, card); }
        unobserve() {}
      },
      MutationObserver: class { observe() {} },
      requestAnimationFrame: callback => callback(), addEventListener() {},
      getComputedStyle: () => ({visibility: 'visible', opacity: '1'}),
    },
  };
  const fetch = (url, init) => {
    const event = JSON.parse(init.body);
    captured.push(event);
    const delivered = receiveSiteEvent(new Request(new URL(url, origin), init), {...production, DB: db});
    pending.push(delivered);
    if (event.name === 'paywall_in_view' && captured.filter(item => item.name === event.name).length === 1) {
      return delivered.then(() => { throw Error('response lost'); });
    }
    return delivered;
  };
  const {window} = browser({fetch, viewport, workerProbe: true});
  crossed(true);
  assert.equal(captured.length, 0, 'no impression before permission');
  permit = true;
  await reportSiteVisit(window, () => permit);
  assert.equal(reportSiteVisit(window, () => permit), undefined);
  assert.equal(reportSiteVisit(browser({fetch, viewport, workerProbe: true, navigation: 'reload'}).window, () => permit), undefined);
  crossed(false);
  crossed(true, {...rect, width: 0});
  assert.equal(captured.filter(event => event.name === 'paywall_in_view').length, 0);
  crossed(true);
  crossed(false);
  crossed(true);
  attempt = window.__shipsiteCheckout.begin('plus_monthly');
  assert.equal(window.__shipsiteCheckout.begin('plus_monthly', attempt), attempt);
  await window.__shipsiteCheckout.report('checkout_login_required', attempt, 'plus_monthly');
  // The Worker sees the same attempt on the resumed checkout path.
  await recordCheckoutEvent(db, 'checkout_login_required', '/api/pay/checkout', {plan: 'plus_monthly', probe: 1}, attempt);
  // Measurement kit wire format, plus historical spellings without equivalent evidence.
  for (const name of ['task_start', 'task_complete', 'page_view', 'tool_run', 'result_produced', 'cta_click', 'paywall_shown']) {
    assert.equal((await window.fetch('/api/_site/events', {
      method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({name, path: '/', props: {}, sid: ''}),
    })).status, 204);
  }
  assert.ok((await Promise.all(pending)).every(response => response.status === 204));
  const viewportIds = captured.filter(event => event.name === 'paywall_in_view').map(event => event.event_id);
  assert.equal(viewportIds.length, 2);
  assert.equal(viewportIds[0], viewportIds[1]);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE sid <> ''").get().n, 0);
  const qa = await readShipsiteFunnel(db, reportWindow);
  for (const step of ['site_visit', 'task_start', 'task_complete', 'paywall_in_view', 'checkout_click', 'checkout_login_required']) {
    assert.deepEqual(byStep(qa, step), {step, status: 'observed', count: 1});
  }
  assert.deepEqual(await readCheckoutFunnelAttempt(db, {attempt, traffic: 'qa'}), ['checkout_click', 'checkout_login_required']);
  const real = await readShipsiteFunnel(db, {...reportWindow, traffic: 'real'});
  assert.equal(byStep(real, 'site_visit').status, 'missing');
  assert.equal(byStep(real, 'checkout_click').status, 'missing');
});

test('report reads versioned billing facts only and separates zero, gaps and unsupported evidence', async t => {
  const {db} = database(t);
  const attempt = '5011faba-4ee6-4f16-ab3e-e330c2dc5de0';
  // Synthetic outputs in the same format as the billing handler; signature,
  // duplicate delivery, renewal and failed operation handling are exercised by checkout-events.test.mjs.
  await writeSiteEvent(db, 'payment_success', '/pricing', {probe: 1}, 'legacy-renewal');
  await writeSiteEvent(db, 'checkout_started', '/pricing', {probe: 1}, 'legacy-session');
  await writeSiteEvent(db, 'paid_use_success', '/pricing', {probe: 1}, 'legacy-unverified-use');
  const trusted = (name, key, props) => writeSiteEvent(db, name, '/pricing', {probe: 1, billing_evidence_version: 1, ...props}, key);
  await trusted('checkout_created', 'test-session', {attempt});
  await trusted('payment_success', 'test-order', {attempt, purchase_ref: 'order-a'});
  await trusted('payment_success', 'test-order', {attempt, purchase_ref: 'order-a'});
  await trusted('payment_success', 'test-order-duplicate-import', {attempt, purchase_ref: 'order-a'});
  const before = await readShipsiteFunnel(db, {...reportWindow, zeroIfCovered: ['checkout_error', 'checkout_page_opened']});
  for (const step of ['checkout_created', 'payment_success']) assert.deepEqual(byStep(before, step), {step, status: 'observed', count: 1});
  assert.deepEqual(byStep(before, 'checkout_error'), {step: 'checkout_error', status: 'observed', count: 0});
  assert.deepEqual(byStep(before, 'checkout_page_opened'), {step: 'checkout_page_opened', status: 'unobservable', count: null});
  assert.deepEqual(byStep(before, 'paid_use_success'), {step: 'paid_use_success', status: 'missing', count: null});
  await trusted('paid_use_success', 'test-use', {feature: 'preset_saved', purchase_ref: 'order-a'});
  assert.deepEqual(await readCheckoutFunnelAttempt(db, {attempt, traffic: 'qa'}), ['checkout_created', 'paid_use_success', 'payment_success']);
  assert.deepEqual(await readCheckoutFunnelAttempt(db, {attempt, traffic: 'real'}), []);
  await trusted('billing_evidence_gap', 'test-gap', {step: 'paid_use_success'});
  const after = await readShipsiteFunnel(db, {...reportWindow, zeroIfCovered: ['paid_use_success']});
  assert.deepEqual(byStep(after, 'paid_use_success'), {step: 'paid_use_success', status: 'missing', count: null, observedCount: 1});
  assert.deepEqual(after.gaps, ['paid_use_success']);
});
