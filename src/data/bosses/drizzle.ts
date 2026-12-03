import Phaser from 'phaser';
import type { Boss, BossDef, HitZone } from '../../game/Boss';
import { PALETTE, hex } from '../../theme/theme';
import { canvasTexture } from '../../gfx/pixelart';
import { scribbleOverlay } from '../../gfx/gameTextures';
import { DEPTH, GAME_W, LIMITS } from '../../config';
import { audio } from '../../audio/AudioDirector';
import { reducedMotion } from '../../core/settings';

const P = PALETTE;

/** Texture size (64×36 cloud + 2 px margin for the ink outline) and its centre. */
const TW = 68;
const TH = 40;
const CX = TW / 2;
const CY = TH / 2;
/** Flat cloud base (texture y). */
const BASE_Y = 34;
/** The puffs the cloud is made of: [dx, dy, r] from the texture centre. */
const PUFFS: [number, number, number][] = [
  [-20, 4, 10],
  [-9, -4, 13],
  [8, -6, 14],
  [21, 3, 11],
  [0, 6, 12],
];
/** Side puffs carry their own hit zones; one of them is the soggy weak puff (coral outline). */
const SIDE_PUFF = { ox: 22, oy: 4, r: 11 };
const WEAK_MUL = 1.5;
/** Hover band and follow speed (DESIGN.md §8: follows your x at only 25 px/s). */
const HOVER_Y = 112;
const FOLLOW_SPEED = 25;
const FOLLOW_EDGE = 24;
const RAIN = { speed: 85, offsetX: 10, tuckX: 4, from: 15 };
/** Thunder bolts drop out of the cloud band: the lowest orb starts at y `from`, the rest stack above it. */
const THUNDER = { width: 24, count: 6, spacing: 13, speed: 110, minApart: 72, from: 120 };

type DrizzleBoss = Boss & {
  weakRing?: Phaser.GameObjects.Image;
  sideZones?: [HitZone, HitZone];
};

function inCloud(x: number, y: number): boolean {
  if (y > BASE_Y) return false;
  for (const [dx, dy, r] of PUFFS) {
    const ex = x - (CX + dx);
    const ey = y - (CY + dy);
    if (ex * ex + ey * ey <= r * r) return true;
  }
  return false;
}

/** Is (x, y) on the lower rim of one puff while inside another (the soft seams between puffs)? */
function onSeam(x: number, y: number): boolean {
  for (let i = 0; i < PUFFS.length; i++) {
    const [dx, dy, r] = PUFFS[i];
    const ex = x - (CX + dx);
    const ey = y - (CY + dy);
    if (ey < 2 || Math.abs(Math.hypot(ex, ey) - r) > 0.5) continue;
    for (let j = 0; j < PUFFS.length; j++) {
      if (j === i) continue;
      const [dx2, dy2, r2] = PUFFS[j];
      const fx = x - (CX + dx2);
      const fy = y - (CY + dy2);
      if (fx * fx + fy * fy < (r2 - 1) * (r2 - 1)) return true;
    }
  }
  return false;
}

/**
 * Paints the cloud pixel by pixel: ink outline, a lilac rim on top, soft seams between the puffs and
 * a velvet underside. `pillow` is the calmed look: paler, rounder light, no seams.
 */
function paintCloud(ctx: CanvasRenderingContext2D, pillow: boolean): void {
  const body = hex(pillow ? P.staticLilac : P.smoke);
  const rim = hex(pillow ? P.cream : P.staticLilac);
  const under = hex(pillow ? P.smoke : P.velvet);
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      if (inCloud(x, y)) {
        let col = body;
        if (y >= BASE_Y - 3) col = under;
        else if (!inCloud(x, y - 2)) col = rim;
        else if (!pillow && onSeam(x, y)) col = under;
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      } else if (inCloud(x - 1, y) || inCloud(x + 1, y) || inCloud(x, y - 1) || inCloud(x, y + 1)) {
        ctx.fillStyle = hex(P.ink);
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

/** Two drooping eyes (heavy velvet lids) and a small sleepy mouth; closed content arcs when calm. */
function paintFace(ctx: CanvasRenderingContext2D, calm: boolean): void {
  for (const ex of [CX - 9, CX + 8]) {
    const ey = CY + 1;
    if (calm) {
      // closed, content: a soft ∪
      ctx.fillStyle = hex(P.ink);
      ctx.fillRect(ex - 3, ey, 1, 1);
      ctx.fillRect(ex - 2, ey + 1, 5, 1);
      ctx.fillRect(ex + 3, ey, 1, 1);
      continue;
    }
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(ex - 3, ey - 1, 7, 3);
    ctx.fillRect(ex - 2, ey + 2, 5, 1);
    // the heavy lid hangs over most of the eye
    ctx.fillStyle = hex(P.velvet);
    ctx.fillRect(ex - 4, ey - 3, 9, 3);
    ctx.fillStyle = hex(P.ink);
    ctx.fillRect(ex - 4, ey, 9, 1); // lash line
    ctx.fillRect(ex - 1, ey + 1, 3, 2); // drowsy pupil
  }
  // mouth: a small yawn "o" (awake) or a tiny smile (calm)
  ctx.fillStyle = hex(P.ink);
  if (calm) {
    ctx.fillRect(CX - 2, CY + 7, 1, 1);
    ctx.fillRect(CX - 1, CY + 8, 3, 1);
    ctx.fillRect(CX + 2, CY + 7, 1, 1);
  } else {
    ctx.fillRect(CX - 1, CY + 6, 3, 1);
    ctx.fillRect(CX - 2, CY + 7, 1, 2);
    ctx.fillRect(CX + 2, CY + 7, 1, 2);
    ctx.fillRect(CX - 1, CY + 9, 3, 1);
  }
}

/** A target that follows the cloud's belly (telegraph glows track the moving cloud). */
function belly(b: Boss): { x: number; y: number } {
  return {
    get x() {
      return b.x;
    },
    get y() {
      return b.y + 10;
    },
  };
}

/**
 * Two petals fall straight down from under the cloud (x ± 10). Every other pair is tucked in to
 * x ± 4, so the ~30 px rain column has no hole in its middle: stepping *out* of it is the way.
 */
function rain(b: Boss): void {
  const tuck = (b.mem.rainTuck = b.mem.rainTuck ? 0 : 1);
  const ox = tuck ? RAIN.tuckX : RAIN.offsetX;
  for (const s of [-1, 1]) b.shoot(b.at(s * ox, RAIN.from), Math.PI / 2, RAIN.speed, 'petal');
}

/** The soggy weak puff swaps sides with every shower, so it is never the same safe spot twice. */
function swapWeakPuff(b: Boss): void {
  const d = b as DrizzleBoss;
  const ring = d.weakRing;
  const next = b.mem.weakSide === 1 ? -1 : 1;
  // the outline fades out, moves to the other puff and fades back in (no blinking)
  const apply = () => {
    if (b.calmed || b.leaving) return;
    b.mem.weakSide = next;
    if (d.sideZones) {
      d.sideZones[0].mul = next < 0 ? WEAK_MUL : 1;
      d.sideZones[1].mul = next > 0 ? WEAK_MUL : 1;
    }
    if (ring) b.scene.tweens.add({ targets: ring, alpha: 0.85, duration: 350 });
  };
  if (!ring || ring.alpha <= 0.01) {
    apply();
    return;
  }
  b.scene.tweens.killTweensOf(ring);
  b.scene.tweens.add({ targets: ring, alpha: 0, duration: 250, onComplete: apply });
}

/** A shower: the belly glows 0.8 s, then 2 petals every `every` s for `sec` s. */
function* shower(b: Boss, every: number, sec: number) {
  swapWeakPuff(b);
  yield* b.telegraph(belly(b), LIMITS.BOSS_TELEGRAPH_MS, 1.6);
  for (let t = 0; t < sec - 1e-6; t += every) {
    rain(b);
    yield every;
  }
}

/**
 * "Gentle thunder": two 24 px columns are marked 1.0 s ahead with a soft rumble — one on your x,
 * the other at least 72 px beside it, on the roomier side — then 6 orbs fall in each (110 px/s).
 */
function* thunder(b: Boss) {
  const px = Phaser.Math.Clamp(b.player.x, THUNDER.width / 2, GAME_W - THUNDER.width / 2);
  const side = px < GAME_W / 2 ? 1 : -1;
  const ox = Phaser.Math.Clamp(px + side * Phaser.Math.Between(THUNDER.minApart, THUNDER.minApart + 60), THUNDER.width / 2, GAME_W - THUNDER.width / 2);
  audio.sfx('telegraph');
  for (const x of [px, ox]) b.lane(x, THUNDER.width, () => thunderColumn(b, x));
  yield 3.0;
}

/** A dashed bolt of orbs dropping out of the cloud band; never spawns within 96 px of the ship. */
function thunderColumn(b: Boss, x: number): void {
  const n = b.bullets.n(THUNDER.count);
  const p = b.player;
  for (let i = 0; i < n; i++) {
    const y = THUNDER.from - i * THUNDER.spacing;
    if (Phaser.Math.Distance.Between(x, y, p.x, p.y) < LIMITS.SPAWN_SAFE_RADIUS) continue;
    b.bullets.shoot(x, y, Math.PI / 2, THUNDER.speed, 'orb');
  }
}

/**
 * A2 mid-boss "Nieselwolke / Drizzle" (DESIGN.md §8): a cloud of circles with drooping lids whose
 * rain is static. 3300 HP (≈ 109 effective DPS × 30 s), 64×36.
 *  P1: follows your x at only 25 px/s; every 0.5 s 2 petals (x ± 10, every other pair ± 4) fall
 *      straight down at 85 px/s. Step out of their column and you are safe. Peak ≈ 24 (measured).
 *  P2 "Gentle thunder" (< 50 %): every 3.0 s two 24 px columns are marked 1.0 s ahead (one on your
 *      x, the other ≥ 72 px beside it), then 6 orbs fall in each at 110 px/s. The drizzle goes on at
 *      half density. Design peak ≈ 31; measured 36 (playtest), well inside the boss budget.
 * Each shower is announced by the belly glowing 0.8 s. Hit zones: the body plus two side puffs; the
 * side puff with the coral outline is soggy (×1.5) and swaps sides with every shower, so standing
 * right beside the rain is rewarded. Calmed, it becomes a pillow cloudlet and cries out its wish star.
 */
export const DRIZZLE: BossDef = {
  id: 'drizzle',
  name: { de: 'Nieselwolke', en: 'Drizzle' },
  mid: true,
  hp: 3300,
  texture: 'boss_drizzle',
  scribble: 'boss_drizzle_scribble',
  radius: 16,
  home: { x: 180, y: HOVER_Y },
  makeTextures(scene: Phaser.Scene) {
    canvasTexture(scene, 'boss_drizzle', TW, TH, (ctx) => {
      paintCloud(ctx, false);
      paintFace(ctx, false);
    });
    canvasTexture(scene, 'boss_drizzle_calm', TW, TH, (ctx) => {
      paintCloud(ctx, true);
      paintFace(ctx, true);
    });
    scribbleOverlay(scene, 'boss_drizzle_scribble', TW, TH, 419, 1.1);
    // coral outline of the soggy weak puff (1 px ring)
    const R = SIDE_PUFF.r + 2;
    canvasTexture(scene, 'boss_drizzle_weak', R * 2 + 3, R * 2 + 3, (ctx) => {
      ctx.fillStyle = hex(P.telegraphCoral);
      const c = R + 1;
      for (let y = 0; y < R * 2 + 3; y++) {
        for (let x = 0; x < R * 2 + 3; x++) {
          const d = Math.hypot(x - c, y - c);
          // a dashed ring reads as an outline, not as a bullet
          if (Math.abs(d - R) <= 0.5 && Math.floor((Math.atan2(y - c, x - c) + Math.PI) * 4) % 2 === 0) ctx.fillRect(x, y, 1, 1);
        }
      }
    });
    // the single tear it cries when calmed (cream, never gold: gold belongs to stars)
    canvasTexture(scene, 'boss_drizzle_tear', 3, 5, (ctx) => {
      ctx.fillStyle = hex(P.cream);
      ctx.fillRect(1, 0, 1, 1);
      ctx.fillRect(0, 1, 3, 3);
      ctx.fillRect(1, 4, 1, 1);
    });
  },
  setup(b) {
    const d = b as DrizzleBoss;
    const left = b.zone(b.body, SIDE_PUFF.r, 1, -SIDE_PUFF.ox, SIDE_PUFF.oy);
    const right = b.zone(b.body, SIDE_PUFF.r, 1, SIDE_PUFF.ox, SIDE_PUFF.oy);
    d.sideZones = [left, right];
    d.weakRing = b.part(b.scene.add.image(b.x, b.y, 'boss_drizzle_weak').setDepth(DEPTH.BOSS + 1).setAlpha(0));
    b.mem.weakSide = -1;
    b.mem.bob = 0;
  },
  onPhase(b) {
    b.mem.ready = 1;
  },
  animate(b, dt) {
    const d = b as DrizzleBoss;
    const active = b.mem.ready === 1 && !b.calmed && !b.leaving;
    if (active && b.patternRunning) {
      // drift after the ship's x, slowly (scaled with drowsy / lullaby rate like every pattern). It may
      // lean a little past the edge, so the walls are no permanent shelter from the rain.
      const dx = Phaser.Math.Clamp(b.player.x, FOLLOW_EDGE, GAME_W - FOLLOW_EDGE) - b.body.x;
      const step = FOLLOW_SPEED * b.rate * dt;
      b.body.x += Phaser.Math.Clamp(dx, -step, step);
    }
    if (active) {
      // floats in the hover band: ±3 px at 0.25 Hz (still under reduced motion)
      b.mem.bob += dt;
      b.body.y = HOVER_Y + (reducedMotion() ? 0 : Math.sin(b.mem.bob * Math.PI * 0.5) * 3);
    }
    const ring = d.weakRing;
    if (ring) {
      const side = b.mem.weakSide ?? 1;
      ring.setPosition(b.x + side * SIDE_PUFF.ox * b.body.scaleX, b.y + SIDE_PUFF.oy);
      if (b.calmed || b.leaving) ring.setAlpha(Math.min(ring.alpha, b.body.alpha));
    }
  },
  phases: [
    { threads: [(b) => shower(b, 0.5, 6)] },
    {
      threads: [
        thunder,
        // the drizzle goes on at half density
        (b) => shower(b, 1.0, 6),
      ],
    },
  ],
  onCalm(b) {
    const d = b as DrizzleBoss;
    const s = b.scene;
    const rm = reducedMotion();
    audio.sfx('yawn');
    if (d.weakRing) {
      s.tweens.killTweensOf(d.weakRing);
      s.tweens.add({ targets: d.weakRing, alpha: 0, duration: 300 });
    }
    if (b.overlay) s.tweens.add({ targets: b.overlay, alpha: 0, duration: rm ? 200 : 700 });
    // it softens into a pillow cloudlet: paler, rounder, eyes closed
    b.body.setTexture('boss_drizzle_calm');
    if (rm) {
      s.tweens.add({ targets: b.body, alpha: 0, duration: 300, delay: 1900 });
      return 2.4;
    }
    s.tweens.add({ targets: b.body, scaleX: 0.86, scaleY: 0.74, duration: 700, ease: 'Sine.easeOut' });
    // … and cries out its wish star: a single tear rolls from the left eye
    const tear = b.part(s.add.image(b.x - 9, b.y + 3, 'boss_drizzle_tear').setDepth(DEPTH.BOSS + 1).setAlpha(0));
    s.tweens.add({ targets: tear, alpha: 0.9, duration: 200, delay: 500 });
    s.tweens.add({ targets: tear, y: tear.y + 18, duration: 900, delay: 500, ease: 'Sine.easeIn' });
    s.tweens.add({ targets: tear, alpha: 0, duration: 300, delay: 1200 });
    // then it drifts up and away like a pillow on a breeze
    s.tweens.add({ targets: b.body, y: b.y - 36, alpha: 0, duration: 900, delay: 1400, ease: 'Sine.easeIn' });
    return 2.4;
  },
};
