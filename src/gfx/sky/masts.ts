import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../../config';
import { PALETTE, hex } from '../../theme/theme';
import { artRng, canvasTexture, pixelCircle } from '../pixelart';
import { PixelBuf, bayer } from './paint';
import { SKY, easeInOut, type SkyCtx, type SkyFeature } from './layers';

/**
 * A1 "Funkmasten-Archipel" (DESIGN.md §10): little pebble moons drift past, each carrying lattice
 * antenna masts — the relay network of STARHUSH FM. Their amber position lights breathe on every
 * downbeat (alpha 0.4 → 0.8 in 0.5 s, then settle back), so the sky quietly keeps time with the
 * radio. The title reuses two of the moons, resting low on the horizon.
 *
 * Silhouettes are `smoke` with `velvet`/`duskPlum` dither shading (smoke = "Silhouetten (L5)").
 * The lights are `lampAmber`: the station's own warm light, the same amber as the hut window.
 */

interface MastDef {
  /** Horizontal position as a fraction of the moon width. */
  at: number;
  height: number;
  dish?: boolean;
}

interface MoonDef {
  w: number;
  body: number;
  masts: MastDef[];
  /** Tiny dark hut at this fraction of the width. */
  hut?: number;
  seed: number;
}

const MOONS: readonly MoonDef[] = [
  { w: 84, body: 28, masts: [{ at: 0.62, height: 44 }], seed: 3 },
  { w: 118, body: 38, masts: [{ at: 0.3, height: 60, dish: true }, { at: 0.76, height: 32 }], seed: 5 },
  { w: 58, body: 20, masts: [{ at: 0.46, height: 28 }], seed: 7 },
  { w: 98, body: 32, masts: [{ at: 0.6, height: 68, dish: true }], hut: 0.26, seed: 11 },
];

const moonKey = (i: number) => `sky_moon_${i}`;
const lightKey = (i: number) => `sky_moon_${i}_lights`;

/** Bakes every pebble moon (silhouette + separate position-light texture). */
export function ensureMoonTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists(lightKey(MOONS.length - 1))) return;
  MOONS.forEach((def, i) => bakeMoon(scene, i, def));
}

function bakeMoon(scene: Phaser.Scene, index: number, def: MoonDef): void {
  const P = PALETTE;
  const tallest = Math.max(...def.masts.map((m) => m.height));
  const W = def.w + 4;
  const H = tallest + def.body + 12;
  const cx = W / 2;
  const cy = H - def.body / 2 - 1;
  const rx = def.w / 2;
  const ry = def.body / 2;
  const rnd = artRng(def.seed * 7717);
  const p1 = rnd() * Math.PI * 2;
  const p2 = rnd() * Math.PI * 2;
  /** Lumpy pebble outline: radius factor by angle. */
  const lump = (a: number) => 1 + 0.05 * Math.sin(3 * a + p1) + 0.03 * Math.sin(7 * a + p2);
  const inside = (x: number, y: number) => {
    const dx = (x + 0.5 - cx) / rx;
    const dy = (y + 0.5 - cy) / ry;
    const f = lump(Math.atan2(dy, dx));
    return dx * dx + dy * dy <= f * f;
  };
  /** Topmost body pixel in column x (the surface the masts stand on). */
  const surface = (x: number) => {
    for (let y = 0; y < H; y++) if (inside(x, y)) return y;
    return H - 1;
  };
  const lights: [number, number, number][] = [];

  // body: smoke, shaded away from the upper left with two dithered steps
  const body = new PixelBuf(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!inside(x, y)) continue;
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      const s = dx * 0.55 + dy * 0.85;
      let c: number = P.smoke;
      if (s > 0.75 || (s > 0.45 && (s - 0.45) / 0.3 > bayer(x, y))) c = P.duskPlum;
      else if (s > 0.1 && (s - 0.1) / 0.35 > bayer(x, y)) c = P.velvet;
      body.set(x, y, c);
    }
  }

  canvasTexture(scene, moonKey(index), W, H, (ctx) => {
    ctx.putImageData(new ImageData(body.data, W, H), 0, 0);
    const px = (x: number, y: number, w: number, h: number, c: number, a = 1) => {
      ctx.globalAlpha = a;
      ctx.fillStyle = hex(c);
      ctx.fillRect(x, y, w, h);
    };
    // craters: a dark dent with a lit lower lip
    const craters = 2 + Math.floor(rnd() * 2);
    for (let k = 0; k < craters; k++) {
      const x = Math.round(cx + (rnd() - 0.5) * rx * 1.1);
      const y = Math.round(cy + (rnd() - 0.2) * ry * 0.7);
      const r = 2 + Math.floor(rnd() * 3);
      if (!inside(x - r, y) || !inside(x + r, y + 1)) continue;
      px(x - r, y, r * 2, 1, P.duskPlum);
      px(x - r + 1, y + 1, r * 2 - 2, 1, P.smoke, 0.6);
    }
    // tiny dark hut (no lit window: only the STARHUSH hut glows)
    if (def.hut !== undefined) {
      const hx = Math.round(W * def.hut);
      const hy = surface(hx + 4);
      px(hx, hy - 6, 9, 7, P.duskPlum);
      for (let i = 0; i < 4; i++) px(hx - 1 + i, hy - 7 - i, 11 - i * 2, 1, P.smoke);
      px(hx + 3, hy - 4, 2, 3, P.midnight);
    }
    // masts: tapered lattice towers with zig-zag bracing, guy wires and an antenna whip
    for (const m of def.masts) {
      const x0 = Math.round(W * m.at);
      const base = surface(x0) + 2;
      const top = base - m.height;
      for (let y = top; y <= base; y++) {
        const hw = Math.round(0.5 + ((y - top) / m.height) * 2.2);
        px(x0 - hw, y, 1, 1, P.smoke);
        px(x0 + hw, y, 1, 1, P.smoke);
        // bracing: one diagonal pixel walking between the rails, flipping every 5 px
        const seg = Math.floor((y - top) / 5);
        const f = ((y - top) % 5) / 5;
        const bx = seg % 2 === 0 ? x0 - hw + f * hw * 2 : x0 + hw - f * hw * 2;
        px(Math.round(bx), y, 1, 1, P.smoke, 0.8);
      }
      px(x0, top - 6, 1, 6, P.smoke);
      px(x0 - 2, top - 1, 5, 1, P.smoke);
      if (m.dish) {
        const dy = Math.round(top + m.height * 0.3);
        px(x0 - 6, dy - 1, 1, 4, P.smoke);
        px(x0 - 5, dy - 2, 1, 1, P.smoke);
        px(x0 - 5, dy + 3, 1, 1, P.smoke);
        px(x0 - 4, dy, 3, 1, P.smoke, 0.7);
      }
      // guy wires (dotted)
      const wy = Math.round(top + m.height * 0.4);
      for (const dir of [-1, 1]) {
        const ex = x0 + dir * Math.round(m.height * 0.45);
        const ey = surface(Math.max(0, Math.min(W - 1, ex)));
        const steps = Math.max(Math.abs(ex - x0), Math.abs(ey - wy));
        for (let s = 0; s <= steps; s += 2) {
          const x = Math.round(x0 + ((ex - x0) * s) / steps);
          const y = Math.round(wy + ((ey - wy) * s) / steps);
          if (!inside(x, y)) px(x, y, 1, 1, P.smoke, 0.55);
        }
      }
      lights.push([x0, top - 7, 1]);
      if (m.height > 40) lights.push([x0, Math.round(top + m.height * 0.55), 0.7]);
    }
    ctx.globalAlpha = 1;
  });

  // position lights on their own texture, so they can breathe independently of the silhouette
  canvasTexture(scene, lightKey(index), W, H, (ctx) => {
    for (const [x, y, k] of lights) {
      ctx.globalAlpha = 0.1 * k;
      pixelCircle(ctx, x, y, 4, hex(P.lampAmber));
      ctx.globalAlpha = 0.28 * k;
      pixelCircle(ctx, x, y, 2, hex(P.lampAmber));
      ctx.globalAlpha = k;
      ctx.fillStyle = hex(P.lampAmber);
      ctx.fillRect(x - (k < 1 ? 0 : 1), y - (k < 1 ? 0 : 1), k < 1 ? 1 : 2, k < 1 ? 1 : 2);
      ctx.fillStyle = hex(P.cream);
      if (k >= 1) ctx.fillRect(x - 1, y - 1, 1, 1);
    }
    ctx.globalAlpha = 1;
  });
}

// ------------------------------------------------------------------ downbeat breathing

/** Light curve: rise 0.4 → 0.8 over 0.5 s on the downbeat (§10), then settle back to 0.4. */
const BREATH = { low: 0.4, high: 0.8, rise: 0.5, fall: 1.6, rm: 0.6 };

/**
 * Tracks downbeats from the audio clock. If the radio is silent (no beats yet, muted, paused
 * AudioContext) it keeps breathing at the stage tempo so the lights never just freeze mid-glow.
 */
export class DownbeatBreath {
  private last = -99;
  private heard = -99;
  private now = 0;
  /** Alpha when the current breath began (a quick tempo can catch the light mid-fall: no jump). */
  private from: number = BREATH.low;
  private current: number = BREATH.low;
  private readonly barS: number;

  constructor(bpm: number) {
    this.barS = (4 * 60) / Math.max(40, bpm);
  }

  beat(b: number): void {
    this.heard = this.now;
    if (b === 0) this.breathe();
  }

  private breathe(): void {
    this.last = this.now;
    this.from = this.current;
  }

  /** Advances the clock and returns the current light alpha. */
  alpha(now: number, rm: boolean): number {
    this.now = now;
    if (rm) return (this.current = BREATH.rm);
    if (now - this.heard > this.barS * 1.5 && now - this.last >= this.barS) this.breathe();
    const s = now - this.last;
    this.current =
      s < BREATH.rise
        ? this.from + (BREATH.high - this.from) * easeInOut(s / BREATH.rise)
        : BREATH.high - (BREATH.high - BREATH.low) * easeInOut((s - BREATH.rise) / BREATH.fall);
    return this.current;
  }
}

// ------------------------------------------------------------------ A1 archipelago

interface Moon {
  body: Phaser.GameObjects.Image;
  lights: Phaser.GameObjects.Image;
  active: boolean;
  y: number;
}

/** L5 for A1: at most two pebble moons drift down at 40 px/s, hugging the left and right edges. */
export class MastArchipelago implements SkyFeature {
  private moons: Moon[] = [];
  private breath: DownbeatBreath;
  private rnd: () => number;
  private spawnIn = 4;
  private side = 0;
  private lastDef = -1;
  private visible = true;

  constructor(scene: Phaser.Scene, bpm: number, seed: number) {
    ensureMoonTextures(scene);
    this.breath = new DownbeatBreath(bpm);
    this.rnd = artRng(seed);
    for (let i = 0; i < SKY.L5.maxObjects; i++) {
      const body = scene.add.image(0, 0, moonKey(0)).setDepth(SKY.L5.depth).setAlpha(SKY.L5.alpha).setScrollFactor(0).setVisible(false);
      const lights = scene.add.image(0, 0, lightKey(0)).setDepth(SKY.L5.depth + 0.01).setScrollFactor(0).setVisible(false);
      this.moons.push({ body, lights, active: false, y: 0 });
    }
    // open on a moon already in view, so the stage card shows its signature straight away
    this.spawn(this.moons[0], 190);
  }

  private spawn(m: Moon, y?: number): void {
    let d = Math.floor(this.rnd() * MOONS.length);
    if (d === this.lastDef) d = (d + 1) % MOONS.length;
    this.lastDef = d;
    m.body.setTexture(moonKey(d));
    m.lights.setTexture(lightKey(d));
    // alternate sides; moons may hang half off-screen, which reads as a scattered archipelago
    this.side = 1 - this.side;
    const w = MOONS[d].w;
    const x = this.side === 0 ? 14 + this.rnd() * 70 : GAME_W - 14 - this.rnd() * 70;
    const flip = this.rnd() < 0.5;
    m.body.setFlipX(flip).setX(Math.round(x + (this.side === 0 ? -w * 0.1 : w * 0.1)));
    m.lights.setFlipX(flip).setX(m.body.x);
    m.y = y ?? -m.body.height / 2;
    m.active = true;
    m.body.setVisible(this.visible);
    m.lights.setVisible(this.visible);
  }

  onBeat(b: number): void {
    this.breath.beat(b);
  }

  update(dt: number, ctx: SkyCtx): void {
    const v = SKY.L5.speed * (ctx.rm ? SKY.RM_PARALLAX : 1) * dt;
    const a = this.breath.alpha(ctx.time, ctx.rm);
    let active = 0;
    for (const m of this.moons) {
      if (!m.active) continue;
      m.y += v;
      if (m.y - m.body.height / 2 > GAME_H) {
        m.active = false;
        m.body.setVisible(false);
        m.lights.setVisible(false);
        continue;
      }
      active++;
      const y = Math.round(m.y);
      m.body.y = y;
      m.lights.y = y;
      m.lights.alpha = a;
    }
    this.spawnIn -= dt * (ctx.rm ? SKY.RM_PARALLAX : 1);
    if (this.spawnIn <= 0 && active < SKY.L5.maxObjects) {
      const free = this.moons.find((m) => !m.active);
      if (free) this.spawn(free);
      this.spawnIn = 7 + this.rnd() * 5;
    }
  }

  setVisible(v: boolean): void {
    this.visible = v;
    for (const m of this.moons) {
      m.body.setVisible(v && m.active);
      m.lights.setVisible(v && m.active);
    }
  }
}

// ------------------------------------------------------------------ title horizon

/** Title: two relay moons rest low on the horizon at the corners; their lights breathe with the menu song. */
export class TitleMoons implements SkyFeature {
  private parts: Phaser.GameObjects.Image[] = [];
  private lights: Phaser.GameObjects.Image[] = [];
  private breath: DownbeatBreath;

  constructor(scene: Phaser.Scene, bpm: number) {
    ensureMoonTextures(scene);
    this.breath = new DownbeatBreath(bpm);
    const spots: [number, number, number, boolean][] = [
      [2, 32, GAME_H - 28, false],
      [0, GAME_W - 40, GAME_H - 62, true],
    ];
    for (const [d, x, y, flip] of spots) {
      const body = scene.add.image(x, y, moonKey(d)).setDepth(SKY.L5.depth).setAlpha(0.24).setFlipX(flip).setScrollFactor(0);
      const light = scene.add.image(x, y, lightKey(d)).setDepth(SKY.L5.depth + 0.01).setFlipX(flip).setScrollFactor(0);
      this.parts.push(body, light);
      this.lights.push(light);
    }
  }

  onBeat(b: number): void {
    this.breath.beat(b);
  }

  update(_dt: number, ctx: SkyCtx): void {
    const a = this.breath.alpha(ctx.time, ctx.rm) * 0.85;
    for (const l of this.lights) l.alpha = a;
  }

  setVisible(v: boolean): void {
    for (const p of this.parts) p.setVisible(v);
  }
}
