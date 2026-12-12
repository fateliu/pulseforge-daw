export interface HistorySnapshot<T> {
  state: T;
  label: string;
}

/**
 * Snapshot based undo/redo stack. State is treated as immutable, so a
 * snapshot is just the previous project reference. Bounded to `limit`
 * entries to keep memory predictable during long editing sessions.
 */
export class HistoryStack<T> {
  private past: HistorySnapshot<T>[] = [];
  private future: HistorySnapshot<T>[] = [];
  private readonly limit: number;

  constructor(limit = 100) {
    this.limit = limit;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get undoLabel(): string | null {
    return this.past.length ? this.past[this.past.length - 1].label : null;
  }

  get redoLabel(): string | null {
    return this.future.length ? this.future[this.future.length - 1].label : null;
  }

  /** Record the state that existed before a mutation. */
  commit(state: T, label: string): void {
    this.past.push({ state, label });
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(current: T): T | null {
    const entry = this.past.pop();
    if (!entry) return null;
    this.future.push({ state: current, label: entry.label });
    return entry.state;
  }

  redo(current: T): T | null {
    const entry = this.future.pop();
    if (!entry) return null;
    this.past.push({ state: current, label: entry.label });
    return entry.state;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }

  get depth(): number {
    return this.past.length;
  }
}
