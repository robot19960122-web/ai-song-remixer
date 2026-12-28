import type {RemixSettings} from './remix-effects';
import type {Clip} from './remix-clip';
import type {RemixDrafts, Variant} from './remix-versions';

export const classic: RemixSettings = {direction: 'punch', tempo: 100, strength: 50, volume: 100};
export const styles = {
  'slowed-reverb': {direction: 'warm', tempo: 82, strength: 36, volume: 100, style: 'slowed-reverb', reverb: 62},
  nightcore: {direction: 'clear', tempo: 127, strength: 48, volume: 100, style: 'nightcore', reverb: 0},
} satisfies Record<string, RemixSettings>;
const neutral: RemixSettings = {...classic, strength: 0};
const starts: Record<string, RemixSettings> = {
  'slowed-reverb': styles['slowed-reverb'],
  'nightcore-maker': styles.nightcore,
  'sped-up-song-maker': {...neutral, tempo: 115},
  'audio-speed-changer': neutral,
  'bass-booster': {...neutral, bass: 6},
  'song-clip-maker': neutral,
};

export function initialDrafts(slug?: string): RemixDrafts {
  return {a: {settings: (slug && starts[slug]) || classic}, b: {settings: classic}};
}

export type Setup = {
  drafts: RemixDrafts;
  variant: Variant;
  clip?: Clip;
  scope: 'full' | 'clip';
};

// Clip coordinates are always in source seconds, including during live A/B switches.
export function targetClip(duration: number, tempo: number, seconds: number, previous?: Clip): Clip {
  const start = previous?.start ?? 0;
  const end = Math.min(duration, start + seconds * tempo / 100);
  return {start, end, fadeIn: previous?.fadeIn ?? 0, fadeOut: previous?.fadeOut ?? 0};
}

export function adaptSetup(setup: Setup, duration: number): Setup {
  if (!setup.clip || setup.clip.end <= duration) return setup;
  const {start, end} = setup.clip;
  const length = Math.min(duration, end - start);
  return {...setup, clip: {...setup.clip, start: duration - length, end: duration}};
}

export function outputName(file: string, tempo: number, settings: RemixSettings) {
  const stem = file.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 64);
  const style = settings.style && settings.style !== 'classic' ? settings.style : settings.direction;
  return `${stem || 'song'}-${style}-${tempo}pct`;
}
