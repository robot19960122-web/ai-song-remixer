'use client';
import {useEffect,useRef} from 'react';
import {ExportCreditOffers} from './ExportCreditOffers';
import {currentTask,observeCheckoutCards} from '@/lib/remix-metrics';
import {useRemixCheckout} from '@/lib/use-remix-checkout';
import {paidPlans,checkoutChoices,plusIntroCents,showSingleExport} from '@/lib/remix-plans.mjs';
import {track} from '@/lib/shipsite-events';
export type ExportPaywallReason={kind:'mode'|'wav'|'quota';mode?:string;format:'mp3'|'wav'};
export function RemixExportPaywall({reason,onClose,onTrial,homeDownloadCopy=false}:{reason:ExportPaywallReason;onClose:()=>void;onTrial?:()=>void;homeDownloadCopy?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);const {availability,ready,pending,message,subscribe}=useRemixCheckout(true);
 const subscriber=reason.kind==='quota';
 const homeCopy=homeDownloadCopy ? {
  mode:{title:'Choose how to export this MP3',description:`You can edit and listen to ${reason.mode} for free. Use a one-time credit or a subscription to export your full edit.`},
  wav:{title:'Choose a WAV export',description:'WAV downloads need an export left in a Plus or Studio monthly allowance, or a one-time credit.'},
  quota:{title:'No WAV exports left this month',description:'Your monthly WAV allowance is used up and no WAV credit is available for this download. Check your account for the next reset. You can still edit and listen.'},
 }[reason.kind] : undefined;
 const trigger=reason.kind==='mode'?`${reason.mode} MP3 export`:reason.kind==='quota'?'No WAV exports remaining':'WAV export';
 useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();track('paywall_shown',{task_attempt:currentTask(),feature:reason.kind==='mode'?'premium_mode':'wav',format:reason.format,...(reason.kind==='mode'?{remix_preset:reason.mode==='Nightcore'?'nightcore':'slowed-reverb'}:{}),where:'download'});const stop=observeCheckoutCards(dialog,'article[data-tier]','download',card=>card.dataset.tier??'');const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{stop?.();document.body.style.overflow=old;};},[]);
 const money=(cents:number)=>'$'+(cents/100).toFixed(cents%100?2:0);
 return <dialog ref={ref} className="remix-export-paywall" aria-labelledby="remix-paywall-title" aria-describedby="remix-paywall-reason" onClose={onClose} onClick={event=>{if(event.target===event.currentTarget&&!pending)ref.current?.close();}}>
  <header><p className="remix-paywall-eyebrow">{trigger}</p><button type="button" className="remix-quiet" aria-label="Close upgrade dialog" onClick={()=>ref.current?.close()}>Close</button></header>
  <h2 id="remix-paywall-title">{homeCopy?.title ?? (reason.kind==='quota'?'Your WAV allowance is used up':'Keep the sound. Unlock the export.')}</h2>
  <p id="remix-paywall-reason">{homeCopy?.description ?? (reason.kind==='mode'?`Your current version uses ${reason.mode}. Adjusting and listening are free; export your full edit with a one-time credit, Plus or Studio.`:reason.kind==='quota'?'You can continue editing and listening. Check your account for the next allowance reset and available credits.':'WAV downloads require an available WAV export allowance. Use a one-time credit or the monthly allowance in Plus or Studio.')}</p>
  {reason.kind==='mode'&&<p>{homeDownloadCopy ? 'If you want a free MP3 instead, choose Punch, Warm or Clear and export with that preset. Closing this dialog keeps your current preset.' : 'Want a free MP3? Switch this version to Punch, Warm or Clear, then export again.'}</p>}
  {reason.kind==='mode' && onTrial && <button type="button" className="site-button" disabled={!!pending} onClick={()=>{ref.current?.close();onTrial();}}>
    Try a free MP3 clip · up to 20s, once per browser
  </button>}
  {subscriber?<form method="post" action="/api/pay/portal"><p>Your subscription is active. Manage it or check your allowance in your account.</p><button type="submit">Manage subscription</button><a href="/account">View account and allowance</a></form>:<div className="remix-paywall-plans">{(['plus','studio'] as const).map(plan=><article key={plan} data-tier={plan} className={plan==='plus'?'is-recommended':''}>
   <h3>{paidPlans[plan].name}{plan==='plus'&&<small>Recommended</small>}</h3>
   <p className="remix-paywall-price"><strong>{money(plan==='plus'?plusIntroCents:checkoutChoices.studio_month.amount)}</strong> {plan==='plus'?'first month':'/month'}</p>
   <p>{plan==='plus'?`Then ${money(checkoutChoices.plus_month.amount)}/month. First-time subscribers.`:'Monthly subscription. Cancel anytime.'}</p>
   <ul><li>Nightcore &amp; Slowed + Reverb MP3 exports</li><li>10 local templates and 5 recent edits</li><li>{paidPlans[plan].wav} WAV exports per month</li><li>{paidPlans[plan].versions} named versions · {paidPlans[plan].presets} saved presets</li>{plan==='studio'&&<li>Batch MP3/WAV versions and multi-song MP3 ZIP</li>}</ul>
   <button type="button" disabled={!ready||!!pending} className={plan==='plus'?'remix-offer-primary':''} onClick={()=>{track('paid_feature_attempt',{feature:reason.kind==='mode'?'premium_mode':'wav',plan,where:'download'});void subscribe(plan);}}>{pending===plan?'Opening checkout…':`Continue with ${paidPlans[plan].name}`}</button>
  </article>)}</div>}
  {showSingleExport&&<ExportCreditOffers where="download" pending={pending} disabled={!ready} subscribe={subscribe}/>}
  <p className="pricing-feedback" role="status">{message||(availability==='unavailable'?'Checkout is temporarily unavailable. Continue editing and try again later.':'')}</p><p className="remix-paywall-foot">Your edit stays on this device. Subscriptions renew until canceled. Payment is completed on Stripe.</p>
  <button type="button" className="remix-quiet" onClick={()=>ref.current?.close()}>Continue editing</button>
 </dialog>;
}
