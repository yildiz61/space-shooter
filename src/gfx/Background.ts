import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W } from '../config';
import { reducedMotion } from '../core/settings';
import { audio } from '../audio/AudioDirector';
import { canvasTexture, starPath } from './pixelart';

export interface SkyTheme {
  key: string;
  /** Vertical gradient stops, top → bottom. */
  gradient: number[];
  /** Colors for drifting haze/nebula blobs. */
  haze: number[];
  /** Background star colors. */
  stars: number[];
  /** Multiplier on scroll speed. */
  speed?: number;
}

const toRgba = (c: number, a: number) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;

/**
 * Parallax night sky: gradient, three star layers (far → near), and soft drifting haze.
 * Stars twinkle gently in time with the music's beat — the sky "listens" to the radio.
 * Reduced motion: layers scroll at a fraction of the speed and nothing pulses.
 */
export class Background {
  private scene: Phaser.Scene;
  private layers: { sprite: Phaser.GameObjects.TileSprite; speed: number }[] = [];
  private haze: Phaser.GameObjects.Image[] = [];
  private twinkle: Phaser.GameObjects.TileSprite | null = null;
  private sky: Phaser.GameObjects.Image;
  private offBeat: () => void;
  /** Base scroll speed in px/s for the nearest layer. */
  speed = 26;

  constructor(scene: Phaser.Scene, theme: SkyTheme) {
    this.scene = scene;
    const k = theme.key;
    if (!scene.textures.exists(`sky_${k}`)) Background.makeTextures(scene, theme);
    this.sky = scene.add.image(0, 0, `sky_${k}`).setOrigin(0).setDepth(DEPTH.BG).setScrollFactor(0);
    const defs: [string, number, number][] = [
      [`stars_far_${k}`, 0.18, 0.55],
      [`stars_mid_${k}`, 0.42, 0.8],
      [`stars_near_${k}`, 1, 1],
    ];
    for (const [tex, speed, alpha] of defs) {
      const s = scene.add.tileSprite(0, 0, GAME_W, GAME_H, tex).setOrigin(0).setDepth(DEPTH.BG_STARS).setScrollFactor(0).setAlpha(alpha);
      this.layers.push({ sprite: s, speed });
    }
    this.twinkle = this.layers[1].sprite;
    for (let i = 0; i < 4; i++) {
      const c = theme.haze[i % theme.haze.length];
      const img = scene.add
        .image(Phaser.Math.Between(0, GAME_W), Phaser.Math.Between(0, GAME_H), `haze_${k}`)
        .setDepth(DEPTH.BG + 1)
        .setTint(c)
        .setAlpha(0.16 + Math.random() * 0.1)
        .setScale(1.6 + Math.random() * 1.6)
        .setBlendMode(Phaser.BlendModes.SCREEN)
        .setScrollFactor(0);
      img.setData('drift', 0.25 + Math.random() * 0.25);
      this.haze.push(img);
    }
    this.speed *= theme.speed ?? 1;
    this.offBeat = audio.on('beat', (b) => this.onBeat(b));
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.offBeat());
  }

  static makeTextures(scene: Phaser.Scene, theme: SkyTheme): void {
    const k = theme.key;
    canvasTexture(scene, `sky_${k}`, GAME_W, GAME_H, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      theme.gradient.forEach((c, i) => g.addColorStop(i / Math.max(1, theme.gradient.length - 1), toRgba(c, 1)));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Ordered dithering bands → soft "lofi print" texture instead of a perfectly smooth gradient.
      for (let y = 0; y < h; y += 2) {
        for (let x = (y / 2) % 2; x < w; x += 4) {
          ctx.fillStyle = 'rgba(0,0,0,0.035)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });
    const starLayer = (name: string, count: number, sizes: number[], seed: number) => {
      let s = seed;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      canvasTexture(scene, `${name}_${k}`, GAME_W, GAME_H, (ctx) => {
        for (let i = 0; i < count; i++) {
          const x = Math.floor(rnd() * GAME_W);
          const y = Math.floor(rnd() * GAME_H);
          const size = sizes[Math.floor(rnd() * sizes.length)];
          const c = theme.stars[Math.floor(rnd() * theme.stars.length)];
          ctx.fillStyle = toRgba(c, 0.55 + rnd() * 0.45);
          if (size <= 1) ctx.fillRect(x, y, 1, 1);
          else if (size === 2) {
            ctx.fillRect(x, y, 2, 2);
          } else {
            // Tiny 4-point twinkle star
            ctx.fillRect(x, y - 1, 1, 3);
            ctx.fillRect(x - 1, y, 3, 1);
            ctx.fillStyle = toRgba(c, 0.25);
            ctx.fillRect(x, y - 2, 1, 5);
            ctx.fillRect(x - 2, y, 5, 1);
          }
        }
      });
    };
    starLayer('stars_far', 140, [1, 1, 1, 2], 11);
    starLayer('stars_mid', 60, [1, 2, 2, 3], 23);
    starLayer('stars_near', 18, [2, 3, 3], 37);
    canvasTexture(scene, `haze_${k}`, 96, 96, (ctx) => {
      const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 96, 96);
    });
    if (!scene.textures.exists('bg_bigstar')) {
      canvasTexture(scene, 'bg_bigstar', 11, 11, (ctx) => {
        ctx.fillStyle = '#fff';
        starPath(ctx, 5.5, 5.5, 4, 5.5, 1.4);
        ctx.fill();
      });
    }
  }

  private onBeat(beat: number): void {
    if (!this.twinkle || reducedMotion() || !this.twinkle.active) return;
    const strong = beat === 0;
    this.scene.tweens.add({
      targets: this.twinkle,
      alpha: { from: strong ? 1 : 0.92, to: 0.8 },
      duration: 420,
      ease: 'Sine.easeOut',
    });
  }

  update(dt: number): void {
    const rm = reducedMotion() ? 0.35 : 1;
    for (const l of this.layers) l.sprite.tilePositionY -= this.speed * l.speed * dt * rm;
    for (const h of this.haze) {
      h.y += this.speed * (h.getData('drift') as number) * dt * rm;
      if (h.y - h.displayHeight / 2 > GAME_H) {
        h.y = -h.displayHeight / 2;
        h.x = Phaser.Math.Between(0, GAME_W);
      }
    }
  }

  /** B2 "snow static": opens a 10 px hole where a star was pinned or an enemy calmed (no-op elsewhere). */
  punchHole(_x: number, _y: number): void {}

  /** Finale: blend the sky toward dawn (0 = night, 1 = full dawn). */
  setDawn(_t: number): void {}

  setVisible(v: boolean): void {
    this.sky.setVisible(v);
    this.layers.forEach((l) => l.sprite.setVisible(v));
    this.haze.forEach((h) => h.setVisible(v));
  }
}
