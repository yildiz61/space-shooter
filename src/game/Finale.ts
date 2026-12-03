import Phaser from 'phaser';
import { DEPTH } from '../config';
import type { Boss } from './Boss';
import type { WeaponSystem } from './Weapons';
import type { StarSystem } from './StarSystem';
import type { Background } from '../gfx/Background';
import { CONSTELLATIONS } from '../data/constellations';
import type { ConstellationDef } from '../data/types';
import { PALETTE, hex } from '../theme/theme';
import { canvasTexture, pixelLine } from '../gfx/pixelart';
import { audio } from '../audio/AudioDirector';
import { bus } from '../core/bus';
import { t, tr } from '../core/i18n';
import { reducedMotion } from '../core/settings';

/** The finale's stage boss (DESIGN.md §8) and the stage that wears the snow static (§10). */
export const FINALE_BOSS_ID = 'sleepless_sky';
export const SNOW_STAGE_ID = 'b2_three_am';
/**
 * The colour the finale hands over to the SignOff scene through (fade out here, fade in there): a muted
 * dusk rose as bright as the dawn on both sides (luma ≈ 0.38), so the morning never dips to black (§11).
 */
export const DAWN_HANDOFF_RGB = [118, 86, 95] as const;

/** Centres of the boxes where SkyMap.drawEarned hangs earlier constellations: each helper lights up there first. */
const EARNED_HOME = [
  { x: 49, y: 395 },
  { x: 311, y: 365 },
  { x: 50, y: 500 },
];
/** Formation beside the ship: left, right, just below. */
const SLOTS = [
  { x: -28, y: 4 },
  { x: 28, y: 4 },
  { x: 0, y: 28 },
];
/** Helping starlight (§8 P3): a homing cream note every 2 s per constellation, every 1 s when it is complete (gold). */
const HELP = { every: 2, everyGold: 1, box: 22, follow: 3, arriveDist: 10, homeSec: 2.4 };
/**
 * The sky turns toward dawn in three steps (P3 → nodding off → calmed); the blend approaches each
 * goal at most this fast per second, far slower than the Background's own ≥ 3 s limit. After the
 * calm sequence: the slogan, every star still floating is pinned, then the station signs off
 * (§10: ≈ 20 s of dawn and sign-off after the calm).
 */
const DAWN = { hour: 0.2, hourRate: 0.02, nodding: 0.45, noddingRate: 0.03, calm: 1, calmRate: 0.045, sloganAt: 1.5, pinAt: 5, signOffAt: 11 };

interface Helper {
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  /** Smoothed follow position (the float is added on top when drawing). */
  x: number;
  y: number;
  slot: { x: number; y: number };
  home: { x: number; y: number };
  every: number;
  t: number;
  arrived: boolean;
  leaving: boolean;
  gone: boolean;
}

export interface FinaleHost {
  scene: Phaser.Scene;
  weapons: Pick<WeaponSystem, 'helperNote'>;
  stars: Pick<StarSystem, 'collectAll' | 'pinAll'>;
  bg: Pick<Background, 'setDawn'>;
  ship: () => { x: number; y: number; alive: boolean };
  /** Constellations earned earlier in this run (RunState.earned). */
  earned: () => readonly { id: string; gold: boolean }[];
}

type Step = 'night' | 'hour' | 'nodding' | 'calm' | 'dawn';

/**
 * The B2 finale around "Der schlaflose Himmel" (DESIGN.md §8, §10, §13 moment 5). The boss itself
 * (patterns, drain trigger, closing eyes) lives in data/bosses/sleepless_sky.ts; this runs the parts
 * that belong to the scene:
 *  - P3 "Die letzte Stunde": every constellation earned this run lights up where it hangs on the
 *    sky map, glides down beside the ship and sends helping starlight (WeaponSystem.helperNote).
 *  - "Einnicken": every star on screen is collected automatically, the dawn progression plays
 *    without drums; the helpers keep playing, their hits ring bells and speed up the drain.
 *  - Calmed: the helpers rise home, the sky blends into dawn (B2's snow fades with it), the slogan,
 *    the last stars are pinned, and `startDawn`'s callback lets the station sign off.
 */
export class Finale {
  private host: FinaleHost;
  private step: Step = 'night';
  private helpers: Helper[] = [];
  private dawn = 0;
  private goal = 0;
  private rate = 0;

  constructor(host: FinaleHost) {
    this.host = host;
  }

  /** Called every frame after the boss updated (boss may be null or the mid-boss). */
  update(dt: number, boss: Boss | null): void {
    const b = boss && boss.def.id === FINALE_BOSS_ID ? boss : null;
    if (b) {
      if (this.step === 'night' && b.phase >= 2) this.enterHour();
      if ((this.step === 'night' || this.step === 'hour') && b.draining) this.enterNodding();
      if ((this.step === 'night' || this.step === 'hour' || this.step === 'nodding') && b.calmed) this.enterCalm();
    }
    // nodding off: every star on screen (and the stardust its bullets became) flies home to you
    if (this.step === 'nodding') this.host.stars.collectAll();
    const step = this.rate * dt;
    const next = this.dawn + Phaser.Math.Clamp(this.goal - this.dawn, -step, step);
    if (next !== this.dawn) {
      this.dawn = next;
      this.host.bg.setDawn(next);
    }
    this.updateHelpers(dt, b);
  }

  /** The boss is gone (calm sequence over): dawn, slogan, pin the rest, then `onDone` (sign-off). */
  startDawn(onDone: () => void): void {
    if (this.step === 'dawn') return;
    if (this.step !== 'calm') this.enterCalm();
    this.step = 'dawn';
    audio.playSongById('dawn');
    this.host.stars.collectAll();
    const time = this.host.scene.time;
    time.delayedCall(DAWN.sloganAt * 1000, () => bus.emit('message', { text: t('slogan'), ms: 3400 }));
    time.delayedCall(DAWN.pinAt * 1000, () => this.host.stars.pinAll());
    time.delayedCall(DAWN.signOffAt * 1000, onDone);
  }

  /**
   * From "nodding off" on nothing interrupts the finale: the scene holds back Listener Mail (the
   * run ends with the sign-off, so level-ups still pending then simply lapse).
   */
  get quiet(): boolean {
    return this.step === 'nodding' || this.step === 'calm' || this.step === 'dawn';
  }

  destroy(): void {
    for (const h of this.helpers) this.dropHelper(h);
    this.helpers = [];
  }

  // ================================================================== steps

  private toward(goal: number, rate: number): void {
    this.goal = goal;
    this.rate = rate;
  }

  private enterHour(): void {
    this.step = 'hour';
    this.toward(DAWN.hour, DAWN.hourRate);
    const list = this.host.earned().slice(0, SLOTS.length);
    if (!list.length) return;
    list.forEach((e, k) => this.addHelper(e.id, e.gold, k));
    audio.sfx('node');
    bus.emit('message', { text: tr({ de: 'Deine Sternbilder leuchten mit', en: 'Your constellations shine along' }), ms: 2600 });
  }

  private enterNodding(): void {
    this.step = 'nodding';
    this.toward(DAWN.nodding, DAWN.noddingRate);
    this.host.stars.collectAll();
    // the dawn progression, without drums, while its eyes close
    audio.playSongById('dawn');
    bus.emit('message', { text: tr({ de: 'Der Himmel nickt ein …', en: 'The sky is nodding off …' }), ms: 3000 });
  }

  private enterCalm(): void {
    this.step = 'calm';
    this.toward(DAWN.calm, DAWN.calmRate);
    // the constellations rise back to where they hang on the sky map
    for (const h of this.helpers) this.sendHome(h);
  }

  // ================================================================== helpers

  /** A small copy of an earned constellation (gold threads; white nodes once it is complete). */
  private helperTexture(def: ConstellationDef, gold: boolean): string {
    const key = `finale_helper_${def.id}${gold ? '_gold' : ''}`;
    if (this.host.scene.textures.exists(key)) return key;
    const size = HELP.box + 4;
    canvasTexture(this.host.scene, key, size, size, (ctx) => {
      const pts = def.nodes.map(([x, y]) => ({ x: 2 + (x / 100) * HELP.box, y: 2 + (y / 100) * HELP.box }));
      ctx.globalAlpha = 0.6;
      for (const [a, b] of def.edges) pixelLine(ctx, pts[a].x, pts[a].y, pts[b].x, pts[b].y, hex(PALETTE.starGold));
      ctx.globalAlpha = 1;
      ctx.fillStyle = hex(gold ? PALETTE.starWhite : PALETTE.starGold);
      for (const p of pts) ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 2);
    });
    return key;
  }

  private addHelper(id: string, gold: boolean, k: number): void {
    const def = CONSTELLATIONS[id as ConstellationDef['id']];
    if (!def) return;
    const s = this.host.scene;
    const home = EARNED_HOME[k];
    // it lights up on the sky first (a slow gold swell, never a flash) …
    const swell = s.add.image(home.x, home.y, 'glow32_gold').setDepth(DEPTH.BG_STARS + 2).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setScale(1.6);
    s.tweens.add({ targets: swell, alpha: 0.45, duration: 600, yoyo: true, hold: 300, ease: 'Sine.easeInOut', onComplete: () => swell.destroy() });
    // … then glides down beside the ship
    const img = s.add.image(home.x, home.y, this.helperTexture(def, gold)).setDepth(DEPTH.PLAYER - 1).setAlpha(0);
    const glow = s.add.image(home.x, home.y, 'glow16').setDepth(DEPTH.PLAYER - 2).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    s.tweens.add({ targets: img, alpha: 0.9, duration: 700, delay: 300 });
    s.tweens.add({ targets: glow, alpha: 0.25, duration: 700, delay: 300 });
    this.helpers.push({ img, glow, x: home.x, y: home.y, slot: SLOTS[k], home, every: gold ? HELP.everyGold : HELP.every, t: 0.4 + k * 0.35, arrived: false, leaving: false, gone: false });
  }

  private updateHelpers(dt: number, boss: Boss | null): void {
    if (!this.helpers.length) return;
    const ship = this.host.ship();
    const fighting = !!boss && boss.alive && !boss.calmed && (boss.phase >= 2 || boss.draining);
    const k = 1 - Math.exp(-dt * HELP.follow);
    const rm = reducedMotion();
    const now = this.host.scene.time.now / 1000;
    for (const h of this.helpers) {
      if (h.leaving) continue;
      const tx = ship.x + h.slot.x;
      const ty = ship.y + h.slot.y;
      h.x += (tx - h.x) * k;
      h.y += (ty - h.y) * k;
      // a gentle float (±1.5 px at 0.5 Hz); still with reduced motion
      const bob = rm ? 0 : Math.sin(now * Math.PI + h.slot.x) * 1.5;
      h.img.setPosition(Math.round(h.x), Math.round(h.y + bob));
      h.glow.setPosition(h.img.x, h.img.y);
      if (!h.arrived && Math.hypot(tx - h.x, ty - h.y) < HELP.arriveDist) h.arrived = true;
      if (!h.arrived || !fighting || !ship.alive) continue;
      h.t -= dt;
      if (h.t <= 0) {
        h.t += h.every;
        this.host.weapons.helperNote(h.img.x, h.img.y - 8);
        // the constellation brightens a touch as it sends its note (0.25 → 0.4, eased back)
        this.host.scene.tweens.add({ targets: h.glow, alpha: 0.4, duration: 120, yoyo: true, ease: 'Sine.easeOut' });
      }
    }
  }

  private sendHome(h: Helper): void {
    if (h.leaving) return;
    h.leaving = true;
    const s = this.host.scene;
    const ms = HELP.homeSec * 1000;
    s.tweens.killTweensOf(h.glow);
    s.tweens.add({ targets: [h.img, h.glow], x: h.home.x, y: h.home.y, duration: ms, ease: 'Sine.easeInOut' });
    s.tweens.add({ targets: [h.img, h.glow], alpha: 0, duration: ms * 0.6, delay: ms * 0.4, ease: 'Sine.easeIn', onComplete: () => this.dropHelper(h) });
  }

  private dropHelper(h: Helper): void {
    if (h.gone) return;
    h.gone = true;
    const s = this.host.scene;
    s.tweens.killTweensOf(h.img);
    s.tweens.killTweensOf(h.glow);
    h.img.destroy();
    h.glow.destroy();
  }
}
