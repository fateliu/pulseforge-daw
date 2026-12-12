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

// Demo 3 — Cybernetic Acid (Techno / Electro, 132 BPM)

const ACID_PATTERN: readonly (number | null)[] = [
  0, null, 0, 12, 0, 3, null, 12, 0, null, 10, 0, 7, 12, null, 3,
];

function acidBass(): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    const base = 33 + (bar % 4 === 3 ? 3 : 0);
    for (let step = 0; step < 16; step++) {
      const offset = ACID_PATTERN[(step + bar * 2) % 16];
      if (offset === null) continue;
      const accent = step % 4 === 2;
      out.push(n(base + offset, bar * 4 + step * 0.25, 0.22, accent ? 0.95 : 0.66));
    }
  }
  return out;
}

function acidDrums(): number[][] {
  const grid = emptySteps();
  hits(grid, 'kick', [0, 4, 8, 12, 16, 20, 24, 28], 1);
  hits(grid, 'clap', [4, 12, 20, 28], 0.62);
  hits(grid, 'snare', [12, 28], 0.4);
  for (let step = 1; step < 32; step += 2) {
    grid[3][step] = step % 4 === 1 ? 0.4 : 0.26;
  }
  hits(grid, 'openHat', [2, 10, 18, 26], 0.42);
  hits(grid, 'rim', [1, 5, 9, 13, 17, 21, 25, 29], 0.22);
  hits(grid, 'crash', [0], 0.34);
  hits(grid, 'tom', [30, 31], 0.4);
  return grid;
}

function acidStabs(): Note[] {
  const out: Note[] = [];
  const voicings = [
    [57, 60, 64],
    [53, 57, 60],
    [55, 59, 62],
    [52, 56, 59],
  ];
  for (let bar = 0; bar < 8; bar++) {
    out.push(...chord(voicings[bar % 4], bar * 4 + 0.5, 0.32, 0.4));
    out.push(...chord(voicings[bar % 4], bar * 4 + 2.5, 0.22, 0.3));
  }
  return out;
}

function acidLaser(): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    out.push(n(88 - (bar % 4) * 3, bar * 4 + 1.75, 0.18, 0.4));
    out.push(n(81 - (bar % 4) * 2, bar * 4 + 3.75, 0.12, 0.3));
  }
  return out;
}

function acidArp(): Note[] {
  const out: Note[] = [];
  const tones = [69, 72, 76, 72, 69, 76, 79, 76];
  for (let i = 0; i < 128; i++) {
    out.push(n(tones[i % 8], i * 0.25, 0.18, i % 4 === 0 ? 0.42 : 0.26));
  }
  return out;
}

function acidPulse(): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    out.push(n(45, bar * 4, 3.9, 0.36), n(52, bar * 4, 3.9, 0.24));
  }
  return out;
}

export function buildAcid(): Project {
  const tracks: Track[] = [
    makeTrack({
      id: 'acid-drums',
      name: '909 DRIVE',
      kind: 'drum',
      color: TRACK_COLORS.amber,
      mixer: defaultMixer(0.84, 0, 0.12, 0.05),
      patch: defaultPoly('keys'),
      steps: acidDrums(),
    }),
    makeTrack({
      id: 'acid-bass',
      name: 'ACID 303',
      kind: 'bass',
      color: TRACK_COLORS.green,
      mixer: defaultMixer(0.76, 0, 0.05, 0.08),
      patch: defaultBass('acid'),
      notes: acidBass(),
      automation: [
        { time: 0, value: 0.2 },
        { time: 4, value: 0.68 },
        { time: 8, value: 0.34 },
        { time: 12, value: 0.86 },
        { time: 16, value: 0.42 },
        { time: 20, value: 0.92 },
        { time: 24, value: 0.3 },
        { time: 28, value: 0.74 },
        { time: 32, value: 0.5 },
      ],
    }),
    makeTrack({
      id: 'acid-stab',
      name: 'CHORD STAB',
      kind: 'poly',
      color: TRACK_COLORS.violet,
      mixer: defaultMixer(0.5, -0.12, 0.36, 0.22),
      patch: defaultPoly('keys'),
      notes: acidStabs(),
    }),
    makeTrack({
      id: 'acid-laser',
      name: 'FM LASER',
      kind: 'fm',
      color: TRACK_COLORS.rose,
      mixer: defaultMixer(0.44, 0.3, 0.3, 0.5),
      patch: defaultFM('lead'),
      notes: acidLaser(),
    }),
    makeTrack({
      id: 'acid-arp',
      name: 'PULSE ARP',
      kind: 'poly',
      color: TRACK_COLORS.ice,
      mixer: defaultMixer(0.42, -0.3, 0.44, 0.38),
      patch: defaultPoly('arp'),
      notes: acidArp(),
      automation: [
        { time: 0, value: 0.5 },
        { time: 8, value: 0.72 },
        { time: 16, value: 0.44 },
        { time: 24, value: 0.8 },
        { time: 32, value: 0.56 },
      ],
    }),
    makeTrack({
      id: 'acid-pulse',
      name: 'SUB PULSE',
      kind: 'poly',
      color: TRACK_COLORS.cyan,
      mixer: defaultMixer(0.4, 0.18, 0.3, 0.04),
      patch: defaultPoly('pad'),
      notes: acidPulse(),
      automation: [
        { time: 0, value: 0.22 },
        { time: 16, value: 0.4 },
        { time: 32, value: 0.3 },
      ],
    }),
  ];
  return makeProject('demo-acid', 'Cybernetic Acid', 132, 0, tracks, 9, 'minor');
}
