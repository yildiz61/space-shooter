import Phaser from 'phaser';
import { reducedMotion } from '../core/settings';
import { PALETTE } from '../theme/theme';

export interface ScrollRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Content lives this far to the right in world space, where the main camera never looks. */
const OFFSET_X = 4000;

/**
 * A clipped, scrollable column (liner notes, night sky). The content container is viewed through
 * its own camera whose viewport is `rect`, so lines glide under the panel edges instead of popping.
 * Scroll by keys (`scrollBy`), mouse wheel and pointer drag; motion eases (instant with reduced motion).
 *
 * Usage: add children to `content` in local coordinates (0 … rect.w), then call `finalize()` once
 * every other object of the scene exists (it splits the two cameras' views).
 */
export class ScrollView {
  readonly content: Phaser.GameObjects.Container;
  readonly cam: Phaser.Cameras.Scene2D.Camera;
  private scene: Phaser.Scene;
  private rect: ScrollRect;
  private target = 0;
  private pos = 0;
  private drag: { id: number; y: number; start: number } | null = null;
  private bar: Phaser.GameObjects.Graphics;
  /** Height of the content; set by `finalize()` from the children, or explicitly. */
  contentHeight = 0;

  constructor(scene: Phaser.Scene, rect: ScrollRect) {
    this.scene = scene;
    this.rect = rect;
    this.content = scene.add.container(OFFSET_X, 0);
    this.cam = scene.cameras.add(rect.x, rect.y, rect.w, rect.h, false, 'scroll');
    this.cam.setScroll(OFFSET_X, 0);
    this.bar = scene.add.graphics().setDepth(50);

    scene.input.on('wheel', this.onWheel, this);
    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('pointerupoutside', this.onUp, this);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  /** Splits the views: the main camera skips the content, the scroll camera sees only the content. */
  finalize(height?: number): void {
    this.contentHeight = height ?? this.measure();
    this.scene.cameras.main.ignore(this.content);
    for (const o of this.scene.children.list) if (o !== this.content) this.cam.ignore(o);
    this.drawBar();
  }

  private measure(): number {
    let bottom = 0;
    for (const c of this.content.list) {
      const b = (c as unknown as { getBounds?: () => Phaser.Geom.Rectangle }).getBounds?.();
      if (b) bottom = Math.max(bottom, b.bottom);
    }
    return Math.ceil(bottom) + 8;
  }

  get maxScroll(): number {
    return Math.max(0, this.contentHeight - this.rect.h);
  }

  /** True when the view rests at (or is heading to) the bottom. */
  get atEnd(): boolean {
    return this.target >= this.maxScroll - 1;
  }

  get scrollable(): boolean {
    return this.maxScroll > 0;
  }

  scrollBy(dy: number): void {
    this.scrollTo(this.target + dy);
  }

  scrollTo(y: number): void {
    this.target = Phaser.Math.Clamp(y, 0, this.maxScroll);
  }

  /** Brings a content-space band (top … bottom) fully into view. */
  reveal(top: number, bottom: number): void {
    if (top < this.target) this.scrollTo(top - 8);
    else if (bottom > this.target + this.rect.h) this.scrollTo(bottom - this.rect.h + 8);
  }

  /** Fades the scroll camera together with the main one (BaseScene fades only `cameras.main`). */
  fadeIn(ms: number): void {
    if (!reducedMotion()) this.cam.fadeIn(ms, 11, 6, 20);
  }

  fadeOut(ms: number): void {
    if (!reducedMotion()) this.cam.fadeOut(ms, 11, 6, 20);
  }

  private inside(p: Phaser.Input.Pointer): boolean {
    const r = this.rect;
    return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
  }

  private onWheel(p: Phaser.Input.Pointer, _objs: unknown, _dx: number, dy: number): void {
    if (!this.inside(p)) return;
    this.scrollBy(Phaser.Math.Clamp(dy, -120, 120) * 0.6);
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (this.inside(p)) this.drag = { id: p.id, y: p.y, start: this.target };
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (!this.drag || p.id !== this.drag.id || !p.isDown) return;
    this.target = Phaser.Math.Clamp(this.drag.start - (p.y - this.drag.y), 0, this.maxScroll);
    this.pos = this.target; // a drag follows the finger 1:1
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (this.drag && p.id === this.drag.id) this.drag = null;
  }

  private update(_t: number, dtMs: number): void {
    const k = reducedMotion() ? 1 : 1 - Math.exp(-(dtMs / 1000) * 14);
    this.pos += (this.target - this.pos) * k;
    if (Math.abs(this.target - this.pos) < 0.5) this.pos = this.target;
    this.cam.scrollY = Math.round(this.pos);
    this.drawBar();
  }

  /** Slim scrollbar on the right edge (only when the content is taller than the view). */
  private drawBar(): void {
    const g = this.bar.clear();
    if (!this.scrollable) return;
    const r = this.rect;
    const x = r.x + r.w + 3;
    g.fillStyle(PALETTE.smoke, 0.35).fillRect(x, r.y, 2, r.h);
    const thumbH = Math.max(16, Math.round((r.h * r.h) / this.contentHeight));
    const ty = r.y + Math.round(((r.h - thumbH) * this.pos) / Math.max(1, this.maxScroll));
    g.fillStyle(PALETTE.cream, 0.6).fillRect(x, ty, 2, thumbH);
  }

  destroy(): void {
    const s = this.scene;
    s.input.off('wheel', this.onWheel, this);
    s.input.off('pointerdown', this.onDown, this);
    s.input.off('pointermove', this.onMove, this);
    s.input.off('pointerup', this.onUp, this);
    s.input.off('pointerupoutside', this.onUp, this);
    s.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
  }
}
