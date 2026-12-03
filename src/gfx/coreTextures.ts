import Phaser from 'phaser';
import { PALETTE, hex } from '../theme/theme';
import { canvasTexture, glowTexture, pixelCircle, starPath } from './pixelart';

/**
 * Generic effect + bullet textures shared by every system.
 * Enemy bullets come in four clearly different SHAPES (not just colors) for colorblind safety:
 *  orb (round with dark rim), petal (elongated, points along travel), ring (hollow), big (large soft orb).
 */
export function generateCoreTextures(scene: Phaser.Scene): void {
  const P = PALETTE;

  glowTexture(scene, 'fx_glint', 16, P.cream, 0.18);
  glowTexture(scene, 'fx_puff', 10, P.lilac, 0.3);
  glowTexture(scene, 'fx_soft', 32, P.peach, 0.2);

  canvasTexture(scene, 'fx_spark', 7, 7, (ctx) => {
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(3, 0, 1, 7);
    ctx.fillRect(0, 3, 7, 1);
    ctx.fillRect(2, 2, 3, 3);
  });

  canvasTexture(scene, 'fx_ring', 32, 32, (ctx) => {
    ctx.strokeStyle = hex(P.cream);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(16, 16, 13, 0, Math.PI * 2);
    ctx.stroke();
  });

  canvasTexture(scene, 'ui_cursor', 9, 9, (ctx) => {
    ctx.fillStyle = hex(P.gold);
    starPath(ctx, 4.5, 4.5, 4, 4.5, 1.6);
    ctx.fill();
  });

  canvasTexture(scene, 'hitbox', 7, 7, (ctx) => {
    pixelCircle(ctx, 3, 3, 3, hex(P.ink));
    pixelCircle(ctx, 3, 3, 2, hex(P.cream));
  });

  // ---- enemy bullets (soft, readable, high contrast against the night sky)
  canvasTexture(scene, 'eb_orb', 9, 9, (ctx) => {
    pixelCircle(ctx, 4, 4, 4, hex(P.plum));
    pixelCircle(ctx, 4, 4, 3, hex(P.rose));
    pixelCircle(ctx, 4, 4, 1, hex(P.cream));
  });
  canvasTexture(scene, 'eb_petal', 7, 13, (ctx) => {
    ctx.fillStyle = hex(P.plum);
    ctx.beginPath();
    ctx.ellipse(3.5, 6.5, 3.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hex(P.peach);
    ctx.beginPath();
    ctx.ellipse(3.5, 6.5, 2.3, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(3, 3, 1, 4);
  });
  canvasTexture(scene, 'eb_ring', 11, 11, (ctx) => {
    pixelCircle(ctx, 5, 5, 5, hex(P.plum));
    pixelCircle(ctx, 5, 5, 4, hex(P.teal));
    pixelCircle(ctx, 5, 5, 2, hex(P.plum));
  });
  canvasTexture(scene, 'eb_big', 15, 15, (ctx) => {
    pixelCircle(ctx, 7, 7, 7, hex(P.plum));
    pixelCircle(ctx, 7, 7, 6, hex(P.lilac));
    pixelCircle(ctx, 7, 7, 3, hex(P.cream));
  });
}
