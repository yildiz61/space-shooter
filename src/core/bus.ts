import Phaser from 'phaser';
import { TypedEmitter } from './emitter';

/**
 * Cross-scene game events (GameScene -> HUD / overlays). Gameplay code emits, UI listens.
 * Use `listen(scene, ...)` in scenes so handlers are removed automatically on shutdown.
 */
export type GameEvents = {
  'hud:refresh': void;
  'xp:changed': { xp: number; need: number; level: number };
  'level:up': { level: number };
  'hearts:changed': { hearts: number; max: number };
  'shield:changed': { shield: number };
  'weapon:changed': { weaponId: string; level: number };
  'wish:changed': { charge: number; max: number; ready: boolean };
  'stars:changed': { total: number };
  'constellation:progress': { id: string; lit: number; total: number };
  'constellation:complete': { id: string };
  'boss:show': { id: string; name: string; mid: boolean };
  'boss:hp': { frac: number };
  'boss:hide': void;
  'stage:banner': { title: string; subtitle: string };
  'stage:progress': { frac: number };
  toast: { text: string; color?: number };
};

export const bus = new TypedEmitter<GameEvents>();

export function listen<K extends keyof GameEvents>(scene: Phaser.Scene, event: K, fn: (p: GameEvents[K]) => void): void {
  const off = bus.on(event, fn);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  scene.events.once(Phaser.Scenes.Events.DESTROY, off);
}
