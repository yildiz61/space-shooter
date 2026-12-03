import { AUDIO_LIMITS } from './mix';

/**
 * Caught-star notes (DESIGN.md §4 "Stern-Töne", §5 "Harmonie"), pure timing logic:
 * a note sounds at once; only if the next sixteenth is at most 40 ms away does it snap onto the
 * grid. Notes keep ≥ 45 ms apart, at most 4 wait in line, and anything beyond merges silently.
 */
export class StarNoteQueue {
  private pending: number[] = [];
  private last = -Infinity;

  constructor(
    private readonly snapSec = AUDIO_LIMITS.NOTE_SNAP_MS / 1000,
    private readonly gapSec = AUDIO_LIMITS.NOTE_MIN_GAP_MS / 1000,
    private readonly max = AUDIO_LIMITS.NOTE_QUEUE_MAX,
  ) {}

  /**
   * When should a note caught at `now` play? `nextGrid(t)` gives the first sixteenth at or after
   * `t` (or null if unknown). Returns the play time, or null if the note merges into the queue.
   */
  schedule(now: number, nextGrid: (t: number) => number | null): number | null {
    this.pending = this.pending.filter((t) => t >= now);
    if (this.pending.length >= this.max) return null;
    let t = Math.max(now, this.last + this.gapSec);
    const g = nextGrid(t);
    if (g !== null && g >= t && g - t <= this.snapSec) t = g;
    this.last = t;
    this.pending.push(t);
    return t;
  }

  get waiting(): number {
    return this.pending.length;
  }

  reset(): void {
    this.pending = [];
    this.last = -Infinity;
  }
}

/**
 * Remembers the (swung, tempo-ramped) times of the sixteenths the Transport has scheduled.
 * The Transport runs a little ahead of the clock, so the next few grid points are always known.
 */
export class StepClock {
  private times: number[] = [];

  constructor(private readonly keep = 12) {}

  record(time: number): void {
    this.times.push(time);
    if (this.times.length > this.keep) this.times.shift();
  }

  /** First recorded step at or after `t`, or null. */
  next(t: number): number | null {
    for (const x of this.times) if (x >= t) return x;
    return null;
  }

  clear(): void {
    this.times = [];
  }
}
