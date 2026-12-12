import { describe, expect, it } from 'vitest';
import { collectWindow, DRUM_PATTERN_BEATS, flattenSong, type SongEvent } from './scheduler';
import { buildDemo } from '../model/demos';
import { swingOffset } from '../model/musicTheory';

function events(): SongEvent[] {
  return [
    { kind: 'note', trackId: 't1', beat: 2, note: { id: 'n1', pitch: 60, start: 2, duration: 1, velocity: 0.8 } },
    { kind: 'drum', trackId: 't2', beat: 0.25, voice: 'kick', velocity: 1 },
    { kind: 'automation', trackId: 't1', beat: 1, value: 0.5 },
  ];
}

describe('flattenSong', () => {
  it('expands demos into sorted events with drum repeats', () => {
    const project = buildDemo('demo-neon');
    const flattened = flattenSong(project);
    const notes = project.tracks.reduce((sum, track) => sum + track.pattern.notes.length, 0);
    const hits = project.tracks
      .filter((track) => track.kind === 'drum')
      .reduce((sum, track) => sum + track.pattern.steps.flat().filter((value) => value > 0).length, 0);
    expect(flattened.length).toBe(notes + hits * 4 + project.tracks.reduce((sum, t) => sum + t.pattern.automation.length, 0));
    expect(flattened.filter((event) => event.kind === 'drum').length).toBe(hits * 4);
    for (let i = 1; i < flattened.length; i++) expect(flattened[i].beat).toBeGreaterThanOrEqual(flattened[i - 1].beat);
    for (const event of flattened) expect(event.beat).toBeLessThanOrEqual(32);
  });

  it('spaces the two-bar drum pattern across eight bars', () => {
    const kicks = flattenSong(buildDemo('demo-neon')).filter(
      (event) => event.kind === 'drum' && event.voice === 'kick',
    );
    expect(kicks).toHaveLength(32);
    expect(kicks.map((event) => event.beat)).toContain(DRUM_PATTERN_BEATS * 3);
  });
});

describe('collectWindow', () => {
  it('maps beats to absolute audio time', () => {
    const items = collectWindow(events(), 32, 0, 4, 0.5, 0, 100, 0);
    expect(items).toHaveLength(3);
    expect(items.find((item) => item.event.kind === 'note')?.time).toBeCloseTo(101, 8);
    expect(items.find((item) => item.event.kind === 'drum')?.time).toBeCloseTo(100.125, 8);
    expect(items.find((item) => item.event.kind === 'automation')?.time).toBeCloseTo(100.5, 8);
  });

  it('applies swing to off-beat sixteenths only', () => {
    const items = collectWindow(events(), 32, 0, 4, 0.5, 0, 100, 0.5);
    expect(items.find((item) => item.event.kind === 'drum')?.time).toBeCloseTo(
      100 + (0.25 + swingOffset(0.25, 0.5, 0.25)) * 0.5,
      8,
    );
  });

  it('wraps the loop and keeps the window end exclusive', () => {
    const single: SongEvent[] = [
      { kind: 'note', trackId: 't1', beat: 0, note: { id: 'n1', pitch: 60, start: 0, duration: 1, velocity: 1 } },
    ];
    const wrapped = collectWindow(single, 32, 32, 33, 0.5, 0, 100, 0);
    expect(wrapped).toHaveLength(1);
    expect(wrapped[0].time).toBeCloseTo(116, 8);
    const edge: SongEvent[] = [
      { kind: 'note', trackId: 't1', beat: 2, note: { id: 'n2', pitch: 60, start: 2, duration: 1, velocity: 1 } },
    ];
    expect(collectWindow(edge, 32, 0, 2, 0.5, 0, 100, 0)).toHaveLength(0);
    expect(collectWindow(edge, 32, 2, 3, 0.5, 0, 100, 0)).toHaveLength(1);
    expect(collectWindow(events(), 0, 0, 4, 0.5, 0, 100, 0)).toHaveLength(0);
  });
});
