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
import { RichText } from '../ui/RichText';
import { PALETTE, THEME, hex, textStyle } from '../theme/theme';
import type { GameScene } from './GameScene';

interface CardView {
  c: Phaser.GameObjects.Container;
  frame: Phaser.GameObjects.Graphics;
  card: MailCard;
  baseY: number;
}

const CW = 300;
const CH = 104;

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

  constructor() {
    super('ListenerMail');
  }

  create(data: { cards: MailCard[] }): void {
    this.initBase();
    this.done = false;
    this.index = 0;
    this.views = [];
    // ink dither veil at 60 %
    const veil = this.add.tileSprite(0, 0, GAME_W, GAME_H, 'dither_ink').setOrigin(0).setDepth(DEPTH.OVERLAY).setAlpha(0.6);
    veil.setInteractive();
    this.add.text(GAME_W / 2, 64, t('mail_title'), textStyle('heading')).setOrigin(0.5).setDepth(DEPTH.OVERLAY + 1);
    this.add.text(GAME_W / 2, 92, `${t('lv')} ${run.level}`, textStyle('label', { color: hex(PALETTE.seaGlass) })).setOrigin(0.5).setDepth(DEPTH.OVERLAY + 1);
    this.rerollText = this.add
      .text(GAME_W / 2, 530, '', textStyle('body', { color: THEME.css.textDim }))
      .setOrigin(0.5)
      .setDepth(DEPTH.OVERLAY + 1)
      .setInteractive({ useHandCursor: true });
    this.rerollText.on('pointerdown', () => this.reroll());
    // "{icon:back}{icon:play} choose · fire confirms" — or the tap version on touch screens
    const touch = InputController.touchSeen;
    new RichText(this, GAME_W / 2, 560, t(touch ? 'mail_hint_touch' : 'mail_hint'), textStyle('body', { color: 'rgba(251,240,218,0.6)' })).setOrigin(0.5).setDepth(DEPTH.OVERLAY + 1);
    this.build(data.cards);
    this.lockUntil = this.time.now + LIMITS.LEVELUP_INPUT_LOCK_MS;
  }

  private build(cards: MailCard[]): void {
    for (const v of this.views) v.c.destroy();
    this.views = [];
    cards.forEach((card, i) => {
      const y = 170 + i * (CH + 14);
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
      const nm = this.add.text(-CW / 2 + 50, -CH / 2 + 22, name, textStyle('heading', { fontSize: '16px', color: hex(PALETTE.velvet) })).setOrigin(0, 0.5).setShadow(0, 0, 'rgba(0,0,0,0)');
      const ds = this.add
        .text(-CW / 2 + 14, -CH / 2 + 56, desc, textStyle('body', { color: hex(PALETTE.ink), wordWrap: { width: CW - 60 } }))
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
      if (!reducedMotion()) {
        c.y = GAME_H + 80;
        c.alpha = 0;
        this.tweens.add({ targets: c, y, alpha: 1, duration: 300, delay: i * 80, ease: 'Cubic.easeOut' });
      }
    });
    this.select(0, true);
    // the tap target reads plainly on touch; keyboards see their key
    this.rerollText.setText(run.rerollsLeft > 0 ? (InputController.touchSeen ? t('mail_reroll') : t('mail_reroll_key')) : '').setVisible(run.rerollsLeft > 0);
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
    const mark = this.add.image(v.c.x + CW / 2 - 30, v.c.y - CH / 2 + 30, 'fx_ring').setTint(PALETTE.velvet).setDepth(DEPTH.OVERLAY + 3).setScale(0.6);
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
    if (this.done || this.time.now < this.lockUntil) return;
    for (const a of acts) {
      if (a === 'up' || a === 'left') this.select(this.index - 1);
      else if (a === 'down' || a === 'right') this.select(this.index + 1);
      else if (a === 'confirm') this.choose();
    }
    if (this.inputCtl.consumeSpecial()) this.reroll();
  }
}
