import {track} from './shipsite-events';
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
  export_scope?: 'full' | 'clip';
  value?: number;
  export_attempt?: string;
  duration_ms?: number;
  outcome?: 'cancelled'|'interrupted'|'failed'|'success';
};

let taskAttempt='';
export function beginRemixAttempt(){taskAttempt=crypto.randomUUID();}

// Use one privacy-aware collector for first-party and vendor reporting.
export function trackRemix(event: Event, parameters: Parameters) {
  if (process.env.NEXT_PUBLIC_BUILD_ENV === 'production') track(event, {...parameters,...(taskAttempt?{task_attempt:taskAttempt}:{})});
}

export function elapsedMs(start: number) {
  return Math.min(Math.round(performance.now() - start), 86400000);
}
