/** Deterministic PRNG so rendered impulses and noise are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createNoiseBuffer(ctx: BaseAudioContext, seconds = 1, seed = 0x51ed270b): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const rand = mulberry32(seed);
  for (let i = 0; i < length; i++) data[i] = rand() * 2 - 1;
  return buffer;
}

/** Procedural stereo impulse response: sparse early reflections + diffuse tail. */
export function createReverbImpulse(
  ctx: BaseAudioContext,
  seconds = 2.8,
  decay = 2.6,
  seed = 0x9e3779b9,
): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * seconds));
  const impulse = ctx.createBuffer(2, length, rate);
  const rand = mulberry32(seed);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const preDelay = t < 0.018 ? 0 : 1;
      const env = Math.pow(1 - i / length, decay);
      // gentle low-pass on the tail keeps the reverb dark and musical
      const white = rand() * 2 - 1;
      lp += (white - lp) * 0.42;
      data[i] = lp * env * preDelay * (ch === 0 ? 0.92 : 0.88);
    }
    // a few discrete early reflections for depth
    const reflections = [0.031, 0.047, 0.071, 0.103, 0.149];
    reflections.forEach((time, index) => {
      const pos = Math.floor((time + ch * 0.003) * rate);
      if (pos < length) data[pos] += (0.42 - index * 0.06) * (ch === 0 ? 1 : 0.82);
    });
  }
  return impulse;
}

export interface StereoBus {
  input: GainNode;
  output: GainNode;
  wet: GainNode;
}

export function createReverb(
  ctx: BaseAudioContext,
  seconds = 2.8,
  decay = 2.6,
  wet = 0.32,
): StereoBus & { convolver: ConvolverNode } {
  const input = ctx.createGain();
  const dry = ctx.createGain();
  const wetGain = ctx.createGain();
  const output = ctx.createGain();
  const convolver = ctx.createConvolver();
  convolver.buffer = createReverbImpulse(ctx, seconds, decay);
  wetGain.gain.value = wet;
  dry.gain.value = 1;
  input.connect(dry);
  dry.connect(output);
  input.connect(convolver);
  convolver.connect(wetGain);
  wetGain.connect(output);
  return { input, output, wet: wetGain, convolver };
}

export interface DelayBus {
  input: GainNode;
  output: GainNode;
  left: DelayNode;
  right: DelayNode;
  feedback: GainNode;
  setTime: (seconds: number) => void;
  setFeedback: (amount: number) => void;
}

/** True ping-pong delay: echoes alternate hard left / hard right. */
export function createPingPongDelay(
  ctx: BaseAudioContext,
  time = 0.4,
  feedback = 0.32,
  wet = 0.3,
): DelayBus {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const left = ctx.createDelay(2);
  const right = ctx.createDelay(2);
  const fb = ctx.createGain();
  const wetGain = ctx.createGain();
  const highpass = ctx.createBiquadFilter();
  const merger = ctx.createChannelMerger(2);

  highpass.type = 'highpass';
  highpass.frequency.value = 240;
  left.delayTime.value = time;
  right.delayTime.value = time;
  fb.gain.value = Math.min(0.85, Math.max(0, feedback));
  wetGain.gain.value = wet;

  input.connect(highpass);
  highpass.connect(left);
  left.connect(right);
  right.connect(fb);
  fb.connect(left);
  left.connect(merger, 0, 0);
  right.connect(merger, 0, 1);
  merger.connect(wetGain);
  wetGain.connect(output);

  return {
    input,
    output,
    left,
    right,
    feedback: fb,
    setTime: (seconds: number) => {
      const clamped = Math.min(1.5, Math.max(0.02, seconds));
      left.delayTime.setTargetAtTime(clamped, ctx.currentTime, 0.05);
      right.delayTime.setTargetAtTime(clamped, ctx.currentTime, 0.05);
    },
    setFeedback: (amount: number) => {
      fb.gain.setTargetAtTime(Math.min(0.85, Math.max(0, amount)), ctx.currentTime, 0.05);
    },
  };
}

export interface Chorus {
  input: GainNode;
  output: GainNode;
  wet: GainNode;
}

/** Stereo modulated short delay, two LFOs in quadrature for width. */
export function createChorus(
  ctx: BaseAudioContext,
  rate = 0.8,
  depth = 0.0035,
  mix = 0.4,
): Chorus {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const merger = ctx.createChannelMerger(2);
  dry.gain.value = 1;
  wet.gain.value = mix;
  input.connect(dry);
  dry.connect(output);

  for (let ch = 0; ch < 2; ch++) {
    const delay = ctx.createDelay(0.05);
    delay.delayTime.value = 0.014 + ch * 0.004;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = rate * (ch === 0 ? 1 : 0.87);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = depth;
    lfo.connect(lfoGain);
    lfoGain.connect(delay.delayTime);
    lfo.start();
    input.connect(delay);
    delay.connect(merger, 0, ch);
  }
  merger.connect(wet);
  wet.connect(output);
  return { input, output, wet };
}

export function createDriveStage(ctx: BaseAudioContext, amount = 0.4): { input: GainNode; output: GainNode } {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(2048);
  const drive = 1 + amount * 24;
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  shaper.curve = curve;
  shaper.oversample = '4x';
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 5200;
  input.connect(shaper);
  shaper.connect(tone);
  tone.connect(output);
  return { input, output };
}
