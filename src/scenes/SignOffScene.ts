import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { GAME_H, GAME_W } from '../config';
import { t, tr } from '../core/i18n';
import { audio } from '../audio/AudioDirector';
import { reducedMotion } from '../core/settings';
import { save } from '../core/save';
import { STAGES } from '../data/stages';
import { BOSSES } from '../data/bosses';
import { placeHut } from '../gfx/hut';
import { canvasTexture } from '../gfx/pixelart';
import { DAWN_HANDOFF_RGB } from '../game/Finale';
import { uiPx } from '../ui/RichText';
import { touchFirst } from '../ui/device';
import { PALETTE, hex, textStyle } from '../theme/theme';

export interface SignOffData {
  /**
   * Arriving from the B2 finale: the in-game dawn already ran, so the sky starts most of the way to
   * morning, the dawn song keeps playing, and the liner notes roll as the closing credits (§8).
   */
  dawn?: boolean;
}

/** Liner-notes roll: the window it scrolls through (between the title and the hut), speed, fade band, ink backing. */
const ROLL = { top: 214, bottom: 348, speed: 12, fade: 22, gap: 6, pageSec: 5, bandW: 332, bandRamp: 14, bandAlpha: 0.42 };

/**
 * "Sendeschluss / Sign-off" (DESIGN.md §1, §2): dawn fades in over ≥ 3 s, the ON AIR lamp goes dark,
 * the window light goes out, and the station thanks you for listening. After the finale the liner
 * notes ("Begleitheft") roll as the closing credits: tonight's programme, who was sung to sleep, and
 * the credits — slowly (12 px/s), fading at the edges; with reduced motion they turn page by page.
 */
export class SignOffScene extends BaseScene {
  private ready = false;
  private roll: Phaser.GameObjects.Text[] = [];
  private rollOn = false;

  constructor() {
    super('SignOff');
  }

  create(data: SignOffData = {}): void {
    this.initBase();
    this.ready = false;
    this.roll = [];
    this.rollOn = false;
    const fromDawn = !!data.dawn;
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
    const sub = this.add.text(GAME_W / 2, 176, t('signoff_sub'), textStyle('body', { fontSize: uiPx(20) })).setOrigin(0.5).setAlpha(0);
    const lines: Phaser.GameObjects.GameObject[] = [title, sub];
    // the demo cassette ends after its last available track
    if (STAGES.length < 4) lines.push(this.add.text(GAME_W / 2, 206, t('demo_end'), textStyle('small', { fontSize: uiPx(16), wordWrap: { width: 300 }, align: 'center' })).setOrigin(0.5, 0).setAlpha(0));
    // the night's sky as four stars (one per constellation), not a counter (§0.4), on a soft ink band
    // so the stars and the hint stay readable on the bright morning (≥ 3:1)
    softBand(this, 'signoff_hint_band', 248, 84, 0.6);
    lines.push(this.add.image(GAME_W / 2, 582, 'signoff_hint_band').setAlpha(0));
    const earned = Object.values(save.data.sky.constellations).map((c) => c.earned);
    earned.forEach((on, i) => {
      const star = this.add.image(Math.round(GAME_W / 2 + (i - (earned.length - 1) / 2) * 22), 562, 'icon_star').setAlpha(0);
      if (!on) star.setTint(PALETTE.smoke);
      lines.push(star);
    });
    // phones have no fire button: a tap goes on (§12)
    lines.push(this.add.text(GAME_W / 2, 600, t(touchFirst() ? 'tap_continue' : 'postcard_back'), textStyle('small', { fontSize: uiPx(16) })).setOrigin(0.5).setAlpha(0));

    // after the finale the dawn song simply plays on (the same song is not restarted)
    if (!fromDawn) audio.stopMusic();
    audio.playSongById('dawn');
    const rm = reducedMotion();
    const dawnMs = rm ? 3000 : 6000;
    if (fromDawn) {
      // the game's own dawn already ran: pick the morning up most of the way there
      dawn.setAlpha(0.6);
      sun.setAlpha(0.25).setY(400);
    }
    this.tweens.add({ targets: dawn, alpha: 1, duration: dawnMs, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: sun, alpha: 0.5, y: 380, duration: dawnMs, ease: 'Sine.easeOut' });
    this.time.delayedCall(dawnMs * 0.6, () => {
      lamp.setTexture('onair_off');
      audio.sfx('bell');
      this.tweens.add({ targets: glow, alpha: 0, duration: 1200 });
    });
    this.tweens.add({ targets: lines, alpha: 1, duration: 900, delay: dawnMs * 0.7 });
    this.time.delayedCall(dawnMs * 0.7 + 900, () => {
      this.ready = true;
      this.inputCtl.flush();
      if (fromDawn) this.startLinerNotes(rm);
    });
    this.input.on('pointerdown', () => this.done());
    // after the finale the game faded out through a dusk rose: pick the picture up from the same colour
    if (fromDawn) this.fadeIn(900, DAWN_HANDOFF_RGB);
    else this.fadeIn(900);
    (window as unknown as { __ok: string }).__ok = 'signoff';
  }

  /** The closing credits: lines from the liner notes, tonight's programme and the calmed sleep thieves. */
  private linerNotes(): { text: string; head?: boolean }[] {
    const lines: { text: string; head?: boolean }[] = [{ text: t('notes_credits_h'), head: true }, { text: t('notes_credits_1') }, { text: '' }];
    lines.push({ text: tr({ de: 'Heute Nacht im Programm', en: "Tonight's programme" }), head: true });
    for (const st of STAGES) lines.push({ text: `${st.side} · ${tr(st.name)}` });
    lines.push({ text: '' }, { text: tr({ de: 'In den Schlaf gesungen', en: 'Sung to sleep' }), head: true });
    for (const st of STAGES) {
      for (const id of [st.midBoss, st.boss]) {
        const def = BOSSES[id];
        if (def) lines.push({ text: tr(def.name) });
      }
    }
    lines.push({ text: '' });
    for (const k of ['notes_credits_2', 'notes_credits_3', 'notes_credits_4', 'notes_credits_5'] as const) lines.push({ text: t(k) });
    lines.push({ text: '' }, { text: t('notes_credits_6') }, { text: t('slogan') });
    return lines;
  }

  /** Lays the liner notes out below the roll window (rolling) or as pages (reduced motion). */
  private startLinerNotes(rm: boolean): void {
    // a soft ink band behind the window keeps the cream lines readable on the bright morning sky
    softBand(this, 'signoff_notes_band', ROLL.bandW, ROLL.bottom - ROLL.top + 12, ROLL.bandAlpha);
    const band = this.add.image(GAME_W / 2, (ROLL.top + ROLL.bottom) / 2, 'signoff_notes_band').setAlpha(0);
    this.tweens.add({ targets: band, alpha: 1, duration: 1200, ease: 'Sine.easeInOut' });
    // headings in the label face, lines in the body face; both cream, the station's own voice
    const texts = this.linerNotes().map(({ text, head }) =>
      this.add
        .text(GAME_W / 2, 0, text, textStyle(head ? 'label' : 'body', { fontSize: uiPx(16), wordWrap: { width: 300 }, align: 'center' }))
        .setOrigin(0.5, 0)
        .setAlpha(0),
    );
    if (!rm) {
      let y = ROLL.bottom + 4;
      for (const tx of texts) {
        tx.setY(y);
        y += Math.max(10, tx.height) + ROLL.gap;
      }
      this.roll = texts;
      this.rollOn = true;
      return;
    }
    // reduced motion: page after page, cross-faded, no scrolling
    const pages: Phaser.GameObjects.Text[][] = [[]];
    let h = 0;
    for (const tx of texts) {
      const th = Math.max(10, tx.height) + ROLL.gap;
      if (h + th > ROLL.bottom - ROLL.top && pages[pages.length - 1].length) {
        pages.push([]);
        h = 0;
      }
      tx.setY(ROLL.top + h);
      h += th;
      pages[pages.length - 1].push(tx);
    }
    pages.forEach((page, i) => {
      const at = i * ROLL.pageSec * 1000;
      this.tweens.add({ targets: page, alpha: 1, duration: 600, delay: at });
      if (i < pages.length - 1) this.tweens.add({ targets: page, alpha: 0, duration: 600, delay: at + ROLL.pageSec * 1000 - 600 });
    });
  }

  /** Rolls the liner notes up through their window; lines fade in and out at its edges. */
  private updateRoll(dt: number): void {
    if (!this.rollOn) return;
    for (const tx of this.roll) {
      tx.y -= ROLL.speed * dt;
      const mid = tx.y + tx.height / 2;
      tx.setAlpha(Phaser.Math.Clamp(Math.min((mid - ROLL.top) / ROLL.fade, (ROLL.bottom - mid) / ROLL.fade), 0, 1));
    }
    // the roll comes to rest with the slogan in the middle of the window
    const end = this.roll[this.roll.length - 1];
    if (!end || end.y + end.height / 2 <= (ROLL.top + ROLL.bottom) / 2) this.rollOn = false;
  }

  private done(): void {
    if (!this.ready) return;
    this.ready = false;
    audio.stopMusic();
    const has = (k: string) => !!(this.scene.manager.keys as Record<string, unknown>)[k];
    this.fadeTo(() => this.scene.start(has('NightSky') ? 'NightSky' : 'Title', { returnTo: 'Title' }), 900);
  }

  override update(_time: number, deltaMs: number): void {
    this.updateRoll(Math.min(deltaMs, 50) / 1000);
    this.inputCtl.update();
    if (!this.ready) return;
    if (this.inputCtl.consumeMenu().includes('confirm') || this.inputCtl.consumePause()) this.done();
  }
}

/** A soft ink band (edges ramp out over ROLL.bandRamp px) that keeps cream text readable on the morning sky. */
function softBand(scene: Phaser.Scene, key: string, w: number, h: number, alpha: number): void {
  canvasTexture(scene, key, w, h, (ctx, cw, ch) => {
    const img = ctx.createImageData(cw, ch);
    const ink = Phaser.Display.Color.IntegerToColor(PALETTE.ink);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const edge = Math.min(1, y / ROLL.bandRamp, (ch - 1 - y) / ROLL.bandRamp, x / ROLL.bandRamp, (cw - 1 - x) / ROLL.bandRamp);
        const i = (y * cw + x) * 4;
        img.data[i] = ink.red;
        img.data[i + 1] = ink.green;
        img.data[i + 2] = ink.blue;
        img.data[i + 3] = Math.round(255 * alpha * Math.max(0, edge));
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}
