import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { TypedEmitter } from '../src/core/emitter';

describe('Rng', () => {
  it('is deterministic for a seed', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
  it('stays in range', () => {
    const r = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const v = r.int(2, 5);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(5);
    }
  });
  it('samples distinct items', () => {
    const r = new Rng(1);
    const s = r.sample([1, 2, 3, 4, 5], 3);
    expect(new Set(s).size).toBe(3);
  });
});

describe('TypedEmitter', () => {
  it('emits, unsubscribes and supports once', () => {
    const e = new TypedEmitter<{ ping: number }>();
    const seen: number[] = [];
    const off = e.on('ping', (n) => seen.push(n));
    e.once('ping', (n) => seen.push(n * 10));
    e.emit('ping', 1);
    off();
    e.emit('ping', 2);
    expect(seen).toEqual([1, 10]);
  });
});
