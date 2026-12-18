'use client';

import {useRemixCheckout} from '@/lib/use-remix-checkout';
import {track} from '@/lib/shipsite-events';
import {observePaidCards} from '@/lib/remix-metrics';
import {useEffect, useRef, useState} from 'react';
import {useAccount} from '@/components/AccountArea';
import {checkoutChoices, freeVersions, paidPlans, plusIntroCents, singleExport} from '@/lib/remix-plans.mjs';
import {RemixIcon} from './RemixIcon';

const tiers = [
  {id: 'free', name: 'Free', icon: 'play-circle', summary: 'For remixing and downloading MP3s without an account.'},
  {id: 'plus', name: paidPlans.plus.name, icon: 'waveform', summary: 'For creators who want more versions and lossless exports.'},
  {id: 'studio', name: paidPlans.studio.name, icon: 'sliders-horizontal', summary: 'For creators who compare more versions and export them together.'},
] as const;

const includedFeatures = [
  'All 5 live remix presets',
  'Live A/B comparison',
  'Clip playback, looping and fades',
  'Full-song and clip MP3 downloads',
];

const wholeDollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', minimumFractionDigits: 0});
const exactDollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
const dollars = (cents: number) => (cents % 100 === 0 ? wholeDollars : exactDollars).format(cents / 100);

export function PricingPlans({home = false}: {home?: boolean}) {
  const account = useAccount();
  const [annual, setAnnual] = useState(false);
  const {availability,pending,message,subscribe}=useRemixCheckout(home);
  const resumed=useRef(false);
  const grid=useRef<HTMLDivElement>(null);
  const Heading = home ? 'h3' : 'h2';

  useEffect(() => observePaidCards(grid.current?.querySelectorAll('[data-tier]:not([data-tier="free"])') ?? [], card => {
    const tier = card.getAttribute('data-tier');
    if (tier !== 'plus' && tier !== 'studio' && tier !== 'single') return null;
    const plan = tier === 'single' ? tier : `${tier}_${annual ? 'yearly' : 'monthly'}`;
    return {plan, offer_id: plan, where: 'pricing', moment: 'pricing'};
  }, 'pricing'), [annual]);

  useEffect(()=>{
    if (typeof IntersectionObserver !== 'function') return;
    const seen=new Set<Element>();
    const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting&&!seen.has(entry.target)){
      seen.add(entry.target);track('plan_view',{plan:['plus','studio'].includes((entry.target as HTMLElement).dataset.tier??'')?`${(entry.target as HTMLElement).dataset.tier}_${annual?'yearly':'monthly'}`:((entry.target as HTMLElement).dataset.tier??'single')});
    }}},{threshold:.35});
    grid.current?.querySelectorAll('[data-tier]').forEach(el=>observer.observe(el));
    return ()=>observer.disconnect();
  },[annual]);
  useEffect(()=>{
    if(resumed.current || home || account.status!=='signed-in' || availability!=='ready')return;
    const url=new URL(location.href);const tier=url.searchParams.get('resume_checkout');
    if(!tier || !['single','plus','studio','plus-annual','studio-annual'].includes(tier))return;
    resumed.current=true;
    const attempt=url.searchParams.get('checkout_attempt');
    const yearly=tier.endsWith('-annual');setAnnual(yearly);
    url.searchParams.delete('resume_checkout');url.searchParams.delete('checkout_attempt');history.replaceState(history.state,'',url.pathname+url.search+url.hash);
    void subscribe(tier.replace('-annual','') as 'plus'|'studio'|'single',yearly,{resume:attempt});
  },[account.status,availability,home]);

  return <div className="pricing-plans" ref={grid}>
    <div className="pricing-controls">
      <div className="billing-toggle" role="group" aria-label="Billing period">
        <button type="button" aria-pressed={!annual} disabled={pending !== null} onClick={() => setAnnual(false)}>Monthly</button>
        <button type="button" aria-pressed={annual} disabled={pending !== null} onClick={() => setAnnual(true)}>Yearly</button>
      </div>
      <span>Prices in USD</span>
    </div>
    <div className="pricing-grid">
      {tiers.map(tier => {
        const {id, name, icon, summary} = tier;
        const current = account.status === 'signed-in' && account.plan === id;
        const subscriber = account.status === 'signed-in' && account.subscription;
        const paid = id !== 'free';
        const monthly = paid ? checkoutChoices[`${id}_month`].amount : 0;
        const yearly = paid ? checkoutChoices[`${id}_year`].amount : 0;
        const intro = id === 'plus' && !annual;
        const amount = annual ? Math.round(yearly / 12) : monthly;
        const offer = intro ? `Get ${name} — ${dollars(plusIntroCents)} first month, then ${dollars(monthly)}/month`
          : `Get ${name} — ${dollars(annual ? yearly : monthly)}/${annual ? 'year' : 'month'}`;
        const features = [
          paid ? `${paidPlans[id].versions} independently editable, named versions` : `${freeVersions} independent versions`,
          ...includedFeatures,
          ...(paid ? [`${paidPlans[id].wav} WAV exports per month`, `${paidPlans[id].presets} saved presets`] : []),
          ...(paid && paidPlans[id].batch ? ['Batch MP3 and WAV downloads as ZIP'] : []),
        ];

        return <article className="pricing-card" data-tier={id} aria-labelledby={`plan-${id}`} key={id}>
          <div className="pricing-card-top">
            <span className="pricing-plan-icon"><RemixIcon name={icon} /></span>
            {current ? <span className="pricing-plan-label">Current plan</span>
              : id === 'plus' ? <span className="pricing-plan-label">Recommended</span> : null}
          </div>
          <Heading id={`plan-${id}`}>{name}</Heading>
          <p className="pricing-summary">{summary}</p>
          <div className="pricing-quote">
            <p className="pricing-amount"><strong>{dollars(intro ? plusIntroCents : amount)}</strong>{intro ? <span> first month · <s>{dollars(monthly)}</s></span> : paid && <span> / month</span>}</p>
            <p className="pricing-billing-note">{!paid ? 'Free with no subscription'
              : annual ? <>{dollars(yearly)} billed yearly <span>· Save {dollars(monthly * 12 - yearly)}</span></>
                : intro ? `Then ${dollars(monthly)}/mo · First-time subscribers only` : 'Billed monthly'}</p>
          </div>
          {paid && <p className="pricing-includes">Everything in Free</p>}
          <ul className="pricing-features">{features.map(feature => <li key={feature}>{feature}</li>)}</ul>
          <div className="pricing-action">
            {!paid ? <a className="site-button" href={home ? '#song-remix' : '/#song-remix'}>Start a free remix</a>
              : subscriber ? <form action="/api/pay/portal" method="post"><button type="submit">Manage subscription</button></form>
                : <a className="site-button" href={`/api/pay/checkout?plan=${id}${annual ? '-annual' : ''}`} rel="nofollow" data-remix-native-checkout="" data-shipsite-checkout data-product={`${id}${annual ? '-annual' : ''}`} data-shipsite-cta data-shipsite-moment="page"
                      aria-disabled={availability !== 'ready' || account.status === 'loading' || pending !== null}
                      onClick={(event) => {
                        event.preventDefault();
                        if (availability === 'ready' && account.status !== 'loading' && pending === null) void subscribe(id,annual,{trusted:event.nativeEvent.isTrusted});
                      }}>
                  {offer}
                </a>}
            {pending === id && <p className="pricing-feedback" role="status">Connecting to Stripe…</p>}
          </div>
        </article>;
      })}
    </div>
    <article id="single-export" className="pricing-card single-export-card" data-tier="single" aria-labelledby="single-title">
      <Heading id="single-title">Single WAV export</Heading>
      <p>One finished edit, no subscription.</p>
      <p className="pricing-amount"><strong>$4.99</strong> once</p>
      <ul><li>One full-song or selected-clip WAV export</li><li>All free editing features included</li><li>Credit stays in your account until used</li><li>No automatic renewal; no saved presets or batch export</li></ul>
      <a className="site-button" href="/api/pay/checkout?plan=single" data-remix-native-checkout="" aria-disabled={availability!=='ready'||account.status==='loading'||pending!==null}
        onClick={event=>{event.preventDefault();if(availability==='ready'&&account.status!=='loading'&&pending===null)void subscribe('single',false,{trusted:event.nativeEvent.isTrusted});}}>Buy one WAV export — $4.99</a>
    </article>
    <div className="pricing-billing-terms">
      <p>Cancel in <a href="/account">your account</a> under Manage subscription to stop the next renewal. Paid access normally continues through the period already paid for.</p>
      <p>To request a refund, <a href="/contact">contact us</a> with the charge date and Stripe receipt reference. Requests are reviewed individually.</p>
    </div>
    <p className="pricing-feedback" role="status">{message || (availability === 'unavailable' ? 'Checkout is currently unavailable.' : '')}</p>
  </div>;
}
