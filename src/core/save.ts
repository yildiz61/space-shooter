import { loadJson, saveJson } from './storage';

/**
 * Persistent progress (DESIGN.md §9 "Speicherstand"). Settings live in their own key (core/settings.ts).
 * There is deliberately no field for scores, times or rankings.
 */
export type ConstellationId = 'crescent' | 'reel' | 'clock' | 'sleeper';
export type MidStarId = 'squeaky_dish' | 'drizzle' | 'moka' | 'earworm';

export interface ResumeV1 {
  stage: string;
  checkpoint: 'start' | 'midboss' | 'boss';
  level: number;
  xp: number;
  perks: Record<string, number>;
  weapon: string;
  weaponLevel: 1 | 2 | 3;
  signal: number;
  maxSignal: number;
  lullabies: number;
  lullabyMeter: number;
  seed: number;
  rerollsLeft: number;
  failsAtCheckpoint: number;
  difficulty: 'cozy' | 'lofi' | 'nightshift';
  constellationMask?: number;
}

export interface SaveV1 {
  version: 1;
  meta: { lifetimeStarlight: number; reach: number; unlocks: string[]; introSeen: boolean };
  sky: {
    stagesReached: number;
    constellations: Record<ConstellationId, { earned: boolean; gold: boolean; nodes: number }>;
    midStars: Record<MidStarId, boolean>;
  };
  resume: ResumeV1 | null;
}

const KEY = 'starhush.save.v1';

export function freshSave(): SaveV1 {
  const c = () => ({ earned: false, gold: false, nodes: 0 });
  return {
    version: 1,
    meta: { lifetimeStarlight: 0, reach: 1, unlocks: [], introSeen: false },
    sky: {
      stagesReached: 0,
      constellations: { crescent: c(), reel: c(), clock: c(), sleeper: c() },
      midStars: { squeaky_dish: false, drizzle: false, moka: false, earworm: false },
    },
    resume: null,
  };
}

/** Reach rank n needs 250 · n · (n − 1) lifetime starlight. */
export function reachFor(starlight: number): number {
  let n = 1;
  while (250 * (n + 1) * n <= starlight) n++;
  return n;
}

/** Progress (0..1) toward the next reach rank. */
export function reachProgress(starlight: number): number {
  const n = reachFor(starlight);
  const lo = 250 * n * (n - 1);
  const hi = 250 * (n + 1) * n;
  return (starlight - lo) / (hi - lo);
}

export const REACH_UNLOCKS: Record<number, string[]> = {
  2: ['livery_cream'],
  3: ['mixtape_start'],
  4: ['midnight_mix'],
  5: ['nightshift', 'livery_deep'],
  6: ['reroll'],
};

class SaveStore {
  data: SaveV1;
  constructor() {
    const loaded = loadJson<SaveV1 | null>(KEY, null);
    this.data = loaded && loaded.version === 1 ? { ...freshSave(), ...loaded } : freshSave();
  }
  persist(): void {
    saveJson(KEY, this.data);
  }
  /** Adds lifetime starlight, updates reach and unlocks; returns newly unlocked ids. */
  addLifetime(starlight: number): string[] {
    const m = this.data.meta;
    const before = m.reach;
    m.lifetimeStarlight += Math.max(0, Math.round(starlight));
    m.reach = reachFor(m.lifetimeStarlight);
    const fresh: string[] = [];
    for (let r = before + 1; r <= m.reach; r++) for (const u of REACH_UNLOCKS[r] ?? []) if (!m.unlocks.includes(u)) {
      m.unlocks.push(u);
      fresh.push(u);
    }
    return fresh;
  }
  unlock(id: string): void {
    if (!this.data.meta.unlocks.includes(id)) this.data.meta.unlocks.push(id);
  }
  has(id: string): boolean {
    return this.data.meta.unlocks.includes(id);
  }
}

export const save = new SaveStore();
