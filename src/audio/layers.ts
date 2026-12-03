import { AUDIO_LIMITS } from './mix';
import type { Layers } from './sequencer';

/**
 * Adaptive music layers (DESIGN.md §4 "Adaptive Musik"), pure logic:
 * every change lands on the next downbeat and crossfades over one bar, and at most one change
 * happens every two bars, so the music never flickers with the enemy count.
 */

export const NO_LAYERS: Layers = { m1: false, m2: false, pad: false, halftime: false };

/**
 * Layer set for a gameplay intensity (as GameScene sets it):
 * 0 keys only · 1 + snare & bass (waves running) · 2 + kick & hats (enemies on screen) ·
 * 3 boss: + pad on boss songs, halftime drums on a stage song (mid-boss).
 */
export function layersForIntensity(intensity: number, bossSong: boolean): Layers {
  return {
    m1: intensity >= 2,
    m2: intensity >= 1,
    pad: intensity >= 3 && bossSong,
    halftime: intensity >= 3 && !bossSong,
  };
}

export function sameLayers(a: Layers, b: Layers): boolean {
  return a.m1 === b.m1 && a.m2 === b.m2 && a.pad === b.pad && a.halftime === b.halftime;
}

export type GainLayer = 'm1' | 'm2' | 'pad';
export const GAIN_LAYERS: readonly GainLayer[] = ['m1', 'm2', 'pad'];

export class LayerMixer {
  private committed: Layers = { ...NO_LAYERS };
  private wanted: Layers = { ...NO_LAYERS };
  private lastChangeBar = -Infinity;
  /** Bar in which a layer started fading out (it still plays during that bar). */
  private fadeOutBar: Partial<Record<GainLayer, number>> = {};

  constructor(private readonly minBars: number = AUDIO_LIMITS.LAYER_MIN_BARS) {}

  /** The layers the game asks for (applied at a later downbeat). */
  want(layers: Layers): void {
    this.wanted = { ...layers };
  }

  get target(): Readonly<Layers> {
    return this.wanted;
  }

  get current(): Readonly<Layers> {
    return this.committed;
  }

  /** Commit immediately, e.g. when a song starts from silence or the boss falls asleep. */
  force(layers: Layers, bar: number): Layers {
    this.wanted = { ...layers };
    return this.commit(bar);
  }

  /** Called on every downbeat. Returns the new layer set if a change starts in this bar. */
  onBar(bar: number): Layers | null {
    if (sameLayers(this.wanted, this.committed)) return null;
    if (bar - this.lastChangeBar < this.minBars) return null;
    return this.commit(bar);
  }

  /** Layers whose notes should be sequenced in `bar`: committed ones, plus ones fading out this bar. */
  audible(bar: number): Layers {
    const a = { ...this.committed };
    for (const k of GAIN_LAYERS) if (!a[k] && this.fadeOutBar[k] === bar) a[k] = true;
    return a;
  }

  private commit(bar: number): Layers {
    for (const k of GAIN_LAYERS) {
      if (this.committed[k] && !this.wanted[k]) this.fadeOutBar[k] = bar;
      else if (this.wanted[k]) delete this.fadeOutBar[k];
    }
    this.committed = { ...this.wanted };
    this.lastChangeBar = bar;
    return { ...this.committed };
  }
}
