import type { StageDef } from '../../data/types';
import { PALETTE } from '../../theme/theme';
import { capLightness } from './paint';
import { SKY } from './layers';

/** What a Background is built for: a stage of the cassette, or the calm title sky above the hut. */
export type SkySpec = { stage: StageDef } | { kind: 'title' };

/** Signature scenery per stage (§10 "Signatur" column). */
export type SignatureKind = 'masts' | 'tape' | 'milk' | 'snow' | 'title';

export interface SkyTheme {
  /** Texture-key suffix (stage id or 'title'). */
  key: string;
  /** L0 gradient stops, top → bottom (already capped to ≤ 30 % lightness). */
  stops: number[];
  /** L3 nebula tint and layer alpha. */
  haze: number;
  hazeAlpha: number;
  /** Multiplier on every scroll speed (the title drifts at a quarter). */
  speedMul: number;
  signature: SignatureKind | null;
  /** Tempo for the downbeat fallback when no beat events arrive (muted / not yet unlocked). */
  bpm: number;
  /** Seed for the nebula and scenery placement (deterministic per stage). */
  seed: number;
}

/** Stage id → signature layer. Unknown stages simply get L0–L4. */
const SIGNATURES: Record<string, SignatureKind> = {
  a1_tuning_in: 'masts',
  a2_tape_nebula: 'tape',
  b1_milky_way: 'milk',
  b2_three_am: 'snow',
};

export function resolveTheme(spec: SkySpec): SkyTheme {
  const cap = (c: number) => capLightness(c, SKY.MAX_LIGHTNESS);
  if ('kind' in spec) {
    return {
      key: 'title',
      stops: [PALETTE.ink, PALETTE.midnight, PALETTE.duskPlum].map(cap),
      haze: cap(PALETTE.velvet),
      hazeAlpha: 0.4,
      speedMul: 0.25,
      signature: 'title',
      bpm: 70,
      seed: 0x7171e,
    };
  }
  const st = spec.stage;
  return {
    key: st.id,
    stops: [st.sky.top, st.sky.bottom].map(cap),
    haze: cap(st.sky.haze),
    hazeAlpha: Math.min(SKY.L3.alpha, st.sky.hazeAlpha ?? SKY.L3.alpha),
    speedMul: 1,
    signature: SIGNATURES[st.id] ?? null,
    bpm: st.bpm || 72,
    seed: 0x5c1e5 + st.index * 7919,
  };
}
