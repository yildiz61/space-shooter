import { TUNING, xpToNext } from '../tuning';
import { LIMITS } from '../config';
import { PERKS, PERK_BY_ID } from '../data/perks';
import { WEAPONS } from '../data/weapons';
import type { Rng } from '../core/rng';

export type Difficulty = 'cozy' | 'lofi' | 'nightshift';
export type Checkpoint = 'start' | 'midboss' | 'boss';

/** What the rewind restores (DESIGN.md §9 "Zurückspulen"). Level, XP and perks are never rolled back. */
export interface CheckpointSnapshot {
  stageIndex: number;
  checkpoint: Checkpoint;
  weapon: string;
  weaponLevel: 1 | 2 | 3;
  lullabies: number;
  lullabyMeter: number;
  constellationMask: number;
}

export interface StarlightResult {
  levelsGained: number;
  lullabiesGained: number;
}

/** Subset of the save's resume slot that RunState needs (kept structural to avoid a save import). */
export interface ResumeData {
  checkpoint: Checkpoint;
  level: number;
  xp: number;
  perks: Record<string, number>;
  weapon: string;
  weaponLevel: 1 | 2 | 3;
  maxSignal: number;
  lullabies: number;
  lullabyMeter: number;
  rerollsLeft: number;
  failsAtCheckpoint: number;
  difficulty: Difficulty;
  constellationMask?: number;
  /** Constellations earned earlier in this run (finale helpers, the stage sky). */
  earned?: { id: string; gold: boolean }[];
  /** Level-ups still waiting for their Listener Mail. */
  pendingLevelUps?: number;
}

export type MailCard = { kind: 'perk'; id: string } | { kind: 'tea' } | { kind: 'shower' };

/**
 * Everything that travels with the player through one cassette (A1 → B2). Pure logic, no Phaser:
 * unit-tested in tests/runstate.test.ts.
 */
export class RunState {
  difficulty: Difficulty = 'lofi';
  level = 1;
  /** XP into the current level. */
  xp = 0;
  /** Lifetime starlight collected in this run (meta "reach"). */
  starlightTotal = 0;
  perks: Record<string, number> = {};
  seenPerks = new Set<string>();
  weapon = 'hum';
  weaponLevel: 1 | 2 | 3 = 1;
  signal = 3;
  maxSignal = 3;
  lullabies: number = TUNING.lullaby.start;
  lullabyMeter = 0;
  stageIndex = 0;
  /** Lit constellation nodes of the current stage (6-bit mask). */
  constellationMask = 0;
  /** Level-ups waiting for a breather. */
  pendingLevelUps = 0;
  rerollsLeft = 1;
  /** First mixtape of a run always tunes between W and C. */
  firstMixtapeDone = false;
  /** "A softer night?" accepted for the current section. */
  softerNight = false;
  failsAtCheckpoint = 0;
  checkpoint: CheckpointSnapshot | null = null;
  /** Earned boss constellations this run (for the finale's helping starlight). */
  earned: { id: string; gold: boolean }[] = [];
  unlocks = new Set<string>();
  /** Fractional starlight carried between pickups (the harmony multiplier is never rounded away). */
  private slFrac = 0;
  /** Restored from an older resume slot without `earned`: the scene rebuilds it from the sky record. */
  earnedUnknown = false;

  constructor(difficulty: Difficulty = 'lofi') {
    this.reset(difficulty);
  }

  reset(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.level = 1;
    this.xp = 0;
    this.starlightTotal = 0;
    this.perks = {};
    this.seenPerks.clear();
    this.weapon = 'hum';
    this.weaponLevel = 1;
    this.maxSignal = TUNING.signal.start[difficulty] ?? 3;
    this.signal = this.maxSignal;
    this.lullabies = TUNING.lullaby.start;
    this.lullabyMeter = 0;
    this.stageIndex = 0;
    this.constellationMask = 0;
    this.pendingLevelUps = 0;
    this.rerollsLeft = 1;
    this.firstMixtapeDone = false;
    this.softerNight = false;
    this.failsAtCheckpoint = 0;
    this.checkpoint = null;
    this.earned = [];
    this.earnedUnknown = false;
    this.slFrac = 0;
  }

  // ---------------------------------------------------------------- perks → stats

  rank(id: string): number {
    return this.perks[id] ?? 0;
  }
  get damageMul(): number {
    return 1 + 0.1 * this.rank('warm_tubes');
  }
  get fireRateMul(): number {
    return 1 + 0.08 * this.rank('steady_hands');
  }
  get magnetRadius(): number {
    return TUNING.stars.magnetRadius + 12 * this.rank('big_antenna');
  }
  get coneLength(): number {
    return TUNING.stars.coneLength + 40 * this.rank('big_antenna');
  }
  get coneHalfAngle(): number {
    return TUNING.stars.coneHalfAngle + 4 * this.rank('big_antenna');
  }
  get harmonyWindow(): number {
    return TUNING.harmony.windowSec + 0.5 * this.rank('long_refrain');
  }
  get harmonyThresholds(): [number, number] {
    const k = 1 - 0.2 * this.rank('long_refrain');
    return [Math.round(TUNING.harmony.thresholds[0] * k), Math.round(TUNING.harmony.thresholds[1] * k)];
  }
  get maxLullabies(): number {
    return this.rank('lingering_lullaby') > 0 ? TUNING.lullaby.maxWithPerk : TUNING.lullaby.max;
  }
  get drowsySec(): number {
    return TUNING.lullaby.drowsySec + 2 * this.rank('lingering_lullaby');
  }
  get hitboxRadius(): number {
    return this.rank('paper_moon') > 0 ? 2 : LIMITS.PLAYER_HITBOX_R;
  }
  /** Every n-th volley fires a homing encore note (0 = off). */
  get encoreEvery(): number {
    const r = this.rank('encore_note');
    return r === 0 ? 0 : r === 1 ? 8 : 5;
  }
  get aura(): { radius: number; dps: number } | null {
    const r = this.rank('noise_reduction');
    if (r === 0) return null;
    return r === 1 ? { radius: 56, dps: 8 } : { radius: 72, dps: 14 };
  }
  get mixtapeHits(): number {
    return this.rank('second_verse') > 0 ? 2 : TUNING.mixtape.hitsToOpen;
  }
  get mixtapeInterval(): number {
    return this.rank('second_verse') >= 2 ? TUNING.mixtape.intervalPerk : TUNING.mixtape.interval;
  }
  get constellationSense(): boolean {
    return this.rank('constellation_sense') > 0;
  }
  /** Little-moon recharge seconds (0 = no moon). */
  get littleMoonRecharge(): number {
    const r = this.rank('little_moon');
    return r === 0 ? 0 : r === 1 ? 4 : 2.5;
  }

  // ---------------------------------------------------------------- starlight / xp / lullabies

  get xpNeed(): number {
    return xpToNext(this.level);
  }

  /** Adds starlight (= XP) and feeds the lullaby meter. Level-ups are queued for a breather. */
  addStarlight(amount: number): StarlightResult {
    // ×1.25 on a single stardust must not round away (nor ×1.5 round up to double): carry the fraction
    this.slFrac += Math.max(0, Number.isFinite(amount) ? amount : 0);
    const v = Math.floor(this.slFrac + 1e-9);
    this.slFrac = Math.max(0, this.slFrac - v);
    this.starlightTotal += v;
    this.xp += v;
    let levelsGained = 0;
    while (this.xp >= xpToNext(this.level)) {
      this.xp -= xpToNext(this.level);
      this.level++;
      levelsGained++;
    }
    this.pendingLevelUps += levelsGained;
    this.lullabyMeter += v;
    let lullabiesGained = 0;
    while (this.lullabyMeter >= TUNING.lullaby.meterPerLullaby) {
      this.lullabyMeter -= TUNING.lullaby.meterPerLullaby;
      if (this.lullabies < this.maxLullabies) {
        this.lullabies++;
        lullabiesGained++;
      }
    }
    if (this.lullabies >= this.maxLullabies) this.lullabyMeter = Math.min(this.lullabyMeter, TUNING.lullaby.meterPerLullaby - 1);
    return { levelsGained, lullabiesGained };
  }

  /** Lullaby or (when full) starlight. Returns true if a lullaby was granted. */
  grantLullabyOrStarlight(starlight: number): boolean {
    if (this.lullabies < this.maxLullabies) {
      this.lullabies++;
      return true;
    }
    this.addStarlight(starlight);
    return false;
  }

  /** Signal (or starlight when full). Returns true if signal was granted. */
  grantSignalOrStarlight(starlight: number): boolean {
    if (this.signal < this.maxSignal) {
      this.signal++;
      return true;
    }
    this.addStarlight(starlight);
    return false;
  }

  useLullaby(): boolean {
    if (this.lullabies <= 0) return false;
    this.lullabies--;
    return true;
  }

  // ---------------------------------------------------------------- weapons / badges

  /**
   * Applies a grabbed badge letter (DESIGN.md §6): same letter → +1 level (or ENCORE at 3),
   * other letter → switch at max(1, level − 1) (from hum: level 1).
   */
  grabBadge(letter: string): 'up' | 'encore' | 'switch' {
    const target = Object.values(WEAPONS).find((w) => w.letter === letter);
    if (!target) return 'switch';
    if (target.id === this.weapon) {
      if (this.weaponLevel >= 3) return 'encore';
      this.weaponLevel = (this.weaponLevel + 1) as 1 | 2 | 3;
      return 'up';
    }
    const from = this.weapon;
    this.weapon = target.id;
    this.weaponLevel = from === 'hum' ? 1 : (Math.max(1, this.weaponLevel - 1) as 1 | 2 | 3);
    return 'switch';
  }

  get weaponLetter(): string {
    return WEAPONS[this.weapon]?.letter ?? '';
  }

  /**
   * A hit costs 1 signal and one weapon level (never the letter). Returns whether a lost badge
   * should drop (level was ≥ 2) and whether the tape ran out.
   */
  takeHit(): { dropBadge: boolean; tapeEnd: boolean } {
    this.signal = Math.max(0, this.signal - 1);
    let dropBadge = false;
    if (this.weaponLevel >= 2) {
      this.weaponLevel = (this.weaponLevel - 1) as 1 | 2 | 3;
      dropBadge = true;
    }
    return { dropBadge, tapeEnd: this.signal <= 0 };
  }

  /** Catching the lost badge restores the level. */
  restoreLevel(): void {
    if (this.weaponLevel < 3) this.weaponLevel = (this.weaponLevel + 1) as 1 | 2 | 3;
  }

  // ---------------------------------------------------------------- listener mail

  /** Draws 3 distinct postcards (DESIGN.md §9 "Hörerpost"). */
  drawMail(rng: Rng): MailCard[] {
    const pool = PERKS.filter((p) => this.rank(p.id) < p.maxStacks && (!p.unlock || this.unlocks.has(p.unlock)));
    const cards: MailCard[] = [];
    const teaSlot = this.signal < this.maxSignal && rng.chance(0.5);
    const want = teaSlot ? 2 : 3;
    const picked = new Set<string>();
    while (cards.length < want && picked.size < pool.length) {
      const remaining = pool.filter((p) => !picked.has(p.id));
      const p = rng.weighted(remaining, (q) => (this.seenPerks.has(q.id) ? 1 : 1.5));
      picked.add(p.id);
      cards.push({ kind: 'perk', id: p.id });
    }
    if (teaSlot) cards.splice(rng.int(0, cards.length), 0, { kind: 'tea' });
    while (cards.length < 3) cards.push(cards.some((c) => c.kind === 'shower') || this.signal >= this.maxSignal ? { kind: 'shower' } : { kind: 'tea' });
    for (const c of cards) if (c.kind === 'perk') this.seenPerks.add(c.id);
    return cards;
  }

  applyMail(card: MailCard): void {
    if (card.kind === 'tea') {
      this.signal = Math.min(this.maxSignal, this.signal + 1);
    } else if (card.kind === 'shower') {
      this.addStarlight(60);
    } else {
      const def = PERK_BY_ID[card.id];
      if (!def) return;
      this.perks[card.id] = Math.min(def.maxStacks, this.rank(card.id) + 1);
      if (card.id === 'spare_tape') {
        this.maxSignal = Math.min(TUNING.signal.cap, this.maxSignal + 1);
        this.signal = Math.min(this.maxSignal, this.signal + 1);
      }
      if (card.id === 'lingering_lullaby') this.lullabies = Math.min(this.maxLullabies, this.lullabies);
    }
  }

  // ---------------------------------------------------------------- checkpoints

  saveCheckpoint(checkpoint: Checkpoint): void {
    // Re-reaching the checkpoint we rewound to keeps the fail counter ("A softer night?" after 2 fails).
    const same = this.checkpoint?.checkpoint === checkpoint && this.checkpoint?.stageIndex === this.stageIndex;
    this.checkpoint = {
      stageIndex: this.stageIndex,
      checkpoint,
      weapon: this.weapon,
      weaponLevel: this.weaponLevel,
      lullabies: this.lullabies,
      lullabyMeter: this.lullabyMeter,
      constellationMask: this.constellationMask,
    };
    if (!same) this.failsAtCheckpoint = 0;
  }

  /** "A softer night?" is offered at the 2nd tape end at the same checkpoint (§9), before rewind() counts it. */
  get offerSofter(): boolean {
    return this.failsAtCheckpoint >= 1 && !this.softerNight;
  }

  /** Restores a run from the save's resume slot ("Weiterhören / Resume Tape"). */
  restore(r: ResumeData, stageIndex: number): void {
    this.reset(r.difficulty);
    this.stageIndex = stageIndex;
    this.level = Math.max(1, r.level);
    this.xp = Math.max(0, r.xp);
    this.perks = { ...(r.perks ?? {}) };
    for (const id of Object.keys(this.perks)) this.seenPerks.add(id);
    this.weapon = WEAPONS[r.weapon] ? r.weapon : 'hum';
    this.weaponLevel = r.weaponLevel;
    this.maxSignal = r.maxSignal;
    this.signal = this.maxSignal;
    this.lullabies = r.lullabies;
    this.lullabyMeter = r.lullabyMeter;
    this.rerollsLeft = r.rerollsLeft;
    this.constellationMask = r.constellationMask ?? 0;
    this.firstMixtapeDone = true;
    this.earned = Array.isArray(r.earned) ? r.earned.filter((e) => e && typeof e.id === 'string').map((e) => ({ id: e.id, gold: !!e.gold })) : [];
    this.earnedUnknown = !Array.isArray(r.earned) && stageIndex > 0;
    this.pendingLevelUps = Math.max(0, Math.floor(r.pendingLevelUps ?? 0));
    this.saveCheckpoint(r.checkpoint);
    this.failsAtCheckpoint = r.failsAtCheckpoint;
  }

  /** Rewind: full signal; weapon, lullabies and meter return to the checkpoint. */
  rewind(): CheckpointSnapshot | null {
    const c = this.checkpoint;
    if (!c) return null;
    this.signal = this.maxSignal;
    this.weapon = c.weapon;
    this.weaponLevel = c.weaponLevel;
    this.lullabies = c.lullabies;
    this.lullabyMeter = c.lullabyMeter;
    this.constellationMask = c.constellationMask;
    this.stageIndex = c.stageIndex;
    // level, XP and perks stay (§9): queued level-ups keep their Listener Mail for the next breather
    this.failsAtCheckpoint++;
    return c;
  }

  /** Called when a new stage begins (signal +1 for the cleared stage is granted by the caller). */
  beginStage(index: number): void {
    this.stageIndex = index;
    this.constellationMask = 0;
    this.rerollsLeft = 1 + (this.unlocks.has('reroll') ? 1 : 0);
    this.softerNight = false;
  }

  litNodes(): number {
    let n = 0;
    for (let i = 0; i < 6; i++) if (this.constellationMask & (1 << i)) n++;
    return n;
  }
}

/** The run currently being played (module singleton, survives scene restarts). */
export const run = new RunState();
