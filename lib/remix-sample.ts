import {encodeWav} from './remix-wav';

export function createRemixSample() {
  const sampleRate = 44100;
  const samples = new Float32Array(sampleRate * 12);
  const chords = [[130.81, 164.81, 196], [110, 130.81, 164.81], [87.31, 130.81, 174.61], [98, 146.83, 196]];
  for (let sample = 0; sample < samples.length; sample++) {
    const time = sample / sampleRate;
    const subdivision = Math.floor(time / .375);
    const pulse = time % .375;
    const chord = chords[Math.floor(time / 3) % chords.length];
    const note = chord[subdivision % 3] * (subdivision % 4 === 3 ? 2 : 1);
    const envelope = Math.min(pulse * 100, 1) * Math.exp(-pulse * 9);
    const melody = Math.sin(2 * Math.PI * note * time) + .22 * Math.sin(4 * Math.PI * note * time);
    const bass = Math.sin(Math.PI * chord[0] * time) * Math.exp(-(time % .75) * 6);
    samples[sample] = (.21 * melody * envelope + .17 * bass) * Math.min(time * 18, 1, (12 - time) * 3);
  }
  return new File([encodeWav({sampleRate, channels: [samples]})], 'Practice loop.wav', {type: 'audio/wav'});
}
