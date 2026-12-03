import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W, LIMITS } from '../config';
import type { EnemyDef, FireSpec } from '../data/types';
import type { BulletSystem } from './Bullets';
import { ENEMY_FRAMES } from '../gfx/gameTextures';
import { reducedMotion, settings } from '../core/settings';
import { TUNING } from '../tuning';
import { audio } from '../audio/AudioDirector';
import type { Rng } from '../core/rng';

/** A segmented group (crinkle): +1 star when every segment has been calmed. */
interface Group {
  id: number;
  left: number;
  calmed: number;
  total: number;
  bonusStars: number;
}

export interface Enemy {
  id: number;
  def: EnemyDef;
  spr: Phaser.GameObjects.Sprite;
  hp: number;
  maxHp: number;
  /** Seconds since spawn (movement clock, slowed while drowsy). */
  t: number;
  /** Seconds fully on screen (fire lock for the first 0.8 s). */
  onScreenT: number;
  x0: number;
  y0: number;
  dir: 1 | -1;
  state: number;
  stateT: number;
  alive: boolean;
  entered: boolean;
  /** Whether this individual fires at all (chance / stage gate / tail-only). */
  canFire: boolean;
  fireT: number;
  volleys: number;
  /** Remaining telegraph seconds (−1 = none). */
  teleT: number;
  spiralLeft: number;
  spiralStep: number;
  spiralAngle: number;
  drowsyT: number;
  tintT: number;
  lastTintAt: number;
  group: Group | null;
  /** Calm animation running (no collisions). */
  calming: boolean;
}

export interface EnemyHooks {
  onCalmed: (e: Enemy, groupBonusStars: number) => void;
  playerPos: () => { x: number; y: number };
}

let nextId = 1;
let nextGroup = 1;

/**
 * The Static: data-driven movement + telegraphed fire. Calm rules enforced here:
 * ≤ 12 enemies (6 with a boss), ≤ 3 firing types at once, telegraph ≥ 0.6 s, no fire during the
 * first 0.8 s on screen or below y 480, aimed shots only from ≥ 110 px, ≥ 4 s quiet per 30 s.
 */
export class EnemyManager {
  readonly list: Enemy[] = [];
  private scene: Phaser.Scene;
  private bullets: BulletSystem;
  private hooks: EnemyHooks;
  private rng: Rng;
  /** Difficulty multipliers (fire rate, telegraph length). */
  fireRateMul = 1;
  telegraphMul = 1;
  stageIndex = 0;
  bossPresent = false;
  /** Quiet-time bookkeeping (seconds). */
  private clock = 0;
  private quietUntil = 0;
  private lastQuietEnd = 0;
  private boilT = 0;

  constructor(scene: Phaser.Scene, bullets: BulletSystem, hooks: EnemyHooks, rng: Rng) {
    this.scene = scene;
    this.bullets = bullets;
    this.hooks = hooks;
    this.rng = rng;
  }

  get count(): number {
    return this.list.filter((e) => e.alive && !e.calming).length;
  }

  get cap(): number {
    return this.bossPresent ? LIMITS.MAX_ENEMIES_WITH_BOSS : LIMITS.MAX_ENEMIES;
  }

  /** Sum of bullet budgets of live enemies (the director keeps this ≤ the wave budget). */
  get budgetInUse(): number {
    let b = 0;
    for (const e of this.list) if (e.alive && !e.calming && e.canFire) b += e.def.budget;
    return b;
  }

  /** Spawns one enemy (or a whole segmented group). Returns false if the screen is full. */
  spawn(def: EnemyDef, x: number, y: number, dir: 1 | -1 = 1): boolean {
    const segs = def.segments ?? 1;
    if (this.count + segs > this.cap) return false;
    const group: Group | null = segs > 1 ? { id: nextGroup++, left: segs, calmed: 0, total: segs, bonusStars: def.starDrop ?? 0 } : null;
    const speed = 'speed' in def.move ? def.move.speed : 40;
    const delay = segs > 1 ? (def.segmentGap ?? 10) / Math.max(10, speed) : 0;
    for (let k = 0; k < segs; k++) {
      const isTail = k === segs - 1;
      const tex = segs > 1 && k > 0 ? `${def.texture}_seg` : def.texture;
      const e = this.make(def, tex, x, y, dir, group);
      // followers run the same deterministic path, started later → they trace the head's path
      e.t = -k * delay;
      e.spr.setVisible(k === 0);
      if (segs > 1) e.canFire = isTail && e.canFire;
      this.list.push(e);
    }
    return true;
  }

  private make(def: EnemyDef, texture: string, x: number, y: number, dir: 1 | -1, group: Group | null): Enemy {
    const spr = this.scene.add.sprite(x, y, texture, 0).setDepth(DEPTH.ENEMY);
    if (def.move.kind === 'cross') spr.setFlipX(dir < 0);
    const hp = Math.round(def.hp * (1 + TUNING.enemyHpPerStage * this.stageIndex));
    const f = def.fire;
    let canFire = !!f;
    if (f) {
      if (f.fromStage !== undefined && this.stageIndex < f.fromStage) canFire = false;
      if (f.chance !== undefined && !this.rng.chance(f.chance)) canFire = false;
    }
    return {
      id: nextId++,
      def,
      spr,
      hp,
      maxHp: hp,
      t: 0,
      onScreenT: 0,
      x0: x,
      y0: y,
      dir,
      state: 0,
      stateT: 0,
      alive: true,
      entered: false,
      canFire,
      fireT: f ? Math.max(f.delay, LIMITS.NO_FIRE_ENTRY_MS / 1000) : Infinity,
      volleys: 0,
      teleT: -1,
      spiralLeft: 0,
      spiralStep: 0,
      spiralAngle: Math.PI / 2,
      drowsyT: 0,
      tintT: 0,
      lastTintAt: -1,
      group,
      calming: false,
    };
  }

  update(dt: number): void {
    this.clock += dt;
    // quiet time: a natural 4 s gap resets the window; otherwise force one every 26 s
    if (this.bullets.clock - this.bullets.lastEmitAt >= LIMITS.QUIET_MS_PER_30S / 1000 && this.bullets.count === 0) this.lastQuietEnd = this.clock;
    if (this.clock - this.lastQuietEnd > 30 - LIMITS.QUIET_MS_PER_30S / 1000 && this.clock >= this.quietUntil) {
      this.quietUntil = this.clock + LIMITS.QUIET_MS_PER_30S / 1000;
      this.lastQuietEnd = this.quietUntil;
    }
    const boil = settings.get('boil') && !reducedMotion();
    this.boilT += dt;
    const boilFrame = ENEMY_FRAMES.boil[Math.floor(this.boilT * 4) % 3];
    const firingTypes = this.firingTypes();

    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (!e.alive) {
        this.list.splice(i, 1);
        continue;
      }
      if (e.calming) continue;
      const slow = e.drowsyT > 0 ? TUNING.lullaby.drowsyMul : 1;
      if (e.drowsyT > 0) e.drowsyT -= dt;
      e.t += dt * slow;
      if (e.t < 0) continue; // follower not yet started
      if (!e.spr.visible) e.spr.setVisible(true);
      e.stateT += dt * slow;
      this.move(e, dt * slow);
      // hit tint (cream 40 %, 60 ms)
      if (e.tintT > 0) {
        e.tintT -= dt;
        if (e.tintT <= 0) e.spr.clearTint();
      }
      const { x, y } = e.spr;
      const inside = x > 4 && x < GAME_W - 4 && y > 4 && y < GAME_H - 4;
      if (inside) {
        e.entered = true;
        e.onScreenT += dt;
      }
      if (e.entered && (y > GAME_H + 40 || y < -60 || x < -50 || x > GAME_W + 50)) {
        this.remove(e);
        continue;
      }
      if (!e.entered && e.t > 14) {
        this.remove(e);
        continue;
      }
      // frame: alert during telegraph, else boil
      e.spr.setFrame(e.teleT >= 0 ? ENEMY_FRAMES.alert : boil ? boilFrame : 0);
      if (e.canFire && e.def.fire) this.updateFire(e, e.def.fire, dt * slow, firingTypes);
    }
  }

  /** Distinct enemy types that currently may fire (first 3 on screen win). */
  private firingTypes(): Set<string> {
    const s = new Set<string>();
    for (const e of this.list) {
      if (!e.alive || e.calming || !e.canFire || e.t < 0) continue;
      if (s.size < LIMITS.MAX_FIRING_TYPES) s.add(e.def.id);
    }
    return s;
  }

  private move(e: Enemy, dt: number): void {
    const m = e.def.move;
    const s = e.spr;
    switch (m.kind) {
      case 'drift':
        s.y += m.speed * dt;
        break;
      case 'sine':
        s.y = e.y0 + m.speed * e.t;
        s.x = e.x0 + Math.sin(e.t * m.freq * Math.PI * 2) * m.amp * e.dir;
        break;
      case 'swoop': {
        // descend, then arc across the top of the screen toward the other side
        const k = Math.min(1, e.t * m.curve);
        s.x += e.dir * m.speed * 0.9 * k * dt;
        s.y += m.speed * (1 - 0.95 * k) * dt;
        if (e.t > 1.5 / m.curve) s.y -= m.speed * 0.25 * dt;
        break;
      }
      case 'hover':
        if (e.state === 0) {
          s.y += m.enterSpeed * dt;
          if (s.y >= m.stopY) {
            e.state = 1;
            e.stateT = 0;
          }
        } else if (e.state === 1) {
          s.y = m.stopY + Math.sin(e.stateT * 1.6) * 3;
          if (e.stateT >= m.hold) {
            e.state = 2;
            e.stateT = 0;
            e.canFire = false; // leaving: no more fire
          }
        } else {
          const k = Math.min(1, e.stateT);
          s.y += (m.exitUp ? -1 : 1) * m.exitSpeed * k * dt;
          if (m.exitUp && e.stateT < 0.1) this.zz(e);
        }
        break;
      case 'cross': {
        const flee = m.fleeAfter !== undefined && e.t > m.fleeAfter * (e.def.wishling ? this.wishlingLifeMul : 1);
        if (flee) {
          s.y -= 60 * dt;
          s.x += e.dir * m.speed * 0.5 * dt;
        } else {
          s.x += e.dir * m.speed * dt;
          // shy turnarounds at the walls so the wishling stays on screen until it flees
          if ((s.x > GAME_W - 18 && e.dir > 0) || (s.x < 18 && e.dir < 0)) {
            if (e.entered) {
              e.dir = (e.dir * -1) as 1 | -1;
              s.setFlipX(e.dir < 0);
            }
          }
          s.y = e.y0 + Math.sin(e.t * 2.6) * m.wobble;
        }
        break;
      }
    }
  }

  /** Wishlings linger 50 % longer with the constellation-sense perk. */
  wishlingLifeMul = 1;

  private zz(e: Enemy): void {
    if (reducedMotion()) return;
    const t = this.scene.add.text(e.spr.x + 8, e.spr.y - 8, 'z z', { fontFamily: '"VT323", monospace', fontSize: '16px', color: '#B7A3E0', resolution: 3 }).setDepth(DEPTH.FX).setAlpha(0.7);
    this.scene.tweens.add({ targets: t, y: t.y - 18, alpha: 0, duration: 1400, ease: 'Sine.easeOut', onComplete: () => t.destroy() });
  }

  private updateFire(e: Enemy, f: FireSpec, dt: number, firingTypes: Set<string>): void {
    if (f.volleys !== undefined && e.volleys >= f.volleys) return;
    const sx = e.spr.x;
    const sy = e.spr.y;
    // ongoing spiral emission
    if (e.spiralLeft > 0) {
      e.spiralLeft -= dt;
      e.spiralStep -= dt;
      if (e.spiralStep <= 0 && sy < LIMITS.NO_FIRE_BELOW_Y) {
        e.spiralStep += f.spiralEvery ?? 0.3;
        this.bullets.spiral(sx, sy, f.count, e.spiralAngle, f.speed, f.bullet ?? 'orb');
        e.spiralAngle += Phaser.Math.DegToRad(f.spiralStepDeg ?? 20);
      }
      return;
    }
    e.fireT -= dt * this.fireRateMul;
    const teleSec = (Math.max(LIMITS.TELEGRAPH_MIN_MS, f.telegraph ?? LIMITS.TELEGRAPH_MIN_MS) * this.telegraphMul) / 1000;
    const canShootNow =
      e.onScreenT >= LIMITS.NO_FIRE_ENTRY_MS / 1000 && sy > 12 && sy < LIMITS.NO_FIRE_BELOW_Y && sx > 8 && sx < GAME_W - 8 && this.clock >= this.quietUntil && firingTypes.has(e.def.id);
    if (e.teleT < 0) {
      if (e.fireT <= teleSec && canShootNow) {
        e.teleT = teleSec;
        this.bullets.glow(e.spr, teleSec * 1000, e.def.big ? 1.2 : 0.8);
      } else if (e.fireT <= 0) {
        e.fireT = 0.5; // wait for a valid moment
      }
      return;
    }
    e.teleT -= dt;
    if (e.teleT > 0) return;
    e.teleT = -1;
    e.fireT = f.interval;
    if (!canShootNow) return;
    const p = this.hooks.playerPos();
    const aim = Math.atan2(p.y - sy, p.x - sx);
    const aimed = f.pattern === 'aimed' || f.pattern === 'spread';
    if (aimed && Phaser.Math.Distance.Between(sx, sy, p.x, p.y) < LIMITS.MIN_FIRE_DISTANCE) return;
    e.volleys++;
    const shape = f.bullet ?? 'orb';
    switch (f.pattern) {
      case 'aimed':
        this.bullets.shoot(sx, sy + 4, aim, f.speed, shape);
        break;
      case 'spread':
        this.bullets.fan(sx, sy + 4, aim, f.count, (f.arc ?? 30) / 2, f.speed, shape);
        break;
      case 'ring':
        this.bullets.ringGap(sx, sy, f.count, f.speed, shape, 0, Math.PI / 2, Phaser.Math.DegToRad((f.rotateDeg ?? 0) * (e.volleys - 1)));
        break;
      case 'down':
        for (let i = 0; i < f.count; i++) {
          const ox = (i - (f.count - 1) / 2) * (f.arc ?? 12);
          this.bullets.shoot(sx + ox, sy + 6, Math.PI / 2, f.speed, shape);
        }
        break;
      case 'spiral':
        e.spiralLeft = f.spiralOn ?? 2.4;
        e.spiralStep = 0;
        e.spiralAngle = aim;
        break;
    }
  }

  /** Damage from player weapons. Returns true when the enemy was calmed by this hit. */
  damage(e: Enemy, amount: number, weaponId = ''): boolean {
    if (!e.alive || e.calming || e.t < 0) return false;
    const mul = e.def.damageMul?.[weaponId] ?? 1;
    e.hp -= amount * mul;
    const now = this.clock;
    if (now - e.lastTintAt >= LIMITS.HIT_TINT_GAP_MS / 1000) {
      e.lastTintAt = now;
      e.tintT = LIMITS.HIT_TINT_MS / 1000;
      e.spr.setTint(0x645f57).setTintMode(Phaser.TintModes.ADD); // ≈ cream × 0.4, additive
    }
    if (e.hp <= 0) {
      this.calm(e);
      return true;
    }
    return false;
  }

  /** Lullaby: damage + drowsy. */
  lullaby(e: Enemy, damage: number, drowsySec: number): void {
    if (!e.alive || e.calming) return;
    e.drowsyT = Math.max(e.drowsyT, drowsySec);
    e.teleT = -1;
    e.spiralLeft = 0;
    this.damage(e, damage);
  }

  /** "Beruhigen": eyes become arcs, lines smooth in 0.3 s, fade in 0.4 s. */
  calm(e: Enemy): void {
    if (!e.alive || e.calming) return;
    e.calming = true;
    e.spr.clearTint();
    e.spr.setFrame(ENEMY_FRAMES.calm);
    let bonus = 0;
    if (e.group) {
      e.group.calmed++;
      e.group.left--;
      if (e.group.calmed === e.group.total) bonus = e.group.bonusStars;
    }
    this.hooks.onCalmed(e, bonus);
    if (e.def.big) audio.sfx('yawn');
    const done = () => {
      e.alive = false;
      e.spr.destroy();
    };
    if (reducedMotion()) {
      this.scene.time.delayedCall(250, done);
      return;
    }
    this.scene.tweens.add({ targets: e.spr, alpha: 0, y: e.spr.y - 6, duration: 400, delay: 300, ease: 'Sine.easeIn', onComplete: done });
  }

  /** Silent removal (off-screen, stage end). */
  remove(e: Enemy): void {
    if (!e.alive) return;
    e.alive = false;
    if (e.group) e.group.left--;
    this.scene.tweens.killTweensOf(e.spr);
    e.spr.destroy();
  }

  /** Enemies that can be hit (for weapons / homing). */
  forEachHittable(fn: (e: Enemy) => void): void {
    for (const e of this.list) if (e.alive && !e.calming && e.t >= 0) fn(e);
  }

  /** Contact with the ship (60 % of the body radius). Wishlings never hurt. */
  touching(x: number, y: number, r: number): Enemy | null {
    for (const e of this.list) {
      if (!e.alive || e.calming || e.t < 0 || e.def.wishling) continue;
      const rr = e.def.radius * 0.6 + r;
      const dx = e.spr.x - x;
      const dy = e.spr.y - y;
      if (dx * dx + dy * dy <= rr * rr) return e;
    }
    return null;
  }

  /** Are any wave enemies (non-wishling) still around? */
  get anyHostile(): boolean {
    return this.list.some((e) => e.alive && !e.calming && !e.def.wishling);
  }

  /** Makes every wave enemy drift away gently (boss arrives / stage ends). */
  dismissAll(): void {
    for (const e of this.list) if (e.alive && !e.calming) {
      e.canFire = false;
      this.scene.tweens.add({ targets: e.spr, alpha: 0, duration: 600, onComplete: () => this.remove(e) });
    }
  }

  clear(): void {
    for (const e of this.list) this.remove(e);
    this.list.length = 0;
  }
}
