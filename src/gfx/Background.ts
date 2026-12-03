import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { reducedMotion, settings } from '../core/settings';
import { audio } from '../audio/AudioDirector';
import { PALETTE } from '../theme/theme';
import { SKY, type SkyCtx, type SkyFeature } from './sky/layers';
import { resolveTheme, type SkySpec, type SkyTheme } from './sky/theme';
import { L2_SUBSETS, ensureGradient, ensureNebula, ensureStarTextures } from './sky/textures';
import { MastArchipelago, TitleMoons } from './sky/masts';
import { TapeNebula } from './sky/tape';
import { MilkyWay } from './sky/milk';
import { SnowStatic } from './sky/snow';

export type { SkySpec } from './sky/theme';

/** Dawn gradient of the B2 finale (§10): `dawnTop` → `velvet`, the one sky allowed to be bright. */
const DAWN_STOPS = [PALETTE.dawnTop, PALETTE.velvet];

/** How much the common layers fade at full dawn (stars go out, the nebula thins into morning haze). */
const DAWN_FADE = { stars: 0.75, nebula: 0.35 };

/**
 * The layered night sky behind every stage (DESIGN.md §2 "Parallax", §10 "Signatur", §11).
 *
 * L0 banded gradient · L2 far twinkling dots · L3 nebula · L4 near dots · L5 the stage's signature
 * scenery (+ FX). L1, the sky map with pinned stars and constellations, is src/game/SkyMap.ts and
 * draws above all of this. Everything is pre-baked into canvas textures and shown through a handful
 * of TileSprites / Images, so a frame only moves tile offsets and a few alphas (phones stay at 60 fps).
 *
 * Calm rules: backgrounds ≤ 30 % lightness, layers ≤ 40 px/s, FX ≤ 60 px/s at ≤ 15 % alpha, no
 * blinking; reduced motion runs L3–L5 at 25 %, hides FX and freezes twinkle / deco / boil.
 */
export class Background {
  private scene: Phaser.Scene;
  private theme: SkyTheme;
  private sky: Phaser.GameObjects.TileSprite;
  private dawnSky: Phaser.GameObjects.TileSprite | null = null;
  private far: Phaser.GameObjects.TileSprite[] = [];
  private nebula: Phaser.GameObjects.TileSprite;
  private near: Phaser.GameObjects.TileSprite;
  private feature: SkyFeature | null = null;
  private ctx: SkyCtx = { time: 0, rm: false, boil: true, dawn: 0 };
  /** Scroll accumulators (px); applied rounded so layers step in whole pixels. */
  private scroll = { far: 0, nebula: 0, near: 0 };
  private dawnTarget = 0;
  private rmCheckT = 0;
  private visible = true;
  private offBeat: (() => void) | null = null;
  private readonly onEnd = (): void => this.dispose();

  constructor(scene: Phaser.Scene, spec: SkySpec) {
    this.scene = scene;
    const th = (this.theme = resolveTheme(spec));
    this.ctx.rm = reducedMotion();
    this.ctx.boil = settings.get('boil') && !this.ctx.rm;

    ensureStarTextures(scene);
    const full = (key: string, depth: number) =>
      scene.add.tileSprite(0, 0, GAME_W, GAME_H, key).setOrigin(0).setDepth(depth).setScrollFactor(0);

    this.sky = full(ensureGradient(scene, th.key, th.stops), SKY.L0.depth);
    for (let i = 0; i < L2_SUBSETS; i++) this.far.push(full(`sky_l2_${i}`, SKY.L2.depth).setAlpha(SKY.L2.alpha));
    this.nebula = full(ensureNebula(scene, th.key, th.haze, th.seed), SKY.L3.depth).setAlpha(th.hazeAlpha);
    this.near = full('sky_l4', SKY.L4.depth).setAlpha(SKY.L4.alpha);
    // every stage starts its nebula somewhere else along the tile
    this.scroll.nebula = -((th.seed * 37) % 1280);
    this.scroll.far = -((th.seed * 13) % GAME_H);
    this.scroll.near = -((th.seed * 29) % GAME_H);

    this.feature = this.createFeature(th);
    if (this.feature?.onBeat) {
      const f = this.feature;
      this.offBeat = audio.on('beat', (b) => f.onBeat?.(b));
    }
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onEnd);
    scene.events.once(Phaser.Scenes.Events.DESTROY, this.onEnd);
    this.update(0);
  }

  private createFeature(th: SkyTheme): SkyFeature | null {
    switch (th.signature) {
      case 'masts':
        return new MastArchipelago(this.scene, th.bpm, th.seed);
      case 'tape':
        return new TapeNebula(this.scene, th.seed);
      case 'milk':
        return new MilkyWay(this.scene, th.seed);
      case 'snow':
        return new SnowStatic(this.scene, th.seed);
      case 'title':
        return new TitleMoons(this.scene, th.bpm);
      default:
        return null;
    }
  }

  /** Scene shutdown: stop listening to the radio (game objects go with the scene). */
  private dispose(): void {
    this.offBeat?.();
    this.offBeat = null;
    this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN, this.onEnd);
    this.scene.events.off(Phaser.Scenes.Events.DESTROY, this.onEnd);
  }

  update(dt: number): void {
    dt = Math.min(Math.max(dt, 0), 0.1);
    const c = this.ctx;
    c.time += dt;
    // reduced motion follows the OS setting when "auto": re-check twice a second, not every frame
    this.rmCheckT -= dt;
    if (this.rmCheckT <= 0) {
      this.rmCheckT = 0.5;
      c.rm = reducedMotion();
    }
    c.boil = settings.get('boil') && !c.rm;

    // dawn approaches its target no faster than full night → dawn in DAWN_MIN_S
    const step = dt / SKY.DAWN_MIN_S;
    c.dawn += Phaser.Math.Clamp(this.dawnTarget - c.dawn, -step, step);
    if (c.dawn > 0 && !this.dawnSky) {
      this.dawnSky = this.scene.add
        .tileSprite(0, 0, GAME_W, GAME_H, ensureGradient(this.scene, 'dawn', DAWN_STOPS))
        .setOrigin(0)
        .setDepth(SKY.DAWN.depth)
        .setScrollFactor(0)
        .setVisible(this.visible);
    }
    if (this.dawnSky) this.dawnSky.alpha = c.dawn;

    // parallax (§2): L2 4 px/s, L3 10, L4 22 — reduced motion slows L3–L5 to 25 %
    const k = this.theme.speedMul * dt;
    const rmK = c.rm ? SKY.RM_PARALLAX : 1;
    this.scroll.far += SKY.L2.speed * k;
    this.scroll.nebula += SKY.L3.speed * k * rmK;
    this.scroll.near += SKY.L4.speed * k * rmK;
    const farY = -Math.round(this.scroll.far);
    for (const f of this.far) f.tilePositionY = farY;
    this.nebula.tilePositionY = -Math.round(this.scroll.nebula);
    this.near.tilePositionY = -Math.round(this.scroll.near);

    // L2 twinkle at 0.3 Hz: three subsets 120° apart, so the field as a whole never pulses
    const starFade = 1 - DAWN_FADE.stars * c.dawn;
    for (let i = 0; i < this.far.length; i++) {
      const tw = c.rm ? 0.85 : 0.7 + 0.3 * Math.sin(c.time * Math.PI * 2 * SKY.L2.twinkleHz + (i * Math.PI * 2) / L2_SUBSETS);
      this.far[i].alpha = SKY.L2.alpha * tw * starFade;
    }
    this.near.alpha = SKY.L4.alpha * starFade;
    this.nebula.alpha = this.theme.hazeAlpha * (1 - DAWN_FADE.nebula * c.dawn);

    this.feature?.update(dt, c);
  }

  /** B2 snow static: opens a persistent 10 px hole where a star was pinned or an enemy calmed (no-op elsewhere). */
  punchHole(x: number, y: number): void {
    this.feature?.punchHole?.(x, y);
  }

  /**
   * Blends the sky toward the dawn gradient (0 = night, 1 = full dawn). The visible blend follows
   * the target at most 1/3 per second, so even a jump to 1 takes ≥ 3 s (§2). B2's snow fades out with it.
   */
  setDawn(t: number): void {
    this.dawnTarget = Phaser.Math.Clamp(t, 0, 1);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.sky.setVisible(v);
    this.dawnSky?.setVisible(v);
    for (const f of this.far) f.setVisible(v);
    this.nebula.setVisible(v);
    this.near.setVisible(v);
    this.feature?.setVisible(v);
  }
}
