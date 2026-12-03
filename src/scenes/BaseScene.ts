import Phaser from 'phaser';
import { InputController } from '../core/input';
import { reducedMotion } from '../core/settings';

/** Common scene plumbing: unified input, soft fades and debug hooks. */
export abstract class BaseScene extends Phaser.Scene {
  protected inputCtl!: InputController;

  protected initBase(): void {
    this.inputCtl = new InputController(this);
  }

  /** Gentle fade-in (with reduced motion a 300 ms cross-fade: §3 replaces motion, not the transition). */
  protected fadeIn(ms = 450, rgb: readonly [number, number, number] = [11, 6, 20]): void {
    this.cameras.main.fadeIn(reducedMotion() ? 300 : ms, rgb[0], rgb[1], rgb[2]);
  }

  /** Fades out, then runs `next` (scene switch etc.); never longer than 300 ms with reduced motion. */
  protected fadeTo(next: () => void, ms = 380): void {
    this.cameras.main.fadeOut(reducedMotion() ? Math.min(ms, 300) : ms, 11, 6, 20);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => next());
  }
}
