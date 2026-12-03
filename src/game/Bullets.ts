import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W, LIMITS } from '../config';
import { Pool } from '../core/pool';
import type { BulletShape } from '../data/types';
import { PALETTE } from '../theme/theme';
import { reducedMotion } from '../core/settings';

/**
 * Enemy bullets + the 9 emitter primitives of DESIGN.md §14
 * (fan, ringGap, spiral, aimedBurst, curtainRow, laneColumn, lob, delayedPop, sweepLine)
 * and the telegraph helpers that must precede them.
 *
 * Calm rules enforced here: speed clamp 55–130 px/s (night shift 140), acceleration ≤ 90 px/s²,
 * hard pool of 70 (emitters silently skip), culling 16 px outside the screen, hitbox 65 % of drawn size.
 */

export const BULLET_TEX: Record<BulletShape, string> = { orb: 'eb_orb', petal: 'eb_petal', ring: 'eb_ring', big: 'eb_big' };
/** Drawn radius (px); the collision radius is LIMITS.BULLET_HITBOX_SCALE of this. */
export const BULLET_DRAWN_R: Record<BulletShape, number> = { orb: 4, petal: 4, ring: 5, big: 6 };

export interface Bullet {
  img: Phaser.GameObjects.Image;
  shape: BulletShape;
  vx: number;
  vy: number;
  /** Linear acceleration along velocity (px/s², may be negative to brake). */
  accel: number;
  /** Constant gravity (lob), px/s². */
  gravity: number;
  /** Terminal speed for lobs / accelerating bullets. */
  maxSpeed: number;
  /** Lower clamp while braking (0 allows a full stop, e.g. "rewind" fans). */
  minSpeed: number;
  age: number;
  life: number;
  r: number;
  /** Optional per-bullet behaviour (delayed pop, return-to-boss …). Return true to remove the bullet. */
  tick: ((b: Bullet, dt: number) => boolean) | null;
  /** Called once whenever the bullet leaves play (popped, converted, culled, cleared). */
  onRemove: (() => void) | null;
  alive: boolean;
}

export interface BulletMods {
  /** Difficulty / softer-night speed multiplier (applied before clamping). */
  speedMul: number;
  /** Upper speed clamp (130, night shift 140). */
  maxSpeed: number;
  /** Count multiplier for "a softer night" (0.75) — rounded, never below 1. */
  countMul: number;
}

export class BulletSystem {
  readonly list: Bullet[] = [];
  private pool: Pool<Phaser.GameObjects.Image>;
  private byImg = new Map<Phaser.GameObjects.Image, Bullet>();
  private scene: Phaser.Scene;
  mods: BulletMods = { speedMul: 1, maxSpeed: LIMITS.ENEMY_BULLET_SPEED_MAX, countMul: 1 };
  /**
   * Difficulty telegraph multiplier (cozy ×1.5) for the real-time line telegraphs drawn here: lane
   * markers, dotted lines, gap outlines and sweep bands. Glows are scaled by their callers
   * (Enemies.telegraphMul, Boss.leadSec), because a boss glow must also follow the boss's script clock.
   */
  telegraphMul = 1;
  /** Peak simultaneous bullets since the last reset (debug / tests). */
  peak = 0;
  /** Total bullets emitted (quiet-time bookkeeping). */
  lastEmitAt = -1e9;
  clock = 0;
  /** Converted bullets are reported here (→ stardust). */
  onConvert: ((x: number, y: number) => void) | null = null;
  /**
   * The ship (set by GameScene): no bullet ever spawns within LIMITS.SPAWN_SAFE_RADIUS of it
   * (DESIGN.md §11), whatever the emitter: fans, rings, spirals, lobs and pops alike.
   */
  safeFrom: (() => { x: number; y: number } | undefined) | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.pool = new Pool(LIMITS.MAX_ENEMY_BULLETS, () => {
      const img = scene.add.image(-100, -100, 'eb_orb').setDepth(DEPTH.ENEMY_BULLET);
      img.setActive(false).setVisible(false);
      return img;
    });
  }

  get count(): number {
    return this.list.length;
  }

  clampSpeed(sp: number): number {
    return Phaser.Math.Clamp(sp * this.mods.speedMul, LIMITS.ENEMY_BULLET_SPEED_MIN, this.mods.maxSpeed);
  }

  /** Scales a pattern's bullet count by the softer-night multiplier. */
  n(count: number): number {
    return Math.max(1, Math.round(count * this.mods.countMul));
  }

  /**
   * Spawns one bullet at an absolute angle (radians). Returns null when the hard pool is full or
   * the spawn point lies within LIMITS.SPAWN_SAFE_RADIUS of the ship (`ignoreSafe` opts out).
   */
  shoot(x: number, y: number, angle: number, speed: number, shape: BulletShape = 'orb', opts: Partial<Pick<Bullet, 'accel' | 'gravity' | 'maxSpeed' | 'minSpeed' | 'life' | 'tick' | 'onRemove'>> & { raw?: boolean; ignoreSafe?: boolean } = {}): Bullet | null {
    if (this.safeFrom && !opts.ignoreSafe) {
      const p = this.safeFrom();
      if (p && (x - p.x) * (x - p.x) + (y - p.y) * (y - p.y) < LIMITS.SPAWN_SAFE_RADIUS * LIMITS.SPAWN_SAFE_RADIUS) return null;
    }
    const img = this.pool.obtain();
    if (!img) return null;
    const sp = opts.raw ? speed : this.clampSpeed(speed);
    img.setTexture(BULLET_TEX[shape]).setPosition(x, y).setAlpha(1).setScale(1).setRotation(0);
    const b: Bullet = {
      img,
      shape,
      vx: Math.cos(angle) * sp,
      vy: Math.sin(angle) * sp,
      accel: Phaser.Math.Clamp(opts.accel ?? 0, -LIMITS.ENEMY_BULLET_ACCEL_MAX, LIMITS.ENEMY_BULLET_ACCEL_MAX),
      gravity: Math.min(opts.gravity ?? 0, LIMITS.ENEMY_BULLET_ACCEL_MAX),
      maxSpeed: Math.min(opts.maxSpeed ?? this.mods.maxSpeed, this.mods.maxSpeed),
      minSpeed: opts.minSpeed ?? LIMITS.ENEMY_BULLET_SPEED_MIN * 0.5,
      age: 0,
      life: opts.life ?? 14,
      r: BULLET_DRAWN_R[shape] * LIMITS.BULLET_HITBOX_SCALE,
      tick: opts.tick ?? null,
      onRemove: opts.onRemove ?? null,
      alive: true,
    };
    if (shape === 'petal') img.setRotation(angle + Math.PI / 2);
    this.list.push(b);
    this.byImg.set(img, b);
    this.lastEmitAt = this.clock;
    if (this.list.length > this.peak) this.peak = this.list.length;
    return b;
  }

  update(dt: number): void {
    this.clock += dt;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if (!b.alive) {
        this.list.splice(i, 1);
        continue;
      }
      b.age += dt;
      if (b.tick && b.tick(b, dt)) {
        this.remove(b);
        this.list.splice(i, 1);
        continue;
      }
      if (b.accel !== 0) {
        const sp = Math.hypot(b.vx, b.vy);
        const ns = Phaser.Math.Clamp(sp + b.accel * dt, b.minSpeed, b.maxSpeed);
        if (sp > 0.001) {
          b.vx = (b.vx / sp) * ns;
          b.vy = (b.vy / sp) * ns;
        }
      }
      if (b.gravity !== 0) {
        b.vy += b.gravity * dt;
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > b.maxSpeed) {
          b.vx = (b.vx / sp) * b.maxSpeed;
          b.vy = (b.vy / sp) * b.maxSpeed;
        }
      }
      b.img.x += b.vx * dt;
      b.img.y += b.vy * dt;
      if (b.shape === 'petal' && (b.vx !== 0 || b.vy !== 0)) b.img.setRotation(Math.atan2(b.vy, b.vx) + Math.PI / 2);
      const m = 16;
      if (b.age > b.life || b.img.x < -m || b.img.x > GAME_W + m || b.img.y < -m - 60 || b.img.y > GAME_H + m) {
        this.remove(b);
        this.list.splice(i, 1);
      }
    }
  }

  remove(b: Bullet): void {
    if (!b.alive) return;
    b.alive = false;
    this.byImg.delete(b.img);
    this.pool.release(b.img);
    const done = b.onRemove;
    b.onRemove = null;
    done?.();
  }

  /** Turns a bullet into stardust (lullaby, phase breath, bass level 3, little moon, hit clear). */
  convert(b: Bullet): void {
    if (!b.alive) return;
    this.onConvert?.(b.img.x, b.img.y);
    this.remove(b);
  }

  /** Converts every bullet within `radius` of (x, y); returns how many. */
  convertWithin(x: number, y: number, radius: number, max = Infinity): number {
    let n = 0;
    const r2 = radius * radius;
    for (const b of this.list) {
      if (!b.alive || n >= max) continue;
      const dx = b.img.x - x;
      const dy = b.img.y - y;
      if (dx * dx + dy * dy <= r2) {
        this.convert(b);
        n++;
      }
    }
    return n;
  }

  convertAll(): number {
    let n = 0;
    for (const b of this.list) if (b.alive) {
      this.convert(b);
      n++;
    }
    return n;
  }

  /** True if any live bullet is within `radius` of (x, y) (breather detection). */
  anyWithin(x: number, y: number, radius: number): boolean {
    const r2 = radius * radius;
    for (const b of this.list) {
      if (!b.alive) continue;
      const dx = b.img.x - x;
      const dy = b.img.y - y;
      if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
  }

  /** First bullet touching a circle (player hitbox / little moon). */
  hit(x: number, y: number, r: number): Bullet | null {
    for (const b of this.list) {
      if (!b.alive) continue;
      const dx = b.img.x - x;
      const dy = b.img.y - y;
      const rr = b.r + r;
      if (dx * dx + dy * dy <= rr * rr) return b;
    }
    return null;
  }

  clear(): void {
    for (const b of this.list) this.remove(b);
    this.list.length = 0;
  }

  destroy(): void {
    this.clear();
    this.pool.destroy();
  }

  // ================================================================== emitter primitives

  /** Aimed (or absolute) fan: n bullets spread evenly over ±halfArcDeg around `angle`. */
  fan(x: number, y: number, angle: number, n: number, halfArcDeg: number, speed: number, shape: BulletShape = 'orb'): void {
    const cnt = this.n(n);
    const half = Phaser.Math.DegToRad(halfArcDeg);
    for (let i = 0; i < cnt; i++) {
      const a = cnt === 1 ? angle : angle - half + (2 * half * i) / (cnt - 1);
      this.shoot(x, y, a, speed, shape);
    }
  }

  /**
   * Ring of n bullets with a gap of `gap` consecutive bullets centred on `gapAngle`
   * (aimed gaps make rings readable: the gap always shows the way out).
   */
  ringGap(x: number, y: number, n: number, speed: number, shape: BulletShape = 'orb', gap = 0, gapAngle = Math.PI / 2, offset = 0): void {
    const cnt = this.n(n);
    const step = (Math.PI * 2) / cnt;
    // Odd gaps are centred on a bullet slot, even gaps between two slots.
    const half = gap % 2 === 1 ? 0 : 0.5;
    for (let i = 0; i < cnt; i++) {
      const pos = i + half;
      const dist = Math.min(pos, cnt - pos);
      if (gap > 0 && dist < gap / 2) continue;
      this.shoot(x, y, gapAngle + offset + step * pos, speed, shape);
    }
  }

  /** One spiral step: `arms` bullets evenly spaced starting at `angle`. Callers advance the angle. */
  spiral(x: number, y: number, arms: number, angle: number, speed: number, shape: BulletShape = 'orb'): void {
    for (let i = 0; i < arms; i++) this.shoot(x, y, angle + (Math.PI * 2 * i) / arms, speed, shape);
  }

  /** A readable line of aimed bullets (same direction, slightly decreasing speed). */
  aimedBurst(x: number, y: number, angle: number, n: number, speed: number, shape: BulletShape = 'petal', speedStep = 0.1): void {
    const cnt = this.n(n);
    for (let i = 0; i < cnt; i++) this.shoot(x, y, angle, speed * (1 - i * speedStep), shape);
  }

  /** A horizontal row across the screen with a safe gap [gapX, gapX + gapW] (earworm "Hänger"). */
  curtainRow(y: number, spacing: number, gapX: number, gapW: number, speed: number, shape: BulletShape = 'orb', onBullet?: (b: Bullet, index: number) => void): void {
    let idx = 0;
    for (let x = spacing / 2; x < GAME_W; x += spacing) {
      if (x > gapX && x < gapX + gapW) continue;
      const b = this.shoot(x, y, Math.PI / 2, speed, shape);
      if (b && onBullet) onBullet(b, idx);
      idx++;
    }
  }

  /** A vertical column of `n` bullets falling in a lane (neon rain, thunder columns). */
  laneColumn(x: number, n: number, spacing: number, speed: number, shape: BulletShape = 'orb', top = -8): void {
    const cnt = this.n(n);
    for (let i = 0; i < cnt; i++) this.shoot(x, top - i * spacing, Math.PI / 2, speed, shape);
  }

  /** Lobbed bullet under gravity (moka's beans). vy < 0 throws it upward first. */
  lob(x: number, y: number, vx: number, vy: number, gravity: number, maxSpeed: number, shape: BulletShape = 'orb'): void {
    const sp = Math.hypot(vx, vy);
    this.shoot(x, y, Math.atan2(vy, vx), sp, shape, { gravity, maxSpeed, raw: true });
  }

  /** A hollow countdown bubble that pops after `popAfter` s into `n` diagonal bullets. */
  delayedPop(x: number, y: number, vx: number, vy: number, popAfter: number, n: number, popSpeed: number, popShape: BulletShape = 'orb'): void {
    const sp = Math.hypot(vx, vy);
    const ring = this.scene.add.image(x, y, 'fx_ring').setDepth(DEPTH.ENEMY_BULLET - 1).setScale(0.5).setAlpha(0.45).setTint(PALETTE.cream);
    const b = this.shoot(x, y, Math.atan2(vy, vx), sp, 'ring', {
      raw: true,
      // the countdown ring leaves with its bubble, however it goes (pop, stardust, off-screen)
      onRemove: () => ring.destroy(),
      tick: (bb) => {
        const k = Math.min(1, bb.age / popAfter);
        ring.setPosition(bb.img.x, bb.img.y).setScale(0.5 - 0.3 * k);
        if (bb.age >= popAfter) {
          for (let i = 0; i < n; i++) this.shoot(bb.img.x, bb.img.y, Math.PI / 4 + (Math.PI * 2 * i) / n, popSpeed, popShape);
          return true;
        }
        return false;
      },
    });
    if (!b) ring.destroy();
  }

  // ================================================================== telegraphs (always before danger)

  /** Real-time length of a line telegraph: ≥ 1.0 s, × the difficulty multiplier (cozy 1.5 s). */
  lineMs(ms: number = LIMITS.LINE_TELEGRAPH_MS): number {
    return Math.max(LIMITS.LINE_TELEGRAPH_MS, ms) * this.telegraphMul;
  }

  /** Coral lane marker (24 px wide, 15 %) for `ms`, then calls `then`. */
  laneMarker(x: number, width: number, ms: number, then: () => void, from = 0, to = GAME_H): void {
    const dur = this.lineMs(ms);
    const r = this.scene.add.rectangle(x, (from + to) / 2, width, to - from, PALETTE.telegraphCoral, 0.15).setDepth(DEPTH.ENEMY - 2);
    if (!reducedMotion()) this.scene.tweens.add({ targets: r, fillAlpha: 0.22, duration: dur / 2, yoyo: true, ease: 'Sine.easeInOut' });
    this.scene.time.delayedCall(dur, () => {
      r.destroy();
      then();
    });
  }

  /** Dotted horizontal line (tape band warning) for `ms`. */
  dottedLine(y: number, ms: number, color: number = PALETTE.telegraphCoral, alpha = 0.45): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics().setDepth(DEPTH.ENEMY - 2);
    g.fillStyle(color, alpha);
    for (let x = 2; x < GAME_W; x += 8) g.fillRect(x, Math.round(y) - 1, 4, 2);
    this.scene.time.delayedCall(this.lineMs(ms), () => g.destroy());
    return g;
  }

  /** Cream outline marking where a gap will be (earworm). */
  gapOutline(x: number, y: number, w: number, ms: number): void {
    const r = this.scene.add.rectangle(x + w / 2, y, w, 10).setStrokeStyle(1, PALETTE.cream, 0.6).setDepth(DEPTH.ENEMY - 2);
    this.scene.time.delayedCall(this.lineMs(ms), () => r.destroy());
  }

  /**
   * Growing coral glow at a point (or following a target) for `ms`. Enemy glows sit just above the
   * enemies; boss glows pass DEPTH.BOSS + 3 so the boss body never hides its own warning (Boss.glow).
   */
  glow(target: { x: number; y: number }, ms: number, scale = 1, color: number = PALETTE.telegraphCoral, depth: number = DEPTH.ENEMY + 1): Phaser.GameObjects.Image {
    const dur = Math.max(LIMITS.TELEGRAPH_MIN_MS, ms);
    const g = this.scene.add.image(target.x, target.y, 'fx_glint').setDepth(depth).setBlendMode(Phaser.BlendModes.ADD).setTint(color).setScale(0.3 * scale).setAlpha(0.15);
    // following inside the tween: tweens die with the scene, so nothing outlives a restart
    this.scene.tweens.add({ targets: g, scale: scale, alpha: 0.8, duration: dur, ease: 'Sine.easeIn', onUpdate: () => g.setPosition(target.x, target.y), onComplete: () => g.destroy() });
    return g;
  }
}

/** Sweeping tape band (tape_tangle P2): telegraph 1 s, sweep 0.6 s, stay 0.8 s, retract 0.4 s. Contact = hit. */
export class SweepBand {
  readonly img: Phaser.GameObjects.Rectangle;
  t = 0;
  y: number;
  done = false;
  private fromLeft: boolean;
  constructor(scene: Phaser.Scene, bullets: BulletSystem, y: number, fromLeft: boolean, telegraphMs = LIMITS.LINE_TELEGRAPH_MS) {
    this.y = y;
    this.fromLeft = fromLeft;
    bullets.dottedLine(y, telegraphMs);
    this.t = -bullets.lineMs(telegraphMs) / 1000;
    this.img = scene.add.rectangle(fromLeft ? 0 : GAME_W, y, 0, 6, PALETTE.roseStatic, 1).setOrigin(fromLeft ? 0 : 1, 0.5).setDepth(DEPTH.ENEMY_BULLET).setStrokeStyle(1, PALETTE.ink);
  }
  /** Current covered extent [x0, x1] or null when harmless. */
  extent(): [number, number] | null {
    if (this.t < 0 || this.done) return null;
    const w = this.img.width;
    if (w < 2) return null;
    return this.fromLeft ? [0, w] : [GAME_W - w, GAME_W];
  }
  update(dt: number): void {
    this.t += dt;
    const t = this.t;
    let w = 0;
    if (t < 0) w = 0;
    else if (t < 0.6) w = (t / 0.6) * GAME_W;
    else if (t < 1.4) w = GAME_W;
    else if (t < 1.8) w = (1 - (t - 1.4) / 0.4) * GAME_W;
    else {
      this.done = true;
      this.img.destroy();
      return;
    }
    this.img.width = w;
  }
  touches(x: number, y: number, r: number): boolean {
    const e = this.extent();
    if (!e) return false;
    return Math.abs(y - this.y) <= 3 + r && x >= e[0] - r && x <= e[1] + r;
  }
  destroy(): void {
    if (!this.done) this.img.destroy();
    this.done = true;
  }
}
