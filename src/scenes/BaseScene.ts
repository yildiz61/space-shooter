import Phaser from 'phaser';
import { InputController } from '../core/input';
import { settings } from '../core/settings';

/** Common scene plumbing: unified input, soft fades and debug hooks. */
export abstract class BaseScene extends Phaser.Scene {
  protected inputCtl!: InputController;

  protected initBase(): void {
    this.inputCtl = new InputController(this);
  }

  /** Gentle fade-in (instant with reduced motion). */
  protected fadeIn(ms = 450): void {
    if (settings.get('reducedMotion')) return;
    this.cameras.main.fadeIn(ms, 11, 6, 20);
  }

  /** Fades out, then runs `next` (scene switch etc.). */
  protected fadeTo(next: () => void, ms = 380): void {
    if (settings.get('reducedMotion')) {
      next();
      return;
    }
    this.cameras.main.fadeOut(ms, 11, 6, 20);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => next());
  }
}
