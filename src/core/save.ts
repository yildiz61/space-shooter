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
  /** Constellations earned earlier in this run (the finale's helping starlight, the stage sky). */
  earned?: { id: string; gold: boolean }[];
  /** Level-ups still waiting for their Listener Mail. */
  pendingLevelUps?: number;
}

export interface SaveV1 {
  version: 1;
  meta: { lifetimeStarlight: number; reach: number; unlocks: string[]; introSeen: boolean };
  sky: {
    stagesReached: number;
    /**
     * Set on every save that stores `nodes` as the 6-bit mask of the brightest night's lit nodes (§5:
     * missing nodes stay dimmed). Older saves stored a node count there; normalizeSave converts it.
     */
    nodeMask?: true;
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
      nodeMask: true,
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

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const obj = (v: unknown): Record<string, unknown> => (isObj(v) ? v : {});
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/** A resume slot is only kept when every field the run needs is usable; otherwise there is nothing to resume. */
function normalizeResume(v: unknown): ResumeV1 | null {
  if (!isObj(v)) return null;
  const finite = (k: string) => typeof v[k] === 'number' && Number.isFinite(v[k]);
  if (typeof v.stage !== 'string' || typeof v.weapon !== 'string') return null;
  if (v.checkpoint !== 'start' && v.checkpoint !== 'midboss' && v.checkpoint !== 'boss') return null;
  if (v.difficulty !== 'cozy' && v.difficulty !== 'lofi' && v.difficulty !== 'nightshift') return null;
  if (v.weaponLevel !== 1 && v.weaponLevel !== 2 && v.weaponLevel !== 3) return null;
  if (!isObj(v.perks) || !Object.values(v.perks).every((r) => typeof r === 'number' && Number.isFinite(r))) return null;
  for (const k of ['level', 'xp', 'signal', 'maxSignal', 'lullabies', 'lullabyMeter', 'seed', 'rerollsLeft', 'failsAtCheckpoint']) if (!finite(k)) return null;
  const r = { ...v } as unknown as ResumeV1;
  r.perks = { ...(v.perks as Record<string, number>) };
  r.constellationMask = num(v.constellationMask, 0) & 63;
  r.earned = Array.isArray(v.earned) ? v.earned.filter((e): e is { id: string; gold: boolean } => isObj(e) && typeof e.id === 'string').map((e) => ({ id: e.id, gold: !!e.gold })) : undefined;
  r.pendingLevelUps = Math.max(0, Math.floor(num(v.pendingLevelUps, 0)));
  return r;
}

/**
 * Deep-merges a loaded save over a fresh one (§9 "versioniert und in try/catch"): a damaged or
 * hand-edited save never takes the title, the night sky or the resume path down.
 */
export function normalizeSave(loaded: unknown): SaveV1 {
  const fresh = freshSave();
  if (!isObj(loaded) || loaded.version !== 1) return fresh;
  const meta = obj(loaded.meta);
  const sky = obj(loaded.sky);
  const cons = obj(sky.constellations);
  const mids = obj(sky.midStars);
  const out = fresh;
  out.meta = {
    lifetimeStarlight: Math.max(0, num(meta.lifetimeStarlight, 0)),
    reach: Math.max(1, Math.floor(num(meta.reach, 1))),
    unlocks: Array.isArray(meta.unlocks) ? meta.unlocks.filter((u): u is string => typeof u === 'string') : [],
    introSeen: bool(meta.introSeen, false),
  };
  out.sky.stagesReached = Math.max(0, Math.floor(num(sky.stagesReached, 0)));
  // saves from before the mask kept only how many nodes were lit: light that many, in node order
  const masks = sky.nodeMask === true;
  for (const id of Object.keys(out.sky.constellations) as ConstellationId[]) {
    const rec = obj(cons[id]);
    const raw = Math.max(0, Math.floor(num(rec.nodes, 0)));
    const nodes = masks ? raw & 63 : (1 << Math.min(6, raw)) - 1;
    out.sky.constellations[id] = { earned: bool(rec.earned, false), gold: bool(rec.gold, false), nodes };
  }
  for (const id of Object.keys(out.sky.midStars) as MidStarId[]) out.sky.midStars[id] = bool(mids[id], false);
  out.resume = normalizeResume(loaded.resume);
  return out;
}

class SaveStore {
  data: SaveV1;
  constructor() {
    this.data = normalizeSave(loadJson<unknown>(KEY, null));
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

// §9: also saved whenever the page is hidden or closed (a mid-boss star earned since the last checkpoint)
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save.persist();
  });
  globalThis.addEventListener?.('pagehide', () => save.persist());
}
