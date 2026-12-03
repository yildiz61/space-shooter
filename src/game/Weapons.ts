import Phaser from 'phaser';
import { GAME_W } from '../config';
import type { WeaponDef } from '../data/types';
import type { ProjectilePool } from './Projectiles';
import { audio } from '../audio/AudioDirector';

export interface ShotModifiers {
  damageMul: number;
  fireRateMul: number; // >1 = faster
  extraPierce: number;
  speedMul: number;
}

export interface Target {
  x: number;
  y: number;
}

/**
 * Turns the current weapon + level into projectiles. Patterns are deliberately calm:
 * few, readable, warm-colored shots; power grows through damage and shape, not screen clutter.
 */
export class WeaponSystem {
  private cooldown = 0;
  private shotCounter = 0;
  private shots: ProjectilePool;
  private targets: () => Target[];

  constructor(shots: ProjectilePool, targets: () => Target[]) {
    this.shots = shots;
    this.targets = targets;
  }

  reset(): void {
    this.cooldown = 0;
  }

  /** Call every frame while the trigger is held; fires when the cooldown allows. */
  tryFire(dtMs: number, x: number, y: number, def: WeaponDef, level: number, mods: ShotModifiers): boolean {
    this.cooldown -= dtMs;
    if (this.cooldown > 0) return false;
    const L = def.levels[Phaser.Math.Clamp(level, 1, 3) - 1];
    this.cooldown = L.cooldown / Math.max(0.2, mods.fireRateMul);
    this.shotCounter++;
    const dmg = L.damage * mods.damageMul;
    const sp = L.speed * mods.speedMul;
    const pierce = L.pierce + mods.extraPierce;
    const tex = def.texture;
    switch (def.pattern) {
      case 'twin': {
        const n = L.count;
        for (let i = 0; i < n; i++) {
          const ox = (i - (n - 1) / 2) * L.spread;
          this.shots.spawn(tex, x + ox, y - 8, { vy: -sp, damage: dmg, pierce, radius: 4, life: 2 });
        }
        break;
      }
      case 'spread': {
        const n = L.count;
        const arc = Phaser.Math.DegToRad(L.spread);
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (n === 1 ? 0 : -arc / 2 + (arc * i) / (n - 1));
          this.shots.spawn(tex, x, y - 8, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, damage: dmg, pierce, radius: 4, life: 1.6, orient: true });
        }
        break;
      }
      case 'beam': {
        // A beam is a rapid stream of long piercing segments: reads as a continuous ray, collides cheaply.
        const n = L.count;
        for (let i = 0; i < n; i++) {
          const ox = (i - (n - 1) / 2) * L.spread;
          this.shots.spawn(tex, x + ox, y - 14, { vy: -sp, damage: dmg, pierce: pierce + 99, radius: 5, life: 1.2 });
        }
        break;
      }
      case 'homing': {
        const n = L.count;
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (i - (n - 1) / 2) * Phaser.Math.DegToRad(L.spread);
          this.shots.spawn(tex, x + (i - (n - 1) / 2) * 6, y - 6, {
            kind: 'homing', vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, damage: dmg, pierce, radius: 4, life: 2.6, orient: true,
            p0: 5.5, // turn rate (rad/s)
          });
        }
        break;
      }
      case 'wave': {
        const n = Math.max(1, L.count);
        for (let i = 0; i < n; i++) {
          const sign = i % 2 === 0 ? 1 : -1;
          this.shots.spawn(tex, x, y - 8, {
            kind: 'wave', vy: -sp, damage: dmg, pierce, radius: 5, life: 2,
            p0: L.spread * (1 + Math.floor(i / 2) * 0.6), // amplitude px
            p1: 11, // angular frequency
            p2: x * sign, // base x (sign encodes phase)
          });
        }
        break;
      }
      case 'bounce': {
        const n = L.count;
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (i - (n - 1) / 2) * Phaser.Math.DegToRad(L.spread);
          this.shots.spawn(tex, x, y - 8, { kind: 'bounce', vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, damage: dmg, pierce, radius: 4, life: 2.4, p0: 2 });
        }
        break;
      }
      case 'orbit': {
        // Petals that loop around the ship once before flying forward.
        const n = L.count;
        for (let i = 0; i < n; i++) {
          this.shots.spawn(tex, x, y, {
            kind: 'orbit', vy: -sp, damage: dmg, pierce: pierce + 1, radius: 5, life: 2.4,
            p0: (Math.PI * 2 * i) / n + this.shotCounter * 0.7, p1: L.spread, p2: 0,
          });
        }
        break;
      }
    }
    audio.sfx('shot', { pitch: this.shotCounter });
    return true;
  }

  /** Kind-specific steering for player shots; run before ProjectilePool.integrate. */
  steer(dt: number, ship: { x: number; y: number }): void {
    let targets: Target[] | null = null;
    this.shots.forEach((img, d) => {
      switch (d.kind) {
        case 'wave': {
          const base = Math.abs(d.p2);
          const sign = d.p2 >= 0 ? 1 : -1;
          const nx = base + Math.sin(d.age * d.p1) * d.p0 * sign;
          d.vx = (nx - img.x) / Math.max(dt, 1e-4);
          break;
        }
        case 'homing': {
          if (d.age < 0.12) break;
          targets ??= this.targets();
          let best: Target | null = null;
          let bestD = 1e9;
          for (const t of targets) {
            const dd = (t.x - img.x) ** 2 + (t.y - img.y) ** 2;
            if (t.y < img.y + 30 && dd < bestD) {
              bestD = dd;
              best = t;
            }
          }
          if (best) {
            const sp = Math.hypot(d.vx, d.vy);
            const cur = Math.atan2(d.vy, d.vx);
            const want = Math.atan2(best.y - img.y, best.x - img.x);
            const diff = Phaser.Math.Angle.Wrap(want - cur);
            const na = cur + Phaser.Math.Clamp(diff, -d.p0 * dt, d.p0 * dt);
            d.vx = Math.cos(na) * sp;
            d.vy = Math.sin(na) * sp;
          }
          break;
        }
        case 'bounce':
          if ((img.x < 6 && d.vx < 0) || (img.x > GAME_W - 6 && d.vx > 0)) {
            if (d.p0 > 0) {
              d.vx = -d.vx;
              d.p0--;
            }
          }
          break;
        case 'orbit': {
          // First 0.45 s: circle around the ship, then launch upward.
          if (d.age < 0.45) {
            const a = d.p0 + d.age * 14;
            const r = d.p1;
            img.x = ship.x + Math.cos(a) * r;
            img.y = ship.y + Math.sin(a) * r - d.age * 20;
            d.vx = 0;
            d.vy = 0;
            d.p2 = 1;
          } else if (d.p2 === 1) {
            d.vy = -380;
            d.vx = 0;
            d.p2 = 2;
          }
          break;
        }
        default:
          break;
      }
    });
  }
}
