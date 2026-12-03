// Self-hosted pixel fonts (bundled by Vite from @fontsource, so GitHub Pages needs no external CDN).
import '@fontsource/press-start-2p/latin-400.css';
import '@fontsource/silkscreen/latin-400.css';
import '@fontsource/vt323/latin-400.css';
import '@fontsource/pixelify-sans/latin-400.css';
import '@fontsource/pixelify-sans/latin-700.css';
import { FONTS } from './theme/theme';

/** Resolves once all game fonts are ready (or after a timeout — the game never blocks on fonts). */
export async function loadFonts(timeoutMs = 4000): Promise<void> {
  if (!('fonts' in document)) return;
  const families = Object.values(FONTS).map((f) => f.split(',')[0].trim());
  const specs = [...families.map((f) => `16px ${f}`), `700 16px ${FONTS.display.split(',')[0].trim()}`];
  const loads = specs.map((spec) => document.fonts.load(spec, 'AaÄäÖöÜüß01').catch(() => undefined));
  await Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, timeoutMs))]);
}
