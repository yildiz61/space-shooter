import Phaser from 'phaser';
import { DEPTH, GAME_W, LIMITS } from '../config';
import type { ConstellationDef } from '../data/types';
import { PALETTE } from '../theme/theme';
import { reducedMotion } from '../core/settings';

/** Where a stage constellation hangs on the sky (100×100 design box → screen). */
export const SKY_BOX = { x: 70, y: 70, size: 220 };

export function nodeToScreen(n: [number, number], box = SKY_BOX): { x: number; y: number } {
  return { x: box.x + (n[0] / 100) * box.size, y: box.y + (n[1] / 100) * box.size };
}

/**
 * Layer L1 "Himmelskarte" (DESIGN.md §2, §5): pinned stars (2×2 starWhite at 30 %, never pointy,
 * never glowing), the faint pre-drawn stage constellation, lit nodes with gold threads, and the
 * constellations of bosses calmed earlier in the run (40 %).
 */
export class SkyMap {
  private scene: Phaser.Scene;
  private pinned: Phaser.GameObjects.Image[] = [];
  /** Positions of everything pinned this stage (postcard miniature). */
  readonly pinnedPositions: { x: number; y: number; big: boolean }[] = [];
  private guide: Phaser.GameObjects.Graphics;
  private threads: Phaser.GameObjects.Graphics;
  private nodes: Phaser.GameObjects.Image[] = [];
  private earnedLayer: Phaser.GameObjects.Graphics;
  private def: ConstellationDef | null = null;
  private mask = 0;
  /** Thread animation progress per edge (0..1). */
  private edgeT = new Map<number, number>();
  private jitterT = 0;
  /** Called whenever a star is freed (pinned or caught) — opens the keys filter. */
  onFreed: (() => void) | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.earnedLayer = scene.add.graphics().setDepth(DEPTH.BG_STARS);
    this.guide = scene.add.graphics().setDepth(DEPTH.BG_STARS);
    this.threads = scene.add.graphics().setDepth(DEPTH.BG_STARS + 1);
  }

  get pinnedCount(): number {
    return this.pinnedPositions.length;
  }

  /** Pins a star (or a 3×3 dot for a missed shooting star). Beyond 200 per stage stars just fade. */
  pin(x: number, y: number, big = false): void {
    this.onFreed?.();
    if (this.pinnedPositions.length >= LIMITS.MAX_PINNED_STARS) return;
    const px = Math.round(Phaser.Math.Clamp(x, 2, GAME_W - 2));
    const py = Math.round(Math.max(6, y));
    this.pinnedPositions.push({ x: px, y: py, big });
    const img = this.scene.add.image(px, py, 'pinned').setDepth(DEPTH.BG_STARS).setAlpha(0);
    if (big) img.setScale(1.5);
    this.pinned.push(img);
    this.scene.tweens.add({ targets: img, alpha: LIMITS.PINNED_STAR_ALPHA, duration: 600 });
  }

  /** Draws the stage constellation as a faint guide (nodes 2 px smoke 30 %, dotted lines 15 %). */
  setConstellation(def: ConstellationDef, mask: number): void {
    this.def = def;
    this.mask = mask;
    this.guide.clear();
    for (const n of this.nodes) n.destroy();
    this.nodes = [];
    this.edgeT.clear();
    const pts = def.nodes.map((n) => nodeToScreen(n));
    this.guide.fillStyle(PALETTE.smoke, 0.15);
    for (const [a, b] of def.edges) {
      const p = pts[a];
      const q = pts[b];
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      for (let d = 0; d < len; d += 6) {
        const k = d / len;
        this.guide.fillRect(Math.round(p.x + (q.x - p.x) * k), Math.round(p.y + (q.y - p.y) * k), 1, 1);
      }
    }
    pts.forEach((p, i) => {
      const lit = (mask & (1 << i)) !== 0;
      const img = this.scene.add.image(Math.round(p.x), Math.round(p.y), lit ? 'node_lit' : 'node_dim').setDepth(DEPTH.BG_STARS + 2).setAlpha(lit ? 0.9 : 0.3);
      this.nodes.push(img);
    });
    def.edges.forEach(([a, b], ei) => {
      if (mask & (1 << a) && mask & (1 << b)) this.edgeT.set(ei, 1);
    });
    this.drawThreads();
  }

  /** Lights a node: gold dot + 300 ms thread to lit neighbours. */
  lightNode(i: number): void {
    if (!this.def || i < 0 || i > 5) return;
    this.mask |= 1 << i;
    const img = this.nodes[i];
    img.setTexture('node_lit').setAlpha(0.95);
    if (!reducedMotion()) {
      img.setScale(2);
      this.scene.tweens.add({ targets: img, scale: 1, duration: 300, ease: 'Sine.easeOut' });
    }
    this.def.edges.forEach(([a, b], ei) => {
      if (this.mask & (1 << a) && this.mask & (1 << b) && !this.edgeT.has(ei)) this.edgeT.set(ei, reducedMotion() ? 1 : 0);
    });
  }

  get litMask(): number {
    return this.mask;
  }

  /** Previous bosses' constellations (40 %; gold frame when complete). */
  drawEarned(list: { def: ConstellationDef; mask: number; gold: boolean }[]): void {
    const g = this.earnedLayer;
    g.clear();
    const boxes = [
      { x: 14, y: 360, size: 70 },
      { x: 276, y: 330, size: 70 },
      { x: 20, y: 470, size: 60 },
    ];
    list.slice(0, 3).forEach(({ def, mask, gold }, k) => {
      const box = boxes[k];
      const pts = def.nodes.map((n) => nodeToScreen(n, box));
      g.lineStyle(1, gold ? PALETTE.starWhite : PALETTE.starGold, 0.25);
      for (const [a, b] of def.edges) if (mask & (1 << a) && mask & (1 << b)) g.lineBetween(pts[a].x, pts[a].y, pts[b].x, pts[b].y);
      pts.forEach((p, i) => {
        g.fillStyle(mask & (1 << i) ? PALETTE.starGold : PALETTE.smoke, mask & (1 << i) ? 0.4 : 0.15);
        g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 2);
      });
    });
  }

  private drawThreads(): void {
    const g = this.threads;
    g.clear();
    if (!this.def) return;
    const pts = this.def.nodes.map((n) => nodeToScreen(n));
    const rm = reducedMotion();
    const j = () => (rm ? 0 : Math.round(Math.random() - 0.5) * 0.5);
    g.lineStyle(1, PALETTE.starGold, 0.6);
    this.def.edges.forEach(([a, b], ei) => {
      const k = this.edgeT.get(ei);
      if (k === undefined) return;
      const p = pts[a];
      const q = pts[b];
      g.lineBetween(p.x + j(), p.y + j(), p.x + (q.x - p.x) * k + j(), p.y + (q.y - p.y) * k + j());
    });
  }

  update(dt: number): void {
    let animating = false;
    for (const [ei, k] of this.edgeT) {
      if (k < 1) {
        this.edgeT.set(ei, Math.min(1, k + dt / 0.3));
        animating = true;
      }
    }
    this.jitterT += dt;
    // threads tremble ±0.5 px, redrawn at 4 fps
    if (animating || this.jitterT >= 0.25) {
      this.jitterT = 0;
      this.drawThreads();
    }
  }

  /** Clears pinned stars for a new stage (earned constellations stay). */
  resetStage(): void {
    for (const p of this.pinned) p.destroy();
    this.pinned = [];
    this.pinnedPositions.length = 0;
  }

  destroy(): void {
    this.resetStage();
    this.guide.destroy();
    this.threads.destroy();
    this.earnedLayer.destroy();
    for (const n of this.nodes) n.destroy();
  }
}
