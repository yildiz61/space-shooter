/** Shared data-table types (pure data, no Phaser imports). */

export interface Bilingual {
  de: string;
  en: string;
}

// ------------------------------------------------------------------ enemies

export type MoveSpec =
  /** Straight down. */
  | { kind: 'drift'; speed: number }
  /** Down while swaying left/right (amp px, freq Hz). */
  | { kind: 'sine'; speed: number; amp: number; freq: number }
  /** Enters from the top and arcs across to the other side (direction from the spawn side). */
  | { kind: 'swoop'; speed: number; curve: number }
  /** Descends to stopY, holds for `hold` s, then leaves (up with "z z" or down). */
  | { kind: 'hover'; enterSpeed: number; stopY: number; hold: number; exitSpeed: number; exitUp?: boolean }
  /** Crosses the screen horizontally at a fixed height; flees upward after `fleeAfter` s. */
  | { kind: 'cross'; speed: number; wobble: number; fleeAfter?: number };

export type BulletShape = 'orb' | 'petal' | 'ring' | 'big';

/**
 * Regular-enemy fire. Every volley is preceded by a telegraph (≥ LIMITS.TELEGRAPH_MIN_MS).
 * Boss patterns are scripted instead (src/game/Boss.ts + Emitters).
 */
export interface FireSpec {
  pattern: 'aimed' | 'spread' | 'ring' | 'down' | 'spiral';
  /** Bullets per volley (spread / ring / down) or per spiral step. */
  count: number;
  speed: number;
  /** Seconds between volleys. */
  interval: number;
  /** Seconds on screen before the first volley (never below NO_FIRE_ENTRY_MS). */
  delay: number;
  /** Total arc in degrees (spread) or spacing in px (down). */
  arc?: number;
  /** Telegraph duration (ms); never below LIMITS.TELEGRAPH_MIN_MS. */
  telegraph?: number;
  bullet?: BulletShape;
  /** Max volleys per enemy (default unlimited). */
  volleys?: number;
  /** Ring: every following volley is rotated by this many degrees. */
  rotateDeg?: number;
  /** Spiral: seconds between steps, angle step (deg), on/off duty cycle (s). */
  spiralEvery?: number;
  spiralStepDeg?: number;
  spiralOn?: number;
  spiralOff?: number;
  /** Probability that an individual enemy of this type fires at all. */
  chance?: number;
  /** Fire only from this stage index on (0 = A1 … 3 = B2). */
  fromStage?: number;
}

export type ScribbleShape = 'knot' | 'fly' | 'segment' | 'radio' | 'cloud' | 'ring' | 'eyelid' | 'wishling';

export interface EnemyDef {
  id: string;
  name: Bilingual;
  /** Texture key (strip with 3 boil frames + 1 calm frame, see gfx/enemyTextures.ts). */
  texture: string;
  /** Base HP (scaled × (1 + 0.25 · stageIndex)). Per segment for segmented enemies. */
  hp: number;
  /** Body radius (shot collisions); contact with the ship uses 60 %. */
  radius: number;
  /** Stardust dropped when calmed (+ `starDrop` big stars). */
  dust: number;
  starDrop?: number;
  /** Bullet budget this enemy can have alive at most (sum over active enemies ≤ budget). */
  budget: number;
  move: MoveSpec;
  fire?: FireSpec;
  /** Segmented body (crinkle): segments follow the head at `segmentGap` px; the tail fires. */
  segments?: number;
  segmentGap?: number;
  /** Damage multipliers by weapon id (damper: hum/organ 50 %). */
  damageMul?: Partial<Record<string, number>>;
  /** Wishlings carry a wish star and never fire / never hurt on contact. */
  wishling?: boolean;
  /** Big enemies yawn when calmed (extra SFX) and cause a hit-stop. */
  big?: boolean;
}

// ------------------------------------------------------------------ weapons

export interface WeaponLevel {
  damage: number;
  /** Milliseconds between volleys (or ticks for the beam). */
  cooldown: number;
  speed: number;
  /** Projectiles per volley. */
  count: number;
  /** Spread: degrees (spread/homing), px spacing (twin), amplitude (wave). */
  spread: number;
  pierce: number;
  /** Pulse / beam width in px. */
  width?: number;
  /** Pulse range in px. */
  range?: number;
  /** Homing turn rate in degrees/s. */
  turnDeg?: number;
  /** Wave: second amplitude for outer notes (level 3). */
  amp2?: number;
  /** Bass level 3: bullets converted per pulse. */
  convert?: number;
}

export type WeaponPattern = 'twin' | 'spread' | 'beam' | 'homing' | 'wave' | 'pulse';

export interface WeaponDef {
  id: string;
  /** Badge letter ('' for the starting weapon). */
  letter: string;
  name: Bilingual;
  blurb: Bilingual;
  pattern: WeaponPattern;
  texture: string;
  levels: [WeaponLevel, WeaponLevel, WeaponLevel];
}

// ------------------------------------------------------------------ perks

export interface PerkDef {
  id: string;
  name: Bilingual;
  /** One line per rank (index = rank − 1); shown on the listener-mail postcard. */
  desc: Bilingual[];
  maxStacks: number;
  /** 12×12 icon texture key. */
  icon: string;
  /** Only offered once this unlock id is in the save (e.g. 'little_moon'). */
  unlock?: string;
}

// ------------------------------------------------------------------ stages

export type WaveFormation = 'line' | 'v' | 'column' | 'arc' | 'pair' | 'random' | 'group';

/** Times are seconds relative to the start of the section (waves I / waves II). */
export type SpawnEvent =
  | {
      at: number;
      type: 'wave';
      enemy: string;
      count: number;
      formation: WaveFormation;
      x?: number;
      side?: 'left' | 'right';
      gap?: number;
      stagger?: number;
      y?: number;
    }
  | {
      at: number;
      type: 'message';
      /** Keyboard wording (and the fallback for every other device). */
      text: Bilingual;
      /** Wording for touch players (DESIGN.md §12: in-game hints follow the device in use). */
      touch?: Bilingual;
      /** Wording for gamepad players. */
      pad?: Bilingual;
    }
  | { at: number; type: 'tea' };

export interface ConstellationDef {
  id: 'crescent' | 'reel' | 'clock' | 'sleeper';
  name: Bilingual;
  /** 6 node positions in a 100×100 box (scaled onto the sky / HUD / postcards). */
  nodes: [number, number][];
  /** Thread pairs (node indices). */
  edges: [number, number][];
}

export interface StageSky {
  top: number;
  bottom: number;
  haze: number;
  hazeAlpha: number;
}

export interface StageDef {
  id: string;
  /** 0 = A1 … 3 = B2 (enemy HP scaling, fuzz firing from B1). */
  index: number;
  /** Cassette label, e.g. "A1". */
  side: string;
  name: Bilingual;
  /** Station clock at stage start / end, minutes after midnight (23:00 = 1380). */
  clockStart: number;
  clockEnd: number;
  song: string;
  bossSong: string;
  bpm: number;
  /** Lead melody played by caught stars (16 degrees of a pentatonic scale, octave 4–5). */
  melody: { root: string; scale: 'majorPentatonic' | 'minorPentatonic'; degrees: number[] };
  sky: StageSky;
  constellation: ConstellationDef;
  /** Waves I (before the mid-boss) and Waves II (after it). */
  wavesA: SpawnEvent[];
  wavesADuration: number;
  wavesB: SpawnEvent[];
  wavesBDuration: number;
  midBoss: string;
  boss: string;
  /** Enemy pool for random fillers / softer-night logic. */
  enemies: string[];
}
