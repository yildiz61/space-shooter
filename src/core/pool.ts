import Phaser from 'phaser';

/**
 * Fixed-capacity object pool for Images. Calm-design limits are enforced by capacity:
 * when the pool is exhausted `obtain()` returns null and the caller simply skips the spawn.
 */
export class Pool<T extends Phaser.GameObjects.Image> {
  readonly items: T[] = [];
  private cursor = 0;

  constructor(
    private readonly capacity: number,
    private readonly factory: () => T,
  ) {}

  /** Returns an inactive item (activated + visible) or null when the budget is spent. */
  obtain(): T | null {
    const n = this.items.length;
    for (let i = 0; i < n; i++) {
      const idx = (this.cursor + i) % n;
      const it = this.items[idx];
      if (!it.active) {
        this.cursor = (idx + 1) % n;
        it.setActive(true).setVisible(true);
        return it;
      }
    }
    if (n < this.capacity) {
      const it = this.factory();
      this.items.push(it);
      it.setActive(true).setVisible(true);
      return it;
    }
    return null;
  }

  release(it: T): void {
    it.setActive(false).setVisible(false);
  }

  releaseAll(): void {
    for (const it of this.items) this.release(it);
  }

  get activeCount(): number {
    let c = 0;
    for (const it of this.items) if (it.active) c++;
    return c;
  }

  forEachActive(fn: (it: T) => void): void {
    for (const it of this.items) if (it.active) fn(it);
  }

  destroy(): void {
    for (const it of this.items) it.destroy();
    this.items.length = 0;
  }
}
