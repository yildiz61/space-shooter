import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { GAME_W } from '../config';
import { t, tr } from '../core/i18n';
import { save } from '../core/save';
import { InputController } from '../core/input';
import { Background } from '../gfx/Background';
import { PostFx } from '../gfx/postfx';
import { WEAPONS } from '../data/weapons';
import { PERKS } from '../data/perks';
import type { StringKey } from '../data/strings';
import { ScrollView } from '../ui/ScrollView';
import { RichText, uiPx } from '../ui/RichText';
import { PALETTE, THEME, hex, textStyle } from '../theme/theme';

export interface LinerNotesData {
  returnTo?: 'Title';
}

const VIEW = { x: 16, y: 52, w: 328, h: 536 };
/** Usable text width inside the view (room for the scrollbar). */
const W = VIEW.w - 8;

type Device = 'kb' | 'pad' | 'touch';
const CONTROLS: Record<Device, [StringKey, StringKey][]> = {
  kb: [
    ['ctl_move', 'kb_move'],
    ['ctl_fire', 'kb_fire'],
    ['ctl_listen', 'kb_listen'],
    ['ctl_lullaby', 'kb_lullaby'],
    ['ctl_tea', 'kb_tea'],
    ['ctl_mute', 'kb_mute'],
    ['ctl_mail', 'kb_mail'],
  ],
  pad: [
    ['ctl_move', 'pad_move'],
    ['ctl_fire', 'pad_fire'],
    ['ctl_listen', 'pad_listen'],
    ['ctl_lullaby', 'pad_lullaby'],
    ['ctl_tea', 'pad_tea'],
    ['ctl_mail', 'pad_mail'],
  ],
  touch: [
    ['ctl_move', 'touch_move'],
    ['ctl_fire', 'touch_fire'],
    ['ctl_listen', 'touch_listen'],
    ['ctl_lullaby', 'touch_lullaby'],
    ['ctl_tea', 'touch_tea'],
    ['ctl_mail', 'touch_mail'],
  ],
};

/**
 * "Begleitheft / Liner Notes" (DESIGN.md §3 "Credits"): the cassette's fold-out booklet. How to play
 * on keyboard, gamepad and touch (§12), stars & listening (§5), mixtapes and the five badge weapons
 * (§6), listener-mail perks (§9), the iOS silent-switch hint (§4) and the credits (fonts under the
 * OFL, Phaser, Tone.js). Scrolls with arrows / PageUp / PageDown, the mouse wheel or a drag.
 */
export class LinerNotesScene extends BaseScene {
  private bg!: Background;
  private view!: ScrollView;
  private leaving = false;
  private y = 0;

  constructor() {
    super('LinerNotes');
  }

  create(_data: LinerNotesData = {}): void {
    this.initBase();
    this.leaving = false;
    this.bg = new Background(this, { kind: 'title' });
    new PostFx(this);
    // the booklet page: a panel under the scrolling text
    this.add.nineslice(GAME_W / 2, VIEW.y + VIEW.h / 2, 'panel', undefined, VIEW.w + 16, VIEW.h + 12, 4, 4, 4, 4).setDepth(5);
    this.add.text(GAME_W / 2, 26, t('notes_title'), textStyle('heading')).setOrigin(0.5).setDepth(10);

    this.view = new ScrollView(this, VIEW);
    this.y = 8;
    this.buildPlay();
    this.buildStars();
    this.buildWeapons();
    this.buildPerks();
    this.buildGood();
    this.buildCredits();

    const back = this.add.text(GAME_W / 2, 616, t('opt_back'), textStyle('menu', { color: hex(PALETTE.seaGlass) })).setOrigin(0.5).setDepth(10);
    back.setInteractive({ useHandCursor: true }).on('pointerup', () => this.leave());
    this.add.image(Math.round(back.x - back.width / 2 - 12), 616, 'ui_cursor').setDepth(10);

    this.view.finalize(this.y + 16);
    this.input.keyboard?.on('keydown-PAGE_DOWN', () => this.view.scrollBy(VIEW.h * 0.8));
    this.input.keyboard?.on('keydown-PAGE_UP', () => this.view.scrollBy(-VIEW.h * 0.8));
    this.input.keyboard?.on('keydown-HOME', () => this.view.scrollTo(0));
    this.input.keyboard?.on('keydown-END', () => this.view.scrollTo(this.view.maxScroll));
    this.fadeIn(400);
    this.view.fadeIn(400);
    (window as unknown as { __ok: string }).__ok = 'linernotes';
  }

  // ================================================================== typesetting helpers

  private get px(): number {
    return uiPx(16);
  }

  private add_<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.view.content.add(o);
    return o;
  }

  /** Section heading with a cassette-label rule underneath. */
  private heading(key: StringKey): void {
    this.y += 10;
    const h = this.add_(this.add.text(0, this.y, t(key), textStyle('heading', { fontSize: 24 })).setOrigin(0, 0));
    this.y += h.height + 2;
    const g = this.add_(this.add.graphics());
    g.fillStyle(PALETTE.peach, 0.8).fillRect(0, this.y, 24, 2);
    g.fillStyle(PALETTE.smoke, 0.5).fillRect(28, this.y, W - 28, 1);
    this.y += 12;
  }

  private sub(key: StringKey): void {
    this.y += 6;
    const s = this.add_(this.add.text(0, this.y, t(key).toUpperCase(), textStyle('label')).setOrigin(0, 0));
    this.y += s.height + 4;
  }

  private para(key: StringKey, dim = false, x = 0): void {
    const style = textStyle(dim ? 'small' : 'body', { fontSize: this.px });
    const r = this.add_(new RichText(this, x, this.y, t(key), style, { wrapWidth: W - x }));
    this.y += r.textHeight + 8;
  }

  /** Two columns: an action name and its binding (wrapped). */
  private pair(label: StringKey, value: StringKey): void {
    const colW = this.px > 16 ? 132 : 104;
    const a = this.add_(this.add.text(0, this.y, t(label), textStyle('body', { fontSize: this.px })).setOrigin(0, 0));
    const b = this.add_(new RichText(this, colW, this.y, t(value), textStyle('small', { fontSize: this.px }), { wrapWidth: W - colW }));
    this.y += Math.max(a.height, b.textHeight) + 4;
  }

  /** A picture (badge, icon) with a name and a dim line of text beside it. */
  private entry(texture: string, scale: number, name: string, body: string, dim = false): void {
    const ix = 16;
    const tx = 40;
    const style = textStyle(dim ? 'small' : 'body', { fontSize: this.px, color: dim ? THEME.css.textDisabled : THEME.css.text });
    const nm = this.add_(this.add.text(tx, this.y, name, style).setOrigin(0, 0));
    const ds = this.add_(new RichText(this, tx, this.y + nm.height, body, textStyle('small', { fontSize: this.px, color: dim ? THEME.css.textDisabled : THEME.css.textDim }), { wrapWidth: W - tx }));
    const h = nm.height + ds.textHeight;
    const img = this.add_(this.add.image(ix, this.y + Math.min(h / 2, 18), texture).setScale(scale));
    if (dim) img.setAlpha(0.4);
    this.y += Math.max(h, 16 * scale) + 8;
  }

  // ================================================================== sections

  private buildPlay(): void {
    this.heading('notes_play_h');
    this.para('notes_play_intro');
    const touch = InputController.touchSeen || (globalThis.matchMedia?.('(pointer: coarse)').matches ?? false);
    const order: Device[] = touch ? ['touch', 'kb', 'pad'] : ['kb', 'pad', 'touch'];
    for (const dev of order) {
      this.sub(dev === 'kb' ? 'notes_kb' : dev === 'pad' ? 'notes_pad' : 'notes_touch');
      for (const [a, b] of CONTROLS[dev]) this.pair(a, b);
    }
  }

  private buildStars(): void {
    this.heading('notes_stars_h');
    // a little row of the three pickups: stardust, star, wish star
    const g = this.y;
    this.add_(this.add.image(20, g + 8, 'stardust'));
    this.add_(this.add.image(44, g + 8, 'star', 0));
    this.add_(this.add.image(72, g + 8, 'wishstar'));
    this.y += 24;
    for (const k of ['notes_stars_1', 'notes_stars_2', 'notes_stars_3', 'notes_stars_4', 'notes_stars_5', 'notes_stars_6', 'notes_stars_7'] as StringKey[]) this.para(k);
  }

  private buildWeapons(): void {
    this.heading('notes_weapons_h');
    this.add_(this.add.image(26, this.y + 14, 'mixtape', 0).setScale(2));
    this.y += 34;
    this.para('notes_weapons_1');
    this.para('notes_weapons_2');
    this.para('notes_weapons_3');
    this.y += 4;
    for (const w of Object.values(WEAPONS)) {
      const name = w.letter ? `${w.letter} · ${tr(w.name)}` : tr(w.name);
      this.entry(w.letter ? `badge_${w.letter}` : 'badge_base', 2, name, tr(w.blurb));
    }
  }

  private buildPerks(): void {
    this.heading('notes_perks_h');
    this.para('notes_perks_1');
    this.y += 4;
    for (const p of PERKS) {
      const locked = !!p.unlock && !save.has(p.unlock);
      this.entry(p.icon, 2, tr(p.name), locked ? t('notes_perk_locked') : tr(p.desc[0]), locked);
    }
  }

  private buildGood(): void {
    this.heading('notes_good_h');
    for (const k of ['notes_good_1', 'notes_good_2', 'notes_good_3', 'notes_good_4', 'notes_good_5'] as StringKey[]) this.para(k);
  }

  private buildCredits(): void {
    this.heading('notes_credits_h');
    for (const k of ['notes_credits_1', 'notes_credits_2', 'notes_credits_3', 'notes_credits_4', 'notes_credits_5'] as StringKey[]) this.para(k, k !== 'notes_credits_1');
    // the station on its pebble moon closes the booklet
    this.y += 8;
    this.add_(this.add.image(W / 2, this.y, 'hut').setOrigin(0.5, 0));
    this.add_(this.add.image(W / 2 - 2, this.y + 40, 'onair'));
    this.y += 120;
    const end = this.add_(this.add.text(W / 2, this.y, t('notes_credits_6'), textStyle('body', { fontSize: uiPx(20) })).setOrigin(0.5, 0));
    this.y += end.height + 8;
  }

  // ================================================================== flow

  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.view.fadeOut(380);
    this.fadeTo(() => this.scene.start('Title', { focus: 'LinerNotes' }));
  }

  override update(_time: number, dtMs: number): void {
    this.inputCtl.update();
    this.bg.update(Math.min(dtMs, 50) / 1000);
    if (this.leaving) return;
    for (const a of this.inputCtl.consumeMenu()) {
      if (a === 'up') this.view.scrollBy(-48);
      else if (a === 'down') this.view.scrollBy(48);
      else if (a === 'back') this.leave();
      else if (a === 'confirm') {
        // fire / Space turns the page; at the last page it closes the booklet
        if (this.view.atEnd) this.leave();
        else this.view.scrollBy(VIEW.h * 0.8);
      }
    }
    if (this.inputCtl.consumePause()) this.leave();
  }
}
