import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W } from '../config';
import { t } from '../core/i18n';
import { reducedMotion } from '../core/settings';
import { audio } from '../audio/AudioDirector';
import { canvasTexture } from '../gfx/pixelart';
import { PALETTE, hex, textStyle } from '../theme/theme';
import { uiPx } from './RichText';

/** 5×7 side letters, drawn at 2× on the cassette label. */
const SIDE_GLYPH: Record<'A' | 'B', string[]> = {
  A: ['.xxx.', 'x...x', 'x...x', 'xxxxx', 'x...x', 'x...x', 'x...x'],
  B: ['xxxx.', 'x...x', 'x...x', 'xxxx.', 'x...x', 'x...x', 'xxxx.'],
};

const CW = 64;
const CH = 40;
const SCALE = 2;

/**
 * The tape itself, 64×40: velvet shell with an ink rim and smoke edge, a cream label with the
 * peach J-card stripe and the side letter, two reel windows with cream hubs, and the head opening.
 */
function ensureCassetteTextures(scene: Phaser.Scene): void {
  for (const side of ['A', 'B'] as const) {
    const key = `flip_cassette_${side}`;
    if (scene.textures.exists(key)) continue;
    canvasTexture(scene, key, CW, CH, (ctx) => {
      const px = (x: number, y: number, w: number, h: number, c: number, a = 1) => {
        ctx.globalAlpha = a;
        ctx.fillStyle = hex(c);
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 1;
      };
      // shell with notched corners
      px(2, 0, CW - 4, CH, PALETTE.ink);
      px(0, 2, CW, CH - 4, PALETTE.ink);
      px(1, 1, CW - 2, CH - 2, PALETTE.ink);
      px(2, 1, CW - 4, CH - 2, PALETTE.smoke);
      px(1, 2, CW - 2, CH - 4, PALETTE.smoke);
      px(2, 2, CW - 4, CH - 4, PALETTE.velvet);
      // label with the peach J-card stripe
      px(5, 4, 54, 24, PALETTE.cream);
      px(5, 4, 54, 3, PALETTE.peach);
      // side letter at the label's left (5×7 glyph, rows doubled)
      SIDE_GLYPH[side].forEach((row, y) => [...row].forEach((ch, x) => ch === 'x' && px(8 + x, 9 + y * 2, 1, 2, PALETTE.velvet)));
      // reel window with two cream hubs
      px(17, 11, 30, 10, PALETTE.ink);
      px(18, 12, 28, 8, PALETTE.midnight);
      for (const hx of [23, 40]) {
        px(hx - 3, 13, 6, 6, PALETTE.cream);
        px(hx - 1, 15, 2, 2, PALETTE.ink);
      }
      // handwriting: the title line under the window, a few notes on the right
      for (let x = 17; x < 47; x += 2) px(x, 24, 1, 1, PALETTE.smoke, 0.8);
      for (const y of [11, 14, 17, 20]) px(50, y, 6, 1, PALETTE.smoke, 0.6);
      // the trapezoid head opening and its screws
      px(14, CH - 9, CW - 28, 7, PALETTE.duskPlum);
      px(16, CH - 11, CW - 32, 2, PALETTE.duskPlum);
      for (const sx of [5, CW - 6]) px(sx, CH - 6, 1, 1, PALETTE.smoke);
      px(CW / 2, 2, 1, 1, PALETTE.smoke);
    });
  }
}

/**
 * "Kassette umdrehen / Flipping the tape" between A2 and B1 (DESIGN.md §1, §3, §13 #4): the cassette
 * ejects, turns over with a soft clack and clicks back in (1.6 s); the music winds down with a tape
 * stop meanwhile and wows back up as side B begins. Then "SIDE B" holds briefly and the overlay
 * fades (≈ 2.5 s in all). Reduced motion: plain cross-fades of side A → side B, no movement.
 * Calls `onDone` once, after the overlay is gone.
 */
export function showCassetteFlip(scene: Phaser.Scene, onDone: () => void): void {
  ensureCassetteTextures(scene);
  const d = DEPTH.OVERLAY + 20;
  const cx = GAME_W / 2;
  const cy = GAME_H / 2 - 20;
  const veil = scene.add.tileSprite(0, 0, GAME_W, GAME_H, 'dither_ink').setOrigin(0).setDepth(d).setAlpha(0);
  const tape = scene.add.image(cx, cy, 'flip_cassette_A').setScale(SCALE).setDepth(d + 1).setAlpha(0);
  const tapeB = scene.add.image(cx, cy, 'flip_cassette_B').setScale(SCALE).setDepth(d + 1).setAlpha(0);
  const caption = scene.add.text(cx, cy + CH + 18, t('flip_tape'), textStyle('body', { fontSize: uiPx(20), color: 'rgba(251,240,218,0.8)' })).setOrigin(0.5).setDepth(d + 1).setAlpha(0);
  const sideB = scene.add.text(cx, cy + CH + 18, t('side_b'), textStyle('heading', { color: hex(PALETTE.cream) })).setOrigin(0.5).setDepth(d + 1).setAlpha(0);
  const all = [veil, tape, tapeB, caption, sideB];
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    for (const o of all) o.destroy();
    onDone();
  };
  const fadeOutAll = (delay: number) =>
    scene.tweens.add({ targets: [veil, tape, tapeB, sideB, caption], alpha: 0, duration: 300, delay, onComplete: finish });

  audio.tapeStop(true);
  audio.sfx('pause');

  if (reducedMotion()) {
    scene.tweens.add({ targets: veil, alpha: 0.6, duration: 300 });
    scene.tweens.add({ targets: [tape, caption], alpha: 1, duration: 300 });
    scene.time.delayedCall(900, () => {
      scene.tweens.add({ targets: [tape, caption], alpha: 0, duration: 300 });
      scene.tweens.add({ targets: tapeB, alpha: 1, duration: 300 });
      // the caption and "SIDE B" share one spot: the new words come only once the old ones are gone
      scene.tweens.add({ targets: sideB, alpha: 1, duration: 200, delay: 300 });
      audio.sfx('uiSelect');
      audio.tapeStop(false);
    });
    fadeOutAll(1900);
    return;
  }

  const up = cy - 36;
  scene.tweens.add({ targets: veil, alpha: 0.6, duration: 300 });
  scene.tweens.add({ targets: caption, alpha: 1, duration: 300 });
  tape.setY(cy + 6);
  scene.tweens.chain({
    targets: tape,
    tweens: [
      // eject: the tape pops up out of the deck
      { alpha: 1, y: cy, duration: 200, ease: 'Sine.easeOut' },
      { y: up, duration: 300, ease: 'Cubic.easeOut' },
      // turn over: squash to the edge, swap sides, open out
      { scaleX: 0, duration: 380, ease: 'Sine.easeIn', onComplete: () => audio.sfx('uiMove') },
    ],
    onComplete: () => {
      tape.setVisible(false);
      tapeB.setPosition(cx, up).setScale(0, SCALE).setAlpha(1);
      scene.tweens.chain({
        targets: tapeB,
        tweens: [
          { scaleX: SCALE, duration: 380, ease: 'Sine.easeOut' },
          // back into the deck with a click
          {
            y: cy,
            duration: 340,
            ease: 'Cubic.easeIn',
            onComplete: () => {
              audio.sfx('uiSelect');
              audio.tapeStop(false);
              // one after the other: caption and "SIDE B" share one spot and must never overprint
              scene.tweens.add({ targets: caption, alpha: 0, duration: 200, onComplete: () => {
                scene.tweens.add({ targets: sideB, alpha: 1, duration: 250 });
              } });
            },
          },
          // a one-pixel settle, then hold
          { y: cy + 1, duration: 60, yoyo: true },
        ],
        onComplete: () => fadeOutAll(700),
      });
    },
  });
}
