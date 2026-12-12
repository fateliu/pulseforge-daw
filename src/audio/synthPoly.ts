import { midiToFreq } from '../model/musicTheory';
import type { PolyPatch } from '../model/types';

export interface VoiceTail {
  /** AudioContext time when the last node stops. */
  endTime: number;
}

function adsrGain(
  param: AudioParam,
  when: number,
  peak: number,
  adsr: { attack: number; decay: number; sustain: number; release: number },
  duration: number,
): number {
  const attack = Math.max(0.002, adsr.attack);
  const decay = Math.max(0.01, adsr.decay);
  const sustain = Math.max(0.0001, adsr.sustain);
  const release = Math.max(0.02, adsr.release);
  const start = when;
  const attackEnd = start + attack;
  const decayEnd = attackEnd + decay;
  const gateEnd = Math.max(decayEnd, start + Math.max(0.04, duration) - 0.01);
  param.setValueAtTime(0.0001, start);
  param.exponentialRampToValueAtTime(Math.max(0.0002, peak), attackEnd);
  param.exponentialRampToValueAtTime(Math.max(0.0001, peak * sustain), decayEnd);
  param.setValueAtTime(Math.max(0.0001, peak * sustain), gateEnd);
  param.exponentialRampToValueAtTime(0.0001, gateEnd + release);
  return gateEnd + release;
}

/**
 * Two oscillator subtractive voice with sub, detune, per-voice filter
 * envelope and optional LFO modulation. Returns the time the voice ends.
 */
export function playPolyNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  patch: PolyPatch,
  midi: number,
  when: number,
  duration: number,
  velocity: number,
): VoiceTail {
  const frequency = midiToFreq(midi);
  const peak = Math.max(0.0005, patch.volume * velocity * 0.24);
  const amp = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = Math.max(0.0001, patch.resonance);
  const baseCutoff = Math.max(80, Math.min(16000, patch.cutoff));
  const sweep = Math.pow(2, patch.filterEnv * 3.6);

  const fAttack = Math.max(0.002, patch.filterADSR.attack);
  const fDecay = Math.max(0.01, patch.filterADSR.decay);
  const fSustain = 0.25 + patch.filterADSR.sustain * 0.75;
  filter.frequency.setValueAtTime(baseCutoff, when);
  filter.frequency.exponentialRampToValueAtTime(
    Math.min(18000, baseCutoff * sweep),
    when + fAttack,
  );
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(60, baseCutoff * (1 + patch.filterEnv * fSustain * 2)),
    when + fAttack + fDecay,
  );

  const panner = ctx.createStereoPanner();
  panner.pan.value = patch.spread === 0 ? 0 : ((midi % 7) / 6 - 0.5) * patch.spread * 0.8;
  filter.connect(amp);
  amp.connect(panner);
  panner.connect(destination);

  const osc1 = ctx.createOscillator();
  osc1.type = patch.wave1;
  osc1.frequency.value = frequency;
  const osc1Gain = ctx.createGain();
  osc1Gain.gain.value = 0.55;
  osc1.connect(osc1Gain);
  osc1Gain.connect(filter);

  const osc2 = ctx.createOscillator();
  osc2.type = patch.wave2;
  osc2.frequency.value = frequency;
  osc2.detune.value = patch.detune;
  const osc2Gain = ctx.createGain();
  osc2Gain.gain.value = 0.55 * patch.osc2Level;
  osc2.connect(osc2Gain);
  osc2Gain.connect(filter);

  const oscillators: OscillatorNode[] = [osc1, osc2];

  if (patch.subLevel > 0.001) {
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = frequency / 2;
    const subGain = ctx.createGain();
    subGain.gain.value = patch.subLevel * 0.6;
    sub.connect(subGain);
    subGain.connect(filter);
    oscillators.push(sub);
  }

  let lfo: OscillatorNode | null = null;
  if (patch.lfoDepth > 0.001) {
    lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = Math.max(0.05, patch.lfoRate);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = patch.lfoDepth * 700;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    oscillators.push(lfo);
  }

  const end = adsrGain(amp.gain, when, peak, patch.ampADSR, duration);
  for (const osc of oscillators) {
    osc.start(when);
    osc.stop(end + 0.02);
  }
  return { endTime: end };
}
