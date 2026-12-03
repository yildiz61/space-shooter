import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../../config';
import { PALETTE } from '../../theme/theme';
import { artRng, canvasTexture } from '../pixelart';
import { PixelBuf } from './paint';
import { SKY, type SkyCtx, type SkyFeature } from './layers';

/**
 * B2 "Drei-Uhr-Rauschen / 3 A.M. Static" (DESIGN.md §10, §13 moment 5): a veil of TV snow (12 %,
 * re-rolled at 4 fps like the scribble boil) hangs over the sky. Wherever a star is pinned or a
 * Static is calmed, a 10 px hole opens and stays open — by morning the snow is full of windows onto
 * the real sky. At full dawn the snow is gone entirely.
 *
 * The snow is a RenderTexture recomposed at most 4 times a second (tile + erase stamps for the
 * holes), so the per-frame cost is a single textured quad. Under reduced motion or with boil off the
 * snow stands still and is only recomposed when a hole opens.
 */

const SNOW = {
  alpha: 0.12,
  tile: 128,
  frames: 3,
  density: 0.4,
  /** Hole diameters while opening → open (the last is the persistent 10 px hole). */
  holes: [4, 7, 10],
  /** Seconds a hole takes to open fully. */
  openS: 0.5,
  maxHoles: 480,
  /** A new hole this close to an existing one is merged into it. */
  mergePx: 3,
} as const;

export function ensureSnowTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists(`sky_hole_${SNOW.holes.length - 1}`)) return;
  const P = PALETTE;
  const colors = [P.cream, P.cream, P.starWhite, P.smoke];
  for (let f = 0; f < SNOW.frames; f++) {
    const rnd = artRng(0x5a0 + f * 97);
    const T = SNOW.tile;
    const buf = new PixelBuf(T, T);
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < T; x++) {
        if (rnd() > SNOW.density) continue;
        const a = 0.55 + rnd() * 0.45;
        const c = colors[Math.floor(rnd() * colors.length)];
        // the odd short horizontal smear, like a tired tube
        const run = rnd() < 0.12 ? 2 + Math.floor(rnd() * 2) : 1;
        for (let k = 0; k < run; k++) buf.set(x + k, y, c, a);
      }
    }
    canvasTexture(scene, `sky_snow_${f}`, T, T, (ctx) => ctx.putImageData(new ImageData(buf.data, T, T), 0, 0));
  }
  SNOW.holes.forEach((d, i) => {
    canvasTexture(scene, `sky_hole_${i}`, d, d, (ctx) => {
      ctx.fillStyle = '#fff';
      const r = d / 2;
      for (let y = 0; y < d; y++) {
        for (let x = 0; x < d; x++) if ((x + 0.5 - r) ** 2 + (y + 0.5 - r) ** 2 <= r * r + 0.5) ctx.fillRect(x, y, 1, 1);
      }
    });
  });
}

interface Hole {
  x: number;
  y: number;
  born: number;
}

export class SnowStatic implements SkyFeature {
  private rt: Phaser.GameObjects.RenderTexture;
  private holes: Hole[] = [];
  private rnd: () => number;
  private frame = 0;
  private offset = { x: 0, y: 0 };
  private tickT = 0;
  private dirty = true;
  private now = 0;
  private visible = true;

  constructor(scene: Phaser.Scene, seed: number) {
    ensureSnowTextures(scene);
    this.rnd = artRng(seed);
    this.rt = scene.add.renderTexture(0, 0, GAME_W, GAME_H).setOrigin(0).setDepth(SKY.SNOW.depth).setAlpha(SNOW.alpha).setScrollFactor(0);
    this.compose();
  }

  punchHole(x: number, y: number): void {
    if (x < -SNOW.mergePx || x > GAME_W + SNOW.mergePx || y < -SNOW.mergePx || y > GAME_H + SNOW.mergePx) return;
    if (this.holes.length >= SNOW.maxHoles) return;
    const m2 = SNOW.mergePx * SNOW.mergePx;
    for (const h of this.holes) if ((h.x - x) ** 2 + (h.y - y) ** 2 <= m2) return;
    this.holes.push({ x: Math.round(x), y: Math.round(y), born: this.now });
    this.dirty = true;
  }

  private opening(): boolean {
    const last = this.holes[this.holes.length - 1];
    return !!last && this.now - last.born < SNOW.openS + 0.05;
  }

  /** DynamicTexture.repeat reads tilePositionX/Y from its config (the typings only list the base fields). */
  private tileOffset(): Phaser.Types.GameObjects.TileSprite.TileSpriteConfig {
    const cfg: Phaser.Types.GameObjects.TileSprite.TileSpriteConfig & { tilePositionX: number; tilePositionY: number } = {
      tilePositionX: this.offset.x,
      tilePositionY: this.offset.y,
    };
    return cfg;
  }

  /** Rebuilds the snow: one tiled noise frame, then every hole erased at its current size. */
  private compose(): void {
    const rt = this.rt;
    rt.clear();
    rt.repeat(`sky_snow_${this.frame}`, undefined, 0, 0, GAME_W, GAME_H, this.tileOffset());
    const steps = SNOW.holes.length;
    for (const h of this.holes) {
      const k = Math.min(steps - 1, Math.floor(((this.now - h.born) / SNOW.openS) * (steps - 1)));
      rt.erase(`sky_hole_${k}`, h.x, h.y);
    }
    rt.render();
    this.dirty = false;
  }

  update(dt: number, ctx: SkyCtx): void {
    this.now = ctx.time;
    const a = SNOW.alpha * (1 - ctx.dawn);
    const show = this.visible && a > 0.001;
    this.rt.setVisible(show);
    this.rt.alpha = a;
    if (!show) return;
    this.tickT -= dt;
    if (this.tickT > 0) return;
    this.tickT = 1 / SKY.BOIL_FPS;
    if (ctx.boil) {
      // re-roll the static: next frame at a fresh offset (same density, so brightness never pulses)
      this.frame = (this.frame + 1) % SNOW.frames;
      this.offset.x = Math.floor(this.rnd() * SNOW.tile);
      this.offset.y = Math.floor(this.rnd() * SNOW.tile);
      this.dirty = true;
    }
    if (this.dirty || this.opening()) this.compose();
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.rt.setVisible(v);
  }
}
