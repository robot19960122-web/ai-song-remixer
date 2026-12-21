export const showSingleExport = false; // Temporary merchandising switch; existing credits remain valid.
export const freeVersions = 2;
export const plusIntroCents = 500;

export const paidPlans = Object.freeze({
  plus: Object.freeze({name: 'Plus', wav: 50, presets: 20, versions: 6, batch: false}),
  studio: Object.freeze({name: 'Studio', wav: 150, presets: 50, versions: 8, batch: true}),
});

export const checkoutChoices = Object.freeze({
  single: {plan:'single', interval:null, amount:499},
  plus_month: {plan: 'plus', interval: 'month', amount: 999},
  plus_year: {plan: 'plus', interval: 'year', amount: 9990},
  studio_month: {plan: 'studio', interval: 'month', amount: 1499},
  studio_year: {plan: 'studio', interval: 'year', amount: 14990},
});

export const singleExport = Object.freeze({name: 'Single export', amount: 499, exports: 1});

// Reused by provider descriptions and Checkout so allowances have one source.
export function checkoutFeatures(choice) {
  if(choice==='single')return ['1 full-song or clip WAV export','All free MP3 editing features','No subscription or automatic renewal','Credit stays available until used'];
  const spec=checkoutChoices[choice], plan=paidPlans[spec?.plan];
  if(!plan)throw Error('Unknown checkout choice');
  return [`${plan.versions} independently editable, named versions`,`${plan.wav} WAV exports per month`,`${plan.presets} saved presets`,'All free MP3 editing features','Nightcore and Slowed + Reverb MP3 exports',...(plan.batch?['Batch MP3 and WAV ZIP export']:[])];
}
export function checkoutSummary(choice,intro=false) {
  const spec=checkoutChoices[choice];if(!spec)throw Error('Unknown checkout choice');
  const dollars=cents=>`$${(cents/100).toFixed(2)}`;
  const billing=choice==='single'?'One-time payment. No renewal.' : spec.interval==='year'
    ? `${dollars(spec.amount)} billed yearly; WAV allowance resets monthly.`
    : intro?`${dollars(plusIntroCents)} for the first month, then ${dollars(spec.amount)}/month until canceled.`:`${dollars(spec.amount)}/month until canceled.`;
  return `${checkoutFeatures(choice).join(' · ')}. ${billing}`;
}
