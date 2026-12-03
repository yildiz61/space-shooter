import Phaser from 'phaser';
import { settings } from './settings';

/**
 * Unified input for keyboard, gamepad and touch.
 *
 * Gameplay:
 *   move   — arrows / WASD / left stick / d-pad / touch drag (relative, 1:1)
 *   fire   — Space, Z, J / A, R2 / touch (always auto-fire while a finger is down);
 *            with the auto-fire option the fire button toggles firing instead (§11)
 *   focus  — Shift, L / L1, R1, L2 (slower, precise movement + visible hitbox)
 *   special— X, K / B / on-screen button (scene wires the button via `triggerSpecial()`)
 *   pause  — Esc, P / Start
 * Menus:
 *   up/down/left/right, confirm (Enter, Space, Z / A), back (Esc, X, Backspace / B),
 *   reroll (Listener Mail: X, K / Y)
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
  private rerollQueued = false;
  private pauseQueued = false;
  /** Auto-fire option: the fire button toggles this (a new controller per scene starts firing). */
  private autoFireOn = true;
  /** Called when the fire button toggles auto-fire (the scene gives quiet feedback). */
  onAutoFireToggle: ((on: boolean) => void) | null = null;
  private prevPad: Record<string, boolean> = {};
  private menuQueue: MenuAction[] = [];
  /** Screen regions (in game coords) that should NOT start a movement drag (e.g. on-screen buttons). */
  private touchExclusions: Phaser.Geom.Rectangle[] = [];
  /** Touch drag sensitivity multiplier. */
  touchSensitivity = 1.15;
  /** True once any touch was seen this session; UI uses it to show touch controls. */
  static touchSeen = false;
  /**
   * The device that last gave an input (DESIGN.md §12: hints follow the device in use); null until
   * the first key, pad button or touch, so ui/device can fall back to what is connected.
   */
  static lastDevice: 'kb' | 'pad' | 'touch' | null = null;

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
          shift: K.SHIFT, l: K.L,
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

    // Phaser's KeyboardPlugin.shutdown removes *every* scene's blur → resetKeys listener (no context
    // in its off call), so after any restart held keys would survive a window blur: keep our own
    scene.game.events.on(Phaser.Core.Events.BLUR, this.onBlur, this);

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  private onBlur(): void {
    this.scene.input.keyboard?.resetKeys();
  }

  destroy(): void {
    this.scene.game.events.off(Phaser.Core.Events.BLUR, this.onBlur, this);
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
    InputController.lastDevice = 'kb';
    switch (ev.code) {
      case 'ArrowUp': case 'KeyW': this.menuQueue.push('up'); break;
      case 'ArrowDown': case 'KeyS': this.menuQueue.push('down'); break;
      case 'ArrowLeft': case 'KeyA': this.menuQueue.push('left'); break;
      case 'ArrowRight': case 'KeyD': this.menuQueue.push('right'); break;
      // a held fire key auto-repeats: it never confirms a menu that opens under it
      case 'Enter': case 'Space': case 'KeyZ': case 'KeyJ': if (!ev.repeat) this.menuQueue.push('confirm'); break;
      case 'Escape': case 'Backspace': this.menuQueue.push('back'); break;
      case 'KeyX': case 'KeyK': this.menuQueue.push('back'); this.specialQueued = true; this.rerollQueued = true; break;
      default: break;
    }
    if (ev.code === 'Escape' || ev.code === 'KeyP') this.pauseQueued = true;
    if (!ev.repeat && (ev.code === 'Space' || ev.code === 'KeyZ' || ev.code === 'KeyJ')) this.toggleAutoFire();
  }

  private toggleAutoFire(): void {
    if (!settings.get('autoFire')) return;
    this.autoFireOn = !this.autoFireOn;
    this.onAutoFireToggle?.(this.autoFireOn);
  }

  // ---------------------------------------------------------------- touch

  private isExcluded(x: number, y: number): boolean {
    return this.touchExclusions.some((r) => r.contains(x, y));
  }

  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (p.wasTouch) {
      InputController.touchSeen = true;
      InputController.lastDevice = 'touch';
    }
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
      r2: pad.R2 > 0.3,
      start: pad.isButtonDown(9),
    };
    const edge = (k: string) => now[k] && !this.prevPad[k];
    if (Object.keys(now).some(edge)) InputController.lastDevice = 'pad';
    if (edge('up')) this.menuQueue.push('up');
    if (edge('down')) this.menuQueue.push('down');
    if (edge('left')) this.menuQueue.push('left');
    if (edge('right')) this.menuQueue.push('right');
    if (edge('a')) this.menuQueue.push('confirm');
    if (edge('b')) this.menuQueue.push('back');
    // §12: B sings the lullaby, Y only rerolls the Listener Mail
    if (edge('b')) this.specialQueued = true;
    if (edge('y')) this.rerollQueued = true;
    if (edge('a') || edge('r2')) this.toggleAutoFire();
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
    if (this.touchActive) return true;
    if (settings.get('autoFire')) return this.autoFireOn;
    const k = this.keys;
    if (k.space?.isDown || k.z?.isDown || k.j?.isDown) return true;
    const pad = this.pad;
    return !!pad && (pad.A || pad.R2 > 0.3);
  }

  focusHeld(): boolean {
    if (InputController.virtual) return InputController.virtual.focus;
    if (this.keys.shift?.isDown || this.keys.l?.isDown) return true;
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

  /** Listener Mail reroll (keyboard X / K, pad Y). */
  consumeReroll(): boolean {
    const v = this.rerollQueued;
    this.rerollQueued = false;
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
    this.rerollQueued = false;
    this.pauseQueued = false;
    this.touchDelta.set(0, 0);
  }
}
