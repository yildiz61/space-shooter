import Phaser from 'phaser';
import { generateCoreTextures } from '../gfx/coreTextures';
import { GAME_H, GAME_W } from '../config';
import { textStyle } from '../theme/theme';

/** Generates all procedural textures, then hands over to the title screen. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    generateCoreTextures(this);
    this.add.text(GAME_W / 2, GAME_H / 2, 'work in progress', textStyle('small')).setOrigin(0.5);
    (window as unknown as { __ok: string }).__ok = 'boot';
  }
}
