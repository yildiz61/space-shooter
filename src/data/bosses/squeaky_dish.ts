import Phaser from 'phaser';
import type { Boss, BossDef } from '../../game/Boss';
import { PALETTE, hex } from '../../theme/theme';
import { canvasTexture, pixelCircle, pixelLine } from '../../gfx/pixelart';
import { scribbleOverlay } from '../../gfx/gameTextures';
import { LIMITS } from '../../config';

const P = PALETTE;
/** Pendulum on y 110 between x 90 and 270: 20 px/s, with a short rest at either end. */
const SWING = { xMin: 90, xMax: 270, y: 110, speed: 20, rest: 0.6 };

/** Pendulum: over to the right end, a breath, back to the left end, a breath (both phases). */
function* swing(b: Boss) {
  yield* b.moveTo(SWING.xMax, SWING.y, Math.abs(SWING.xMax - b.x) / SWING.speed);
  yield SWING.rest;
  yield* b.moveTo(SWING.xMin, SWING.y, (SWING.xMax - SWING.xMin) / SWING.speed);
  yield SWING.rest;
}

/**
 * A1 mid-boss "Quietschschüssel / Squeaky Dish" (DESIGN.md §8): a satellite dish with one sleepy
 * eye and striped solar wings. 2400 HP, 48×40.
 *  P1: swings on y 110 between x 90 and 270 (20 px/s, a short rest at either end); every 2.4 s the
 *      dish glows 0.8 s, then an aimed 5-fan ±20° (orb, 85 px/s), never from closer than
 *      LIMITS.MIN_FIRE_DISTANCE. Peak 15.
 *  P2 (< 50 %): noise spiral, 3 s on / 2 s off: 2 arms, 1 orb every 0.25 s, +18°, 70 px/s.
 *      Safe: the 36° wedges between the arms. Peak 28.
 */
export const SQUEAKY_DISH: BossDef = {
  id: 'squeaky_dish',
  name: { de: 'Quietschschüssel', en: 'Squeaky Dish' },
  mid: true,
  hp: 2400,
  texture: 'boss_dish',
  scribble: 'boss_dish_scribble',
  radius: 28,
  home: { x: 180, y: 110 },
  makeTextures(scene: Phaser.Scene) {
    canvasTexture(scene, 'boss_dish', 56, 44, (ctx) => {
      // solar wings (striped), left and right
      for (const sx of [0, 42]) {
        ctx.fillStyle = hex(P.ink);
        ctx.fillRect(sx, 14, 14, 14);
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 ? hex(P.deepTeal) : hex(P.sage);
          ctx.fillRect(sx + 1, 15 + i * 2, 12, 2);
        }
      }
      ctx.fillStyle = hex(P.smoke);
      ctx.fillRect(13, 20, 30, 2);
      // the dish bowl
      pixelCircle(ctx, 28, 20, 17, hex(P.ink));
      pixelCircle(ctx, 28, 20, 16, hex(P.smoke));
      pixelCircle(ctx, 28, 20, 13, hex(P.velvet));
      // feed horn struts
      pixelLine(ctx, 16, 10, 28, 4, hex(P.cream));
      pixelLine(ctx, 40, 10, 28, 4, hex(P.cream));
      ctx.fillStyle = hex(P.cream);
      ctx.fillRect(27, 2, 3, 3);
      // one sleepy eye
      pixelCircle(ctx, 28, 22, 6, hex(P.cream));
      ctx.fillStyle = hex(P.velvet);
      ctx.fillRect(21, 15, 15, 6); // heavy lid
      ctx.fillStyle = hex(P.ink);
      ctx.fillRect(25, 22, 6, 3);
      ctx.fillRect(22, 21, 13, 1);
      // base
      ctx.fillStyle = hex(P.smoke);
      ctx.fillRect(25, 36, 6, 6);
      ctx.fillStyle = hex(P.ink);
      ctx.fillRect(21, 41, 14, 2);
    });
    scribbleOverlay(scene, 'boss_dish_scribble', 56, 44, 211);
  },
  phases: [
    {
      threads: [
        swing,
        function* (b) {
          yield 1.6;
          yield* b.telegraph(b.body, 800, 1.6);
          const from = b.at(0, 8);
          // nothing aimed fires from closer than 110 px (DESIGN.md §11): the volley is skipped
          if (Phaser.Math.Distance.BetweenPoints(from, b.player) >= LIMITS.MIN_FIRE_DISTANCE) b.fan(from, 5, 20, 85, 'orb');
        },
      ],
    },
    {
      threads: [
        swing,
        function* (b) {
          yield* b.telegraph(b.body, 800, 1.8);
          const start = b.aim() + Math.PI / 2;
          for (let i = 0; i < 12; i++) {
            const a = start + ((18 * Math.PI) / 180) * i;
            b.shoot(b.at(0, 4), a, 70);
            b.shoot(b.at(0, 4), a + Math.PI, 70);
            yield 0.25;
          }
          yield 2;
        },
      ],
    },
  ],
  onCalm(b) {
    // tilts back like a pillow and lets go of its wish star
    b.scene.tweens.add({ targets: b.body, angle: -28, y: b.y - 6, duration: 900, ease: 'Sine.easeOut' });
    if (b.overlay) b.scene.tweens.add({ targets: b.overlay, alpha: 0, duration: 900 });
    b.scene.tweens.add({ targets: b.body, alpha: 0, y: b.y - 40, duration: 900, delay: 1100, ease: 'Sine.easeIn' });
    return 2.2;
  },
};
