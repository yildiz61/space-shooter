import { TypedEmitter } from './emitter';
import { loadJson, saveJson } from './storage';

export type LanguagePref = 'auto' | 'de' | 'en';
export type TapeDeck = 'off' | 'soft' | 'arcade';
export type TriState = 'auto' | 'on' | 'off';
export type Difficulty = 'cozy' | 'lofi' | 'nightshift';

/** Player options ("Regler" / Knobs, DESIGN.md §11). */
export interface Settings {
  masterVolume: number; // 0..1
  musicVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  /** Post-processing preset (the "CRT filter"). */
  tapeDeck: TapeDeck;
  /** Individual TapeDeck toggles (apply on top of the preset). */
  grain: boolean;
  bloom: boolean;
  scanlines: boolean;
  /** 4 fps scribble boil on the Static. */
  boil: boolean;
  reducedMotion: TriState;
  /** Gentle sway (≤ 0.004 camera shake) on player hit / boss calm. Off by default. */
  sway: boolean;
  largeText: boolean;
  integerScale: boolean;
  vibration: boolean;
  /** BitCrusher "dust" on the drum bus. */
  dust: boolean;
  mono: boolean;
  /** Enemy bullet color (shapes always stay distinct). */
  bulletHue: 'rose' | 'sky' | 'cream';
  hitbox: 'always' | 'listen' | 'never';
  /** Keyboard/gamepad: fire button toggles firing. Touch always fires while a finger is down. */
  autoFire: boolean;
  levelUpTiming: 'breather' | 'now';
  gameSpeed: 0.7 | 0.85 | 1;
  difficulty: Difficulty;
  /** Guardian wish (§5): on by default only in Cozy. Picking a difficulty resets it to that default. */
  guardianWish: boolean;
  pauseOnBlur: boolean;
  tapeWow: boolean;
  touchSensitivity: number; // 1.0..2.0
  language: LanguagePref;
  /** Ship livery (reach unlocks 'livery_cream' / 'livery_deep'); locked choices fall back to standard. */
  livery: Livery;
}

export type Livery = 'standard' | 'cream' | 'deep';

const isTouchDevice = (): boolean => {
  try {
    return globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
  } catch {
    return false;
  }
};

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.85,
  musicVolume: 0.75,
  sfxVolume: 0.7,
  ambienceVolume: 0.6,
  tapeDeck: isTouchDevice() ? 'off' : 'soft',
  grain: true,
  bloom: true,
  scanlines: true,
  boil: true,
  reducedMotion: 'auto',
  sway: false,
  largeText: false,
  integerScale: false,
  vibration: false,
  dust: true,
  mono: false,
  bulletHue: 'rose',
  hitbox: 'listen',
  autoFire: false,
  levelUpTiming: 'breather',
  gameSpeed: 1,
  difficulty: 'lofi',
  guardianWish: false,
  pauseOnBlur: true,
  tapeWow: true,
  touchSensitivity: 1.25,
  language: 'auto',
  livery: 'standard',
};

type SettingsEvents = { change: { key: keyof Settings; settings: Readonly<Settings> } };

class SettingsStore extends TypedEmitter<SettingsEvents> {
  private data: Settings;

  constructor() {
    super();
    this.data = loadJson<Settings>('starhush.settings.v1', { ...DEFAULT_SETTINGS });
  }

  get all(): Readonly<Settings> {
    return this.data;
  }

  get<K extends keyof Settings>(key: K): Settings[K] {
    return this.data[key];
  }

  set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    if (this.data[key] === value) return;
    this.data[key] = value;
    saveJson('starhush.settings.v1', this.data);
    this.emit('change', { key, settings: this.data });
    // §5/§9: the guardian wish defaults to on only in Cozy; the player may still switch it afterwards
    if (key === 'difficulty') this.set('guardianWish', value === 'cozy');
  }

  reset(): void {
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      this.set(k, DEFAULT_SETTINGS[k] as never);
    }
  }
}

export const settings = new SettingsStore();

/** Effective reduced-motion flag (auto follows the OS preference). */
export function reducedMotion(): boolean {
  const v = settings.get('reducedMotion');
  if (v === 'on') return true;
  if (v === 'off') return false;
  try {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}
