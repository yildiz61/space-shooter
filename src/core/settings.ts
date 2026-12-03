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
  /** Post-processing preset (the "CRT filter"). */
  tapeDeck: TapeDeck;
  reducedMotion: TriState;
  /** Enemy bullet color (shapes always stay distinct). */
  bulletHue: 'rose' | 'sky' | 'cream';
  hitbox: 'always' | 'listen' | 'never';
  /** Keyboard/gamepad: fire button toggles firing. Touch always fires while a finger is down. */
  autoFire: boolean;
  levelUpTiming: 'breather' | 'now';
  gameSpeed: 0.7 | 0.85 | 1;
  difficulty: Difficulty;
  guardianWish: boolean;
  pauseOnBlur: boolean;
  tapeWow: boolean;
  touchSensitivity: number; // 1.0..2.0
  language: LanguagePref;
}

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
  tapeDeck: isTouchDevice() ? 'off' : 'soft',
  reducedMotion: 'auto',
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
};

type SettingsEvents = { change: { key: keyof Settings; settings: Readonly<Settings> } };

class SettingsStore extends TypedEmitter<SettingsEvents> {
  private data: Settings;

  constructor() {
    super();
    this.data = loadJson<Settings>('settings', { ...DEFAULT_SETTINGS });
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
    saveJson('settings', this.data);
    this.emit('change', { key, settings: this.data });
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
