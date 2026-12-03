import { TypedEmitter } from './emitter';
import { loadJson, saveJson } from './storage';

export type LanguagePref = 'auto' | 'de' | 'en';

export interface Settings {
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  /** Subtle CRT/tape post-processing (scanlines, grain, vignette). */
  crtFilter: boolean;
  /** Soft bloom/glow around light sources. */
  glow: boolean;
  /** Removes camera shake, parallax drift, background motion extras and flashes. */
  reducedMotion: boolean;
  /** Fire automatically while playing (touch always auto-fires). */
  autoFire: boolean;
  /** Always show the player's hitbox dot (otherwise only while focusing). */
  showHitbox: boolean;
  language: LanguagePref;
}

export const DEFAULT_SETTINGS: Settings = {
  musicVolume: 0.7,
  sfxVolume: 0.6,
  crtFilter: true,
  glow: true,
  reducedMotion: false,
  autoFire: false,
  showHitbox: false,
  language: 'auto',
};

type SettingsEvents = { change: { key: keyof Settings; settings: Readonly<Settings> } };

class SettingsStore extends TypedEmitter<SettingsEvents> {
  private data: Settings;

  constructor() {
    super();
    this.data = loadJson<Settings>('settings', { ...DEFAULT_SETTINGS });
    // Respect the OS-level preference on first run.
    try {
      if (!globalThis.localStorage?.getItem('cozy-shmup:settings') && globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        this.data.reducedMotion = true;
      }
    } catch {
      /* ignore */
    }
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
