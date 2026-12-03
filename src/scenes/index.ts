import type Phaser from 'phaser';
import { BootScene } from './BootScene';

/** Scene registry (order matters: the first scene starts automatically). */
export const SCENES: (typeof Phaser.Scene)[] = [BootScene];
