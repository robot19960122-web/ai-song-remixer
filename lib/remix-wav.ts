export type Recording = { sampleRate: number; channels: Float32Array[] };

/** PCM export; interleave channels without truncating the tail. */
export function encodeWav({ sampleRate, channels }: Recording): ArrayBuffer {
  const frames = channels[0]?.length ?? 0;
  const count = channels.length;
  if (!frames || !count || channels.some((channel) => channel.length !== frames)) {
    throw new RangeError('Invalid PCM channel lengths');
  }
  const dataSize = frames * count * 2;
  const bytes = new ArrayBuffer(44 + dataSize);
  const view = new DataView(bytes);
  const tag = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  tag(0, 'RIFF');
  view.setUint32(4, dataSize + 36, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, count, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * count * 2, true);
  view.setUint16(32, count * 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (const channel of channels) {
      const value = Math.max(-1, Math.min(1, channel[i]));
      view.setInt16(offset, Math.round(value * (value < 0 ? 32768 : 32767)), true);
      offset += 2;
    }
  }
  return bytes;
}
