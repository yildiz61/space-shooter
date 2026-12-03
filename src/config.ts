/** Internal resolution (portrait). Everything is laid out in these logical pixels; the canvas is scaled to fit. */
export const GAME_W = 360;
export const GAME_H = 640;

/** Playfield bounds for the player ship (HUD bars live at the top/bottom edges). */
export const PLAY = {
  left: 10,
  right: GAME_W - 10,
  top: 40,
  bottom: GAME_H - 18,
};

/**
 * Calm-design limits. These are hard caps enforced by pools and spawners so the screen never turns
 * into noise, no matter what combination of weapons, perks and patterns is active.
 */
export const LIMITS = {
  /** Max enemy bullets alive at once. Spawns beyond this are silently skipped. */
  MAX_ENEMY_BULLETS: 70,
  /** Max enemy bullet speed in px/s (logical pixels). */
  ENEMY_BULLET_SPEED_MAX: 150,
  /** Max player bullets alive at once. */
  MAX_PLAYER_BULLETS: 90,
  /** Max decorative particles alive at once. */
  MAX_PARTICLES: 120,
  /** Max enemies on screen. */
  MAX_ENEMIES: 18,
  /** Max star pickups on screen (extra value merges into existing stars). */
  MAX_STARS: 60,
  /** Every enemy attack is telegraphed for at least this long (ms). */
  TELEGRAPH_MIN_MS: 450,
  /** Boss attacks get longer telegraphs. */
  BOSS_TELEGRAPH_MS: 800,
  /** No enemy bullet may be fired from closer than this to the player (px). */
  MIN_FIRE_DISTANCE: 90,
  /** Full-screen flashes are capped to this alpha and never repeat faster than FLASH_MIN_GAP_MS. */
  FLASH_MAX_ALPHA: 0.25,
  FLASH_MIN_GAP_MS: 1500,
  /** Camera shake intensity cap (fraction of screen). 0 when reduced motion is on. */
  SHAKE_MAX: 0.004,
  /** Invulnerability after being hit (ms). */
  INVULN_MS: 2200,
} as const;

export const DEPTH = {
  BG: 0,
  BG_STARS: 5,
  BG_FG: 8,
  PICKUP: 20,
  ENEMY: 30,
  BOSS: 32,
  PLAYER_BULLET: 40,
  PLAYER: 50,
  ENEMY_BULLET: 60,
  FX: 70,
  HUD: 100,
  OVERLAY: 200,
} as const;
