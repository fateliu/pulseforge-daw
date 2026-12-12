import type { AutomationPoint, Note, ScaleName } from '../model/types';
import { isInScale, pitchClass, NOTE_NAMES } from '../model/musicTheory';

export const PITCH_LOW = 36;
export const PITCH_HIGH = 84;
const RULER_H = 18;

export type PianoRollLane = 'velocity' | 'automation';

export interface PianoRollState {
  notes: readonly Note[];
  automation: readonly AutomationPoint[];
  lengthBeats: number;
  beatsPerBar: number;
  grid: number;
  lane: PianoRollLane;
  playhead: number;
  selected: ReadonlySet<string>;
  color: string;
  root: number;
  scale: ScaleName;
  marquee?: { x: number; y: number; width: number; height: number } | null;
}

export type PianoRollHit =
  | { kind: 'note'; id: string }
  | { kind: 'resize'; id: string }
  | { kind: 'empty'; beat: number; pitch: number }
  | { kind: 'lane-point'; id: string; time: number; value: number }
  | { kind: 'lane-empty'; time: number; value: number }
  | { kind: 'key'; pitch: number }
  | { kind: 'ruler'; beat: number };

interface Layout {
  width: number;
  height: number;
  dpr: number;
  keyWidth: number;
  noteTop: number;
  noteHeight: number;
  noteAreaHeight: number;
  laneTop: number;
  laneHeight: number;
  trackWidth: number;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, h / 2, w / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Canvas based piano roll: 48 visible semitones, 32 beat timeline, 60 fps. */
export class PianoRollRenderer {
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  private layout(): Layout {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(120, this.canvas.clientWidth);
    const height = Math.max(160, this.canvas.clientHeight);
    if (this.canvas.width !== Math.floor(width * dpr) || this.canvas.height !== Math.floor(height * dpr)) {
      this.canvas.width = Math.floor(width * dpr);
      this.canvas.height = Math.floor(height * dpr);
    }
    const laneHeight = Math.max(50, Math.min(82, height * 0.17));
    const noteTop = RULER_H;
    const keyWidth = 46;
    const noteAreaHeight = Math.max(40, height - laneHeight - RULER_H - 4);
    return {
      width,
      height,
      dpr,
      keyWidth,
      noteTop,
      noteHeight: noteAreaHeight / (PITCH_HIGH - PITCH_LOW + 1),
      noteAreaHeight,
      laneTop: noteTop + noteAreaHeight + 4,
      laneHeight,
      trackWidth: Math.max(60, width - keyWidth),
    };
  }

  beatAt(x: number, state: PianoRollState): number {
    const { keyWidth, trackWidth } = this.layout();
    return Math.max(0, Math.min(state.lengthBeats, ((x - keyWidth) / trackWidth) * state.lengthBeats));
  }

  pitchAt(y: number): number {
    const { noteTop, noteAreaHeight } = this.layout();
    const rows = PITCH_HIGH - PITCH_LOW + 1;
    const row = Math.floor(((y - noteTop) / noteAreaHeight) * rows);
    return PITCH_HIGH - Math.max(0, Math.min(rows - 1, row));
  }

  noteRect(note: Note, state: PianoRollState): { x: number; y: number; w: number; h: number } {
    const { keyWidth, trackWidth, noteTop, noteHeight } = this.layout();
    const x = keyWidth + (note.start / state.lengthBeats) * trackWidth;
    const w = Math.max(3, (note.duration / state.lengthBeats) * trackWidth);
    const row = PITCH_HIGH - note.pitch;
    return { x, y: noteTop + row * noteHeight, w, h: noteHeight - 1 };
  }

  laneValueAt(y: number, layout?: Layout): number {
    const l = layout ?? this.layout();
    return Math.max(0, Math.min(1, 1 - (y - l.laneTop) / l.laneHeight));
  }

  laneGeometry(): { top: number; height: number } {
    const l = this.layout();
    return { top: l.laneTop, height: l.laneHeight };
  }

  hitTest(x: number, y: number, state: PianoRollState): PianoRollHit {
    const layout = this.layout();
    if (y < layout.noteTop) return { kind: 'ruler', beat: this.beatAt(x, state) };
    if (x < layout.keyWidth) return { kind: 'key', pitch: this.pitchAt(y) };
    if (y > layout.laneTop) {
      const time = this.beatAt(x, state);
      const value = this.laneValueAt(y, layout);
      if (state.lane === 'automation') {
        for (const point of state.automation) {
          const px = layout.keyWidth + (point.time / state.lengthBeats) * layout.trackWidth;
          const py = layout.laneTop + (1 - point.value) * layout.laneHeight;
          if (Math.hypot(px - x, py - y) < 8) {
            return { kind: 'lane-point', id: point.id, time, value };
          }
        }
      }
      return { kind: 'lane-empty', time, value };
    }
    for (let i = state.notes.length - 1; i >= 0; i--) {
      const note = state.notes[i];
      const rect = this.noteRect(note, state);
      if (x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h) {
        if (rect.w > 10 && x > rect.x + rect.w - 6) return { kind: 'resize', id: note.id };
        return { kind: 'note', id: note.id };
      }
    }
    return { kind: 'empty', beat: this.beatAt(x, state), pitch: this.pitchAt(y) };
  }

  draw(state: PianoRollState): void {
    const layout = this.layout();
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.width, layout.height);
    ctx.fillStyle = '#0a0c11';
    ctx.fillRect(0, 0, layout.width, layout.height);

    this.drawRows(ctx, layout, state);
    this.drawKeyboard(ctx, layout);
    this.drawGrid(ctx, layout, state);
    this.drawRuler(ctx, layout, state);
    this.drawNotes(ctx, state);
    this.drawLane(ctx, layout, state);
    this.drawPlayhead(ctx, layout, state);
    this.drawMarquee(ctx, state);
  }

  private drawRows(ctx: CanvasRenderingContext2D, layout: Layout, state: PianoRollState): void {
    const rows = PITCH_HIGH - PITCH_LOW + 1;
    for (let i = 0; i < rows; i++) {
      const pitch = PITCH_HIGH - i;
      const pc = pitchClass(pitch);
      const black = [1, 3, 6, 8, 10].includes(pc);
      const y = layout.noteTop + i * layout.noteHeight;
      let fill = black ? '#12151c' : '#171b23';
      if (isInScale(pitch, state.root, state.scale)) {
        fill = black ? '#122029' : '#17242c';
      }
      ctx.fillStyle = fill;
      ctx.fillRect(layout.keyWidth, y, layout.width - layout.keyWidth, layout.noteHeight);
      if (pc === 0) {
        ctx.fillStyle = 'rgba(120, 150, 175, 0.2)';
        ctx.fillRect(layout.keyWidth, y + layout.noteHeight - 1, layout.width - layout.keyWidth, 1);
      }
    }
  }

  private drawKeyboard(ctx: CanvasRenderingContext2D, layout: Layout): void {
    const rows = PITCH_HIGH - PITCH_LOW + 1;
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(0, layout.noteTop, layout.keyWidth, layout.noteAreaHeight);
    for (let i = 0; i < rows; i++) {
      const pitch = PITCH_HIGH - i;
      const pc = pitchClass(pitch);
      const black = [1, 3, 6, 8, 10].includes(pc);
      const y = layout.noteTop + i * layout.noteHeight;
      if (black) {
        ctx.fillStyle = '#12151c';
        ctx.fillRect(0, y, layout.keyWidth * 0.62, Math.max(1, layout.noteHeight - 0.5));
        ctx.fillStyle = '#05070a';
        ctx.fillRect(0, y, layout.keyWidth * 0.62, 1);
      } else {
        ctx.fillStyle = '#cfd6df';
        ctx.fillRect(0, y, layout.keyWidth, Math.max(1, layout.noteHeight - 1));
        ctx.fillStyle = 'rgba(90, 105, 120, 0.5)';
        ctx.fillRect(0, y + Math.max(1, layout.noteHeight - 1), layout.keyWidth, 1);
        if (pc === 0 && layout.noteHeight >= 10) {
          ctx.fillStyle = '#3b4654';
          ctx.font = '8px ui-monospace, monospace';
          ctx.fillText(`C${Math.floor(pitch / 12) - 1}`, layout.keyWidth - 17, y + layout.noteHeight - 2);
        }
      }
    }
    ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.fillRect(layout.keyWidth - 1, layout.noteTop, 1, layout.noteAreaHeight);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, layout: Layout, state: PianoRollState): void {
    const total = state.lengthBeats;
    const beatsPerBar = state.beatsPerBar;
    const pxPerBeat = layout.trackWidth / total;
    const gridStep = Math.max(0.125, state.grid);
    ctx.lineWidth = 1;
    for (let beat = 0; beat <= total + 1e-6; beat += gridStep) {
      const x = layout.keyWidth + beat * pxPerBeat;
      const isBar = Math.abs(beat % beatsPerBar) < 1e-6;
      const isBeat = Math.abs(beat % 1) < 1e-6;
      ctx.strokeStyle = isBar
        ? 'rgba(120, 145, 170, 0.34)'
        : isBeat
          ? 'rgba(120, 145, 170, 0.18)'
          : 'rgba(120, 145, 170, 0.07)';
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, layout.noteTop);
      ctx.lineTo(Math.round(x) + 0.5, layout.laneTop + layout.laneHeight);
      ctx.stroke();
    }
  }

  private drawRuler(ctx: CanvasRenderingContext2D, layout: Layout, state: PianoRollState): void {
    ctx.fillStyle = '#0d1016';
    ctx.fillRect(0, 0, layout.width, RULER_H);
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(0, 0, layout.keyWidth, RULER_H);
    const pxPerBeat = layout.trackWidth / state.lengthBeats;
    ctx.font = '9px ui-monospace, monospace';
    for (let bar = 0; bar * state.beatsPerBar < state.lengthBeats; bar++) {
      const x = layout.keyWidth + bar * state.beatsPerBar * pxPerBeat;
      ctx.fillStyle = 'rgba(6, 182, 212, 0.55)';
      ctx.fillRect(Math.round(x), 0, 1, RULER_H);
      ctx.fillStyle = 'rgba(170, 190, 210, 0.7)';
      ctx.fillText(String(bar + 1), x + 4, 12);
    }
    ctx.fillStyle = 'rgba(120, 145, 170, 0.25)';
    ctx.fillRect(0, RULER_H - 1, layout.width, 1);
  }

  private drawNotes(ctx: CanvasRenderingContext2D, state: PianoRollState): void {
    for (const note of state.notes) {
      const rect = this.noteRect(note, state);
      if (rect.h < 1) continue;
      const selected = state.selected.has(note.id);
      const velocity = Math.max(0.15, Math.min(1, note.velocity));
      ctx.globalAlpha = 0.5 + velocity * 0.5;
      const gradient = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
      gradient.addColorStop(0, state.color);
      gradient.addColorStop(1, 'rgba(15, 20, 28, 0.9)');
      ctx.fillStyle = gradient;
      roundRect(ctx, rect.x + 0.5, rect.y, rect.w - 1, rect.h, Math.min(3, rect.h / 3));
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = selected ? '#ffffff' : 'rgba(8, 10, 14, 0.85)';
      ctx.lineWidth = selected ? 1.4 : 1;
      ctx.stroke();
      if (rect.w > 6) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fillRect(rect.x + 2, rect.y + 1, Math.min(3, rect.w - 3), Math.max(1, rect.h - 2));
      }
    }
  }

  private drawLane(ctx: CanvasRenderingContext2D, layout: Layout, state: PianoRollState): void {
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(layout.keyWidth, layout.laneTop, layout.trackWidth, layout.laneHeight);
    ctx.fillStyle = 'rgba(120, 145, 170, 0.22)';
    ctx.fillRect(layout.keyWidth, layout.laneTop, layout.trackWidth, 1);
    ctx.fillStyle = '#0a0d13';
    ctx.fillRect(0, layout.laneTop, layout.keyWidth, layout.laneHeight);
    ctx.fillStyle = 'rgba(160, 180, 200, 0.45)';
    ctx.font = '8px ui-monospace, monospace';
    ctx.fillText(state.lane === 'velocity' ? 'VEL' : 'CUTOFF', 8, layout.laneTop + 14);
    const pxPerBeat = layout.trackWidth / state.lengthBeats;

    if (state.lane === 'velocity') {
      for (const note of state.notes) {
        const x = layout.keyWidth + note.start * pxPerBeat;
        const barH = Math.max(2, note.velocity * (layout.laneHeight - 6));
        const selected = state.selected.has(note.id);
        ctx.fillStyle = selected ? '#f8fafc' : state.color;
        ctx.globalAlpha = selected ? 0.95 : 0.42;
        ctx.fillRect(x, layout.laneTop + layout.laneHeight - barH, Math.max(2, Math.min(5, note.duration * pxPerBeat)), barH);
      }
      ctx.globalAlpha = 1;
      return;
    }

    const points = [...state.automation].sort((a, b) => a.time - b.time);
    if (points.length === 0) {
      ctx.fillStyle = 'rgba(160, 180, 200, 0.25)';
      ctx.font = '9px ui-monospace, monospace';
      ctx.fillText('NO AUTOMATION — CLICK TO ADD A CUTOFF POINT', layout.keyWidth + 8, layout.laneTop + 16);
      return;
    }
    const mapX = (time: number): number =>
      layout.keyWidth + (time / state.lengthBeats) * layout.trackWidth;
    const mapY = (value: number): number => layout.laneTop + (1 - value) * layout.laneHeight;

    ctx.beginPath();
    ctx.moveTo(layout.keyWidth, layout.laneTop + layout.laneHeight);
    for (const point of points) ctx.lineTo(mapX(point.time), mapY(point.value));
    ctx.lineTo(layout.keyWidth + layout.trackWidth, layout.laneTop + layout.laneHeight);
    ctx.closePath();
    const fill = ctx.createLinearGradient(0, layout.laneTop, 0, layout.laneTop + layout.laneHeight);
    fill.addColorStop(0, 'rgba(245, 158, 11, 0.4)');
    fill.addColorStop(1, 'rgba(245, 158, 11, 0.02)');
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.beginPath();
    points.forEach((point, index) => {
      const x = mapX(point.time);
      const y = mapY(point.value);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.6;
    ctx.shadowColor = 'rgba(245, 158, 11, 0.5)';
    ctx.shadowBlur = 4;
    ctx.stroke();
    ctx.shadowBlur = 0;
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(mapX(point.time), mapY(point.value), 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#fde68a';
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  private drawPlayhead(ctx: CanvasRenderingContext2D, layout: Layout, state: PianoRollState): void {
    const x = layout.keyWidth + (state.playhead / state.lengthBeats) * layout.trackWidth;
    if (x < layout.keyWidth || x > layout.width) return;
    ctx.fillStyle = 'rgba(34, 211, 238, 0.9)';
    ctx.fillRect(x, 0, 1, layout.laneTop + layout.laneHeight);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.18)';
    ctx.fillRect(x - 2, 0, 5, layout.laneTop + layout.laneHeight);
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.moveTo(x - 4, 0);
    ctx.lineTo(x + 4, 0);
    ctx.lineTo(x, 6);
    ctx.closePath();
    ctx.fill();
  }

  private drawMarquee(ctx: CanvasRenderingContext2D, state: PianoRollState): void {
    if (!state.marquee) return;
    const { x, y, width, height } = state.marquee;
    ctx.fillStyle = 'rgba(6, 182, 212, 0.12)';
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.8)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(x + 0.5, y + 0.5, width, height);
    ctx.setLineDash([]);
  }

  /** Convert a pitch to a display name, used by the hover readout. */
  static pitchLabel(pitch: number): string {
    return `${NOTE_NAMES[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;
  }
}
