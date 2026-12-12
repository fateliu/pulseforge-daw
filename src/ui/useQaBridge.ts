import { useEffect } from 'react';
import type { DawEngine } from '../audio/engine';
import type { HistoryStack } from '../model/history';
import type { Project } from '../model/types';

interface QaWindow {
  __PULSEFORGE__?: {
    project: () => Project;
    playing: () => boolean;
    position: () => number;
    canUndo: () => boolean;
    canRedo: () => boolean;
  };
}

/**
 * Read-only introspection for the headless acceptance run. It only exists when
 * the page is opened with ?qa=1 and never mutates project or transport state.
 */
export function useQaBridge(
  engine: DawEngine,
  projectRef: { current: Project },
  historyRef?: { current: HistoryStack<Project> },
): void {
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('qa')) return;
    const target = window as unknown as QaWindow;
    target.__PULSEFORGE__ = {
      project: () => projectRef.current,
      playing: () => engine.isPlaying,
      position: () => engine.getPositionBeat(),
      canUndo: () => historyRef?.current.canUndo ?? false,
      canRedo: () => historyRef?.current.canRedo ?? false,
    };
    return () => {
      delete target.__PULSEFORGE__;
    };
  }, [engine, historyRef, projectRef]);
}
