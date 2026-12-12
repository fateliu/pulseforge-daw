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

// Demo 2 — Midnight Lo-Fi (Chillhop, 84 BPM, swung)

const LOFI_CHORDS: readonly (readonly number[])[] = [
  [50, 53, 57, 60, 64], // Dm9
  [55, 58, 62, 65], // Gm7
  [48, 52, 55, 59], // Cmaj7
  [45, 49, 52, 55], // A7 (secondary dominant)
];
const LOFI_ROOTS = [38, 43, 36, 33];

function lofiPad(): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    out.push(...chord(LOFI_CHORDS[bar % 4], bar * 4, 3.9, 0.46));
  }
  return out;
}

function lofiEP(): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    const voicing = LOFI_CHORDS[bar % 4];
    const start = bar * 4;
    out.push(...chord(voicing, start + 0.25, 1.4, 0.5));
    out.push(...chord(voicing.slice(0, 4), start + 1.75, 0.5, 0.33));
    out.push(...chord(voicing.slice(1), start + 2.5, 1.2, 0.42));
  }
  return out;
}

function lofiBass(): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    const root = LOFI_ROOTS[bar % 4];
    const start = bar * 4;
    out.push(n(root, start, 1.35, 0.8));
    out.push(n(root, start + 1.5, 0.55, 0.6));
    out.push(n(root + 7, start + 2.5, 1.1, 0.66));
    out.push(n(root, start + 3.5, 0.45, 0.5));
  }
  return out;
}

function lofiMelody(): Note[] {
  const phrase: readonly (readonly [number, number, number])[] = [
    [69, 0, 0.6],
    [74, 0.75, 0.5],
    [72, 1.5, 1.1],
    [69, 2.75, 0.4],
    [65, 3.25, 1.4],
    [67, 5.5, 0.75],
    [72, 6.5, 1.2],
    [74, 8.5, 0.5],
    [77, 9, 1.4],
    [76, 10.75, 0.6],
    [72, 11.5, 1.1],
    [69, 13, 0.5],
    [71, 13.75, 0.5],
    [72, 14.5, 1.2],
  ];
  const out: Note[] = [];
  for (let repeat = 0; repeat < 2; repeat++) {
    for (const [pitch, start, duration] of phrase) {
      out.push(n(pitch, start + repeat * 16, duration, 0.55));
    }
  }
  return out;
}

function lofiDust(): Note[] {
  const out: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    const start = bar * 4;
    const tones = LOFI_CHORDS[bar % 4].map((pitch) => pitch + 12);
    out.push(n(tones[2], start + 1.25, 0.4, 0.3));
    out.push(n(tones[0], start + 2.75, 0.5, 0.26));
  }
  return out;
}

function lofiDrums(): number[][] {
  const grid = emptySteps();
  hits(grid, 'kick', [0, 6, 10, 16, 22, 26], 0.9);
  hits(grid, 'snare', [4, 12, 20, 28], 0.66);
  hits(grid, 'rim', [7, 15, 23, 31], 0.26);
  for (let step = 0; step < 32; step += 2) {
    grid[3][step] = step % 4 === 0 ? 0.3 : 0.18;
  }
  hits(grid, 'openHat', [14, 30], 0.28);
  hits(grid, 'clap', [20], 0.3);
  hits(grid, 'crash', [0], 0.3);
  return grid;
}

export function buildLofi(): Project {
  const tracks: Track[] = [
    makeTrack({
      id: 'lofi-drums',
      name: 'DUSTY DRUMS',
      kind: 'drum',
      color: TRACK_COLORS.amber,
      mixer: defaultMixer(0.74, 0, 0.18, 0.06),
      patch: defaultPoly('keys'),
      steps: lofiDrums(),
    }),
    makeTrack({
      id: 'lofi-bass',
      name: 'WARM BASS',
      kind: 'bass',
      color: TRACK_COLORS.cyan,
      mixer: defaultMixer(0.7, 0, 0.08, 0.02),
      patch: defaultBass('sub'),
      notes: lofiBass(),
      automation: [
        { time: 0, value: 0.3 },
        { time: 16, value: 0.42 },
        { time: 32, value: 0.34 },
      ],
    }),
    makeTrack({
      id: 'lofi-ep',
      name: 'FM E-PIANO',
      kind: 'fm',
      color: TRACK_COLORS.green,
      mixer: defaultMixer(0.62, 0.08, 0.38, 0.3),
      patch: defaultFM('ep'),
      notes: lofiEP(),
      automation: [
        { time: 0, value: 0.38 },
        { time: 10, value: 0.54 },
        { time: 20, value: 0.4 },
        { time: 32, value: 0.6 },
      ],
    }),
    makeTrack({
      id: 'lofi-pad',
      name: 'NIGHT PAD',
      kind: 'poly',
      color: TRACK_COLORS.violet,
      mixer: defaultMixer(0.58, -0.2, 0.6, 0.1),
      patch: defaultPoly('pad'),
      notes: lofiPad(),
      automation: [
        { time: 0, value: 0.18 },
        { time: 16, value: 0.34 },
        { time: 32, value: 0.26 },
      ],
    }),
    makeTrack({
      id: 'lofi-vibes',
      name: 'VIBES LEAD',
      kind: 'fm',
      color: TRACK_COLORS.rose,
      mixer: defaultMixer(0.46, 0.24, 0.42, 0.44),
      patch: defaultFM('lead'),
      notes: lofiMelody(),
    }),
    makeTrack({
      id: 'lofi-dust',
      name: 'AIR DUST',
      kind: 'poly',
      color: TRACK_COLORS.ice,
      mixer: defaultMixer(0.35, -0.3, 0.5, 0.34),
      patch: defaultPoly('arp'),
      notes: lofiDust(),
    }),
  ];
  return makeProject('demo-lofi', 'Midnight Lo-Fi', 84, 0.3, tracks, 2, 'dorian');
}
