import Phaser from 'phaser';
import { settings, reducedMotion, type TapeDeck } from '../core/settings';
import { GAME_H, GAME_W, DEPTH } from '../config';
import { canvasTexture } from './pixelart';
import { PALETTE } from '../theme/theme';

/**
 * "TapeDeck" screen treatment (DESIGN.md §2). Presets:
 *   off    — nothing (mobile default)
 *   soft   — warm tone (sepia .06 / sat −.06), vignette .20, grain 2 %         (desktop default)
 *   arcade — warm tone (.08 / −.08), vignette .30, grain 4 %, scanlines 8 %, bloom .35 @ .78, gentle wobble
 * Scanlines are a CSS overlay at device resolution (no moiré). Reduced motion freezes grain and wobble.
 */
const PRESETS: Record<TapeDeck, { sepia: number; sat: number; vignette: number; grain: number; scan: number; bloom: number; wobble: boolean }> = {
  off: { sepia: 0, sat: 0, vignette: 0, grain: 0, scan: 0, bloom: 0, wobble: false },
  soft: { sepia: 0.06, sat: -0.06, vignette: 0.2, grain: 0.02, scan: 0, bloom: 0, wobble: false },
  arcade: { sepia: 0.08, sat: -0.08, vignette: 0.3, grain: 0.04, scan: 0.08, bloom: 0.35, wobble: true },
};

export class PostFx {
  private scene: Phaser.Scene;
  private bloom: Phaser.Types.Actions.AddEffectBloomReturn | null = null;
  private vignette: Phaser.Filters.Vignette | null = null;
  private warm: Phaser.Filters.ColorMatrix | null = null;
  private grain: Phaser.GameObjects.TileSprite | null = null;
  private off: () => void;
  private frame = 0;
  private wobble = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    PostFx.ensureTextures(scene);
    this.apply();
    this.off = settings.on('change', ({ key }) => {
      if (key === 'tapeDeck' || key === 'reducedMotion' || key === 'grain' || key === 'bloom' || key === 'scanlines') this.apply();
    });
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  static ensureTextures(scene: Phaser.Scene): void {
    if (scene.textures.exists('fx_grain')) return;
    canvasTexture(scene, 'fx_grain', 128, 128, (ctx, w, h) => {
      const img = ctx.createImageData(w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = 200 + Math.random() * 55;
        img.data[i] = v;
        img.data[i + 1] = v * 0.94;
        img.data[i + 2] = v * 0.86;
        img.data[i + 3] = Math.random() < 0.45 ? 255 : 0;
      }
      ctx.putImageData(img, 0, 0);
    });
  }

  private clear(): void {
    const cam = this.scene.cameras.main;
    if (this.bloom) cam.filters.external.remove(this.bloom.parallelFilters);
    if (this.vignette) cam.filters.external.remove(this.vignette);
    if (this.warm) cam.filters.external.remove(this.warm);
    this.bloom = null;
    this.vignette = null;
    this.warm = null;
    this.grain?.destroy();
    this.grain = null;
  }

  private apply(): void {
    this.clear();
    const p = PRESETS[settings.get('tapeDeck')];
    // §2/§11: grain, bloom and scanlines can each be switched off on top of the preset
    const grain = settings.get('grain') ? p.grain : 0;
    const bloom = settings.get('bloom') ? p.bloom : 0;
    const scan = settings.get('scanlines') ? p.scan : 0;
    const cam = this.scene.cameras.main;
    try {
      if (p.sepia > 0) {
        this.warm = cam.filters.external.addColorMatrix();
        this.warm.colorMatrix.sepia();
        this.warm.colorMatrix.alpha = p.sepia * 3; // blend toward sepia (subtle)
        this.warm.colorMatrix.saturate(p.sat, true);
      }
      if (bloom > 0) {
        this.bloom = Phaser.Actions.AddEffectBloom(cam, { threshold: 0.78, blurRadius: 2, blurSteps: 3, blurQuality: 0, blendAmount: bloom })[0];
      }
      if (p.vignette > 0) {
        this.vignette = cam.filters.external.addVignette(0.5, 0.5, 0.9, p.vignette, PALETTE.ink);
      }
    } catch {
      /* filters unavailable — the game still looks fine without them */
    }
    if (grain > 0) {
      this.grain = this.scene.add
        .tileSprite(0, 0, GAME_W, GAME_H, 'fx_grain')
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(DEPTH.OVERLAY + 50)
        .setAlpha(grain * 2.5)
        .setBlendMode(Phaser.BlendModes.SCREEN);
    }
    this.wobble = p.wobble;
    document.getElementById('game')?.classList.toggle('scanlines', scan > 0);
  }

  private update(time: number): void {
    const rm = reducedMotion();
    if (this.grain && !rm && ++this.frame % 5 === 0) {
      // re-roll grain at ~12 fps: film-like, not jittery
      this.grain.tilePositionX = Math.floor(Math.random() * 128);
      this.grain.tilePositionY = Math.floor(Math.random() * 128);
    }
    const cam = this.scene.cameras.main;
    if (this.wobble && !rm) cam.setScroll(0, Math.sin((time / 1000) * Math.PI * 2 * 0.25) * 0.5);
  }

  destroy(): void {
    this.off();
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
  }
}
