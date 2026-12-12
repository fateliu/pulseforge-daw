import type {
  AutomationPoint,
  DrumVoiceId,
  Note,
  Project,
  Track,
} from './types';
import { clamp, projectLengthBeats } from './musicTheory';
let idCounter = 0;
export function createId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}
export function projectBeats(project: Project): number {
  return projectLengthBeats(project.bars, project.beatsPerBar);
}
export function withTrack(
  project: Project,
  trackId: string,
  update: (track: Track) => Track,
): Project {
  return {
    ...project,
    tracks: project.tracks.map((track) => (track.id === trackId ? update(track) : track)),
  };
}
export function updateMixerState(
  project: Project,
  trackId: string,
  patch: Partial<Track['mixer']>,
): Project {
  return withTrack(project, trackId, (track) => ({
    ...track,
    mixer: { ...track.mixer, ...patch },
  }));
}
export function updatePatchState(
  project: Project,
  trackId: string,
  patch: Record<string, unknown>,
): Project {
  return withTrack(project, trackId, (track) => ({
    ...track,
    patch: { ...track.patch, ...patch } as Track['patch'],
  }));
}
export function updateDrumKitState(
  project: Project,
  trackId: string,
  voice: DrumVoiceId,
  settings: Record<string, number>,
): Project {
  return withTrack(project, trackId, (track) => {
    if (!track.drumKit) return track;
    return {
      ...track,
      drumKit: {
        ...track.drumKit,
        [voice]: { ...track.drumKit[voice], ...settings },
      },
    };
  });
}
export function updateMasterState(project: Project, patch: Partial<Project['master']>): Project {
  return { ...project, master: { ...project.master, ...patch } };
}
export function setTempo(project: Project, bpm: number): Project {
  return { ...project, bpm: clamp(Math.round(bpm), 40, 240) };
}
export function setSwing(project: Project, swing: number): Project {
  return { ...project, swing: clamp(swing, 0, 1) };
}
export function setScale(project: Project, scale: Project['scale']): Project {
  return { ...project, scale };
}
export function setRoot(project: Project, root: number): Project {
  return { ...project, root: ((Math.round(root) % 12) + 12) % 12 };
}
export function makeNote(pitch: number, start: number, duration: number, velocity: number): Note {
  return { id: createId('note'), pitch, start, duration, velocity };
}
export function insertNote(project: Project, trackId: string, note: Note): Project {
  return withTrack(project, trackId, (track) => ({
    ...track,
    pattern: { ...track.pattern, notes: [...track.pattern.notes, note] },
  }));
}
export function updateNotesByIds(
  project: Project,
  trackId: string,
  ids: ReadonlySet<string>,
  patch: (note: Note) => Partial<Note>,
): Project {
  return withTrack(project, trackId, (track) => ({
    ...track,
    pattern: {
      ...track.pattern,
      notes: track.pattern.notes.map((note) => (ids.has(note.id) ? { ...note, ...patch(note) } : note)),
    },
  }));
}
export function deleteNotesByIds(project: Project, trackId: string, ids: ReadonlySet<string>): Project {
  return withTrack(project, trackId, (track) => ({
    ...track,
    pattern: {
      ...track.pattern,
      notes: track.pattern.notes.filter((note) => !ids.has(note.id)),
    },
  }));
}
/** Copies selected notes a sixteenth later; returns the new selection. */
export function duplicateNotesByIds(
  project: Project,
  trackId: string,
  ids: ReadonlySet<string>,
): { project: Project; ids: string[] } {
  const track = project.tracks.find((entry) => entry.id === trackId);
  if (!track) return { project, ids: [] };
  const copies = track.pattern.notes
    .filter((note) => ids.has(note.id))
    .map((note) => ({
      ...note,
      id: createId('note'),
      start: note.start + 0.25,
    }));
  return {
    project: withTrack(project, trackId, (entry) => ({
      ...entry,
      pattern: { ...entry.pattern, notes: [...entry.pattern.notes, ...copies] },
    })),
    ids: copies.map((note) => note.id),
  };
}
export function setDrumStepState(
  project: Project,
  trackId: string,
  voiceIndex: number,
  step: number,
  velocity: number,
): Project {
  return withTrack(project, trackId, (track) => {
    const steps = track.pattern.steps.map((row) => [...row]);
    if (!steps[voiceIndex] || step < 0 || step >= steps[voiceIndex].length) return track;
    steps[voiceIndex][step] = clamp(velocity, 0, 1);
    return { ...track, pattern: { ...track.pattern, steps } };
  });
}
export function clearDrumStepsState(project: Project, trackId: string): Project {
  return withTrack(project, trackId, (track) => ({
    ...track,
    pattern: { ...track.pattern, steps: track.pattern.steps.map((row) => row.map(() => 0)) },
  }));
}
export function randomizeDrumStepsState(
  project: Project,
  trackId: string,
  random: () => number = Math.random,
): Project {
  return withTrack(project, trackId, (track) => {
    const steps = track.pattern.steps.map((row, voiceIndex) =>
      row.map((_, step) => {
        if (voiceIndex === 0) return step % 4 === 0 ? 0.95 : 0;
        if (voiceIndex === 1) return step % 8 === 4 ? 0.8 : 0;
        if (voiceIndex === 3) return step % 2 === 0 ? (step % 4 === 0 ? 0.32 : 0.18) : 0;
        if (voiceIndex === 7) return step === 0 ? 0.4 : 0;
        return random() < 0.12 ? 0.4 + random() * 0.4 : 0;
      }),
    );
    return { ...track, pattern: { ...track.pattern, steps } };
  });
}
export function addAutomationPoint(
  project: Project,
  trackId: string,
  time: number,
  value: number,
): Project {
  const point: AutomationPoint = {
    id: createId('auto'),
    time: clamp(time, 0, projectBeats(project)),
    value: clamp(value, 0, 1),
  };
  return withTrack(project, trackId, (track) => ({
    ...track,
    pattern: {
      ...track.pattern,
      automation: [...track.pattern.automation, point].sort((a, b) => a.time - b.time),
    },
  }));
}
export function updateAutomationPoint(
  project: Project,
  trackId: string,
  pointId: string,
  time: number,
  value: number,
): Project {
  return withTrack(project, trackId, (track) => ({
    ...track,
    pattern: {
      ...track.pattern,
      automation: track.pattern.automation
        .map((point) =>
          point.id === pointId
            ? { ...point, time: clamp(time, 0, projectBeats(project)), value: clamp(value, 0, 1) }
            : point,
        )
        .sort((a, b) => a.time - b.time),
    },
  }));
}
export function removeAutomationPoint(project: Project, trackId: string, pointId: string): Project {
  return withTrack(project, trackId, (track) => ({
    ...track,
    pattern: {
      ...track.pattern,
      automation: track.pattern.automation.filter((point) => point.id !== pointId),
    },
  }));
}
