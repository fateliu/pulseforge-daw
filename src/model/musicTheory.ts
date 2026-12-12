import type { AutomationPoint, ScaleName } from './types';

export const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export const SCALES: Record<ScaleName, readonly number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
};

export const SCALE_LABELS: Record<ScaleName, string> = {
  chromatic: 'Chromatic',
  minor: 'Minor',
  major: 'Major',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  harmonicMinor: 'Harm Minor',
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Equal-temperament MIDI note to frequency, A4 = 440 Hz. */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function noteName(midi: number): string {
  const rounded = Math.round(midi);
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12];
  return `${name}${Math.floor(rounded / 12) - 1}`;
}

export function noteNameToMidi(name: string): number {
  const match = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(name.trim());
  if (!match) throw new Error(`invalid note name: ${name}`);
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const letter = match[1].toUpperCase();
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const octave = Number(match[3]);
  return (octave + 1) * 12 + base[letter] + accidental;
}

export function pitchClass(midi: number): number {
  return ((Math.round(midi) % 12) + 12) % 12;
}

/** True when the pitch class belongs to the given scale rooted at `root`. */
export function isInScale(pitch: number, root: number, scale: ScaleName): boolean {
  const rel = ((Math.round(pitch) - root) % 12 + 12) % 12;
  return SCALES[scale].includes(rel);
}

/** Every MIDI pitch of the scale between low and high inclusive. */
export function scalePitches(root: number, scale: ScaleName, low: number, high: number): number[] {
  const out: number[] = [];
  for (let p = low; p <= high; p++) {
    if (isInScale(p, root, scale)) out.push(p);
  }
  return out;
}

/** Snap a pitch to the nearest scale tone (never snaps across a tie arbitrarily). */
export function quantizeToScale(pitch: number, root: number, scale: ScaleName): number {
  if (isInScale(pitch, root, scale)) return Math.round(pitch);
  for (let delta = 1; delta <= 6; delta++) {
    const down = Math.round(pitch) - delta;
    const up = Math.round(pitch) + delta;
    if (isInScale(down, root, scale)) return down;
    if (isInScale(up, root, scale)) return up;
  }
  return Math.round(pitch);
}

/** Snap a beat position to the grid (grid in beats, e.g. 0.25 = 16th). */
export function quantizeBeat(beat: number, grid: number): number {
  if (grid <= 0) return beat;
  return Math.round(beat / grid) * grid;
}

/**
 * Swing delay in beats for a position on a `grid`-beat lattice.
 * Only odd grid slots (the "and" of each pair) are delayed, by up to
 * two thirds of a grid step at swing = 1.
 */
export function swingOffset(beat: number, swing: number, grid = 0.25): number {
  if (swing <= 0) return 0;
  const slot = Math.round(beat / grid);
  if (Math.abs(beat - slot * grid) > grid * 0.25) return 0;
  if (Math.abs(slot) % 2 === 0) return 0;
  return (clamp(swing, 0, 1) * grid * 2) / 3;
}

export function beatsToSeconds(beats: number, bpm: number): number {
  return (beats * 60) / bpm;
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.floor((safe % 1) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function formatBarBeat(beat: number, beatsPerBar: number): string {
  const safe = Math.max(0, beat);
  const bar = Math.floor(safe / beatsPerBar) + 1;
  const inBar = Math.floor(safe % beatsPerBar) + 1;
  const sixteenth = Math.floor(((safe % 1) * 4) % 4) + 1;
  return `${String(bar).padStart(2, '0')}.${inBar}.${sixteenth}`;
}

/** Map normalized automation 0..1 to a musical filter cutoff in Hz. */
export function filterValueToHz(value: number): number {
  return 70 * Math.pow(19000 / 70, clamp(value, 0, 1));
}

/** Linear interpolation over automation points sorted by time. */
export function automationAt(points: readonly AutomationPoint[], beat: number): number {
  if (points.length === 0) return 1;
  if (beat <= points[0].time) return points[0].value;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    if (beat <= cur.time) {
      const span = cur.time - prev.time;
      if (span <= 0) return cur.value;
      return lerp(prev.value, cur.value, (beat - prev.time) / span);
    }
  }
  return points[points.length - 1].value;
}

/** Diatonic triad (plus seventh when requested) on a scale degree. */
export function chordFor(
  degree: number,
  root: number,
  scale: ScaleName,
  octave = 4,
  seventh = false,
): number[] {
  const steps = SCALES[scale].filter((_, i) => i > 0 || true);
  const base = (octave + 1) * 12 + root;
  const pick = (index: number): number => {
    const wrapped = ((index % steps.length) + steps.length) % steps.length;
    const oct = Math.floor(index / steps.length);
    return base + steps[wrapped] + oct * 12;
  };
  const indices = [degree, degree + 2, degree + 4];
  if (seventh) indices.push(degree + 6);
  return indices.map(pick);
}

/** Duration of a project in beats. */
export function projectLengthBeats(bars: number, beatsPerBar: number): number {
  return bars * beatsPerBar;
}

/** Total seconds of a project plus a tail for reverb/release. */
export function projectSeconds(bars: number, beatsPerBar: number, bpm: number, tail = 3): number {
  return beatsToSeconds(projectLengthBeats(bars, beatsPerBar), bpm) + tail;
}
