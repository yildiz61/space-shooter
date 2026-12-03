import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W, LIMITS } from '../config';
import type { BulletShape, EnemyDef, FireSpec } from '../data/types';
import type { ProjectilePool } from './Projectiles';
import { audio } from '../audio/AudioDirector';

export interface Enemy {
  id: number;
  def: EnemyDef;
  img: Phaser.GameObjects.Image;
  hp: number;
  maxHp: number;
  t: number;
  x0: number;
  y0: number;
  dir: 1 | -1;
  fireT: number;
  volleys: number;
  teleMs: number;
  glint: Phaser.GameObjects.Image | null;
  state: number;
  stateT: number;
  vx: number;
  vy: number;
  flash: number;
  alive: boolean;
  /** True once the enemy has been fully on screen (culling only after that). */
  entered: boolean;
}

export const BULLET_TEX: Record<BulletShape, string> = {
  orb: 'eb_orb',
  petal: 'eb_petal',
  ring: 'eb_ring',
  big: 'eb_big',
};
export const BULLET_RADIUS: Record<BulletShape, number> = { orb: 3, petal: 3, ring: 4, big: 6 };

export interface EnemyHooks {
  /** Called when an enemy is defeated by the player. */
  onDefeat: (e: Enemy) => void;
  /** Current player position (for aiming). */
  playerPos: () => { x: number; y: number };
}

let nextId = 1;

/**
 * Owns all regular enemies: data-driven movement + telegraphed fire patterns.
 * Every volley is preceded by a visible "glint" so players can always read what is coming.
 */
export class EnemyManager {
  readonly list: Enemy[] = [];
  private scene: Phaser.Scene;
  private shots: ProjectilePool;
  private hooks: EnemyHooks;
  /** Global fire multiplier (stage pacing / difficulty). */
  fireRateMul = 1;

  constructor(scene: Phaser.Scene, shots: ProjectilePool, hooks: EnemyHooks) {
    this.scene = scene;
    this.shots = shots;
    this.hooks = hooks;
  }

  get count(): number {
    return this.list.length;
  }

  spawn(def: EnemyDef, x: number, y: number, dir: 1 | -1 = 1): Enemy | null {
    if (this.list.length >= LIMITS.MAX_ENEMIES) return null;
    const img = this.scene.add.image(x, y, def.texture).setDepth(DEPTH.ENEMY);
    const e: Enemy = {
      id: nextId++,
      def,
      img,
      hp: def.hp,
      maxHp: def.hp,
      t: 0,
      x0: x,
      y0: y,
      dir,
      fireT: def.fire ? def.fire.delay : Infinity,
      volleys: 0,
      teleMs: 0,
      glint: null,
      state: 0,
      stateT: 0,
      vx: 0,
      vy: 0,
      flash: 0,
      alive: true,
      entered: false,
    };
    if (def.move.kind === 'cross') img.setFlipX(dir < 0);
    this.list.push(e);
    return e;
  }

  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (!e.alive) {
        this.list.splice(i, 1);
        continue;
      }
      e.t += dt;
      e.stateT += dt;
      this.move(e, dt);
      if (e.def.spin) e.img.rotation += e.def.spin * dt;
      if (e.flash > 0) {
        e.flash -= dt;
        if (e.flash <= 0) e.img.clearTint();
      }
      const { x, y } = e.img;
      if (!e.entered && x > 8 && x < GAME_W - 8 && y > 8 && y < GAME_H - 8) e.entered = true;
      if (e.entered && (y > GAME_H + 40 || y < -70 || x < -50 || x > GAME_W + 50)) {
        this.remove(e);
        continue;
      }
      if (!e.entered && e.t > 12) {
        this.remove(e);
        continue;
      }
      if (e.def.fire) this.updateFire(e, e.def.fire, dt);
    }
  }

  private move(e: Enemy, dt: number): void {
    const m = e.def.move;
    const img = e.img;
    switch (m.kind) {
      case 'drift':
        img.y += m.speed * dt;
        break;
      case 'sine':
        img.y += m.speed * dt;
        img.x = e.x0 + Math.sin(e.t * m.freq * Math.PI * 2) * m.amp * e.dir;
        break;
      case 'swoop': {
        const k = Math.min(1, e.t * m.curve);
        img.x += e.dir * m.speed * 0.85 * k * dt;
        img.y += m.speed * (1 - 0.75 * k) * dt;
        img.rotation = -e.dir * k * 0.5;
        break;
      }
      case 'hover':
        if (e.state === 0) {
          img.y += m.enterSpeed * dt;
          if (img.y >= m.stopY) {
            e.state = 1;
            e.stateT = 0;
          }
        } else if (e.state === 1) {
          img.y = m.stopY + Math.sin(e.stateT * 2) * 3;
          if (e.stateT >= m.hold) {
            e.state = 2;
            e.stateT = 0;
          }
        } else {
          const k = Math.min(1, e.stateT);
          img.y += (m.exitUp ? -1 : 1) * m.exitSpeed * k * dt;
        }
        break;
      case 'dive':
        if (e.state === 0) {
          img.y += m.enterSpeed * dt;
          if (img.y >= m.stopY) {
            e.state = 1;
            e.stateT = 0;
            this.showGlint(e, m.wait * 1000);
          }
        } else if (e.state === 1) {
          img.y = m.stopY + Math.sin(e.stateT * 10) * 1.2;
          if (e.stateT >= m.wait) {
            const p = this.hooks.playerPos();
            const a = Math.atan2(p.y - img.y, p.x - img.x);
            e.vx = Math.cos(a) * m.diveSpeed;
            e.vy = Math.max(40, Math.sin(a) * m.diveSpeed);
            e.state = 2;
            this.hideGlint(e);
          }
        } else {
          img.x += e.vx * dt;
          img.y += e.vy * dt;
          img.rotation = Math.atan2(e.vy, e.vx) - Math.PI / 2;
        }
        break;
      case 'orbit': {
        const cx = e.x0;
        const cy = e.y0 + m.speed * e.t;
        const a = e.t * m.angSpeed * e.dir;
        img.x = cx + Math.cos(a) * m.radius;
        img.y = cy + Math.sin(a) * m.radius * 0.6;
        break;
      }
      case 'zigzag': {
        img.y += m.speed * dt;
        const ph = (e.t / m.period) % 1;
        const tri = ph < 0.5 ? ph * 4 - 1 : 3 - ph * 4;
        img.x = e.x0 + tri * m.width * 0.5 * e.dir;
        break;
      }
      case 'cross':
        img.x += e.dir * m.speed * dt;
        img.y = e.y0 + Math.sin(e.t * 2.2) * m.wobble;
        break;
    }
  }

  private updateFire(e: Enemy, f: FireSpec, dt: number): void {
    if (f.volleys !== undefined && e.volleys >= f.volleys) return;
    // Only shoot while comfortably on screen and not right on top of the player.
    const onScreen = e.img.y > 16 && e.img.y < GAME_H * 0.72 && e.img.x > 8 && e.img.x < GAME_W - 8;
    e.fireT -= dt * this.fireRateMul;
    const tele = Math.max(LIMITS.TELEGRAPH_MIN_MS, f.telegraph ?? LIMITS.TELEGRAPH_MIN_MS) / 1000;
    if (onScreen && e.fireT <= tele && !e.glint) {
      this.showGlint(e, tele * 1000);
      if (e.img.y < GAME_H * 0.6) audio.sfx('telegraph');
    }
    if (e.fireT <= 0) {
      e.fireT = f.interval;
      this.hideGlint(e);
      if (!onScreen) return;
      const p = this.hooks.playerPos();
      if (Phaser.Math.Distance.Between(e.img.x, e.img.y, p.x, p.y) < LIMITS.MIN_FIRE_DISTANCE) return;
      e.volleys++;
      firePattern(this.shots, e.img.x, e.img.y + 4, f, p);
    }
  }

  private showGlint(e: Enemy, ms: number): void {
    this.hideGlint(e);
    const g = this.scene.add.image(e.img.x, e.img.y, 'fx_glint').setDepth(DEPTH.ENEMY + 1).setBlendMode(Phaser.BlendModes.ADD).setScale(0.2).setAlpha(0.2);
    e.glint = g;
    this.scene.tweens.add({ targets: g, scale: 1, alpha: 0.9, duration: ms, ease: 'Sine.easeIn' });
  }

  private hideGlint(e: Enemy): void {
    if (e.glint) {
      this.scene.tweens.killTweensOf(e.glint);
      e.glint.destroy();
      e.glint = null;
    }
  }

  /** Keeps glints glued to their enemies (called after update). */
  syncGlints(): void {
    for (const e of this.list) if (e.glint) e.glint.setPosition(e.img.x, e.img.y);
  }

  /** Applies damage; returns true if the enemy was defeated. */
  damage(e: Enemy, amount: number): boolean {
    if (!e.alive) return false;
    e.hp -= amount;
    e.flash = 0.06;
    e.img.setTint(0xfff3d6).setTintMode(Phaser.TintModes.FILL);
    if (e.hp <= 0) {
      this.hooks.onDefeat(e);
      this.remove(e);
      return true;
    }
    return false;
  }

  remove(e: Enemy): void {
    if (!e.alive) return;
    e.alive = false;
    this.hideGlint(e);
    e.img.destroy();
  }

  clear(): void {
    for (const e of this.list) this.remove(e);
    this.list.length = 0;
  }
}

/** Shared bullet emission, also used by bosses. Speeds are clamped to the calm-design cap. */
export function firePattern(shots: ProjectilePool, x: number, y: number, f: FireSpec, target: { x: number; y: number }, angleOffsetDeg = 0): void {
  const shape: BulletShape = f.bullet ?? 'orb';
  const speed = Math.min(f.speed, LIMITS.ENEMY_BULLET_SPEED_MAX);
  const aim = Math.atan2(target.y - y, target.x - x);
  const emit = (a: number, sp = speed) => {
    shots.spawn(BULLET_TEX[shape], x, y, {
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      radius: BULLET_RADIUS[shape],
      life: 9,
      orient: shape === 'petal',
    });
  };
  const off = Phaser.Math.DegToRad(angleOffsetDeg);
  switch (f.pattern) {
    case 'aimed':
      emit(aim + off);
      break;
    case 'down':
      emit(Math.PI / 2 + off);
      break;
    case 'spread': {
      const arc = Phaser.Math.DegToRad(f.arc ?? 40);
      const n = Math.max(1, f.count);
      for (let i = 0; i < n; i++) emit(aim + off + (n === 1 ? 0 : -arc / 2 + (arc * i) / (n - 1)));
      break;
    }
    case 'ring': {
      const n = Math.max(3, f.count);
      for (let i = 0; i < n; i++) emit(off + (Math.PI * 2 * i) / n + Math.PI / 2);
      break;
    }
    case 'burst': {
      // A short stream of aimed bullets with decreasing speed so they arrive as a readable line.
      const n = Math.max(1, f.count);
      for (let i = 0; i < n; i++) emit(aim + off, speed * (1 - i * 0.12));
      break;
    }
  }
}
