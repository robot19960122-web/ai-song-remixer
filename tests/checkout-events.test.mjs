import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import Stripe from 'stripe';
import {handleBilling} from '../backend/stripe-billing.mjs';
import {installCheckoutMeasurement, receiveSiteEvent} from '../backend/site-events.mjs';
import {getRemixAccess} from '../backend/remix-entitlements.mjs';

const origin = 'https://checkout-test.example';
const attempt = '5011faba-4ee6-4f16-ab3e-e330c2dc5de0';
const plan = 'plus_monthly';
const secret = 'whsec_local_fixture';
const checkoutPath = '/api/pay/checkout?plan=plus&checkout_attempt='+attempt;

function fixture(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  for (const file of ['0002_google_auth.sql','0004_billing.sql','0006_preset_volume.sql','0007_preset_styles.sql','0010_single_exports.sql']) {
    sql.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  }
  sql.exec(`CREATE TABLE shipsite_events (id TEXT PRIMARY KEY, name TEXT, path TEXT, props TEXT, occurred_at TEXT, sid TEXT);
    INSERT INTO google_users VALUES ('user','user@example.test','User','2026-01-01');
    INSERT INTO remix_billing_accounts (google_sub,customer_id) VALUES ('user','cus_fixture');`);
  const db = {
    prepare(statement) {
      return {bind(...args) {
        return {
          async first() { return sql.prepare(statement).get(...args); },
          async run() { return {meta:{changes:sql.prepare(statement).run(...args).changes}}; },
          all() { return {results:sql.prepare(statement).all(...args)}; },
        };
      }};
    },
    async batch(statements) { return statements.map(statement => statement.all()); },
  };
  const token = 'a'.repeat(43);
  const hash = Buffer.from(awaitableHashInput(token));
  sql.prepare('INSERT INTO google_sessions (token_hash,google_sub,expires_at) VALUES (?,?,?)')
    .run(hash.toString('base64url'),'user',Math.floor(Date.now()/1000)+3600);
  const env = {DB:db, SHIPSITE_ENVIRONMENT:'preview', NEXT_PUBLIC_SITE_URL:origin,
    GOOGLE_CLIENT_ID:'local', GOOGLE_CLIENT_SECRET:'local', STRIPE_SECRET_KEY:'sk_test_fixture', STRIPE_WEBHOOK_SECRET:secret,
    BILLING_CONFIG:JSON.stringify({enabled:true,livemode:false,account:'acct_fixture',intro:'coupon_fixture',prices:{single:'price_single',plus_month:'price_plus',plus_year:'price_plus_y',studio_month:'price_studio',studio_year:'price_studio_y'}})};
  const events = () => sql.prepare('SELECT name, props, sid FROM shipsite_events ORDER BY rowid').all().map(row => ({...row,props:JSON.parse(row.props)}));
  const billing = (path, init = {}) => {
    const url = new URL(path, origin);
    return handleBilling(new Request(url,init),env,url);
  };
  return {env,sql,events,billing,cookie:'__Host-site_session='+token};
}

function awaitableHashInput(token) {
  return createHash('sha256').update(token).digest();
}
import {createHash} from 'node:crypto';

function eventRequest(name, eventId = attempt, headers = {}) {
  return new Request(origin+'/api/_site/events', {method:'POST',headers:{'Content-Type':'application/json',...headers},
    body:JSON.stringify({name,event_id:eventId,path:'/pricing',sid:'not-stored',props:{plan,session_id:'not-stored'}})});
}

test('retries keep one CTA and one login gate, while marked QA is separate', async t => {
  const {env,events,billing} = fixture(t);
  const window = {
    __shipsiteMeasurementAllowed:() => true, crypto:{randomUUID:() => attempt},
    document:{addEventListener() {}}, location:new URL('/pricing',origin), setTimeout,
    async fetch(path,init) { return receiveSiteEvent(new Request(origin+path,init),env); },
  };
  const measurement = installCheckoutMeasurement(window,true);
  assert.equal(measurement.begin(plan),attempt);
  assert.equal(measurement.begin(plan,attempt),attempt);
  assert.equal((await receiveSiteEvent(eventRequest('checkout_click',attempt),env)).status,204);
  for (let i=0;i<2;i++) {
    const response = await billing(checkoutPath);
    const html = await response.text();
    assert.match(html,/Sign in with Google/);
    assert.match(html,new RegExp('checkout_attempt='+attempt));
    assert.match(html,/shipsite_qa=1/);
  }
  assert.equal((await receiveSiteEvent(eventRequest('checkout_login_required',attempt),env)).status,204);
  assert.deepEqual(events(),[
    {name:'checkout_click',props:{plan,probe:1},sid:''},
    {name:'checkout_login_required',props:{plan,probe:1},sid:''},
  ]);
  const prod = {...env,SHIPSITE_ENVIRONMENT:'production'};
  assert.equal((await receiveSiteEvent(eventRequest('checkout_click'),prod)).status,204);
  assert.equal(events().filter(row => !row.props.probe).length,1);
  assert.equal((await receiveSiteEvent(eventRequest('checkout_page_opened'),prod)).status,400);
  assert.equal((await receiveSiteEvent(eventRequest('checkout_error','invalid'),prod)).status,400);
});

test('session creation failure is counted once; a Stripe URL and redirect are not a page open', async t => {
  const {cookie,events,billing} = fixture(t);
  let succeed = false;
  let sessionCalls = 0;
  t.mock.method(globalThis,'fetch',async (input,init) => {
    const url = new URL(input.url ?? input);
    assert.equal(url.hostname,'api.stripe.com');
    if (url.pathname==='/v1/prices/price_plus') return Response.json({id:'price_plus',active:true,livemode:false,unit_amount:1200,currency:'usd',recurring:{interval:'month',interval_count:1}});
    assert.equal(url.pathname,'/v1/checkout/sessions');
    assert.equal(init.method,'POST');
    sessionCalls++;
    return succeed ? Response.json({id:'cs_test_fixture',url:'https://checkout.stripe.com/c/pay/cs_test_fixture'})
      : Response.json({error:{type:'api_error',message:'simulated creation failure'}},{status:500});
  });
  const {checkoutChoices} = await import('../lib/remix-plans.mjs');
  // The fixture price comes from the plan contract, not a second pricing rule.
  const fetchFixture = globalThis.fetch;
  t.mock.method(globalThis,'fetch',async (input,init) => {
    if (new URL(input.url ?? input).pathname==='/v1/prices/price_plus') {
      return Response.json({id:'price_plus',active:true,livemode:false,unit_amount:checkoutChoices.plus_month.amount,currency:'usd',recurring:{interval:'month',interval_count:1}});
    }
    return fetchFixture(input,init);
  });
  const submit = () => billing(checkoutPath,{method:'POST',headers:{cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'continue=1'});
  for (let i=0;i<2;i++) assert.match(await (await submit()).text(),/Billing could not be opened/);
  assert.deepEqual(events().map(row => row.name),['checkout_error']);
  succeed = true;
  const result = await submit();
  assert.equal(result.status,303);
  assert.match(result.headers.get('location'),/^https:\/\/checkout\.stripe\.com\//);
  assert.equal(sessionCalls,3);
  assert.deepEqual(events().map(row => row.name),['checkout_error','checkout_created']);
});

test('a repeated signed fixture callback records one receipt and does not reapply the entitlement update', async t => {
  const {env,sql,events,billing} = fixture(t);
  const now = Math.floor(Date.now()/1000);
  const payload = JSON.stringify({id:'evt_fixture',type:'invoice.paid',livemode:false,account:'acct_fixture',data:{object:{id:'in_fixture',object:'invoice',subscription:'sub_fixture'}}});
  const signer = new Stripe(env.STRIPE_SECRET_KEY);
  const signature = signer.webhooks.generateTestHeaderString({payload,secret});
  t.mock.method(globalThis,'fetch',async input => {
    switch (new URL(input.url ?? input).pathname) {
      case '/v1/subscriptions/sub_fixture': return Response.json({livemode:false,customer:'cus_fixture',created:now-60,start_date:now-60,status:'active',items:{data:[{price:{id:'price_plus'}}]}});
      case '/v1/invoices/in_fixture': return Response.json({status:'paid',amount_paid:100,currency:'usd',customer:'cus_fixture',subscription:'sub_fixture'});
      case '/v1/invoices/in_fixture/lines': return Response.json({has_more:false,data:[{price:'price_plus',amount:100,period:{end:now+3600}}]});
      default: throw new Error('Unexpected Stripe request');
    }
  });
  const deliver = value => billing('/api/pay/webhook',{method:'POST',headers:{'Stripe-Signature':value},body:payload});
  assert.equal((await deliver('invalid')).status,400);
  assert.equal((await getRemixAccess(env.DB,'user')).plan,'free');
  assert.equal((await deliver(signature)).status,200);
  assert.equal((await deliver(signature)).status,200);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM remix_stripe_events').get().n,1);
  assert.equal(sql.prepare('SELECT revision FROM remix_billing_accounts').get().revision,1);
  assert.equal((await getRemixAccess(env.DB,'user')).plan,'plus');
  assert.equal(events().filter(e=>e.name==='payment_success').length,1);
});

test('signed single-payment receipt grants one credit exactly once and rejects a mismatched price', async t=>{
 const {env,sql,events,billing}=fixture(t);
 let amount=499;
 t.mock.method(globalThis,'fetch',async input=>{
  assert.equal(new URL(input.url??input).pathname,'/v1/checkout/sessions/cs_test_single');
  return Response.json({id:'cs_test_single',mode:'payment',status:'complete',payment_status:'paid',livemode:false,currency:'usd',amount_subtotal:amount,
   customer:'cus_fixture',payment_intent:'pi_single',line_items:{data:[{quantity:1,price:{id:'price_single'}}]}});
 });
 const payload=JSON.stringify({id:'evt_single',type:'checkout.session.completed',livemode:false,account:'acct_fixture',data:{object:{id:'cs_test_single',object:'checkout.session',mode:'payment',payment_status:'paid'}}});
 const stripe=new Stripe(env.STRIPE_SECRET_KEY);
 const signature=stripe.webhooks.generateTestHeaderString({payload,secret});
 const deliver=()=>billing('/api/pay/webhook',{method:'POST',headers:{'Stripe-Signature':signature},body:payload});
 amount=1;assert.equal((await deliver()).status,503);assert.equal((await getRemixAccess(env.DB,'user')).wavRemaining,0);
 amount=499;assert.equal((await deliver()).status,200);assert.equal((await deliver()).status,200);
 assert.equal((await getRemixAccess(env.DB,'user')).wavRemaining,1);
 assert.equal(sql.prepare('SELECT count(*) n FROM remix_export_credits').get().n,1);
 assert.equal(events().filter(e=>e.name==='payment_success').length,1);
});

test('a single-export checkout uses one-time mode and displays its actual entitlement summary',async t=>{
 const {cookie,billing}=fixture(t);let created=0;
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  const path=new URL(input.url??input).pathname;
  if(path==='/v1/prices/price_single')return Response.json({id:'price_single',active:true,livemode:false,unit_amount:499,currency:'usd',recurring:null});
  assert.equal(path,'/v1/checkout/sessions');const body=new URLSearchParams(String(init.body));
  assert.equal(body.get('mode'),'payment');assert.equal(body.get('line_items[0][price]'),'price_single');
  assert.match(body.get('custom_text[submit][message]'),/1 full-song or clip WAV export/);
  assert.match(body.get('custom_text[submit][message]'),/No renewal/);assert.equal(body.has('discounts[0][coupon]'),false);created++;
  return Response.json({id:'cs_test_single_checkout',url:'https://checkout.stripe.com/c/pay/cs_test_single_checkout'});
 });
 const response=await billing('/api/pay/checkout',{method:'POST',headers:{cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({choice:'single'})});
 assert.equal(response.status,200);assert.match((await response.json()).url,/checkout.stripe.com/);assert.equal(created,1);
});

test('an open checkout with outdated copy is replaced once and the refreshed checkout is reusable',async t=>{
 const {cookie,billing,sql}=fixture(t);
 sql.prepare('INSERT INTO remix_checkout (google_sub,attempt,choice,created_at,stripe_id) VALUES (?,?,?,?,?)').run('user',attempt,'single',Math.floor(Date.now()/1000),'cs_old');
 let created=0,expired=0,current;
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  const path=new URL(input.url??input).pathname;
  if(path==='/v1/checkout/sessions/cs_old')return Response.json({id:'cs_old',status:'open',url:'https://checkout.stripe.com/c/pay/cs_old',custom_text:null});
  if(path==='/v1/checkout/sessions/cs_old/expire'){expired++;return Response.json({id:'cs_old',status:'expired'});}
  if(path==='/v1/checkout/sessions/cs_fresh')return Response.json(current);
  if(path==='/v1/prices/price_single')return Response.json({id:'price_single',active:true,livemode:false,unit_amount:499,currency:'usd',recurring:null});
  assert.equal(path,'/v1/checkout/sessions');created++;
  const body=new URLSearchParams(String(init.body));
  current={id:'cs_fresh',status:'open',url:'https://checkout.stripe.com/c/pay/cs_fresh',custom_text:{submit:{message:body.get('custom_text[submit][message]')}}};
  return Response.json(current);
 });
 const submit=()=>billing('/api/pay/checkout',{method:'POST',headers:{cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({choice:'single'})});
 for(let i=0;i<2;i++){const response=await submit();assert.equal(response.status,200);assert.equal((await response.json()).url,'https://checkout.stripe.com/c/pay/cs_fresh');}
 assert.equal(created,1);assert.equal(expired,1);
});


test('checkout redirect observation is deduplicated and never represents payment',async t=>{
 const {env,events}=fixture(t);
 for(let i=0;i<2;i++)assert.equal((await receiveSiteEvent(eventRequest('checkout_redirect'),env)).status,204);
 assert.equal(events().length,1);assert.equal(events()[0].name,'checkout_redirect');
 assert.equal((await receiveSiteEvent(eventRequest('checkout_return'),env)).status,400);
});
