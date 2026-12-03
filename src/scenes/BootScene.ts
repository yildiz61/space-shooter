import Phaser from 'phaser';
import { generateCoreTextures } from '../gfx/coreTextures';
import { generateGameTextures } from '../gfx/gameTextures';
import { generateBossTextures } from '../data/bosses';
import { generateHutTextures } from '../gfx/hut';
import { GAME_H, GAME_W } from '../config';
import { t } from '../core/i18n';
import { textStyle } from '../theme/theme';
import type { GameSceneData } from './GameScene';

/**
 * Generates all procedural textures (everything is drawn in code, there are no image files), then
 * hands over to the title. Debug/test hashes: #play, #mid, #boss (A1) and #s<n>[-mid|-boss] start a run directly.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const label = this.add.text(GAME_W / 2, GAME_H / 2, t('loading'), textStyle('small')).setOrigin(0.5);
    // one frame so the loading text is visible before the (synchronous) texture work
    this.time.delayedCall(16, () => {
      generateCoreTextures(this);
      generateGameTextures(this);
      generateBossTextures(this);
      generateHutTextures(this);
      label.destroy();
      (window as unknown as { __ok: string }).__ok = 'boot';
      const hash = globalThis.location?.hash ?? '';
      const direct: Record<string, GameSceneData> = {
        '#play': { newRun: true },
        '#mid': { newRun: true, checkpoint: 'midboss' },
        '#boss': { newRun: true, checkpoint: 'boss' },
      };
      // #s<n>, #s<n>-mid, #s<n>-boss: start stage n (0 = A1 … 3 = B2) at a checkpoint
      const m = /^#s(\d)(?:-(mid|boss))?$/.exec(hash);
      if (m) direct[hash] = { newRun: true, stage: Number(m[1]), checkpoint: m[2] === 'mid' ? 'midboss' : m[2] === 'boss' ? 'boss' : 'start' };
      if (direct[hash]) this.scene.start('Game', direct[hash]);
      else this.scene.start('Title');
    });
  }
}
