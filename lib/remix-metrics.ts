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

type Gtag = (...args: unknown[]) => void;
const pending: [Event, Parameters][] = [];

export function flushRemixMetrics(gtag: Gtag) {
  for (const [event, parameters] of pending.splice(0)) gtag('event', event, parameters);
}

export function trackRemix(event: Event, parameters: Parameters) {
  if (process.env.NEXT_PUBLIC_BUILD_ENV !== 'production') return;
  const gtag = (window as Window & {gtag?: Gtag}).gtag;
  if (gtag) gtag('event', event, parameters);
  else if (pending.length < 32) pending.push([event, parameters]);
}

export function elapsedMs(start: number) {
  return Math.min(Math.round(performance.now() - start), 86400000);
}
