'use client';
import {useRemixCheckout} from '@/lib/use-remix-checkout';
import {useEffect, useRef} from 'react';
import {track} from '@/lib/shipsite-events';
import {observePaidCards} from '@/lib/remix-metrics';
import {paidPlans,checkoutChoices,plusIntroCents,singleExport} from '@/lib/remix-plans.mjs';
const money=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:cents%100===0?0:2}).format(cents/100);
const offers=[
  {plan:'single',feature:'wav',title:'Single WAV export',detail:`${money(singleExport.amount)} once · No subscription`},
  {plan:'plus',feature:'workspace',title:`Plus · ${paidPlans.plus.versions} versions & saved presets`,detail:`${money(plusIntroCents)} first month, then ${money(checkoutChoices.plus_month.amount)}/month`},
  {plan:'studio',feature:'batch',title:'Studio · Batch ZIP export',detail:`${money(checkoutChoices.studio_month.amount)}/month · ${paidPlans.studio.versions} versions`},
] as const;
export function RemixPurchaseOptions({disabled=false}:{disabled?:boolean}){
 const {availability,ready,pending,message,subscribe}=useRemixCheckout();
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>observePaidCards(root.current?.querySelectorAll('[data-purchase-plan]') ?? [], card=>{
   const tier=card.getAttribute('data-purchase-plan');
   if(tier!=='single' && tier!=='plus' && tier!=='studio') return null;
   const plan=tier==='single' ? tier : `${tier}_monthly`;
   return {plan,offer_id:plan,where:'tool',moment:'tool'};
 },'editor'),[]);
 return <div className="remix-purchase-options" ref={root}>
   <div className="remix-locked-tools" aria-label="Optional remix upgrades">
    {offers.map(offer=><button type="button" key={offer.plan} data-purchase-plan={offer.plan}
      disabled={disabled||!ready||pending!==null} aria-busy={pending===offer.plan}
      onClick={event=>{track('paid_feature_attempt',{feature:offer.feature,plan:offer.plan});track('upgrade_click',{feature:offer.feature,plan:offer.plan});void subscribe(offer.plan,false,{trusted:event.nativeEvent.isTrusted});}}>
      <strong>{offer.title}</strong><span>{pending===offer.plan?'Opening checkout…':offer.detail}</span>
    </button>)}
   </div>
   <p role="status" className="pricing-feedback">{message || (availability==='unavailable'?'Checkout is currently unavailable. Please try again shortly.':'')}</p>
 </div>;
}
