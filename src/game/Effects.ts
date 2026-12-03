import Phaser from 'phaser';
import { DEPTH, LIMITS } from '../config';
import { settings } from '../core/settings';

/**
 * Budgeted, gentle visual effects. All particle emitters share LIMITS.MAX_PARTICLES via maxAliveParticles,
 * bursts are small and slow, and nothing ever flashes the whole screen harder than LIMITS.FLASH_MAX_ALPHA.
 */
export class Effects {
  private scene: Phaser.Scene;
  private puff: Phaser.GameObjects.Particles.ParticleEmitter;
  private spark: Phaser.GameObjects.Particles.ParticleEmitter;
  private ring: Phaser.GameObjects.Particles.ParticleEmitter;
  private flashRect: Phaser.GameObjects.Rectangle;
  private lastFlash = -99999;

  constructor(scene: Phaser.Scene, tex: { puff: string; spark: string; ring: string }) {
    this.scene = scene;
    const third = Math.floor(LIMITS.MAX_PARTICLES / 3);
    this.puff = scene.add
      .particles(0, 0, tex.puff, {
        frequency: -1,
        lifespan: { min: 380, max: 700 },
        speed: { min: 12, max: 45 },
        scale: { start: 0.9, end: 0.2 },
        alpha: { start: 0.55, end: 0 },
        rotate: { min: 0, max: 360 },
        maxAliveParticles: third,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(DEPTH.FX);
    this.spark = scene.add
      .particles(0, 0, tex.spark, {
        frequency: -1,
        lifespan: { min: 450, max: 900 },
        speed: { min: 20, max: 70 },
        scale: { start: 1, end: 0 },
        alpha: { start: 0.9, end: 0 },
        gravityY: -10,
        maxAliveParticles: third,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(DEPTH.FX);
    this.ring = scene.add
      .particles(0, 0, tex.ring, {
        frequency: -1,
        lifespan: 520,
        speed: 0,
        scale: { start: 0.3, end: 1.6 },
        alpha: { start: 0.5, end: 0 },
        maxAliveParticles: Math.floor(third / 4),
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(DEPTH.FX);
    this.flashRect = scene.add
      .rectangle(0, 0, scene.scale.width, scene.scale.height, 0xffffff, 1)
      .setOrigin(0)
      .setDepth(DEPTH.OVERLAY - 1)
      .setAlpha(0)
      .setScrollFactor(0);
  }

  /** Soft "poof" when something is calmed/defeated. */
  poof(x: number, y: number, color: number, size = 1): void {
    this.puff.setParticleTint(color);
    this.puff.explode(Math.round(5 * size), x, y);
    this.ring.setParticleTint(color);
    this.ring.explode(1, x, y);
  }

  sparkle(x: number, y: number, color: number, count = 4): void {
    this.spark.setParticleTint(color);
    this.spark.explode(count, x, y);
  }

  ringPulse(x: number, y: number, color: number): void {
    this.ring.setParticleTint(color);
    this.ring.explode(1, x, y);
  }

  /** Gentle full-screen wash (rate-limited, capped alpha, disabled with reduced motion). */
  flash(color: number, alpha = 0.18, durationMs = 450): void {
    const now = this.scene.time.now;
    if (settings.get('reducedMotion')) return;
    if (now - this.lastFlash < LIMITS.FLASH_MIN_GAP_MS) return;
    this.lastFlash = now;
    this.flashRect.setFillStyle(color, 1).setAlpha(Math.min(alpha, LIMITS.FLASH_MAX_ALPHA));
    this.scene.tweens.add({ targets: this.flashRect, alpha: 0, duration: durationMs, ease: 'Sine.easeOut' });
  }

  /** Tiny camera shake, capped; none with reduced motion. */
  shake(intensity = 0.002, durationMs = 160): void {
    if (settings.get('reducedMotion')) return;
    this.scene.cameras.main.shake(durationMs, Math.min(intensity, LIMITS.SHAKE_MAX));
  }

  /** Floating text (e.g. "+1 ★", "LEVEL UP") that drifts upward and fades. */
  floatText(x: number, y: number, text: string, style: Phaser.Types.GameObjects.Text.TextStyle): void {
    const t = this.scene.add.text(x, y, text, style).setOrigin(0.5).setDepth(DEPTH.FX + 1);
    this.scene.tweens.add({ targets: t, y: y - 22, alpha: 0, duration: 900, ease: 'Sine.easeOut', onComplete: () => t.destroy() });
  }
}
