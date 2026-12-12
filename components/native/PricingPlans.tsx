'use client';
import {useState} from 'react';
import {Cards} from '@/components/Layout';
import type {PageCta} from '@/lib/content';
import {supportUi as ui} from '@/lib/ui-strings';

export function PricingPlans({items, free}: {items: {title:string;body:string}[]; free?:PageCta}) {
  const [annual, setAnnual] = useState(false);
  const period = Number(annual);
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
        {column === 0 ? free && <a className="site-button" href={free.href}>{free.label}</a> : <p>{ui.comingSoon}</p>}
      </article>;
    })}</Cards>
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
