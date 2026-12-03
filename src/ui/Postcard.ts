import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W } from '../config';
import type { StageDef } from '../data/types';
import { PALETTE, hex, textStyle } from '../theme/theme';
import { t, tr } from '../core/i18n';
import { reducedMotion } from '../core/settings';
import { PERK_BY_ID } from '../data/perks';
import { InputController } from '../core/input';

export interface PostcardInfo {
  stage: StageDef;
  mask: number;
  pinned: { x: number; y: number; big: boolean }[];
  perks: string[];
  onDone: () => void;
}

/**
 * The look-back postcard at the end of a stage (DESIGN.md §9): the constellation with its lit
 * nodes, the pinned sky as a miniature and the icons of the chosen perks. No numbers.
 */
export function showPostcard(scene: Phaser.Scene, info: PostcardInfo): void {
  const W = 300;
  const H = 210;
  const c = scene.add.container(GAME_W / 2, GAME_H / 2 - 20).setDepth(DEPTH.OVERLAY + 5);
  const g = scene.add.graphics();
  // card: ink rim, peach border, cream paper
  g.fillStyle(PALETTE.ink, 1).fillRect(-W / 2 - 1, -H / 2 - 1, W + 2, H + 2);
  g.fillStyle(PALETTE.peach, 1).fillRect(-W / 2, -H / 2, W, H);
  g.fillStyle(PALETTE.cream, 1).fillRect(-W / 2 + 4, -H / 2 + 4, W - 8, H - 8);
  // left: night window with the pinned sky miniature
  const win = { x: -W / 2 + 12, y: -H / 2 + 32, w: 130, h: 160 };
  g.fillStyle(PALETTE.midnight, 1).fillRect(win.x, win.y, win.w, win.h);
  g.fillStyle(PALETTE.starWhite, 0.55);
  for (const p of info.pinned) g.fillRect(Math.round(win.x + (p.x / GAME_W) * win.w), Math.round(win.y + (p.y / GAME_H) * win.h), p.big ? 2 : 1, p.big ? 2 : 1);
  // constellation drawn over the window
  const def = info.stage.constellation;
  const box = { x: win.x + 20, y: win.y + 30, s: 90 };
  const pts = def.nodes.map(([nx, ny]) => ({ x: box.x + (nx / 100) * box.s, y: box.y + (ny / 100) * box.s }));
  for (const [a, b] of def.edges) {
    const lit = info.mask & (1 << a) && info.mask & (1 << b);
    g.lineStyle(1, lit ? PALETTE.starGold : PALETTE.smoke, lit ? 0.8 : 0.3);
    g.lineBetween(pts[a].x, pts[a].y, pts[b].x, pts[b].y);
  }
  pts.forEach((p, i) => {
    const lit = info.mask & (1 << i);
    g.fillStyle(lit ? PALETTE.starGold : PALETTE.smoke, lit ? 1 : 0.5);
    g.fillRect(Math.round(p.x) - (lit ? 1 : 0), Math.round(p.y) - (lit ? 1 : 0), lit ? 3 : 2, lit ? 3 : 2);
  });
  const title = scene.add.text(-W / 2 + 12, -H / 2 + 16, t('stage_clear'), textStyle('label', { color: hex(PALETTE.velvet) })).setOrigin(0, 0.5).setShadow(0, 0, 'rgba(0,0,0,0)');
  const name = scene.add.text(W / 2 - 14, -H / 2 + 40, tr(info.stage.name), textStyle('heading', { color: hex(PALETTE.velvet), align: 'right' })).setOrigin(1, 0.5).setShadow(0, 0, 'rgba(0,0,0,0)');
  const cname = scene.add.text(W / 2 - 14, -H / 2 + 64, tr(def.name), textStyle('body', { color: hex(PALETTE.smoke), align: 'right' })).setOrigin(1, 0.5).setShadow(0, 0, 'rgba(0,0,0,0)');
  // stamp
  const stamp = scene.add.image(W / 2 - 30, H / 2 - 36, 'icon_star').setScale(2);
  // perk icons (no numbers)
  const icons = info.perks.slice(0, 12).map((id, i) => {
    const key = PERK_BY_ID[id]?.icon ?? 'icon_note';
    return scene.add.image(-W / 2 + 156 + (i % 6) * 20, -H / 2 + 96 + Math.floor(i / 6) * 20, key).setTint(PALETTE.velvet);
  });
  const hint = scene.add.text(0, H / 2 + 18, t('postcard_back'), textStyle('body', { color: 'rgba(251,240,218,0.7)' })).setOrigin(0.5);
  c.add([g, title, name, cname, stamp, ...icons, hint]);

  let done = false;
  const input = new InputController(scene);
  const finish = () => {
    if (done) return;
    done = true;
    scene.events.off(Phaser.Scenes.Events.UPDATE, poll);
    input.destroy();
    scene.tweens.add({ targets: c, alpha: 0, y: c.y - 30, duration: reducedMotion() ? 150 : 400, onComplete: () => {
      c.destroy();
      info.onDone();
    } });
  };
  let lock = 0.8;
  const poll = (_t: number, d: number) => {
    lock -= d / 1000;
    input.update();
    const acts = input.consumeMenu();
    if (lock <= 0 && (acts.includes('confirm') || acts.includes('back'))) finish();
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, poll);
  scene.input.once('pointerdown', () => lock <= 0 && finish());
  scene.time.delayedCall(9000, finish);
  if (!reducedMotion()) {
    c.setAlpha(0).setY(c.y + 30);
    scene.tweens.add({ targets: c, alpha: 1, y: c.y - 30, duration: 500, ease: 'Sine.easeOut' });
  }
}
