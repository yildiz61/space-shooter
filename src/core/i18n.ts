import { settings } from './settings';
import { STRINGS, type StringKey } from '../data/strings';

export type Lang = 'de' | 'en';

export function currentLang(): Lang {
  const pref = settings.get('language');
  if (pref === 'de' || pref === 'en') return pref;
  const nav = (globalThis.navigator?.languages?.[0] ?? globalThis.navigator?.language ?? 'en').toLowerCase();
  return nav.startsWith('de') ? 'de' : 'en';
}

/** Translate a key; `{name}` placeholders are replaced from `vars`. Falls back to English, then the key. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  const lang = currentLang();
  let s: string = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Picks the language-specific field of a bilingual record like `{ de: '…', en: '…' }`. */
export function tr(text: { de: string; en: string }): string {
  return text[currentLang()];
}
