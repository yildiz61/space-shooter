/** Shared data-table types (pure data, no Phaser imports). */

export interface Bilingual {
  de: string;
  en: string;
}

// ------------------------------------------------------------------ enemies

export type MoveSpec =
  /** Straight down. */
  | { kind: 'drift'; speed: number }
  /** Down while swaying left/right. */
  | { kind: 'sine'; speed: number; amp: number; freq: number }
  /** Enters from the top and curves out to one side (dir from spawn side). */
  | { kind: 'swoop'; speed: number; curve: number }
  /** Descends to stopY, holds for `hold` seconds, then leaves upward/downward. */
  | { kind: 'hover'; enterSpeed: number; stopY: number; hold: number; exitSpeed: number; exitUp?: boolean }
  /** Descends to stopY, telegraphs, then dives along the line toward where the player was. */
  | { kind: 'dive'; enterSpeed: number; stopY: number; wait: number; diveSpeed: number }
  /** Circles while slowly descending. */
  | { kind: 'orbit'; speed: number; radius: number; angSpeed: number }
  /** Zig-zags down. */
  | { kind: 'zigzag'; speed: number; width: number; period: number }
  /** Crosses the screen horizontally at a fixed height (enters from the side given by the spawn). */
  | { kind: 'cross'; speed: number; wobble: number };

export type BulletShape = 'orb' | 'petal' | 'ring' | 'big';

export interface FireSpec {
  pattern: 'aimed' | 'spread' | 'ring' | 'down' | 'burst';
  /** Bullets per volley (spread/ring) or per burst. */
  count: number;
  speed: number;
  /** Seconds between volleys. */
  interval: number;
  /** Seconds before the first volley. */
  delay: number;
  /** Spread arc in degrees (spread/aimed). */
  arc?: number;
  /** Telegraph duration (ms) before each volley; never below LIMITS.TELEGRAPH_MIN_MS. */
  telegraph?: number;
  bullet?: BulletShape;
  /** Max volleys per enemy (default unlimited). */
  volleys?: number;
}

export interface EnemyDef {
  id: string;
  name: Bilingual;
  texture: string;
  hp: number;
  radius: number;
  /** Star value dropped when calmed. */
  stars: number;
  move: MoveSpec;
  fire?: FireSpec;
  /** Color of the defeat puff. */
  color: number;
  /** Spin the sprite (rad/s) for floaty things. */
  spin?: number;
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
  desc: Bilingual;
  maxStacks: number;
  icon: string;
}

// ------------------------------------------------------------------ stages

export type SpawnEvent =
  | { at: number; type: 'wave'; enemy: string; count: number; formation: 'line' | 'v' | 'column' | 'arc' | 'pair' | 'random'; x?: number; side?: 'left' | 'right'; gap?: number; stagger?: number; y?: number }
  | { at: number; type: 'capsule'; weapon?: string; from?: 'left' | 'right'; y?: number }
  | { at: number; type: 'midboss'; boss: string }
  | { at: number; type: 'boss'; boss: string }
  | { at: number; type: 'message'; text: Bilingual }
  | { at: number; type: 'heart' };

export interface StageDef {
  id: string;
  index: number;
  name: Bilingual;
  subtitle: Bilingual;
  song: string;
  /** Approximate length of the scripted part before the boss (s). */
  duration: number;
  events: SpawnEvent[];
}
