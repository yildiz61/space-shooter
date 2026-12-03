import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W, LIMITS } from '../config';

export type PickupKind = 'star' | 'weapon' | 'heart';

export interface Pickup {
  kind: PickupKind;
  img: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text | null;
  vx: number;
  vy: number;
  t: number;
  /** Star value (stars) or weapon id (weapon). */
  value: number;
  weaponId: string;
  magnetized: boolean;
  alive: boolean;
  /** Weapon emblems bob and bounce off the side walls a couple of times before drifting off. */
  bounces: number;
}

export interface PickupHooks {
  onCollect: (p: Pickup) => void;
}

/**
 * Stars, weapon emblems and hearts. Stars burst out gently, then drift down and are pulled to the
 * ship by a magnet radius; emblems float lazily so there is always time to decide whether to grab them.
 */
export class PickupManager {
  readonly list: Pickup[] = [];
  private scene: Phaser.Scene;
  private hooks: PickupHooks;
  /** Magnet/pickup radii are provided by the player stats each frame. */
  magnetRadius = 56;
  pickupRadius = 14;
  /** Everything on screen flies to the ship (e.g. after a boss or with a perk). */
  vacuum = false;

  constructor(scene: Phaser.Scene, hooks: PickupHooks) {
    this.scene = scene;
    this.hooks = hooks;
  }

  private starCount(): number {
    let c = 0;
    for (const p of this.list) if (p.kind === 'star' && p.alive) c++;
    return c;
  }

  /** Spawns `value` worth of stars as a few pickups (bigger stars carry more value). */
  dropStars(x: number, y: number, value: number, tex: { small: string; big: string }): void {
    let remaining = Math.max(1, Math.round(value));
    const pieces = Math.min(remaining, 6);
    for (let i = 0; i < pieces && remaining > 0; i++) {
      const v = i === pieces - 1 ? remaining : Math.max(1, Math.floor(remaining / (pieces - i)));
      remaining -= v;
      if (this.starCount() >= LIMITS.MAX_STARS) {
        // Merge value into an existing star instead of cluttering the screen.
        const s = this.list.find((p) => p.kind === 'star' && p.alive);
        if (s) s.value += v;
        continue;
      }
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 50;
      const img = this.scene.add.image(x, y, v >= 5 ? tex.big : tex.small).setDepth(DEPTH.PICKUP).setBlendMode(Phaser.BlendModes.ADD);
      this.list.push({ kind: 'star', img, label: null, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, t: 0, value: v, weaponId: '', magnetized: false, alive: true, bounces: 0 });
    }
  }

  dropWeapon(x: number, y: number, weaponId: string, texture: string, letter: string, labelStyle: Phaser.Types.GameObjects.Text.TextStyle): void {
    const img = this.scene.add.image(x, y, texture).setDepth(DEPTH.PICKUP + 1);
    const label = this.scene.add.text(x, y, letter, labelStyle).setOrigin(0.5).setDepth(DEPTH.PICKUP + 2);
    this.list.push({ kind: 'weapon', img, label, vx: x < GAME_W / 2 ? 40 : -40, vy: -60, t: 0, value: 0, weaponId, magnetized: false, alive: true, bounces: 3 });
  }

  dropHeart(x: number, y: number, texture: string): void {
    const img = this.scene.add.image(x, y, texture).setDepth(DEPTH.PICKUP + 1);
    this.list.push({ kind: 'heart', img, label: null, vx: 0, vy: 20, t: 0, value: 1, weaponId: '', magnetized: false, alive: true, bounces: 0 });
  }

  update(dt: number, ship: { x: number; y: number; alive: boolean }): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (!p.alive) {
        this.list.splice(i, 1);
        continue;
      }
      p.t += dt;
      const img = p.img;
      const dx = ship.x - img.x;
      const dy = ship.y - img.y;
      const dist = Math.hypot(dx, dy);

      if (ship.alive && (p.magnetized || this.vacuum || (p.kind === 'star' && p.t > 0.25 && dist < this.magnetRadius))) {
        p.magnetized = true;
        const pull = 380 + Math.min(p.t, 2) * 120;
        img.x += (dx / (dist || 1)) * pull * dt;
        img.y += (dy / (dist || 1)) * pull * dt;
      } else if (p.kind === 'star') {
        // Burst out, slow down, then drift down like falling snow.
        p.vx *= Math.pow(0.12, dt);
        p.vy = p.vy * Math.pow(0.12, dt) + 46 * dt * 2.2;
        p.vy = Math.min(p.vy, 70);
        img.x += p.vx * dt;
        img.y += p.vy * dt;
        img.rotation += dt * 1.5;
      } else if (p.kind === 'weapon') {
        // Lazy float: hops up, then drifts down slowly, bouncing off the side walls.
        p.vy = Math.min(p.vy + 70 * dt, 38);
        img.x += p.vx * dt;
        img.y += p.vy * dt;
        if ((img.x < 16 && p.vx < 0) || (img.x > GAME_W - 16 && p.vx > 0)) {
          if (p.bounces-- > 0) p.vx = -p.vx;
        }
        img.setScale(1 + Math.sin(p.t * 5) * 0.06);
      } else {
        img.y += p.vy * dt;
        img.setScale(1 + Math.sin(p.t * 6) * 0.08);
      }
      if (p.label) p.label.setPosition(img.x, img.y);

      if (ship.alive && dist < this.pickupRadius + (p.kind === 'star' ? 4 : 10)) {
        this.collect(p);
        continue;
      }
      if (img.y > GAME_H + 30 || img.x < -40 || img.x > GAME_W + 40) this.kill(p);
    }
  }

  private collect(p: Pickup): void {
    this.hooks.onCollect(p);
    this.kill(p);
  }

  kill(p: Pickup): void {
    if (!p.alive) return;
    p.alive = false;
    p.img.destroy();
    p.label?.destroy();
  }

  clear(): void {
    for (const p of this.list) this.kill(p);
    this.list.length = 0;
  }
}
