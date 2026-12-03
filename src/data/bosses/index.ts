import type Phaser from 'phaser';
import type { BossDef } from '../../game/Boss';
import { SQUEAKY_DISH } from './squeaky_dish';
import { OPEN_ALL_NIGHT } from './open_all_night';

/** Every boss by id (DESIGN.md §8). Each def generates its own textures at boot. */
export const BOSSES: Record<string, BossDef> = {
  [SQUEAKY_DISH.id]: SQUEAKY_DISH,
  [OPEN_ALL_NIGHT.id]: OPEN_ALL_NIGHT,
};

export function generateBossTextures(scene: Phaser.Scene): void {
  for (const def of Object.values(BOSSES)) def.makeTextures(scene);
}
