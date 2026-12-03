import Phaser from 'phaser';
import { GAME_H, GAME_W } from '../config';
import { currentLang, t } from '../core/i18n';
import { settings } from '../core/settings';

/**
 * Page-level display hooks that live outside the canvas:
 *
 * - **Rotate hint** (DESIGN.md §2 "Querformat auf dem Handy"): `#rotate-hint` in index.html is shown
 *   purely by CSS (coarse pointer + landscape + phone height, see style.css). This module only keeps
 *   its text in the current language; the HUD pauses a running game while it is visible.
 * - **Integer scaling** (Knobs "Ganzzahlig skalieren", §2): rounds the canvas scale down to a whole
 *   number and lets the letterbox fill the rest. Falls back to FIT when even ×1 does not fit.
 * - Keeps `<html lang>` in step with the game language (screen readers, hyphenation).
 *
 * Idempotent: scenes call `installDisplay(this.game)` freely; only the first call wires things up.
 */
let installed: Phaser.Game | null = null;

const ROTATE_QUERY = '(pointer: coarse) and (orientation: landscape) and (max-height: 540px)';

/** True while the rotate hint covers the game (phone held sideways). */
export function rotateHintVisible(): boolean {
  try {
    return globalThis.matchMedia?.(ROTATE_QUERY).matches ?? false;
  } catch {
    return false;
  }
}

function applyText(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = currentLang();
  const label = document.querySelector('#rotate-hint .rotate-text');
  if (label) label.textContent = t('rotate');
}

function applyScale(game: Phaser.Game): void {
  const sm = game.scale;
  const parent = sm.parentSize;
  const fit = Math.min(parent.width / GAME_W, parent.height / GAME_H);
  if (settings.get('integerScale') && fit >= 1) {
    const zoom = Math.floor(fit);
    if (sm.scaleMode !== Phaser.Scale.NONE || sm.zoom !== zoom) {
      sm.scaleMode = Phaser.Scale.NONE;
      sm.setZoom(zoom);
    }
  } else if (sm.scaleMode !== Phaser.Scale.FIT) {
    sm.scaleMode = Phaser.Scale.FIT;
    sm.zoom = 1;
    sm.refresh();
  }
}

export function installDisplay(game: Phaser.Game): void {
  if (installed === game) return;
  installed = game;
  applyText();
  applyScale(game);
  settings.on('change', ({ key }) => {
    if (key === 'language') applyText();
    if (key === 'integerScale') applyScale(game);
  });
  // window resizes refresh the scale manager, which emits RESIZE: re-pick the whole-number zoom then
  game.scale.on(Phaser.Scale.Events.RESIZE, () => applyScale(game));
  // §12: in fullscreen the phone stays upright where the browser allows an orientation lock
  game.scale.on(Phaser.Scale.Events.ENTER_FULLSCREEN, () => {
    const o = globalThis.screen?.orientation as unknown as { lock?: (o: string) => Promise<void> } | undefined;
    o?.lock?.('portrait')?.catch(() => undefined);
  });
}

/**
 * Fullscreen on / off (the title's button and F key). Must run inside a user gesture (a pointerup or a
 * key press). The whole page goes fullscreen (main.ts `fullscreenTarget`), so the CSS scanlines and the
 * rotate hint stay with the game.
 */
export function toggleFullscreen(game: Phaser.Game): void {
  const sm = game.scale;
  if (!sm.fullscreen.available) return;
  if (sm.isFullscreen) sm.stopFullscreen();
  else sm.startFullscreen();
}
