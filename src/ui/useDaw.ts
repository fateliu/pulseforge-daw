import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DrumVoiceId, Note, Project, Track } from '../model/types';
import { buildDemo, DEMOS } from '../model/demos';
import { HistoryStack } from '../model/history';
import { FrameBus } from '../model/frameBus';
import { DawEngine } from '../audio/engine';
import {
  addAutomationPoint,
  clearDrumStepsState,
  deleteNotesByIds,
  duplicateNotesByIds,
  insertNote,
  makeNote,
  randomizeDrumStepsState,
  removeAutomationPoint,
  setDrumStepState,
  setRoot as setRootState,
  setScale as setScaleState,
  setSwing as setSwingState,
  setTempo,
  updateAutomationPoint,
  updateDrumKitState,
  updateMasterState,
  updateMixerState,
  updateNotesByIds,
  updatePatchState,
} from '../model/projectOps';
import { clamp, projectLengthBeats } from '../model/musicTheory';
import { usePerformanceKeys } from './usePerformanceKeys';
import { useProjectIO } from './useProjectIO';
import { useQaBridge } from './useQaBridge';

export type EditorView = 'roll' | 'drums';
export type DawLane = 'velocity' | 'automation';

export function useDaw() {
  const [project, setProject] = useState<Project>(() => buildDemo('demo-neon'));
  const projectRef = useRef(project);
  const engineRef = useRef<DawEngine | null>(null);
  if (!engineRef.current) engineRef.current = new DawEngine(project);
  const engine = engineRef.current;
  const frameBus = useMemo(() => new FrameBus(), []);
  const historyRef = useRef(new HistoryStack<Project>(120));
  const [historyTick, setHistoryTick] = useState(0);
  const [selectedTrackId, setSelectedTrackId] = useState(() => {
    const first = project.tracks.find((track) => track.kind !== 'drum');
    return first ? first.id : project.tracks[0].id;
  });
  const [selectedNotes, setSelectedNotesState] = useState<ReadonlySet<string>>(new Set());
  const [editor, setEditor] = useState<EditorView>('roll');
  const [grid, setGrid] = useState(0.25);
  const [lane, setLane] = useState<DawLane>('velocity');
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [recording, setRecording] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [transpose, setTranspose] = useState(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gestureRef = useRef<string | null>(null);
  const gestureCommitted = useRef(false);
  const recordingRef = useRef(false);
  const lastUiUpdate = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const applyProject = useCallback((next: Project) => {
    projectRef.current = next;
    engine.setProject(next);
    setProject(next);
    setHistoryTick((value) => value + 1);
  }, [engine]);

  const mutate = useCallback((mutator: (current: Project) => Project, label?: string) => {
    const previous = projectRef.current;
    const next = mutator(previous);
    if (next === previous) return;
    if (gestureRef.current) {
      if (!gestureCommitted.current) {
        historyRef.current.commit(previous, gestureRef.current);
        gestureCommitted.current = true;
      }
    } else if (label) {
      historyRef.current.commit(previous, label);
    }
    applyProject(next);
  }, [applyProject]);

  const beginEdit = useCallback((label: string) => {
    if (gestureRef.current) return;
    gestureRef.current = label;
    gestureCommitted.current = false;
  }, []);

  const endEdit = useCallback(() => {
    gestureRef.current = null;
    gestureCommitted.current = false;
  }, []);

  const selectedTrack = project.tracks.find((track) => track.id === selectedTrackId) ?? project.tracks[0];

  const selectTrack = useCallback((id: string) => {
    setSelectedTrackId(id);
    setSelectedNotesState(new Set());
    const track = projectRef.current.tracks.find((entry) => entry.id === id);
    if (track) setEditor(track.kind === 'drum' ? 'drums' : 'roll');
  }, []);

  const setSelectedNotes = useCallback((ids: ReadonlySet<string>) => {
    setSelectedNotesState(new Set(ids));
  }, []);

  const play = useCallback(async (fromBeat = 0) => {
    if (engine.isPlaying) return;
    await engine.play(fromBeat);
    setPlaying(true);
    setPosition(fromBeat);
  }, [engine]);

  const stop = useCallback(() => {
    engine.stop();
    setPlaying(false);
    setPosition(0);
  }, [engine]);

  const toggleTransport = useCallback(async () => {
    if (engine.isPlaying) stop();
    else await play(position);
  }, [engine, play, position, stop]);

  const seek = useCallback((beat: number) => {
    const length = projectLengthBeats(projectRef.current.bars, projectRef.current.beatsPerBar);
    const target = clamp(beat, 0, length);
    setPosition(target);
    if (engine.isPlaying) {
      void engine.play(target);
      setPlaying(true);
    }
  }, [engine]);

  const setBpm = useCallback((bpm: number) => {
    mutate((current) => setTempo(current, bpm), 'tempo');
  }, [mutate]);

  const setSwing = useCallback((swing: number) => {
    mutate((current) => setSwingState(current, swing), 'swing');
  }, [mutate]);

  const setScale = useCallback((scale: Project['scale']) => {
    mutate((current) => setScaleState(current, scale), 'scale');
  }, [mutate]);

  const setRoot = useCallback((root: number) => {
    mutate((current) => setRootState(current, root), 'key');
  }, [mutate]);

  const loadDemo = useCallback((id: string) => {
    engine.stop();
    setPlaying(false);
    setPosition(0);
    setRecording(false);
    recordingRef.current = false;
    const next = buildDemo(id);
    historyRef.current.clear();
    applyProject(next);
    const first = next.tracks.find((track) => track.kind !== 'drum') ?? next.tracks[0];
    setSelectedTrackId(first.id);
    setEditor(first.kind === 'drum' ? 'drums' : 'roll');
    setSelectedNotesState(new Set());
    const demo = DEMOS.find((entry) => entry.id === id);
    showToast(`${demo ? demo.label : next.name} · ${next.bpm} BPM 已载入`);
  }, [applyProject, engine, showToast]);

  const updateMixer = useCallback((trackId: string, patch: Partial<Track['mixer']>) => {
    mutate((current) => updateMixerState(current, trackId, patch));
  }, [mutate]);

  const updatePatch = useCallback((trackId: string, patch: Record<string, unknown>) => {
    mutate((current) => updatePatchState(current, trackId, patch));
  }, [mutate]);

  const updateDrumKit = useCallback((trackId: string, voice: DrumVoiceId, settings: Record<string, number>) => {
    mutate((current) => updateDrumKitState(current, trackId, voice, settings));
  }, [mutate]);

  const updateMaster = useCallback((patch: Partial<Project['master']>) => {
    mutate((current) => updateMasterState(current, patch));
  }, [mutate]);

  const addNote = useCallback((trackId: string, pitch: number, start: number, duration: number, velocity = 0.8): string | null => {
    const track = projectRef.current.tracks.find((entry) => entry.id === trackId);
    if (!track || track.kind === 'drum') return null;
    const length = projectLengthBeats(projectRef.current.bars, projectRef.current.beatsPerBar);
    const note = makeNote(
      clamp(Math.round(pitch), 0, 127),
      clamp(start, 0, length - 0.0625),
      clamp(duration, 0.0625, length),
      clamp(velocity, 0.05, 1),
    );
    mutate((current) => insertNote(current, trackId, note), 'add note');
    return note.id;
  }, [mutate]);

  const updateNotes = useCallback((trackId: string, ids: ReadonlySet<string>, patch: (note: Note) => Partial<Note>) => {
    mutate((current) => updateNotesByIds(current, trackId, ids, patch));
  }, [mutate]);

  const deleteNotes = useCallback((trackId: string, ids: ReadonlySet<string>) => {
    if (ids.size === 0) return;
    mutate((current) => deleteNotesByIds(current, trackId, ids), 'delete notes');
    setSelectedNotesState(new Set());
  }, [mutate]);

  const duplicateNotes = useCallback((trackId: string, ids: ReadonlySet<string>) => {
    if (ids.size === 0) return;
    const result = duplicateNotesByIds(projectRef.current, trackId, ids);
    if (result.ids.length === 0) return;
    mutate(() => result.project, 'duplicate notes');
    setSelectedNotesState(new Set(result.ids));
  }, [mutate]);

  const setDrumStep = useCallback((trackId: string, voiceIndex: number, step: number, velocity: number) => {
    mutate((current) => setDrumStepState(current, trackId, voiceIndex, step, velocity), 'drum step');
  }, [mutate]);

  const clearSteps = useCallback((trackId: string) => {
    mutate((current) => clearDrumStepsState(current, trackId), 'clear pattern');
  }, [mutate]);

  const randomizeDrums = useCallback((trackId: string) => {
    mutate((current) => randomizeDrumStepsState(current, trackId), 'randomize pattern');
    showToast('已生成随机节奏');
  }, [mutate, showToast]);

  const addAutomation = useCallback((trackId: string, time: number, value: number) => {
    mutate((current) => addAutomationPoint(current, trackId, time, value), 'add automation');
  }, [mutate]);

  const updateAutomation = useCallback((trackId: string, pointId: string, time: number, value: number) => {
    mutate((current) => updateAutomationPoint(current, trackId, pointId, time, value));
  }, [mutate]);

  const removeAutomation = useCallback((trackId: string, pointId: string) => {
    mutate((current) => removeAutomationPoint(current, trackId, pointId), 'remove automation');
  }, [mutate]);

  const preview = useCallback((midi: number) => {
    const track = projectRef.current.tracks.find((entry) => entry.id === selectedTrackId);
    if (track) engine.previewNote(track.id, midi);
  }, [engine, selectedTrackId]);

  const undo = useCallback(() => {
    const restored = historyRef.current.undo(projectRef.current);
    if (restored) {
      applyProject(restored);
      showToast('已撤销上一步编辑');
    }
  }, [applyProject, showToast]);

  const redo = useCallback(() => {
    const restored = historyRef.current.redo(projectRef.current);
    if (restored) {
      applyProject(restored);
      showToast('已重做编辑');
    }
  }, [applyProject, showToast]);

  const io = useProjectIO({
    engine,
    projectRef,
    applyProject,
    resetHistory: () => historyRef.current.clear(),
    onStop: () => {
      setPlaying(false);
      setPosition(0);
    },
    showToast,
    setSelectedTrackId,
    setSelectedNotes: setSelectedNotesState,
  });

  useEffect(() => {
    let raf = 0;
    const loop = (time: number) => {
      const frame = engine.captureFrame();
      frameBus.emit(frame);
      if (engine.isPlaying && time - lastUiUpdate.current > 66) {
        lastUiUpdate.current = time;
        setPosition(engine.getPositionBeat());
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [engine, frameBus]);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  usePerformanceKeys({
    engine,
    projectRef,
    recordingRef,
    selectedTrackId,
    selectedNotes,
    grid,
    transpose,
    setTranspose: (update) => setTranspose(update),
    toggleTransport,
    undo,
    redo,
    selectTrack,
    preview,
    addNote,
    updateNotes,
    deleteNotes,
  });

  useQaBridge(engine, projectRef, historyRef);

  return {
    project,
    engine,
    frameBus,
    tracks: project.tracks,
    selectedTrack,
    selectedTrackId,
    selectTrack,
    selectedNotes,
    setSelectedNotes,
    editor,
    setEditor,
    grid,
    setGrid,
    lane,
    setLane,
    playing,
    position,
    recording,
    setRecording,
    exporting: io.exporting,
    toast,
    showToast,
    play,
    stop,
    toggleTransport,
    seek,
    setBpm,
    setSwing,
    setScale,
    setRoot,
    loadDemo,
    updateMixer,
    updatePatch,
    updateDrumKit,
    updateMaster,
    addNote,
    updateNotes,
    deleteNotes,
    duplicateNotes,
    setDrumStep,
    clearSteps,
    randomizeDrums,
    addAutomation,
    updateAutomation,
    removeAutomation,
    beginEdit,
    endEdit,
    preview,
    undo,
    redo,
    canUndo: historyTick >= 0 && historyRef.current.canUndo,
    canRedo: historyTick >= 0 && historyRef.current.canRedo,
    exportWav: io.exportWav,
    saveProject: io.saveProject,
    importProject: io.importProject,
    transpose,
    setTranspose,
    demos: DEMOS,
  };
}

export type DawApi = ReturnType<typeof useDaw>;
