import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { GROOVE } from '../src/audio/mix';
import { bassFifth, humanize, planStep, rubatoBpm, type Layers, type NoteEvent, type StepInput } from '../src/audio/sequencer';
import { SONGS, passBars, type SongDef } from '../src/audio/songs';
import { noteToMidi, transpose } from '../src/audio/theory';

/** The pure step sequencer (DESIGN.md §4 "Adaptive Musik", "Drums", boss reactions). */

const ALL: Layers = { m1: true, m2: true, pad: false, halftime: false };
const NONE: Layers = { m1: false, m2: false, pad: false, halftime: false };
const steady = () => 0.5; // no humanize drift, no dropouts, ghost notes off

function plan(song: SongDef, bar: number, step: number, layers: Layers, extra: Partial<StepInput> = {}): NoteEvent[] {
  return planStep({ song, bar, step, layers, bossPhase: 1, goodnightBar: -1, rand: steady, ...extra });
}

function voicesAt(song: SongDef, bar: number, step: number, layers: Layers, extra: Partial<StepInput> = {}): string[] {
  return plan(song, bar, step, layers, extra).map((e) => e.voice);
}

/** Steps (0..15) of one bar on which `voice` plays. */
function stepsOf(song: SongDef, bar: number, voice: NoteEvent['voice'], layers: Layers, extra: Partial<StepInput> = {}): number[] {
  const out: number[] = [];
  for (let s = 0; s < 16; s++) if (voicesAt(song, bar, s, layers, extra).includes(voice)) out.push(s);
  return out;
}

describe('layers', () => {
  it('M0: with no layers only the keys play', () => {
    for (let s = 0; s < 16; s++) for (const v of voicesAt(SONGS.a1, 0, s, NONE)) expect(v).toBe('keys');
    expect(stepsOf(SONGS.a1, 0, 'keys', NONE)).toEqual([0, 10]);
  });

  it('M1 brings kick and hats, M2 snare and bass', () => {
    const m1: Layers = { ...NONE, m1: true };
    const m2: Layers = { ...NONE, m2: true };
    expect(stepsOf(SONGS.a1, 0, 'kick', m1)).toEqual([0, 6, 10]);
    expect(stepsOf(SONGS.a1, 0, 'hat', m1)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(stepsOf(SONGS.a1, 0, 'snare', m1)).toEqual([]);
    expect(stepsOf(SONGS.a1, 0, 'snare', m2)).toEqual([4, 12]);
    expect(stepsOf(SONGS.a1, 0, 'bass', m2).length).toBeGreaterThan(0);
    expect(stepsOf(SONGS.a1, 0, 'kick', m2)).toEqual([]);
  });

  it('a mid-boss switches the drums to halftime', () => {
    const half: Layers = { ...ALL, halftime: true };
    expect(stepsOf(SONGS.a1, 0, 'snare', half)).toEqual([8]);
    expect(stepsOf(SONGS.a1, 0, 'kick', half)).toEqual([0, 10]);
    expect(stepsOf(SONGS.a1, 0, 'hat', half)).toEqual([0, 4, 8, 12]);
  });

  it('the dawn never plays drums', () => {
    for (let bar = 0; bar < 4; bar++) for (let s = 0; s < 16; s++) {
      const v = voicesAt(SONGS.dawn, bar, s, ALL);
      expect(v).not.toContain('kick');
      expect(v).not.toContain('snare');
      expect(v).not.toContain('hat');
    }
  });
});

describe('boss songs', () => {
  const boss = SONGS.a1_boss;
  const withPad: Layers = { ...ALL, pad: true };

  it('the pad holds each chord for its two bars', () => {
    const e = plan(boss, 0, 0, withPad).find((x) => x.voice === 'pad');
    expect(e?.notes).toEqual(boss.progression[0].chord);
    expect(e?.steps).toBe(32);
    expect(plan(boss, 1, 0, withPad).some((x) => x.voice === 'pad')).toBe(false);
    expect(plan(boss, 2, 0, withPad).find((x) => x.voice === 'pad')?.notes).toEqual(boss.progression[1].chord);
    expect(plan(SONGS.a1, 0, 0, ALL).some((x) => x.voice === 'pad')).toBe(false);
  });

  it('phase 2 brings hats in sixteenths', () => {
    expect(stepsOf(boss, 0, 'hat', withPad, { bossPhase: 1 })).toHaveLength(8);
    expect(stepsOf(boss, 0, 'hat', withPad, { bossPhase: 2 })).toHaveLength(16);
  });

  it('phase 3 plays bass octaves on the eighths', () => {
    const events = Array.from({ length: 16 }, (_, s) => plan(boss, 0, s, withPad, { bossPhase: 3 }).find((e) => e.voice === 'bass'));
    const root = boss.progression[0].bass;
    events.forEach((e, s) => {
      if (s % 2 === 1) expect(e).toBeUndefined();
      else expect(e?.notes[0]).toBe(s % 4 === 0 ? root : transpose(root, 12));
    });
  });
});

describe('"Gute Nacht": the boss fell asleep', () => {
  const boss = SONGS.a1_boss;

  it('only one tonic chord on the Rhodes remains, then a music-box arpeggio', () => {
    const first = plan(boss, 5, 0, ALL, { goodnightBar: 0 });
    expect(first).toHaveLength(1);
    expect(first[0].voice).toBe('keys');
    expect(first[0].notes).toEqual(boss.goodnight?.chord);
    for (let s = 1; s < 16; s++) expect(plan(boss, 5, s, ALL, { goodnightBar: 0 })).toHaveLength(0);
    for (let s = 0; s < 16; s++) expect(plan(boss, 6, s, ALL, { goodnightBar: 1 })).toHaveLength(0);
    const arp = Array.from({ length: 16 }, (_, s) => plan(boss, 7, s, ALL, { goodnightBar: 2 })).flat();
    expect(arp.length).toBe(8);
    for (const e of arp) {
      expect(e.voice).toBe('box');
      expect(noteToMidi(e.notes[0])).toBeGreaterThanOrEqual(noteToMidi('C5'));
    }
  });

  it('the finale opens into D major, the dawn key', () => {
    expect(SONGS.b2_boss.goodnight?.name).toBe('Dmaj9');
  });
});

describe('bass', () => {
  it('uses the fifth, but the octave over a flat-13 chord', () => {
    expect(bassFifth(SONGS.a1.progression[3])).toBe('G2');
    expect(bassFifth(SONGS.b2.progression[3])).toBe('A3'); // A7(b13): no E against the F
  });
});

describe('humanize and groove', () => {
  it('keeps onsets within ±8 ms and velocities within ±12 %', () => {
    const r = new Rng(7);
    for (let i = 0; i < 500; i++) {
      const e = humanize({ voice: 'keys', notes: ['C4'], steps: 1, vel: 0.5, offset: 0, strum: 0 }, () => r.next());
      expect(Math.abs(e.offset)).toBeLessThanOrEqual(GROOVE.humanizeSec + 1e-9);
      expect(e.vel).toBeGreaterThanOrEqual(0.5 * (1 - GROOVE.humanizeVel) - 1e-9);
      expect(e.vel).toBeLessThanOrEqual(0.5 * (1 + GROOVE.humanizeVel) + 1e-9);
    }
  });

  it('drops about 10 % of the hats at random', () => {
    const r = new Rng(3);
    let planned = 0;
    let played = 0;
    for (let bar = 0; bar < 200; bar++) {
      for (let s = 0; s < 16; s += 2) {
        planned++;
        if (planStep({ song: SONGS.a1, bar, step: s, layers: ALL, bossPhase: 1, goodnightBar: -1, rand: () => r.next() }).some((e) => e.voice === 'hat')) played++;
      }
    }
    const drop = 1 - played / planned;
    expect(drop).toBeGreaterThan(0.06);
    expect(drop).toBeLessThan(0.14);
  });

  it('dawn rubato stays within its range', () => {
    const r = new Rng(11);
    for (let i = 0; i < 100; i++) {
      const b = rubatoBpm(SONGS.dawn.bpm, SONGS.dawn.rubato, () => r.next());
      expect(Math.abs(b - SONGS.dawn.bpm)).toBeLessThanOrEqual(SONGS.dawn.rubato);
    }
    expect(rubatoBpm(74, 0, () => 0.9)).toBe(74);
  });
});

describe('every song, every layer, two passes', () => {
  const full: Layers = { m1: true, m2: true, pad: true, halftime: false };

  for (const song of Object.values(SONGS)) {
    it(`${song.id}: valid notes, sane velocities, keys never above 6 voices`, () => {
      const r = new Rng(1);
      const bars = passBars(song) * 2;
      // sounding keys notes as [startStep, endStep) intervals, to check the polyphony cap
      const keys: [number, number][] = [];
      for (let bar = 0; bar < bars; bar++) {
        for (let s = 0; s < 16; s++) {
          for (const phase of [1, 3]) {
            for (const e of planStep({ song, bar, step: s, layers: full, bossPhase: phase, goodnightBar: -1, rand: () => r.next() })) {
              expect(e.vel).toBeGreaterThan(0);
              expect(e.vel).toBeLessThanOrEqual(1);
              expect(e.steps).toBeGreaterThan(0);
              for (const n of e.notes) expect(() => noteToMidi(n)).not.toThrow();
              if (e.voice === 'keys' && phase === 1) for (let i = 0; i < e.notes.length; i++) keys.push([bar * 16 + s, bar * 16 + s + e.steps]);
            }
          }
        }
      }
      for (let t = 0; t < bars * 16; t++) expect(keys.filter(([a, b]) => a <= t && t < b).length).toBeLessThanOrEqual(6);
    });
  }
});
