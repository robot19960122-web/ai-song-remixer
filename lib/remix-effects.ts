export type Direction = 'punch' | 'warm' | 'clear';
export type RemixStyle = 'classic' | 'slowed-reverb' | 'nightcore';
export type RemixSettings = {direction: Direction; tempo: number; strength: number; volume: number; style?: RemixStyle; reverb?: number; bass?: number; keepPitch?: boolean};

const profiles = {
  punch: {low: 5, high: 3, crossover: 140, brightness: 2800, compression: 3, attack: .018},
  warm: {low: 4, high: -7, crossover: 240, brightness: 3000, compression: 1.8, attack: .008},
  clear: {low: -5, high: 6, crossover: 210, brightness: 3400, compression: 1.6, attack: .008},
} satisfies Record<Direction, Record<string, number>>;

// Leave unchanged samples below the knee. Ease into the output ceiling when
// boosted bass, treble or volume pushes peaks into the final few decibels.
const limiterCurve = Float32Array.from({length: 2049}, (_, index) => {
  const input = (index - 1024) / 1024;
  const magnitude = Math.abs(input);
  const knee = .88;
  return magnitude <= knee ? input : Math.sign(input) * (knee + .11 * Math.tanh((magnitude - knee) / .07));
});

const impulses = new WeakMap<BaseAudioContext, AudioBuffer>();

function reverbImpulse(context: BaseAudioContext) {
  const cached = impulses.get(context);
  if (cached) return cached;
  const length = Math.ceil(context.sampleRate * 1.6);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  let seed = 77;
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = Math.round(context.sampleRate * .018); i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648 - 1) * (1 - i / length) ** 3;
    }
  }
  impulses.set(context, impulse);
  return impulse;
}

export function createRemixEffects(context: BaseAudioContext) {
  const bass = context.createBiquadFilter();
  bass.type = 'lowshelf';
  bass.frequency.value = 120;
  const low = context.createBiquadFilter();
  low.type = 'lowshelf';
  const high = context.createBiquadFilter();
  high.type = 'highshelf';
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -20;
  compressor.knee.value = 12;
  compressor.release.value = .18;
  const level = context.createGain();
  const ceiling = context.createWaveShaper();
  ceiling.curve = limiterCurve;
  const direct = context.createGain();
  const space = context.createGain();
  space.gain.value = 0;
  direct.connect(level).connect(ceiling);
  space.connect(level);
  bass.connect(low).connect(high).connect(compressor).connect(direct);
  let convolver: ConvolverNode | undefined;

  function update(settings: RemixSettings, smooth = false) {
    const profile = profiles[settings.direction];
    const amount = settings.strength / 100;
    const now = context.currentTime;
    function set(param: AudioParam, value: number) {
      if (smooth) {
        param.cancelScheduledValues(now);
        param.setTargetAtTime(value, now, .012);
      } else param.value = value;
    }
    const reverb = (settings.reverb ?? 0) / 100;
    if (reverb > 0 && !convolver) {
      convolver = context.createConvolver();
      convolver.buffer = reverbImpulse(context);
      compressor.connect(convolver).connect(space);
    }
    set(direct.gain, 1 - reverb * .28);
    set(space.gain, reverb * 1.5);
    set(bass.gain, settings.bass ?? 0);
    set(low.frequency, profile.crossover);
    set(low.gain, profile.low * amount);
    set(high.frequency, profile.brightness);
    set(high.gain, profile.high * amount);
    set(compressor.attack, profile.attack);
    set(compressor.ratio, 1 + profile.compression * amount);
    set(level.gain, settings.volume / 100);
  }

  return {input: bass, output: ceiling, update};
}
