'use client';
import {useRemixCheckout} from '@/lib/use-remix-checkout';
import {track} from '@/lib/shipsite-events';
import {observeCheckoutCards} from '@/lib/remix-metrics';
import {useEffect,useRef} from 'react';
import {paidPlans,checkoutChoices,plusIntroCents,singleExport,showSingleExport} from '@/lib/remix-plans.mjs';
const money=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:cents%100===0?0:2}).format(cents/100);
const offers=[
 {plan:'single',feature:'wav',title:'Single WAV export',price:money(singleExport.amount),period:'one-time payment',note:'No subscription or automatic renewal',cta:'Get one WAV export',features:['All free MP3 editing features','1 full-song or selected-clip WAV export','Credit stays available until used']},
 {plan:'plus',feature:'workspace',title:'Plus',price:money(plusIntroCents),period:'first month',note:`Then ${money(checkoutChoices.plus_month.amount)}/month · First-time subscribers`,cta:'Get Plus',features:['All free editing features','Nightcore & Slowed + Reverb MP3 exports',`${paidPlans.plus.versions} independently editable, named versions`,`${paidPlans.plus.wav} WAV exports per month`,`${paidPlans.plus.presets} saved presets to reuse your settings`]},
 {plan:'studio',feature:'batch',title:'Studio',price:money(checkoutChoices.studio_month.amount),period:'per month',note:'Monthly subscription · Cancel anytime',cta:'Get Studio',features:['All free editing features','Nightcore & Slowed + Reverb MP3 exports',`${paidPlans.studio.versions} independently editable, named versions`,`${paidPlans.studio.wav} WAV exports per month`,`${paidPlans.studio.presets} saved presets`,'Batch MP3 and WAV export as ZIP']},
] as const;
export function RemixPurchaseOptions({disabled=false}:{disabled?:boolean}){
 const {availability,ready,pending,message,subscribe}=useRemixCheckout();
 const cards=useRef<HTMLElement>(null);
 useEffect(()=>observeCheckoutCards(cards.current,'article[data-tier]','tool',card=>card.dataset.tier??''),[]);
 return <section ref={cards} className="remix-purchase-options" aria-labelledby="remix-upgrades-heading">
  <div className="remix-upgrades-heading"><div><h3 id="remix-upgrades-heading">Choose your next step</h3><p>Classic-mode MP3 exports stay free. Plus unlocks Nightcore and Slowed + Reverb MP3 exports and is recommended for more versions, saved presets and monthly WAV exports.</p></div><a href="/pricing">Compare all plans</a></div>
  <div className="remix-offer-grid">
   {offers.filter(offer=>offer.plan!=='single'||showSingleExport).map(offer=><article key={offer.plan} data-tier={offer.plan} className={`remix-offer-card${offer.plan==='plus'?' is-recommended':''}`} aria-labelledby={`remix-offer-${offer.plan}`}>
    <div className="remix-offer-title"><h4 id={`remix-offer-${offer.plan}`}>{offer.title}</h4>{offer.plan==='plus'?<span className="remix-offer-badge">Recommended</span>:null}</div>
    <p className="remix-offer-price"><strong>{offer.price}</strong><span>{offer.period}</span></p>
    <p className="remix-offer-note">{offer.note}</p>
    <ul>{offer.features.map(feature=><li key={feature}>{feature}</li>)}</ul>
    <button type="button" data-purchase-plan={offer.plan} disabled={disabled||!ready||pending!==null} aria-busy={pending===offer.plan} className={offer.plan==='plus'?'remix-offer-primary':''}
      onClick={()=>{track('paid_feature_attempt',{feature:offer.feature,plan:offer.plan});track('upgrade_click',{feature:offer.feature,plan:offer.plan});void subscribe(offer.plan);}}>
      {pending===offer.plan?'Opening checkout…':offer.cta}
    </button>
   </article>)}
  </div>
  <p className="remix-offer-footnote">Subscription WAV allowances reset monthly. WAV does not restore detail lost from an MP3 source.</p>
  <p role="status" className="pricing-feedback">{message || (availability==='unavailable'?'Checkout is currently unavailable. Please try again shortly.':'')}</p>
 </section>;
}
