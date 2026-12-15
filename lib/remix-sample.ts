import {encodeWav} from './remix-wav';

export const remixSample = {
  id: 'late-train',
  title: 'Late Train',
  filename: 'Late Train - 122 BPM.wav',
  examplesAnchor: 'listen-to-an-example',
  toolAnchor: 'song-remix',
} as const;

export const loadRemixSampleEvent = 'remix:load-sample';
export const remixPlaybackEvent = 'remix:request-playback';

export function createRemixSample() {
  const sampleRate = 44100;
  const beat = 60 / 122;
  const duration = 32 * beat;
  const length = Math.round(duration * sampleRate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  let seed = 213405;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }
  const wave = (cycles: number) => Math.sin(2 * Math.PI * cycles);
  const note = (midi: number) => 440 * (2 ** ((midi - 69) / 12));

  function add(at: number, seconds: number, pan: number, oscillator: (time: number) => number) {
    const start = Math.round(at * sampleRate);
    const end = Math.min(length, start + Math.ceil(seconds * sampleRate));
    for (let i = start; i < end; i++) {
      const value = oscillator((i - start) / sampleRate);
      left[i] += value * (1 - .42 * Math.max(0, pan));
      right[i] += value * (1 - .42 * Math.max(0, -pan));
    }
  }
  for (let step = 0; step < 64; step++) {
    const at = step * beat / 2 + (step % 2 ? .021 : 0);
    const inBar = step % 8;
    const bar = Math.floor(step / 8);
    const root = [45, 41, 48, 43][Math.floor(bar / 2)];
    if ([0, 3, 4, 6].includes(inBar)) {
      add(at, .23, 0, t => .40 * wave(48 * t + 3 * (1 - Math.exp(-33 * t))) * Math.exp(-t * 22) * Math.min(1, t * 800));
    }
    if (inBar === 2 || inBar === 6) {
      add(at, .21, -.08, t => (.16 * noise() + .1 * wave(170 * t)) * Math.exp(-t * 26) * Math.min(1, t * 500));
    }
    let previousNoise = 0;
    add(at, inBar === 5 ? .17 : .085, inBar % 2 ? .74 : -.55, t => {
      const value = noise();
      const bright = value - previousNoise;
      previousNoise = value;
      return (inBar % 2 ? .073 : .046) * bright * Math.exp(-t * (inBar === 5 ? 32 : 78)) * Math.min(1, t * 1200);
    });
    if ([0, 3, 5, 7].includes(inBar)) {
      const hz = note(root - 12 + (inBar === 7 ? 12 : 0));
      add(at + .02, beat * .6, 0, t => .25 * (wave(hz * t) + .19 * wave(hz * t * 2)) * Math.min(1, t * 90) * Math.exp(-t * 8));
    }
    if (inBar !== 0 && inBar !== 4) {
      const hz = note(root + 24 + [0, 7, 12, 7, 3, 7, 12, 3][inBar] + (bar >= 4 && inBar === 2 ? 7 : 0));
      const pluck = (t: number) => (wave(hz * t) + .32 * wave(2 * hz * t) + .17 * wave(3 * hz * t)) * Math.min(1, t * 500) * Math.exp(-t * 15);
      add(at, .36, inBar % 2 ? -.5 : .42, t => .145 * pluck(t));
      add(at + beat * .75, .24, .78, t => .042 * pluck(t));
    }
  }
  for (let i = 0; i < length; i++) {
    const fade = Math.min(1, i / (.002 * sampleRate), (length - i - 1) / (.14 * sampleRate));
    left[i] = Math.tanh(left[i] * 1.15) * fade;
    right[i] = Math.tanh(right[i] * 1.15) * fade;
  }
  return new File([encodeWav({sampleRate, channels: [left, right]})], remixSample.filename, {type: 'audio/wav'});
}
