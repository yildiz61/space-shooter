import Phaser from 'phaser';
import { DEPTH, LIMITS, PLAY } from '../config';
import type { InputController } from '../core/input';
import { settings } from '../core/settings';

export interface PlayerTuning {
  speed: number; // px/s
  focusSpeed: number; // px/s while focusing
  hitRadius: number; // px (tiny, classic shmup)
  pickupRadius: number; // px — stars inside this radius are collected
  magnetRadius: number; // px — stars inside this radius drift towards the ship
}

/**
 * The player's ship. Movement only; weapons, stars and hearts are handled by their systems.
 * Being hit never flashes the screen: the ship gently pulses while invulnerable instead.
 */
export class Player {
  readonly sprite: Phaser.GameObjects.Image;
  readonly hitDot: Phaser.GameObjects.Image;
  readonly glow: Phaser.GameObjects.Image;
  tuning: PlayerTuning;
  invulnUntil = 0;
  focusing = false;
  alive = true;
  /** Horizontal velocity smoothed — used to tilt the sprite and for exhaust. */
  private bank = 0;
  private scene: Phaser.Scene;

  constructor(scene: Phaser.Scene, x: number, y: number, tuning: PlayerTuning, textures: { ship: string; hitbox: string; glow: string }) {
    this.scene = scene;
    this.tuning = tuning;
    this.glow = scene.add.image(x, y, textures.glow).setDepth(DEPTH.PLAYER - 1).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.35);
    this.sprite = scene.add.image(x, y, textures.ship).setDepth(DEPTH.PLAYER);
    this.hitDot = scene.add.image(x, y, textures.hitbox).setDepth(DEPTH.PLAYER + 1).setVisible(false);
  }

  get x(): number {
    return this.sprite.x;
  }
  get y(): number {
    return this.sprite.y;
  }

  isInvulnerable(now: number): boolean {
    return now < this.invulnUntil;
  }

  update(dt: number, now: number, input: InputController, speedMul = 1): void {
    if (!this.alive) return;
    this.focusing = input.focusHeld();
    const speed = (this.focusing ? this.tuning.focusSpeed : this.tuning.speed) * speedMul;
    const mv = input.move();
    let dx = mv.x * speed * dt;
    let dy = mv.y * speed * dt;
    const touch = input.consumeTouchDelta();
    dx += touch.x;
    dy += touch.y;
    const nx = Phaser.Math.Clamp(this.sprite.x + dx, PLAY.left, PLAY.right);
    const ny = Phaser.Math.Clamp(this.sprite.y + dy, PLAY.top + 40, PLAY.bottom);
    const vx = dt > 0 ? (nx - this.sprite.x) / dt : 0;
    this.sprite.setPosition(nx, ny);
    this.bank += (Phaser.Math.Clamp(vx / 200, -1, 1) - this.bank) * Math.min(1, dt * 10);
    this.sprite.setRotation(this.bank * 0.12);
    this.glow.setPosition(nx, ny + 2);
    this.hitDot.setPosition(nx, ny);
    this.hitDot.setVisible(this.focusing || settings.get('showHitbox'));

    if (this.isInvulnerable(now)) {
      // Soft breathing pulse instead of a harsh blink.
      const p = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(now / 90));
      this.sprite.setAlpha(p);
    } else {
      this.sprite.setAlpha(1);
    }
  }

  grantInvulnerability(now: number, ms = LIMITS.INVULN_MS): void {
    this.invulnUntil = Math.max(this.invulnUntil, now + ms);
  }

  setVisible(v: boolean): void {
    this.sprite.setVisible(v);
    this.glow.setVisible(v);
    if (!v) this.hitDot.setVisible(false);
  }

  destroy(): void {
    this.sprite.destroy();
    this.hitDot.destroy();
    this.glow.destroy();
  }

  get sceneRef(): Phaser.Scene {
    return this.scene;
  }
}
