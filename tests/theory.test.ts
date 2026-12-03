import { describe, expect, it } from 'vitest';
import {
  chordTones,
  dbToGain,
  maj9,
  midiToNote,
  noteToFreq,
  noteToMidi,
  pcToNote,
  pentatonicFifthDegree,
  pitchClass,
  relativeMajorRoot,
  scaleNote,
  SCALES,
  sliderToDb,
  swingOffset,
  transpose,
  velocityFor,
} from '../src/audio/theory';

describe('music theory', () => {
  it('converts notes and midi both ways', () => {
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('Bb2')).toBe(46);
    expect(midiToNote(61)).toBe('C#4');
    expect(noteToFreq('A4')).toBeCloseTo(440);
  });
  it('transposes', () => {
    expect(transpose('F3', 7)).toBe('C4');
  });
  it('walks scales across octaves', () => {
    expect(scaleNote('F', 'majorPentatonic', 4, 0)).toBe('F4');
    expect(scaleNote('F', 'majorPentatonic', 4, 5)).toBe('F5');
    expect(scaleNote('F', 'majorPentatonic', 4, -1)).toBe('D4');
  });
  it('knows pitch classes with and without octaves', () => {
    expect(pitchClass('Eb')).toBe(3);
    expect(pitchClass('Eb3')).toBe(3);
    expect(pitchClass('F#4')).toBe(6);
    expect(pcToNote(9, 3)).toBe('A3');
    expect(pcToNote(-3, 3)).toBe('A3');
  });
});

describe('chord tones (SFX are tuned to the sounding chord)', () => {
  it('reads a major ninth chord', () => {
    const c = chordTones(['E3', 'G3', 'B3', 'D4'], 'C2');
    expect(c).toMatchObject({ root: 0, third: 4, fifth: 7, seventh: 11, ninth: 2, minor: false });
  });
  it('reads minor chords and falls back to the major ninth', () => {
    const c = chordTones(['G3', 'C4', 'D4', 'E4'], 'A2'); // Am11
    expect(c.minor).toBe(true);
    expect(c.third).toBe(0);
    expect(c.fifth).toBe(4);
    expect(c.ninth).toBe(11);
  });
  it('uses the fourth in sus chords and keeps altered fifths', () => {
    const sus = chordTones(['D3', 'A3', 'B3', 'E4'], 'E2'); // E7sus4
    expect(sus.third).toBe(9);
    expect(sus.fifth).toBe(11);
    expect(sus.seventh).toBe(2);
    const b13 = chordTones(['G3', 'C#4', 'F4'], 'A2'); // A7(b13): the "fifth" stays inside the voicing
    expect(b13.third).toBe(1);
    expect(b13.fifth).toBe(5);
  });
});

describe('scale helpers', () => {
  it('the big-star "fifth" stays in the pentatonic and is a fifth or a sixth', () => {
    for (const scale of ['majorPentatonic', 'minorPentatonic'] as const) {
      const steps = SCALES[scale];
      for (let d = 0; d < 10; d++) {
        const lo = noteToMidi(scaleNote('D', scale, 4, d));
        const hiNote = scaleNote('D', scale, 4, pentatonicFifthDegree(d));
        const iv = noteToMidi(hiNote) - lo;
        expect([7, 8]).toContain(iv);
        expect(steps as readonly number[]).toContain((pitchClass(hiNote) - pitchClass('D') + 12) % 12);
      }
    }
  });
  it('finds the relative major and builds maj9 chords', () => {
    expect(relativeMajorRoot('D', 'minor')).toBe('F');
    expect(relativeMajorRoot('A', 'minorPentatonic')).toBe('C');
    expect(relativeMajorRoot('Eb', 'major')).toBe('Eb');
    expect(relativeMajorRoot('C', 'minor')).toBe('Eb');
    expect(maj9('C', 4)).toEqual(['C4', 'E4', 'G4', 'B4', 'D5']);
  });
});

describe('levels and time', () => {
  it('maps sliders on an audio taper', () => {
    expect(sliderToDb(1)).toBe(0);
    expect(sliderToDb(0.5)).toBeCloseTo(-12.04, 1);
    expect(sliderToDb(0)).toBe(-Infinity);
    expect(dbToGain(-Infinity)).toBe(0);
  });
  it('turns target levels into velocities on shared instruments', () => {
    expect(velocityFor(-32, -26)).toBeCloseTo(0.5, 2);
    expect(velocityFor(-10, -14)).toBe(1); // never above full velocity
  });
  it('swings like Tone.Transport (swing on eighths)', () => {
    const beat = 60 / 80;
    expect(swingOffset(0, 0.25, beat)).toBe(0);
    expect(swingOffset(2, 0.25, beat)).toBeCloseTo(0.25 * (beat / 3));
    expect(swingOffset(1, 0.25, beat)).toBeCloseTo(Math.SQRT1_2 * 0.25 * (beat / 3));
    expect(swingOffset(6, 0.25, beat)).toBeCloseTo(swingOffset(2, 0.25, beat));
  });
});
