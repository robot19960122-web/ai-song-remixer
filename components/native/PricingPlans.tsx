'use client';
import {useEffect, useState} from 'react';
import {useAccount} from '@/components/AccountArea';
import {Cards} from '@/components/Layout';
import type {PageCta} from '@/lib/content';
import {supportUi as ui} from '@/lib/ui-strings';

export function PricingPlans({items, free}: {items: {title:string;body:string}[]; free?:PageCta}) {
  const [annual, setAnnual] = useState(false);
  const period = Number(annual);
  const account=useAccount();
  const [enabled,setEnabled]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/pay/config',{cache:'no-store',signal:controller.signal})
      .then(response=>response.ok?response.json():null)
      .then(data=>setEnabled(data?.enabled===true)).catch(()=>undefined);
    if (new URLSearchParams(window.location.search).get('checkout')==='returned') {
      setStatus('If you completed payment, your plan will update after Stripe confirms it.');
    }
    return ()=>controller.abort();
  },[]);
  async function buy(column:number) {
    if (account.status!=='signed-in') {
      document.querySelector<HTMLButtonElement>('[data-shipsite-google-login]:not(:disabled)')?.click();
      setStatus('Sign in with Google before subscribing.');
      return;
    }
    setBusy(true);
    setStatus('');
    try {
      const choice=(column===1?'plus':'studio')+'_'+(annual?'year':'month');
      const response=await fetch('/api/pay/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({choice})});
      const data=await response.json();
      if (!response.ok || typeof data.url!=='string') {
        throw new Error(data.error==='manage_existing_subscription'?'Manage your current subscription from the account menu.':'Checkout is not available. If you have an open checkout, finish it or try again later.');
      }
      window.location.assign(data.url);
    } catch(error) {
      setStatus(error instanceof Error?error.message:'Checkout could not be opened.');
      setBusy(false);
    }
  }
  return <>
    <div className="billing-toggle" role="group" aria-label={ui.billingPeriod}>
      <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>{ui.monthly}</button>
      <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>{ui.yearly}</button>
    </div>
    <Cards>{[0, 1 + period, 3 + period].map((index, column) => {
      const item = items[index];
      if (!item) return null;
      return <article className="pricing-card" data-recommended={column === 1 ? '' : undefined} key={column}>
        <h3>{item.title}</h3><p>{renderCopy(item.body)}</p>
        {column === 0 ? free && <a className="site-button" href={free.href}>{free.label}</a> : enabled
          ? account.status==='signed-in' && account.subscription
            ? <form action="/api/pay/portal" method="post"><button type="submit">Manage subscription</button></form>
            : <button type="button" disabled={busy} onClick={()=>{void buy(column);}}>Subscribe to {item.title}</button>
          : <p>{ui.comingSoon}</p>}
      </article>;
    })}</Cards>
    <p role="status">{status}</p>
  </>;
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
