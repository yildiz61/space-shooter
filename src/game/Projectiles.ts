import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W, LIMITS } from '../config';
import { Pool } from '../core/pool';

/** Per-projectile state, stored on the Image via a side table to keep Images plain. */
export interface ShotData {
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  /** Remaining pierces (0 = dies on first hit). */
  pierce: number;
  /** Seconds alive. */
  age: number;
  /** Max lifetime (s). */
  life: number;
  /** Behaviour hooks. */
  kind: 'straight' | 'wave' | 'homing' | 'beam' | 'orbit' | 'bounce';
  /** Free parameters per kind (wave: amp/freq/baseX, homing: turn rate, orbit: angle/dist...). */
  p0: number;
  p1: number;
  p2: number;
  /** Enemies already hit (for piercing shots). */
  hitIds: Set<number> | null;
  /** Acceleration along velocity (px/s²), enemy bullets only. */
  accel: number;
  /** Rotate sprite to face velocity. */
  orient: boolean;
  /** Grazed already (enemy bullets) — reserved for star-graze mechanics. */
  grazed: boolean;
}

const fresh = (): ShotData => ({
  vx: 0, vy: 0, radius: 3, damage: 1, pierce: 0, age: 0, life: 4, kind: 'straight', p0: 0, p1: 0, p2: 0,
  hitIds: null, accel: 0, orient: false, grazed: false,
});

export class ProjectilePool {
  readonly pool: Pool<Phaser.GameObjects.Image>;
  readonly data = new WeakMap<Phaser.GameObjects.Image, ShotData>();
  private scene: Phaser.Scene;
  private margin = 24;

  constructor(scene: Phaser.Scene, capacity: number, depth: number, blend: Phaser.BlendModes = Phaser.BlendModes.NORMAL) {
    this.scene = scene;
    this.pool = new Pool(capacity, () => {
      const img = scene.add.image(-100, -100, '__DEFAULT').setDepth(depth).setBlendMode(blend);
      img.setActive(false).setVisible(false);
      this.data.set(img, fresh());
      return img;
    });
  }

  spawn(texture: string, x: number, y: number, init: Partial<ShotData>): Phaser.GameObjects.Image | null {
    const img = this.pool.obtain();
    if (!img) return null;
    img.setTexture(texture).setPosition(x, y).setRotation(0).setScale(1).setAlpha(1).clearTint();
    const d = this.data.get(img)!;
    Object.assign(d, fresh(), init);
    if (d.pierce > 0) d.hitIds = new Set();
    if (d.orient) img.setRotation(Math.atan2(d.vy, d.vx) + Math.PI / 2);
    return img;
  }

  get(img: Phaser.GameObjects.Image): ShotData {
    return this.data.get(img)!;
  }

  kill(img: Phaser.GameObjects.Image): void {
    this.pool.release(img);
  }

  clear(): void {
    this.pool.releaseAll();
  }

  get count(): number {
    return this.pool.activeCount;
  }

  forEach(fn: (img: Phaser.GameObjects.Image, d: ShotData) => void): void {
    this.pool.forEachActive((img) => fn(img, this.data.get(img)!));
  }

  /** Integrates straight/accelerating motion and culls offscreen/expired shots. Kind-specific steering is done by owners before this. */
  integrate(dt: number): void {
    this.pool.forEachActive((img) => {
      const d = this.data.get(img)!;
      d.age += dt;
      if (d.accel !== 0) {
        const sp = Math.hypot(d.vx, d.vy) || 1;
        const ns = Math.max(10, Math.min(LIMITS.ENEMY_BULLET_SPEED_MAX, sp + d.accel * dt));
        d.vx = (d.vx / sp) * ns;
        d.vy = (d.vy / sp) * ns;
      }
      img.x += d.vx * dt;
      img.y += d.vy * dt;
      if (d.orient) img.setRotation(Math.atan2(d.vy, d.vx) + Math.PI / 2);
      const m = this.margin;
      if (d.age > d.life || img.x < -m || img.x > GAME_W + m || img.y < -m - 40 || img.y > GAME_H + m) this.pool.release(img);
    });
  }

  destroy(): void {
    this.pool.destroy();
  }

  get sceneRef(): Phaser.Scene {
    return this.scene;
  }
}

export function makePlayerShots(scene: Phaser.Scene): ProjectilePool {
  return new ProjectilePool(scene, LIMITS.MAX_PLAYER_BULLETS, DEPTH.PLAYER_BULLET, Phaser.BlendModes.ADD);
}

export function makeEnemyShots(scene: Phaser.Scene): ProjectilePool {
  return new ProjectilePool(scene, LIMITS.MAX_ENEMY_BULLETS, DEPTH.ENEMY_BULLET);
}
