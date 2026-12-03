import Phaser from 'phaser';
import { TypedEmitter } from './emitter';

/**
 * Cross-scene game events (Game → HUD / overlays). Gameplay code emits, UI listens.
 * Use `listen(scene, ...)` in scenes so handlers are removed automatically on shutdown.
 */
export type GameEvents = {
  'hud:refresh': void;
  'signal:changed': { signal: number; max: number };
  'xp:changed': { xp: number; need: number; level: number; pending: number };
  'weapon:changed': { weaponId: string; letter: string; level: number };
  'lullaby:changed': { count: number; max: number; meter: number };
  'harmony:changed': { chain: number; mult: number };
  'constellation:changed': { id: string; mask: number };
  'clock:changed': { label: string };
  'boss:show': { name: string; mid: boolean };
  'boss:hp': { frac: number };
  'boss:hide': void;
  /** Centered message (max 2 visible, each ≥ 2 s). */
  message: { text: string; ms?: number };
  'listen:toggle': { on: boolean };
};

export const bus = new TypedEmitter<GameEvents>();

export function listen<K extends keyof GameEvents>(scene: Phaser.Scene, event: K, fn: (p: GameEvents[K]) => void): void {
  const off = bus.on(event, fn);
  // scene emitters outlive restarts: whichever of SHUTDOWN / DESTROY comes first removes both
  const done = () => {
    off();
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, done);
    scene.events.off(Phaser.Scenes.Events.DESTROY, done);
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, done);
  scene.events.once(Phaser.Scenes.Events.DESTROY, done);
}
