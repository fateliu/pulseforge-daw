export type Waveform = 'sawtooth' | 'square' | 'triangle' | 'sine';
export interface ADSR {
  /** seconds */
  attack: number;
  /** seconds */
  decay: number;
  /** 0..1 of peak */
  sustain: number;
  /** seconds */
  release: number;
}
export interface PolyPatch {
  kind: 'poly';
  wave1: Waveform;
  wave2: Waveform;
  /** oscillator 2 detune, cents */
  detune: number;
  /** oscillator 2 mix 0..1 */
  osc2Level: number;
  /** sub oscillator 0..1 */
  subLevel: number;
  /** base filter cutoff Hz */
  cutoff: number;
  resonance: number;
  /** filter envelope amount 0..1 (octaves of sweep) */
  filterEnv: number;
  filterADSR: ADSR;
  ampADSR: ADSR;
  lfoRate: number;
  lfoDepth: number;
  spread: number;
  volume: number;
}
export interface BassPatch {
  kind: 'bass';
  wave: Waveform;
  subWave: Waveform;
  cutoff: number;
  resonance: number;
  /** filter env amount 0..1 */
  envAmount: number;
  envDecay: number;
  /** glide time seconds */
  glide: number;
  /** waveshaper drive 0..1 */
  drive: number;
  subLevel: number;
  volume: number;
}
export interface FMPatch {
  kind: 'fm';
  carrier: Waveform;
  /** modulator frequency ratio to carrier */
  ratio: number;
  /** modulation index (radians-ish) */
  index: number;
  indexDecay: number;
  ampADSR: ADSR;
  cutoff: number;
  resonance: number;
  /** chorus mix 0..1 */
  chorus: number;
  volume: number;
}
export type Patch = PolyPatch | BassPatch | FMPatch;
export interface Note {
  id: string;
  /** MIDI note number */
  pitch: number;
  /** start in beats */
  start: number;
  /** duration in beats */
  duration: number;
  /** 0..1 */
  velocity: number;
}
export interface AutomationPoint {
  id: string;
  /** beats */
  time: number;
  /** 0..1 normalized filter cutoff */
  value: number;
}
export interface Pattern {
  notes: Note[];
  /** 8 drum voices x 32 sixteenth steps, velocity 0..1 */
  steps: number[][];
  automation: AutomationPoint[];
}
export type TrackKind = 'drum' | 'bass' | 'poly' | 'fm';
export interface MixerState {
  volume: number;
  pan: number;
  mute: boolean;
  solo: boolean;
  reverbSend: number;
  delaySend: number;
}
export type DrumVoiceId =
  | 'kick'
  | 'snare'
  | 'clap'
  | 'closedHat'
  | 'openHat'
  | 'tom'
  | 'rim'
  | 'crash';
export const DRUM_VOICES: readonly DrumVoiceId[] = [
  'kick',
  'snare',
  'clap',
  'closedHat',
  'openHat',
  'tom',
  'rim',
  'crash',
] as const;
export const DRUM_LABELS: Record<DrumVoiceId, string> = {
  kick: 'KICK',
  snare: 'SNR',
  clap: 'CLAP',
  closedHat: 'CH',
  openHat: 'OH',
  tom: 'TOM',
  rim: 'RIM',
  crash: 'CRSH',
};
export interface DrumVoiceSettings {
  pitch: number;
  decay: number;
  level: number;
  tone: number;
}
export type DrumKit = Record<DrumVoiceId, DrumVoiceSettings>;
export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  color: string;
  mixer: MixerState;
  patch: Patch;
  drumKit?: DrumKit;
  pattern: Pattern;
}
export interface MasterState {
  volume: number;
  eqLow: number;
  eqMid: number;
  eqHigh: number;
  drive: number;
  reverbDecay: number;
  delayFeedback: number;
  delayDivision: number;
}
export interface Project {
  id: string;
  name: string;
  bpm: number;
  swing: number;
  bars: number;
  beatsPerBar: number;
  root: number;
  scale: ScaleName;
  tracks: Track[];
  master: MasterState;
}
export type ScaleName =
  | 'chromatic'
  | 'minor'
  | 'major'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'harmonicMinor';
export interface VisualFrame {
  spectrum: Uint8Array;
  waveform: Float32Array;
  left: Float32Array;
  right: Float32Array;
  masterPeak: number;
  trackPeaks: Record<string, number>;
  playing: boolean;
}
