import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { GAME_H, GAME_W } from '../config';
import { t, tr } from '../core/i18n';
import { audio } from '../audio/AudioDirector';
import { save } from '../core/save';
import { loadJson, saveJson } from '../core/storage';
import { reducedMotion } from '../core/settings';
import { InputController } from '../core/input';
import { Background } from '../gfx/Background';
import { placeHut } from '../gfx/hut';
import { PostFx } from '../gfx/postfx';
import { installDisplay, toggleFullscreen } from '../ui/display';
import { uiPx } from '../ui/RichText';
import { Menu, type MenuItem } from '../ui/Menu';
import { CONSTELLATIONS } from '../data/constellations';
import { STAGES } from '../data/stages';
import { WEAPONS } from '../data/weapons';
import { run } from '../game/RunState';
import { PALETTE, THEME, hex, textStyle } from '../theme/theme';
import type { GameSceneData } from './GameScene';

export interface TitleData {
  /** Menu entry to land on when coming back from a sub-screen (scene key: 'NightSky', 'Knobs', 'LinerNotes'). */
  focus?: string;
}

/** Menu rows in order; each is a "station" on the dial. */
const ENTRIES = ['Play', 'Resume', 'NightSky', 'Knobs', 'LinerNotes'] as const;
/** Frequencies on the dial (88–108) where each menu "station" sits. */
const STATIONS = [89.6, 93.4, 97.8, 102.2, 106.4];
/** The station dial (§3: 300×24, 88–108). The scale is inset so "88" and "108" sit inside the frame. */
const DIAL = { x: 30, y: 372, w: 300, h: 24, inset: 20 };
const freqToX = (f: number) => Math.round(DIAL.x + DIAL.inset + ((f - 88) / 20) * (DIAL.w - 2 * DIAL.inset));
/** Reach 3 "Mixtape-Start" (§9): the tapes a run may begin with (Hum = the usual start). */
const START_TAPES = ['hum', 'wave', 'chorus', 'echo'] as const;

/**
 * Reach 4 "Mitternachtsfassung und Morgenhimmel" (§9): every other launch of the game the title plays
 * the midnight mix under a morning-tinted sky. Decided once per page session, so coming back from the
 * Knobs or the Night Sky never switches the song.
 */
let midnightSession: boolean | null = null;
function isMidnightSession(): boolean {
  if (midnightSession === null) {
    midnightSession = false;
    if (save.has('midnight_mix')) {
      const last = loadJson('starhush.title.v1', { midnight: false });
      midnightSession = !last.midnight;
      saveJson('starhush.title.v1', { midnight: midnightSession });
    }
  }
  return midnightSession;
}

/**
 * Title (DESIGN.md §3 "Titelbild"): the radio hut on its pebble moon under every constellation earned
 * so far, the logo, and a station dial whose sea-glass needle glides to the selected menu "station".
 */
export class TitleScene extends BaseScene {
  private bg!: Background;
  private menu: Menu | null = null;
  /** The Reach 3 mixtape chooser, open on top of the hidden main menu. */
  private picker: { menu: Menu; heading: Phaser.GameObjects.Text } | null = null;
  private needle!: Phaser.GameObjects.Rectangle;
  private prompt!: Phaser.GameObjects.Text;
  private lastIndex = -1;
  private started = false;
  private focus: string | undefined;

  constructor() {
    super('Title');
  }

  private has(key: string): boolean {
    return !!(this.scene.manager.keys as Record<string, unknown>)[key];
  }

  create(data: TitleData = {}): void {
    this.initBase();
    installDisplay(this.game);
    this.started = false;
    this.menu = null;
    this.picker = null;
    this.lastIndex = -1;
    this.focus = data.focus;
    this.bg = new Background(this, { kind: 'title' });
    // Reach 4: the morning-sky variant of the title picture (the sky blends in slowly, ≥ 3 s)
    if (isMidnightSession()) this.bg.setDawn(0.35);
    this.drawEarnedSky();
    const { lamp } = placeHut(this, GAME_W / 2, 252, 5);
    if (!reducedMotion()) this.tweens.add({ targets: lamp, alpha: { from: 1, to: 0.82 }, duration: 2400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.add.text(GAME_W / 2, 290, t('title'), textStyle('title')).setOrigin(0.5).setDepth(10);
    this.add.text(GAME_W / 2, 318, t('freq'), textStyle('label', { color: hex(PALETTE.seaGlass) })).setOrigin(0.5).setDepth(10);
    this.add.text(GAME_W / 2, 342, t('slogan'), textStyle('small', { fontSize: uiPx(16) })).setOrigin(0.5).setDepth(10);
    this.drawDial();
    new PostFx(this);

    const touch = InputController.touchSeen || globalThis.matchMedia?.('(pointer: coarse)').matches;
    this.prompt = this.add
      .text(GAME_W / 2, 470, t(touch ? 'tap_start' : 'press_start'), textStyle('body', { fontSize: uiPx(20) }))
      .setOrigin(0.5)
      .setDepth(10);
    if (!reducedMotion()) this.tweens.add({ targets: this.prompt, alpha: { from: 1, to: 0.45 }, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.add.text(GAME_W - 8, GAME_H - 8, 'v0.1', textStyle('small', { color: THEME.css.textDisabled })).setOrigin(1, 1).setDepth(10);
    this.addFullscreenButton();

    // first input switches the radio on (and unlocks the AudioContext: browsers need a gesture)
    const begin = () => this.switchOn();
    this.input.once('pointerdown', begin);
    this.input.keyboard?.once('keydown', begin);
    this.input.gamepad?.once('down', begin);
    if (audio.isReady) this.switchOn();
    this.fadeIn();
    (window as unknown as { __ok: string }).__ok = 'title';
  }

  /**
   * §12 "Vollbild-Knopf": four corner marks at the top right (44×44 target), only where the Fullscreen
   * API exists (not on iPhone Safari). Browsers only allow it from a tap's pointerup or a key: F works too.
   */
  private addFullscreenButton(): void {
    if (!this.sys.game.device.fullscreen.available) return;
    const cx = 338;
    const cy = 22;
    const g = this.add.graphics().setDepth(10).setAlpha(0.6);
    g.lineStyle(2, PALETTE.cream, 1);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const x = cx + sx * 7;
      const y = cy + sy * 6;
      g.lineBetween(x, y, x - sx * 5, y);
      g.lineBetween(x, y, x, y - sy * 4);
    }
    const zone = this.add.zone(cx, cy, 44, 44).setDepth(10).setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => g.setAlpha(1));
    zone.on('pointerout', () => g.setAlpha(0.6));
    zone.on('pointerup', () => toggleFullscreen(this.game));
    this.input.keyboard?.on('keydown-F', () => toggleFullscreen(this.game));
  }

  private drawEarnedSky(): void {
    const earned = Object.entries(save.data.sky.constellations).filter(([, c]) => c.earned);
    const g = this.add.graphics().setDepth(4);
    const spots: [number, number][] = [
      [60, 70],
      [250, 50],
      [150, 120],
      [290, 150],
    ];
    earned.forEach(([id, rec], i) => {
      const def = CONSTELLATIONS[id as keyof typeof CONSTELLATIONS];
      if (!def) return;
      const [ox, oy] = spots[i % spots.length];
      const s = 0.55;
      // gold threads (gold is a star); a complete 6/6 night glows a little brighter (same as the Night Sky)
      g.lineStyle(1, PALETTE.starGold, rec.gold ? 0.55 : 0.35);
      for (const [a, b] of def.edges) g.lineBetween(ox + def.nodes[a][0] * s, oy + def.nodes[a][1] * s, ox + def.nodes[b][0] * s, oy + def.nodes[b][1] * s);
      for (const [x, y] of def.nodes) {
        const nx = Math.round(ox + x * s);
        const ny = Math.round(oy + y * s);
        if (rec.gold) this.add.image(nx, ny, 'glow16').setDepth(4).setAlpha(0.25).setBlendMode(Phaser.BlendModes.ADD);
        this.add.image(nx, ny, 'node_lit').setDepth(4);
      }
    });
    // mid-boss stars: single bright points near the hut
    Object.entries(save.data.sky.midStars)
      .filter(([, v]) => v)
      .forEach((_, i) => this.add.image(40 + i * 90, 200 - (i % 2) * 24, 'node_lit').setDepth(4));
  }

  /**
   * The station dial: numbers along the top (16 px, inside the frame), a tick scale along the bottom
   * (a tick every 0.5, a long one at each number), and the sea-glass needle.
   */
  private drawDial(): void {
    const { x, y, w, h } = DIAL;
    this.add.nineslice(x + w / 2, y + h / 2, 'panel', undefined, w, h, 4, 4, 4, 4).setDepth(9);
    const g = this.add.graphics().setDepth(10);
    for (let f = 88; f <= 108; f += 0.5) {
      const tx = freqToX(f);
      const major = f % 4 === 0;
      const len = major ? 5 : f % 1 === 0 ? 3 : 2;
      g.fillStyle(PALETTE.smoke, major ? 1 : 0.7).fillRect(tx, y + h - 3 - len, 1, len);
      if (major) this.add.text(tx + 1, y + 1, String(f), textStyle('small', { fontSize: 16 })).setOrigin(0.5, 0).setDepth(10);
    }
    this.needle = this.add.rectangle(freqToX(88), y + h / 2, 2, h - 4, PALETTE.seaGlass).setDepth(11);
  }

  private switchOn(): void {
    if (this.started) return;
    this.started = true;
    void audio.unlock().then(() => audio.playSongById(isMidnightSession() ? 'menu_midnight' : 'menu'));
    this.tweens.killTweensOf(this.prompt);
    this.prompt.destroy();
    this.inputCtl.flush();
    const hasResume = () => !!save.data.resume && STAGES.some((s) => s.id === save.data.resume?.stage);
    const items: MenuItem[] = [
      { label: () => t('menu_play'), onSelect: () => this.play() },
      { label: () => t('menu_resume'), onSelect: () => this.resume(), disabled: () => !hasResume() },
      { label: () => t('menu_sky'), onSelect: () => this.open('NightSky'), disabled: () => !this.has('NightSky') },
      { label: () => t('menu_knobs'), onSelect: () => this.open('Knobs'), disabled: () => !this.has('Knobs') },
      { label: () => t('menu_notes'), onSelect: () => this.open('LinerNotes'), disabled: () => !this.has('LinerNotes') },
    ];
    this.menu = new Menu(this, this.inputCtl, items, { x: GAME_W / 2, y: 428, spacing: 30, depth: 10 });
    const back = ENTRIES.indexOf((this.focus ?? '') as (typeof ENTRIES)[number]);
    if (back >= 0) this.menu.setIndex(back);
    else if (hasResume()) this.menu.setIndex(1);
    if (!reducedMotion()) {
      // menu rows slide in like stations coming through
      this.children.list
        .filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text && o.y >= 420 && o.y < 560)
        .forEach((o, i) => {
          o.alpha = 0;
          this.tweens.add({ targets: o, alpha: 1, duration: 300, delay: i * 60 });
        });
    }
  }

  private play(): void {
    // Reach 3 (§9): with the mixtape start unlocked, the run may begin with W, C or E at level 1
    if (save.has('mixtape_start')) this.openPicker();
    else this.startRun('hum');
  }

  private startRun(tape: string): void {
    this.leave(() => {
      const first = !save.data.meta.introSeen;
      const startWeapon = tape !== 'hum' ? tape : undefined;
      if (first && this.has('Intro')) this.scene.start('Intro', { then: 'Game', startWeapon });
      else this.scene.start('Game', { newRun: true, startWeapon } satisfies GameSceneData);
    });
  }

  /** "Which mixtape tonight?": Hum, W, C, E; back returns to the main menu. */
  private openPicker(): void {
    if (!this.menu || this.picker) return;
    this.menu.enabled = false;
    this.menu.setVisible(false);
    this.inputCtl.flush();
    const heading = this.add.text(GAME_W / 2, 412, t('mixtape_pick'), textStyle('body', { fontSize: uiPx(20), color: hex(PALETTE.peach) })).setOrigin(0.5).setDepth(10);
    const items: MenuItem[] = START_TAPES.map((id) => {
      const w = WEAPONS[id];
      return { label: () => (w.letter ? `${w.letter} · ${tr(w.name)}` : tr(w.name)), onSelect: () => this.startRun(id) };
    });
    items.push({ label: () => t('opt_back'), onSelect: () => this.closePicker() });
    const menu = new Menu(this, this.inputCtl, items, { x: GAME_W / 2, y: 442, spacing: 28, depth: 10, onBack: () => this.closePicker() });
    this.picker = { menu, heading };
  }

  private closePicker(): void {
    const p = this.picker;
    if (!p || !this.menu) return;
    this.picker = null;
    // the press that closed the picker must not also select in the main menu
    this.time.delayedCall(0, () => {
      p.menu.destroy();
      p.heading.destroy();
      this.inputCtl.flush();
      if (!this.menu) return;
      this.menu.setVisible(true);
      this.menu.enabled = true;
      this.menu.refresh();
    });
  }

  private resume(): void {
    const r = save.data.resume;
    if (!r) return;
    const idx = STAGES.findIndex((s) => s.id === r.stage);
    if (idx < 0) return;
    run.unlocks = new Set(save.data.meta.unlocks);
    run.restore(r, idx);
    this.leave(() => this.scene.start('Game', { checkpoint: r.checkpoint } satisfies GameSceneData));
  }

  private open(key: string): void {
    if (!this.has(key)) return;
    this.leave(() => this.scene.start(key, { returnTo: 'Title' }));
  }

  private leave(next: () => void): void {
    if (this.menu) this.menu.enabled = false;
    if (this.picker) this.picker.menu.enabled = false;
    this.fadeTo(next);
  }

  override update(_t: number, dtMs: number): void {
    this.inputCtl.update();
    this.bg.update(Math.min(dtMs, 50) / 1000);
    if (!this.menu) {
      // a pause/fire press also counts as "any key" for gamepads without keyboard events
      if (this.inputCtl.consumeMenu().length || this.inputCtl.consumePause()) this.switchOn();
      return;
    }
    const i = this.menu.selectedIndex;
    if (i !== this.lastIndex) {
      this.lastIndex = i;
      const x = freqToX(STATIONS[i] ?? 88);
      this.tweens.killTweensOf(this.needle);
      if (reducedMotion()) this.needle.x = x;
      else this.tweens.add({ targets: this.needle, x, duration: 300, ease: 'Sine.easeInOut' });
      audio.sfx('tune');
    }
  }
}
