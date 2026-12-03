import type { StageDef } from '../types';
import { A1 } from './a1';
import { A2 } from './a2';
import { B1 } from './b1';
import { B2 } from './b2';

/**
 * Stage order on the cassette: side A (A1, A2), flip, side B (B1, B2). Add new stages to the list in
 * any order; they are sorted by `index`.
 */
export const STAGES: StageDef[] = [A1, A2, B1, B2].sort((a, b) => a.index - b.index);

export function stageByIndex(i: number): StageDef | undefined {
  return STAGES[i];
}
