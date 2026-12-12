import { midiToFreq } from '../model/musicTheory';
import type { FMPatch } from '../model/types';
import type { VoiceTail } from './synthPoly';

/**
 * Two operator FM voice (carrier + modulator) with an exponential index
 * envelope, amp ADSR and an optional detuned second carrier for width.
 */
export function playFMNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  patch: FMPatch,
  midi: number,
  when: number,
  duration: number,
  velocity: number,
): VoiceTail {
  const frequency = midiToFreq(midi);
  const peak = Math.max(0.0005, patch.volume * velocity * 0.3);
  const amp = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = Math.max(200, Math.min(18000, patch.cutoff));
  filter.Q.value = Math.max(0.0001, patch.resonance);

  filter.connect(amp);
  amp.connect(destination);

  const carriers: OscillatorNode[] = [];
  const makeCarrier = (detune: number, level: number): void => {
    const carrier = ctx.createOscillator();
    carrier.type = patch.carrier;
    carrier.frequency.value = frequency;
    carrier.detune.value = detune;

    const modulator = ctx.createOscillator();
    modulator.type = 'sine';
    modulator.frequency.value = frequency * Math.max(0.5, patch.ratio);
    const modGain = ctx.createGain();
    const indexHz = frequency * Math.max(0, patch.index);
    modGain.gain.setValueAtTime(indexHz, when);
    modGain.gain.exponentialRampToValueAtTime(
      Math.max(0.01, indexHz * 0.12),
      when + Math.max(0.02, patch.indexDecay),
    );
    modulator.connect(modGain);
    modGain.connect(carrier.frequency);

    const gain = ctx.createGain();
    gain.gain.value = level;
    carrier.connect(gain);
    gain.connect(filter);
    carriers.push(carrier, modulator);
  };

  makeCarrier(0, 1);
  if (patch.chorus > 0.001) makeCarrier(7, patch.chorus * 0.5);

  const attack = Math.max(0.002, patch.ampADSR.attack);
  const decay = Math.max(0.01, patch.ampADSR.decay);
  const release = Math.max(0.02, patch.ampADSR.release);
  const sustain = Math.max(0.0001, patch.ampADSR.sustain);
  const gateEnd = when + Math.max(0.05, duration);
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(peak, when + attack);
  amp.gain.exponentialRampToValueAtTime(
    Math.max(0.0001, peak * sustain),
    when + attack + decay,
  );
  amp.gain.setValueAtTime(Math.max(0.0001, peak * sustain), Math.max(when + attack + decay, gateEnd - 0.01));
  amp.gain.exponentialRampToValueAtTime(0.0001, gateEnd + release);

  const end = gateEnd + release;
  for (const osc of carriers) {
    osc.start(when);
    osc.stop(end + 0.02);
  }
  return { endTime: end };
}
