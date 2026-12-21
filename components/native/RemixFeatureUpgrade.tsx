'use client';
import {useRemixCheckout} from '@/lib/use-remix-checkout';
import {paidPlans,checkoutChoices,plusIntroCents,singleExport} from '@/lib/remix-plans.mjs';
import {track} from '@/lib/shipsite-events';
const choices={versions:{plan:'plus',label:'Add more versions',benefit:`Compare ${paidPlans.plus.versions} independent, named edits.`},presets:{plan:'plus',label:'Save a reusable preset',benefit:`Keep up to ${paidPlans.plus.presets} settings for your next song.`},batch:{plan:'studio',label:'Export versions as ZIP',benefit:'Download multiple MP3 or WAV versions together.'},wav:{plan:'single',label:'Get one WAV export',benefit:'Need WAV? Use any available credits below, or buy one full-song or clip export without subscribing.'}} as const;
export function RemixFeatureUpgrade({feature,disabled=false}:{feature:keyof typeof choices;disabled?:boolean}){
 const {ready,pending,message,subscribe}=useRemixCheckout(true);const offer=choices[feature];
 const money=(n:number)=>'$'+(n/100).toFixed(n%100?2:0);
 const billing=offer.plan==='single'?`${money(singleExport.amount)} once · No renewal`:offer.plan==='plus'?`Plus · ${money(plusIntroCents)} first month, then ${money(checkoutChoices.plus_month.amount)}/month`:`Studio · ${money(checkoutChoices.studio_month.amount)}/month`;
 return <div className="remix-feature-upgrade"><p>{offer.benefit}</p><button type="button" disabled={disabled||!ready||!!pending} onClick={()=>{track('paid_feature_attempt',{feature,plan:offer.plan,where:'tool'});void subscribe(offer.plan);}}>{pending?'Opening checkout…':offer.label}<small>{billing}</small></button>{offer.plan==='plus'&&<small>First-month offer for first-time subscribers.</small>}{message&&<p role="status">{message}</p>}</div>;
}
