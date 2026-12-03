import type Phaser from 'phaser';
import { BootScene } from './BootScene';
import { TitleScene } from './TitleScene';
import { GameScene } from './GameScene';
import { HudScene } from './HudScene';
import { ListenerMailScene } from './ListenerMailScene';
import { TeaBreakScene } from './TeaBreakScene';
import { SignOffScene } from './SignOffScene';

/** Scene registry (order matters: the first scene starts automatically). */
export const SCENES: (typeof Phaser.Scene)[] = [BootScene, TitleScene, GameScene, HudScene, ListenerMailScene, TeaBreakScene, SignOffScene];
