import type { Project, VisualFrame } from '../model/types';
import { filterValueToHz, automationAt } from '../model/musicTheory';
import { ensureAudioRunning, getAudioContext } from './context';
import { createMixer, applyMixerState, triggerNote, type Mixer } from './mixer';
import { LookaheadScheduler } from './scheduler';
import { renderProject, type RenderResult } from './offlineExport';
import { playDrum } from './drumEngine';
import { createReverbImpulse } from './effects';

interface ScopeNodes {
  splitter: ChannelSplitterNode;
  left: AnalyserNode;
  right: AnalyserNode;
  sinkL: GainNode;
  sinkR: GainNode;
}

export class DawEngine {
  private project: Project;
  private mixer: Mixer | null = null;
  private scheduler: LookaheadScheduler | null = null;
  private scope: ScopeNodes | null = null;
  private ctx: AudioContext;
  private lastBassPitch = new Map<string, number>();
  private peaks = new Map<string, number>();
  private waveform: Float32Array<ArrayBuffer> = new Float32Array(2048);
  private spectrum: Uint8Array<ArrayBuffer> = new Uint8Array(1024);
  private leftWave: Float32Array<ArrayBuffer> = new Float32Array(1024);
  private rightWave: Float32Array<ArrayBuffer> = new Float32Array(1024);
  private playing = false;
  private lastReverbDecay = 0;

  constructor(project: Project) {
    this.project = project;
    this.ctx = getAudioContext();
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get audioContext(): AudioContext {
    return this.ctx;
  }

  getProject(): Project {
    return this.project;
  }

  setProject(project: Project): void {
    this.project = project;
    if (this.mixer) {
      applyMixerState(this.mixer, project);
      this.scheduler?.setProject(project);
      if (Math.abs(this.lastReverbDecay - project.master.reverbDecay) > 0.01) {
        this.lastReverbDecay = project.master.reverbDecay;
        this.mixer.reverb.convolver.buffer = createReverbImpulse(
          this.ctx,
          project.master.reverbDecay,
          2.4,
        );
      }
    }
  }

  async play(fromBeat = 0): Promise<void> {
    await ensureAudioRunning();
    this.stopTransport(true);
    const mixer = createMixer(this.ctx, this.project, this.ctx.destination);
    mixer.gate.gain.setValueAtTime(1, this.ctx.currentTime);
    this.lastReverbDecay = this.project.master.reverbDecay;
    this.mixer = mixer;
    this.attachScope(mixer);
    this.lastBassPitch.clear();

    const scheduler = new LookaheadScheduler(this.ctx, {
      onNote: (event, when, duration) => {
        const track = this.project.tracks.find((t) => t.id === event.trackId);
        const channel = mixer.channels.get(event.trackId);
        if (!track || !channel) return;
        triggerNote(
          this.ctx,
          channel.input,
          track,
          event.note,
          when,
          duration,
          this.lastBassPitch.get(track.id),
        );
        this.lastBassPitch.set(track.id, event.note.pitch);
      },
      onDrum: (event, when) => {
        const track = this.project.tracks.find((t) => t.id === event.trackId);
        const channel = mixer.channels.get(event.trackId);
        if (!track || !channel || !track.drumKit) return;
        playDrum(this.ctx, channel.input, event.voice, track.drumKit, when, event.velocity);
      },
      onAutomation: (event, when) => {
        const track = this.project.tracks.find((t) => t.id === event.trackId);
        const channel = mixer.channels.get(event.trackId);
        if (!track || !channel) return;
        const hz = filterValueToHz(event.value);
        channel.filter.frequency.linearRampToValueAtTime(Math.max(40, hz), Math.max(when, this.ctx.currentTime));
      },
    });
    scheduler.setProject(this.project);
    this.scheduler = scheduler;
    this.playing = true;
    scheduler.start(fromBeat);
  }

  private stopTransport(immediate: boolean): void {
    this.scheduler?.stop();
    this.scheduler = null;
    if (this.mixer) {
      const now = this.ctx.currentTime;
      if (immediate) {
        this.mixer.gate.gain.setValueAtTime(0, now);
      } else {
        this.mixer.gate.gain.setTargetAtTime(0, now, 0.01);
      }
      const old = this.mixer;
      setTimeout(() => old.dispose(), 120);
      this.mixer = null;
    }
    this.playing = false;
  }

  stop(): void {
    this.stopTransport(false);
  }

  getPositionBeat(): number {
    return this.scheduler?.positionBeat ?? 0;
  }

  getElapsedSeconds(): number {
    return this.scheduler?.elapsedSeconds ?? 0;
  }

  private attachScope(mixer: Mixer): void {
    if (this.scope) {
      this.scope.left.disconnect();
      this.scope.right.disconnect();
      this.scope.splitter.disconnect();
      this.scope.sinkL.disconnect();
      this.scope.sinkR.disconnect();
      this.scope = null;
    }
    const splitter = this.ctx.createChannelSplitter(2);
    const left = this.ctx.createAnalyser();
    const right = this.ctx.createAnalyser();
    for (const analyser of [left, right]) {
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.3;
    }
    const sinkL = this.ctx.createGain();
    const sinkR = this.ctx.createGain();
    sinkL.gain.value = 0;
    sinkR.gain.value = 0;
    mixer.master.output.connect(splitter);
    splitter.connect(left, 0);
    splitter.connect(right, 1);
    left.connect(sinkL);
    right.connect(sinkR);
    sinkL.connect(this.ctx.destination);
    sinkR.connect(this.ctx.destination);
    this.scope = { splitter, left, right, sinkL, sinkR };
  }

  captureFrame(): VisualFrame {
    const analyser = this.mixer?.master.analyser;
    const spectrum = this.spectrum;
    const waveform = this.waveform;
    if (analyser) {
      if (spectrum.length !== analyser.frequencyBinCount) {
        this.spectrum = new Uint8Array(analyser.frequencyBinCount);
      }
      if (waveform.length !== analyser.fftSize) {
        this.waveform = new Float32Array(analyser.fftSize);
      }
      analyser.getByteFrequencyData(this.spectrum);
      analyser.getFloatTimeDomainData(this.waveform);
    } else {
      this.spectrum.fill(0);
      this.waveform.fill(0);
    }
    if (this.scope) {
      if (this.leftWave.length !== this.scope.left.fftSize) {
        this.leftWave = new Float32Array(this.scope.left.fftSize);
        this.rightWave = new Float32Array(this.scope.right.fftSize);
      }
      this.scope.left.getFloatTimeDomainData(this.leftWave);
      this.scope.right.getFloatTimeDomainData(this.rightWave);
    } else {
      this.leftWave.fill(0);
      this.rightWave.fill(0);
    }
    let masterPeak = 0;
    for (let i = 0; i < this.waveform.length; i++) {
      const v = Math.abs(this.waveform[i]);
      if (v > masterPeak) masterPeak = v;
    }
    const trackPeaks: Record<string, number> = {};
    for (const [id, channel] of this.mixer?.channels ?? []) {
      channel.analyser.getFloatTimeDomainData(channel.meterData);
      let peak = 0;
      for (let i = 0; i < channel.meterData.length; i++) {
        const v = Math.abs(channel.meterData[i]);
        if (v > peak) peak = v;
      }
      const previous = this.peaks.get(id) ?? 0;
      const held = Math.max(peak, previous * 0.92);
      this.peaks.set(id, held);
      trackPeaks[id] = held;
    }
    return {
      spectrum: this.spectrum,
      waveform: this.waveform,
      left: this.leftWave,
      right: this.rightWave,
      masterPeak,
      trackPeaks,
      playing: this.playing,
    };
  }

  previewNote(trackId: string, midi: number, velocity = 0.8): void {
    const track = this.project.tracks.find((t) => t.id === trackId);
    if (!track || track.kind === 'drum') return;
    void ensureAudioRunning();
    if (!this.mixer) {
      this.mixer = createMixer(this.ctx, this.project, this.ctx.destination);
      this.mixer.gate.gain.value = 0;
      this.attachScope(this.mixer);
    }
    const now = this.ctx.currentTime + 0.02;
    triggerNote(this.ctx, this.mixer.preview, track, { pitch: midi, velocity }, now, 0.55);
  }

  /** Base filter opening at a given beat, used by UI readouts. */
  filterAt(trackId: string, beat: number): number {
    const track = this.project.tracks.find((t) => t.id === trackId);
    if (!track) return filterValueToHz(0.5);
    return filterValueToHz(automationAt(track.pattern.automation, beat));
  }

  async exportWav(onProgress?: (progress: number) => void): Promise<RenderResult> {
    return renderProject(this.project, { onProgress });
  }

  dispose(): void {
    this.stopTransport(true);
    this.scope = null;
  }
}
