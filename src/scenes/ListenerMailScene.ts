import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { DEPTH, GAME_H, GAME_W, LIMITS } from '../config';
import { t, tr } from '../core/i18n';
import { reducedMotion } from '../core/settings';
import { audio } from '../audio/AudioDirector';
import { PERK_BY_ID } from '../data/perks';
import { run, type MailCard } from '../game/RunState';
import { Rng } from '../core/rng';
import { InputController } from '../core/input';
import { RichText, uiPx } from '../ui/RichText';
import { inputDevice } from '../ui/device';
import { settings } from '../core/settings';
import { FONTS, PALETTE, THEME, hex, textStyle } from '../theme/theme';
import type { GameScene } from './GameScene';

interface CardView {
  c: Phaser.GameObjects.Container;
  frame: Phaser.GameObjects.Graphics;
  card: MailCard;
  baseY: number;
}

const CW = 300;
/** Card layout: normal text, and taller cards for "Großer Text" (24 px: up to three description lines). */
const LAYOUT = {
  normal: { ch: 104, y0: 170, gap: 14, title: 64, lv: 92, reroll: 530, hint: 560, nameY: 22, descY: 56 },
  large: { ch: 128, y0: 150, gap: 10, title: 42, lv: 68, reroll: 540, hint: 588, nameY: 20, descY: 40 },
} as const;
/** Keys that confirm a card: a held one (key repeat) must never pick (§9, LIMITS.LEVELUP_INPUT_LOCK_MS). */
const CONFIRM_CODES = new Set(['Enter', 'Space', 'KeyZ', 'KeyJ']);

/**
 * Level-up "Hörerpost / Listener Mail" (DESIGN.md §3, §9). Three postcards slide up over an ink
 * dither; input is locked for 500 ms so a held fire button never picks a card; the chosen card is
 * posted upward with a postmark "plop". "Change Station" redraws once per stage.
 * (Cards are landscape postcards stacked vertically so 16 px text always fits.)
 */
export class ListenerMailScene extends BaseScene {
  private views: CardView[] = [];
  private index = 0;
  private lockUntil = 0;
  private done = false;
  private rerollText!: Phaser.GameObjects.Text;
  private rng = new Rng(Date.now() & 0xffff);
  private L: (typeof LAYOUT)['normal' | 'large'] = LAYOUT.normal;
  /** A confirm key is held down from before the mail opened (its key repeat arrives here). */
  private confirmHeld = false;

  constructor() {
    super('ListenerMail');
  }

  create(data: { cards: MailCard[] }): void {
    this.initBase();
    this.done = false;
    this.index = 0;
    this.views = [];
    this.confirmHeld = false;
    this.L = settings.get('largeText') ? LAYOUT.large : LAYOUT.normal;
    const L = this.L;
    // above the HUD: the veil dims it and keeps its buttons from taking taps during the choice
    this.scene.bringToTop();
    // ink dither veil at 60 %
    const veil = this.add.tileSprite(0, 0, GAME_W, GAME_H, 'dither_ink').setOrigin(0).setDepth(DEPTH.OVERLAY).setAlpha(0.6);
    veil.setInteractive();
    const title = this.add.text(GAME_W / 2, L.title, t('mail_title'), textStyle('heading')).setOrigin(0.5).setDepth(DEPTH.OVERLAY + 1);
    const lv = this.add.text(GAME_W / 2, L.lv, `${t('lv')} ${run.level}`, textStyle('label', { fontSize: uiPx(16), color: hex(PALETTE.seaGlass) })).setOrigin(0.5).setDepth(DEPTH.OVERLAY + 1);
    this.rerollText = this.add
      .text(GAME_W / 2, L.reroll, '', textStyle('body', { fontSize: uiPx(16), color: THEME.css.textDim }))
      .setOrigin(0.5)
      .setDepth(DEPTH.OVERLAY + 1)
      .setInteractive({ useHandCursor: true });
    this.rerollText.on('pointerdown', () => this.reroll());
    // "{icon:back}{icon:play} choose · fire confirms" — or the tap version on touch screens
    const touch = InputController.touchSeen;
    const hint = new RichText(this, GAME_W / 2, L.hint, t(touch ? 'mail_hint_touch' : 'mail_hint'), textStyle('body', { fontSize: uiPx(16), color: 'rgba(251,240,218,0.6)' }), { wrapWidth: 330, align: 'center' })
      .setOrigin(0.5)
      .setDepth(DEPTH.OVERLAY + 1);
    // the veil settles first (150 ms), then the cards come; with reduced motion all of it is a 300 ms fade
    const fade = reducedMotion() ? 300 : 150;
    for (const o of [veil, title, lv, this.rerollText, hint]) {
      const to = o.alpha;
      o.setAlpha(0);
      this.tweens.add({ targets: o, alpha: to, duration: fade });
    }
    this.build(data.cards);
    // Clock.now only advances in the scene's update: in create it still holds a stale time
    this.lockUntil = this.game.loop.time + LIMITS.LEVELUP_INPUT_LOCK_MS;
    // a fire key held through the level-up reaches us as key repeat: it never picks a card
    const kb = this.input.keyboard;
    const onDown = (ev: KeyboardEvent) => {
      if (ev.repeat && CONFIRM_CODES.has(ev.code)) this.confirmHeld = true;
    };
    const onUp = (ev: KeyboardEvent) => {
      if (CONFIRM_CODES.has(ev.code)) this.confirmHeld = false;
    };
    kb?.on('keydown', onDown);
    kb?.on('keyup', onUp);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      kb?.off('keydown', onDown);
      kb?.off('keyup', onUp);
    });
  }

  private build(cards: MailCard[]): void {
    for (const v of this.views) v.c.destroy();
    this.views = [];
    const L = this.L;
    const CH = L.ch;
    cards.forEach((card, i) => {
      const y = L.y0 + i * (CH + L.gap);
      const c = this.add.container(GAME_W / 2, y).setDepth(DEPTH.OVERLAY + 2);
      const g = this.add.graphics();
      g.fillStyle(PALETTE.ink, 1).fillRect(-CW / 2 - 1, -CH / 2 - 1, CW + 2, CH + 2);
      g.fillStyle(PALETTE.peach, 1).fillRect(-CW / 2, -CH / 2, CW, CH);
      g.fillStyle(PALETTE.cream, 1).fillRect(-CW / 2 + 3, -CH / 2 + 3, CW - 6, CH - 6);
      // stamp with a star postmark
      g.fillStyle(PALETTE.peach, 1).fillRect(CW / 2 - 34, -CH / 2 + 8, 24, 28);
      g.lineStyle(1, PALETTE.smoke, 0.6).strokeCircle(CW / 2 - 30, -CH / 2 + 30, 10);
      const frame = this.add.graphics();
      const { icon, name, desc, rank, max } = this.describe(card);
      const ic = this.add.image(-CW / 2 + 26, -CH / 2 + 30, icon).setScale(2).setTint(card.kind === 'perk' ? PALETTE.velvet : 0xffffff);
      const stampStar = this.add.image(CW / 2 - 22, -CH / 2 + 22, 'icon_star');
      const nm = this.add.text(-CW / 2 + 50, -CH / 2 + L.nameY, name, textStyle('heading', { fontSize: uiPx(16), color: hex(PALETTE.velvet) })).setOrigin(0, 0.5).setShadow(0, 0, 'rgba(0,0,0,0)');
      // a long name ("Rauschunterdrückung" at 24 px) stops short of the stamp: the narrower body face first
      const room = CW / 2 - 38 - nm.x;
      if (nm.width > room) nm.setFontFamily(FONTS.body);
      if (nm.width > room) nm.setScale(room / nm.width);
      const ds = this.add
        .text(-CW / 2 + 14, -CH / 2 + L.descY, desc, textStyle('body', { fontSize: uiPx(16), color: hex(PALETTE.ink), wordWrap: { width: CW - 60 } }))
        .setOrigin(0, 0)
        .setShadow(0, 0, 'rgba(0,0,0,0)');
      const pips = this.add.graphics();
      for (let k = 0; k < max; k++) {
        const x = CW / 2 - 14 - (max - k) * 9;
        const yy = CH / 2 - 14;
        if (k < rank) pips.fillStyle(PALETTE.seaGlass, 1).fillRect(x, yy, 6, 6);
        else if (k === rank) pips.fillStyle(PALETTE.peach, 1).fillRect(x, yy, 6, 6);
        else pips.lineStyle(1, PALETTE.smoke, 1).strokeRect(x + 0.5, yy + 0.5, 5, 5);
      }
      c.add([g, frame, ic, stampStar, nm, ds, pips]);
      c.setSize(CW, CH).setInteractive();
      c.on('pointerdown', () => {
        if (this.time.now < this.lockUntil) return;
        if (this.index === i) this.choose();
        else this.select(i);
      });
      const v: CardView = { c, frame, card, baseY: y };
      this.views.push(v);
      c.alpha = 0;
      if (reducedMotion()) {
        // §3: with reduced motion a 300 ms cross-fade replaces the fly-in (no movement)
        this.tweens.add({ targets: c, alpha: 1, duration: 300 });
      } else {
        c.y = GAME_H + 80;
        this.tweens.add({ targets: c, y, alpha: 1, duration: 300, delay: 150 + i * 80, ease: 'Cubic.easeOut' });
      }
    });
    this.select(0, true);
    // the tap target reads plainly on touch; keyboards and pads see their own key (§12: pad Y)
    const dev = inputDevice(this);
    const label = dev === 'touch' ? t('mail_reroll') : dev === 'pad' ? t('mail_reroll_pad') : t('mail_reroll_key');
    this.rerollText.setText(run.rerollsLeft > 0 ? label : '').setVisible(run.rerollsLeft > 0);
  }

  private describe(card: MailCard): { icon: string; name: string; desc: string; rank: number; max: number } {
    if (card.kind === 'tea') return { icon: 'icon_cup', name: t('mail_tea'), desc: t('mail_tea_desc'), rank: 0, max: 0 };
    if (card.kind === 'shower') return { icon: 'icon_star', name: t('mail_shower'), desc: t('mail_shower_desc'), rank: 0, max: 0 };
    const def = PERK_BY_ID[card.id];
    const rank = run.rank(card.id);
    return { icon: def.icon, name: tr(def.name), desc: tr(def.desc[Math.min(rank, def.desc.length - 1)]), rank, max: def.maxStacks };
  }

  private select(i: number, silent = false): void {
    this.index = Phaser.Math.Wrap(i, 0, this.views.length);
    const CH = this.L.ch;
    this.views.forEach((v, k) => {
      v.frame.clear();
      if (k === this.index) v.frame.lineStyle(2, PALETTE.seaGlass, 1).strokeRect(-CW / 2 - 3, -CH / 2 - 3, CW + 6, CH + 6);
    });
    if (!silent) audio.sfx('uiMove');
  }

  private reroll(): void {
    if (this.done || run.rerollsLeft <= 0 || this.time.now < this.lockUntil) return;
    run.rerollsLeft--;
    audio.sfx('tune');
    this.build(run.drawMail(this.rng));
    this.lockUntil = this.time.now + 300;
  }

  private choose(): void {
    if (this.done) return;
    this.done = true;
    const v = this.views[this.index];
    audio.sfx('postmark');
    const game = this.scene.get('Game') as GameScene;
    game.applyMail(v.card);
    // postmark plop, then the card is posted upward
    const mark = this.add.image(v.c.x + CW / 2 - 30, v.c.y - this.L.ch / 2 + 30, 'fx_ring').setTint(PALETTE.velvet).setDepth(DEPTH.OVERLAY + 3).setScale(0.6);
    const others = this.views.filter((o) => o !== v).map((o) => o.c);
    this.tweens.add({ targets: others, alpha: 0, duration: 200 });
    const finish = () => {
      this.scene.stop();
      game.resumeFromMail();
    };
    if (reducedMotion()) {
      this.time.delayedCall(200, finish);
      return;
    }
    this.tweens.add({ targets: mark, scale: 0.4, duration: 120, yoyo: true });
    this.tweens.add({ targets: [v.c, mark], y: '-=420', alpha: 0, duration: 500, delay: 250, ease: 'Cubic.easeIn', onComplete: finish });
  }

  override update(): void {
    this.inputCtl.update();
    const acts = this.inputCtl.consumeMenu();
    // reroll is its own button (keyboard X / K, pad Y): pad B is "back" and never spends it (§12)
    const reroll = this.inputCtl.consumeReroll();
    this.inputCtl.consumeSpecial();
    if (this.done || this.time.now < this.lockUntil) return;
    for (const a of acts) {
      if (a === 'up' || a === 'left') this.select(this.index - 1);
      else if (a === 'down' || a === 'right') this.select(this.index + 1);
      else if (a === 'confirm' && !this.confirmHeld) this.choose();
    }
    if (reroll) this.reroll();
  }
}
