import Phaser from 'phaser';
import { GAME_H, GAME_W } from './config';
import { loadFonts } from './fonts';
import { SCENES } from './scenes';
import { InputController } from './core/input';
import { run } from './game/RunState';
import { audio } from './audio/AudioDirector';
import './style.css';

async function boot(): Promise<void> {
  await loadFonts();
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    width: GAME_W,
    height: GAME_H,
    backgroundColor: '#0b0614',
    pixelArt: true,
    // Phaser's own audio is disabled: all sound is synthesized by Tone.js (one AudioContext only).
    audio: { noAudio: true },
    input: { gamepad: true, activePointers: 3 },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      // fullscreen takes the whole page: #game keeps its CSS scanlines and #rotate-hint can still show
      fullscreenTarget: document.documentElement,
    },
    fps: { target: 60, smoothStep: true },
    scene: SCENES,
  });
  // Exposed for automated smoke tests / debugging.
  (window as unknown as { __game: Phaser.Game }).__game = game;
  (window as unknown as { __input: typeof InputController }).__input = InputController;
  (window as unknown as { __run: typeof run }).__run = run;
  (window as unknown as { __audio: typeof audio }).__audio = audio;
}

void boot();
