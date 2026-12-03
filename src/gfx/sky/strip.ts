import type Phaser from 'phaser';

/**
 * A full-width layer that scrolls downward and wraps vertically, built from two leapfrogging
 * Images of the same texture (the texture must be at least as tall as the screen). Plain Images
 * use Phaser's cheapest shader and batch together, which beats a TileSprite's per-pixel wrapping
 * on low-end phones.
 */
export class ScrollStrip {
  private a: Phaser.GameObjects.Image;
  private b: Phaser.GameObjects.Image;
  private readonly h: number;

  constructor(scene: Phaser.Scene, key: string, depth: number) {
    this.a = scene.add.image(0, 0, key).setOrigin(0).setDepth(depth).setScrollFactor(0);
    this.b = scene.add.image(0, 0, key).setOrigin(0).setDepth(depth).setScrollFactor(0);
    this.h = this.a.height;
  }

  /** Content offset in px (grows → content moves down); applied in whole pixels. */
  setOffset(y: number): void {
    const o = ((Math.round(y) % this.h) + this.h) % this.h;
    this.a.y = o;
    this.b.y = o - this.h;
  }

  get alpha(): number {
    return this.a.alpha;
  }

  set alpha(v: number) {
    this.a.alpha = v;
    this.b.alpha = v;
  }

  setVisible(v: boolean): this {
    this.a.setVisible(v);
    this.b.setVisible(v);
    return this;
  }
}
