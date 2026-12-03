import Phaser from 'phaser';
import type { Boss, BossDef } from '../../game/Boss';
import { PALETTE, hex } from '../../theme/theme';
import { canvasTexture } from '../../gfx/pixelart';
import { scribbleOverlay } from '../../gfx/gameTextures';
import { DEPTH, GAME_W, LIMITS } from '../../config';
import { audio } from '../../audio/AudioDirector';
import { reducedMotion } from '../../core/settings';

const P = PALETTE;

/** Texture size (40×56 pot plus handle, spout and the ink outline) and the pot's centre in it. */
const TW = 48;
const TH = 60;
const CX = 24;
const CY = 30;

/** Points on the pot, relative to its centre. */
const LID = { x: 0, y: -24 };
const SPOUT = { x: 21, y: -23 };
/** The little safety valve on the boiler: the weak point (coral dashed outline, ×1.5). */
const VALVE = { x: 15, y: 9, r: 6 };
const WEAK_MUL = 1.5;
/** Hover band (DESIGN.md §8 mid-bosses: y 90–140) and how fast the pot wanders along it. */
const BAND = { xMin: 72, xMax: GAME_W - 72, yMin: 98, yMax: 132, speed: 18 };
/** P1 "Beans": 6 orbs thrown up out of the lid every 2.0 s, gravity 90 px/s², terminal 110 px/s. */
const BEANS = { count: 6, vy: -120, vxMin: 20, vxMax: 80, gravity: 90, terminal: 110, every: 2.0 };
/** P2 "Whistle": 1.0 s whistle, then two rings of 14 orbs, 0.6 s apart, the second half a step on. */
const WHISTLE = { ms: 1000, count: 14, speed: 80, gap: 0.6, every: 3.2 };
/** Steam curls rising from the spout. */
const STEAM = { n: 3, period: 1.8, rise: 16, idle: 0.35, bright: 0.85 };
/** Calmed, it tips its spout down this far to pour out the last drop. */
const POUR_DEG = 26;

type MokaBoss = Boss & {
  steam?: Phaser.GameObjects.Image[];
  weakRing?: Phaser.GameObjects.Image;
};

// ------------------------------------------------------------------ art

/** Half-width of the pot's silhouette at row `dy` (−1 outside): knob, lid, server, waist, boiler, base. */
function potHalfWidth(dy: number): number {
  if (dy < -28 || dy > 27) return -1;
  if (dy <= -26) return 2; // lid knob
  if (dy <= -22) return dy + 33; // lid: 8 … 11
  if (dy <= -2) {
    // upper chamber (the server): 15 at the top, narrowing to the waist; bevelled corners (octagon)
    const w = 15 - Math.round((5 * (dy + 21)) / 19);
    return dy === -21 ? w - 2 : dy === -20 ? w - 1 : w;
  }
  if (dy <= 2) return 11; // the screw joint
  if (dy <= 25) {
    // lower chamber (the boiler): 10 at the waist, 16 at the bottom; bevelled corners
    const w = 10 + Math.round((6 * (dy - 3)) / 22);
    return dy === 25 ? w - 2 : dy === 24 ? w - 1 : w;
  }
  return 15; // base
}

interface PotColors {
  left: string;
  mid: string;
  right: string;
  shine: string;
  knob: string;
  joint: string;
  handle: string;
  valve: string;
}

/** Dark roast while awake, milky coffee once calmed (DESIGN.md §8: "wird entkoffeiniert"). */
const ROAST: PotColors = {
  left: hex(P.duskPlum),
  mid: hex(P.velvet),
  right: hex(P.smoke),
  shine: hex(P.staticLilac),
  knob: hex(P.duskPlum),
  joint: hex(P.smoke),
  handle: hex(P.duskPlum),
  valve: hex(P.smoke),
};
const MILK: PotColors = {
  left: hex(P.smoke),
  mid: hex(P.staticLilac),
  right: hex(P.cream),
  shine: hex(P.cream),
  knob: hex(P.smoke),
  joint: hex(P.staticLilac),
  handle: hex(P.velvet),
  valve: hex(P.staticLilac),
};

/** Colour of pot pixel (dx, dy) relative to the centre, or null when outside. */
function potPixel(dx: number, dy: number, c: PotColors): string | null {
  const hw = potHalfWidth(dy);
  // handle (left): a bakelite bracket off the server
  if (dx < 0 && (hw < 0 || dx < -hw)) {
    const bar = dx >= -22 && dx <= -20 && dy >= -18 && dy <= -5;
    const arm = dx >= -22 && ((dy >= -19 && dy <= -17) || (dy >= -6 && dy <= -4)) && dx < -potHalfWidth(dy) + 1;
    return bar || arm ? c.handle : null;
  }
  // spout (right): a beak along the top of the server
  if (dx > 0 && dy >= -21 && dy <= -16 && hw >= 0 && dx > hw && dx <= hw + (-15 - dy)) return dy === -21 ? c.shine : c.right;
  // safety valve (right, on the boiler)
  if (dx > 0 && dy >= 7 && dy <= 11 && hw >= 0 && dx > hw && dx <= hw + 4 - (dy === 7 || dy === 11 ? 1 : 0)) return dy === 9 && dx === hw + 3 ? hex(P.ink) : c.valve;
  if (hw < 0 || Math.abs(dx) > hw) return null;
  if (dy <= -26) return dx === 1 && dy === -28 ? c.shine : c.knob;
  if (dy === -1 || dy === 2) return hex(P.ink); // joint rims
  if (dy >= 0 && dy <= 1) return (dx + 30) % 3 === 0 ? hex(P.ink) : c.joint; // screw ridges
  if (dy >= 26) return dy === 27 ? hex(P.ink) : c.left;
  if (dy === -25) return c.shine; // the lid's top catches the light
  // three facets of the octagon (left shade, front, right light) and a thin shine line
  const u = dx / Math.max(1, hw);
  if (u > 0.42 && u <= 0.56) return c.shine;
  return u < -0.42 ? c.left : u > 0.42 ? c.right : c.mid;
}

/** Sleepy face on the boiler's front facet; closed, content eyes once decaffeinated. */
function paintFace(ctx: CanvasRenderingContext2D, calm: boolean): void {
  const px = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(CX + x, CY + y, w, h);
  };
  for (const ex of [-6, 3]) {
    if (calm) {
      px(ex, 13, 1, 1, hex(P.ink));
      px(ex + 1, 14, 2, 1, hex(P.ink));
      px(ex + 3, 13, 1, 1, hex(P.ink));
      continue;
    }
    px(ex, 13, 4, 2, hex(P.cream));
    px(ex - 1, 11, 6, 2, hex(P.duskPlum)); // the heavy lid
    px(ex - 1, 13, 6, 1, hex(P.ink)); // lash line
    px(ex + 1, 14, 2, 1, hex(P.ink)); // drowsy pupil
  }
  if (calm) {
    px(-1, 18, 1, 1, hex(P.ink));
    px(0, 19, 2, 1, hex(P.ink));
    px(2, 18, 1, 1, hex(P.ink));
  } else {
    // a small yawning "o"
    px(0, 17, 2, 1, hex(P.ink));
    px(-1, 18, 1, 2, hex(P.ink));
    px(2, 18, 1, 2, hex(P.ink));
    px(0, 20, 2, 1, hex(P.ink));
  }
}

/** Paints the pot pixel by pixel with a 1 px ink outline. */
function paintPot(ctx: CanvasRenderingContext2D, c: PotColors, calm: boolean): void {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= TW || y >= TH ? null : potPixel(x - CX, y - CY, c));
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      const col = at(x, y);
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      } else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) {
        ctx.fillStyle = hex(P.ink);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  paintFace(ctx, calm);
}

function makeMokaTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, 'boss_moka', TW, TH, (ctx) => paintPot(ctx, ROAST, false));
  canvasTexture(scene, 'boss_moka_calm', TW, TH, (ctx) => paintPot(ctx, MILK, true));
  scribbleOverlay(scene, 'boss_moka_scribble', TW, TH, 523, 1.2);
  // a steam curl: a soft S of cream pixels (its alpha is set per frame)
  canvasTexture(scene, 'boss_moka_steam', 8, 14, (ctx) => {
    ctx.fillStyle = hex(P.cream);
    for (let y = 0; y < 14; y++) {
      const x = Math.round(3.5 + 2.5 * Math.sin(y * 0.55));
      ctx.fillRect(x, y, y > 9 ? 2 : 1, 1);
    }
  });
  // coral dashed outline around the safety valve (reads as an outline, never as a bullet)
  const R = VALVE.r;
  const S = R * 2 + 3;
  canvasTexture(scene, 'boss_moka_weak', S, S, (ctx) => {
    ctx.fillStyle = hex(P.telegraphCoral);
    const c = R + 1;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x - c, y - c);
        if (Math.abs(d - R) <= 0.5 && Math.floor((Math.atan2(y - c, x - c) + Math.PI) * 3) % 2 === 0) ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  // the last drop of milky coffee it pours out when calmed
  canvasTexture(scene, 'boss_moka_drop', 3, 4, (ctx) => {
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(1, 0, 1, 1);
    ctx.fillRect(0, 1, 3, 2);
    ctx.fillRect(1, 3, 1, 1);
  });
}

// ------------------------------------------------------------------ patterns

/** A point on the pot that follows it while it wanders (telegraph glows track the moving pot). */
function anchor(b: Boss, ox: number, oy: number): { x: number; y: number } {
  return {
    get x() {
      return b.x + ox * b.body.scaleX;
    },
    get y() {
      return b.y + oy * b.body.scaleY;
    },
  };
}

/** Drifts to another spot in the hover band (always at least 50 px away), then rests a moment. */
function* wander(b: Boss) {
  let x = b.x;
  for (let guard = 0; guard < 8 && Math.abs(x - b.x) < 50; guard++) x = Phaser.Math.Between(BAND.xMin, BAND.xMax);
  const y = Phaser.Math.Between(BAND.yMin, BAND.yMax);
  yield* b.moveTo(x, y, Math.max(1.2, Phaser.Math.Distance.Between(b.x, b.y, x, y) / BAND.speed));
  yield 0.8;
}

/**
 * P1 "Beans": the lid glows 0.8 s, then 6 orbs are thrown up in arcs, 3 to each side (vx 20–80,
 * stratified so they never bunch), and fall under gravity; at the top of each arc they hang, easy
 * to read. The launch speed is capped at the terminal speed (110 px/s), so gravity never has to
 * snap a fresh bean down to it in one frame (≤ 90 px/s², DESIGN.md §11).
 */
function* beans(b: Boss) {
  yield* b.telegraph(anchor(b, LID.x, LID.y), LIMITS.BOSS_TELEGRAPH_MS, 1.2);
  const from = b.at(LID.x, LID.y);
  const n = b.bullets.n(BEANS.count);
  const perSide = Math.ceil(n / 2);
  const terminal = Math.min(BEANS.terminal * b.bullets.mods.speedMul, b.bullets.mods.maxSpeed);
  for (let k = 0; k < n; k++) {
    const side = k % 2 === 0 ? -1 : 1;
    const slot = Math.floor(k / 2);
    const vx = side * Phaser.Math.Linear(BEANS.vxMin, BEANS.vxMax, (slot + Math.random()) / perSide);
    // shoot() scales the launch by the same speedMul as `terminal`, so it never starts above it
    const launch = Math.min(Math.hypot(vx, BEANS.vy), BEANS.terminal);
    b.bullets.shoot(from.x, from.y, Math.atan2(BEANS.vy, vx), launch, 'orb', { gravity: BEANS.gravity, maxSpeed: terminal });
  }
  yield BEANS.every - b.leadSec();
}

/**
 * P2 "Whistle": the valve whistles for 1.0 s (coral glow, the steam brightens), then two rings of
 * 14 orbs leave the pot 0.6 s apart. The first ring straddles you (stand still), the second is
 * turned half a step (12.9°) so one orb comes straight at you: step aside into its gap.
 */
function* whistle(b: Boss) {
  b.mem.whistle = 1;
  yield* b.telegraph(anchor(b, VALVE.x, VALVE.y), WHISTLE.ms, 1.1);
  b.mem.whistle = 0;
  const c = b.at(0, 2);
  const aim = b.aim(c);
  b.ring(c, WHISTLE.count, WHISTLE.speed, 'orb', 0, aim);
  yield WHISTLE.gap;
  b.ring(b.at(0, 2), WHISTLE.count, WHISTLE.speed, 'orb', 0, aim, Math.PI / WHISTLE.count);
  yield WHISTLE.every - b.leadSec(WHISTLE.ms) - WHISTLE.gap;
}

// ------------------------------------------------------------------ boss

/**
 * B1 mid-boss "Mokka / Moka" (DESIGN.md §8): an octagonal stovetop espresso pot with steam curls.
 * 3900 HP (≈ 131 effective DPS × 30 s), 40×56. It wanders the hover band (y 98–132) at 18 px/s.
 *  P1 "Beans": every 2.0 s 6 orbs arc out of the lid (vy −120, vx ±20–80, gravity 90 px/s²,
 *      terminal 110 px/s), readable at the top of their arcs. Peak ≈ 18–24.
 *  P2 "Whistle" (< 50 %): 1.0 s whistle with brightening steam, then two rings of 14 orbs at
 *      80 px/s, 0.6 s apart, the second offset by 12.9°. Every 3.2 s. Peak ≈ 38.
 * Hit zones: server and boiler; the little safety valve on the boiler (coral dashed outline) is
 * the weak point (×1.5), reachable by shots along the pot's right edge.
 * Calmed, it is decaffeinated: dark roast fades to milky coffee, the steam settles, it yawns and
 * pours out its wish star.
 */
export const MOKA: BossDef = {
  id: 'moka',
  name: { de: 'Mokka', en: 'Moka' },
  mid: true,
  hp: 3900,
  texture: 'boss_moka',
  scribble: 'boss_moka_scribble',
  radius: 15,
  home: { x: 180, y: 112 },
  makeTextures: makeMokaTextures,
  setup(b) {
    const m = b as MokaBoss;
    const s = b.scene;
    // hit zones: the valve first (weak), then server and boiler (the body zone covers the joint)
    b.zone(b.body, VALVE.r + 1, WEAK_MUL, VALVE.x, VALVE.y);
    b.zone(b.body, 14, 1, 0, -12);
    b.zone(b.body, 14, 1, 0, 13);
    b.zones.sort((p, q) => q.mul - p.mul);
    m.steam = Array.from({ length: STEAM.n }, () => b.part(s.add.image(b.x, b.y, 'boss_moka_steam').setOrigin(0.5, 1).setDepth(DEPTH.BOSS + 1).setAlpha(0)));
    m.weakRing = b.part(s.add.image(b.x, b.y, 'boss_moka_weak').setDepth(DEPTH.BOSS + 1).setAlpha(0));
    Object.assign(b.mem, { whistle: 0, steamT: 0, steamA: STEAM.idle, weakA: 0, clock: 0 });
  },
  onPhase(b, phase) {
    if (phase === 0) b.scene.tweens.add({ targets: b.mem, weakA: 1, duration: 600 });
  },
  animate(b, dt) {
    const m = b as MokaBoss;
    const rm = reducedMotion();
    const mem = b.mem;
    const sx = b.body.scaleX;
    const sy = b.body.scaleY;
    const alpha = b.body.alpha;
    mem.clock += dt;
    // steam: idle wisps, bright while whistling, settles when calmed or leaving
    const target = b.calmed || b.leaving ? 0 : mem.whistle ? STEAM.bright : STEAM.idle;
    mem.steamA += (target - mem.steamA) * Math.min(1, dt * 4);
    if (!rm) mem.steamT += dt * (mem.whistle ? 1.8 : 1);
    m.steam?.forEach((img, i) => {
      const k = (mem.steamT / STEAM.period + i / STEAM.n + (rm ? 0.2 : 0)) % 1;
      const x = b.x + (SPOUT.x + (rm ? 0 : Math.sin((k + i) * Math.PI * 2) * 1.5)) * sx;
      const y = b.y + SPOUT.y * sy - k * STEAM.rise;
      img.setPosition(x, y).setAlpha(mem.steamA * Math.sin(k * Math.PI) * alpha);
    });
    // the valve's outline breathes gently (0.7–0.9 at 0.5 Hz), never blinks
    if (m.weakRing) {
      const breathe = rm ? 0.8 : 0.8 + 0.1 * Math.sin(mem.clock * Math.PI);
      const a = b.calmed ? Math.min(m.weakRing.alpha, alpha) : breathe * mem.weakA * alpha;
      m.weakRing.setPosition(b.x + VALVE.x * sx, b.y + VALVE.y * sy).setAlpha(a);
    }
  },
  phases: [{ threads: [wander, beans] }, { threads: [wander, whistle] }],
  onCalm(b) {
    const m = b as MokaBoss;
    const s = b.scene;
    const rm = reducedMotion();
    audio.sfx('yawn');
    s.tweens.killTweensOf(b.mem);
    b.mem.whistle = 0;
    if (m.weakRing) s.tweens.add({ targets: m.weakRing, alpha: 0, duration: 300 });
    if (b.overlay) s.tweens.add({ targets: b.overlay, alpha: 0, duration: rm ? 200 : 700 });
    // decaffeinated: the dark roast fades out over the milky-coffee pot
    s.tweens.killTweensOf(b.body);
    const roast = b.part(s.add.image(b.x, b.y, 'boss_moka').setDepth(DEPTH.BOSS + 1));
    b.body.setTexture('boss_moka_calm');
    s.tweens.add({ targets: roast, alpha: 0, duration: rm ? 300 : 1100, ease: 'Sine.easeInOut' });
    if (rm) {
      s.tweens.add({ targets: b.body, alpha: 0, duration: 300, delay: 2100 });
      return 2.6;
    }
    // a yawn once the colour has settled …
    s.tweens.add({ targets: b.body, scaleY: 0.9, scaleX: 1.06, duration: 300, delay: 1000, yoyo: true, ease: 'Sine.easeInOut' });
    // … then it tips its spout and pours out one last drop with the wish star
    const tilt = Phaser.Math.DegToRad(POUR_DEG);
    s.tweens.add({ targets: b.body, angle: POUR_DEG, duration: 400, delay: 1500, ease: 'Sine.easeInOut' });
    const tip = {
      x: b.x + SPOUT.x * Math.cos(tilt) - (SPOUT.y + 2) * Math.sin(tilt),
      y: b.y + SPOUT.x * Math.sin(tilt) + (SPOUT.y + 2) * Math.cos(tilt),
    };
    const drop = b.part(s.add.image(tip.x, tip.y, 'boss_moka_drop').setDepth(DEPTH.BOSS + 1).setAlpha(0));
    s.tweens.add({ targets: drop, alpha: 0.9, duration: 150, delay: 1800 });
    s.tweens.add({ targets: drop, y: tip.y + 16, duration: 500, delay: 1800, ease: 'Sine.easeIn' });
    s.tweens.add({ targets: drop, alpha: 0, duration: 200, delay: 2100 });
    // and drifts up, content, like a cup set back on the shelf
    s.tweens.add({ targets: b.body, y: b.y - 30, alpha: 0, duration: 550, delay: 2000, ease: 'Sine.easeIn' });
    return 2.6;
  },
};
