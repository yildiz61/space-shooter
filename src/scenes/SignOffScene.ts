import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { GAME_H, GAME_W } from '../config';
import { t } from '../core/i18n';
import { audio } from '../audio/AudioDirector';
import { reducedMotion } from '../core/settings';
import { save } from '../core/save';
import { STAGES } from '../data/stages';
import { placeHut } from '../gfx/hut';
import { canvasTexture } from '../gfx/pixelart';
import { PALETTE, hex, textStyle } from '../theme/theme';

/**
 * "Sendeschluss / Sign-off" (DESIGN.md §1, §2): dawn fades in over ≥ 3 s, the ON AIR lamp goes dark,
 * the window light goes out, and the station thanks you for listening.
 */
export class SignOffScene extends BaseScene {
  private ready = false;

  constructor() {
    super('SignOff');
  }

  create(): void {
    this.initBase();
    this.ready = false;
    canvasTexture(this, 'sky_night_signoff', GAME_W, GAME_H, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, hex(PALETTE.ink));
      g.addColorStop(1, hex(PALETTE.duskPlum));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    canvasTexture(this, 'sky_dawn', GAME_W, GAME_H, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, hex(PALETTE.velvet));
      g.addColorStop(0.55, hex(PALETTE.dawnTop));
      g.addColorStop(1, hex(PALETTE.lampAmber));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // ordered dither so the bright gradient stays soft and printed
      ctx.fillStyle = 'rgba(13,11,30,0.06)';
      for (let y = 0; y < h; y += 2) for (let x = (y / 2) % 2; x < w; x += 2) ctx.fillRect(x, y, 1, 1);
    });
    this.add.image(0, 0, 'sky_night_signoff').setOrigin(0);
    const dawn = this.add.image(0, 0, 'sky_dawn').setOrigin(0).setAlpha(0);
    const sun = this.add.image(GAME_W / 2, 420, 'glow96').setTint(PALETTE.cream).setAlpha(0).setScale(2);
    const { lamp, glow } = placeHut(this, GAME_W / 2, 470, 5);

    const title = this.add.text(GAME_W / 2, 140, t('signoff'), textStyle('title')).setOrigin(0.5).setAlpha(0);
    const sub = this.add.text(GAME_W / 2, 176, t('signoff_sub'), textStyle('body', { fontSize: '20px' })).setOrigin(0.5).setAlpha(0);
    const lines: Phaser.GameObjects.Text[] = [title, sub];
    // the demo cassette ends after its last available track
    if (STAGES.length < 4) lines.push(this.add.text(GAME_W / 2, 206, t('demo_end'), textStyle('small', { wordWrap: { width: 300 }, align: 'center' })).setOrigin(0.5, 0).setAlpha(0));
    const lit = Object.values(save.data.sky.constellations).filter((c) => c.earned).length;
    lines.push(this.add.text(GAME_W / 2, 560, `${lit} / 4`, textStyle('label', { color: hex(PALETTE.starGold) })).setOrigin(0.5).setAlpha(0));
    const icon = this.add.image(GAME_W / 2 - 34, 560, 'icon_star').setAlpha(0);
    lines.push(this.add.text(GAME_W / 2, 600, t('postcard_back'), textStyle('small')).setOrigin(0.5).setAlpha(0));

    audio.stopMusic();
    audio.playSongById('dawn');
    const rm = reducedMotion();
    const dawnMs = rm ? 3000 : 6000;
    this.tweens.add({ targets: dawn, alpha: 1, duration: dawnMs, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: sun, alpha: 0.5, y: 380, duration: dawnMs, ease: 'Sine.easeOut' });
    this.time.delayedCall(dawnMs * 0.6, () => {
      lamp.setTexture('onair_off');
      audio.sfx('bell');
      this.tweens.add({ targets: glow, alpha: 0, duration: 1200 });
    });
    this.tweens.add({ targets: [...lines, icon], alpha: 1, duration: 900, delay: dawnMs * 0.7 });
    this.time.delayedCall(dawnMs * 0.7 + 900, () => {
      this.ready = true;
      this.inputCtl.flush();
    });
    this.input.on('pointerdown', () => this.done());
    this.fadeIn(900);
    (window as unknown as { __ok: string }).__ok = 'signoff';
  }

  private done(): void {
    if (!this.ready) return;
    this.ready = false;
    audio.stopMusic();
    const has = (k: string) => !!(this.scene.manager.keys as Record<string, unknown>)[k];
    this.fadeTo(() => this.scene.start(has('NightSky') ? 'NightSky' : 'Title', { returnTo: 'Title' }), 900);
  }

  override update(): void {
    this.inputCtl.update();
    if (!this.ready) return;
    if (this.inputCtl.consumeMenu().includes('confirm') || this.inputCtl.consumePause()) this.done();
  }
}
