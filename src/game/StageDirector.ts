import { GAME_W } from '../config';
import type { Bilingual, SpawnEvent, StageDef } from '../data/types';
import type { Rng } from '../core/rng';

export interface DirectorHooks {
  spawnEnemy: (enemyId: string, x: number, y: number, dir: 1 | -1) => void;
  spawnCapsule: (weaponId: string | undefined, from: 'left' | 'right', y: number) => void;
  startBoss: (bossId: string, mid: boolean) => void;
  message: (text: Bilingual) => void;
  heart: () => void;
  /** Called once when the scripted timeline (incl. final boss trigger) is exhausted. */
  onTimelineEnd: () => void;
}

interface Pending {
  at: number;
  run: () => void;
}

/**
 * Plays a stage's spawn timeline. The clock stops while a boss is alive, so mid-boss fights never
 * overlap with regular waves — one thing at a time keeps the screen calm and readable.
 */
export class StageDirector {
  t = 0;
  private idx = 0;
  private events: SpawnEvent[];
  private queue: Pending[] = [];
  private hooks: DirectorHooks;
  private rng: Rng;
  bossActive = false;
  private ended = false;
  readonly stage: StageDef;

  constructor(stage: StageDef, hooks: DirectorHooks, rng: Rng, startAt = 0) {
    this.stage = stage;
    this.events = [...stage.events].sort((a, b) => a.at - b.at);
    this.hooks = hooks;
    this.rng = rng;
    this.t = startAt;
    while (this.idx < this.events.length && this.events[this.idx].at < startAt) this.idx++;
  }

  get progress(): number {
    return Math.min(1, this.t / Math.max(1, this.stage.duration));
  }

  update(dt: number): void {
    if (this.bossActive) return;
    this.t += dt;
    while (this.idx < this.events.length && this.events[this.idx].at <= this.t) {
      this.fire(this.events[this.idx++]);
      if (this.bossActive) break;
    }
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].at <= this.t) {
        const q = this.queue[i];
        this.queue.splice(i, 1);
        q.run();
      }
    }
    if (!this.ended && this.idx >= this.events.length && this.queue.length === 0 && !this.bossActive) {
      this.ended = true;
      this.hooks.onTimelineEnd();
    }
  }

  private later(delay: number, run: () => void): void {
    if (delay <= 0) run();
    else this.queue.push({ at: this.t + delay, run });
  }

  private fire(ev: SpawnEvent): void {
    switch (ev.type) {
      case 'wave':
        this.wave(ev);
        break;
      case 'capsule':
        this.hooks.spawnCapsule(ev.weapon, ev.from ?? (this.rng.chance(0.5) ? 'left' : 'right'), ev.y ?? 130);
        break;
      case 'midboss':
        this.bossActive = true;
        this.hooks.startBoss(ev.boss, true);
        break;
      case 'boss':
        this.bossActive = true;
        this.hooks.startBoss(ev.boss, false);
        break;
      case 'message':
        this.hooks.message(ev.text);
        break;
      case 'heart':
        this.hooks.heart();
        break;
    }
  }

  private wave(ev: Extract<SpawnEvent, { type: 'wave' }>): void {
    const n = ev.count;
    const cx = ev.x ?? GAME_W / 2;
    const gap = ev.gap ?? 36;
    const stagger = ev.stagger ?? 0.35;
    const y = ev.y ?? -20;
    const spawn = (x: number, yy: number, dir: 1 | -1, delay: number) => this.later(delay, () => this.hooks.spawnEnemy(ev.enemy, x, yy, dir));
    if (ev.side) {
      // Horizontal entries from a side edge at height ev.y (alternating rows for readability).
      const fromLeft = ev.side === 'left';
      for (let i = 0; i < n; i++) spawn(fromLeft ? -20 : GAME_W + 20, (ev.y ?? 120) + (i % 2) * 18, fromLeft ? 1 : -1, i * stagger);
      return;
    }
    switch (ev.formation) {
      case 'line':
        for (let i = 0; i < n; i++) spawn(cx + (i - (n - 1) / 2) * gap, y, i < n / 2 ? -1 : 1, 0);
        break;
      case 'v':
        for (let i = 0; i < n; i++) {
          const k = i - (n - 1) / 2;
          spawn(cx + k * gap, y - Math.abs(k) * gap * 0.6, k < 0 ? -1 : 1, Math.abs(k) * 0.12);
        }
        break;
      case 'column':
        for (let i = 0; i < n; i++) spawn(cx, y, cx < GAME_W / 2 ? 1 : -1, i * stagger);
        break;
      case 'arc':
        for (let i = 0; i < n; i++) {
          const a = Math.PI * (0.15 + (0.7 * i) / Math.max(1, n - 1));
          spawn(cx - Math.cos(a) * gap * (n / 2), y - Math.sin(a) * gap * 0.8, i < n / 2 ? -1 : 1, i * stagger * 0.5);
        }
        break;
      case 'pair':
        for (let i = 0; i < n; i++) {
          const off = gap * (1 + i * 0.6);
          spawn(GAME_W / 2 - off, y, -1, i * stagger);
          spawn(GAME_W / 2 + off, y, 1, i * stagger);
        }
        break;
      case 'random':
        for (let i = 0; i < n; i++) spawn(this.rng.range(40, GAME_W - 40), y, this.rng.chance(0.5) ? 1 : -1, i * stagger);
        break;
    }
  }

  /** Called by the game when a boss is defeated so the timeline continues. */
  bossFinished(): void {
    this.bossActive = false;
  }
}
