export const freeVersions = 2;
export const plusIntroCents = 900;

export const paidPlans = Object.freeze({
  plus: Object.freeze({name: 'Plus', wav: 30, presets: 10, versions: 4, batch: false}),
  studio: Object.freeze({name: 'Studio', wav: 100, presets: 40, versions: 8, batch: true}),
});

export const checkoutChoices = Object.freeze({
  plus_month: {plan: 'plus', interval: 'month', amount: 1000},
  plus_year: {plan: 'plus', interval: 'year', amount: 10000},
  studio_month: {plan: 'studio', interval: 'month', amount: 1499},
  studio_year: {plan: 'studio', interval: 'year', amount: 14990},
});
