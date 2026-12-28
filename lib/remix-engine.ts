import type { Recording } from './remix-wav';

import {createRemixEffects, type RemixSettings} from './remix-effects';
import {clipFades, type Clip} from './remix-clip';
export type {Direction, RemixSettings} from './remix-effects';

export function decodeSong(bytes: ArrayBuffer) {
  // Fixed sample rate for the DSP and MP3 encoder, regardless of playback hardware.
  return new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes);
}

export function channelData(buffer: AudioBuffer): Recording {
  return { sampleRate: buffer.sampleRate, channels: Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i)) };
}

export async function renderSong(source: AudioBuffer, settings: RemixSettings, progress: (fraction: number) => void, clip?: Clip) {
  const rate = settings.tempo / 100;
  const {strength, volume} = settings;
  if (!Number.isFinite(settings.bass ?? 0) || Math.abs(settings.bass ?? 0) > 12 || !Number.isFinite(rate) || rate < .5 || rate > 2 || !Number.isFinite(strength) || strength < 0 || strength > 100
      || !Number.isFinite(volume) || volume < 0 || volume > 150) throw new RangeError('Invalid remix settings');
  const {channels: sourceChannels, sampleRate} = channelData(source);
  const start = clip ? Math.round(clip.start * sampleRate) : 0;
  const end = clip ? Math.min(source.length, Math.round(clip.end * sampleRate)) : source.length;
  const channels = sourceChannels.map(data => data.subarray(start, end));
  const frames = Math.max(1, Math.round((end - start) / rate));
  const shiftPitch = !(settings.keepPitch ?? (settings.style !== 'nightcore'));
  const context = new OfflineAudioContext(channels.length, frames, sampleRate);
  const stretched = context.createBuffer(channels.length, shiftPitch ? end - start : frames, sampleRate);
  if (rate === 1 || shiftPitch) {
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
  const effects = createRemixEffects(context);
  effects.update(settings);
  player.connect(effects.input);
  if (shiftPitch) player.playbackRate.value = rate;
  if (clip && (clip.fadeIn || clip.fadeOut)) {
    const envelope = context.createGain();
    const {fadeIn, fadeOut} = clipFades(clip, rate);
    const duration = frames / sampleRate;
    envelope.gain.setValueAtTime(fadeIn > 0 ? 0 : 1, 0);
    if (fadeIn > 0) envelope.gain.linearRampToValueAtTime(1, fadeIn);
    if (fadeOut > 0) {
      envelope.gain.setValueAtTime(1, Math.max(fadeIn, duration - fadeOut));
      envelope.gain.linearRampToValueAtTime(0, duration);
    }
    effects.output.connect(envelope).connect(context.destination);
  } else effects.output.connect(context.destination);
  player.start();
  progress(.75);
  const result = await context.startRendering();
  progress(1);
  return result;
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
