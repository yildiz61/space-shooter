import Phaser from 'phaser';
import { DEPTH, GAME_W } from '../config';
import type { StageDef } from '../data/types';
import { PALETTE, hex, textStyle } from '../theme/theme';
import { t, tr } from '../core/i18n';
import { reducedMotion, settings } from '../core/settings';
import { uiPx } from './RichText';

/**
 * J-card style stage card (DESIGN.md §3): "SIDE A · TRACK 1 / Tuning In / ♪ 74 BPM · 23:00".
 * Slides in like a cassette inlay, holds, slides out (2.5 s). Reduced motion: a 300 ms fade.
 */
export function showStageCard(scene: Phaser.Scene, stage: StageDef): void {
  const y = 250;
  const c = scene.add.container(GAME_W / 2, y).setDepth(DEPTH.OVERLAY);
  // "Großer Text" (§11): 24 px lines need a wider, taller card
  const large = settings.get('largeText');
  const w = large ? 300 : 260;
  const h = large ? 104 : 92;
  const bg = scene.add.nineslice(0, 0, 'panel', undefined, w, h, 4, 4, 4, 4);
  // J-card spine stripe
  const spine = scene.add.rectangle(-w / 2 + 14, 0, 10, h - 8, PALETTE.peach, 0.9);
  const side = stage.side.charAt(0);
  const track = stage.side.charAt(1);
  const l1 = scene.add.text(-w / 2 + 28, large ? -32 : -30, t('side_track', { side, n: track }), textStyle('label', { fontSize: uiPx(16), color: hex(PALETTE.seaGlass) })).setOrigin(0, 0.5);
  const l2 = scene.add.text(-w / 2 + 28, -4, tr(stage.name), textStyle('heading')).setOrigin(0, 0.5);
  const hh = Math.floor(stage.clockStart / 60) % 24;
  const mm = stage.clockStart % 60;
  const y3 = large ? 30 : 26;
  const note = scene.add.image(-w / 2 + 34, y3, 'icon_note');
  const l3 = scene.add.text(-w / 2 + 44, y3, `${stage.bpm} BPM · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, textStyle('body', { fontSize: uiPx(16), color: 'rgba(251,240,218,0.7)' })).setOrigin(0, 0.5);
  c.add([bg, spine, l1, l2, note, l3]);
  if (reducedMotion()) {
    c.setAlpha(0);
    scene.tweens.add({ targets: c, alpha: 1, duration: 300, hold: 2200, yoyo: true, onComplete: () => c.destroy() });
    return;
  }
  c.x = -w;
  scene.tweens.chain({
    targets: c,
    tweens: [
      { x: GAME_W / 2, duration: 450, ease: 'Cubic.easeOut' },
      { x: GAME_W / 2, duration: 1700 },
      { x: GAME_W + w, duration: 450, ease: 'Cubic.easeIn' },
    ],
    onComplete: () => c.destroy(),
  });
}
