import type Phaser from 'phaser';
import type { ProjectilePool } from './Projectiles';
import type { Enemy, EnemyManager } from './Enemies';
import type { BossController } from './Boss';

const overlap = (ax: number, ay: number, ar: number, bx: number, by: number, br: number) => {
  const dx = ax - bx;
  const dy = ay - by;
  const r = ar + br;
  return dx * dx + dy * dy <= r * r;
};

export interface HitCallbacks {
  onEnemyHit: (e: Enemy, dmg: number, x: number, y: number) => void;
  onBossHit: (b: BossController, dmg: number, x: number, y: number) => void;
}

/** Player shots vs enemies and boss. Piercing shots remember what they already hit. */
export function resolvePlayerShots(shots: ProjectilePool, enemies: EnemyManager, boss: BossController | null, cb: HitCallbacks): void {
  shots.forEach((img, d) => {
    for (const e of enemies.list) {
      if (!e.alive) continue;
      if (!overlap(img.x, img.y, d.radius, e.img.x, e.img.y, e.def.radius)) continue;
      if (d.hitIds) {
        if (d.hitIds.has(e.id)) continue;
        d.hitIds.add(e.id);
      }
      cb.onEnemyHit(e, d.damage, img.x, img.y);
      if (d.pierce > 0) {
        d.pierce--;
      } else {
        shots.kill(img);
        return;
      }
    }
    if (boss && boss.alive && overlap(img.x, img.y, d.radius, boss.x, boss.y, boss.def.radius)) {
      if (d.hitIds) {
        if (d.hitIds.has(-1)) return;
        d.hitIds.add(-1);
      }
      cb.onBossHit(boss, d.damage, img.x, img.y);
      shots.kill(img);
    }
  });
}

/** Returns the first enemy bullet touching the player's hitbox (or null). */
export function playerHitByBullet(shots: ProjectilePool, px: number, py: number, pr: number): Phaser.GameObjects.Image | null {
  let hit: Phaser.GameObjects.Image | null = null;
  shots.forEach((img, d) => {
    if (hit) return;
    if (overlap(img.x, img.y, d.radius * 0.8, px, py, pr)) hit = img;
  });
  return hit;
}

/** Returns an enemy body touching the player (or null). Body contact is forgiving (60% radius). */
export function playerHitByEnemy(enemies: EnemyManager, px: number, py: number, pr: number): Enemy | null {
  for (const e of enemies.list) {
    if (e.alive && overlap(e.img.x, e.img.y, e.def.radius * 0.6, px, py, pr)) return e;
  }
  return null;
}

export function playerHitByBoss(boss: BossController | null, px: number, py: number, pr: number): boolean {
  return !!boss && boss.alive && overlap(boss.x, boss.y, boss.def.radius * 0.7, px, py, pr);
}
