import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { DEPTH, GAME_H, GAME_W } from '../config';
import { currentLang, t } from '../core/i18n';
import { settings, type Settings } from '../core/settings';
import { save } from '../core/save';
import { InputController } from '../core/input';
import { audio } from '../audio/AudioDirector';
import { Background } from '../gfx/Background';
import { PostFx } from '../gfx/postfx';
import { pixelSprite } from '../gfx/pixelart';
import { Menu, type MenuItem } from '../ui/Menu';
import { RichText, uiPx } from '../ui/RichText';
import type { StringKey } from '../data/strings';
import { PALETTE, THEME, hex, textStyle } from '../theme/theme';

export interface KnobsData {
  /** Where "Back" leads: the title (scene switch) or the tea break that launched us on top of a paused game. */
  returnTo?: 'Title' | 'TeaBreak';
}

type TabId = 'sound' | 'picture' | 'play' | 'access' | 'language';
type BoolKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
type VolumeKey = 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'ambienceVolume';

/** One row of the knobs page; the Menu slots delegate to these. */
interface KnobRow {
  /** Description key suffix (`desc_<id>`). */
  id: string;
  kind: 'tab' | 'slider' | 'toggle' | 'cycle' | 'action';
  label: () => string;
  /** Text in the value column (toggles, cycles). */
  value?: () => string;
  /** Fill 0…1 for sliders (10 segments). */
  level?: () => number;
  /** Is the toggle lamp lit? */
  lit?: () => boolean;
  adjust?: (dir: -1 | 1) => boolean;
  /** Pointer on the slider at fraction 0…1. */
  setFraction?: (f: number) => boolean;
  select?: () => void;
  desc?: () => string;
}

/** Menu slots per page: tab row, up to 8 knobs, then "Back" always in the last slot. */
const SLOTS = 10;
const BACK_SLOT = SLOTS - 1;
const ROW0_Y = 114;
const SPACING = 30;
const LABEL_X = 36;
const VALUE_R = 318;
const PANEL = { x: 12, y: 50, w: 336, h: 356 };
const DESC_Y = 418;
const TAB_Y = 74;
/** Width of the 10-segment slider (5 px bars, 2 px gaps). */
const SLIDER_W = 68;
/** The value column doubles as a touch target: left of its centre lowers, right of it raises. */
const ZONE = { x: 186, w: 156 };
const ZONE_MID = ZONE.x + ZONE.w / 2;

const TABS: { id: TabId; label: StringKey; icon: string }[] = [
  { id: 'sound', label: 'tab_sound', icon: 'knob_tab_sound' },
  { id: 'picture', label: 'tab_picture', icon: 'knob_tab_picture' },
  { id: 'play', label: 'tab_play', icon: 'knob_tab_play' },
  { id: 'access', label: 'tab_access', icon: 'knob_tab_access' },
  { id: 'language', label: 'tab_language', icon: 'knob_tab_language' },
];

/** 12×12 tab icons (cream, so selection can tint them sea-glass): speaker, screen, cassette, person, speech bubble. */
const TAB_ICONS: Record<string, string[]> = {
  knob_tab_sound: ['............', '.....c......', '....cc...c..', '...ccc....c.', 'cccccc..c..c', 'cccccc...c.c', 'cccccc...c.c', 'cccccc..c..c', '...ccc....c.', '....cc...c..', '.....c......', '............'],
  knob_tab_picture: ['............', '.cccccccccc.', '.c........c.', '.c.cc.....c.', '.c.c......c.', '.c........c.', '.c........c.', '.cccccccccc.', '....c..c....', '...cccccc...', '............', '............'],
  knob_tab_play: ['............', 'cccccccccccc', 'c..........c', 'c.cccccccc.c', 'c.c.c..c.c.c', 'c.cccccccc.c', 'c..........c', 'c..cccccc..c', 'c.c......c.c', 'cccccccccccc', '............', '............'],
  knob_tab_access: ['.....cc.....', '.....cc.....', '............', '.cccccccccc.', '.....cc.....', '.....cc.....', '.....cc.....', '....c..c....', '...c....c...', '..c......c..', '............', '............'],
  knob_tab_language: ['............', '.cccccccccc.', 'c..........c', 'c.cc.cc.cc.c', 'c..........c', 'c.ccccc....c', 'c..........c', '.cccccccccc.', '...cc.......', '...c........', '............', '............'],
};

/** Decimal comma in German (§3: "×1,25"). */
const num = (v: number, digits = 2): string => {
  const s = String(Number(v.toFixed(digits)));
  return currentLang() === 'de' ? s.replace('.', ',') : s;
};
const pct = (v: number): string => (currentLang() === 'de' ? `${Math.round(v * 100)} %` : `${Math.round(v * 100)}%`);

/**
 * "Regler / Knobs" (DESIGN.md §3, §11): every player option, grouped on five tabbed pages
 * (Klang / Bild / Spiel / Barrierefreiheit / Sprache). Changes apply live through the settings store
 * (audio, post-fx, scaling and language listen to its 'change' event); the page itself re-renders on
 * language or large-text changes. Keyboard, gamepad and pointer all work: up/down picks a row,
 * left/right adjusts, Tab/Q/E or LB/RB flips pages, tapping the value column adjusts directly.
 */
export class KnobsScene extends BaseScene {
  private returnTo: 'Title' | 'TeaBreak' = 'Title';
  private tab = 0;
  private menu!: Menu;
  private bg: Background | null = null;
  private title!: Phaser.GameObjects.Text;
  private titleIcon!: Phaser.GameObjects.Image;
  private pages!: Record<TabId, KnobRow[]>;
  private tabRow!: KnobRow;
  private backRow!: KnobRow;
  private desc!: RichText;
  private hint!: RichText;
  private tabIcons: Phaser.GameObjects.Image[] = [];
  private tabMark!: Phaser.GameObjects.Rectangle;
  private valueG!: Phaser.GameObjects.Graphics;
  private valueTexts: Phaser.GameObjects.Text[] = [];
  private arrows: { l: Phaser.GameObjects.Image; r: Phaser.GameObjects.Image }[] = [];
  private lastSel = -1;
  private dirty = true;
  private resetArmedUntil = 0;
  private leaving = false;
  private padPrev = { l: false, r: false };
  private offSettings: (() => void) | null = null;

  constructor() {
    super('Knobs');
  }

  create(data: KnobsData = {}): void {
    this.initBase();
    this.returnTo = data.returnTo ?? 'Title';
    this.tab = 0;
    this.lastSel = -1;
    this.dirty = true;
    this.leaving = false;
    this.resetArmedUntil = 0;
    this.valueTexts = [];
    this.arrows = [];
    this.tabIcons = [];
    this.ensureTextures();
    this.scene.bringToTop();
    this.pages = {
      sound: this.rows('sound'),
      picture: this.rows('picture'),
      play: this.rows('play'),
      access: this.rows('access'),
      language: this.rows('language'),
    };
    this.tabRow = { id: 'tab', kind: 'tab', label: () => t(TABS[this.tab].label), adjust: (dir) => this.goTab(this.tab + dir, false) };
    this.backRow = { id: 'back', kind: 'action', label: () => t('opt_back'), select: () => this.leave() };

    if (this.returnTo === 'Title') {
      this.bg = new Background(this, { kind: 'title' });
      new PostFx(this);
    } else {
      // on top of the paused game: the tea-break card steps aside, and a deeper ink veil keeps the
      // paused field and HUD readable as "behind" without competing with the knobs
      this.bg = null;
      this.scene.setVisible(false, 'TeaBreak');
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scene.setVisible(true, 'TeaBreak'));
      this.add.rectangle(0, 0, GAME_W, GAME_H, PALETTE.ink, 0.4).setOrigin(0);
      this.add.tileSprite(0, 0, GAME_W, GAME_H, 'dither_ink').setOrigin(0).setAlpha(0.75).setInteractive();
    }
    const d = DEPTH.OVERLAY;
    this.add.nineslice(PANEL.x + PANEL.w / 2, PANEL.y + PANEL.h / 2, 'panel', undefined, PANEL.w, PANEL.h, 4, 4, 4, 4).setDepth(d);
    this.title = this.add.text(GAME_W / 2, 26, '', textStyle('heading')).setOrigin(0.5).setDepth(d);
    this.titleIcon = this.add.image(0, 28, 'icon_dial').setScale(2).setDepth(d);

    // tab strip
    TABS.forEach((tb, i) => {
      const x = this.tabX(i);
      const icon = this.add.image(x, TAB_Y, tb.icon).setScale(2).setDepth(d + 1);
      icon.setInteractive(new Phaser.Geom.Rectangle(-8, -8, 28, 26), Phaser.Geom.Rectangle.Contains);
      icon.on('pointerdown', () => this.goTab(i, true));
      this.tabIcons.push(icon);
    });
    this.tabMark = this.add.rectangle(this.tabX(0), TAB_Y + 17, 26, 2, PALETTE.seaGlass).setDepth(d + 1);
    // hairline between the tab row and the knobs
    this.add.rectangle(GAME_W / 2, ROW0_Y + SPACING / 2, PANEL.w - 24, 1, PALETTE.smoke, 0.5).setDepth(d + 1);

    this.valueG = this.add.graphics().setDepth(d + 2);
    for (let i = 0; i < SLOTS; i++) {
      const y = ROW0_Y + i * SPACING;
      this.valueTexts.push(this.add.text(VALUE_R, y, '', textStyle('menu')).setOrigin(1, 0.5).setDepth(d + 2));
      const l = this.add.image(0, y + 1, 'icon_play').setFlipX(true).setDepth(d + 2).setVisible(false);
      const r = this.add.image(VALUE_R + 10, y + 1, 'icon_play').setDepth(d + 2).setVisible(false);
      this.arrows.push({ l, r });
      // the value column is a touch target of its own: left half lowers, right half raises
      const zone = this.add.zone(ZONE.x, y, ZONE.w, SPACING - 2).setOrigin(0, 0.5).setDepth(d + 3).setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => this.hoverSlot(i));
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => this.tapValue(i, p));
    }

    const items: MenuItem[] = [];
    for (let i = 0; i < SLOTS; i++) {
      items.push({
        label: () => this.rowAt(i)?.label() ?? '',
        disabled: () => !this.rowAt(i),
        onSelect: () => this.selectRow(i),
        onAdjust: (dir) => this.adjustRow(i, dir),
      });
    }
    this.menu = new Menu(this, this.inputCtl, items, {
      x: LABEL_X,
      y: ROW0_Y,
      spacing: SPACING,
      align: 'left',
      depth: d + 2,
      onBack: () => this.leave(),
    });
    this.menu.setIndex(0);

    this.desc = new RichText(this, GAME_W / 2, DESC_Y, '', textStyle('small', { fontSize: uiPx(16) }), { wrapWidth: 316, align: 'center' }).setOrigin(0.5, 0).setDepth(d);
    this.hint = new RichText(this, GAME_W / 2, 618, '', textStyle('small', { fontSize: uiPx(16) })).setOrigin(0.5).setDepth(d);

    // keyboard page flips (Tab / Shift+Tab, Q / E, PageUp / PageDown)
    this.input.keyboard?.on('keydown', this.onKey, this);
    this.offSettings = settings.on('change', ({ key }) => {
      if (key === 'language' || key === 'largeText') this.restyle();
      this.dirty = true;
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offSettings?.();
      this.offSettings = null;
      this.input.keyboard?.off('keydown', this.onKey, this);
    });

    this.restyle();
    this.fadeIn(300);
    (window as unknown as { __ok: string }).__ok = 'knobs';
  }

  // ================================================================== rows

  private ensureTextures(): void {
    for (const [key, rows] of Object.entries(TAB_ICONS)) if (!this.textures.exists(key)) pixelSprite(this, key, rows, { c: hex(PALETTE.cream) });
  }

  private tabX(i: number): number {
    return GAME_W / 2 + (i - 2) * 58;
  }

  private toggle(key: BoolKey): KnobRow {
    return {
      id: key,
      kind: 'toggle',
      label: () => t(`opt_${key}` as StringKey),
      value: () => t(settings.get(key) ? 'val_on' : 'val_off'),
      lit: () => settings.get(key),
      adjust: () => {
        settings.set(key, !settings.get(key));
        return true;
      },
    };
  }

  private volume(key: VolumeKey): KnobRow {
    const step = (v: number) => Math.round(Phaser.Math.Clamp(v, 0, 1) * 10) / 10;
    return {
      id: key,
      kind: 'slider',
      label: () => t(`opt_${key}` as StringKey),
      level: () => settings.get(key),
      adjust: (dir) => {
        const v = step(settings.get(key) + dir * 0.1);
        if (v === settings.get(key)) return false;
        settings.set(key, v);
        return true;
      },
      setFraction: (f) => {
        const v = step(Math.ceil(f * 10 - 0.25) / 10);
        if (v === settings.get(key)) return false;
        settings.set(key, v);
        return true;
      },
    };
  }

  /** Cycles through fixed values; `allowed` skips locked ones (Night Shift before reach 5). */
  private cycle<K extends keyof Settings>(key: K, values: readonly Settings[K][], show: (v: Settings[K]) => string, allowed: (v: Settings[K]) => boolean = () => true, desc?: () => string): KnobRow {
    return {
      id: key,
      kind: 'cycle',
      label: () => t(`opt_${key}` as StringKey),
      value: () => show(settings.get(key)),
      desc,
      adjust: (dir) => {
        const cur = values.indexOf(settings.get(key));
        for (let k = 1; k <= values.length; k++) {
          const v = values[(cur + dir * k + values.length * 4) % values.length];
          if (!allowed(v)) continue;
          if (v === settings.get(key)) return false;
          settings.set(key, v);
          return true;
        }
        return false;
      },
    };
  }

  private rows(tab: TabId): KnobRow[] {
    const S = this;
    switch (tab) {
      case 'sound':
        return [S.volume('masterVolume'), S.volume('musicVolume'), S.volume('sfxVolume'), S.volume('ambienceVolume'), S.toggle('tapeWow'), S.toggle('dust'), S.toggle('mono')];
      case 'picture':
        return [
          S.cycle('tapeDeck', ['off', 'soft', 'arcade'] as const, (v) => t(v === 'off' ? 'val_deck_off' : v === 'soft' ? 'val_deck_soft' : 'val_deck_arcade')),
          S.toggle('grain'),
          S.toggle('bloom'),
          S.toggle('scanlines'),
          S.toggle('boil'),
          S.toggle('integerScale'),
          // reach unlocks (§5): only the liveries already earned are offered
          S.cycle(
            'livery',
            ['standard', 'cream', 'deep'] as const,
            (v) => t(v === 'standard' ? 'val_livery_standard' : v === 'cream' ? 'val_livery_cream' : 'val_livery_deep'),
            (v) => v === 'standard' || save.has(v === 'cream' ? 'livery_cream' : 'livery_deep'),
          ),
        ];
      case 'play': {
        const nightOk = () => save.has('nightshift') || settings.get('difficulty') === 'nightshift';
        return [
          S.cycle(
            'difficulty',
            ['cozy', 'lofi', 'nightshift'] as const,
            (v) => t(v === 'cozy' ? 'val_cozy' : v === 'lofi' ? 'val_lofi' : 'val_nightshift'),
            (v) => v !== 'nightshift' || nightOk(),
            () => t(nightOk() ? 'desc_difficulty' : 'desc_difficulty_locked'),
          ),
          S.toggle('guardianWish'),
          S.cycle('gameSpeed', [0.7, 0.85, 1] as const, pct),
          S.cycle('levelUpTiming', ['breather', 'now'] as const, (v) => t(v === 'breather' ? 'val_breather' : 'val_now')),
          S.toggle('autoFire'),
          S.toggle('pauseOnBlur'),
          S.cycle('touchSensitivity', [1, 1.25, 1.5, 1.75, 2], (v) => `×${num(v)}`),
          S.toggle('vibration'),
        ];
      }
      case 'access':
        return [
          S.cycle('reducedMotion', ['auto', 'on', 'off'] as const, (v) => t(v === 'auto' ? 'val_auto' : v === 'on' ? 'val_on' : 'val_off')),
          S.toggle('largeText'),
          S.cycle('bulletHue', ['rose', 'sky', 'cream'] as const, (v) => t(v === 'rose' ? 'val_rose' : v === 'sky' ? 'val_sky' : 'val_cream')),
          S.cycle('hitbox', ['always', 'listen', 'never'] as const, (v) => t(v === 'always' ? 'val_always' : v === 'listen' ? 'val_listen' : 'val_never')),
          S.toggle('sway'),
        ];
      case 'language':
        return [
          S.cycle('language', ['auto', 'de', 'en'] as const, (v) => t(v === 'auto' ? 'val_lang_auto' : v === 'de' ? 'val_lang_de' : 'val_lang_en')),
          {
            id: 'reset',
            kind: 'action',
            label: () => t(this.time.now < this.resetArmedUntil ? 'opt_reset_confirm' : 'opt_reset'),
            select: () => this.factoryReset(),
          },
        ];
    }
  }

  /** The page's row for a menu slot (undefined = empty spacer slot, skipped by navigation). */
  private rowAt(i: number): KnobRow | undefined {
    if (i === 0) return this.tabRow;
    if (i === BACK_SLOT) return this.backRow;
    return this.pages[TABS[this.tab].id][i - 1];
  }

  /** Confirm on a row: actions run, everything else steps forward (the Menu already clicked). */
  private selectRow(i: number): void {
    const row = this.rowAt(i);
    if (!row) return;
    if (row.select) row.select();
    else row.adjust?.(1);
    this.dirty = true;
  }

  private adjustRow(i: number, dir: -1 | 1): boolean {
    const changed = this.rowAt(i)?.adjust?.(dir) ?? false;
    this.dirty = true;
    return changed;
  }

  // ================================================================== actions

  /** Switches the page (wraps). Returns true so the Menu plays its move click. */
  private goTab(i: number, fromPointer: boolean): boolean {
    const n = TABS.length;
    const next = ((i % n) + n) % n;
    if (next === this.tab) return false;
    this.tab = next;
    if (fromPointer) {
      audio.sfx('uiMove');
      this.menu.setIndex(0);
    } else if (!this.rowAt(this.menu.selectedIndex)) {
      this.menu.setIndex(0);
    }
    this.menu.refresh();
    this.dirty = true;
    return true;
  }

  private hoverSlot(i: number): void {
    if (!this.rowAt(i) || this.menu.selectedIndex === i) return;
    this.menu.setIndex(i);
    audio.sfx('uiMove');
    this.dirty = true;
  }

  private tapValue(i: number, p: Phaser.Input.Pointer): void {
    const row = this.rowAt(i);
    if (!row || this.leaving) return;
    this.menu.setIndex(i);
    let changed = false;
    if (row.kind === 'slider' && row.setFraction) {
      const x0 = VALUE_R - SLIDER_W;
      changed = row.setFraction(Phaser.Math.Clamp((p.x - x0) / SLIDER_W, 0, 1));
    } else if (row.kind === 'toggle' || row.kind === 'cycle' || row.kind === 'tab') {
      changed = row.adjust?.(p.x >= ZONE_MID ? 1 : -1) ?? false;
    } else if (row.select) {
      audio.sfx('uiSelect');
      row.select();
    }
    if (changed) audio.sfx('uiMove');
    this.menu.refresh();
    this.dirty = true;
  }

  /** Two presses within 3 s restore every default (the first press arms it). */
  private factoryReset(): void {
    if (this.time.now >= this.resetArmedUntil) {
      this.resetArmedUntil = this.time.now + 3000;
      this.time.delayedCall(3050, () => {
        this.menu?.refresh();
        this.dirty = true;
      });
      return;
    }
    this.resetArmedUntil = 0;
    settings.reset();
    audio.sfx('tune');
    this.menu.refresh();
    this.restyle();
  }

  private onKey(ev: KeyboardEvent): void {
    if (this.leaving) return;
    if (ev.code === 'Tab') {
      ev.preventDefault?.();
      if (this.goTab(this.tab + (ev.shiftKey ? -1 : 1), false)) audio.sfx('uiMove');
    } else if (ev.code === 'KeyQ' || ev.code === 'PageUp') {
      if (this.goTab(this.tab - 1, false)) audio.sfx('uiMove');
    } else if (ev.code === 'KeyE' || ev.code === 'PageDown') {
      if (this.goTab(this.tab + 1, false)) audio.sfx('uiMove');
    }
  }

  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.menu.enabled = false;
    if (this.returnTo === 'TeaBreak') {
      this.scene.setVisible(true, 'TeaBreak');
      this.scene.stop();
      this.scene.resume('TeaBreak');
      return;
    }
    this.fadeTo(() => this.scene.start('Title', { focus: 'Knobs' }), 300);
  }

  // ================================================================== drawing

  /** Language / large-text dependent texts. */
  private restyle(): void {
    this.title.setText(t('knobs_title'));
    this.titleIcon.setX(Math.round(GAME_W / 2 - this.title.width / 2 - 20));
    const touch = InputController.touchSeen || (globalThis.matchMedia?.('(pointer: coarse)').matches ?? false);
    this.desc.setFontPx(uiPx(16));
    this.hint.setFontPx(uiPx(16));
    this.hint.setText(t(touch ? 'knobs_hint_touch' : 'knobs_hint'));
    this.menu.refresh();
    this.dirty = true;
  }

  private drawValues(): void {
    const g = this.valueG.clear();
    const sel = this.menu.selectedIndex;
    for (let i = 0; i < SLOTS; i++) {
      const row = this.rowAt(i);
      const y = ROW0_Y + i * SPACING;
      const vt = this.valueTexts[i];
      const ar = this.arrows[i];
      const on = i === sel;
      const color = on ? THEME.css.textSelected : THEME.css.text;
      const tint = on ? PALETTE.seaGlass : PALETTE.cream;
      vt.setText('').setColor(color);
      ar.l.setVisible(false);
      ar.r.setVisible(false);
      if (!row) continue;
      let left = VALUE_R;
      if (row.kind === 'slider') {
        const lv = row.level?.() ?? 0;
        const filled = Math.round(lv * 10);
        for (let k = 0; k < 10; k++) {
          const x = VALUE_R - SLIDER_W + k * 7;
          // segments grow a little, like reception bars
          const h = 6 + Math.round(k * 0.6);
          if (k < filled) g.fillStyle(tint, on ? 1 : 0.85).fillRect(x, y + 6 - h, 5, h);
          else g.lineStyle(1, PALETTE.smoke, 1).strokeRect(x + 0.5, y + 6 - h + 0.5, 4, h - 1);
        }
        left = VALUE_R - SLIDER_W;
      } else if (row.kind === 'toggle' || row.kind === 'cycle') {
        vt.setText(row.value?.() ?? '');
        left = VALUE_R - vt.width;
        if (row.kind === 'toggle') {
          // a little station lamp: lit cream (sea-glass when selected), dark ring when off
          const lx = Math.round(left - 10);
          if (row.lit?.()) g.fillStyle(tint, 1).fillCircle(lx, y + 1, 4);
          else g.lineStyle(1, PALETTE.smoke, 1).strokeCircle(lx, y + 1, 3.5);
          left = lx - 6;
        }
      } else if (row.kind === 'tab') {
        // page dots
        for (let k = 0; k < TABS.length; k++) {
          const x = VALUE_R - 4 - (TABS.length - 1 - k) * 12;
          if (k === this.tab) g.fillStyle(tint, 1).fillCircle(x, y + 1, 3.5);
          else g.fillStyle(PALETTE.smoke, 1).fillCircle(x, y + 1, 2);
        }
        left = VALUE_R - 8 - (TABS.length - 1) * 12;
      }
      if (on && row.kind !== 'action') {
        ar.l.setPosition(Math.round(left - 12), y + 1).setTint(PALETTE.seaGlass).setVisible(true);
        ar.r.setTint(PALETTE.seaGlass).setVisible(true);
      }
    }
    // tabs
    this.tabIcons.forEach((ic, i) => {
      const cur = i === this.tab;
      ic.setTint(cur ? PALETTE.seaGlass : PALETTE.cream).setAlpha(cur ? 1 : 0.45);
    });
    this.tabMark.setX(this.tabX(this.tab));
    // description of the selected row
    const row = this.rowAt(sel);
    const desc = row ? (row.desc?.() ?? t(`desc_${row.id}` as StringKey)) : '';
    this.desc.setText(desc);
  }

  override update(_time: number, dtMs: number): void {
    this.inputCtl.update();
    this.bg?.update(Math.min(dtMs, 50) / 1000);
    this.pollPadShoulders();
    const sel = this.menu.selectedIndex;
    if (sel !== this.lastSel || this.dirty) {
      this.lastSel = sel;
      this.dirty = false;
      this.drawValues();
    }
  }

  /** Gamepad LB / RB flip pages (menus only; in play they are "listen"). */
  private pollPadShoulders(): void {
    const gp = this.input.gamepad;
    const pad = gp && gp.total > 0 ? (gp.pad1 ?? gp.getPad(0)) : null;
    if (!pad) return;
    const l = pad.L1 > 0.5;
    const r = pad.R1 > 0.5;
    if (l && !this.padPrev.l && this.goTab(this.tab - 1, false)) audio.sfx('uiMove');
    if (r && !this.padPrev.r && this.goTab(this.tab + 1, false)) audio.sfx('uiMove');
    this.padPrev = { l, r };
  }
}

