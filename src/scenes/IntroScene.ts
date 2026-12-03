import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { GAME_H, GAME_W } from '../config';
import { t } from '../core/i18n';
import { save } from '../core/save';
import { reducedMotion, settings } from '../core/settings';
import { InputController } from '../core/input';
import { Rng } from '../core/rng';
import { audio } from '../audio/AudioDirector';
import { Background } from '../gfx/Background';
import { PostFx } from '../gfx/postfx';
import { placeHut } from '../gfx/hut';
import { uiPx } from '../ui/RichText';
import { PALETTE, textStyle } from '../theme/theme';
import type { GameSceneData } from './GameScene';

export interface IntroData {
  /** Where the intro leads: a new run (first Play) or back to the title (replay). */
  then?: 'Game' | 'Title';
  /** Reach 3 mixtape start chosen on the title (weapon id), handed on to the new run. */
  startWeapon?: string;
}

/** Each still holds for 3 s (§1); stills cross-fade (300 ms with reduced motion). */
const STILL_MS = 3000;
const FADE_MS = 450;
/** Inputs right after the title's "Play" press must not skip the intro. */
const GRACE_MS = 450;

/**
 * The wordless intro (DESIGN.md §1): three stills of three seconds each, skippable with any input.
 *   1. The hut, its mast and a sky full of stars.
 *   2. Scribble creatures creep in and cling to stars, which fade.
 *   3. A hatch opens, the Nightlight lifts off, and ON AIR lights up.
 * Reduced motion shows each still as a finished picture with 300 ms cross-fades. Sets
 * `save.meta.introSeen` and starts the run.
 */
export class IntroScene extends BaseScene {
  private bg!: Background;
  private stills: Phaser.GameObjects.Container[] = [];
  private then: 'Game' | 'Title' = 'Game';
  private startWeapon: string | undefined;
  private done = false;
  private startedAt = 0;
  private boilT = 0;
  private boilers: Phaser.GameObjects.Image[] = [];

  constructor() {
    super('Intro');
  }

  create(data: IntroData = {}): void {
    this.initBase();
    this.then = data.then ?? 'Game';
    this.startWeapon = data.startWeapon;
    this.done = false;
    this.stills = [];
    this.boilers = [];
    // Clock.now only advances in update: in create it still holds the time this scene last ran
    this.startedAt = this.game.loop.time;
    this.bg = new Background(this, { kind: 'title' });
    new PostFx(this);
    const rm = reducedMotion();

    this.stills = [this.stillStation(rm), this.stillStatic(rm), this.stillLaunch(rm)];
    for (const s of this.stills) s.setAlpha(0);
    const fade = rm ? 300 : FADE_MS;
    this.stills.forEach((s, i) => {
      this.time.delayedCall(i * STILL_MS, () => {
        if (this.done) return;
        this.tweens.add({ targets: s, alpha: 1, duration: fade, ease: 'Sine.easeInOut' });
        if (i > 0) this.tweens.add({ targets: this.stills[i - 1], alpha: 0, duration: fade, ease: 'Sine.easeInOut' });
        s.emit('play');
      });
    });
    this.time.delayedCall(this.stills.length * STILL_MS, () => this.finish());

    const touch = InputController.touchSeen || (globalThis.matchMedia?.('(pointer: coarse)').matches ?? false);
    this.add
      .text(GAME_W - 10, GAME_H - 10, t(touch ? 'intro_skip_touch' : 'intro_skip'), textStyle('small', { fontSize: uiPx(16) }))
      .setOrigin(1, 1)
      .setAlpha(0.6)
      .setDepth(20);

    const skip = () => {
      if (this.time.now - this.startedAt >= GRACE_MS) this.finish();
    };
    this.input.on('pointerdown', skip);
    this.input.keyboard?.on('keydown', skip);
    this.input.gamepad?.on('down', skip);
    this.fadeIn(400);
    (window as unknown as { __ok: string }).__ok = 'intro';
  }

  // ================================================================== still 1: the station under a full sky

  private stillStation(rm: boolean): Phaser.GameObjects.Container {
    const c = this.add.container(0, 0).setDepth(10);
    const rng = new Rng(0x1a7e0);
    // a full sky: quiet dots (never pointed) and a handful of golden stars that still sing
    for (let i = 0; i < 150; i++) {
      const dot = this.add.image(Math.round(rng.range(4, GAME_W - 4)), Math.round(rng.range(8, 440)), 'fx_dot').setTint(PALETTE.starWhite).setAlpha(rng.range(0.2, 0.7));
      if (i % 3 === 0) dot.setScale(0.5);
      c.add(dot);
    }
    const stars: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < 12; i++) {
      const x = Math.round(rng.range(24, GAME_W - 24));
      const y = Math.round(rng.range(40, 380));
      c.add(this.add.image(x, y, 'glow16').setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD));
      const s = this.add.image(x, y, 'star', 0);
      stars.push(s);
      c.add(s);
    }
    const { hut, lamp, glow } = placeHut(this, GAME_W / 2, 600, 11);
    lamp.setTexture('onair_off');
    c.add([hut, glow, lamp]);
    if (!rm) {
      // gentle twinkle: each star breathes on its own phase (0.5 Hz, never blinking)
      stars.forEach((s, i) => this.tweens.add({ targets: s, alpha: { from: 1, to: 0.7 }, duration: 1000, yoyo: true, repeat: -1, delay: i * 170, ease: 'Sine.easeInOut' }));
    }
    return c;
  }

  // ================================================================== still 2: the Static clings to stars

  private stillStatic(rm: boolean): Phaser.GameObjects.Container {
    const c = this.add.container(0, 0).setDepth(10);
    const rng = new Rng(0x57a71c);
    for (let i = 0; i < 80; i++) c.add(this.add.image(Math.round(rng.range(4, GAME_W - 4)), Math.round(rng.range(8, GAME_H - 8)), 'fx_dot').setTint(PALETTE.starWhite).setAlpha(rng.range(0.15, 0.5)));
    // a close-up of the sky: six big stars, four of them about to be clutched
    const spots: [number, number][] = [
      [92, 170],
      [250, 140],
      [170, 300],
      [70, 420],
      [282, 392],
      [196, 520],
    ];
    const creatures = ['en_fuzz', 'en_buzzer', 'en_fuzz', 'en_crinkle'];
    const from: [number, number][] = [
      [-30, 120],
      [GAME_W + 30, 60],
      [-30, 360],
      [GAME_W + 30, 470],
    ];
    const targets: { star: Phaser.GameObjects.Image; halo: Phaser.GameObjects.Image; creature: Phaser.GameObjects.Image; x: number; y: number }[] = [];
    spots.forEach(([x, y], i) => {
      const halo = this.add.image(x, y, 'glow32_gold').setAlpha(0.5).setBlendMode(Phaser.BlendModes.ADD);
      const star = this.add.image(x, y, 'star', 0).setScale(2);
      c.add([halo, star]);
      if (i < creatures.length) {
        const [fx, fy] = from[i];
        const cr = this.add.image(rm ? x + 6 : fx, rm ? y + 4 : fy, creatures[i], 0).setScale(2);
        c.add(cr);
        this.boilers.push(cr);
        targets.push({ star, halo, creature: cr, x, y });
        if (rm) {
          star.setTint(PALETTE.smoke).setAlpha(0.45);
          halo.setAlpha(0.08);
        }
      }
    });
    if (!rm) {
      c.once('play', () => {
        targets.forEach((tg, i) => {
          // creep in slowly, then cling; the star dims to smoke under the scribble
          this.tweens.add({ targets: tg.creature, x: tg.x + 6, y: tg.y + 4, duration: 1700, delay: 150 + i * 140, ease: 'Sine.easeInOut' });
          this.tweens.add({ targets: tg.halo, alpha: 0.08, duration: 700, delay: 1700 + i * 140 });
          this.tweens.add({
            targets: tg.star,
            alpha: 0.45,
            duration: 700,
            delay: 1700 + i * 140,
            onStart: () => tg.star.setTint(PALETTE.smoke),
          });
        });
      });
    }
    return c;
  }

  // ================================================================== still 3: lift-off, ON AIR

  private stillLaunch(rm: boolean): Phaser.GameObjects.Container {
    const c = this.add.container(0, 0).setDepth(10);
    const rng = new Rng(0x0a1e);
    for (let i = 0; i < 60; i++) c.add(this.add.image(Math.round(rng.range(4, GAME_W - 4)), Math.round(rng.range(8, 300)), 'fx_dot').setTint(PALETTE.starWhite).setAlpha(rng.range(0.15, 0.5)));
    // the hut, doubled (pixel art stays whole-pixel)
    const S = 2;
    const bottom = 520;
    const left = GAME_W / 2 - 80 * S;
    const top = bottom - 112 * S;
    const hut = this.add.image(GAME_W / 2, bottom, 'hut').setOrigin(0.5, 1).setScale(S);
    const glow = this.add.image(left + 70 * S, top + 62 * S, 'window_glow').setScale(S).setBlendMode(Phaser.BlendModes.ADD);
    const lampOff = this.add.image(left + 78 * S, top + 40 * S, 'onair_off').setScale(S);
    const lampOn = this.add.image(lampOff.x, lampOff.y, 'onair').setScale(S).setAlpha(rm ? 1 : 0);
    const lampGlow = this.add.image(lampOff.x, lampOff.y, 'glow32').setAlpha(rm ? 0.35 : 0).setBlendMode(Phaser.BlendModes.ADD);
    // the hatch on the roof, right of the lamp: a dark slot that opens, with its lid
    const hatch = { x: left + 86 * S, y: top + 49 * S, w: 10 * S };
    const slot = this.add.rectangle(hatch.x, hatch.y, rm ? hatch.w : 0, 3, PALETTE.ink).setOrigin(0, 0.5);
    const lid = this.add.rectangle(hatch.x, hatch.y - 1, hatch.w, 2, PALETTE.smoke).setOrigin(0, 0.5);
    if (rm) lid.setAngle(-35);
    // the Nightlight with its lamp cone and exhaust
    const shipX = hatch.x + hatch.w / 2;
    const shipY0 = hatch.y + 2;
    const shipY1 = 150;
    const cone = this.add.image(shipX, rm ? shipY1 + 20 : shipY0, 'glow32').setAlpha(rm ? 0.3 : 0).setBlendMode(Phaser.BlendModes.ADD);
    const exhaust = this.add.image(shipX, (rm ? shipY1 : shipY0) + 20, 'exhaust').setScale(S).setAlpha(rm ? 0.7 : 0);
    const ship = this.add.image(shipX, rm ? shipY1 : shipY0, 'ship').setScale(S).setAlpha(rm ? 1 : 0);
    c.add([hut, glow, lampOff, lampGlow, lampOn, slot, lid, cone, exhaust, ship]);
    if (!rm) {
      c.once('play', () => {
        this.tweens.add({ targets: slot, width: hatch.w, duration: 400, delay: 250, ease: 'Sine.easeOut' });
        this.tweens.add({ targets: lid, angle: -35, duration: 400, delay: 250, ease: 'Sine.easeOut' });
        // ON AIR lights up softly (a fade, never a flash)
        this.time.delayedCall(650, () => audio.sfx('tune'));
        this.tweens.add({ targets: lampOn, alpha: 1, duration: 500, delay: 650, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: lampGlow, alpha: 0.35, duration: 500, delay: 650, ease: 'Sine.easeInOut' });
        // lift-off
        this.tweens.add({ targets: ship, alpha: 1, duration: 300, delay: 800 });
        this.tweens.add({ targets: exhaust, alpha: 0.7, duration: 300, delay: 800 });
        this.tweens.add({ targets: cone, alpha: 0.3, duration: 300, delay: 800 });
        this.tweens.add({ targets: ship, y: shipY1, duration: 1800, delay: 900, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: exhaust, y: shipY1 + 20, duration: 1800, delay: 900, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: cone, y: shipY1 + 20, duration: 1800, delay: 900, ease: 'Sine.easeInOut' });
        // the exhaust breathes at 1 Hz (§2)
        this.tweens.add({ targets: exhaust, scaleY: { from: S, to: S * 0.75 }, duration: 500, yoyo: true, repeat: -1, delay: 1100, ease: 'Sine.easeInOut' });
      });
    }
    return c;
  }

  // ================================================================== flow

  private finish(): void {
    if (this.done) return;
    this.done = true;
    save.data.meta.introSeen = true;
    save.persist();
    this.fadeTo(() => {
      if (this.then === 'Title') this.scene.start('Title');
      else this.scene.start('Game', { newRun: true, startWeapon: this.startWeapon } satisfies GameSceneData);
    }, 350);
  }

  override update(_time: number, dtMs: number): void {
    this.inputCtl.update();
    this.bg.update(Math.min(dtMs, 50) / 1000);
    if (this.inputCtl.consumeMenu().length || this.inputCtl.consumePause()) {
      if (this.time.now - this.startedAt >= GRACE_MS) this.finish();
    }
    // the Static's scribble boil: 3 frames at 4 fps (frozen with reduced motion or boil off)
    if (!reducedMotion() && settings.get('boil')) {
      this.boilT += dtMs;
      if (this.boilT >= 250) {
        this.boilT -= 250;
        for (const b of this.boilers) b.setFrame(((Number(b.frame.name) || 0) + 1) % 3);
      }
    }
  }
}
