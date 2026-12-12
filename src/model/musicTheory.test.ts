import { describe, expect, it } from 'vitest';
import {
  automationAt,
  chordFor,
  filterValueToHz,
  formatBarBeat,
  freqToMidi,
  isInScale,
  midiToFreq,
  noteName,
  noteNameToMidi,
  projectLengthBeats,
  quantizeBeat,
  quantizeToScale,
  scalePitches,
  swingOffset,
} from './musicTheory';
import type { AutomationPoint } from './types';

describe('pitch and time theory', () => {
  it('anchors equal temperament at A4 440 and round-trips MIDI', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 6);
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3);
    for (const midi of [24, 48, 60, 69, 84, 96]) expect(freqToMidi(midiToFreq(midi))).toBeCloseTo(midi, 8);
    expect(noteNameToMidi('A4')).toBe(69);
    expect(noteNameToMidi('C#3')).toBe(49);
    expect(noteName(61)).toBe('C#4');
  });

  it('filters scales, enumerates and snaps to them', () => {
    expect(isInScale(60, 0, 'minor')).toBe(true);
    expect(isInScale(61, 0, 'minor')).toBe(false);
    expect(isInScale(62, 0, 'major')).toBe(true);
    expect(isInScale(61, 0, 'chromatic')).toBe(true);
    expect(scalePitches(0, 'minor', 60, 72)).toEqual([60, 62, 63, 65, 67, 68, 70, 72]);
    expect(quantizeToScale(61, 0, 'minor')).toBe(60);
    expect(quantizeToScale(66, 0, 'major')).toBe(65);
  });

  it('builds diatonic triads and sevenths', () => {
    expect(chordFor(0, 9, 'minor', 4)).toEqual([69, 72, 76]);
    expect(chordFor(0, 9, 'minor', 4, true)).toEqual([69, 72, 76, 79]);
    expect(chordFor(1, 0, 'major', 3)).toEqual([50, 53, 57]);
  });

  it('quantizes the grid, swings off-beats and formats bars', () => {
    expect(quantizeBeat(0.37, 0.25)).toBe(0.25);
    expect(quantizeBeat(0.38, 0.25)).toBe(0.5);
    expect(swingOffset(0, 0.6, 0.25)).toBe(0);
    expect(swingOffset(0.25, 0.5, 0.25)).toBeCloseTo(0.0833333, 6);
    expect(swingOffset(0.25, 0, 0.25)).toBe(0);
    expect(formatBarBeat(0, 4)).toBe('01.1.1');
    expect(formatBarBeat(5.5, 4)).toBe('02.2.3');
    expect(projectLengthBeats(8, 4)).toBe(32);
  });

  it('maps cutoff automation logarithmically and interpolates points', () => {
    expect(filterValueToHz(0)).toBeCloseTo(70, 6);
    expect(filterValueToHz(1)).toBeCloseTo(19000, 4);
    const points: AutomationPoint[] = [
      { id: 'a', time: 0, value: 0.2 },
      { id: 'b', time: 4, value: 0.6 },
      { id: 'c', time: 8, value: 0.4 },
    ];
    expect(automationAt(points, -1)).toBe(0.2);
    expect(automationAt(points, 2)).toBeCloseTo(0.4, 6);
    expect(automationAt(points, 4)).toBe(0.6);
    expect(automationAt(points, 6)).toBeCloseTo(0.5, 6);
    expect(automationAt(points, 99)).toBe(0.4);
    expect(automationAt([], 4)).toBe(1);
  });
});
