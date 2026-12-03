import { describe, expect, it } from 'vitest';
import { midiToNote, noteToMidi, scaleNote, transpose } from '../src/audio/theory';

describe('music theory', () => {
  it('converts notes and midi both ways', () => {
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('Bb2')).toBe(46);
    expect(midiToNote(61)).toBe('C#4');
  });
  it('transposes', () => {
    expect(transpose('F3', 7)).toBe('C4');
  });
  it('walks scales across octaves', () => {
    expect(scaleNote('F', 'majorPentatonic', 4, 0)).toBe('F4');
    expect(scaleNote('F', 'majorPentatonic', 4, 5)).toBe('F5');
    expect(scaleNote('F', 'majorPentatonic', 4, -1)).toBe('D4');
  });
});
