import type Phaser from 'phaser';
import { InputController } from '../core/input';

/** The kind of controller a hint should name (DESIGN.md §12: hints follow the device in use). */
export type InputDevice = 'kb' | 'pad' | 'touch';

/**
 * Best guess at the device the player uses: the input layer's own record of the last device when it
 * keeps one, otherwise touch once a finger was seen, a pad while one is connected, else the keyboard.
 */
export function inputDevice(scene: Phaser.Scene): InputDevice {
  const last = InputController.lastDevice;
  if (last) return last;
  if (InputController.touchSeen) return 'touch';
  if ((scene.input.gamepad?.total ?? 0) > 0) return 'pad';
  return 'kb';
}

/** Touch wording ("Tap to …") instead of keys: a finger was seen, or the screen is touch-first. */
export function touchFirst(): boolean {
  if (InputController.touchSeen) return true;
  try {
    return globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
  } catch {
    return false;
  }
}
