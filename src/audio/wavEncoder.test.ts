import { describe, expect, it } from 'vitest';
import { channelRms, decodePcm16, encodeWav, readWavInfo } from './wavEncoder';

function sine(frames: number, hz: number, amplitude = 0.5): Float32Array {
  const data = new Float32Array(frames);
  for (let i = 0; i < frames; i++) data[i] = Math.sin((2 * Math.PI * hz * i) / 44100) * amplitude;
  return data;
}

describe('WAV encoder', () => {
  it('writes canonical RIFF/WAVE/fmt/data headers with exact byte lengths', () => {
    const frames = 512;
    const buffer = encodeWav([sine(frames, 220), sine(frames, 330)], 44100);
    const info = readWavInfo(buffer);
    expect([info.riff, info.wave, info.channels, info.sampleRate, info.bitsPerSample]).toEqual([
      'RIFF', 'WAVE', 2, 44100, 16,
    ]);
    expect(info.frames).toBe(frames);
    expect(info.dataBytes).toBe(frames * 4);
    expect(buffer.byteLength).toBe(44 + frames * 4);
    const view = new DataView(buffer);
    expect(view.getUint32(4, true)).toBe(buffer.byteLength - 8);
    expect(view.getUint32(40, true)).toBe(frames * 4);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint32(28, true)).toBe(44100 * 4);
    expect(view.getUint16(32, true)).toBe(4);
  });

  it('round-trips PCM with the right energy and stereo balance', () => {
    const frames = 2048;
    const buffer = encodeWav([sine(frames, 440, 0.8), sine(frames, 440, 0.4)], 44100);
    const [left, right] = decodePcm16(buffer);
    expect(left.length).toBe(frames);
    expect(channelRms(left)).toBeGreaterThan(0.2);
    expect(channelRms(left)).toBeLessThan(0.7);
    expect(channelRms(right)).toBeCloseTo(channelRms(left) / 2, 2);
    let peak = 0;
    for (const sample of left) peak = Math.max(peak, Math.abs(sample));
    expect(peak).toBeLessThanOrEqual(1);
    expect(peak).toBeGreaterThan(0.6);
  });

  it('clips out-of-range values and rejects malformed channel sets', () => {
    const [channel] = decodePcm16(encodeWav([new Float32Array([2, -2, 0.5])], 48000));
    expect(channel[0]).toBeCloseTo(1, 3);
    expect(channel[1]).toBeCloseTo(-1, 3);
    expect(channel[2]).toBeCloseTo(0.5, 2);
    expect(() => encodeWav([])).toThrow();
    expect(() => encodeWav([new Float32Array(4), new Float32Array(5)])).toThrow();
  });
});
