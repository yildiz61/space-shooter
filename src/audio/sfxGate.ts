import { AUDIO_LIMITS } from './mix';

/**
 * SFX loudness rules (DESIGN.md §4 "Lautheitsregeln"), pure bookkeeping:
 * - the same SFX within 50 ms merges with the previous one,
 * - per-SFX rate limits from the SFX table (e.g. shots ≤ 6/s, hits ≤ 12/s),
 * - at most 8 SFX at once and 3 of a kind; at the limit the oldest one is replaced.
 * The AudioDirector releases the voices of evicted sounds.
 */
export interface SfxRule {
  /** At most this many starts per second. */
  perSec?: number;
  /** Minimum gap between two starts. */
  minGapMs?: number;
  /** Override of the global merge window. */
  mergeMs?: number;
}

interface Active {
  id: number;
  kind: string;
  start: number;
  end: number;
}

export interface Admission {
  id: number;
  /** Ids of older sounds to stop to make room. */
  evict: number[];
}

export class SfxGate {
  private active: Active[] = [];
  private history = new Map<string, number[]>();
  private nextId = 1;

  constructor(
    private readonly maxVoices: number = AUDIO_LIMITS.SFX_MAX_VOICES,
    private readonly maxPerKind: number = AUDIO_LIMITS.SFX_MAX_PER_KIND,
    private readonly mergeMs: number = AUDIO_LIMITS.SFX_MERGE_MS,
  ) {}

  /** May a `kind` sound lasting `dur` s start at `now`? null = merged / rate-limited. */
  admit(kind: string, now: number, dur: number, rule: SfxRule = {}): Admission | null {
    this.active = this.active.filter((a) => a.end > now);
    const hist = this.history.get(kind) ?? [];
    const last = hist.length ? hist[hist.length - 1] : -Infinity;
    const since = now - last;
    if (since < (rule.mergeMs ?? this.mergeMs) / 1000) return null;
    if (rule.minGapMs !== undefined && since < rule.minGapMs / 1000) return null;
    if (rule.perSec !== undefined) {
      let n = 0;
      for (const t of hist) if (now - t < 1) n++;
      if (n >= rule.perSec) return null;
    }

    const evict: number[] = [];
    const same = this.active.filter((a) => a.kind === kind);
    if (same.length >= this.maxPerKind) this.drop(same[0], evict);
    if (this.active.length >= this.maxVoices) this.drop(this.active[0], evict);

    hist.push(now);
    while (hist.length && (hist.length > 32 || now - hist[0] > 1)) hist.shift();
    this.history.set(kind, hist);
    const id = this.nextId++;
    this.active.push({ id, kind, start: now, end: now + Math.max(0.01, dur) });
    return { id, evict };
  }

  /** Number of SFX sounding at `now`. */
  activeAt(now: number): number {
    return this.active.filter((a) => a.end > now).length;
  }

  reset(): void {
    this.active = [];
    this.history.clear();
  }

  private drop(a: Active, evict: number[]): void {
    evict.push(a.id);
    this.active = this.active.filter((x) => x !== a);
  }
}
