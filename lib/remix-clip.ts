export type Clip = {start: number; end: number; fadeIn: number; fadeOut: number};

export const minClipLength = (duration: number) => Math.min(.25, duration);

export function clipFades(clip: Clip, rate: number) {
  const half = (clip.end - clip.start) / rate / 2;
  return {fadeIn: Math.min(clip.fadeIn, half), fadeOut: Math.min(clip.fadeOut, half)};
}
