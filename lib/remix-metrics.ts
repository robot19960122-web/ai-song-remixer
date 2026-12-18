import {mayReport, track} from './shipsite-events';
import type {Variant} from './remix-versions';

type Event =
  | 'remix_import' | 'remix_first_preview' | 'remix_preset_applied'
  | 'remix_clip_selected' | 'remix_clip_play_once' | 'remix_loop_enabled' | 'remix_compare_switch'
  | 'remix_export_started' | 'remix_export_success' | 'remix_export_failed'
  | 'remix_version_chosen' | 'remix_preview_to_export' | 'remix_version_added'
  | 'remix_batch_export_started' | 'remix_batch_export_success' | 'remix_batch_export_failed';

type Parameters = {
  remix_source: 'file' | 'sample';
  remix_variant?: Variant;
  remix_preset?: string;
  export_format?: 'mp3' | 'wav';
  export_scope?: 'full' | 'clip';
  value?: number;
};

// Use one privacy-aware collector for first-party and vendor reporting.
export function trackRemix(event: Event, parameters: Parameters) {
  if (process.env.NEXT_PUBLIC_BUILD_ENV === 'production') track(event, parameters);
}

type PaidCard = {offer_id: string; plan?: string; where: 'pricing' | 'tool'; moment: 'pricing' | 'tool' | 'export'};
const paidCardState = 'remixPaidCardViews';

/** Count a visible offer once per placement and browser history entry, including reloads. */
export function observePaidCards(cards: Iterable<Element>, describe: (card: Element) => PaidCard | null, placement: string): () => void {
  const targets = Array.from(cards);
  if (!targets.length || typeof IntersectionObserver !== 'function') return () => {};
  const path = location.pathname;
  const seen = new Set<string>();
  const observer = new IntersectionObserver(entries => {
    if (document.visibilityState !== 'visible' || location.pathname !== path || !mayReport()) return;
    for (const entry of entries) {
      const card = entry.target;
      if (!card.isConnected || !entry.isIntersecting || entry.intersectionRatio < .01
        || entry.intersectionRect.width <= 0 || entry.intersectionRect.height <= 0
        || card.closest('[hidden],[aria-hidden="true"]')) continue;
      const style = getComputedStyle(card);
      if (style.visibility !== 'visible' || Number(style.opacity) <= 0
        || card.checkVisibility?.({checkOpacity: true, checkVisibilityCSS: true}) === false) continue;
      const props = describe(card);
      if (!props) continue;
      const key = `${path}:${placement}:${props.offer_id}`;
      if (seen.has(key)) continue;
      const state = history.state;
      const prior = state?.[paidCardState];
      const keys = Array.isArray(prior) ? prior : [];
      if (!keys.includes(key)) {
        try { history.replaceState({...state, [paidCardState]: [...keys, key]}, ''); } catch { /* Deduplicate in memory if history is unavailable. */ }
        track('paywall_shown', props);
      }
      seen.add(key);
      observer.unobserve(card);
    }
  }, {threshold: .01});
  const refresh = () => {
    observer.disconnect();
    if (document.visibilityState === 'visible' && mayReport()) targets.forEach(target => observer.observe(target));
  };
  const consent = () => queueMicrotask(() => { if (active) refresh(); });
  let active = true;
  refresh();
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('shipsite:analytics-consent', consent);
  return () => {
    active = false;
    observer.disconnect();
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('shipsite:analytics-consent', consent);
  };
}

export function elapsedMs(start: number) {
  return Math.min(Math.round(performance.now() - start), 86400000);
}
