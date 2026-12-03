import type Phaser from 'phaser';
import { BootScene } from './BootScene';
import { TitleScene } from './TitleScene';
import { GameScene } from './GameScene';
import { HudScene } from './HudScene';
import { ListenerMailScene } from './ListenerMailScene';
import { TeaBreakScene } from './TeaBreakScene';
import { SignOffScene } from './SignOffScene';
import { KnobsScene } from './KnobsScene';
import { NightSkyScene } from './NightSkyScene';
import { LinerNotesScene } from './LinerNotesScene';
import { IntroScene } from './IntroScene';

/**
 * Scene registry (order matters: the first scene starts automatically, and later scenes draw on top
 * of earlier ones — Knobs must come after TeaBreak so it can open over the paused game).
 */
export const SCENES: (typeof Phaser.Scene)[] = [
  BootScene,
  TitleScene,
  GameScene,
  HudScene,
  ListenerMailScene,
  TeaBreakScene,
  SignOffScene,
  KnobsScene,
  NightSkyScene,
  LinerNotesScene,
  IntroScene,
];
