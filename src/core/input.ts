import Phaser from 'phaser';
import { settings } from './settings';

/**
 * Unified input for keyboard, gamepad and touch.
 *
 * Gameplay:
 *   move   — arrows / WASD / left stick / d-pad / touch drag (relative, 1:1)
 *   fire   — Space, Z, J / A, R2 / touch (always auto-fire while a finger is down)
 *   focus  — Shift / L1, R1 (slower, precise movement + visible hitbox)
 *   special— X, K / B, Y / on-screen button (scene wires the button via `triggerSpecial()`)
 *   pause  — Esc, P / Start
 * Menus:
 *   up/down/left/right, confirm (Enter, Space, Z / A), back (Esc, X, Backspace / B)
 */
export type MenuAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back';

export interface MoveState {
  /** Analog direction, each axis -1..1 (keyboard yields -1/0/1, normalised on diagonals). */
  x: number;
  y: number;
}

const DEADZONE = 0.22;

/** Automated playtests (scripts/playtest.mjs) drive the ship through this; null in normal play. */
export interface VirtualPad {
  x: number;
  y: number;
  fire: boolean;
  focus: boolean;
}

export class InputController {
  /** Test hook: when set, overrides movement / fire / focus for every controller. */
  static virtual: VirtualPad | null = null;
  private scene: Phaser.Scene;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private touchPointerId: number | null = null;
  private lastTouch = new Phaser.Math.Vector2();
  private touchDelta = new Phaser.Math.Vector2();
  private specialQueued = false;
  private pauseQueued = false;
  private prevPad: Record<string, boolean> = {};
  private menuQueue: MenuAction[] = [];
  /** Screen regions (in game coords) that should NOT start a movement drag (e.g. on-screen buttons). */
  private touchExclusions: Phaser.Geom.Rectangle[] = [];
  /** Touch drag sensitivity multiplier. */
  touchSensitivity = 1.15;
  /** True once any touch was seen this session; UI uses it to show touch controls. */
  static touchSeen = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const kb = scene.input.keyboard;
    if (kb) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      this.keys = kb.addKeys(
        {
          up: K.UP, down: K.DOWN, left: K.LEFT, right: K.RIGHT,
          w: K.W, a: K.A, s: K.S, d: K.D,
          space: K.SPACE, z: K.Z, j: K.J,
          x: K.X, k: K.K,
          shift: K.SHIFT,
          esc: K.ESC, p: K.P,
          enter: K.ENTER, back: K.BACKSPACE,
        },
        false,
      ) as Record<string, Phaser.Input.Keyboard.Key>;
      // Edge-triggered events for menus / pause / special.
      kb.on('keydown', this.onKeyDown, this);
    } else {
      this.keys = {};
    }

    scene.input.addPointer(2);
    scene.input.on('pointerdown', this.onPointerDown, this);
    scene.input.on('pointermove', this.onPointerMove, this);
    scene.input.on('pointerup', this.onPointerUp, this);
    scene.input.on('pointerupoutside', this.onPointerUp, this);

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  destroy(): void {
    this.scene.input.keyboard?.off('keydown', this.onKeyDown, this);
    this.scene.input.off('pointerdown', this.onPointerDown, this);
    this.scene.input.off('pointermove', this.onPointerMove, this);
    this.scene.input.off('pointerup', this.onPointerUp, this);
    this.scene.input.off('pointerupoutside', this.onPointerUp, this);
  }

  addTouchExclusion(rect: Phaser.Geom.Rectangle): void {
    this.touchExclusions.push(rect);
  }

  // ---------------------------------------------------------------- keyboard

  private onKeyDown(ev: KeyboardEvent): void {
    switch (ev.code) {
      case 'ArrowUp': case 'KeyW': this.menuQueue.push('up'); break;
      case 'ArrowDown': case 'KeyS': this.menuQueue.push('down'); break;
      case 'ArrowLeft': case 'KeyA': this.menuQueue.push('left'); break;
      case 'ArrowRight': case 'KeyD': this.menuQueue.push('right'); break;
      case 'Enter': case 'Space': case 'KeyZ': case 'KeyJ': this.menuQueue.push('confirm'); break;
      case 'Escape': case 'Backspace': this.menuQueue.push('back'); break;
      case 'KeyX': case 'KeyK': this.menuQueue.push('back'); this.specialQueued = true; break;
      default: break;
    }
    if (ev.code === 'Escape' || ev.code === 'KeyP') this.pauseQueued = true;
  }

  // ---------------------------------------------------------------- touch

  private isExcluded(x: number, y: number): boolean {
    return this.touchExclusions.some((r) => r.contains(x, y));
  }

  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (p.wasTouch) InputController.touchSeen = true;
    if (!p.wasTouch) return; // mouse clicks are for menus only
    if (this.touchPointerId !== null) return;
    if (this.isExcluded(p.x, p.y)) return;
    this.touchPointerId = p.id;
    this.lastTouch.set(p.x, p.y);
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (p.id !== this.touchPointerId) return;
    this.touchDelta.x += (p.x - this.lastTouch.x) * this.touchSensitivity;
    this.touchDelta.y += (p.y - this.lastTouch.y) * this.touchSensitivity;
    this.lastTouch.set(p.x, p.y);
  }

  private onPointerUp(p: Phaser.Input.Pointer): void {
    if (p.id === this.touchPointerId) this.touchPointerId = null;
  }

  get touchActive(): boolean {
    return this.touchPointerId !== null;
  }

  /** Pixel delta (game coords) accumulated from touch drags since the last call. */
  consumeTouchDelta(): { x: number; y: number } {
    const d = { x: this.touchDelta.x, y: this.touchDelta.y };
    this.touchDelta.set(0, 0);
    return d;
  }

  // ---------------------------------------------------------------- gamepad

  private get pad(): Phaser.Input.Gamepad.Gamepad | null {
    const gp = this.scene.input.gamepad;
    if (!gp || gp.total === 0) return null;
    return gp.pad1 ?? gp.getPad(0) ?? null;
  }

  /** Call once per frame (scene update) to turn gamepad button edges into queued actions. */
  update(): void {
    const pad = this.pad;
    if (!pad) return;
    const stickY = Math.abs(pad.leftStick.y) > 0.6 ? Math.sign(pad.leftStick.y) : 0;
    const stickX = Math.abs(pad.leftStick.x) > 0.6 ? Math.sign(pad.leftStick.x) : 0;
    const now: Record<string, boolean> = {
      up: pad.up || stickY < 0,
      down: pad.down || stickY > 0,
      left: pad.left || stickX < 0,
      right: pad.right || stickX > 0,
      a: pad.A,
      b: pad.B,
      y: pad.Y,
      start: pad.isButtonDown(9),
    };
    const edge = (k: string) => now[k] && !this.prevPad[k];
    if (edge('up')) this.menuQueue.push('up');
    if (edge('down')) this.menuQueue.push('down');
    if (edge('left')) this.menuQueue.push('left');
    if (edge('right')) this.menuQueue.push('right');
    if (edge('a')) this.menuQueue.push('confirm');
    if (edge('b')) this.menuQueue.push('back');
    if (edge('b') || edge('y')) this.specialQueued = true;
    if (edge('start')) this.pauseQueued = true;
    this.prevPad = now;
  }

  // ---------------------------------------------------------------- queries

  move(): MoveState {
    const v = InputController.virtual;
    if (v) return { x: Phaser.Math.Clamp(v.x, -1, 1), y: Phaser.Math.Clamp(v.y, -1, 1) };
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k.left?.isDown || k.a?.isDown) x -= 1;
    if (k.right?.isDown || k.d?.isDown) x += 1;
    if (k.up?.isDown || k.w?.isDown) y -= 1;
    if (k.down?.isDown || k.s?.isDown) y += 1;
    const pad = this.pad;
    if (pad) {
      const sx = pad.leftStick.x;
      const sy = pad.leftStick.y;
      if (Math.abs(sx) > DEADZONE) x += sx;
      if (Math.abs(sy) > DEADZONE) y += sy;
      if (pad.left) x -= 1;
      if (pad.right) x += 1;
      if (pad.up) y -= 1;
      if (pad.down) y += 1;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  fireHeld(): boolean {
    if (InputController.virtual) return InputController.virtual.fire;
    if (settings.get('autoFire') || this.touchActive) return true;
    const k = this.keys;
    if (k.space?.isDown || k.z?.isDown || k.j?.isDown) return true;
    const pad = this.pad;
    return !!pad && (pad.A || pad.R2 > 0.3);
  }

  focusHeld(): boolean {
    if (InputController.virtual) return InputController.virtual.focus;
    if (this.keys.shift?.isDown) return true;
    const pad = this.pad;
    return !!pad && (pad.L1 > 0.3 || pad.R1 > 0.3 || pad.L2 > 0.3);
  }

  /** Allows on-screen buttons to request the special ability. */
  triggerSpecial(): void {
    this.specialQueued = true;
  }

  consumeSpecial(): boolean {
    const v = this.specialQueued;
    this.specialQueued = false;
    return v;
  }

  triggerPause(): void {
    this.pauseQueued = true;
  }

  consumePause(): boolean {
    const v = this.pauseQueued;
    this.pauseQueued = false;
    return v;
  }

  /** Drains queued menu navigation actions (keyboard + gamepad edges). */
  consumeMenu(): MenuAction[] {
    const q = this.menuQueue;
    this.menuQueue = [];
    return q;
  }

  /** Clears all queued edges (e.g. after a scene transition so a held key does not double-fire). */
  flush(): void {
    this.menuQueue = [];
    this.specialQueued = false;
    this.pauseQueued = false;
    this.touchDelta.set(0, 0);
  }
}
