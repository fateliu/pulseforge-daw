import { useEffect, useRef } from 'react';
import type { DawEngine } from '../audio/engine';
import type { Note, Project } from '../model/types';
import { clamp, projectLengthBeats, quantizeBeat } from '../model/musicTheory';

export const KEY_NOTES: Record<string, number> = {
  z: 0,
  s: 1,
  x: 2,
  d: 3,
  c: 4,
  v: 5,
  g: 6,
  b: 7,
  h: 8,
  n: 9,
  j: 10,
  m: 11,
  q: 12,
  '2': 13,
  w: 14,
  '3': 15,
  e: 16,
  r: 17,
  '5': 18,
  t: 19,
  '6': 20,
  y: 21,
  '7': 22,
  u: 23,
};

export interface PerformanceKeyOptions {
  engine: DawEngine;
  projectRef: { current: Project };
  recordingRef: { current: boolean };
  selectedTrackId: string;
  selectedNotes: ReadonlySet<string>;
  grid: number;
  transpose: number;
  setTranspose: (update: (value: number) => number) => void;
  toggleTransport: () => Promise<void>;
  undo: () => void;
  redo: () => void;
  selectTrack: (id: string) => void;
  preview: (midi: number) => void;
  addNote: (trackId: string, pitch: number, start: number, duration: number, velocity?: number) => string | null;
  updateNotes: (trackId: string, ids: ReadonlySet<string>, patch: (note: Note) => Partial<Note>) => void;
  deleteNotes: (trackId: string, ids: ReadonlySet<string>) => void;
}

/** QWERTY performance, realtime recording, transport and edit shortcuts. */
export function usePerformanceKeys(options: PerformanceKeyOptions): void {
  const heldRef = useRef<Map<string, { id: string; start: number; trackId: string }>>(new Map());
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (isTypingTarget(event.target)) return;
      const current = optionsRef.current;
      const key = event.key.toLowerCase();
      if (event.code === 'Space') {
        event.preventDefault();
        void current.toggleTransport();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) current.redo();
        else current.undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'y') {
        event.preventDefault();
        current.redo();
        return;
      }
      if (key === '[' || key === ']') {
        event.preventDefault();
        current.setTranspose((value) =>
          clamp(value + (key === ']' ? 12 : -12), -24, 24),
        );
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        const project = current.projectRef.current;
        const track = project.tracks.find((entry) => entry.id === current.selectedTrackId);
        if (track && track.kind !== 'drum' && current.selectedNotes.size > 0) {
          event.preventDefault();
          current.deleteNotes(track.id, current.selectedNotes);
        }
        return;
      }
      if (/^[1-6]$/.test(key)) {
        const track = current.projectRef.current.tracks[Number(key) - 1];
        if (track) current.selectTrack(track.id);
        return;
      }
      const offset = KEY_NOTES[key];
      if (offset === undefined || event.repeat) return;
      event.preventDefault();
      const midi = 48 + current.transpose + offset;
      current.preview(midi);
      if (!current.recordingRef.current || !current.engine.isPlaying) return;
      const project = current.projectRef.current;
      const track = project.tracks.find((entry) => entry.id === current.selectedTrackId);
      if (!track || track.kind === 'drum') return;
      const length = projectLengthBeats(project.bars, project.beatsPerBar);
      const start = quantizeBeat(current.engine.getPositionBeat(), current.grid);
      if (start >= length) return;
      const id = current.addNote(track.id, midi, start, current.grid);
      if (id) heldRef.current.set(key, { id, start, trackId: track.id });
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      const key = event.key.toLowerCase();
      const held = heldRef.current.get(key);
      if (!held) return;
      heldRef.current.delete(key);
      const current = optionsRef.current;
      const duration = Math.max(current.grid, current.engine.getPositionBeat() - held.start);
      current.updateNotes(held.trackId, new Set([held.id]), () => ({ duration }));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);
}
