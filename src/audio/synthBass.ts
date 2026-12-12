import { midiToFreq } from '../model/musicTheory';
import type { BassPatch } from '../model/types';
import type { VoiceTail } from './synthPoly';

function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(1024);
  const k = 1 + amount * 32;
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

/**
 * Monophonic acid / sub bass voice: glide from the previous pitch, resonant
 * low pass with a decaying envelope, tanh saturation and a sine sub layer.
 */
export function playBassNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  patch: BassPatch,
  midi: number,
  when: number,
  duration: number,
  velocity: number,
  previousMidi?: number,
): VoiceTail {
  const target = midiToFreq(midi);
  const startFreq = previousMidi === undefined ? target : midiToFreq(previousMidi);
  const peak = Math.max(0.0005, patch.volume * velocity * 0.5);
  const glide = Math.max(0.001, patch.glide);

  const amp = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = Math.max(0.0001, patch.resonance);

  const cutoff = Math.max(60, patch.cutoff);
  const sweep = cutoff * (1 + patch.envAmount * 9);
  filter.frequency.setValueAtTime(Math.min(sweep, 18000), when);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(50, cutoff * 0.7),
    when + Math.max(0.05, patch.envDecay),
  );

  const shaper = ctx.createWaveShaper();
  shaper.curve = driveCurve(patch.drive);
  shaper.oversample = '2x';
  const output = ctx.createGain();
  output.gain.value = 0.9;

  filter.connect(shaper);
  shaper.connect(amp);
  amp.connect(output);
  output.connect(destination);

  const osc = ctx.createOscillator();
  osc.type = patch.wave;
  osc.frequency.setValueAtTime(startFreq, when);
  if (previousMidi !== undefined && Math.abs(previousMidi - midi) > 0.01) {
    osc.frequency.exponentialRampToValueAtTime(target, when + glide);
  } else {
    osc.frequency.setValueAtTime(target, when);
  }
  const oscGain = ctx.createGain();
  oscGain.gain.value = 0.85;
  osc.connect(oscGain);
  oscGain.connect(filter);

  const sub = ctx.createOscillator();
  sub.type = patch.subWave;
  sub.frequency.setValueAtTime(startFreq / 2, when);
  if (previousMidi !== undefined && Math.abs(previousMidi - midi) > 0.01) {
    sub.frequency.exponentialRampToValueAtTime(target / 2, when + glide);
  } else {
    sub.frequency.setValueAtTime(target / 2, when);
  }
  const subGain = ctx.createGain();
  subGain.gain.value = patch.subLevel * 0.8;
  sub.connect(subGain);
  subGain.connect(filter);

  const attack = 0.006;
  const release = 0.07;
  const gateEnd = when + Math.max(0.05, duration);
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(peak, when + attack);
  amp.gain.setValueAtTime(peak, Math.max(when + attack + 0.01, gateEnd - 0.01));
  amp.gain.exponentialRampToValueAtTime(0.0001, gateEnd + release);

  const end = gateEnd + release;
  osc.start(when);
  sub.start(when);
  osc.stop(end + 0.01);
  sub.stop(end + 0.01);
  return { endTime: end };
}
