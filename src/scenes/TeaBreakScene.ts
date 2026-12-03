import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { DEPTH, GAME_H, GAME_W } from '../config';
import { t } from '../core/i18n';
import { audio } from '../audio/AudioDirector';
import { Menu, type MenuItem } from '../ui/Menu';
import { uiPx } from '../ui/RichText';
import { flankLayout } from '../ui/layout';
import { PALETTE, THEME, textStyle } from '../theme/theme';
import type { GameScene } from './GameScene';

export interface TeaBreakData {
  mode: 'pause' | 'tapeEnd';
  offerSofter?: boolean;
}

/**
 * "Teepause / Tea Break" (pause) and "Bandende / Tape's End" (signal gone). After two failed tries at
 * the same checkpoint a postcard gently offers "A softer night?" (25 % fewer bullets for that part).
 */
export class TeaBreakScene extends BaseScene {
  private menu: Menu | null = null;
  private objs: Phaser.GameObjects.GameObject[] = [];
  private data_: TeaBreakData = { mode: 'pause' };
  private showingSofter = false;

  constructor() {
    super('TeaBreak');
  }

  private get gameScene(): GameScene {
    return this.scene.get('Game') as GameScene;
  }

  create(data: TeaBreakData): void {
    this.initBase();
    this.data_ = data;
    // above the HUD: the veil dims it and its buttons take no taps while the card is up
    this.scene.bringToTop();
    this.add.tileSprite(0, 0, GAME_W, GAME_H, 'dither_ink').setOrigin(0).setDepth(DEPTH.OVERLAY).setAlpha(0.6).setInteractive();
    if (data.mode === 'tapeEnd' && data.offerSofter) this.softerPrompt();
    else this.showMenu(data.mode);
    // back from the Knobs: the language or text size may have changed, so lay the panel out again
    const onResume = () => {
      this.inputCtl.flush();
      if (this.showingSofter) this.softerPrompt();
      else this.showMenu(this.data_.mode, this.menu?.selectedIndex ?? 0);
    };
    this.events.on(Phaser.Scenes.Events.RESUME, onResume);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.RESUME, onResume));
  }

  private clear(): void {
    this.menu?.destroy();
    this.menu = null;
    for (const o of this.objs) o.destroy();
    this.objs = [];
  }

  /** The card: title between the cup (left) and an optional second icon (right), never over its letters. */
  private panel(title: string, sub?: string, rightIcon?: { key: string; tint: number }): void {
    const ttl = this.add.text(GAME_W / 2, 210, title, textStyle('heading')).setOrigin(0.5).setDepth(DEPTH.OVERLAY + 2);
    // a long title ("Eine sanftere Nacht?") pushes the icons outward and widens the card around them
    const { off, width: w } = flankLayout(ttl.width, { min: 100, pad: 16, margin: 20, minW: 260, maxW: GAME_W - 16 });
    const p = this.add.nineslice(GAME_W / 2, 300, 'panel', undefined, w, 230, 4, 4, 4, 4).setDepth(DEPTH.OVERLAY + 1);
    this.objs.push(p, ttl);
    if (sub) this.objs.push(this.add.text(GAME_W / 2, 240, sub, textStyle('body', { fontSize: uiPx(16), color: THEME.css.textDim, align: 'center', wordWrap: { width: 230 } })).setOrigin(0.5).setDepth(DEPTH.OVERLAY + 2));
    this.objs.push(this.add.image(GAME_W / 2 - off, 210, 'icon_cup').setDepth(DEPTH.OVERLAY + 2));
    if (rightIcon) this.objs.push(this.add.image(GAME_W / 2 + off, 210, rightIcon.key).setDepth(DEPTH.OVERLAY + 2).setTint(rightIcon.tint));
  }

  private showMenu(mode: 'pause' | 'tapeEnd', index = 0): void {
    this.clear();
    this.showingSofter = false;
    const items: MenuItem[] = [];
    if (mode === 'pause') {
      this.panel(t('tea_title'));
      items.push({ label: () => t('tea_resume'), onSelect: () => this.resume() });
      if (this.scene.manager.keys['Knobs']) items.push({ label: () => t('menu_knobs'), onSelect: () => this.openKnobs() });
      // §12: "Stumm … in der Teepause" (the touch path to mute; keyboard has M in play)
      items.push({ label: () => t(audio.isMuted ? 'tea_unmute' : 'tea_mute'), onSelect: () => audio.toggleMute() });
    } else {
      this.panel(t('tape_end'), t('tape_end_sub'));
    }
    items.push({ label: () => t('tea_rewind'), onSelect: () => this.rewind(false) });
    items.push({ label: () => t('tea_eject'), onSelect: () => this.eject() });
    this.menu = new Menu(this, this.inputCtl, items, {
      x: GAME_W / 2,
      y: mode === 'pause' ? 262 : 286,
      spacing: 30,
      depth: DEPTH.OVERLAY + 2,
      onBack: mode === 'pause' ? () => this.resume() : undefined,
    });
    if (index > 0) this.menu.setIndex(index);
  }

  private softerPrompt(): void {
    this.clear();
    this.showingSofter = true;
    this.panel(t('softer_night'), t('softer_night_sub'), { key: 'icon_postcard', tint: PALETTE.cream });
    this.menu = new Menu(
      this,
      this.inputCtl,
      [
        { label: () => t('yes'), onSelect: () => this.rewind(true) },
        // swap the card on the next tick, outside the Menu that is still handling this press
        { label: () => t('no'), onSelect: () => this.time.delayedCall(0, () => this.showMenu('tapeEnd')) },
      ],
      { x: GAME_W / 2, y: 300, spacing: 30, depth: DEPTH.OVERLAY + 2 },
    );
  }

  private resume(): void {
    // only the tea break resumes: at Tape's End (and its softer-night card) Rewind / Eject are the way out
    if (this.data_.mode !== 'pause' || this.showingSofter) return;
    this.scene.stop();
    this.gameScene.resumeFromTea();
  }

  private rewind(softer: boolean): void {
    this.scene.stop();
    this.gameScene.rewind(softer);
  }

  private eject(): void {
    this.scene.stop();
    this.gameScene.eject();
  }

  private openKnobs(): void {
    this.scene.pause();
    this.scene.launch('Knobs', { returnTo: 'TeaBreak' });
  }

  override update(): void {
    this.inputCtl.update();
    // always drain the pause key; Esc / P / Start only close the tea break itself
    const pause = this.inputCtl.consumePause();
    if (pause && this.data_.mode === 'pause' && !this.showingSofter) this.resume();
  }
}
