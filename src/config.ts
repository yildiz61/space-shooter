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
 * Calm-design limits (DESIGN.md §11, §14). Hard caps enforced by pools and spawners so the screen
 * never turns into noise, no matter what combination of weapons, perks and patterns is active.
 */
export const LIMITS = {
  /** Hard enemy-bullet pool (safety net); emitters silently skip beyond it. */
  MAX_ENEMY_BULLETS: 70,
  /** Soft budgets that patterns are designed (and unit-tested) to stay under. */
  BULLET_BUDGET_WAVES: 36,
  BULLET_BUDGET_BOSS: 56,
  ENEMY_BULLET_SPEED_MIN: 55,
  ENEMY_BULLET_SPEED_MAX: 130,
  ENEMY_BULLET_ACCEL_MAX: 90,
  MAX_ENEMIES: 12,
  MAX_ENEMIES_WITH_BOSS: 6,
  MAX_FIRING_TYPES: 3,
  MAX_BOSS_PATTERNS: 2,
  TELEGRAPH_MIN_MS: 600,
  BOSS_TELEGRAPH_MS: 800,
  LINE_TELEGRAPH_MS: 1000,
  /** Aimed shots only start this far from the player. */
  MIN_FIRE_DISTANCE: 110,
  /** Nothing spawns closer than this to the player. */
  SPAWN_SAFE_RADIUS: 96,
  NO_FIRE_ENTRY_MS: 800,
  NO_FIRE_BELOW_Y: 480,
  QUIET_MS_PER_30S: 4000,
  PHASE_BREATH_MS: 1500,
  PRE_BOSS_BREATHER_MS: 4000,
  MAX_PARTICLES: 120,
  MAX_PARTICLES_PER_BURST: 12,
  PARTICLE_LIFETIME_MAX_MS: 800,
  MAX_PLAYER_BULLETS: 90,
  MAX_STARS: 60,
  MAX_PINNED_STARS: 200,
  PINNED_STAR_ALPHA: 0.3,
  HIT_TINT_ALPHA: 0.4,
  HIT_TINT_MS: 60,
  HIT_TINT_GAP_MS: 120,
  FLASH_MAX_ALPHA: 0.25,
  FLASH_MIN_GAP_MS: 1500,
  SHAKE_MAX: 0.004,
  SHAKE_MS: 200,
  HITSTOP_MS: 40,
  INVULN_MS: 2000,
  LEVELUP_GRACE_MS: 1000,
  LEVELUP_WINDDOWN_MS: 400,
  LEVELUP_INPUT_LOCK_MS: 500,
  PLAYER_HITBOX_R: 3,
  BULLET_HITBOX_SCALE: 0.65,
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
