import { describe, expect, it } from 'vitest';
import { buildDemo, cloneProject, DEMOS } from './demos';
import { isInScale, projectLengthBeats } from './musicTheory';
import type { Project } from './types';

function notes(project: Project) {
  return project.tracks.flatMap((track) => track.pattern.notes);
}

describe('built-in demos', () => {
  it('ships three eight-bar six-track projects at the specified tempos', () => {
    expect(DEMOS).toHaveLength(3);
    expect(DEMOS.map((demo) => buildDemo(demo.id).bpm)).toEqual([118, 84, 132]);
    for (const demo of DEMOS) {
      const project = buildDemo(demo.id);
      expect([project.bars, project.beatsPerBar, project.tracks.length]).toEqual([8, 4, 6]);
      expect(project.tracks.filter((track) => track.kind === 'drum')).toHaveLength(1);
    }
  });

  it('fills every demo with drums, melodic notes and automation', () => {
    for (const demo of DEMOS) {
      const project = buildDemo(demo.id);
      const drum = project.tracks.find((track) => track.kind === 'drum');
      expect(drum).toBeTruthy();
      expect(drum?.pattern.steps).toHaveLength(8);
      expect(drum?.pattern.steps.every((row) => row.length === 32)).toBe(true);
      expect(drum?.pattern.steps.flat().filter((value) => value > 0).length).toBeGreaterThan(20);
      expect(drum?.pattern.steps.flat().every((value) => value >= 0 && value <= 1)).toBe(true);
      const melodic = project.tracks.filter((track) => track.kind !== 'drum');
      expect(melodic.length).toBeGreaterThanOrEqual(4);
      expect(melodic.every((track) => track.pattern.notes.length > 0)).toBe(true);
      const automated = project.tracks.filter((track) => track.pattern.automation.length >= 2);
      expect(automated.length).toBeGreaterThanOrEqual(1);
      for (const track of automated) {
        const points = track.pattern.automation;
        expect(points.every((point) => point.value >= 0 && point.value <= 1 && point.time >= 0)).toBe(true);
        expect(points.every((point, index) => index === 0 || point.time >= points[index - 1].time)).toBe(true);
      }
    }
  });

  it('keeps all notes legal, unique and inside the arrangement', () => {
    for (const demo of DEMOS) {
      const project = buildDemo(demo.id);
      const length = projectLengthBeats(project.bars, project.beatsPerBar);
      const ids = new Set<string>();
      for (const note of notes(project)) {
        expect(Number.isInteger(note.pitch) && note.pitch >= 0 && note.pitch <= 127).toBe(true);
        expect(note.duration).toBeGreaterThan(0);
        expect(note.start).toBeGreaterThanOrEqual(0);
        expect(note.start + note.duration).toBeLessThanOrEqual(length + 1e-6);
        expect(note.velocity).toBeGreaterThan(0);
        expect(ids.has(note.id)).toBe(false);
        ids.add(note.id);
      }
    }
  });

  it('writes melodies overwhelmingly inside the declared key', () => {
    for (const demo of DEMOS) {
      const project = buildDemo(demo.id);
      const melodic = notes(project).filter((note) => isInScale(note.pitch, project.root, project.scale));
      expect(melodic.length / notes(project).length).toBeGreaterThan(0.85);
    }
  });

  it('deep clones projects without sharing references', () => {
    const project = buildDemo('demo-lofi');
    const copy = cloneProject(project);
    copy.tracks[0].name = 'MUTATED';
    copy.tracks[0].pattern.steps[0][0] = 0.12;
    expect(project.tracks[0].name).not.toBe('MUTATED');
    expect(project.tracks[0].pattern.steps[0][0]).not.toBe(0.12);
  });
});
