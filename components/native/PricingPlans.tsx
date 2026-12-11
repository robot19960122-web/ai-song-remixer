'use client';

import {useState} from 'react';
import {checkoutChoices, freeVersions, paidPlans} from '@/lib/remix-plans.mjs';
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
  const [annual, setAnnual] = useState(false);
  const Heading = home ? 'h3' : 'h2';

  return <div className="pricing-plans">
    <div className="pricing-controls">
      <div className="billing-toggle" role="group" aria-label="Billing period">
        <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>Monthly</button>
        <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>Yearly</button>
      </div>
      <span>Prices in USD</span>
    </div>
    <div className="pricing-grid">
      {tiers.map(tier => {
        const {id, name, icon, summary} = tier;
        const paid = id !== 'free';
        const monthly = paid ? checkoutChoices[`${id}_month`].amount : 0;
        const yearly = paid ? checkoutChoices[`${id}_year`].amount : 0;
        const amount = annual ? Math.round(yearly / 12) : monthly;
        const features = [
          paid ? `${paidPlans[id].versions} independently editable, named versions` : `${freeVersions} independent versions`,
          ...includedFeatures,
          ...(paid ? [`${paidPlans[id].wav} WAV exports per month`, `${paidPlans[id].presets} saved presets`] : []),
          ...(paid && paidPlans[id].batch ? ['Batch MP3 and WAV downloads as ZIP'] : []),
        ];

        return <article className="pricing-card" data-tier={id} aria-labelledby={`plan-${id}`} key={id}>
          <div className="pricing-card-top">
            <span className="pricing-plan-icon"><RemixIcon name={icon} /></span>
            {id === 'plus' ? <span className="pricing-plan-label">Recommended</span> : null}
          </div>
          <Heading id={`plan-${id}`}>{name}</Heading>
          <p className="pricing-summary">{summary}</p>
          <div className="pricing-quote">
            <p className="pricing-amount"><strong>{dollars(amount)}</strong>{paid && <span> / month</span>}</p>
            <p className="pricing-billing-note">{!paid ? 'Free with no subscription'
              : annual ? <>{dollars(yearly)} billed yearly <span>· Save {dollars(monthly * 12 - yearly)}</span></>
                : id === 'plus' ? '$9 first month for new subscribers' : 'Billed monthly'}</p>
          </div>
          {paid && <p className="pricing-includes">Everything in Free</p>}
          <ul className="pricing-features">{features.map(feature => <li key={feature}>{feature}</li>)}</ul>
          <div className="pricing-action">
            {!paid ? <a className="site-button" href={home ? '#song-remix' : '/#song-remix'}>Start a free remix</a>
              : <span>Coming soon</span>}
          </div>
        </article>;
      })}
    </div>
  </div>;
}
