import type { Note, Project, Track } from '../types';
import {
  chord,
  defaultBass,
  defaultFM,
  defaultMixer,
  defaultPoly,
  emptySteps,
  hits,
  makeProject,
  makeTrack,
  n,
  TRACK_COLORS,
} from '../demoKit';

// Demo 1 — Neon Horizon (Synthwave, 118 BPM)

const NEON_CHORDS: readonly (readonly number[])[] = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [60, 64, 67], // C
  [55, 59, 62], // G
];
const NEON_ROOTS = [45, 41, 48, 43];

function neonPad(): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    const voicing = NEON_CHORDS[bar % 4];
    const start = bar * 4;
    out.push(...chord(voicing, start, 3.85, 0.6));
    out.push(n(voicing[0] - 12, start, 3.85, 0.36));
  }
  return out;
}

function neonKeys(): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    const voicing = NEON_CHORDS[bar % 4].map((pitch) => pitch + 12);
    out.push(...chord(voicing, bar * 4 + 1.5, 0.32, 0.42));
    out.push(...chord(voicing, bar * 4 + 3.5, 0.32, 0.34));
  }
  return out;
}

function neonBass(): Note[] {
  const out: Note[] = [];
  const octavePattern = [0, 0, 12, 0, 0, 12, 0, 12];
  for (let bar = 0; bar < 8; bar++) {
    const root = NEON_ROOTS[bar % 4];
    for (let i = 0; i < 8; i++) {
      out.push(n(root + octavePattern[i], bar * 4 + i * 0.5, 0.44, i % 2 === 0 ? 0.88 : 0.62));
    }
  }
  return out;
}

function neonArp(): Note[] {
  const out: Note[] = [];
  const order = [0, 1, 2, 1, 0, 1, 2, 3];
  for (let bar = 0; bar < 8; bar++) {
    const voicing = NEON_CHORDS[bar % 4];
    const tones = [...voicing, voicing[0] + 12].map((pitch) => pitch + 12);
    for (let i = 0; i < 8; i++) {
      out.push(n(tones[order[i]], bar * 4 + i * 0.5, 0.38, i % 2 === 0 ? 0.55 : 0.35));
    }
  }
  return out;
}

const NEON_MELODY: readonly (readonly [number, number, number])[] = [
  [69, 0, 0.75],
  [72, 0.75, 0.5],
  [76, 1.25, 1.25],
  [74, 2.5, 0.75],
  [72, 3.25, 0.5],
  [69, 4, 1],
  [67, 5, 0.5],
  [64, 5.5, 1.5],
  [67, 7, 0.75],
  [72, 8, 0.5],
  [76, 8.5, 1],
  [79, 9.5, 1.25],
  [77, 10.75, 0.5],
  [76, 11.25, 0.75],
  [74, 12, 0.75],
  [72, 12.75, 0.5],
  [69, 13.25, 1.5],
  [71, 14.75, 0.5],
  [72, 15.25, 0.6],
];

function neonLead(): Note[] {
  const out: Note[] = [];
  for (let repeat = 0; repeat < 2; repeat++) {
    for (const [pitch, start, duration] of NEON_MELODY) {
      out.push(n(pitch, start + repeat * 16, duration, repeat === 0 ? 0.78 : 0.7));
    }
  }
  const last = out[out.length - 1];
  last.duration = 32 - last.start;
  out.push(n(81, 30, 1.5, 0.5), n(76, 31.5, 0.5, 0.45));
  return out;
}

function neonDrums(): number[][] {
  const grid = emptySteps();
  hits(grid, 'kick', [0, 4, 8, 12, 16, 20, 24, 28], 0.95);
  hits(grid, 'snare', [4, 12, 20, 28], 0.8);
  hits(grid, 'clap', [12, 28], 0.5);
  for (let step = 0; step < 32; step += 2) {
    grid[3][step] = step % 4 === 0 ? 0.34 : 0.22;
  }
  hits(grid, 'openHat', [6, 14, 22, 30], 0.4);
  hits(grid, 'crash', [0, 16], 0.5);
  hits(grid, 'rim', [7, 23], 0.32);
  hits(grid, 'tom', [29, 31], 0.5);
  return grid;
}

export function buildNeon(): Project {
  const tracks: Track[] = [
    makeTrack({
      id: 'neon-drums',
      name: 'DRUM MACHINE',
      kind: 'drum',
      color: TRACK_COLORS.amber,
      mixer: defaultMixer(0.82, 0, 0.1, 0.04),
      patch: defaultPoly('keys'),
      steps: neonDrums(),
    }),
    makeTrack({
      id: 'neon-bass',
      name: 'OCTAVE BASS',
      kind: 'bass',
      color: TRACK_COLORS.cyan,
      mixer: defaultMixer(0.78, 0, 0.06, 0.02),
      patch: defaultBass('sub'),
      notes: neonBass(),
      automation: [
        { time: 0, value: 0.28 },
        { time: 8, value: 0.4 },
        { time: 16, value: 0.52 },
        { time: 24, value: 0.35 },
        { time: 32, value: 0.62 },
      ],
    }),
    makeTrack({
      id: 'neon-pad',
      name: 'AURORA PAD',
      kind: 'poly',
      color: TRACK_COLORS.violet,
      mixer: defaultMixer(0.66, -0.18, 0.55, 0.12),
      patch: defaultPoly('pad'),
      notes: neonPad(),
      automation: [
        { time: 0, value: 0.2 },
        { time: 4, value: 0.3 },
        { time: 8, value: 0.48 },
        { time: 12, value: 0.6 },
        { time: 16, value: 0.78 },
        { time: 20, value: 0.52 },
        { time: 24, value: 0.7 },
        { time: 28, value: 0.9 },
        { time: 32, value: 0.62 },
      ],
    }),
    makeTrack({
      id: 'neon-arp',
      name: 'GLASS ARP',
      kind: 'poly',
      color: TRACK_COLORS.ice,
      mixer: defaultMixer(0.52, 0.28, 0.4, 0.42),
      patch: defaultPoly('arp'),
      notes: neonArp(),
      automation: [
        { time: 0, value: 0.38 },
        { time: 8, value: 0.68 },
        { time: 16, value: 0.5 },
        { time: 24, value: 0.8 },
        { time: 32, value: 0.58 },
      ],
    }),
    makeTrack({
      id: 'neon-lead',
      name: 'FM LEAD',
      kind: 'fm',
      color: TRACK_COLORS.rose,
      mixer: defaultMixer(0.6, 0.1, 0.32, 0.34),
      patch: defaultFM('lead'),
      notes: neonLead(),
      automation: [
        { time: 0, value: 0.42 },
        { time: 8, value: 0.58 },
        { time: 16, value: 0.74 },
        { time: 24, value: 0.5 },
        { time: 32, value: 0.86 },
      ],
    }),
    makeTrack({
      id: 'neon-keys',
      name: 'STAB KEYS',
      kind: 'poly',
      color: TRACK_COLORS.green,
      mixer: defaultMixer(0.5, -0.28, 0.3, 0.2),
      patch: defaultPoly('keys'),
      notes: neonKeys(),
    }),
  ];
  return makeProject('demo-neon', 'Neon Horizon', 118, 0.08, tracks, 9, 'minor');
}
