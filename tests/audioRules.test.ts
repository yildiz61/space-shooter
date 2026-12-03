import { describe, expect, it } from 'vitest';
import { crusherCurve, makeNoise, makeReverbIR, makeTapeDust } from '../src/audio/dsp';
import { LayerMixer, layersForIntensity } from '../src/audio/layers';
import { AUDIO_LIMITS, BUS_DB, MIX } from '../src/audio/mix';
import { ALL_SFX, SFX_ALIAS, SFX_RECIPES, resolveSfx, type SfxName } from '../src/audio/sfx';
import { SfxGate } from '../src/audio/sfxGate';
import { StarNoteQueue, StepClock } from '../src/audio/starNotes';
import { Rng } from '../src/core/rng';

/** The calm rules for sound: DESIGN.md §4 "Lautheitsregeln", "Stern-Töne", "Adaptive Musik", §14. */

describe('audio limits match §14', () => {
  it('has the documented numbers', () => {
    expect(AUDIO_LIMITS).toMatchObject({
      SFX_MAX_VOICES: 8,
      SFX_MAX_PER_KIND: 3,
      SFX_MERGE_MS: 50,
      PEAK_DBFS: -3,
      NOTE_SNAP_MS: 40,
      NOTE_MIN_GAP_MS: 45,
      NOTE_QUEUE_MAX: 4,
    });
    expect(BUS_DB).toEqual({ music: -12, sfx: -14, ambience: -26 });
    expect(MIX.tapeStopSec).toBe(0.4);
    expect(MIX.tapeStopCents).toBe(-1200);
    expect(MIX.tapeStopHz).toBe(300);
  });
});

describe('adaptive layers', () => {
  it('maps gameplay intensity to M0–M2 (+ pad / halftime at 3)', () => {
    expect(layersForIntensity(0, false)).toEqual({ m1: false, m2: false, pad: false, halftime: false });
    expect(layersForIntensity(1, false)).toEqual({ m1: false, m2: true, pad: false, halftime: false });
    expect(layersForIntensity(2, false)).toEqual({ m1: true, m2: true, pad: false, halftime: false });
    expect(layersForIntensity(3, false)).toEqual({ m1: true, m2: true, pad: false, halftime: true });
    expect(layersForIntensity(3, true)).toEqual({ m1: true, m2: true, pad: true, halftime: false });
  });

  it('changes land on a downbeat, at most once every two bars', () => {
    const m = new LayerMixer();
    m.force(layersForIntensity(1, false), 0);
    m.want(layersForIntensity(2, false));
    expect(m.onBar(1)).toBeNull(); // too soon after the forced start
    expect(m.onBar(2)).toEqual(layersForIntensity(2, false));
    m.want(layersForIntensity(1, false));
    expect(m.onBar(3)).toBeNull();
    // flickering back and forth before the next allowed bar changes nothing
    m.want(layersForIntensity(2, false));
    expect(m.onBar(4)).toBeNull();
    m.want(layersForIntensity(1, false));
    expect(m.onBar(4)).toEqual(layersForIntensity(1, false));
  });

  it('a layer that fades out still plays through its fade bar', () => {
    const m = new LayerMixer();
    m.force(layersForIntensity(2, false), 0);
    m.want(layersForIntensity(1, false));
    m.onBar(2);
    expect(m.current.m1).toBe(false);
    expect(m.audible(2).m1).toBe(true);
    expect(m.audible(3).m1).toBe(false);
  });
});

describe('caught-star notes', () => {
  it('sound at once when no sixteenth is near', () => {
    const q = new StarNoteQueue();
    expect(q.schedule(10, () => 10.1)).toBe(10);
  });

  it('snap to a sixteenth at most 40 ms away', () => {
    const q = new StarNoteQueue();
    expect(q.schedule(10, () => 10.03)).toBe(10.03);
    const q2 = new StarNoteQueue();
    expect(q2.schedule(10, () => 10.041)).toBe(10);
  });

  it('keep 45 ms apart, queue at most 4 and merge the rest silently', () => {
    const q = new StarNoteQueue();
    const none = () => null;
    const times = Array.from({ length: 7 }, () => q.schedule(5, none));
    expect(times.slice(0, 4)).toEqual([5, 5.045, 5.09, 5.135].map((x) => expect.closeTo(x, 6)));
    expect(times.slice(4)).toEqual([null, null, null]);
    expect(q.waiting).toBe(4);
    // once they have sounded there is room again
    expect(q.schedule(5.2, none)).toBeCloseTo(5.2);
  });

  it('the step clock finds the next known sixteenth', () => {
    const c = new StepClock(4);
    [1, 1.2, 1.4, 1.6, 1.8].forEach((t) => c.record(t));
    expect(c.next(1.25)).toBe(1.4);
    expect(c.next(1.1)).toBe(1.2); // 1.0 was forgotten (keeps 4)
    expect(c.next(2)).toBeNull();
  });
});

describe('SFX gate (8 voices, 3 per kind, 50 ms merge, rate limits)', () => {
  it('merges the same SFX within 50 ms', () => {
    const g = new SfxGate();
    expect(g.admit('hit', 0, 0.1)).not.toBeNull();
    expect(g.admit('hit', 0.03, 0.1)).toBeNull();
    expect(g.admit('hit', 0.06, 0.1)).not.toBeNull();
  });

  it('applies per-second limits (shots ≤ 6/s)', () => {
    const g = new SfxGate();
    let ok = 0;
    for (let i = 0; i < 30; i++) if (g.admit('shot', i * 0.06, 0.04, SFX_RECIPES.shot.rule)) ok++;
    // 30 tries over 1.8 s: at most 6 in any one-second window
    expect(ok).toBeLessThanOrEqual(12);
    expect(ok).toBeGreaterThanOrEqual(10);
  });

  it('replaces the oldest of a kind beyond 3, and the oldest overall beyond 8', () => {
    const g = new SfxGate();
    const ids = [0, 0.1, 0.2].map((t) => g.admit('calm', t, 5)?.id);
    const fourth = g.admit('calm', 0.3, 5);
    expect(fourth?.evict).toEqual([ids[0]]);
    expect(g.activeAt(0.31)).toBe(3);
    const others = ['a', 'b', 'c', 'd', 'e'].map((k, i) => g.admit(k, 0.4 + i * 0.01, 5));
    expect(others.every((a) => a && a.evict.length === 0)).toBe(true);
    expect(g.activeAt(0.5)).toBe(8);
    const ninth = g.admit('f', 0.5, 5);
    expect(ninth?.evict).toEqual([ids[1]]);
    expect(g.activeAt(0.51)).toBe(8);
  });

  it('honours minimum gaps', () => {
    const g = new SfxGate();
    expect(g.admit('telegraph', 0, 1, { minGapMs: 450 })).not.toBeNull();
    expect(g.admit('telegraph', 0.3, 1, { minGapMs: 450 })).toBeNull();
    expect(g.admit('telegraph', 0.5, 1, { minGapMs: 450 })).not.toBeNull();
  });
});

describe('SFX table', () => {
  it('every SFX name resolves to a recipe (or the star melody)', () => {
    for (const name of ALL_SFX) {
      const kind = resolveSfx(name);
      if (kind === 'star') continue;
      expect(SFX_RECIPES[kind], name).toBeDefined();
      expect(SFX_RECIPES[kind].dur).toBeGreaterThan(0);
    }
    expect(resolveSfx('star')).toBe('star');
  });

  it('keeps the old names as aliases of design sounds', () => {
    expect(resolveSfx('pop')).toBe('calm');
    expect(resolveSfx('capsule')).toBe('mixtapeOpen');
    expect(resolveSfx('weapon')).toBe('badge');
    expect(resolveSfx('weaponMax')).toBe('encore');
    expect(resolveSfx('wish')).toBe('lullaby');
    expect(resolveSfx('heart')).toBe('tea');
    expect(resolveSfx('bossPhase')).toBe('phase');
    for (const k of Object.keys(SFX_ALIAS)) expect(ALL_SFX).toContain(k as SfxName);
  });

  it('rate limits from the table', () => {
    expect(SFX_RECIPES.shot.rule?.perSec).toBe(6);
    expect(SFX_RECIPES.hit.rule?.perSec).toBe(12);
    expect(SFX_RECIPES.calm.rule?.perSec).toBe(8);
  });
});

describe('dsp', () => {
  it('the dust crusher quantizes to 10 bits', () => {
    const c = crusherCurve(10);
    const levels = new Set(Array.from(c, (x) => Math.round(x * 512)));
    expect(levels.size).toBeLessThanOrEqual(1025);
    for (const x of c) expect(Math.abs(x * 512 - Math.round(x * 512))).toBeLessThan(1e-3);
    expect(c[0]).toBe(-1);
    expect(c[c.length - 1]).toBe(1);
  });

  it('cassette dust is quiet: no sharp, loud clicks', () => {
    const r = new Rng(9);
    const d = makeTapeDust(8000, 3, () => r.next());
    let peak = 0;
    let sum = 0;
    for (const x of d) {
      peak = Math.max(peak, Math.abs(x));
      sum += x * x;
    }
    expect(peak).toBeLessThan(0.25); // below −12 dBFS before any gain
    expect(Math.sqrt(sum / d.length)).toBeLessThan(0.05);
  });

  it('noise buffers sit at Tone.js levels (instrument dB stay calibrated)', () => {
    const r = new Rng(3);
    const rms = (d: Float32Array) => Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length);
    const white = makeNoise('white', 8000, 2, () => r.next());
    const pink = makeNoise('pink', 8000, 2, () => r.next());
    const brown = makeNoise('brown', 8000, 2, () => r.next());
    expect(rms(white)).toBeCloseTo(1 / Math.sqrt(3), 1);
    expect(rms(pink)).toBeGreaterThan(0.05);
    expect(rms(pink)).toBeLessThan(0.3);
    for (const d of [white, pink, brown]) expect(Math.max(...d.map(Math.abs))).toBeLessThanOrEqual(1.5);
  });

  it('the reverb impulse fades in over the pre-delay and dies away (≈ −60 dB at its end)', () => {
    const r = new Rng(4);
    const [l, rr] = makeReverbIR(8000, 3.5, 0.03, () => r.next());
    expect(l.length).toBe(rr.length);
    expect(l.length / 8000).toBeLessThan(2.5); // Tone.Reverb's real tail, not the nominal 3.5 s
    const win = (d: Float32Array, at: number) => {
      const s0 = Math.floor(at * d.length);
      let m = 0;
      for (let i = s0; i < Math.min(d.length, s0 + 400); i++) m = Math.max(m, Math.abs(d[i]));
      return m;
    };
    expect(Math.abs(l[0])).toBeLessThan(0.01);
    expect(win(l, 0.98)).toBeLessThan(win(l, 0.05) * 0.01);
    expect(l.some((x, i) => x !== rr[i])).toBe(true); // decorrelated stereo
  });
});

