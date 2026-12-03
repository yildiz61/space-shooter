import { DEPTH } from '../../config';

/**
 * The layered night sky (DESIGN.md §2 "Parallax", §11 "Hintergrund"). One table for every layer so
 * the calm rules are visible in one place:
 *
 * | layer | content                                   | px/s | alpha     |
 * |-------|-------------------------------------------|------|-----------|
 * | L0    | 8 dithered gradient bands, stage-tinted   | 0    | 1         |
 * | L1    | sky map (src/game/SkyMap.ts, not here)    | 0    | 0.3–0.4   |
 * | L2    | 140 far 1-px dots, twinkle at 0.3 Hz      | 4    | 0.6       |
 * | L3    | nebula, stage-tinted                      | 10   | 0.5       |
 * | L4    | 2-px dots                                 | 22   | 0.6       |
 * | L5    | stage signature, ≤ 2 objects at once      | 40   | 0.3       |
 * | FX    | drizzle or steam                          | ≤ 60 | ≤ 0.15    |
 *
 * Draw order: L0 < L2 < L3 < L4 < L5 < (B2 snow) < L1 sky map (depth 5–7) < FX. The sky map sits
 * above the scenery on purpose: the constellation is the stage goal and must never be veiled.
 */
export const SKY = {
  L0: { depth: DEPTH.BG },
  /** Dawn gradient (B2 finale) crossfades over L0. */
  DAWN: { depth: DEPTH.BG + 0.5 },
  L2: { speed: 4, alpha: 0.6, depth: DEPTH.BG + 1, count: 140, twinkleHz: 0.3 },
  L3: { speed: 10, alpha: 0.5, depth: DEPTH.BG + 2 },
  L4: { speed: 22, alpha: 0.6, depth: DEPTH.BG + 3, count: 38 },
  L5: { speed: 40, alpha: 0.3, depth: DEPTH.BG + 3.5, maxObjects: 2 },
  /** B2 snow static: over the sky, under the sky map, so pinned stars are never veiled. */
  SNOW: { depth: DEPTH.BG_STARS - 0.5 },
  FX: { maxSpeed: 60, maxAlpha: 0.15, depth: DEPTH.BG_FG },
  /** HSL lightness cap for everything behind the play (dawn excepted). */
  MAX_LIGHTNESS: 0.3,
  /** Reduced motion: L3–L5 parallax runs at 25 %, FX are hidden, deco freezes (§11). */
  RM_PARALLAX: 0.25,
  /** The dawn never blends faster than this (≥ 3 s from night to full dawn, §2 colour law 3). */
  DAWN_MIN_S: 3,
  /** Decorative animation "on twos" (§2 "Wie Lofi aussieht"). */
  DECO_FPS: 8,
  /** Scribble-style boil (the B2 snow uses it). */
  BOIL_FPS: 4,
} as const;

/** Per-frame state handed to every signature layer. */
export interface SkyCtx {
  /** Seconds since the sky was created (advances with update's dt). */
  time: number;
  /** Reduced motion in effect: L3–L5 at 25 %, no FX layer, frozen deco, no twinkle. */
  rm: boolean;
  /** 4 fps boil effects allowed (settings "boil" and not reduced motion). */
  boil: boolean;
  /** Current (rate-limited) dawn blend, 0 = night … 1 = full dawn. */
  dawn: number;
}

/** A stage's signature scenery (§10 "Signatur"): drawn between L4 and the sky map, plus optional FX. */
export interface SkyFeature {
  update(dt: number, ctx: SkyCtx): void;
  setVisible(v: boolean): void;
  /** Beat index within the bar (0 = downbeat), from the audio clock. */
  onBeat?(beat: number): void;
  /** B2 only: open a persistent hole in the snow static. */
  punchHole?(x: number, y: number): void;
}

/** Smooth 0..1 → 0..1 (sine in/out). */
export const easeInOut = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t)));
