import { GAME_W } from '../config';
import type { Bilingual, SpawnEvent, StageDef } from '../data/types';
import type { Rng } from '../core/rng';
import { TUNING } from '../tuning';
import type { Checkpoint } from './RunState';

export type Section = 'card' | 'wavesA' | 'premid' | 'mid' | 'wavesB' | 'breather' | 'boss' | 'calm' | 'done';

export interface SpawnRequest {
  enemy: string;
  x: number;
  y: number;
  dir: 1 | -1;
}

export interface DirectorHooks {
  /** Tries to spawn; returns false if the cap / bullet budget is full (the director retries). */
  spawn: (req: SpawnRequest) => boolean;
  /** A stage hint; `variants` carries the touch / gamepad wording (DESIGN.md §12). */
  message: (text: Bilingual, variants?: { touch?: Bilingual; pad?: Bilingual }) => void;
  tea: () => void;
  mixtape: () => void;
  doubleMixtape: () => void;
  mixtapeOnScreen: () => boolean;
  wishling: (index: number) => void;
  shootingStar: () => void;
  startBoss: (id: string, mid: boolean) => void;
  section: (s: Section) => void;
  /** Are wave enemies still around (waits briefly before the mid-boss)? */
  hostilesLeft: () => boolean;
}

interface Pending {
  at: number;
  req: SpawnRequest;
}

/** Timings from DESIGN.md §10 (Lofi). */
const CARD_SEC = 3;
const PREMID_SEC = 6;
const BREATHER_SEC = 4;
/**
 * §10 target lengths per stage index (mid-boss, boss, calm + postcard): the station clock runs
 * from clockStart to clockEnd over the stage's nominal length, so each stage ends at the next one's start.
 */
const CLOCK_TARGETS: readonly { mid: number; boss: number; calm: number }[] = [
  { mid: 30, boss: 65, calm: 8 },
  { mid: 30, boss: 70, calm: 8 },
  { mid: 30, boss: 75, calm: 8 },
  { mid: 32, boss: 95, calm: 20 },
];
const clockTargets = (index: number) => CLOCK_TARGETS[Math.max(0, Math.min(CLOCK_TARGETS.length - 1, index))];

/**
 * Plays one stage: card → waves I → guaranteed mixtape → mid-boss → waves II (shooting star at 50 %)
 * → 4 s breather with the double mixtape → boss → calm. Mixtapes arrive at 0:20 and every 38 ± 6 s
 * of wave time; wishlings at 25 / 55 / 85 % of the total wave time. Checkpoints: start, mid-boss, boss.
 */
export class StageDirector {
  readonly stage: StageDef;
  section: Section = 'card';
  /** Seconds in the current section. */
  t = 0;
  /** Accumulated wave time (both wave sections). */
  waveT = 0;
  /** Seconds since stage start (station clock). */
  elapsed = 0;
  private idx = 0;
  private events: SpawnEvent[] = [];
  private pending: Pending[] = [];
  private hooks: DirectorHooks;
  private rng: Rng;
  private nextMixtape: number = TUNING.mixtape.firstAt;
  private wishTimes: number[];
  private wishIdx = 0;
  private shootingDone = false;
  private waitClear = 0;
  /** Mixtape interval (second verse rank 2: 30 s). */
  mixtapeInterval: number = TUNING.mixtape.interval;
  /** Softer night: fewer enemies per wave. */
  countMul = 1;

  constructor(stage: StageDef, hooks: DirectorHooks, rng: Rng, checkpoint: Checkpoint = 'start') {
    this.stage = stage;
    this.hooks = hooks;
    this.rng = rng;
    const total = stage.wavesADuration + stage.wavesBDuration;
    this.wishTimes = [0.25, 0.55, 0.85].map((k) => k * total);
    if (checkpoint === 'midboss') {
      this.waveT = stage.wavesADuration;
      this.wishIdx = this.wishTimes.filter((w) => w < this.waveT).length;
      this.elapsed = CARD_SEC + stage.wavesADuration;
      this.enter('premid');
    } else if (checkpoint === 'boss') {
      this.waveT = total;
      this.wishIdx = 3;
      this.shootingDone = true;
      this.elapsed = CARD_SEC + total + PREMID_SEC + clockTargets(stage.index).mid;
      this.enter('breather');
    } else {
      this.enter('card');
    }
  }

  private enter(s: Section): void {
    this.section = s;
    this.t = 0;
    this.idx = 0;
    this.pending = [];
    if (s === 'wavesA') this.events = [...this.stage.wavesA].sort((a, b) => a.at - b.at);
    else if (s === 'wavesB') this.events = [...this.stage.wavesB].sort((a, b) => a.at - b.at);
    else this.events = [];
    if (s === 'premid') this.hooks.mixtape();
    if (s === 'breather') this.hooks.doubleMixtape();
    if (s === 'mid') this.hooks.startBoss(this.stage.midBoss, true);
    if (s === 'boss') this.hooks.startBoss(this.stage.boss, false);
    this.hooks.section(s);
  }

  get isWaves(): boolean {
    return this.section === 'wavesA' || this.section === 'wavesB';
  }

  /** The stage's nominal length in seconds (§10 targets), over which the station clock runs. */
  get nominalSec(): number {
    const st = this.stage;
    const tg = clockTargets(st.index);
    return CARD_SEC + st.wavesADuration + PREMID_SEC + tg.mid + st.wavesBDuration + BREATHER_SEC + tg.boss + tg.calm;
  }

  /** The station clock label, e.g. "A1 · 23:42". A long fight simply holds the clock at the stage's end time. */
  get clockLabel(): string {
    const st = this.stage;
    const k = Math.min(1, this.elapsed / this.nominalSec);
    const mins = Math.floor(st.clockStart + (st.clockEnd - st.clockStart) * k);
    const h = Math.floor(mins / 60) % 24;
    const m = mins % 60;
    return `${st.side} · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  update(dt: number): void {
    this.t += dt;
    this.elapsed += dt;
    switch (this.section) {
      case 'card':
        if (this.t >= CARD_SEC) this.enter('wavesA');
        break;
      case 'wavesA':
      case 'wavesB':
        this.updateWaves(dt);
        break;
      case 'premid':
        if (this.t >= PREMID_SEC) this.enter('mid');
        break;
      case 'breather':
        if (this.t >= BREATHER_SEC) this.enter('boss');
        break;
      default:
        break;
    }
  }

  private updateWaves(dt: number): void {
    this.waveT += dt;
    const dur = this.section === 'wavesA' ? this.stage.wavesADuration : this.stage.wavesBDuration;
    while (this.idx < this.events.length && this.events[this.idx].at <= this.t) this.fire(this.events[this.idx++]);
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if (p.at > this.t) continue;
      if (this.hooks.spawn(p.req)) this.pending.splice(i, 1);
      else p.at = this.t + 0.25; // budget full: try again shortly
    }
    // mixtapes: 0:20, then every 38 ± 6 s of wave time (never two at once)
    if (this.waveT >= this.nextMixtape) {
      if (!this.hooks.mixtapeOnScreen()) this.hooks.mixtape();
      this.nextMixtape = this.waveT + this.mixtapeInterval + this.rng.range(-TUNING.mixtape.intervalJitter, TUNING.mixtape.intervalJitter);
    }
    if (this.wishIdx < this.wishTimes.length && this.waveT >= this.wishTimes[this.wishIdx]) this.hooks.wishling(this.wishIdx++);
    if (this.section === 'wavesB' && !this.shootingDone && this.t >= dur * 0.5) {
      this.shootingDone = true;
      this.hooks.shootingStar();
    }
    if (this.t >= dur && this.idx >= this.events.length && this.pending.length === 0) {
      // let the last wave clear (≤ 6 s) before the next section
      this.waitClear += dt;
      if (!this.hooks.hostilesLeft() || this.waitClear > 6) {
        this.waitClear = 0;
        this.enter(this.section === 'wavesA' ? 'premid' : 'breather');
      }
    }
  }

  private fire(ev: SpawnEvent): void {
    switch (ev.type) {
      case 'message':
        this.hooks.message(ev.text, ev);
        break;
      case 'tea':
        this.hooks.tea();
        break;
      case 'wave':
        this.wave(ev);
        break;
    }
  }

  private queue(delay: number, req: SpawnRequest): void {
    this.pending.push({ at: this.t + delay, req });
  }

  private wave(ev: Extract<SpawnEvent, { type: 'wave' }>): void {
    const n = Math.max(1, Math.round(ev.count * this.countMul));
    const cx = ev.x ?? GAME_W / 2;
    const gap = ev.gap ?? 30;
    const stagger = ev.stagger ?? 0.45;
    const y = ev.y ?? -16;
    if (ev.side) {
      // enter from the top near a side wall and swoop across
      const left = ev.side === 'left';
      for (let i = 0; i < n; i++) this.queue(i * stagger, { enemy: ev.enemy, x: left ? 40 + i * 6 : GAME_W - 40 - i * 6, y, dir: left ? 1 : -1 });
      return;
    }
    switch (ev.formation) {
      case 'group':
      case 'column':
        for (let i = 0; i < n; i++) this.queue(i * stagger, { enemy: ev.enemy, x: cx, y, dir: i % 2 === 0 ? 1 : -1 });
        break;
      case 'line':
        for (let i = 0; i < n; i++) this.queue(0, { enemy: ev.enemy, x: cx + (i - (n - 1) / 2) * gap, y, dir: i < n / 2 ? -1 : 1 });
        break;
      case 'v':
        for (let i = 0; i < n; i++) {
          const k = i - (n - 1) / 2;
          this.queue(Math.abs(k) * 0.25, { enemy: ev.enemy, x: cx + k * gap, y, dir: k < 0 ? -1 : 1 });
        }
        break;
      case 'arc':
        for (let i = 0; i < n; i++) {
          const a = Math.PI * (0.15 + (0.7 * i) / Math.max(1, n - 1));
          this.queue(i * stagger * 0.5, { enemy: ev.enemy, x: cx - Math.cos(a) * gap * (n / 2), y, dir: i < n / 2 ? -1 : 1 });
        }
        break;
      case 'pair':
        for (let i = 0; i < n; i++) {
          const off = gap * (1 + i * 0.6);
          this.queue(i * stagger, { enemy: ev.enemy, x: GAME_W / 2 - off, y, dir: -1 });
          this.queue(i * stagger, { enemy: ev.enemy, x: GAME_W / 2 + off, y, dir: 1 });
        }
        break;
      case 'random':
        for (let i = 0; i < n; i++) this.queue(i * stagger, { enemy: ev.enemy, x: this.rng.range(40, GAME_W - 40), y, dir: this.rng.chance(0.5) ? 1 : -1 });
        break;
    }
  }

  /** The scene reports that the current boss is gone (calmed or left). */
  bossDone(): void {
    if (this.section === 'mid') this.enter('wavesB');
    else if (this.section === 'boss') this.enter('calm');
  }

  /** The calm/postcard sequence is over. */
  finish(): void {
    this.section = 'done';
  }
}
