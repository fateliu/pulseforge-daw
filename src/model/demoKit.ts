import {
  DRUM_VOICES,
  type ADSR,
  type BassPatch,
  type DrumKit,
  type DrumVoiceId,
  type FMPatch,
  type MasterState,
  type MixerState,
  type Note,
  type PolyPatch,
  type Project,
  type Track,
  type TrackKind,
} from './types';
let uid = 0;
/** Unique id for notes / automation points / tracks within this session. */
export function uidFor(prefix: string): string {
  uid += 1;
  return `${prefix}${uid.toString(36)}`;
}
export function n(pitch: number, start: number, duration: number, velocity = 0.8): Note {
  return { id: uidFor('n'), pitch, start, duration, velocity };
}
export function chord(pitches: readonly number[], start: number, duration: number, velocity = 0.7): Note[] {
  return pitches.map((p) => n(p, start, duration, velocity));
}
export const adsr = (attack: number, decay: number, sustain: number, release: number): ADSR => ({
  attack,
  decay,
  sustain,
  release,
});
export function defaultPoly(kind: 'pad' | 'keys' | 'arp' = 'pad'): PolyPatch {
  if (kind === 'keys') {
    return {
      kind: 'poly',
      wave1: 'sawtooth',
      wave2: 'square',
      detune: 8,
      osc2Level: 0.45,
      subLevel: 0,
      cutoff: 2600,
      resonance: 4,
      filterEnv: 0.45,
      filterADSR: adsr(0.005, 0.32, 0.15, 0.4),
      ampADSR: adsr(0.004, 0.35, 0.42, 0.35),
      lfoRate: 5.2,
      lfoDepth: 0,
      spread: 0.35,
      volume: 0.42,
    };
  }
  if (kind === 'arp') {
    return {
      kind: 'poly',
      wave1: 'sawtooth',
      wave2: 'triangle',
      detune: 12,
      osc2Level: 0.5,
      subLevel: 0,
      cutoff: 3800,
      resonance: 6,
      filterEnv: 0.3,
      filterADSR: adsr(0.004, 0.18, 0.1, 0.22),
      ampADSR: adsr(0.004, 0.2, 0.25, 0.25),
      lfoRate: 6.4,
      lfoDepth: 0.08,
      spread: 0.7,
      volume: 0.3,
    };
  }
  return {
    kind: 'poly',
    wave1: 'sawtooth',
    wave2: 'sawtooth',
    detune: 14,
    osc2Level: 0.72,
    subLevel: 0.12,
    cutoff: 1300,
    resonance: 3,
    filterEnv: 0.35,
    filterADSR: adsr(0.5, 1.1, 0.55, 1.6),
    ampADSR: adsr(0.75, 1.2, 0.72, 2.1),
    lfoRate: 0.36,
    lfoDepth: 0.1,
    spread: 0.85,
    volume: 0.34,
  };
}
export function defaultBass(kind: 'sub' | 'acid' = 'sub'): BassPatch {
  if (kind === 'acid') {
    return {
      kind: 'bass',
      wave: 'sawtooth',
      subWave: 'square',
      cutoff: 320,
      resonance: 16,
      envAmount: 0.72,
      envDecay: 0.18,
      glide: 0.045,
      drive: 0.55,
      subLevel: 0.18,
      volume: 0.5,
    };
  }
  return {
    kind: 'bass',
    wave: 'sawtooth',
    subWave: 'sine',
    cutoff: 420,
    resonance: 5,
    envAmount: 0.42,
    envDecay: 0.24,
    glide: 0.02,
    drive: 0.18,
    subLevel: 0.42,
    volume: 0.46,
  };
}
export function defaultFM(kind: 'lead' | 'ep' = 'lead'): FMPatch {
  if (kind === 'ep') {
    return {
      kind: 'fm',
      carrier: 'sine',
      ratio: 1,
      index: 1.7,
      indexDecay: 1.4,
      ampADSR: adsr(0.005, 1.6, 0.3, 1.1),
      cutoff: 4200,
      resonance: 1,
      chorus: 0.35,
      volume: 0.34,
    };
  }
  return {
    kind: 'fm',
    carrier: 'sine',
    ratio: 2,
    index: 3.4,
    indexDecay: 0.42,
    ampADSR: adsr(0.008, 0.28, 0.42, 0.38),
    cutoff: 6800,
    resonance: 2,
    chorus: 0.12,
    volume: 0.3,
  };
}
export function defaultDrumKit(): DrumKit {
  return {
    kick: { pitch: 48, decay: 0.42, level: 0.95, tone: 0.35 },
    snare: { pitch: 54, decay: 0.2, level: 0.7, tone: 0.5 },
    clap: { pitch: 60, decay: 0.16, level: 0.55, tone: 0.6 },
    closedHat: { pitch: 84, decay: 0.055, level: 0.4, tone: 0.7 },
    openHat: { pitch: 84, decay: 0.32, level: 0.36, tone: 0.65 },
    tom: { pitch: 45, decay: 0.3, level: 0.6, tone: 0.4 },
    rim: { pitch: 72, decay: 0.07, level: 0.4, tone: 0.8 },
    crash: { pitch: 84, decay: 1.4, level: 0.42, tone: 0.75 },
  };
}
export function emptySteps(): number[][] {
  return Array.from({ length: DRUM_VOICES.length }, () => Array<number>(32).fill(0));
}
/** Set velocities for a drum voice on the given 16th-note steps. */
export function hits(
  grid: number[][],
  voice: DrumVoiceId,
  steps: readonly number[],
  velocity = 0.85,
): void {
  const row = DRUM_VOICES.indexOf(voice);
  for (const step of steps) {
    if (row >= 0 && step >= 0 && step < 32) {
      grid[row][step] = Math.max(grid[row][step], velocity);
    }
  }
}
export function defaultMixer(volume: number, pan = 0, reverbSend = 0.2, delaySend = 0.12): MixerState {
  return { volume, pan, mute: false, solo: false, reverbSend, delaySend };
}
interface TrackSpec {
  id: string;
  name: string;
  kind: TrackKind;
  color: string;
  mixer: MixerState;
  patch: PolyPatch | BassPatch | FMPatch;
  notes?: Note[];
  steps?: number[][];
  automation?: { time: number; value: number }[];
}
export function makeTrack(spec: TrackSpec): Track {
  return {
    id: spec.id,
    name: spec.name,
    kind: spec.kind,
    color: spec.color,
    mixer: spec.mixer,
    patch: spec.patch,
    drumKit: spec.kind === 'drum' ? defaultDrumKit() : undefined,
    pattern: {
      notes: spec.notes ?? [],
      steps: spec.steps ?? emptySteps(),
      automation: (spec.automation ?? []).map((p) => ({
        id: uidFor('a'),
        time: p.time,
        value: p.value,
      })),
    },
  };
}
export const defaultMaster: MasterState = {
  volume: 0.72,
  eqLow: 0,
  eqMid: 0,
  eqHigh: 0,
  drive: 0.12,
  reverbDecay: 2.8,
  delayFeedback: 0.32,
  delayDivision: 0.75,
};
export function makeProject(
  id: string,
  name: string,
  bpm: number,
  swing: number,
  tracks: Track[],
  root: number,
  scale: Project['scale'],
): Project {
  return {
    id,
    name,
    bpm,
    swing,
    bars: 8,
    beatsPerBar: 4,
    root,
    scale,
    tracks,
    master: { ...defaultMaster },
  };
}
export const TRACK_COLORS = {
  amber: '#f59e0b',
  cyan: '#06b6d4',
  green: '#10b981',
  violet: '#a78bfa',
  rose: '#fb7185',
  ice: '#7dd3fc',
} as const;
