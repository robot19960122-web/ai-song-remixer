import {fulfillSingle,reserveSingle,settleSingle,revokeCredits} from './single-export.mjs';
import Stripe from 'stripe';
import {readGoogleSession} from './google-auth.mjs';
import {getRemixAccess, parsePreset, reserveWav, savePreset, settleWav, settleWavBatch} from './remix-entitlements.mjs';
import {checkoutChoices as choices, paidPlans, freeVersions, checkoutSummary, oneTimeChoices} from '../lib/remix-plans.mjs';
import {checkoutMetricPlan, recordCheckoutEvent, siteRequestIsProbe, validCheckoutAttempt,writeSiteEvent} from './site-events.mjs';

const paidEvents = new Set(['invoice.paid','checkout.session.completed','checkout.session.async_payment_succeeded']);
const lifecycleEvents = new Set(['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','invoice.payment_failed']);
const riskEvents = new Set(['charge.refunded','charge.dispute.created','radar.early_fraud_warning.created']);
const paths = new Set(['/api/pay/config','/api/pay/plan','/api/pay/return','/api/pay/checkout','/api/pay/portal','/api/pay/webhook',
  '/api/pay/access','/api/pay/credit/reserve','/api/pay/credit/commit','/api/pay/credit/release','/api/pay/wav/reserve','/api/pay/wav/commit','/api/pay/wav/release','/api/pay/preset','/api/pay/preset/delete',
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
      || Object.keys(choices).some(choice => !oneTimeChoices.includes(choice) && !/^price_\w+$/.test(config.prices?.[choice] ?? ''))) return null;
  config.singlePrice=config.prices?.single;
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

async function evidenceRef(value) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode('billing-evidence:'+value));
  return Array.from(new Uint8Array(digest), byte=>byte.toString(16).padStart(2,'0')).join('');
}

// Keep analytics failures out of the customer response and webhook acknowledgement.
// The marker also distinguishes trusted evidence from same-named public events.
async function billingEvidence(db,config,stage,key,properties) {
  const base = {server_evidence:'billing_v1',...(!config.livemode?{probe:1}:{})};
  try {
    await writeSiteEvent(db,stage,'/pricing',{...base,...await properties()},`billing-v1:${config.livemode}:${stage}:${key}`);
  } catch {
    console.warn('billing-evidence-gap',stage);
    try {
      await writeSiteEvent(db,'billing_evidence_gap','/pricing',{...base,stage},`billing-gap:${config.livemode}:${stage}:${new Date().toISOString().slice(0,10)}`);
    } catch { /* The report still must not infer zero from absent rows. */ }
  }
}

async function checkout(db,stripe,config,user,choice,origin,journey) {
  const observeCreated = (sessionId, originalJourney) => billingEvidence(db,config,'checkout_created',sessionId,async()=>({
    plan:checkoutMetricPlan(choice), checkout_ref:await evidenceRef('checkout:'+sessionId),
    ...(validCheckoutAttempt(originalJourney)?{journey:originalJourney}:{}),
  }));
  const priceSpec=choices[choice];
  if (!priceSpec) return fail(400,'unknown_plan');
  const billing=await stripeCustomer(db,stripe,user);
  if (!billing || billing.risk_hold) return fail(409,'billing_review');
  const oneTime=oneTimeChoices.includes(choice);
  if (!oneTime && billing.subscription_id) {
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
        if (url && validCheckoutAttempt(slot.measurement_journey)) await observeCreated(old.id,slot.measurement_journey);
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
    const slotValues = [user.google_sub,crypto.randomUUID(),choice,nowSeconds()];
    try {
      await db.prepare('INSERT OR IGNORE INTO remix_checkout (google_sub, attempt, choice, created_at, measurement_journey) VALUES (?, ?, ?, ?, ?)')
        .bind(...slotValues,validCheckoutAttempt(journey)?journey:null).run();
    } catch {
      // A schema rollout issue must not change the existing checkout flow.
      console.warn('billing-evidence-gap','checkout_journey');
      await db.prepare('INSERT OR IGNORE INTO remix_checkout (google_sub, attempt, choice, created_at) VALUES (?, ?, ?, ?)').bind(...slotValues).run();
    }
    slot=await getSlot();
  }
  if (!slot || slot.choice !== choice || slot.created_at + 3600 < nowSeconds()) return fail(409,'checkout_in_progress');
  let line;
  if (oneTime) {
    // Dynamic price and display name come entirely from the server catalog.
    line={price_data:{currency:'usd',unit_amount:priceSpec.amount,
      product_data:{name:priceSpec.name,description:`${priceSpec.exports} ${priceSpec.exports===1?'credit':'credits'} for premium MP3 or WAV exports`}},quantity:1};
  } else {
    const price=await stripe.prices.retrieve(config.prices[choice]);
    if (!price.active || price.id!==config.prices[choice] || price.livemode!==config.livemode
        || price.unit_amount!==priceSpec.amount || price.currency!=='usd'
        || price.recurring?.interval!==priceSpec.interval || price.recurring?.interval_count!==1) return fail(503,'price_unavailable');
    line={price:price.id,quantity:1};
  }
  const discount=choice==='plus_month' && !billing.ever_paid ? config.intro : undefined;
  if (choice==='plus_month' && !billing.ever_paid && !discount) return fail(503,'price_unavailable');
  const session=await stripe.checkout.sessions.create({
    mode:oneTime?'payment':'subscription',
    ...(oneTime?{client_reference_id:slot.attempt,metadata:{catalog:'remix_exports_v1',remix_offer:choice}}:{}),
    adaptive_pricing:{enabled:false},
    integration_identifier:'ai-song-remixer-lwdrkzsx',
    custom_text:{submit:{message:checkoutSummary(choice,Boolean(discount))}},
    customer:billing.customer_id,
    line_items:[line],
    ...(discount?{discounts:[{coupon:discount}]}:{}),
    ...(config.automaticTax?{automatic_tax:{enabled:true}}:{}),
    success_url:origin+'/api/pay/return?session_id={CHECKOUT_SESSION_ID}',
    cancel_url:origin+'/pricing?checkout=cancelled',
  },{idempotencyKey:'remixer-checkout-'+slot.attempt});
  if (session.id) await observeCreated(session.id,slot.measurement_journey);
  const url=safeStripeUrl(session.url,'checkout.stripe.com');
  if (!url) return fail(503,'checkout_unavailable');
  await db.prepare('UPDATE remix_checkout SET stripe_id = ? WHERE attempt = ?').bind(session.id,slot.attempt).run();
  return reply({url});
}

function invoiceSubscription(invoice) {
  return id(invoice.parent?.subscription_details?.subscription ?? invoice.subscription);
}

async function paidInvoice(stripe,invoiceId,subscription,customer) {
  if (!invoiceId) return null;
  const invoice=await stripe.invoices.retrieve(invoiceId);
  if (invoice.status!=='paid' || !(invoice.amount_paid>0) || invoice.currency!=='usd' || id(invoice.customer)!==customer
      || invoiceSubscription(invoice)!==subscription) return null;
  const lines=await stripe.invoices.listLineItems(invoiceId,{limit:100});
  if (lines.has_more) throw new Error('Ambiguous invoice lines');
  return {invoice,lines:lines.data};
}

const linePrice = line => id(line.pricing?.price_details?.price ?? line.price);
const paidLine = line => !line.proration && !line.parent?.subscription_item_details?.proration && line.amount>0;
const choiceForPrice = (config,price) => price && (Object.keys(choices).find(key=>config.prices[key]===price)
  ?? (Object.hasOwn(config.legacyPrices ?? {},price)?config.legacyPrices[price]:undefined));

async function paidPeriod(stripe,invoiceId,subscription,customer,price) {
  const paid=await paidInvoice(stripe,invoiceId,subscription,customer);
  return Math.max(0,...(paid?.lines ?? []).filter(line => linePrice(line)===price
    && !line.parent?.subscription_item_details?.proration && line.amount>0).map(line=>line.period.end));
}

// Only the signed invoice.paid path calls this. Lifecycle sync and browser
// return may refresh access, but never confirm a funnel order.
async function observeInitialInvoice(db,stripe,config,object,subscription) {
  if (!subscription || (object.billing_reason && object.billing_reason!=='subscription_create')) return;
  let verified;
  let choice;
  let customer;
  try {
    customer=id(object.customer) ?? id((await stripe.subscriptions.retrieve(subscription)).customer);
    if (!customer || !await db.prepare('SELECT 1 FROM remix_billing_accounts WHERE customer_id=?').bind(customer).first()) return;
    verified=await paidInvoice(stripe,object.id,subscription,customer);
    const invoice=verified?.invoice;
    if (!invoice || invoice.id!==object.id || invoice.livemode!==config.livemode
        || invoice.billing_reason!=='subscription_create' || invoice.paid_out_of_band===true) return;
    const plans=new Set(verified.lines.filter(paidLine).map(line=>choiceForPrice(config,linePrice(line))).filter(key=>Object.hasOwn(choices,key) && !oneTimeChoices.includes(key)));
    if (plans.size!==1) return;
    [choice]=plans;
    // A paid invoice alone can also be the result of a manual/out-of-band mark.
    const payments=await stripe.invoicePayments.list({invoice:invoice.id,status:'paid',limit:100,expand:['data.payment.payment_intent']});
    if (payments.has_more) throw new Error('Incomplete payment evidence');
    const seen=new Set();
    let collected=0;
    for (const payment of payments.data) {
      const intent=payment.payment?.type==='payment_intent'?payment.payment.payment_intent:null;
      if (payment.status!=='paid' || payment.currency!=='usd' || !(payment.amount_paid>0)
          || !intent?.id || seen.has(intent.id) || intent.status!=='succeeded' || intent.livemode!==config.livemode
          || intent.currency!=='usd' || id(intent.customer)!==customer || !(intent.amount_received>=payment.amount_paid)) continue;
      seen.add(intent.id);
      collected+=payment.amount_paid;
    }
    if (collected<invoice.amount_paid) return;
  } catch {
    // Record the observation gap without turning it into a failed Stripe sync.
    await billingEvidence(db,config,'payment_success',object.id,()=>{throw new Error('Invoice evidence unavailable');});
    return;
  }
  let checkoutId;
  try {
    const sessions=await stripe.checkout.sessions.list({subscription,limit:2});
    if (!sessions.has_more && sessions.data.length===1) {
      const session=sessions.data[0];
      if (session.mode==='subscription' && session.livemode===config.livemode && id(session.customer)===customer && id(session.subscription)===subscription) checkoutId=session.id;
    }
  } catch { console.warn('billing-evidence-gap','payment_checkout_link'); }
  await billingEvidence(db,config,'payment_success','invoice:'+verified.invoice.id,async()=>({
    plan:checkoutMetricPlan(choice), entitlement_ref:await evidenceRef('subscription:'+subscription),
    ...(checkoutId?{checkout_ref:await evidenceRef('checkout:'+checkoutId)}:{}),
  }));
}

async function syncSubscription(db,stripe,config,subscriptionId,invoiceId) {
  const subscription=await stripe.subscriptions.retrieve(subscriptionId);
  if (subscription.livemode!==config.livemode) throw new Error('Subscription mode mismatch');
  const customer=id(subscription.customer);
  const billing=await db.prepare('SELECT * FROM remix_billing_accounts WHERE customer_id = ?').bind(customer).first();
  if (!billing) return;
  if (billing.subscription_id && billing.subscription_id!==subscriptionId
      && (billing.subscription_created>subscription.created || (billing.eligible && billing.paid_until>nowSeconds()))) return;
  const item=subscription.items?.data?.length===1 ? subscription.items.data[0] : null;
  const choice=Object.keys(choices).find(key=>config.prices[key]===item?.price?.id) ?? config.legacyPrices?.[item?.price?.id];
  if (!choice || !choices[choice]?.interval) throw new Error('Subscription price mismatch');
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
    if (id(charge?.payment_intent)) await revokeCredits(db,id(charge.payment_intent));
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
      const order=await fulfillSingle(db,stripe,config,object.id);
      if (!order) throw Error('Unverified single payment');
      await billingEvidence(db,config,'payment_success','intent:'+order.payment_intent,async()=>({
        plan:checkoutMetricPlan(order.choice), checkout_ref:await evidenceRef('checkout:'+order.session_id),
        entitlement_ref:await evidenceRef('single:'+order.session_id),
      }));
      await db.prepare('DELETE FROM remix_checkout WHERE stripe_id=?').bind(object.id).run();
    }
    if (subscription) await syncSubscription(db,stripe,config,subscription,invoice);
    if (type==='invoice.paid' && object.object==='invoice') await observeInitialInvoice(db,stripe,config,object,subscription);
  }
  await db.prepare('INSERT OR IGNORE INTO remix_stripe_events (event_id,processed_at) VALUES (?,?)').bind(event.id,nowSeconds()).run();
  return reply({received:true});
}

const tiers = Object.freeze({single:'single',creator:'creator',plus:'plus_month',studio:'studio_month','plus-annual':'plus_year','studio-annual':'studio_year'});
const redirect = location => new Response(null,{status:303,headers:{Location:location,'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
const page = (message,action='') => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Billing | AI Song Remixer</title><main><h1>Billing</h1><p>${message}</p>${action}<p><a href="/pricing">Back to pricing</a> · <a href="/account">Account</a></p></main></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Strict-Transport-Security':'max-age=31536000','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://checkout.stripe.com https://billing.stripe.com"}});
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
  const linkAllowed=request.headers.get('DNT')!=='1' && request.headers.get('Sec-GPC')!=='1';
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
          if(session.livemode===config.livemode && id(session.customer)===billing.customer_id) {
            try { await writeSiteEvent(env.DB,'checkout_return','/pricing',{status:session.status,payment_status:session.payment_status},'checkout-return:'+session.id); }
            catch { console.warn('billing-evidence-gap','checkout_return'); }
          }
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
        const response=await checkout(env.DB,stripe,config,user,tiers[tier],url.origin,linkAllowed?attempt:null);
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
      return await checkout(env.DB,stripe,config,user,body.choice,url.origin,linkAllowed?body.checkout_attempt:null);
    }
    // One successful use per entitlement for the conversion step, not one per
    // preset name, file, request, or retry. Keep noncanonical probes separate.
    const useConfig=probe?{...config,livemode:false}:config;
    const use=(feature)=>(entitlement)=>billingEvidence(env.DB,useConfig,'paid_feature_used',entitlement ?? `unlinked:${user.google_sub}`,async()=>({
      feature,...(entitlement?{entitlement_ref:await evidenceRef(entitlement)}:{}),
    }));
    if (path==='/api/pay/preset/delete') {
      if (typeof body?.name!=='string' || body.name.length>40) return fail(400,'invalid_preset');
      await env.DB.prepare('DELETE FROM remix_presets WHERE google_sub=? AND name=?').bind(user.google_sub,body.name).run();
      return reply({ok:true});
    }
    if (path==='/api/pay/preset') {
      const preset=parsePreset(body);
      if (!preset) return fail(400,'invalid_preset');
      return await savePreset(env.DB,user.google_sub,preset,use('presets')) ? reply({ok:true}) : fail(409,'preset_allowance_unavailable');
    }
    if (typeof body?.exportId!=='string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(body.exportId)) return fail(400,'invalid_export');
    if (path.startsWith('/api/pay/credit/')) {
      const ok=path.endsWith('/reserve')
        ? await reserveSingle(env.DB,user.google_sub,body.exportId,'mp3')
        : await settleSingle(env.DB,user.google_sub,body.exportId,path.endsWith('/commit'),use('premium_mode'),'mp3');
      return ok ? reply({ok:true}) : fail(409,'export_credit_unavailable');
    }
    if (path.startsWith('/api/pay/wav/batch/')) {
      const action=path.slice(path.lastIndexOf('/')+1);
      return await settleWavBatch(env.DB,user.google_sub,body.exportId,body.count,action,use('batch'))
        ? reply({ok:true}) : fail(409,'wav_batch_unavailable');
    }
    const ok=path.endsWith('/reserve')
      ? await reserveWav(env.DB,user.google_sub,body.exportId)
      : await settleWav(env.DB,user.google_sub,body.exportId,path.endsWith('/commit'),use('wav'));
    return ok ? reply({ok:true}) : fail(409,'wav_allowance_unavailable');
  } catch {
    if (browser && (!form || request.headers.get('Origin')===url.origin)) await observe('checkout_error');
    return browser ? unavailable() : fail(503,'billing_unavailable');
  }
}
