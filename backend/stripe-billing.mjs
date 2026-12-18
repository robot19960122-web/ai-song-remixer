import {fulfillSingle} from './single-export.mjs';
import Stripe from 'stripe';
import {readGoogleSession} from './google-auth.mjs';
import {getRemixAccess, parsePreset, reserveWav, savePreset, settleWav, settleWavBatch} from './remix-entitlements.mjs';
import {checkoutChoices as choices, paidPlans, freeVersions, checkoutSummary} from '../lib/remix-plans.mjs';
import {checkoutMetricPlan, recordCheckoutEvent, siteRequestIsProbe, validCheckoutAttempt,writeSiteEvent} from './site-events.mjs';

const paidEvents = new Set(['invoice.paid','checkout.session.completed','checkout.session.async_payment_succeeded']);
const lifecycleEvents = new Set(['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','invoice.payment_failed']);
const riskEvents = new Set(['charge.refunded','charge.dispute.created','radar.early_fraud_warning.created']);
const paths = new Set(['/api/pay/config','/api/pay/plan','/api/pay/return','/api/pay/checkout','/api/pay/portal','/api/pay/webhook',
  '/api/pay/access','/api/pay/wav/reserve','/api/pay/wav/commit','/api/pay/wav/release','/api/pay/preset','/api/pay/preset/delete',
  '/api/pay/wav/batch/reserve','/api/pay/wav/batch/commit','/api/pay/wav/batch/release']);
const reply = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
const fail = (status,error) => reply({error},status);
const nowSeconds = () => Math.floor(Date.now()/1000);
const id = object => typeof object === 'string' ? object : object?.id;
const account = (db,sub) => db.prepare('SELECT * FROM remix_billing_accounts WHERE google_sub = ?').bind(sub).first();
export const isBillingPath = path => paths.has(path);

function settings(env) {
  if (!env.BILLING_CONFIG || !env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET || !env.DB) return null;
  const config = JSON.parse(env.BILLING_CONFIG);
  const live = env.SHIPSITE_ENVIRONMENT === 'production';
  const prefix = live ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/;
  if (config.livemode !== live || !prefix.test(env.STRIPE_SECRET_KEY) || !/^acct_\w+$/.test(config.account)
      || Object.keys(choices).some(choice => !/^price_\w+$/.test(config.prices?.[choice] ?? ''))) return null;
  config.singlePrice=config.prices.single;
  return config;
}

async function boundedBody(request,max) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing body');
  const decoder = new TextDecoder();
  let raw='', count=0;
  for (;;) {
    const {value,done} = await reader.read();
    if (done) return raw+decoder.decode();
    count += value.byteLength;
    if (count > max) { await reader.cancel(); throw new Error('Body too large'); }
    raw += decoder.decode(value,{stream:true});
  }
}

async function stripeCustomer(db,stripe,user) {
  const existing = await account(db,user.google_sub);
  if (existing) return existing;
  const reference = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(user.google_sub));
  const hash = Array.from(new Uint8Array(reference), value=>value.toString(16).padStart(2,'0')).join('');
  const customer = await stripe.customers.create({email:user.email},{idempotencyKey:'remixer-customer-'+hash});
  await db.prepare('INSERT OR IGNORE INTO remix_billing_accounts (google_sub, customer_id) VALUES (?, ?)').bind(user.google_sub,customer.id).run();
  return account(db,user.google_sub);
}

function safeStripeUrl(url,host) {
  try { const target = new URL(url); return target.protocol==='https:' && target.hostname===host ? target.href : null; }
  catch { return null; }
}

function measurementAttempt(request,value) {
  return request.headers.get('DNT')!=='1' && request.headers.get('Sec-GPC')!=='1' && validCheckoutAttempt(value) ? value : null;
}

async function captureFunnel(db,step,probe,operation) {
  try { return await operation(); }
  catch {
    console.warn('Billing funnel evidence unavailable:',step);
    try {
      await writeSiteEvent(db,'billing_evidence_gap','/pricing',{
        billing_evidence_version:1,step,...(probe?{probe:1}:{}),
      },`billing-gap:${probe?'qa':'real'}:${step}:${new Date().toISOString().slice(0,10)}`);
    } catch { /* If even the gap cannot be written, missing coverage is unknown. */ }
  }
}

function recordBillingEvidence(db,name,probe,props,key) {
  return writeSiteEvent(db,name,'/pricing',{
    ...props,billing_evidence_version:1,...(probe?{probe:1}:{}),
  },`billing-v1:${probe?'qa':'real'}:${name}:${key}`);
}

async function purchaseReference(kind,value) {
  if (!value) throw new Error('Missing entitlement reference');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`billing-v1:${kind}:${value}`));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

const linkedAttempt = async (db,sessionId) => sessionId
  ? (await db.prepare('SELECT funnel_attempt FROM remix_funnel_checkout_links WHERE session_id=?').bind(sessionId).first())?.funnel_attempt
  : undefined;

async function checkout(db,stripe,config,user,choice,origin,originalAttempt) {
  const newSlotAttempt=crypto.randomUUID();
  const priceSpec=choices[choice];
  if (!priceSpec) return fail(400,'unknown_plan');
  const billing=await stripeCustomer(db,stripe,user);
  if (!billing || billing.risk_hold) return fail(409,'billing_review');
  if (choice!=='single' && billing.subscription_id) {
    const current=await stripe.subscriptions.retrieve(billing.subscription_id);
    if (!['canceled','incomplete_expired'].includes(current.status)) return fail(409,'manage_existing_subscription');
  }
  const getSlot=()=>db.prepare('SELECT * FROM remix_checkout WHERE google_sub = ?').bind(user.google_sub).first();
  let slot=await getSlot();
  // A Stripe response can be lost after creation. Before dropping an old
  // local attempt, reconcile the customer's Stripe sessions from that point.
  if (slot && !slot.stripe_id && slot.created_at + 3600 < nowSeconds()) {
    const recent = await stripe.checkout.sessions.list({customer:billing.customer_id,created:{gte:slot.created_at},limit:2});
    if (recent.data.length > 1 || recent.has_more) return fail(409,'checkout_in_progress');
    if (recent.data.length === 1) {
      await db.prepare('UPDATE remix_checkout SET stripe_id = ? WHERE attempt = ? AND stripe_id IS NULL')
        .bind(recent.data[0].id,slot.attempt).run();
    } else {
      await db.prepare('DELETE FROM remix_checkout WHERE attempt = ? AND stripe_id IS NULL').bind(slot.attempt).run();
    }
    slot=await getSlot();
  }
  if (slot?.stripe_id) {
    let old=await stripe.checkout.sessions.retrieve(slot.stripe_id);
    if (old.status === 'open') {
      if (slot.choice===choice && old.custom_text?.submit?.message===checkoutSummary(choice,choice==='plus_month' && !billing.ever_paid)) {
        const url=safeStripeUrl(old.url,'checkout.stripe.com');
        return url ? reply({url}) : fail(503,'checkout_unavailable');
      }
      // Switching plans or refreshing outdated offer copy can retire an open checkout. A completed one must
      // still be reconciled before any replacement is allowed.
      try { old=await stripe.checkout.sessions.expire(slot.stripe_id); }
      catch { old=await stripe.checkout.sessions.retrieve(slot.stripe_id); }
      if (old.status==='open') return fail(503,'checkout_unavailable');
    }
    if(old.mode==='payment' && old.status==='complete' && old.payment_status==='paid') {
      return fail(409,'single_export_already_paid');
    }
    if (old.status !== 'expired') {
      const subscribed=id(old.subscription);
      if (!subscribed || !['canceled','incomplete_expired'].includes((await stripe.subscriptions.retrieve(subscribed)).status)) {
        return fail(409,'checkout_in_progress');
      }
    }
    await db.prepare('DELETE FROM remix_checkout WHERE attempt = ?').bind(slot.attempt).run();
    slot=undefined;
  }
  if (!slot) {
    await db.prepare('INSERT OR IGNORE INTO remix_checkout (google_sub, attempt, choice, created_at) VALUES (?, ?, ?, ?)')
      .bind(user.google_sub,newSlotAttempt,choice,nowSeconds()).run();
    slot=await getSlot();
  }
  if (!slot || slot.choice !== choice || slot.created_at + 3600 < nowSeconds()) return fail(409,'checkout_in_progress');
  // A retried or concurrent checkout must not replace the initiating attempt.
  if (originalAttempt && slot.attempt===newSlotAttempt) await captureFunnel(db,'checkout_attribution',!config.livemode,()=>
    db.prepare('INSERT INTO remix_funnel_checkout_links (slot_attempt,funnel_attempt) VALUES (?,?) ON CONFLICT(slot_attempt) DO NOTHING')
      .bind(slot.attempt,originalAttempt).run());
  const price=await stripe.prices.retrieve(config.prices[choice]);
  if (!price.active || price.livemode!==config.livemode || price.unit_amount!==priceSpec.amount || price.currency!=='usd'
      || (choice==='single' ? !!price.recurring : price.recurring?.interval!==priceSpec.interval || price.recurring?.interval_count!==1)) return fail(503,'price_unavailable');
  const discount=choice==='plus_month' && !billing.ever_paid ? config.intro : undefined;
  if (choice==='plus_month' && !billing.ever_paid && !discount) return fail(503,'price_unavailable');
  const session=await stripe.checkout.sessions.create({
    mode:choice==='single'?'payment':'subscription',
    adaptive_pricing:{enabled:false},
    integration_identifier:'ai-song-remixer-lwdrkzsx',
    custom_text:{submit:{message:checkoutSummary(choice,Boolean(discount))}},
    customer:billing.customer_id,
    line_items:[{price:price.id,quantity:1}],
    ...(discount?{discounts:[{coupon:discount}]}:{}),
    ...(config.automaticTax?{automatic_tax:{enabled:true}}:{}),
    success_url:origin+'/api/pay/return?session_id={CHECKOUT_SESSION_ID}',
    cancel_url:origin+'/pricing?checkout=cancelled',
  },{idempotencyKey:'remixer-checkout-'+slot.attempt});
  if (session.id) {
    const attempt=await captureFunnel(db,'checkout_attribution',!config.livemode,async()=>{
      await db.prepare('UPDATE remix_funnel_checkout_links SET session_id=? WHERE slot_attempt=? AND session_id IS NULL')
        .bind(session.id,slot.attempt).run();
      return linkedAttempt(db,session.id);
    });
    await captureFunnel(db,'checkout_created',!config.livemode,()=>recordBillingEvidence(db,'checkout_created',!config.livemode,
      {plan:checkoutMetricPlan(choice),attempt},session.id));
  }
  const url=safeStripeUrl(session.url,'checkout.stripe.com');
  if (!url) return fail(503,'checkout_unavailable');
  await db.prepare('UPDATE remix_checkout SET stripe_id = ? WHERE attempt = ?').bind(session.id,slot.attempt).run();
  return reply({url});
}

function invoiceSubscription(invoice) {
  return id(invoice.parent?.subscription_details?.subscription ?? invoice.subscription);
}

async function paidPeriod(stripe,invoiceId,subscription,customer,price,verifiedInvoice) {
  if (!invoiceId) return 0;
  const invoice=verifiedInvoice ?? await stripe.invoices.retrieve(invoiceId);
  if (invoice.status!=='paid' || invoice.amount_paid<=0 || invoice.currency!=='usd' || id(invoice.customer)!==customer
      || invoiceSubscription(invoice)!==subscription) return 0;
  const lines=await stripe.invoices.listLineItems(invoiceId,{limit:100});
  if (lines.has_more) throw new Error('Ambiguous invoice lines');
  return Math.max(0,...lines.data.filter(line => id(line.pricing?.price_details?.price ?? line.price)===price
    && !line.parent?.subscription_item_details?.proration && line.amount>0)
    .map(line=>line.period.end));
}

async function recordInitialInvoice(db,stripe,config,invoiceId,subscriptionId,customer,choice,price) {
  const probe=!config.livemode;
  await captureFunnel(db,'payment_success',probe,async()=>{
    const invoice=await stripe.invoices.retrieve(invoiceId,{expand:['payments']});
    if (invoice.id!==invoiceId || invoice.livemode!==config.livemode || invoice.billing_reason!=='subscription_create'
        || invoice.status!=='paid' || invoice.amount_paid<=0 || invoice.paid_out_of_band===true) return;
    const paidByStripe=payment=>payment.status==='paid' && payment.amount_paid>0
      && payment.payment?.type==='payment_intent' && Boolean(id(payment.payment.payment_intent));
    let verified=invoice.payments?.data?.some(paidByStripe);
    if (!verified && (!invoice.payments || invoice.payments.has_more)) {
      for await (const payment of stripe.invoicePayments.list({invoice:invoiceId,limit:100})) {
        if (paidByStripe(payment)) { verified=true; break; }
      }
    }
    if (!verified || !(await paidPeriod(stripe,invoiceId,subscriptionId,customer,price,invoice))) return;
    const attempt=await captureFunnel(db,'payment_attribution',probe,async()=>{
      const sessions=await stripe.checkout.sessions.list({subscription:subscriptionId,limit:2});
      if (sessions.has_more || sessions.data.length>1) throw new Error('Ambiguous subscription checkout');
      const session=sessions.data[0];
      if (session?.livemode===config.livemode && id(session.customer)===customer && id(session.subscription)===subscriptionId) {
        return linkedAttempt(db,session.id);
      }
    });
    await recordBillingEvidence(db,'payment_success',probe,{
      plan:checkoutMetricPlan(choice),attempt,purchase_ref:await purchaseReference('subscription',subscriptionId),
    },`invoice:${invoiceId}`);
  });
}

async function recordPaidUse(db,sub,probe,feature,exportId) {
  await captureFunnel(db,'paid_use_success',probe,async()=>{
    // A single-credit settlement belongs to the credit, even when the account
    // also has a subscription. For batch ZIPs the quota rows share one commit.
    const evidence=await db.prepare(`SELECT b.subscription_id,b.plan,c.payment_intent
      FROM remix_billing_accounts b LEFT JOIN remix_wav_exports e
        ON e.google_sub=b.google_sub AND e.export_id=? AND e.state='committed'
      LEFT JOIN remix_export_credits c ON c.session_id=e.credit_session AND c.google_sub=b.google_sub
      WHERE b.google_sub=? AND (? IS NULL OR e.export_id IS NOT NULL)`).bind(exportId??null,sub,exportId??null).first();
    if (!evidence) return;
    const single=Boolean(evidence.payment_intent);
    if (!single && !evidence.subscription_id) return;
    const ref=await purchaseReference(single?'single':'subscription',single?evidence.payment_intent:evidence.subscription_id);
    // This step means first evidenced use of the purchased entitlement, not
    // the number of saves/downloads, and never a claim of browser delivery.
    await recordBillingEvidence(db,'paid_use_success',probe,{plan:single?'single':evidence.plan,feature,purchase_ref:ref},ref);
  });
}

async function syncSubscription(db,stripe,config,subscriptionId,invoiceId) {
  const subscription=await stripe.subscriptions.retrieve(subscriptionId);
  if (subscription.livemode!==config.livemode) throw new Error('Subscription mode mismatch');
  const customer=id(subscription.customer);
  const billing=await db.prepare('SELECT * FROM remix_billing_accounts WHERE customer_id = ?').bind(customer).first();
  if (!billing) return;
  const superseded=billing.subscription_id && billing.subscription_id!==subscriptionId
      && (billing.subscription_created>subscription.created || (billing.eligible && billing.paid_until>nowSeconds()));
  const item=subscription.items?.data?.length===1 ? subscription.items.data[0] : null;
  const choice=Object.keys(choices).find(key=>config.prices[key]===item?.price?.id) ?? config.legacyPrices?.[item?.price?.id];
  if (superseded && (!invoiceId || !choice)) return;
  if (!choice) throw new Error('Subscription price mismatch');
  // invoiceId is supplied only by the signed invoice.paid webhook. Historical
  // payment evidence does not depend on which subscription is active today.
  if (invoiceId) await recordInitialInvoice(db,stripe,config,invoiceId,subscriptionId,customer,choice,item.price.id);
  if (superseded) return;
  const active=subscription.status==='active' || subscription.status==='past_due';
  const paid=active ? await paidPeriod(stripe,invoiceId ?? id(subscription.latest_invoice),subscriptionId,customer,item.price.id) : 0;
  const previous=billing.subscription_id===subscriptionId ? billing.paid_until : 0;
  const eligible=active && !subscription.pause_collection ? 1 : 0;
  const update=await db.prepare(`UPDATE remix_billing_accounts SET subscription_id=?,subscription_created=?,plan=?,cycle_anchor=?,
    paid_until=?,ever_paid=MAX(ever_paid,?),eligible=?,revision=revision+1 WHERE customer_id=? AND revision=?`)
    .bind(subscriptionId,subscription.created,choices[choice].plan,subscription.start_date,Math.max(previous,paid),Number(paid>0),eligible,customer,billing.revision).run();
  if (update.meta.changes!==1) throw new Error('Concurrent subscription observation');
}

async function webhook(request,env,stripe,config) {
  let event;
  try {
    const payload=await boundedBody(request,1048576);
    event=await stripe.webhooks.constructEventAsync(payload,request.headers.get('Stripe-Signature'),env.STRIPE_WEBHOOK_SECRET,undefined,Stripe.createSubtleCryptoProvider());
  } catch { return fail(400,'invalid_webhook'); }
  if (event.livemode!==config.livemode || (event.account && event.account!==config.account)) return fail(400,'wrong_webhook_scope');
  const db=env.DB;
  if (await db.prepare('SELECT event_id FROM remix_stripe_events WHERE event_id = ?').bind(event.id).first()) return reply({received:true});
  const type=event.type, object=event.data.object;
  if (riskEvents.has(type)) {
    const charge=object.object==='charge' ? object : object.charge ? await stripe.charges.retrieve(id(object.charge)) : null;
    const customer=id(charge?.customer);
    if(charge?.payment_intent)await db.prepare('UPDATE remix_export_credits SET revoked=1 WHERE payment_intent=?').bind(id(charge.payment_intent)).run();
    if (customer) await db.prepare('UPDATE remix_billing_accounts SET risk_hold=1, revision=revision+1 WHERE customer_id=?').bind(customer).run();
  } else if (type==='checkout.session.expired' || type==='checkout.session.async_payment_failed') {
    await db.prepare('DELETE FROM remix_checkout WHERE stripe_id=?').bind(object.id).run();
  } else if (paidEvents.has(type) || lifecycleEvents.has(type)) {
    let subscription;
    let invoice;
    if (object.object==='invoice') { subscription=invoiceSubscription(object); if(type==='invoice.paid') invoice=object.id; }
    if (object.object==='subscription') subscription=object.id;
    if (object.object==='checkout.session' && object.payment_status==='paid') subscription=id(object.subscription);
    if(object.object==='checkout.session' && object.mode==='payment' && object.payment_status==='paid') {
      if(await fulfillSingle(db,stripe,config,object.id)) {
        const probe=!config.livemode;
        await captureFunnel(db,'payment_success',probe,async()=>{
          const credit=await db.prepare('SELECT payment_intent FROM remix_export_credits WHERE session_id=?').bind(object.id).first();
          if (!credit) throw new Error('Missing canonical single order');
          const attempt=await captureFunnel(db,'payment_attribution',probe,()=>linkedAttempt(db,object.id));
          await recordBillingEvidence(db,'payment_success',probe,{
            plan:'single',attempt,purchase_ref:await purchaseReference('single',credit.payment_intent),
          },`intent:${credit.payment_intent}`);
        });
        await db.prepare('DELETE FROM remix_checkout WHERE stripe_id=?').bind(object.id).run();
      } else throw Error('Unverified single payment');
    }
    if (subscription) await syncSubscription(db,stripe,config,subscription,invoice);
  }
  await db.prepare('INSERT OR IGNORE INTO remix_stripe_events (event_id,processed_at) VALUES (?,?)').bind(event.id,nowSeconds()).run();
  return reply({received:true});
}

const tiers = Object.freeze({single:'single',plus:'plus_month',studio:'studio_month','plus-annual':'plus_year','studio-annual':'studio_year'});
const redirect = location => new Response(null,{status:303,headers:{Location:location,'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
const page = (message,action='') => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Billing | AI Song Remixer</title><main><h1>Subscription billing</h1><p>${message}</p>${action}<p><a href="/pricing">Back to pricing</a> · <a href="/account">Account</a></p></main></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Strict-Transport-Security':'max-age=31536000','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://checkout.stripe.com https://billing.stripe.com"}});
const unavailable = () => page('Billing could not be opened. Return to pricing or check your account.');

export async function handleBilling(request,env,url) {
  const path=url.pathname;
  const purchase=path==='/api/pay/checkout', manage=path==='/api/pay/portal';
  const returning=path==='/api/pay/return' && request.method==='GET';
  const confirmation=(purchase || manage) && request.method==='GET';
  const form=(purchase || manage) && request.method==='POST' && request.headers.get('Content-Type')?.split(';')[0]==='application/x-www-form-urlencoded';
  const browser=returning || confirmation || form;
  const tier=url.searchParams.get('plan');
  const probe=siteRequestIsProbe(request,env);
  const attempt=purchase && browser && validCheckoutAttempt(url.searchParams.get('checkout_attempt'))
    ? url.searchParams.get('checkout_attempt') : null;
  const params=new URLSearchParams();
  if (attempt) params.set('checkout_attempt',attempt);
  if (probe) params.set('shipsite_qa','1');
  // Only the browser confirmation flow is observed here. Native JSON checkout
  // reports the outcome in the calling page, including transport failures.
  async function observe(name) {
    if (!attempt || !Object.hasOwn(tiers,tier) || !env.DB || request.headers.get('DNT')==='1' || request.headers.get('Sec-GPC')==='1') return;
    try {
      await recordCheckoutEvent(env.DB,name,path,{plan:checkoutMetricPlan(tiers[tier]),...(probe?{probe:1}:{})},attempt);
    } catch (error) { console.error('Checkout event could not be stored',error); }
  }
  try {
    const config=settings(env);
    const signIn=Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
    const ready=config?.enabled===true && signIn && Boolean(config.intro);
    if (request.method==='GET' && (path==='/api/pay/plan' || path==='/api/pay/config')) return reply({enabled:ready,checkout_ready:ready,plans:{free:{versions:freeVersions,wav:0,presets:0,batch:false},...Object.fromEntries(Object.entries(tiers).map(([tier,choice])=>[tier,{...choices[choice],...paidPlans[choices[choice].plan]}]))}});
    if (browser) {
      if (form && request.headers.get('Origin')!==url.origin) return unavailable();
      if (!config || (purchase && (!ready || !Object.hasOwn(tiers,tier)))) {
        await observe('checkout_error');
        return unavailable();
      }
      const user=await readGoogleSession(request,env);
      const suffix=params.size?'&amp;'+params.toString().replaceAll('&','&amp;'):'';
      const destination=manage?'/api/pay/portal':purchase?`/api/pay/checkout?plan=${tier}${suffix}`:'/account';
      if (!user) {
        await observe('checkout_login_required');
        return page('Sign in with Google to continue.',signIn && !returning?`<p><a href="/api/auth/google/start?billing=${manage?'portal':tier}${suffix}">Sign in with Google</a></p>`:'<p><a href="/account">Go to your account</a></p>');
      }
      const stripe=new Stripe(env.STRIPE_SECRET_KEY,{timeout:10000,maxNetworkRetries:0,httpClient:Stripe.createFetchHttpClient()});
      if (returning) {
        const sessionId=url.searchParams.get('session_id');
        const billing=await account(env.DB,user.google_sub);
        if (billing && /^cs_(?:test|live)_[a-zA-Z0-9]+$/.test(sessionId ?? '')) {
          const session=await stripe.checkout.sessions.retrieve(sessionId);
          if (session.livemode===config.livemode && session.mode==='subscription' && id(session.customer)===billing.customer_id && session.status==='complete' && session.payment_status==='paid' && id(session.subscription)) await syncSubscription(env.DB,stripe,config,id(session.subscription));
        }
        return redirect('/pricing?checkout=returned');
      }
      const billing=manage?await account(env.DB,user.google_sub):null;
      if (manage && !billing?.customer_id) return page('There is no Stripe subscription to manage for this account.');
      if (confirmation) return page(manage?'Manage or cancel your subscription on Stripe.':`Continue to Stripe to review ${tier.replace('-', ' ')} pricing and payment details.`,`<form method="post" action="${destination}"><button name="continue" value="1">Continue to Stripe</button></form>`);
      if (purchase) {
        if (probe && env.SHIPSITE_ENVIRONMENT==='production') {
          await observe('checkout_error');
          return unavailable();
        }
        const response=await checkout(env.DB,stripe,config,user,tiers[tier],url.origin,measurementAttempt(request,attempt));
        const data=await response.json();
        if (response.ok && safeStripeUrl(data.url,'checkout.stripe.com')) return redirect(data.url);
        await observe('checkout_error');
        if (data.error==='manage_existing_subscription') return redirect('/api/pay/portal');
        return unavailable();
      }
      const portal=await stripe.billingPortal.sessions.create({customer:billing.customer_id,return_url:url.origin+'/account'});
      const location=safeStripeUrl(portal.url,'billing.stripe.com');
      return location?redirect(location):unavailable();
    }
    const get=path==='/api/pay/config' || path==='/api/pay/access';
    if (request.method!==(get?'GET':'POST')) return fail(405,'method_not_allowed');
    if (!get && path!=='/api/pay/webhook' && request.headers.get('Origin')!==url.origin) return fail(403,'invalid_origin');
    if (path==='/api/pay/config') return reply({enabled:config?.enabled===true});
    if (!config) return fail(503,'billing_unavailable');
    const stripe=new Stripe(env.STRIPE_SECRET_KEY,{timeout:10000,maxNetworkRetries:0,httpClient:Stripe.createFetchHttpClient()});
    if (path==='/api/pay/webhook') return await webhook(request,env,stripe,config);
    const user=await readGoogleSession(request,env);
    if (!user) return fail(401,'sign_in_required');
    if (path==='/api/pay/access') return reply(await getRemixAccess(env.DB,user.google_sub));
    if (path==='/api/pay/portal') {
      const billing=await account(env.DB,user.google_sub);
      if (!billing) return fail(404,'customer_not_found');
      const portal=await stripe.billingPortal.sessions.create({customer:billing.customer_id,return_url:url.origin+'/account'});
      const location=safeStripeUrl(portal.url,'billing.stripe.com');
      return location ? new Response(null,{status:303,headers:{Location:location,'Cache-Control':'no-store'}}) : fail(503,'portal_unavailable');
    }
    let body;
    try { body=JSON.parse(await boundedBody(request,8192)); }
    catch { return fail(400,'invalid_request'); }
    if (path==='/api/pay/checkout') {
      if (probe && env.SHIPSITE_ENVIRONMENT==='production') return fail(403,'qa_checkout_disabled');
      if (config.enabled!==true) return fail(503,'checkout_unavailable');
      if (typeof body?.choice!=='string' || !Object.hasOwn(choices,body.choice)) return fail(400,'unknown_plan');
      return await checkout(env.DB,stripe,config,user,body.choice,url.origin,
        measurementAttempt(request,body.checkout_attempt ?? url.searchParams.get('checkout_attempt')));
    }
    if (path==='/api/pay/preset/delete') {
      if (typeof body?.name!=='string' || body.name.length>40) return fail(400,'invalid_preset');
      await env.DB.prepare('DELETE FROM remix_presets WHERE google_sub=? AND name=?').bind(user.google_sub,body.name).run();
      return reply({ok:true});
    }
    if (path==='/api/pay/preset') {
      const preset=parsePreset(body);
      if (!preset) return fail(400,'invalid_preset');
      if (!(await savePreset(env.DB,user.google_sub,preset))) return fail(409,'preset_allowance_unavailable');
      await recordPaidUse(env.DB,user.google_sub,probe,'preset_saved');
      return reply({ok:true});
    }
    if (typeof body?.exportId!=='string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(body.exportId)) return fail(400,'invalid_export');
    if (path.startsWith('/api/pay/wav/batch/')) {
      const action=path.slice(path.lastIndexOf('/')+1);
      return await settleWavBatch(env.DB,user.google_sub,body.exportId,body.count,action,
        action==='commit' ? ()=>recordPaidUse(env.DB,user.google_sub,probe,'batch_wav_quota_committed',`${body.exportId}:${body.count}:0`) : undefined)
        ? reply({ok:true}) : fail(409,'wav_batch_unavailable');
    }
    const ok=path.endsWith('/reserve')
      ? await reserveWav(env.DB,user.google_sub,body.exportId)
      : await settleWav(env.DB,user.google_sub,body.exportId,path.endsWith('/commit'),
        ()=>recordPaidUse(env.DB,user.google_sub,probe,'wav_quota_committed',body.exportId));
    return ok ? reply({ok:true}) : fail(409,'wav_allowance_unavailable');
  } catch {
    if (browser && (!form || request.headers.get('Origin')===url.origin)) await observe('checkout_error');
    return browser ? unavailable() : fail(503,'billing_unavailable');
  }
}
