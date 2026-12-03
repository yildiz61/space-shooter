import Phaser from 'phaser';
import { DEPTH, GAME_W } from '../config';
import { listen } from '../core/bus';
import { InputController } from '../core/input';
import { currentLang, t } from '../core/i18n';
import { reducedMotion, settings } from '../core/settings';
import { audio } from '../audio/AudioDirector';
import { CONSTELLATIONS } from '../data/constellations';
import { RichText, uiPx } from '../ui/RichText';
import { installDisplay, rotateHintVisible } from '../ui/display';
import { PALETTE, textStyle } from '../theme/theme';
import type { GameScene } from './GameScene';

const HUD_ALPHA = 0.7;
const FADE_RADIUS = 48;
const FADE_ALPHA = 0.35;

interface Fadable {
  objs: Phaser.GameObjects.GameObject[];
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * HUD (DESIGN.md §3): signal bars, mini constellation, station clock, tea-break button, boss unrest
 * bar with waxing moon, weapon badge with pips, LV + XP bar, harmony multiplier and lullaby moons.
 * Everything ≤ 70 % alpha; elements within 48 px of the ship fade to 35 %. Max 2 messages (≥ 2 s).
 */
export class HudScene extends Phaser.Scene {
  private signalG!: Phaser.GameObjects.Graphics;
  private constG!: Phaser.GameObjects.Graphics;
  private clock!: Phaser.GameObjects.Text;
  private badge!: Phaser.GameObjects.Image;
  private pipsG!: Phaser.GameObjects.Graphics;
  private lv!: Phaser.GameObjects.Text;
  private mailIcon!: Phaser.GameObjects.Image;
  private xpG!: Phaser.GameObjects.Graphics;
  /** "{icon:note} ×1,25" (§3), rendered with its inline note icon. */
  private harmony!: RichText;
  private moonsG!: Phaser.GameObjects.Graphics;
  private moons: Phaser.GameObjects.Image[] = [];
  private bossG!: Phaser.GameObjects.Graphics;
  private bossMoon!: Phaser.GameObjects.Image;
  private bossName!: Phaser.GameObjects.Text;
  private msgs: { text: Phaser.GameObjects.Text; until: number }[] = [];
  private msgQueue: { text: string; ms: number }[] = [];
  private fadables: Fadable[] = [];
  private touchUi: Phaser.GameObjects.GameObject[] = [];
  private listenBtn!: Phaser.GameObjects.Container;
  private lullabyBtn!: Phaser.GameObjects.Container;
  private lullabyCount!: Phaser.GameObjects.Text;
  private state = {
    signal: 3, max: 3, mask: 0, cid: 'crescent', xp: 0, need: 30, level: 1, pending: 0,
    letter: '', wlevel: 1, lull: 1, lullMax: 3, meter: 0, chain: 0, mult: 1, boss: false, bossFrac: 1,
  };
  private listenOn = false;

  constructor() {
    super('Hud');
  }

  private get game_(): GameScene | null {
    const g = this.scene.get('Game') as GameScene | undefined;
    if (!g) return null;
    return g.scene.isActive() || g.scene.isPaused() ? g : null;
  }

  create(): void {
    installDisplay(this.game);
    this.msgs = [];
    this.msgQueue = [];
    this.fadables = [];
    this.touchUi = [];
    this.moons = [];
    const d = DEPTH.HUD;
    // signal (8, 8)
    this.signalG = this.add.graphics().setDepth(d);
    this.fadables.push({ objs: [this.signalG], x: 8, y: 8, w: 40, h: 16 });
    // mini constellation (8, 26) 44×18
    this.constG = this.add.graphics().setDepth(d);
    this.fadables.push({ objs: [this.constG], x: 8, y: 26, w: 44, h: 18 });
    // clock (180, 6)
    this.clock = this.add.text(GAME_W / 2, 6, '', textStyle('hud', { fontSize: uiPx(16) })).setOrigin(0.5, 0).setDepth(d);
    this.fadables.push({ objs: [this.clock], x: 130, y: 4, w: 100, h: 18 });
    // tea break button (316, 0), 44×44
    const tea = this.add.image(338, 18, 'icon_cup').setDepth(d).setInteractive(new Phaser.Geom.Rectangle(-16, -18, 44, 44), Phaser.Geom.Rectangle.Contains);
    tea.on('pointerdown', () => this.game_?.scene.isActive() && this.pauseGame());
    this.fadables.push({ objs: [tea], x: 316, y: 0, w: 44, h: 36 });
    // boss unrest bar (y 40)
    this.bossG = this.add.graphics().setDepth(d).setVisible(false);
    this.bossMoon = this.add.image(72, 42, 'moonphase', 0).setDepth(d).setVisible(false);
    this.bossName = this.add.text(GAME_W / 2, 50, '', textStyle('body', { fontSize: uiPx(16) })).setOrigin(0.5, 0).setDepth(d).setVisible(false);
    // weapon badge (8, 616) + pips
    this.badge = this.add.image(16, 624, 'badge_base').setDepth(d);
    this.pipsG = this.add.graphics().setDepth(d);
    this.fadables.push({ objs: [this.badge, this.pipsG], x: 4, y: 610, w: 50, h: 26 });
    // LV + XP (60–264, 614–626)
    this.lv = this.add.text(60, 620, '', textStyle('label')).setOrigin(0, 0.5).setDepth(d);
    this.mailIcon = this.add.image(0, 620, 'icon_postcard').setDepth(d).setVisible(false);
    this.xpG = this.add.graphics().setDepth(d);
    this.fadables.push({ objs: [this.lv, this.mailIcon, this.xpG], x: 56, y: 608, w: 212, h: 24 });
    // harmony (270, 614)
    this.harmony = new RichText(this, 268, 620, '', textStyle('hud')).setOrigin(0, 0.5).setDepth(d).setVisible(false);
    this.fadables.push({ objs: [this.harmony], x: 266, y: 608, w: 40, h: 24 });
    // lullaby moons (300–352, 616)
    this.moonsG = this.add.graphics().setDepth(d);
    for (let i = 0; i < 4; i++) this.moons.push(this.add.image(310 + i * 14, 621, 'moon_empty').setDepth(d));
    this.fadables.push({ objs: [this.moonsG, ...this.moons], x: 300, y: 608, w: 60, h: 26 });

    this.makeTouchButtons();

    listen(this, 'signal:changed', (p) => {
      this.state.signal = p.signal;
      this.state.max = p.max;
      this.drawSignal();
    });
    listen(this, 'constellation:changed', (p) => {
      this.state.mask = p.mask;
      this.state.cid = p.id;
      this.drawConstellation();
    });
    listen(this, 'clock:changed', (p) => this.clock.setText(p.label));
    listen(this, 'xp:changed', (p) => {
      Object.assign(this.state, { xp: p.xp, need: p.need, level: p.level, pending: p.pending });
      this.drawXp();
    });
    listen(this, 'weapon:changed', (p) => {
      this.state.letter = p.letter;
      this.state.wlevel = p.level;
      this.drawWeapon();
    });
    listen(this, 'lullaby:changed', (p) => {
      Object.assign(this.state, { lull: p.count, lullMax: p.max, meter: p.meter });
      this.drawMoons();
    });
    listen(this, 'harmony:changed', (p) => {
      this.state.chain = p.chain;
      this.state.mult = p.mult;
      const show = p.mult > 1;
      const num = p.mult.toFixed(2).replace(/0$/, '');
      this.harmony.setVisible(show);
      if (show) this.harmony.setText(t('hud_harmony', { mult: currentLang() === 'de' ? num.replace('.', ',') : num }));
    });
    listen(this, 'boss:show', (p) => {
      this.state.boss = true;
      this.bossG.setVisible(true);
      this.bossMoon.setVisible(true);
      this.bossName.setText(p.name).setVisible(true).setAlpha(HUD_ALPHA);
      this.time.delayedCall(2500, () => this.tweens.add({ targets: this.bossName, alpha: 0, duration: 400 }));
      this.drawBoss();
    });
    listen(this, 'boss:hp', (p) => {
      this.state.bossFrac = p.frac;
      this.drawBoss();
    });
    listen(this, 'boss:hide', () => {
      this.state.boss = false;
      this.bossG.setVisible(false);
      this.bossMoon.setVisible(false);
      this.bossName.setVisible(false);
    });
    listen(this, 'message', (p) => this.msgQueue.push({ text: p.text, ms: Math.max(2000, p.ms ?? 2200) }));

    // §11 "Pause bei Fokusverlust": the game takes a tea break when the page loses focus
    const offFocus = audio.on('focus', (focused) => {
      if (!focused && settings.get('pauseOnBlur')) this.pauseGame();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, offFocus);
    // §12 "Stumm: M"
    const onMute = () => {
      if (!this.game_?.scene.isActive()) return;
      const muted = audio.toggleMute();
      this.msgQueue.push({ text: t(muted ? 'muted' : 'unmuted'), ms: 2000 });
    };
    this.input.keyboard?.on('keydown-M', onMute);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.input.keyboard?.off('keydown-M', onMute));

    this.drawSignal();
    this.drawConstellation();
    this.drawXp();
    this.drawWeapon();
    this.drawMoons();
  }

  private pauseGame(): void {
    const g = this.game_;
    if (!g || !g.scene.isActive()) return;
    (g as unknown as { inputCtl: InputController }).inputCtl.triggerPause();
  }

  private makeTouchButtons(): void {
    const d = DEPTH.HUD;
    // listen toggle (8, 552) 48×48
    const lbg = this.add.circle(0, 0, 22, PALETTE.velvet, 0.6).setStrokeStyle(1, PALETTE.smoke);
    const licon = this.add.image(0, 0, 'icon_antenna').setScale(2);
    this.listenBtn = this.add.container(32, 576, [lbg, licon]).setDepth(d).setSize(48, 48).setInteractive();
    this.listenBtn.on('pointerdown', () => {
      this.listenOn = !this.listenOn;
      lbg.setStrokeStyle(1, this.listenOn ? PALETTE.seaGlass : PALETTE.smoke);
      const g = this.game_;
      if (g) g.touchListen = this.listenOn;
    });
    // lullaby button (296, 548) 56×56
    const mbg = this.add.circle(0, 0, 26, PALETTE.velvet, 0.6).setStrokeStyle(1, PALETTE.smoke);
    const micon = this.add.image(-4, 0, 'icon_moon').setScale(2);
    this.lullabyCount = this.add.text(12, 10, '', textStyle('hud')).setOrigin(0.5);
    this.lullabyBtn = this.add.container(324, 572, [mbg, micon, this.lullabyCount]).setDepth(d).setSize(56, 56).setInteractive();
    this.lullabyBtn.on('pointerdown', () => {
      const g = this.game_;
      (g as unknown as { inputCtl?: InputController })?.inputCtl?.triggerSpecial();
    });
    this.touchUi = [this.listenBtn, this.lullabyBtn];
    for (const o of this.touchUi) (o as Phaser.GameObjects.Container).setVisible(InputController.touchSeen).setAlpha(0.6);
    // exclude the buttons from the game's movement drag
    const g = this.game_ as unknown as { inputCtl?: InputController } | null;
    g?.inputCtl?.addTouchExclusion(new Phaser.Geom.Rectangle(8, 552, 48, 48));
    g?.inputCtl?.addTouchExclusion(new Phaser.Geom.Rectangle(296, 544, 56, 56));
    g?.inputCtl?.addTouchExclusion(new Phaser.Geom.Rectangle(316, 0, 44, 44));
  }

  // ---------------------------------------------------------------- drawing

  private drawSignal(): void {
    const g = this.signalG.clear();
    const { signal, max } = this.state;
    for (let i = 0; i < max; i++) {
      const h = 4 + Math.round((10 * i) / Math.max(1, max - 1));
      const x = 8 + i * 6;
      const y = 22 - h;
      if (i < signal) g.fillStyle(PALETTE.sage, 1).fillRect(x, y, 4, h);
      else g.lineStyle(1, PALETTE.smoke, 1).strokeRect(x + 0.5, y + 0.5, 3, h - 1);
    }
  }

  private drawConstellation(): void {
    const g = this.constG.clear();
    const def = CONSTELLATIONS[this.state.cid as keyof typeof CONSTELLATIONS] ?? CONSTELLATIONS.crescent;
    const pts = def.nodes.map(([x, y]) => ({ x: 8 + (x / 100) * 44, y: 26 + (y / 100) * 18 }));
    const m = this.state.mask;
    g.lineStyle(1, PALETTE.starGold, 0.6);
    for (const [a, b] of def.edges) if (m & (1 << a) && m & (1 << b)) g.lineBetween(pts[a].x, pts[a].y, pts[b].x, pts[b].y);
    pts.forEach((p, i) => {
      if (m & (1 << i)) g.fillStyle(PALETTE.starGold, 1).fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3);
      else g.fillStyle(PALETTE.smoke, 1).fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
    });
  }

  private drawXp(): void {
    const { xp, need, level, pending } = this.state;
    this.lv.setText(`${t('lv')} ${level}`);
    const x0 = 96;
    const w = 168;
    const g = this.xpG.clear();
    g.fillStyle(PALETTE.velvet, 1).fillRect(x0, 618, w, 4);
    g.fillStyle(PALETTE.seaGlass, 1).fillRect(x0, 618, Math.round((w * Math.min(xp, need)) / Math.max(1, need)), 4);
    this.mailIcon.setVisible(pending > 0).setPosition(this.lv.x + this.lv.width + 10, 620);
  }

  private drawWeapon(): void {
    const { letter, wlevel } = this.state;
    this.badge.setTexture(letter ? `badge_${letter}` : 'badge_base');
    const g = this.pipsG.clear();
    for (let i = 0; i < 3; i++) {
      const x = 30 + i * 6;
      if (letter && i < wlevel) g.fillStyle(PALETTE.peach, 1).fillRect(x, 622, 4, 4);
      else g.lineStyle(1, PALETTE.smoke, 1).strokeRect(x + 0.5, 622.5, 3, 3);
    }
  }

  private drawMoons(): void {
    const { lull, lullMax, meter } = this.state;
    const g = this.moonsG.clear();
    this.moons.forEach((m, i) => {
      m.setVisible(i < lullMax).setTexture(i < lull ? 'moon_full' : 'moon_empty');
      m.setX(352 - (lullMax - 1 - i) * 14);
      if (i === lull && lull < lullMax && meter > 0) {
        g.lineStyle(1, PALETTE.cream, 0.9);
        g.beginPath();
        g.arc(m.x, m.y, 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * meter);
        g.strokePath();
      }
    });
    this.lullabyCount.setText(String(lull));
  }

  private drawBoss(): void {
    const g = this.bossG.clear();
    const f = this.state.bossFrac;
    g.fillStyle(PALETTE.velvet, 0.8).fillRect(80, 40, 200, 4);
    g.fillStyle(PALETTE.staticLilac, 1).fillRect(80, 40, Math.round(200 * f), 4);
    // the moon waxes from new to full as the boss calms down
    this.bossMoon.setFrame(Math.min(7, Math.floor((1 - f) * 8)));
  }

  // ---------------------------------------------------------------- frame

  override update(time: number): void {
    // messages: ≤ 2 visible, each ≥ 2 s
    for (let i = this.msgs.length - 1; i >= 0; i--) {
      const m = this.msgs[i];
      if (time >= m.until) {
        const txt = m.text;
        this.tweens.add({ targets: txt, alpha: 0, duration: 300, onComplete: () => txt.destroy() });
        this.msgs.splice(i, 1);
      }
    }
    while (this.msgQueue.length && this.msgs.length < 2) {
      const q = this.msgQueue.shift()!;
      const y = 260 + this.msgs.length * 24;
      const txt = this.add.text(GAME_W / 2, y, q.text, textStyle('menu', { fontSize: uiPx(24), align: 'center', wordWrap: { width: 320 } })).setOrigin(0.5).setDepth(DEPTH.HUD + 1).setAlpha(0);
      this.tweens.add({ targets: txt, alpha: 0.9, duration: reducedMotion() ? 1 : 300 });
      this.msgs.push({ text: txt, until: time + q.ms });
    }
    // fade elements near the ship
    const g = this.game_;
    const ship = g ? g.shipPos : null;
    for (const f of this.fadables) {
      let a = HUD_ALPHA;
      if (ship) {
        const cx = Phaser.Math.Clamp(ship.x, f.x, f.x + f.w);
        const cy = Phaser.Math.Clamp(ship.y, f.y, f.y + f.h);
        if (Math.hypot(ship.x - cx, ship.y - cy) < FADE_RADIUS) a = FADE_ALPHA;
      }
      for (const o of f.objs) (o as unknown as Phaser.GameObjects.Components.Alpha).setAlpha(a);
    }
    for (const o of this.touchUi) (o as Phaser.GameObjects.Container).setVisible(InputController.touchSeen);
    // a phone turned sideways shows the rotate hint (DOM); the game waits in a tea break meanwhile
    if (rotateHintVisible()) this.pauseGame();
  }
}
