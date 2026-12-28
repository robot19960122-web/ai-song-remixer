import {useEffect,useState} from 'react';
import {useAccount} from '@/components/AccountArea';
import {checkoutChoices, oneTimeChoices} from '@/lib/remix-plans.mjs';
import {track} from '@/lib/shipsite-events';
import styles from './ExportCreditOffers.module.css';

type Plan = typeof oneTimeChoices[number];
type Props = {
  where: 'pricing' | 'tool' | 'download';
  pending: string | null;
  disabled: boolean;
  subscribe: (plan:Plan) => Promise<void>;
};

export function ExportCreditOffers({where,pending,disabled,subscribe}:Props) {
  const account=useAccount();
  const email=account.status==='signed-in'?account.user.email:'';
  const [balance,setBalance]=useState<{email:string;credits:number;monthly:number}|null>();
  useEffect(()=>{
    if (!email) return;
    let controller:AbortController;
    const refresh=async()=>{
      controller?.abort();
      controller=new AbortController();
      const {signal}=controller;
      try {
        const response=await fetch('/api/pay/access',{cache:'no-store',signal});
        if (!response.ok) throw new Error('Allowance unavailable');
        const data=await response.json();
        if (!signal.aborted) setBalance({email,credits:data.singleCredits,monthly:data.subscriptionWavRemaining});
      } catch { if(!signal.aborted) setBalance(null); }
    };
    void refresh();
    window.addEventListener('remix-wav-allowance-changed',refresh);
    window.addEventListener('pageshow',refresh);
    return ()=>{
      controller.abort();
      window.removeEventListener('remix-wav-allowance-changed',refresh);
      window.removeEventListener('pageshow',refresh);
    };
  },[email]);
  const current=email && balance?.email===email ? balance : undefined;
  const member=account.status==='signed-in' && account.subscription;
  const offers=<section className={styles.offers} aria-label="One-time export credits">
    <p><strong>Prefer to pay once?</strong> Use a credit for one Nightcore or Slowed + Reverb MP3, or one WAV in any mode.</p>
    <div className={styles.pair}>
      {oneTimeChoices.map(plan=>{
        const offer=checkoutChoices[plan];
        const amount='$'+(offer.amount/100).toFixed(2);
        const busy=pending===plan;
        const label=busy?'Opening checkout…':`Buy ${offer.name} · ${amount}`;
        const blocked=disabled || pending!==null;
        function start() {
          if (blocked) return;
          if (where!=='pricing') track('paid_feature_attempt',{feature:'export',plan,where});
          void subscribe(plan);
        }
        return <article key={plan} data-tier={plan} className={styles.card}>
          <div className={styles.line}><strong>{offer.name}</strong><span>{amount} once</span></div>
          <ul>
            <li>{offer.exports===1?'1 export credit':'3 export credits across one or more songs'}</li>
            <li>Full track or selected clip</li>
            <li>No expiry or automatic renewal</li>
          </ul>
          {where==='pricing' ?
            <a className="site-button" href={`/api/pay/checkout?plan=${plan}`} data-remix-native-checkout="" rel="nofollow" aria-disabled={blocked} aria-busy={busy}
              onClick={event=>{event.preventDefault();start();}}>{label}</a> :
            <button type="button" data-purchase-plan={plan} disabled={blocked} aria-busy={busy} onClick={start}>{label}</button>}
        </article>;
      })}
    </div>
    <small>Credits stay in your account. Saved presets, extra version slots and batch ZIP downloads require a subscription.</small>
  </section>;
  if (!email || (current && !member && !current.credits)) return offers;
  return <div className={styles.offers}>
    <p role="status">
      {member && <>Your subscription includes premium MP3 exports. </>}
      {current ? <>
        {member && <>{current.monthly} monthly WAV exports remaining. </>}
        {current.credits>0 && <>{current.credits} one-time export {current.credits===1?'credit':'credits'} available. </>}
        {current.credits+current.monthly>0 && <>Use your available exports in the editor without buying more. </>}
      </> : balance===null ? <>Check your existing export allowance before buying more. </> : <>Checking your export allowance… </>}
      <a href="/account">View account</a>
    </p>
    <details><summary>Buy additional export credits</summary>{offers}</details>
  </div>;
}
