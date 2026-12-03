import Phaser from 'phaser';
import { DEPTH, GAME_W, LIMITS } from '../config';
import type { Bilingual, BulletShape, FireSpec } from '../data/types';
import { BULLET_RADIUS, BULLET_TEX, firePattern } from './Enemies';
import type { ProjectilePool } from './Projectiles';
import { audio } from '../audio/AudioDirector';

/**
 * Boss scripting runtime.
 *
 * A boss is a set of phases; each phase is a generator ("script") that yields wait times in seconds
 * (or yields* helper generators such as `b.moveTo`). The runtime advances scripts with the game's
 * dt, so pausing the scene pauses the boss naturally. When HP crosses a phase threshold the current
 * script is dropped, every enemy bullet on screen turns into stars, and the next phase begins after
 * a short breather.
 */
export type BossScript = (b: BossController) => Generator<number | undefined, void, unknown>;

export interface BossPhase {
  /** Phase starts when HP fraction <= this (first phase: 1). */
  at: number;
  script: BossScript;
}

export interface BossDef {
  id: string;
  name: Bilingual;
  title: Bilingual;
  mid: boolean;
  hp: number;
  texture: string;
  /** Collision radius (body). */
  radius: number;
  /** Stars dropped on defeat. */
  stars: number;
  color: number;
  /** Entry position. */
  home: { x: number; y: number };
  phases: BossPhase[];
  /** Optional per-frame visual hook (bobbing parts, glows...). */
  animate?: (b: BossController, dt: number) => void;
  /** Optional setup (extra parts/sprites) after the main sprite is created. */
  setup?: (b: BossController) => void;
}

export interface BossHooks {
  playerPos: () => { x: number; y: number };
  /** Converts all enemy bullets into stars (phase breaks). */
  bulletsToStars: () => void;
  onPhase: (index: number) => void;
  onDefeat: (b: BossController) => void;
}

export class BossController {
  readonly def: BossDef;
  readonly scene: Phaser.Scene;
  readonly img: Phaser.GameObjects.Image;
  readonly parts: Phaser.GameObjects.GameObject[] = [];
  hp: number;
  t = 0;
  phase = -1;
  alive = true;
  /** While true the boss cannot be damaged (entry, phase transitions). */
  shielded = true;
  private shots: ProjectilePool;
  private hooks: BossHooks;
  private gen: Generator<number | undefined, void, unknown> | null = null;
  private wait = 0;
  private flash = 0;
  private entering = true;
  /** Free-form per-boss state for scripts. */
  readonly mem: Record<string, number> = {};

  constructor(scene: Phaser.Scene, def: BossDef, shots: ProjectilePool, hooks: BossHooks) {
    this.scene = scene;
    this.def = def;
    this.shots = shots;
    this.hooks = hooks;
    this.hp = def.hp;
    this.img = scene.add.image(def.home.x, -80, def.texture).setDepth(DEPTH.BOSS);
    def.setup?.(this);
    // Gentle entrance.
    scene.tweens.add({
      targets: this.img,
      y: def.home.y,
      duration: 2200,
      ease: 'Sine.easeOut',
      onComplete: () => {
        this.entering = false;
        this.shielded = false;
        this.startPhase(0);
      },
    });
  }

  get x(): number {
    return this.img.x;
  }
  get y(): number {
    return this.img.y;
  }
  get hpFrac(): number {
    return Math.max(0, this.hp / this.def.hp);
  }
  get player(): { x: number; y: number } {
    return this.hooks.playerPos();
  }

  private startPhase(i: number): void {
    this.phase = i;
    this.gen = this.def.phases[i].script(this);
    this.wait = 0;
    this.hooks.onPhase(i);
  }

  update(dt: number): void {
    if (!this.alive) return;
    this.t += dt;
    this.def.animate?.(this, dt);
    if (this.flash > 0) {
      this.flash -= dt;
      if (this.flash <= 0) this.img.clearTint();
    }
    if (this.entering || !this.gen) return;
    // Phase transitions
    const next = this.phase + 1;
    if (next < this.def.phases.length && this.hpFrac <= this.def.phases[next].at) {
      this.gen = null;
      this.shielded = true;
      this.hooks.bulletsToStars();
      audio.sfx('bossPhase');
      this.scene.time.delayedCall(1400, () => {
        if (!this.alive) return;
        this.shielded = false;
        this.startPhase(next);
      });
      return;
    }
    if (this.wait > 0) {
      this.wait -= dt;
      return;
    }
    // Run the script until it yields a wait.
    let guard = 0;
    while (this.gen && this.wait <= 0 && guard++ < 50) {
      const r = this.gen.next();
      if (r.done) {
        this.gen = this.def.phases[this.phase].script(this); // loop the phase
        break;
      }
      this.wait = typeof r.value === 'number' ? r.value : 0;
    }
  }

  damage(amount: number): boolean {
    if (!this.alive || this.shielded) return false;
    this.hp -= amount;
    if (this.flash <= 0) {
      this.flash = 0.05;
      this.img.setTint(0xfff3d6).setTintMode(Phaser.TintModes.ADD);
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.defeat();
      return true;
    }
    return false;
  }

  private defeat(): void {
    this.alive = false;
    this.gen = null;
    this.hooks.bulletsToStars();
    this.hooks.onDefeat(this);
  }

  destroy(): void {
    this.alive = false;
    this.gen = null;
    this.scene.tweens.killTweensOf(this.img);
    this.img.destroy();
    for (const p of this.parts) p.destroy();
  }

  // ------------------------------------------------------------------ script helpers

  /** Smoothly moves to (x, y) over `sec` seconds. Use with `yield*`. */
  *moveTo(x: number, y: number, sec: number): Generator<number, void, unknown> {
    this.scene.tweens.add({ targets: this.img, x: Phaser.Math.Clamp(x, 30, GAME_W - 30), y, duration: sec * 1000, ease: 'Sine.easeInOut' });
    yield sec;
  }

  /** Shows a growing glow on the boss (or at x,y) for `ms`, with a soft sound. Use with `yield*`. */
  *telegraph(ms: number = LIMITS.BOSS_TELEGRAPH_MS, at?: { x: number; y: number }, color = 0xfff3d6): Generator<number, void, unknown> {
    const dur = Math.max(LIMITS.TELEGRAPH_MIN_MS, ms);
    const g = this.scene.add
      .image(at?.x ?? this.x, at?.y ?? this.y, 'fx_glint')
      .setDepth(DEPTH.BOSS + 1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(color)
      .setScale(0.4)
      .setAlpha(0.2);
    audio.sfx('telegraph');
    this.scene.tweens.add({ targets: g, scale: 2.2, alpha: 0.85, duration: dur, ease: 'Sine.easeIn', onComplete: () => g.destroy() });
    if (!at) {
      const follow = this.scene.time.addEvent({ delay: 16, loop: true, callback: () => g.active && g.setPosition(this.x, this.y) });
      this.scene.time.delayedCall(dur, () => follow.remove());
    }
    yield dur / 1000;
  }

  /** Fires a FireSpec-style volley from (x,y) (defaults to the boss), aimed at the player when relevant. */
  fire(spec: Partial<FireSpec> & { pattern: FireSpec['pattern'] }, from?: { x: number; y: number }, angleOffsetDeg = 0): void {
    const full: FireSpec = { count: 1, speed: 90, interval: 1, delay: 0, ...spec };
    firePattern(this.shots, from?.x ?? this.x, from?.y ?? this.y + 10, full, this.player, angleOffsetDeg);
  }

  /** Emits a single bullet at an absolute angle (radians). */
  bullet(x: number, y: number, angle: number, speed: number, shape: BulletShape = 'orb', accel = 0): void {
    const sp = Math.min(speed, LIMITS.ENEMY_BULLET_SPEED_MAX);
    this.shots.spawn(BULLET_TEX[shape], x, y, {
      vx: Math.cos(angle) * sp,
      vy: Math.sin(angle) * sp,
      radius: BULLET_RADIUS[shape],
      life: 10,
      accel,
      orient: shape === 'petal',
    });
  }

  /** Ring of `n` bullets, rotated by `offset` radians. */
  ring(n: number, speed: number, shape: BulletShape = 'orb', offset = 0, from?: { x: number; y: number }): void {
    const x = from?.x ?? this.x;
    const y = from?.y ?? this.y;
    for (let i = 0; i < n; i++) this.bullet(x, y, offset + (Math.PI * 2 * i) / n, speed, shape);
  }

  /** Aimed fan of `n` bullets over `arcDeg`. */
  fan(n: number, arcDeg: number, speed: number, shape: BulletShape = 'orb', from?: { x: number; y: number }): void {
    const x = from?.x ?? this.x;
    const y = from?.y ?? this.y;
    const p = this.player;
    const aim = Math.atan2(p.y - y, p.x - x);
    const arc = Phaser.Math.DegToRad(arcDeg);
    for (let i = 0; i < n; i++) this.bullet(x, y, aim + (n === 1 ? 0 : -arc / 2 + (arc * i) / (n - 1)), speed, shape);
  }

  /** Angle from a point (default: boss) to the player. */
  aim(from?: { x: number; y: number }): number {
    const p = this.player;
    return Math.atan2(p.y - (from?.y ?? this.y), p.x - (from?.x ?? this.x));
  }
}
