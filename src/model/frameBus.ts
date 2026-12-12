import type { VisualFrame } from './types';

type FrameListener = (frame: VisualFrame) => void;

/** Fan-out for one analysis pass per animation frame. */
export class FrameBus {
  private listeners = new Set<FrameListener>();

  subscribe(listener: FrameListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(frame: VisualFrame): void {
    for (const listener of this.listeners) listener(frame);
  }
}
