import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent, type ReactElement } from 'react';
import type { DawApi } from './useDaw';
import type { Note } from '../model/types';
import {
  PianoRollRenderer,
  type PianoRollHit,
  type PianoRollState,
} from '../visualizers/pianoRollCanvas';
import {
  clamp,
  NOTE_NAMES,
  projectLengthBeats,
  quantizeBeat,
  quantizeToScale,
  SCALE_LABELS,
} from '../model/musicTheory';

interface DragState {
  mode: 'move' | 'resize' | 'create' | 'marquee' | 'velocity' | 'auto';
  startX: number;
  startY: number;
  originals: Map<string, Note>;
  primaryId?: string;
  anchorStart?: number;
  pointId?: string;
  baseSelection?: Set<string>;
  noteId?: string;
}

export function PianoRoll({ daw }: { daw: DawApi }): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const attachedCanvas = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PianoRollRenderer | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const marqueeRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const drawRef = useRef<() => void>(() => undefined);
  const track = daw.selectedTrack;
  const lengthBeats = projectLengthBeats(daw.project.bars, daw.project.beatsPerBar);

  const buildState = (): PianoRollState => ({
    notes: track.pattern.notes,
    automation: track.pattern.automation,
    lengthBeats,
    beatsPerBar: daw.project.beatsPerBar,
    grid: daw.grid,
    lane: daw.lane,
    playhead: daw.engine.isPlaying ? daw.engine.getPositionBeat() : daw.position,
    selected: daw.selectedNotes,
    color: track.color,
    root: daw.project.root,
    scale: daw.project.scale,
    marquee: marqueeRef.current,
  });

  drawRef.current = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!rendererRef.current || attachedCanvas.current !== canvas) {
      attachedCanvas.current = canvas;
      rendererRef.current = new PianoRollRenderer(canvas);
    }
    rendererRef.current.draw(buildState());
  };

  useEffect(() => {
    const unsubscribe = daw.frameBus.subscribe(() => drawRef.current());
    return unsubscribe;
  }, [daw.frameBus]);

  useEffect(() => {
    drawRef.current();
    const onResize = (): void => drawRef.current();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  });

  const localPoint = (event: ReactPointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const hitAt = (x: number, y: number): PianoRollHit | null => {
    const renderer = rendererRef.current;
    if (!renderer) return null;
    return renderer.hitTest(x, y, buildState());
  };

  const selectedOriginals = (ids: ReadonlySet<string>): Map<string, Note> => {
    const map = new Map<string, Note>();
    for (const note of track.pattern.notes) if (ids.has(note.id)) map.set(note.id, { ...note });
    return map;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (event.button !== 0) return;
    const renderer = rendererRef.current;
    if (!renderer) return;
    const { x, y } = localPoint(event);
    const hit = renderer.hitTest(x, y, buildState());
    const additive = event.shiftKey;

    const capture = (): void => event.currentTarget.setPointerCapture(event.pointerId);

    if (hit.kind === 'ruler') {
      daw.seek(hit.beat);
      return;
    }
    if (hit.kind === 'key') {
      daw.preview(hit.pitch);
      return;
    }
    if (hit.kind === 'note' || hit.kind === 'resize') {
      let nextSelection: Set<string>;
      if (additive) {
        nextSelection = new Set(daw.selectedNotes);
        if (nextSelection.has(hit.id)) nextSelection.delete(hit.id);
        else nextSelection.add(hit.id);
      } else if (daw.selectedNotes.has(hit.id)) {
        nextSelection = new Set(daw.selectedNotes);
      } else {
        nextSelection = new Set([hit.id]);
      }
      if (nextSelection.size === 0) nextSelection.add(hit.id);
      daw.setSelectedNotes(nextSelection);
      const ids = hit.kind === 'resize' ? new Set([hit.id]) : nextSelection;
      dragRef.current = {
        mode: hit.kind === 'resize' ? 'resize' : 'move',
        startX: x,
        startY: y,
        originals: selectedOriginals(ids),
        primaryId: hit.id,
      };
      daw.beginEdit(hit.kind === 'resize' ? 'resize note' : 'move notes');
      capture();
      return;
    }
    if (hit.kind === 'lane-point') {
      dragRef.current = {
        mode: 'auto',
        startX: x,
        startY: y,
        originals: new Map(),
        pointId: hit.id,
      };
      daw.beginEdit('automation point');
      capture();
      return;
    }
    if (hit.kind === 'lane-empty') {
      if (daw.lane === 'automation') {
        daw.addAutomation(track.id, quantizeBeat(hit.time, daw.grid), hit.value);
        return;
      }
      let closest: Note | null = null;
      let best = Infinity;
      const rect = event.currentTarget.getBoundingClientRect();
      for (const note of track.pattern.notes) {
        const noteRect = renderer.noteRect(note, buildState());
        const distance = Math.abs(noteRect.x - x);
        if (distance < best) {
          best = distance;
          closest = note;
        }
      }
      if (closest && best < 14 && rect.width > 0) {
        dragRef.current = {
          mode: 'velocity',
          startX: x,
          startY: y,
          originals: new Map(),
          noteId: closest.id,
        };
        daw.setSelectedNotes(new Set([closest.id]));
        daw.beginEdit('velocity');
        capture();
      }
      return;
    }
    if (hit.kind === 'empty') {
      if (additive) {
        marqueeRef.current = { x, y, width: 0, height: 0 };
        dragRef.current = {
          mode: 'marquee',
          startX: x,
          startY: y,
          originals: new Map(),
          baseSelection: new Set(daw.selectedNotes),
        };
        capture();
        return;
      }
      const start = clamp(quantizeBeat(hit.beat, daw.grid), 0, lengthBeats - 0.1);
      const pitch = daw.project.scale === 'chromatic'
        ? hit.pitch
        : quantizeToScale(hit.pitch, daw.project.root, daw.project.scale);
      const id = daw.addNote(track.id, pitch, start, Math.max(daw.grid, 0.25));
      if (id) {
        daw.setSelectedNotes(new Set([id]));
        dragRef.current = {
          mode: 'create',
          startX: x,
          startY: y,
          originals: new Map(),
          primaryId: id,
          anchorStart: start,
          noteId: id,
        };
        capture();
      }
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const drag = dragRef.current;
    const renderer = rendererRef.current;
    if (!drag || !renderer) return;
    const { x, y } = localPoint(event);
    if (drag.mode === 'marquee') {
      marqueeRef.current = {
        x: Math.min(drag.startX, x),
        y: Math.min(drag.startY, y),
        width: Math.abs(x - drag.startX),
        height: Math.abs(y - drag.startY),
      };
      drawRef.current();
      return;
    }
    if (drag.mode === 'move' || drag.mode === 'resize') {
      const beatDelta = quantizeBeat(renderer.beatAt(x, buildState()) - renderer.beatAt(drag.startX, buildState()), daw.grid);
      const pitchDelta = renderer.pitchAt(drag.startY) - renderer.pitchAt(y);
      if (drag.mode === 'resize') {
        const original = drag.primaryId ? drag.originals.get(drag.primaryId) : undefined;
        if (!original) return;
        const beat = renderer.beatAt(x, buildState());
        const duration = Math.max(daw.grid, quantizeBeat(beat - original.start, daw.grid));
        daw.updateNotes(track.id, new Set([original.id]), () => ({ duration }));
        return;
      }
      if (beatDelta === 0 && pitchDelta === 0) return;
      daw.updateNotes(track.id, new Set(drag.originals.keys()), (note) => {
        const original = drag.originals.get(note.id);
        if (!original) return {};
        return {
          start: clamp(original.start + beatDelta, 0, lengthBeats - original.duration),
          pitch: clamp(original.pitch + pitchDelta, 0, 127),
        };
      });
      return;
    }
    if (drag.mode === 'create' && drag.noteId) {
      const beat = renderer.beatAt(x, buildState());
      const start = drag.anchorStart ?? 0;
      const duration = Math.max(daw.grid, quantizeBeat(beat - start, daw.grid));
      daw.updateNotes(track.id, new Set([drag.noteId]), () => ({ duration }));
      return;
    }
    if (drag.mode === 'velocity' && drag.noteId) {
      const geometry = renderer.laneGeometry();
      const value = clamp(1 - (y - geometry.top) / geometry.height, 0.05, 1);
      daw.updateNotes(track.id, new Set([drag.noteId]), () => ({ velocity: value }));
      return;
    }
    if (drag.mode === 'auto' && drag.pointId) {
      const time = quantizeBeat(renderer.beatAt(x, buildState()), daw.grid);
      const geometry = renderer.laneGeometry();
      const value = clamp(1 - (y - geometry.top) / geometry.height, 0, 1);
      daw.updateAutomation(track.id, drag.pointId, time, value);
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const drag = dragRef.current;
    if (drag?.mode === 'marquee' && marqueeRef.current) {
      const rect = marqueeRef.current;
      const picked = new Set<string>(drag.baseSelection ?? []);
      const renderer = rendererRef.current;
      if (renderer) {
        for (const note of track.pattern.notes) {
          const nr = renderer.noteRect(note, buildState());
          const intersects =
            nr.x < rect.x + rect.width &&
            nr.x + nr.w > rect.x &&
            nr.y < rect.y + rect.height &&
            nr.y + nr.h > rect.y;
          if (intersects) picked.add(note.id);
        }
      }
      daw.setSelectedNotes(picked);
    }
    marqueeRef.current = null;
    dragRef.current = null;
    daw.endEdit();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    drawRef.current();
  };

  const onContextMenu = (event: ReactMouseEvent<HTMLCanvasElement>): void => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const hit = hitAt(event.clientX - rect.left, event.clientY - rect.top);
    if (!hit) return;
    if (hit.kind === 'note') {
      const ids = daw.selectedNotes.has(hit.id) ? new Set(daw.selectedNotes) : new Set([hit.id]);
      daw.deleteNotes(track.id, ids);
    } else if (hit.kind === 'lane-point') {
      daw.removeAutomation(track.id, hit.id);
    }
  };

  const quantizeSelection = (): void => {
    if (daw.selectedNotes.size === 0) return;
    daw.beginEdit('quantize notes');
    daw.updateNotes(track.id, daw.selectedNotes, (note) => ({
      start: clamp(quantizeBeat(note.start, daw.grid), 0, lengthBeats - note.duration),
      duration: Math.max(daw.grid, quantizeBeat(note.duration, daw.grid)),
    }));
    daw.endEdit();
  };

  return (
    <div className="piano-roll">
      <div className="editor-toolbar">
        <div className="toolbar-title">
          <span className="track-dot" style={{ background: track.color, boxShadow: `0 0 8px ${track.color}` }} />
          <strong>{track.name}</strong>
          <span className="badge">{track.kind.toUpperCase()}</span>
          <span className="key-badge">{NOTE_NAMES[daw.project.root]} {SCALE_LABELS[daw.project.scale]}</span>
        </div>
        <div className="toolbar-group">
          <span className="mini-label">GRID</span>
          {[1, 0.5, 0.25, 0.125].map((value) => (
            <button
              key={value}
              type="button"
              className={`chip ${daw.grid === value ? 'is-active' : ''}`}
              onClick={() => daw.setGrid(value)}
            >
              {value === 1 ? '1/4' : value === 0.5 ? '1/8' : value === 0.25 ? '1/16' : '1/32'}
            </button>
          ))}
        </div>
        <div className="toolbar-group">
          <span className="mini-label">LANE</span>
          <button type="button" className={`chip ${daw.lane === 'velocity' ? 'is-active' : ''}`} onClick={() => daw.setLane('velocity')}>VELOCITY</button>
          <button type="button" className={`chip ${daw.lane === 'automation' ? 'is-active' : ''}`} onClick={() => daw.setLane('automation')}>CUTOFF</button>
        </div>
        <div className="toolbar-group">
          <button type="button" className="chip" onClick={quantizeSelection}>QUANTIZE</button>
          <button type="button" className="chip" onClick={() => daw.duplicateNotes(track.id, daw.selectedNotes)} disabled={daw.selectedNotes.size === 0}>DUP</button>
          <button type="button" className="chip" onClick={() => daw.deleteNotes(track.id, daw.selectedNotes)} disabled={daw.selectedNotes.size === 0}>DEL</button>
        </div>
        <div className="toolbar-hint">
          {daw.selectedNotes.size > 0 ? `${daw.selectedNotes.size} NOTE${daw.selectedNotes.size > 1 ? 'S' : ''} SELECTED` : 'SHIFT+DRAG 框选 · 右键删除'}
        </div>
      </div>
      <div className="piano-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="piano-canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onContextMenu={onContextMenu}
        />
      </div>
    </div>
  );
}
