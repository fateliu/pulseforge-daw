import { createNoiseBuffer } from './effects';
import type { DrumKit, DrumVoiceId } from '../model/types';
import type { VoiceTail } from './synthPoly';

const METALLIC_RATIOS = [1, 1.342, 1.732, 2.117, 2.549, 3.184];

function nowOr(when: number): number {
  return when;
}

function percussionGain(
  ctx: BaseAudioContext,
  when: number,
  peak: number,
  attack: number,
  decay: number,
): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, nowOr(when));
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  return gain;
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseSource(ctx: BaseAudioContext, when: number, end: number): AudioBufferSourceNode {
  let buffer = noiseCache.get(ctx);
  if (!buffer) {
    buffer = createNoiseBuffer(ctx, 2, 0x1f123bb5);
    noiseCache.set(ctx, buffer);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const duration = Math.min(1.9, Math.max(0.05, end - when + 0.2));
  const offset = (when * 7.31) % Math.max(0.01, 2 - duration);
  source.start(when, offset);
  source.stop(end + 0.02);
  return source;
}

/** Synthesises one drum hit and returns the time it finishes. */
export function playDrum(
  ctx: BaseAudioContext,
  destination: AudioNode,
  voice: DrumVoiceId,
  kit: DrumKit,
  when: number,
  velocity: number,
): VoiceTail {
  const settings = kit[voice];
  const level = Math.max(0.0001, settings.level * velocity * 0.7);
  const decay = Math.max(0.03, settings.decay);
  const pitch = settings.pitch;
  const tone = Math.max(0, Math.min(1, settings.tone));

  switch (voice) {
    case 'kick': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const startHz = 60 + pitch * 2.6;
      osc.frequency.setValueAtTime(startHz * 2.4, when);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, startHz * 0.62), when + 0.09);
      const gain = percussionGain(ctx, when, level * 1.15, 0.004, decay);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(when);
      osc.stop(when + decay + 0.1);

      const click = noiseSource(ctx, when, when + 0.03);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2400;
      const clickGain = percussionGain(ctx, when, level * tone * 0.35, 0.001, 0.025);
      click.connect(hp);
      hp.connect(clickGain);
      clickGain.connect(destination);
      return { endTime: when + decay + 0.12 };
    }
    case 'snare': {
      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(140 + pitch * 1.4, when);
      body.frequency.exponentialRampToValueAtTime(110, when + 0.08);
      const bodyGain = percussionGain(ctx, when, level * 0.62, 0.002, decay * 0.8);
      body.connect(bodyGain);
      bodyGain.connect(destination);
      body.start(when);
      body.stop(when + decay + 0.05);

      const noise = noiseSource(ctx, when, when + decay);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400 + tone * 2200;
      bp.Q.value = 0.9;
      const noiseGain = percussionGain(ctx, when, level * 0.8, 0.001, decay);
      noise.connect(bp);
      bp.connect(noiseGain);
      noiseGain.connect(destination);
      return { endTime: when + decay + 0.05 };
    }
    case 'clap': {
      const noise = noiseSource(ctx, when, when + decay + 0.08);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900 + tone * 900;
      bp.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      [0, 0.011, 0.022, 0.031].forEach((offset, i) => {
        const amp = level * (i === 3 ? 0.55 : 0.3);
        gain.gain.setValueAtTime(amp, when + offset);
        gain.gain.exponentialRampToValueAtTime(0.0001, when + offset + 0.035);
      });
      noise.connect(bp);
      bp.connect(gain);
      gain.connect(destination);
      return { endTime: when + decay + 0.1 };
    }
    case 'closedHat':
    case 'openHat': {
      const isOpen = voice === 'openHat';
      const noise = noiseSource(ctx, when, when + decay + 0.05);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6000 + tone * 3200;
      const gain = percussionGain(ctx, when, level * (isOpen ? 0.7 : 0.6), 0.001, isOpen ? decay : Math.min(decay, 0.08));

      const merger = ctx.createGain();
      merger.gain.value = 0.18;
      for (const ratio of METALLIC_RATIOS) {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = 40 + pitch * (1.2 + ratio * 0.35);
        osc.connect(merger);
        osc.start(when);
        osc.stop(when + decay + 0.06);
      }
      merger.connect(hp);
      noise.connect(hp);
      hp.connect(gain);
      gain.connect(destination);
      return { endTime: when + decay + 0.1 };
    }
    case 'tom': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(80 + pitch * 1.6, when);
      osc.frequency.exponentialRampToValueAtTime(Math.max(42, pitch * 1.1), when + decay * 0.8);
      const gain = percussionGain(ctx, when, level * 0.9, 0.003, decay);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(when);
      osc.stop(when + decay + 0.05);
      return { endTime: when + decay + 0.06 };
    }
    case 'rim': {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 320 + pitch * 4;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800 + tone * 1500;
      bp.Q.value = 4;
      const gain = percussionGain(ctx, when, level * 0.5, 0.001, Math.min(decay, 0.09));
      osc.connect(bp);
      bp.connect(gain);
      gain.connect(destination);
      osc.start(when);
      osc.stop(when + decay + 0.03);

      const noise = noiseSource(ctx, when, when + 0.05);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3200;
      const nGain = percussionGain(ctx, when, level * 0.25, 0.001, 0.04);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(destination);
      return { endTime: when + decay + 0.05 };
    }
    case 'crash': {
      const noise = noiseSource(ctx, when, when + decay);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4200 + tone * 2200;
      const gain = percussionGain(ctx, when, level * 0.55, 0.004, decay);
      noise.connect(hp);
      hp.connect(gain);
      gain.connect(destination);
      const merger = ctx.createGain();
      merger.gain.value = 0.1;
      for (const ratio of METALLIC_RATIOS) {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = 90 + pitch * ratio * 1.6;
        osc.connect(merger);
        osc.start(when);
        osc.stop(when + decay);
      }
      merger.connect(hp);
      return { endTime: when + decay + 0.05 };
    }
    default:
      return { endTime: when };
  }
}
