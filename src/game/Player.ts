import Phaser from 'phaser';
import { DEPTH, LIMITS, PLAY } from '../config';
import type { InputController } from '../core/input';
import { reducedMotion, settings } from '../core/settings';
import { TUNING } from '../tuning';

/**
 * The "Nachtlicht" relay ship. Movement, listening (focus) and visuals only; weapons, stars and
 * signal are handled by their systems. Invulnerability is a steady 55 % alpha + sea-glass ring —
 * the ship never blinks.
 */
export class Player {
  readonly sprite: Phaser.GameObjects.Image;
  readonly hitDot: Phaser.GameObjects.Image;
  readonly lamp: Phaser.GameObjects.Image;
  readonly cockpitGlow: Phaser.GameObjects.Image;
  readonly ring: Phaser.GameObjects.Image;
  readonly cone: Phaser.GameObjects.Image;
  private exhaust: Phaser.GameObjects.Image[];
  invulnUntil = 0;
  /** Listening = focus mode (slow, half fire rate, reception cone, visible hitbox). */
  listening = false;
  /** Cone also opens after "quiet hands" (not firing for a while). */
  coneOpen = false;
  alive = true;
  hitRadius: number = LIMITS.PLAYER_HITBOX_R;
  alwaysShowHitbox = false;
  /** Movement multiplier (e.g. organ beam slows the ship by 15 %). */
  speedMul = 1;
  private bank = 0;
  private t = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, texture = 'ship') {
    this.lamp = scene.add.image(x, y + 10, 'glow96').setDepth(DEPTH.PLAYER - 3).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.32);
    this.cone = scene.add.image(x, y, 'listen_cone').setOrigin(0.5, 1).setDepth(DEPTH.PLAYER - 2).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.cockpitGlow = scene.add.image(x, y - 2, 'glow32').setDepth(DEPTH.PLAYER - 1).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.5);
    this.exhaust = [-4, 4].map((ox) => scene.add.image(x + ox, y + 9, 'exhaust').setDepth(DEPTH.PLAYER - 1).setBlendMode(Phaser.BlendModes.ADD));
    this.sprite = scene.add.image(x, y, texture).setDepth(DEPTH.PLAYER);
    this.ring = scene.add.image(x, y, 'ship_ring').setDepth(DEPTH.PLAYER + 1).setVisible(false).setAlpha(0.8);
    this.hitDot = scene.add.image(x, y, 'hitbox').setDepth(DEPTH.PLAYER + 2).setVisible(false);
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

  /** Scale of the reception cone (big_antenna perk). */
  setConeSize(length: number, halfAngleDeg: number): void {
    const baseLen = TUNING.stars.coneLength;
    const baseAng = TUNING.stars.coneHalfAngle;
    this.cone.setScale(Math.tan(Phaser.Math.DegToRad(halfAngleDeg)) / Math.tan(Phaser.Math.DegToRad(baseAng)) * (length / baseLen), length / baseLen);
  }

  update(dt: number, now: number, input: InputController, listening: boolean, coneOpen: boolean): void {
    this.t += dt;
    if (!this.alive) return;
    this.listening = listening;
    this.coneOpen = coneOpen;
    const speed = (this.listening ? TUNING.player.listenSpeed : TUNING.player.speed) * this.speedMul;
    const mv = input.move();
    let dx = mv.x * speed * dt;
    let dy = mv.y * speed * dt;
    const touch = input.consumeTouchDelta();
    touch.x *= settings.get('touchSensitivity');
    touch.y *= settings.get('touchSensitivity');
    dx += touch.x;
    dy += touch.y;
    const nx = Phaser.Math.Clamp(this.sprite.x + dx, PLAY.left, PLAY.right);
    const ny = Phaser.Math.Clamp(this.sprite.y + dy, PLAY.top + 20, PLAY.bottom - 8);
    const vx = dt > 0 ? (nx - this.sprite.x) / dt : 0;
    this.sprite.setPosition(nx, ny);
    // Gentle banking; no rotation with reduced motion (keeps pixels crisp).
    this.bank += (Phaser.Math.Clamp(vx / 200, -1, 1) - this.bank) * Math.min(1, dt * 10);
    this.sprite.setRotation(reducedMotion() ? 0 : this.bank * 0.1);

    const rm = reducedMotion();
    const breathe = rm ? 0.65 : 0.65 + 0.15 * Math.sin(this.t * Math.PI * 2); // 1 Hz, 0.5–0.8
    this.exhaust[0].setPosition(nx - 4, ny + 9).setAlpha(breathe);
    this.exhaust[1].setPosition(nx + 4, ny + 9).setAlpha(breathe);
    this.lamp.setPosition(nx, ny + 12);
    this.cockpitGlow.setPosition(nx, ny - 3).setAlpha(rm ? 0.45 : 0.45 + 0.06 * Math.sin(this.t * Math.PI));
    this.cone.setPosition(nx, ny - 4).setVisible(this.coneOpen).setAlpha(this.listening ? 0.9 : 0.55);
    this.ring.setPosition(nx, ny);
    this.hitDot.setPosition(nx, ny);
    const hb = settings.get('hitbox');
    this.hitDot.setVisible(this.alwaysShowHitbox || hb === 'always' || (hb === 'listen' && this.listening));

    const inv = this.isInvulnerable(now);
    this.sprite.setAlpha(inv ? 0.55 : 1);
    this.ring.setVisible(inv);
  }

  grantInvulnerability(now: number, ms: number = LIMITS.INVULN_MS): void {
    this.invulnUntil = Math.max(this.invulnUntil, now + ms);
  }

  setVisible(v: boolean): void {
    [this.sprite, this.lamp, this.cockpitGlow, ...this.exhaust].forEach((o) => o.setVisible(v));
    if (!v) {
      this.hitDot.setVisible(false);
      this.ring.setVisible(false);
      this.cone.setVisible(false);
    }
  }

  destroy(): void {
    [this.sprite, this.lamp, this.cockpitGlow, this.ring, this.hitDot, this.cone, ...this.exhaust].forEach((o) => o.destroy());
  }
}
