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
