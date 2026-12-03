import type { StageDef } from '../types';
import { A1 } from './a1';

/** Stage order on the cassette: side A (A1, A2), flip, side B (B1, B2). */
export const STAGES: StageDef[] = [A1];

export function stageByIndex(i: number): StageDef | undefined {
  return STAGES[i];
}
