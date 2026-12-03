import { describe, expect, it } from 'vitest';
import { xpToNext, xpTotal } from '../src/tuning';

describe('XP curve (DESIGN.md §9)', () => {
  it('matches the table', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(xpToNext)).toEqual([30, 61, 98, 140, 186, 235, 287, 341, 398, 458, 519]);
    expect(xpTotal(5)).toBe(329);
    expect(xpTotal(10)).toBe(1776);
  });
});
