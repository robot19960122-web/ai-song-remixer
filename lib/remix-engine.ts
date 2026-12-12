import type { Recording } from './remix-wav';

export type Direction = 'punch' | 'warm' | 'clear';
export type RemixSettings = { direction: Direction; tempo: number; strength: number };

export function decodeSong(bytes: ArrayBuffer) {
  // Fixed sample rate for the DSP and MP3 encoder, regardless of playback hardware.
  return new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes);
}

export function channelData(buffer: AudioBuffer): Recording {
  return { sampleRate: buffer.sampleRate, channels: Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i)) };
}

export async function renderSong(source: AudioBuffer, settings: RemixSettings, progress: (fraction: number) => void) {
  const rate = settings.tempo / 100;
  const strength = settings.strength / 100;
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(strength) || strength < 0 || strength > 1) throw new RangeError('Invalid remix settings');
  const { channels, sampleRate } = channelData(source);
  const frames = Math.max(1, Math.round(source.length / rate));
  const context = new OfflineAudioContext(channels.length, frames, sampleRate);
  const stretched = context.createBuffer(channels.length, frames, sampleRate);
  if (rate === 1) {
    channels.forEach((data, i) => stretched.getChannelData(i).set(data));
  } else {
    const { SoundTouch, SimpleFilter } = await import('soundtouchjs');
    const pipe = new SoundTouch();
    pipe.tempo = rate;
    const [left, right = left] = channels;
    // Feed silence beyond EOF so the processor can finish its last overlap window.
    const filter = new SimpleFilter({ extract(target, count, position) {
      const available = Math.max(0, Math.min(count, left.length - position));
      target.fill(0);
      for (let i = 0; i < available; i++) {
        target[2 * i] = left[position + i];
        target[2 * i + 1] = right[position + i];
      }
      return count;
    } }, pipe);
    const block = new Float32Array(8192 * 2);
    const output = channels.map((_, i) => stretched.getChannelData(i));
    for (let offset = 0; offset < frames;) {
      const count = filter.extract(block, Math.min(8192, frames - offset));
      if (!count) throw new Error('Tempo processing ended early');
      for (let i = 0; i < count; i++) {
        output[0][offset + i] = block[2 * i];
        if (output[1]) output[1][offset + i] = block[2 * i + 1];
      }
      offset += count;
      if (offset % (8192 * 8) === 0) {
        progress(0.65 * offset / frames);
        await yieldFrame();
      }
    }
  }
  const player = context.createBufferSource();
  player.buffer = stretched;
  const low = context.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = settings.direction === 'warm' ? 250 : 135;
  low.gain.value = strength * ({ punch: 4, warm: 3, clear: -3 }[settings.direction]);
  const high = context.createBiquadFilter();
  high.type = 'highshelf';
  high.frequency.value = settings.direction === 'punch' ? 2800 : 3400;
  high.gain.value = strength * ({ punch: 2, warm: -3, clear: 4 }[settings.direction]);
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 12;
  compressor.ratio.value = 1 + strength * (settings.direction === 'punch' ? 3 : 1.7);
  compressor.attack.value = settings.direction === 'punch' ? 0.018 : 0.008;
  compressor.release.value = 0.18;
  if (strength) player.connect(low).connect(high).connect(compressor).connect(context.destination);
  else player.connect(context.destination);
  player.start();
  progress(0.75);
  const result = await context.startRendering();
  normalizeComparison(source, result);
  progress(1);
  return result;
}

function normalizeComparison(source: AudioBuffer, result: AudioBuffer) {
  const measure = (buffer: AudioBuffer) => {
    let square = 0, peak = 0;
    const { channels } = channelData(buffer);
    for (const channel of channels) for (const value of channel) {
      square += value * value;
      peak = Math.max(peak, Math.abs(value));
    }
    return { rms: Math.sqrt(square / (buffer.length * channels.length)), peak };
  };
  const reference = measure(source);
  const actual = measure(result);
  if (!actual.rms) return;
  const gain = Math.min(reference.rms / actual.rms, 0.98 / actual.peak);
  for (const channel of channelData(result).channels) for (let i = 0; i < channel.length; i++) channel[i] *= gain;
}

const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function encodeSongMp3(buffer: AudioBuffer, progress: (fraction: number) => void) {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const { channels, sampleRate } = channelData(buffer);
  const encoder = new Mp3Encoder(channels.length, sampleRate, 192);
  const chunks: ArrayBuffer[] = [];
  const append = (bytes: Uint8Array) => {
    if (!bytes.length) return;
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    chunks.push(copy.buffer);
  };
  const pcm = channels.map(() => new Int16Array(1152));
  for (let offset = 0; offset < buffer.length; offset += 1152) {
    const count = Math.min(1152, buffer.length - offset);
    channels.forEach((channel, c) => {
      for (let i = 0; i < count; i++) {
        const sample = Math.max(-1, Math.min(1, channel[offset + i]));
        pcm[c][i] = Math.round(sample * (sample < 0 ? 32768 : 32767));
      }
    });
    append(encoder.encodeBuffer(pcm[0].subarray(0, count), pcm[1]?.subarray(0, count)));
    if (offset % (1152 * 24) === 0) {
      progress(offset / buffer.length);
      await yieldFrame();
    }
  }
  append(encoder.flush());
  progress(1);
  return new Blob(chunks, { type: 'audio/mpeg' });
}
