import {
  DRUM_VOICES,
  type DrumVoiceId,
  type Note,
  type Project,
} from '../model/types';
import { swingOffset } from '../model/musicTheory';

export interface NoteEvent {
  kind: 'note';
  trackId: string;
  beat: number;
  note: Note;
}

export interface DrumEvent {
  kind: 'drum';
  trackId: string;
  beat: number;
  voice: DrumVoiceId;
  velocity: number;
}

export interface AutomationEvent {
  kind: 'automation';
  trackId: string;
  beat: number;
  value: number;
}

export type SongEvent = NoteEvent | DrumEvent | AutomationEvent;

/** Drum grid is 32 sixteenth steps = 8 beats (two 4/4 bars). */
export const DRUM_PATTERN_BEATS = 8;

/**
 * Expand a project into a flat, chronological event list for one pass of the
 * timeline (drum patterns repeat every two bars; notes are absolute).
 */
export function flattenSong(project: Project): SongEvent[] {
  const events: SongEvent[] = [];
  const lengthBeats = project.bars * project.beatsPerBar;
  for (const track of project.tracks) {
    for (const note of track.pattern.notes) {
      events.push({ kind: 'note', trackId: track.id, beat: note.start, note });
    }
    for (const point of track.pattern.automation) {
      events.push({
        kind: 'automation',
        trackId: track.id,
        beat: Math.min(point.time, lengthBeats - 1e-4),
        value: point.value,
      });
    }
    const hasSteps = track.pattern.steps.some((row) => row.some((v) => v > 0));
    if (track.kind === 'drum' && hasSteps) {
      const repeatCount = Math.ceil(lengthBeats / DRUM_PATTERN_BEATS);
      for (let repeat = 0; repeat < repeatCount; repeat++) {
        const base = repeat * DRUM_PATTERN_BEATS;
        track.pattern.steps.forEach((row, rowIndex) => {
          const voice = DRUM_VOICES[rowIndex];
          if (!voice) return;
          row.forEach((velocity, step) => {
            if (velocity <= 0) return;
            events.push({
              kind: 'drum',
              trackId: track.id,
              beat: base + step * 0.25,
              voice,
              velocity,
            });
          });
        });
      }
    }
  }
  return events.sort((a, b) => a.beat - b.beat);
}

export interface ScheduledItem {
  event: SongEvent;
  /** absolute beat (may be beyond the project when looping) */
  beat: number;
  /** absolute audio time in seconds */
  time: number;
}

/**
 * Collect every event occurrence inside [fromBeat, toBeat), wrapping the
 * project loop as needed. `anchorTime` is the audio time of `anchorBeat`.
 */
export function collectWindow(
  events: readonly SongEvent[],
  loopBeats: number,
  fromBeat: number,
  toBeat: number,
  secondsPerBeat: number,
  anchorBeat: number,
  anchorTime: number,
  swing = 0,
): ScheduledItem[] {
  const out: ScheduledItem[] = [];
  if (toBeat <= fromBeat || loopBeats <= 0) return out;
  for (const event of events) {
    const firstCycle = Math.floor(fromBeat / loopBeats);
    const lastCycle = Math.floor((toBeat - 1e-9) / loopBeats);
    for (let cycle = firstCycle; cycle <= lastCycle; cycle++) {
      const localBeat = event.beat;
      const absolute = localBeat + cycle * loopBeats;
      if (absolute >= fromBeat && absolute < toBeat) {
        const swung = absolute + swingOffset(localBeat, swing, 0.25);
        out.push({
          event,
          beat: absolute,
          time: anchorTime + (swung - anchorBeat) * secondsPerBeat,
        });
      }
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

export interface SchedulerCallbacks {
  onNote: (event: NoteEvent, when: number, durationSeconds: number) => void;
  onDrum: (event: DrumEvent, when: number) => void;
  onAutomation: (event: AutomationEvent, when: number) => void;
}

export interface SchedulerOptions {
  /** seconds of audio scheduled ahead of the clock */
  lookahead?: number;
  /** polling interval in milliseconds */
  intervalMs?: number;
}

/**
 * Classic look-ahead scheduler: a coarse timer polls every 25 ms and queues
 * everything that starts within the next 100 ms using exact AudioContext
 * timestamps. Playback position is derived from the audio clock, never from
 * timer accumulation, so loops never drift.
 */
export class LookaheadScheduler {
  private readonly ctx: BaseAudioContext;
  private readonly callbacks: SchedulerCallbacks;
  private readonly lookahead: number;
  private readonly intervalMs: number;
  private project: Project | null = null;
  private events: SongEvent[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private anchorTime = 0;
  private cursorBeat = 0;
  private startFromBeat = 0;
  private speed = 1;
  private swing = 0;
  private running = false;

  constructor(ctx: BaseAudioContext, callbacks: SchedulerCallbacks, options: SchedulerOptions = {}) {
    this.ctx = ctx;
    this.callbacks = callbacks;
    this.lookahead = options.lookahead ?? 0.1;
    this.intervalMs = options.intervalMs ?? 25;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get loopBeats(): number {
    return this.project ? this.project.bars * this.project.beatsPerBar : 0;
  }

  get secondsPerBeat(): number {
    return this.project ? 60 / this.project.bpm : 0.5;
  }

  setProject(project: Project): void {
    const previousId = this.project?.id;
    const previousBpm = this.project?.bpm;
    const tempoChanged = previousId !== project.id || previousBpm !== project.bpm;
    const resumePosition = this.running ? this.positionBeat : 0;
    this.project = project;
    this.events = flattenSong(project);
    this.swing = project.swing;
    this.speed = 60 / project.bpm;
    if (this.running && tempoChanged) {
      // keep the audible position, but re-anchor the beat/time mapping so a
      // tempo edit neither jumps the playhead nor drifts the grid
      const loop = this.loopBeats;
      const wrapped = loop > 0 ? resumePosition % loop : 0;
      this.startFromBeat = wrapped;
      this.anchorTime = this.ctx.currentTime + 0.03;
      this.cursorBeat = wrapped;
    }
  }

  start(fromBeat = 0): void {
    if (!this.project) return;
    this.running = true;
    this.startFromBeat = Math.max(0, Math.min(this.loopBeats - 0.001, fromBeat));
    this.anchorTime = this.ctx.currentTime + 0.06;
    this.cursorBeat = this.startFromBeat;
    this.speed = 60 / this.project.bpm;
    this.swing = this.project.swing;
    this.events = flattenSong(this.project);
    this.timer = setInterval(() => this.tick(), this.intervalMs);
    this.tick();
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Absolute beat since the transport started (not wrapped). */
  get absoluteBeat(): number {
    if (!this.project || !this.running) return this.startFromBeat;
    return this.startFromBeat + (this.ctx.currentTime - this.anchorTime) / this.speed;
  }

  /** Wrapped position in [0, loopBeats). */
  get positionBeat(): number {
    const loop = this.loopBeats;
    if (loop <= 0) return 0;
    const raw = this.absoluteBeat;
    return ((raw % loop) + loop) % loop;
  }

  get elapsedSeconds(): number {
    return this.running ? Math.max(0, this.ctx.currentTime - this.anchorTime) : 0;
  }

  private tick(): void {
    if (!this.running || !this.project) return;
    const horizonBeat = this.absoluteBeat + this.lookahead / this.speed;
    if (horizonBeat <= this.cursorBeat) return;
    const items = collectWindow(
      this.events,
      this.loopBeats,
      this.cursorBeat,
      horizonBeat,
      this.speed,
      this.startFromBeat,
      this.anchorTime,
      this.swing,
    );
    for (const item of items) {
      const when = Math.max(item.time, this.ctx.currentTime);
      const event = item.event;
      if (event.kind === 'note') {
        this.callbacks.onNote(event, when, event.note.duration * this.speed);
      } else if (event.kind === 'drum') {
        this.callbacks.onDrum(event, when);
      } else {
        this.callbacks.onAutomation(event, when);
      }
    }
    this.cursorBeat = horizonBeat;
  }
}
