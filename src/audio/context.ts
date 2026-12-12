import type { MasterState } from '../model/types';

let sharedContext: AudioContext | null = null;

export interface AudioDeviceInfo {
  sampleRate: number;
  state: AudioContextState;
  baseLatency: number;
}

export function getAudioContext(): AudioContext {
  if (!sharedContext) {
    const Ctor = window.AudioContext;
    sharedContext = new Ctor({ latencyHint: 'interactive', sampleRate: 44100 });
  }
  return sharedContext;
}

export async function ensureAudioRunning(): Promise<AudioContext> {
  const ctx = getAudioContext();
  if (ctx.state !== 'running') await ctx.resume();
  return ctx;
}

export function audioDeviceInfo(): AudioDeviceInfo | null {
  if (!sharedContext) return null;
  return {
    sampleRate: sharedContext.sampleRate,
    state: sharedContext.state,
    baseLatency: sharedContext.baseLatency,
  };
}

export interface MasterChain {
  input: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  drive: WaveShaperNode;
  compressor: DynamicsCompressorNode;
  limiter: DynamicsCompressorNode;
  gain: GainNode;
  analyser: AnalyserNode;
  output: GainNode;
  apply: (state: MasterState) => void;
}

function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const k = amount * 60;
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

export function createMasterChain(ctx: BaseAudioContext, destination: AudioNode): MasterChain {
  const input = ctx.createGain();
  input.gain.value = 1;

  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 110;
  eqLow.gain.value = 0;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = 1100;
  eqMid.Q.value = 0.9;
  eqMid.gain.value = 0;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.value = 6200;
  eqHigh.gain.value = 0;

  const drive = ctx.createWaveShaper();
  drive.curve = driveCurve(0.12);
  drive.oversample = '2x';

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 12;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.006;
  compressor.release.value = 0.18;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1.5;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;

  const gain = ctx.createGain();
  gain.gain.value = 0.8;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.72;
  analyser.minDecibels = -96;
  analyser.maxDecibels = -6;

  const output = ctx.createGain();
  output.gain.value = 1;

  input.connect(eqLow);
  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  eqHigh.connect(drive);
  drive.connect(compressor);
  compressor.connect(limiter);
  limiter.connect(gain);
  gain.connect(analyser);
  analyser.connect(output);
  output.connect(destination);

  const apply = (state: MasterState): void => {
    eqLow.gain.value = state.eqLow;
    eqMid.gain.value = state.eqMid;
    eqHigh.gain.value = state.eqHigh;
    drive.curve = driveCurve(state.drive);
    gain.gain.value = state.volume;
  };
  apply({
    volume: 0.8,
    eqLow: 0,
    eqMid: 0,
    eqHigh: 0,
    drive: 0.12,
    reverbDecay: 2.8,
    delayFeedback: 0.32,
    delayDivision: 0.75,
  });

  return { input, eqLow, eqMid, eqHigh, drive, compressor, limiter, gain, analyser, output, apply };
}
