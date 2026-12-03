import { describe, expect, it } from 'vitest';
import { WEAPONS, weaponDps } from '../src/data/weapons';

describe('weapon balance (DESIGN.md §6)', () => {
  it('hum is 64 DPS', () => {
    expect(weaponDps('hum', 1)).toBeCloseTo(64, 0);
  });
  it('every letter weapon beats hum by >= 30% at level 1 (in role)', () => {
    for (const id of ['wave', 'chorus', 'echo', 'bass', 'organ']) {
      expect(weaponDps(id, 1)).toBeGreaterThanOrEqual(64 * 1.3 - 1);
    }
  });
  it('level 3 sits in the 144–200 band', () => {
    for (const id of Object.keys(WEAPONS).filter((k) => k !== 'hum')) {
      const d = weaponDps(id, 3);
      expect(d).toBeGreaterThanOrEqual(144 - 1);
      expect(d).toBeLessThanOrEqual(201);
    }
  });
});
