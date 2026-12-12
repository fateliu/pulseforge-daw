import { encodeWav } from './wavEncoder';
import { createMixer, scheduleProject } from './mixer';
import { projectSeconds } from '../model/musicTheory';
import type { Project } from '../model/types';

export interface RenderOptions {
  sampleRate?: number;
  tailSeconds?: number;
  onProgress?: (progress: number) => void;
}

export interface RenderResult {
  buffer: AudioBuffer;
  blob: Blob;
  durationSeconds: number;
  frameCount: number;
  channels: number;
}

/** Tail long enough for the longest release plus reverb decay. */
export function estimateRenderSeconds(project: Project, tailSeconds?: number): number {
  const tail = tailSeconds ?? Math.max(3.5, project.master.reverbDecay + 1.5);
  return projectSeconds(project.bars, project.beatsPerBar, project.bpm, tail);
}

/**
 * Render the entire project with OfflineAudioContext, reusing the exact same
 * mixer graph, synth voices, automation and sends as live playback, then
 * encode a canonical 16-bit 44.1 kHz stereo WAV.
 */
export async function renderProject(project: Project, options: RenderOptions = {}): Promise<RenderResult> {
  const sampleRate = options.sampleRate ?? 44100;
  const durationSeconds = estimateRenderSeconds(project, options.tailSeconds);
  const frameCount = Math.ceil(durationSeconds * sampleRate);
  const offline = new OfflineAudioContext({ numberOfChannels: 2, length: frameCount, sampleRate });

  const mixer = createMixer(offline, project, offline.destination);
  mixer.gate.gain.value = 1;
  scheduleProject(offline, mixer, project, 0);

  const progress = options.onProgress ?? (() => undefined);
  progress(0);
  const checkpoints = [0.12, 0.28, 0.45, 0.62, 0.78, 0.9];
  const suspenders = checkpoints.map((fraction) =>
    offline
      .suspend(durationSeconds * fraction)
      .then(() => {
        progress(fraction);
        void offline.resume();
      })
      .catch(() => undefined),
  );

  const rendered = await offline.startRendering();
  await Promise.allSettled(suspenders);
  progress(1);

  const left = rendered.getChannelData(0);
  const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;
  const wav = encodeWav([left, right], sampleRate);
  const blob = new Blob([wav], { type: 'audio/wav' });
  return {
    buffer: rendered,
    blob,
    durationSeconds,
    frameCount,
    channels: 2,
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
