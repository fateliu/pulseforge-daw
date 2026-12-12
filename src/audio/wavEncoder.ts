/**
 * Minimal, dependency free 16-bit PCM WAV encoder.
 * Channels are equal length float arrays in -1..1. Output is interleaved
 * little-endian PCM with a canonical 44 byte RIFF header.
 */
export interface WavInfo {
  riff: string;
  wave: string;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  dataBytes: number;
  frames: number;
  byteLength: number;
}

const HEADER_BYTES = 44;

export function encodeWav(channels: readonly Float32Array[], sampleRate = 44100): ArrayBuffer {
  if (channels.length === 0) throw new Error('encodeWav requires at least one channel');
  const channelCount = channels.length;
  let frames = channels[0].length;
  for (const ch of channels) {
    if (ch.length !== frames) throw new Error('all channels must share the same length');
  }
  frames = Math.max(0, frames);
  const dataBytes = frames * channelCount * 2;
  const buffer = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  let offset = 0;

  const writeString = (text: string): void => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset++, text.charCodeAt(i));
  };
  const writeUint32 = (value: number): void => {
    view.setUint32(offset, value, true);
    offset += 4;
  };
  const writeUint16 = (value: number): void => {
    view.setUint16(offset, value, true);
    offset += 2;
  };

  writeString('RIFF');
  writeUint32(36 + dataBytes);
  writeString('WAVE');
  writeString('fmt ');
  writeUint32(16); // PCM chunk size
  writeUint16(1); // format = PCM
  writeUint16(channelCount);
  writeUint32(sampleRate);
  writeUint32(sampleRate * channelCount * 2); // byte rate
  writeUint16(channelCount * 2); // block align
  writeUint16(16); // bits per sample
  writeString('data');
  writeUint32(dataBytes);

  let p = HEADER_BYTES;
  for (let frame = 0; frame < frames; frame++) {
    for (let ch = 0; ch < channelCount; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][frame]));
      // asymmetric scaling avoids overflow at exactly +1.0
      const int = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(p, Math.round(int), true);
      p += 2;
    }
  }
  return buffer;
}

export function readWavInfo(buffer: ArrayBuffer): WavInfo {
  if (buffer.byteLength < HEADER_BYTES) throw new Error('buffer shorter than a WAV header');
  const view = new DataView(buffer);
  const ascii = (start: number, length: number): string => {
    let text = '';
    for (let i = 0; i < length; i++) text += String.fromCharCode(view.getUint8(start + i));
    return text;
  };
  const riff = ascii(0, 4);
  const wave = ascii(8, 4);
  const fmt = ascii(12, 4);
  const dataTag = ascii(36, 4);
  if (riff !== 'RIFF' || wave !== 'WAVE' || fmt !== 'fmt ' || dataTag !== 'data') {
    throw new Error('not a canonical PCM WAV file');
  }
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bitsPerSample = view.getUint16(34, true);
  const dataBytes = view.getUint32(40, true);
  return {
    riff,
    wave,
    channels,
    sampleRate,
    bitsPerSample,
    dataBytes,
    frames: dataBytes / (channels * (bitsPerSample / 8)),
    byteLength: buffer.byteLength,
  };
}

/** RMS of one channel, handy for verifying a rendered signal is not silent. */
export function channelRms(channel: Float32Array): number {
  if (channel.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < channel.length; i++) sum += channel[i] * channel[i];
  return Math.sqrt(sum / channel.length);
}

/** Interleaved PCM (as produced by encodeWav) back to per-channel float arrays. */
export function decodePcm16(buffer: ArrayBuffer): Float32Array[] {
  const info = readWavInfo(buffer);
  if (info.bitsPerSample !== 16) throw new Error('decodePcm16 expects 16-bit PCM');
  const view = new DataView(buffer);
  const channels: Float32Array[] = Array.from(
    { length: info.channels },
    () => new Float32Array(info.frames),
  );
  let offset = HEADER_BYTES;
  for (let frame = 0; frame < info.frames; frame++) {
    for (let ch = 0; ch < info.channels; ch++) {
      channels[ch][frame] = view.getInt16(offset, true) / 0x8000;
      offset += 2;
    }
  }
  return channels;
}
