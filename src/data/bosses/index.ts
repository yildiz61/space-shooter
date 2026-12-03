import type Phaser from 'phaser';
import type { BossDef } from '../../game/Boss';
import { SQUEAKY_DISH } from './squeaky_dish';
import { OPEN_ALL_NIGHT } from './open_all_night';
import { DRIZZLE } from './drizzle';
import { TAPE_TANGLE } from './tape_tangle';
import { MOKA } from './moka';
import { TWIN_BELL } from './twin_bell';
import { EARWORM } from './earworm';
import { SLEEPLESS_SKY } from './sleepless_sky';

/** Every boss by id (DESIGN.md §8). Each def generates its own textures at boot. */
export const BOSSES: Record<string, BossDef> = {
  [SQUEAKY_DISH.id]: SQUEAKY_DISH,
  [OPEN_ALL_NIGHT.id]: OPEN_ALL_NIGHT,
  [DRIZZLE.id]: DRIZZLE,
  [TAPE_TANGLE.id]: TAPE_TANGLE,
  [MOKA.id]: MOKA,
  [TWIN_BELL.id]: TWIN_BELL,
  [EARWORM.id]: EARWORM,
  [SLEEPLESS_SKY.id]: SLEEPLESS_SKY,
};

export function generateBossTextures(scene: Phaser.Scene): void {
  for (const def of Object.values(BOSSES)) def.makeTextures(scene);
}
