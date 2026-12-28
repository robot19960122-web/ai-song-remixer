export const showSingleExport = true;
export const freeVersions = 2;
export const plusIntroCents = 500;

export const paidPlans = Object.freeze({
  plus: Object.freeze({name: 'Plus', wav: 50, presets: 20, versions: 6, batch: false}),
  studio: Object.freeze({name: 'Studio', wav: 150, presets: 50, versions: 8, batch: true}),
});

export const checkoutChoices = Object.freeze({
  single: {plan:'single', name:'Single Song', interval:null, amount:499, exports:1},
  creator: {plan:'creator', name:'Creator Pack', interval:null, amount:699, exports:3},
  plus_month: {plan: 'plus', interval: 'month', amount: 999},
  plus_year: {plan: 'plus', interval: 'year', amount: 9990},
  studio_month: {plan: 'studio', interval: 'month', amount: 1499},
  studio_year: {plan: 'studio', interval: 'year', amount: 14990},
});

export const oneTimeChoices = /** @type {const} */ (['single','creator']);

// Reused by provider descriptions and Checkout so allowances have one source.
export function checkoutFeatures(choice) {
  if(oneTimeChoices.includes(choice)){
    const offer=checkoutChoices[choice];
    return [offer.name, offer.exports===1?'1 export credit':'3 export credits for the same song or different songs',
      'Each credit covers one Nightcore or Slowed + Reverb MP3, or one WAV in any mode',
      'Choose a full song or a clip per export','Unused credits do not expire','No subscription tools or ZIP batch export'];
  }
  const spec=checkoutChoices[choice], plan=paidPlans[spec?.plan];
  if(!plan)throw Error('Unknown checkout choice');
  return [`${plan.versions} independently editable, named versions`,`${plan.wav} WAV exports per month`,`${plan.presets} saved presets`,'10 local templates and 5 recent edits','Nightcore and Slowed + Reverb MP3 exports',...(plan.batch?['Batch version ZIP and multi-song MP3 ZIP']:[])];
}
export function checkoutSummary(choice,intro=false) {
  const spec=checkoutChoices[choice];if(!spec)throw Error('Unknown checkout choice');
  const dollars=cents=>`$${(cents/100).toFixed(2)}`;
  const billing=oneTimeChoices.includes(choice)?'One-time payment. No renewal.' : spec.interval==='year'
    ? `${dollars(spec.amount)} billed yearly; WAV allowance resets monthly.`
    : intro?`${dollars(plusIntroCents)} for the first month, then ${dollars(spec.amount)}/month until canceled.`:`${dollars(spec.amount)}/month until canceled.`;
  return `${checkoutFeatures(choice).join(' · ')}. ${billing}`;
}
