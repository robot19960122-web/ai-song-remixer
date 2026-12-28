import {mayReport, track} from './shipsite-events';
import type {Variant} from './remix-versions';

type Event =
  | 'remix_decode_complete' | 'remix_export_cancelled' | 'remix_export_interrupted' | 'remix_import' | 'remix_first_preview' | 'remix_preset_applied'
  | 'remix_clip_selected' | 'remix_clip_play_once' | 'remix_loop_enabled' | 'remix_compare_switch'
  | 'remix_export_started' | 'remix_export_success' | 'remix_export_failed'
  | 'remix_version_chosen' | 'remix_preview_to_export' | 'remix_version_added'
  | 'remix_batch_export_started' | 'remix_batch_export_success' | 'remix_batch_export_failed';

type Parameters = {
  remix_source: 'file' | 'sample';
  remix_variant?: Variant;
  remix_preset?: string;
  export_format?: 'mp3' | 'wav';
  trial_clip?: 'yes';
  export_scope?: 'full' | 'clip';
  value?: number;
  export_attempt?: string;
  duration_ms?: number;
  outcome?: 'cancelled'|'interrupted'|'failed'|'success';
};

let taskAttempt='';
export const currentTask=()=>taskAttempt;
export function beginRemixAttempt(){return taskAttempt=crypto.randomUUID();}

type ExposurePlan = 'free' | 'single' | 'creator' | 'plus_monthly' | 'plus_yearly' | 'studio_monthly' | 'studio_yearly';
type ExposurePlace = 'pricing' | 'tool' | 'download';
const exposureState = 'shipsiteRemixPlanViews';
const exposureFallback = new Set<string>();

export function observePlanViews(cards: ReadonlyMap<Element, ExposurePlan>, where: ExposurePlace) {
  if (!cards.size || typeof IntersectionObserver === 'undefined') return;
  const path = location.pathname;
  const observer = new IntersectionObserver(entries => {
    if (document.visibilityState !== 'visible' || location.pathname !== path || !mayReport()) return;
    for (const entry of entries) {
      const card = entry.target;
      const plan = cards.get(card);
      if (!plan || !card.isConnected || !entry.isIntersecting || entry.intersectionRatio < .01 ||
          entry.intersectionRect.width <= 0 || entry.intersectionRect.height <= 0 ||
          card.closest('[hidden], [aria-hidden="true"], dialog:not([open])')) continue;
      const style = getComputedStyle(card);
      if (style.visibility !== 'visible') continue;
      let transparent = false;
      for (let node: Element | null = card; node; node = node.parentElement) {
        if (Number(getComputedStyle(node).opacity) === 0) { transparent = true; break; }
      }
      if (transparent) continue;
      const key = `${path}|${where}|${plan}`;
      // Keep only impression flags on the history entry, not a new visitor ID.
      // Reloading that entry must not count an already viewed card again.
      const state = history.state;
      const seen = Array.isArray(state?.[exposureState]) ? state[exposureState] : [];
      observer.unobserve(card);
      if (seen.includes(key) || exposureFallback.has(key)) continue;
      try { history.replaceState({...state, [exposureState]: [...seen, key]}, ''); }
      catch { exposureFallback.add(key); }
      track('plan_view', {plan, where, moment:where, offer_id:plan});
    }
  }, {threshold:.01});
  function refresh() {
    observer.disconnect();
    if (document.visibilityState === 'visible' && mayReport()) cards.forEach((_, card) => observer.observe(card));
  }
  const afterConsent = () => queueMicrotask(() => { if (active) refresh(); });
  let active = true;
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('shipsite:analytics-consent', afterConsent);
  refresh();
  return () => {
    active = false;
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('shipsite:analytics-consent', afterConsent);
    observer.disconnect();
  };
}

export function checkoutExposurePlan(tier: string): ExposurePlan | undefined {
  switch (tier) {
    case 'free': case 'single': case 'creator': return tier;
    case 'plus': return 'plus_monthly';
    case 'studio': return 'studio_monthly';
    case 'plus-annual': return 'plus_yearly';
    case 'studio-annual': return 'studio_yearly';
    default: return undefined;
  }
}

export function observeCheckoutCards(root: ParentNode | null, selector: string, where: ExposurePlace,
  tierOf: (card: HTMLElement, index: number) => string) {
  const cards = new Map<Element, ExposurePlan>();
  root?.querySelectorAll<HTMLElement>(selector).forEach((card, index) => {
    const plan = checkoutExposurePlan(tierOf(card, index));
    if (plan) cards.set(card, plan);
  });
  return observePlanViews(cards, where);
}

// Use one privacy-aware collector for first-party and vendor reporting.
export function trackRemix(event: Event, parameters: Parameters) {
  if (process.env.NEXT_PUBLIC_BUILD_ENV === 'production') track(event, {...parameters,...(taskAttempt?{task_attempt:taskAttempt}:{})});
}

export function elapsedMs(start: number) {
  return Math.min(Math.round(performance.now() - start), 86400000);
}
