import Phaser from 'phaser';
import type { InputController } from '../core/input';
import { audio } from '../audio/AudioDirector';
import { reducedMotion } from '../core/settings';
import { THEME, textStyle } from '../theme/theme';

export interface MenuItem {
  /** Label is re-evaluated on refresh (so toggles/sliders can show their value). */
  label: () => string;
  onSelect?: () => void;
  /** Left/right adjust (sliders, toggles). Return true if something changed. */
  onAdjust?: (dir: -1 | 1) => boolean;
  disabled?: () => boolean;
}

export interface MenuOptions {
  x: number;
  y: number;
  spacing?: number;
  fontSize?: number;
  align?: 'center' | 'left';
  width?: number;
  onBack?: () => void;
  depth?: number;
}

/**
 * Keyboard / gamepad / pointer navigable vertical menu. The selection cursor is a small twinkling star.
 */
export class Menu {
  private scene: Phaser.Scene;
  private input: InputController;
  private items: MenuItem[];
  private texts: Phaser.GameObjects.Text[] = [];
  private cursor: Phaser.GameObjects.Image;
  private pulse: Phaser.Tweens.Tween | null = null;
  private index = 0;
  /** An onSelect may tear the menu down (e.g. swap a card): nothing touches the texts afterwards. */
  private destroyed = false;
  private opts: Required<Omit<MenuOptions, 'onBack'>> & { onBack?: () => void };
  enabled = true;

  constructor(scene: Phaser.Scene, input: InputController, items: MenuItem[], opts: MenuOptions) {
    this.scene = scene;
    this.input = input;
    this.items = items;
    this.opts = {
      spacing: 26,
      fontSize: THEME.fontSize.menu,
      align: 'center',
      width: 220,
      depth: 0,
      ...opts,
    };
    const { x, y, spacing, align, depth } = this.opts;
    items.forEach((item, i) => {
      const txt = scene.add
        .text(x, y + i * spacing, item.label(), textStyle('menu', { fontSize: this.opts.fontSize }))
        .setOrigin(align === 'center' ? 0.5 : 0, 0.5)
        .setDepth(depth)
        .setInteractive({ useHandCursor: true });
      txt.on('pointerover', () => {
        if (this.destroyed || !this.enabled || this.isDisabled(i)) return;
        if (this.index !== i) {
          this.index = i;
          audio.sfx('uiMove');
          this.refresh();
        }
      });
      txt.on('pointerup', (p: Phaser.Input.Pointer) => {
        if (this.destroyed || !this.enabled || this.isDisabled(i)) return;
        this.index = i;
        const item = this.items[i];
        if (item.onAdjust && !item.onSelect) {
          // Toggle/slider rows: tap on the right half increases, left half decreases.
          const bounds = txt.getBounds();
          const dir: -1 | 1 = p.x >= bounds.centerX ? 1 : -1;
          if (item.onAdjust(dir)) audio.sfx('uiMove');
          this.refresh();
        } else {
          this.activate();
        }
      });
      this.texts.push(txt);
    });
    this.cursor = scene.add.image(0, 0, THEME.cursorTexture).setDepth(depth);
    this.syncPulse();
    // Start on the first enabled item.
    this.index = Math.max(0, items.findIndex((_, i) => !this.isDisabled(i)));
    this.refresh();
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this));
  }

  private isDisabled(i: number): boolean {
    return this.items[i].disabled?.() ?? false;
  }

  setIndex(i: number): void {
    this.index = Phaser.Math.Clamp(i, 0, this.items.length - 1);
    this.refresh();
  }

  get selectedIndex(): number {
    return this.index;
  }

  /** The twinkling cursor; with reduced motion (which the Knobs can switch live) it holds still (§11). */
  private syncPulse(): void {
    const still = reducedMotion();
    if (still && this.pulse) {
      this.pulse.remove();
      this.pulse = null;
    }
    if (still) this.cursor.setScale(1).setAlpha(1);
    else if (!this.pulse) {
      this.pulse = this.scene.tweens.add({ targets: this.cursor, scale: { from: 0.8, to: 1.15 }, alpha: { from: 0.75, to: 1 }, yoyo: true, repeat: -1, duration: 700, ease: 'Sine.easeInOut' });
    }
  }

  refresh(): void {
    if (this.destroyed) return;
    this.syncPulse();
    this.texts.forEach((t, i) => {
      t.setText(this.items[i].label());
      const sel = i === this.index;
      const dis = this.isDisabled(i);
      t.setColor(dis ? THEME.css.textDisabled : sel ? THEME.css.textSelected : THEME.css.text);
    });
    const t = this.texts[this.index];
    if (t) {
      const b = t.getBounds();
      this.cursor.setPosition(b.left - 12, b.centerY);
      this.cursor.setVisible(this.enabled);
    }
  }

  private move(dir: number): void {
    const n = this.items.length;
    for (let k = 1; k <= n; k++) {
      const i = (this.index + dir * k + n * 4) % n;
      if (!this.isDisabled(i)) {
        this.index = i;
        audio.sfx('uiMove');
        this.refresh();
        return;
      }
    }
  }

  private activate(): void {
    const item = this.items[this.index];
    if (!item || this.isDisabled(this.index)) return;
    if (item.onSelect) {
      audio.sfx('uiSelect');
      item.onSelect();
      if (this.destroyed) return;
    } else if (item.onAdjust) {
      if (item.onAdjust(1)) audio.sfx('uiMove');
    }
    this.refresh();
  }

  private update(): void {
    if (this.destroyed || !this.enabled) return;
    for (const a of this.input.consumeMenu()) {
      if (this.destroyed) return;
      if (a === 'up') this.move(-1);
      else if (a === 'down') this.move(1);
      else if (a === 'confirm') this.activate();
      else if (a === 'back') {
        if (this.opts.onBack) {
          audio.sfx('uiBack');
          this.opts.onBack();
        }
      } else if (a === 'left' || a === 'right') {
        const item = this.items[this.index];
        if (item?.onAdjust && item.onAdjust(a === 'left' ? -1 : 1)) {
          audio.sfx('uiMove');
          this.refresh();
        }
      }
    }
  }

  setVisible(v: boolean): void {
    if (this.destroyed) return;
    this.texts.forEach((t) => t.setVisible(v));
    this.cursor.setVisible(v && this.enabled);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pulse?.remove();
    this.pulse = null;
    this.texts.forEach((t) => t.destroy());
    this.cursor.destroy();
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
  }
}
