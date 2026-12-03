import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W } from '../config';
import { TUNING } from '../tuning';
import { BADGE_LETTERS } from '../data/weapons';
import { reducedMotion } from '../core/settings';
import { audio } from '../audio/AudioDirector';
import type { Rng } from '../core/rng';

/**
 * Gifts are peach and square (DESIGN.md §6): the mixtape carrier, the tuning badge, tea and the
 * lost badge. Gifts never fire, never hurt and are never magnetised — they fall toward you.
 */

export type MixtapeContent = 'badge' | 'tea' | 'star';

export interface Mixtape {
  id: number;
  spr: Phaser.GameObjects.Sprite;
  marks: Phaser.GameObjects.Image[];
  dir: 1 | -1;
  t: number;
  y0: number;
  hits: number;
  need: number;
  letters: string[];
  content: MixtapeContent;
  pair: number;
  lastBeamHit: number;
  alive: boolean;
}

export interface Badge {
  img: Phaser.GameObjects.Image;
  needle: Phaser.GameObjects.Image | null;
  pip: Phaser.GameObjects.Image | null;
  kind: 'badge' | 'tea' | 'lost';
  letters: string[];
  idx: number;
  swapT: number;
  needleT: number;
  x0: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  pair: number;
  alive: boolean;
}

export interface GiftHooks {
  /** Player grabbed a badge (letter at the moment of the grab). */
  onBadge: (letter: string, x: number, y: number) => void;
  onTea: (x: number, y: number) => void;
  onLostBadge: (x: number, y: number) => void;
  /** Mixtape contained a star (signal full) or a pair partner dissolved into stardust. */
  onStars: (x: number, y: number, dust: number, stars: number) => void;
  /** Weapon state for letter tuning. */
  currentLetter: () => string;
  weaponLevel: () => number;
  signalFull: () => boolean;
}

let nextId = 1;

export class GiftSystem {
  readonly mixtapes: Mixtape[] = [];
  readonly badges: Badge[] = [];
  private scene: Phaser.Scene;
  private rng: Rng;
  private hooks: GiftHooks;
  private clock = 0;
  /** Hits needed to open (second verse: 2). */
  hitsToOpen: number = TUNING.mixtape.hitsToOpen;
  firstOfRun = false;

  constructor(scene: Phaser.Scene, rng: Rng, hooks: GiftHooks) {
    this.scene = scene;
    this.rng = rng;
    this.hooks = hooks;
  }

  get mixtapeOnScreen(): boolean {
    return this.mixtapes.some((m) => m.alive);
  }

  /** Two letters that the single badge will tune between. */
  private tuningLetters(): string[] {
    if (this.firstOfRun) {
      this.firstOfRun = false;
      return ['W', 'C'];
    }
    const cur = this.hooks.currentLetter();
    const pool = [...BADGE_LETTERS] as string[];
    if (cur && this.hooks.weaponLevel() < 3 && this.rng.chance(TUNING.badge.currentLetterChance)) {
      const other = this.rng.pick(pool.filter((l) => l !== cur));
      return this.rng.chance(0.5) ? [cur, other] : [other, cur];
    }
    return this.rng.sample(pool, 2);
  }

  /** A single mixtape from a side (y 80–200). */
  spawnMixtape(fromLeft = this.rng.chance(0.5), y = this.rng.range(TUNING.mixtape.yMin, TUNING.mixtape.yMax)): void {
    let content: MixtapeContent = 'badge';
    if (this.rng.chance(TUNING.mixtape.teaChance)) content = this.hooks.signalFull() ? 'star' : 'tea';
    this.makeMixtape(fromLeft, y, content === 'badge' ? this.tuningLetters() : [], content, 0);
  }

  /** The double mixtape before a boss: left = your letter (hum: random), right = another letter. */
  spawnDouble(): void {
    const cur = this.hooks.currentLetter() || this.rng.pick([...BADGE_LETTERS]);
    const other = this.rng.pick(([...BADGE_LETTERS] as string[]).filter((l) => l !== cur));
    const pair = nextId++;
    this.makeMixtape(true, 120, [cur], 'badge', pair);
    this.makeMixtape(false, 160, [other], 'badge', pair);
  }

  private makeMixtape(fromLeft: boolean, y: number, letters: string[], content: MixtapeContent, pair: number): void {
    const x = fromLeft ? -16 : GAME_W + 16;
    const spr = this.scene.add.sprite(x, y, 'mixtape', 0).setDepth(DEPTH.PICKUP + 3);
    // watermark letters on the J-card label (cream 40 %): you can see what's inside
    const marks = letters.map((l) => this.scene.add.image(x, y, `letter_${l}`).setDepth(DEPTH.PICKUP + 4).setAlpha(0.4).setTint(0x43306b));
    this.mixtapes.push({ id: nextId++, spr, marks, dir: fromLeft ? 1 : -1, t: 0, y0: y, hits: 0, need: this.hitsToOpen, letters, content, pair, lastBeamHit: -1, alive: true });
  }

  /** A hit by a player shot. The organ counts one hit per 0.25 s (caller passes beam=true). */
  hitMixtape(m: Mixtape, beam = false): void {
    if (!m.alive) return;
    if (beam) {
      if (this.clock - m.lastBeamHit < 0.25) return;
      m.lastBeamHit = this.clock;
    }
    m.hits++;
    audio.sfx('mixtapeHit');
    if (!reducedMotion()) {
      this.scene.tweens.killTweensOf(m.spr);
      m.spr.setAngle(m.hits % 2 ? 6 : -6);
      this.scene.tweens.add({ targets: m.spr, angle: 0, duration: 220, ease: 'Sine.easeOut' });
    }
    if (m.hits >= m.need) this.open(m);
  }

  /** Opens a mixtape (3 hits or a lullaby). */
  open(m: Mixtape): void {
    if (!m.alive) return;
    const { x, y } = m.spr;
    this.removeMixtape(m);
    audio.sfx('mixtapeOpen');
    if (m.content === 'tea') this.dropTea(x, y);
    else if (m.content === 'star') this.hooks.onStars(x, y, 0, 1);
    else this.dropBadge(x, y, m.letters, m.pair);
  }

  private removeMixtape(m: Mixtape): void {
    m.alive = false;
    m.spr.destroy();
    for (const mk of m.marks) mk.destroy();
  }

  private makeFaller(tex: string, x: number, y: number, kind: Badge['kind'], letters: string[], pair: number, life: number): Badge {
    const img = this.scene.add.image(x, y, tex).setDepth(DEPTH.PICKUP + 3);
    const hop = Math.sqrt(2 * 140 * TUNING.badge.hop);
    const b: Badge = {
      img, needle: null, pip: null, kind, letters, idx: 0, swapT: TUNING.badge.tuneSwapSec, needleT: 0, x0: x,
      vx: x < GAME_W / 2 ? 18 : -18, vy: kind === 'lost' ? -20 : -hop, t: 0, life, pair, alive: true,
    };
    this.badges.push(b);
    return b;
  }

  dropBadge(x: number, y: number, letters: string[], pair = 0): void {
    const b = this.makeFaller(`badge_${letters[0]}`, x, y, 'badge', letters, pair, TUNING.badge.lifeSec);
    if (letters.length > 1) b.needle = this.scene.add.image(x, y - 12, 'tune_needle').setOrigin(0.5, 1).setDepth(DEPTH.PICKUP + 4);
  }

  dropTea(x: number, y: number): void {
    this.makeFaller('tea', x, y, 'tea', [], 0, TUNING.badge.lifeSec);
  }

  /** Lost badge after a hit at level ≥ 2: falls at 25 px/s for 5 s with a "+1" pip. */
  dropLost(x: number, y: number, letter: string): void {
    const b = this.makeFaller(letter ? `badge_${letter}` : 'badge_base', x, y - 6, 'lost', letter ? [letter] : [], 0, TUNING.badge.lostBadgeLife);
    b.pip = this.scene.add.image(x + 8, y - 14, 'pip_plus1').setDepth(DEPTH.PICKUP + 4);
  }

  update(dt: number, ship: { x: number; y: number; alive: boolean }): void {
    this.clock += dt;
    const rm = reducedMotion();
    const M = TUNING.mixtape;
    for (const m of this.mixtapes) {
      if (!m.alive) continue;
      m.t += dt;
      m.spr.x += m.dir * M.speed * dt;
      m.spr.y = m.y0 + Math.sin((m.t / M.bobPeriod) * Math.PI * 2) * M.bobPx;
      if (!rm) m.spr.setFrame(Math.floor(m.t * 4) % 2);
      m.marks.forEach((mk, i) => mk.setPosition(Math.round(m.spr.x - 4 + i * 8 - (m.marks.length === 1 ? -4 : 0)), Math.round(m.spr.y - 3)));
      if (m.spr.x < -30 || m.spr.x > GAME_W + 30) this.removeMixtape(m);
    }
    for (let i = this.mixtapes.length - 1; i >= 0; i--) if (!this.mixtapes[i].alive) this.mixtapes.splice(i, 1);

    const B = TUNING.badge;
    for (const b of this.badges) {
      if (!b.alive) continue;
      b.t += dt;
      if (b.kind === 'lost') {
        b.img.y += B.lostBadgeSpeed * dt;
      } else {
        b.vy = Math.min(b.vy + 140 * dt, B.fallMax);
        b.img.y += b.vy * dt;
        b.x0 += b.vx * dt;
        if ((b.x0 < 14 && b.vx < 0) || (b.x0 > GAME_W - 14 && b.vx > 0)) b.vx = -b.vx;
        b.img.x = b.x0 + (rm ? 0 : Math.sin(b.t * Math.PI * 0.8) * B.swayPx);
      }
      // tuning between two letters every 1.6 s; the dial needle swings in 0.3 s
      if (b.letters.length > 1) {
        b.swapT -= dt;
        if (b.swapT <= 0) {
          b.swapT += B.tuneSwapSec;
          b.idx = (b.idx + 1) % b.letters.length;
          b.img.setTexture(`badge_${b.letters[b.idx]}`);
          b.needleT = 0.3;
          audio.sfx('tune');
        }
        if (b.needle) {
          if (b.needleT > 0) b.needleT -= dt;
          const swing = b.needleT > 0 ? Math.sin((b.needleT / 0.3) * Math.PI) * 0.5 : 0;
          b.needle.setPosition(b.img.x, b.img.y - 9).setRotation((b.idx === 0 ? -0.3 : 0.3) + (rm ? 0 : swing * (b.idx === 0 ? 1 : -1)));
        }
      }
      b.pip?.setPosition(b.img.x + 9, b.img.y - 9);
      // last 3 s: pulse 0.7–1.0 at 1 Hz (never blinking)
      const left = b.life - b.t;
      if (left < B.pulseLastSec) b.img.setAlpha(0.85 + 0.15 * Math.cos(b.t * Math.PI * 2));
      const dist = Math.hypot(ship.x - b.img.x, ship.y - b.img.y);
      if (ship.alive && dist <= B.grabRadius) {
        this.grab(b);
        continue;
      }
      if (left <= 0 || b.img.y > GAME_H + 20) this.removeBadge(b, left <= 0);
    }
    for (let i = this.badges.length - 1; i >= 0; i--) if (!this.badges[i].alive) this.badges.splice(i, 1);
  }

  private grab(b: Badge): void {
    const { x, y } = b.img;
    this.removeBadge(b, false);
    if (b.kind === 'tea') this.hooks.onTea(x, y);
    else if (b.kind === 'lost') this.hooks.onLostBadge(x, y);
    else this.hooks.onBadge(b.letters[b.idx], x, y);
    if (b.pair) {
      // the partner (badge or still-closed mixtape) dissolves into 5 stardust
      for (const o of this.badges) if (o.alive && o.pair === b.pair) {
        this.hooks.onStars(o.img.x, o.img.y, 5, 0);
        this.removeBadge(o, false);
      }
      for (const m of this.mixtapes) if (m.alive && m.pair === b.pair) {
        this.hooks.onStars(m.spr.x, m.spr.y, 5, 0);
        this.removeMixtape(m);
      }
    }
  }

  private removeBadge(b: Badge, fade: boolean): void {
    if (!b.alive) return;
    b.alive = false;
    b.needle?.destroy();
    b.pip?.destroy();
    if (fade && !reducedMotion()) this.scene.tweens.add({ targets: b.img, alpha: 0, duration: 300, onComplete: () => b.img.destroy() });
    else b.img.destroy();
  }

  /** Lullaby opens every mixtape on screen instantly. */
  openAll(): void {
    for (const m of [...this.mixtapes]) if (m.alive) this.open(m);
  }

  clear(): void {
    for (const m of this.mixtapes) if (m.alive) this.removeMixtape(m);
    for (const b of this.badges) this.removeBadge(b, false);
    this.mixtapes.length = 0;
    this.badges.length = 0;
  }
}
