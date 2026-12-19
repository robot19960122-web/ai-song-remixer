'use client';
import {useRemixCheckout} from '@/lib/use-remix-checkout';
import {track} from '@/lib/shipsite-events';
import {paidPlans,checkoutChoices,plusIntroCents,singleExport} from '@/lib/remix-plans.mjs';
const money=(cents:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:cents%100===0?0:2}).format(cents/100);
const offers=[
  {plan:'single',feature:'wav',title:'Single WAV export',benefit:'Keep one full song or clip as WAV.',detail:`${money(singleExport.amount)} once · No subscription`},
  {plan:'plus',feature:'workspace',title:`Plus · ${paidPlans.plus.versions} versions & saved presets`,benefit:`Compare ${paidPlans.plus.versions} edits, reuse your settings and export ${paidPlans.plus.wav} WAVs/month.`,detail:`${money(plusIntroCents)} first month, then ${money(checkoutChoices.plus_month.amount)}/month`},
  {plan:'studio',feature:'batch',title:'Studio · Batch ZIP export',benefit:`Export versions together as ZIP, with ${paidPlans.studio.wav} WAVs/month.`,detail:`${money(checkoutChoices.studio_month.amount)}/month · ${paidPlans.studio.versions} versions`},
] as const;
export function RemixPurchaseOptions({disabled=false}:{disabled?:boolean}){
 const {availability,ready,pending,message,subscribe}=useRemixCheckout();
 return <div className="remix-purchase-options">
   <p>MP3 stays free. Upgrade for WAV exports and a reusable creative workspace. Paid exports use the same audio processing; WAV does not restore detail lost from MP3.</p>
   <div className="remix-locked-tools" aria-label="Optional remix upgrades">
    {offers.map(offer=><button type="button" key={offer.plan} data-purchase-plan={offer.plan}
      disabled={disabled||!ready||pending!==null} aria-busy={pending===offer.plan}
      onClick={()=>{track('paid_feature_attempt',{feature:offer.feature,plan:offer.plan});track('upgrade_click',{feature:offer.feature,plan:offer.plan});void subscribe(offer.plan);}}>
      <strong>{offer.title}</strong><span>{offer.benefit}</span><span>{pending===offer.plan?'Opening checkout…':offer.detail}</span>
    </button>)}
   </div>
   <p role="status" className="pricing-feedback">{message || (availability==='unavailable'?'Checkout is currently unavailable. Please try again shortly.':'')}</p>
 </div>;
}
