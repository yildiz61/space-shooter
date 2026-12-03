import Phaser from 'phaser';
import { settings } from '../core/settings';
import { GAME_H, GAME_W, DEPTH } from '../config';
import { canvasTexture } from './pixelart';

/**
 * Screen treatment that sells the "lofi tape" look without stealing attention:
 *  - soft bloom on bright things (camera filter, toggle: settings.glow)
 *  - warm vignette (camera filter, toggle: settings.crtFilter)
 *  - faint scanlines + slowly drifting film grain overlays (toggle: settings.crtFilter)
 * Everything is subtle by default; reduced motion freezes the grain.
 */
export interface PostFxOptions {
  vignetteColor?: number;
  vignetteStrength?: number;
  bloomThreshold?: number;
  bloomAmount?: number;
  scanlineAlpha?: number;
  grainAlpha?: number;
}

export class PostFx {
  private scene: Phaser.Scene;
  private bloom: Phaser.Types.Actions.AddEffectBloomReturn | null = null;
  private vignette: Phaser.Filters.Vignette | null = null;
  private scan: Phaser.GameObjects.TileSprite | null = null;
  private grain: Phaser.GameObjects.TileSprite | null = null;
  private off: () => void;
  private opts: Required<PostFxOptions>;

  constructor(scene: Phaser.Scene, opts: PostFxOptions = {}) {
    this.scene = scene;
    this.opts = {
      vignetteColor: opts.vignetteColor ?? 0x0b0614,
      vignetteStrength: opts.vignetteStrength ?? 0.35,
      bloomThreshold: opts.bloomThreshold ?? 0.62,
      bloomAmount: opts.bloomAmount ?? 0.55,
      scanlineAlpha: opts.scanlineAlpha ?? 0.07,
      grainAlpha: opts.grainAlpha ?? 0.05,
    };
    PostFx.ensureTextures(scene);
    this.apply();
    this.off = settings.on('change', ({ key }) => {
      if (key === 'crtFilter' || key === 'glow' || key === 'reducedMotion') this.apply();
    });
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
  }

  static ensureTextures(scene: Phaser.Scene): void {
    if (!scene.textures.exists('fx_scanlines')) {
      canvasTexture(scene, 'fx_scanlines', 4, 4, (ctx) => {
        ctx.fillStyle = 'rgba(0,0,0,1)';
        ctx.fillRect(0, 2, 4, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(0, 3, 4, 1);
      });
    }
    if (!scene.textures.exists('fx_grain')) {
      canvasTexture(scene, 'fx_grain', 128, 128, (ctx, w, h) => {
        const img = ctx.createImageData(w, h);
        for (let i = 0; i < img.data.length; i += 4) {
          const v = Math.random() * 255;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = Math.random() < 0.5 ? 255 : 0;
        }
        ctx.putImageData(img, 0, 0);
      });
    }
  }

  private apply(): void {
    const cam = this.scene.cameras.main;
    const crt = settings.get('crtFilter');
    const glow = settings.get('glow');

    if (glow && !this.bloom) {
      try {
        this.bloom = Phaser.Actions.AddEffectBloom(cam, {
          threshold: this.opts.bloomThreshold,
          blurRadius: 2,
          blurSteps: 4,
          blurQuality: 0,
          blendAmount: this.opts.bloomAmount,
        })[0];
      } catch {
        this.bloom = null; // WebGL filters unavailable (e.g. canvas fallback)
      }
    } else if (!glow && this.bloom) {
      cam.filters.external.remove(this.bloom.parallelFilters);
      this.bloom = null;
    }

    if (crt && !this.vignette) {
      try {
        this.vignette = cam.filters.external.addVignette(0.5, 0.5, 0.85, this.opts.vignetteStrength, this.opts.vignetteColor);
      } catch {
        this.vignette = null;
      }
    } else if (!crt && this.vignette) {
      cam.filters.external.remove(this.vignette);
      this.vignette = null;
    }

    if (crt && !this.scan) {
      this.scan = this.scene.add
        .tileSprite(0, 0, GAME_W, GAME_H, 'fx_scanlines')
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(DEPTH.OVERLAY + 50)
        .setAlpha(this.opts.scanlineAlpha);
      this.grain = this.scene.add
        .tileSprite(0, 0, GAME_W, GAME_H, 'fx_grain')
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(DEPTH.OVERLAY + 51)
        .setAlpha(this.opts.grainAlpha)
        .setBlendMode(Phaser.BlendModes.SCREEN);
    } else if (!crt && this.scan) {
      this.scan.destroy();
      this.grain?.destroy();
      this.scan = null;
      this.grain = null;
    }
  }

  private frame = 0;
  private update(): void {
    if (!this.grain || settings.get('reducedMotion')) return;
    // Re-roll grain offset at ~12 fps: film-like, not jittery.
    if (++this.frame % 5 === 0) {
      this.grain.tilePositionX = Math.floor(Math.random() * 128);
      this.grain.tilePositionY = Math.floor(Math.random() * 128);
    }
  }

  destroy(): void {
    this.off();
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
  }
}
