import { useCallback, useRef, useState } from 'react';
import type { DawEngine } from '../audio/engine';
import type { Project } from '../model/types';
import { cloneProject } from '../model/demos';
import { downloadBlob } from '../audio/offlineExport';

export interface ProjectIOOptions {
  engine: DawEngine;
  projectRef: { current: Project };
  applyProject: (project: Project) => void;
  resetHistory: () => void;
  onStop: () => void;
  showToast: (message: string) => void;
  setSelectedTrackId: (id: string) => void;
  setSelectedNotes: (ids: ReadonlySet<string>) => void;
}

export interface ProjectIO {
  exporting: number | null;
  exportWav: () => Promise<void>;
  saveProject: () => void;
  importProject: (json: string) => void;
}

/** WAV export, JSON save and JSON load, kept out of the transport hook. */
export function useProjectIO(options: ProjectIOOptions): ProjectIO {
  const [exporting, setExporting] = useState<number | null>(null);
  const exportingRef = useRef(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const exportWav = useCallback(async () => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    const { engine, projectRef, onStop, showToast } = optionsRef.current;
    if (engine.isPlaying) {
      engine.stop();
      onStop();
    }
    setExporting(0);
    showToast('离线渲染中 — 正在复用全部合成器与效果链');
    try {
      const result = await engine.exportWav((progress) => setExporting(progress));
      const slug = projectRef.current.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadBlob(result.blob, `${slug || 'pulseforge'}-${projectRef.current.bpm}bpm.wav`);
      showToast(`WAV 导出完成 · ${result.durationSeconds.toFixed(1)}s · 16-bit 44.1kHz`);
    } catch (error) {
      console.error('WAV export failed', error);
      showToast(`导出失败：${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setExporting(null);
      exportingRef.current = false;
    }
  }, []);

  const saveProject = useCallback(() => {
    const { projectRef, showToast } = optionsRef.current;
    const blob = new Blob([JSON.stringify(projectRef.current, null, 2)], { type: 'application/json' });
    downloadBlob(blob, 'pulseforge-project.json');
    showToast('工程 JSON 已保存');
  }, []);

  const importProject = useCallback((json: string) => {
    const {
      engine,
      applyProject,
      resetHistory,
      onStop,
      showToast,
      setSelectedTrackId,
      setSelectedNotes,
    } = optionsRef.current;
    try {
      const parsed = JSON.parse(json) as Project;
      if (!parsed || !Array.isArray(parsed.tracks) || typeof parsed.bpm !== 'number') {
        throw new Error('工程结构无效');
      }
      engine.stop();
      onStop();
      resetHistory();
      const next = cloneProject(parsed);
      applyProject(next);
      const first = next.tracks.find((track) => track.kind !== 'drum') ?? next.tracks[0];
      setSelectedTrackId(first.id);
      setSelectedNotes(new Set());
      showToast(`工程已载入 · ${next.name}`);
    } catch (error) {
      showToast(`载入失败：${error instanceof Error ? error.message : 'JSON 解析错误'}`);
    }
  }, []);

  return { exporting, exportWav, saveProject, importProject };
}
