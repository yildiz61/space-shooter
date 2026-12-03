import type Phaser from 'phaser';
import { GAME_H, GAME_W } from '../../config';
import { PALETTE } from '../../theme/theme';
import { artRng } from '../pixelart';
import { bandColors, paintBands, paintNebula } from './paint';
import { SKY } from './layers';

/**
 * Baked textures for the shared sky layers. Everything is generated once and cached in the
 * texture manager (keys are stable, so scene restarts cost nothing):
 *  - L0 / dawn gradients are only 4 px wide (the Bayer pattern repeats every 4 px) and tile
 *    horizontally in a TileSprite,
 *  - the L3 nebula is a 360×1280 seamless tile (§2),
 *  - L2 / L4 star dots are shared by every stage (three L2 subsets twinkle out of phase).
 */

/** Width of the gradient strip; one Bayer period. */
const STRIP_W = 4;
/** Nebula tile height (§2: "Kachel von 360×1280 px"). */
export const NEBULA_H = 1280;
export const L2_SUBSETS = 3;

/** Paints raw pixels into a fresh canvas texture via ImageData. */
function pixelTexture(scene: Phaser.Scene, key: string, w: number, h: number, paint: (data: Uint8ClampedArray) => void): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  const img = ctx.createImageData(w, h);
  paint(img.data);
  ctx.putImageData(img, 0, 0);
  tex.refresh();
}

/** L0: 8 dithered bands from the stops (top → bottom). Returns the texture key. */
export function ensureGradient(scene: Phaser.Scene, key: string, stops: readonly number[], bands = 8): string {
  const k = `sky_l0_${key}`;
  pixelTexture(scene, k, STRIP_W, GAME_H, (d) => paintBands(d, STRIP_W, GAME_H, bandColors(stops, bands)));
  return k;
}

/** L3: seamless nebula tile in the stage's haze colour. Returns the texture key. */
export function ensureNebula(scene: Phaser.Scene, key: string, color: number, seed: number): string {
  const k = `sky_l3_${key}`;
  pixelTexture(scene, k, GAME_W, NEBULA_H, (d) => paintNebula(d, GAME_W, NEBULA_H, color, seed));
  return k;
}

/** Background stars are always round dots, never pointy (§2). Colours keep the old sky's feel. */
const STAR_COLORS = [PALETTE.cream, PALETTE.starWhite, PALETTE.staticLilac, PALETTE.cream];

/**
 * L2 (three twinkle subsets of 1-px dots) and L4 (2-px dots). Keys: `sky_l2_0..2`, `sky_l4`.
 * Each dot carries its own baked brightness, so the field looks deep even at one layer alpha.
 */
export function ensureStarTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('sky_l4')) return;
  const rnd = artRng(0x57a25);
  const dots = (n: number) =>
    Array.from({ length: n }, () => ({
      x: Math.floor(rnd() * GAME_W),
      y: Math.floor(rnd() * GAME_H),
      c: STAR_COLORS[Math.floor(rnd() * STAR_COLORS.length)],
      a: 0.5 + rnd() * 0.5,
    }));
  const far = dots(SKY.L2.count);
  for (let s = 0; s < L2_SUBSETS; s++) {
    pixelTexture(scene, `sky_l2_${s}`, GAME_W, GAME_H, (d) => {
      far.forEach((p, i) => {
        if (i % L2_SUBSETS !== s) return;
        const o = (p.y * GAME_W + p.x) * 4;
        d[o] = (p.c >> 16) & 255;
        d[o + 1] = (p.c >> 8) & 255;
        d[o + 2] = p.c & 255;
        d[o + 3] = Math.round(p.a * 255);
      });
    });
  }
  const near = dots(SKY.L4.count);
  pixelTexture(scene, 'sky_l4', GAME_W, GAME_H, (d) => {
    for (const p of near) {
      const x0 = Math.min(GAME_W - 2, p.x);
      const y0 = Math.min(GAME_H - 2, p.y);
      for (let k = 0; k < 4; k++) {
        const o = ((y0 + (k >> 1)) * GAME_W + x0 + (k & 1)) * 4;
        d[o] = (p.c >> 16) & 255;
        d[o + 1] = (p.c >> 8) & 255;
        d[o + 2] = p.c & 255;
        d[o + 3] = Math.round(p.a * 255);
      }
    }
  });
}
