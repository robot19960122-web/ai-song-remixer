import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { receiveSiteEvent, reportSiteVisit, siteMeasurementBootstrap, siteRequestIsProbe } from '../backend/site-events.mjs';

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
  const db = { prepare: query => ({ bind: (...values) => ({ run: async () => sql.prepare(query).run(...values) }) }) };
  const metrics = () => sql.prepare('SELECT traffic, SUM(visits) AS visits FROM shipsite_daily_visits GROUP BY traffic ORDER BY traffic').all().map(({ traffic, visits }) => [traffic, visits]);
  return { sql, db, metrics };
}

function browser({ href = origin + '/', workerProbe = false, referrer = '', navigation = 'navigate', webdriver = false, storage = new Map(), fetch }) {
  const location = new URL(href);
  const beacons = [];
  const window = {
    fetch, crypto, setTimeout: callback => callback(),
    navigator: { webdriver, sendBeacon: (url, body) => { beacons.push({ url, body }); return true; } },
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    performance: { getEntriesByType: () => [{ type: navigation }] }
  };
  const document = { referrer, currentScript: { getAttribute: () => workerProbe ? '1' : '0' } };
  window.document={...document,addEventListener(){}};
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
