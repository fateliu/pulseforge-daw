import type { Project, Track } from '../model/types';
import { filterValueToHz, automationAt, swingOffset } from '../model/musicTheory';
import { createMasterChain, type MasterChain } from './context';
import {
  createChorus,
  createPingPongDelay,
  createReverb,
  type Chorus,
  type DelayBus,
  type StereoBus,
} from './effects';
import { playPolyNote } from './synthPoly';
import { playBassNote } from './synthBass';
import { playFMNote } from './synthFM';
import { playDrum } from './drumEngine';
import { flattenSong } from './scheduler';

export interface ChannelStrip {
  trackId: string;
  input: GainNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  panner: StereoPannerNode;
  analyser: AnalyserNode;
  meterData: Float32Array<ArrayBuffer>;
  reverbSend: GainNode;
  delaySend: GainNode;
}

export interface Mixer {
  ctx: BaseAudioContext;
  master: MasterChain;
  gate: GainNode;
  preview: GainNode;
  channels: Map<string, ChannelStrip>;
  reverb: StereoBus & { convolver: ConvolverNode };
  delay: DelayBus;
  chorus: Chorus;
  dispose: () => void;
}

/** Build the full channel mixer: inserts, sends, master chain and transport gate. */
export function createMixer(ctx: BaseAudioContext, project: Project, destination: AudioNode): Mixer {
  const master = createMasterChain(ctx, destination);
  const gate = ctx.createGain();
  gate.gain.value = 1;
  gate.connect(master.input);

  const reverb = createReverb(ctx, project.master.reverbDecay, 2.4, 0.5);
  const delay = createPingPongDelay(
    ctx,
    (60 / project.bpm) * project.master.delayDivision,
    project.master.delayFeedback,
    0.55,
  );
  const chorus = createChorus(ctx, 0.55, 0.0032, 0.35);
  reverb.output.connect(gate);
  delay.output.connect(gate);
  chorus.output.connect(gate);

  const preview = ctx.createGain();
  preview.gain.value = 0.9;
  preview.connect(master.input);

  const channels = new Map<string, ChannelStrip>();
  for (const track of project.tracks) {
    const input = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterValueToHz(automationAt(track.pattern.automation, 0));
    filter.Q.value = track.kind === 'bass' ? 1.1 : 0.4;
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.2;
    const reverbSend = ctx.createGain();
    const delaySend = ctx.createGain();
    input.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(analyser);
    analyser.connect(gate);
    panner.connect(reverbSend);
    panner.connect(delaySend);
    if (track.kind === 'fm') panner.connect(chorus.input);
    reverbSend.connect(reverb.input);
    delaySend.connect(delay.input);
    channels.set(track.id, {
      trackId: track.id,
      input,
      filter,
      gain,
      panner,
      analyser,
      meterData: new Float32Array(analyser.fftSize),
      reverbSend,
      delaySend,
    });
  }

  const dispose = (): void => {
    for (const ch of channels.values()) {
      ch.input.disconnect();
      ch.filter.disconnect();
      ch.gain.disconnect();
      ch.panner.disconnect();
      ch.analyser.disconnect();
      ch.reverbSend.disconnect();
      ch.delaySend.disconnect();
    }
    gate.disconnect();
    master.output.disconnect();
    preview.disconnect();
  };

  const mixer: Mixer = { ctx, master, gate, preview, channels, reverb, delay, chorus, dispose };
  applyMixerState(mixer, project);
  return mixer;
}

/** Push mixer / master / send state from the project into live audio nodes. */
export function applyMixerState(mixer: Mixer, project: Project): void {
  const now = mixer.ctx.currentTime;
  const anySolo = project.tracks.some((t) => t.mixer.solo);
  for (const track of project.tracks) {
    const channel = mixer.channels.get(track.id);
    if (!channel) continue;
    const audible = !track.mixer.mute && (!anySolo || track.mixer.solo);
    const target = audible ? Math.pow(track.mixer.volume, 1.35) * 1.22 : 0;
    channel.gain.gain.setTargetAtTime(target, now, 0.015);
    channel.panner.pan.setTargetAtTime(track.mixer.pan, now, 0.02);
    channel.reverbSend.gain.setTargetAtTime(track.mixer.reverbSend * 1.4, now, 0.02);
    channel.delaySend.gain.setTargetAtTime(track.mixer.delaySend * 1.4, now, 0.02);
  }
  mixer.master.apply(project.master);
  const spb = 60 / project.bpm;
  mixer.delay.setTime(spb * project.master.delayDivision);
  mixer.delay.setFeedback(project.master.delayFeedback);
}

/** Dispatch one note to the synth engine that matches its track. */
export function triggerNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  track: Track,
  note: { pitch: number; velocity: number },
  when: number,
  durationSeconds: number,
  previousPitch?: number,
): void {
  if (track.kind === 'poly' && track.patch.kind === 'poly') {
    playPolyNote(ctx, destination, track.patch, note.pitch, when, durationSeconds, note.velocity);
  } else if (track.kind === 'bass' && track.patch.kind === 'bass') {
    playBassNote(
      ctx,
      destination,
      track.patch,
      note.pitch,
      when,
      durationSeconds,
      note.velocity,
      previousPitch,
    );
  } else if (track.kind === 'fm' && track.patch.kind === 'fm') {
    playFMNote(ctx, destination, track.patch, note.pitch, when, durationSeconds, note.velocity);
  }
}

function destinationFor(mixer: Mixer, track: Track): AudioNode {
  return mixer.channels.get(track.id)?.input ?? mixer.gate;
}

function scheduleAutomation(
  mixer: Mixer,
  track: Track,
  beat: number,
  value: number,
  when: number,
): void {
  const channel = mixer.channels.get(track.id);
  if (!channel) return;
  const hz = Math.max(40, filterValueToHz(value));
  if (beat <= 0.001) {
    channel.filter.frequency.setValueAtTime(hz, when);
  } else {
    channel.filter.frequency.linearRampToValueAtTime(hz, when);
  }
}

/**
 * Schedule an entire project once starting at `startTime`. This is the exact
 * path used by OfflineAudioContext export, so what you hear is what you get.
 */
export function scheduleProject(
  ctx: BaseAudioContext,
  mixer: Mixer,
  project: Project,
  startTime: number,
): void {
  const spb = 60 / project.bpm;
  for (const track of project.tracks) {
    const channel = mixer.channels.get(track.id);
    if (!channel) continue;
    channel.filter.frequency.setValueAtTime(
      filterValueToHz(automationAt(track.pattern.automation, 0)),
      startTime,
    );
  }

  const lastPitch = new Map<string, number>();
  for (const event of flattenSong(project)) {
    const track = project.tracks.find((t) => t.id === event.trackId);
    if (!track) continue;
    const when = startTime + (event.beat + swingOffset(event.beat, project.swing, 0.25)) * spb;
    if (event.kind === 'note') {
      triggerNote(
        ctx,
        destinationFor(mixer, track),
        track,
        event.note,
        when,
        event.note.duration * spb,
        lastPitch.get(track.id),
      );
      lastPitch.set(track.id, event.note.pitch);
    } else if (event.kind === 'drum') {
      if (track.drumKit) {
        playDrum(ctx, destinationFor(mixer, track), event.voice, track.drumKit, when, event.velocity);
      }
    } else {
      scheduleAutomation(mixer, track, event.beat, event.value, when);
    }
  }
}
