import Phaser from 'phaser';
import { PALETTE, hex } from '../theme/theme';
import { canvasTexture, framedTexture, pixelCircle, pixelSprite, redrawCanvas, starPath } from './pixelart';
import { settings } from '../core/settings';

const P = PALETTE;

/** Banded radial glow (6 alpha steps — banding reads as "lofi"). */
export function bandedGlow(scene: Phaser.Scene, key: string, size: number, color: number, peak = 0.9): void {
  const r = size / 2;
  canvasTexture(scene, key, size, size, (ctx) => {
    const c = Phaser.Display.Color.IntegerToColor(color);
    for (let i = 6; i >= 1; i--) {
      const rr = (r * i) / 6;
      ctx.fillStyle = `rgba(${c.red},${c.green},${c.blue},${(peak * (7 - i)) / 6 / 3})`;
      ctx.beginPath();
      ctx.arc(r, r, rr, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/**
 * Generic effects, player, pickups, player shots and enemy bullets (DESIGN.md §2, §5, §6).
 * Shape language: only stars are pointy; enemy bullets are round/oval with a dark rim and light core;
 * player shots are elongated and translucent; gifts are square.
 */
export function generateCoreTextures(scene: Phaser.Scene): void {
  // ---------------------------------------------------------------- glows / fx
  bandedGlow(scene, 'glow8', 8, P.lampAmber);
  bandedGlow(scene, 'glow16', 16, P.starGold);
  bandedGlow(scene, 'glow32', 32, P.lampAmber, 0.6);
  bandedGlow(scene, 'glow32_gold', 32, P.starGold, 0.8);
  bandedGlow(scene, 'glow96', 96, P.lampAmber, 0.25);
  bandedGlow(scene, 'fx_glint', 32, P.telegraphCoral, 0.9);
  bandedGlow(scene, 'fx_puff', 16, P.staticLilac, 0.8);

  canvasTexture(scene, 'fx_spark', 5, 5, (ctx) => {
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(2, 0, 1, 5);
    ctx.fillRect(0, 2, 5, 1);
  });
  canvasTexture(scene, 'fx_ring', 32, 32, (ctx) => {
    ctx.strokeStyle = hex(P.cream);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(16, 16, 14.5, 0, Math.PI * 2);
    ctx.stroke();
  });
  canvasTexture(scene, 'fx_dot', 2, 2, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 2, 2);
  });
  canvasTexture(scene, 'fx_pixel', 1, 1, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1, 1);
  });

  // ---------------------------------------------------------------- UI cursor: round station lamp
  canvasTexture(scene, 'ui_cursor', 8, 8, (ctx) => {
    pixelCircle(ctx, 3.5, 3.5, 3, hex(P.ink));
    pixelCircle(ctx, 3.5, 3.5, 2, hex(P.seaGlass));
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(2, 2, 1, 1);
  });

  canvasTexture(scene, 'hitbox', 9, 9, (ctx) => {
    pixelCircle(ctx, 4, 4, 4, hex(P.ink));
    pixelCircle(ctx, 4, 4, 2, hex(P.cream));
  });

  // ---------------------------------------------------------------- player "Nachtlicht" 16×16
  const shipPal = { k: hex(P.ink), s: hex(P.seaGlass), t: hex(P.deepTeal), a: hex(P.lampAmber), c: hex(P.cream), m: hex(P.smoke) };
  const shipRows = [
    '.......kk.......',
    '......kssk......',
    '......kssk......',
    '.....ksssssk....',
    '.....ksaaask....',
    '....kssacask....',
    '....kssaaassk...',
    '...ksssssssssk..',
    '...kssssssssssk.',
    '..ksstssssstssk.',
    '..kstttssstttsk.',
    '..ktttttttttttk.',
    '..kkttkktkkttkk.',
    '...ktmtk.ktmtk..',
    '...kttk...kttk..',
    '....kk.....kk...',
  ].map((r) => r.slice(0, 16));
  pixelSprite(scene, 'ship', shipRows, shipPal);
  // Cream livery (unlock) and deep-sea livery.
  pixelSprite(scene, 'ship_cream', shipRows, { ...shipPal, s: hex(P.cream), t: hex(P.seaGlass) });
  pixelSprite(scene, 'ship_deep', shipRows, { ...shipPal, s: hex(P.deepTeal), t: hex(P.velvet) });
  canvasTexture(scene, 'ship_ring', 24, 24, (ctx) => {
    ctx.strokeStyle = hex(P.seaGlass);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(12, 12, 11, 0, Math.PI * 2);
    ctx.stroke();
  });
  canvasTexture(scene, 'exhaust', 4, 6, (ctx) => {
    ctx.fillStyle = hex(P.lampAmber);
    ctx.fillRect(1, 0, 2, 4);
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(1, 0, 2, 1);
    ctx.fillStyle = 'rgba(246,178,107,0.5)';
    ctx.fillRect(1, 4, 2, 2);
  });

  // ---------------------------------------------------------------- stars (only pointy things)
  canvasTexture(scene, 'stardust', 5, 5, (ctx) => {
    ctx.fillStyle = hex(P.starGold);
    ctx.fillRect(2, 0, 1, 5);
    ctx.fillRect(0, 2, 5, 1);
    ctx.fillStyle = hex(P.starWhite);
    ctx.fillRect(2, 2, 1, 1);
  });
  framedTexture(scene, 'star', 7, 7, 2, (ctx, f, ox) => {
    ctx.fillStyle = hex(P.starGold);
    starPath(ctx, ox + 3.5, 3.8, 5, 3.6, 1.5);
    ctx.fill();
    ctx.fillStyle = hex(P.starWhite);
    ctx.fillRect(ox + (f === 0 ? 3 : 4), f === 0 ? 2 : 3, 1, 1);
  });
  canvasTexture(scene, 'wishstar', 11, 11, (ctx) => {
    ctx.fillStyle = hex(P.starGold);
    starPath(ctx, 5.5, 5.5, 8, 5.5, 2.3, -Math.PI / 2);
    ctx.fill();
    ctx.fillStyle = hex(P.starWhite);
    ctx.fillRect(5, 4, 1, 3);
    ctx.fillRect(4, 5, 3, 1);
  });
  // pinned star on the sky map: 2×2, not pointy, never glowing
  canvasTexture(scene, 'pinned', 2, 2, (ctx) => {
    ctx.fillStyle = hex(P.starWhite);
    ctx.fillRect(0, 0, 2, 2);
  });

  // ---------------------------------------------------------------- gifts (square)
  framedTexture(scene, 'mixtape', 26, 16, 2, (ctx, f, ox) => {
    // paper wings
    ctx.fillStyle = hex(P.cream);
    if (f === 0) {
      ctx.fillRect(ox + 0, 3, 3, 6);
      ctx.fillRect(ox + 23, 3, 3, 6);
    } else {
      ctx.fillRect(ox + 0, 6, 3, 5);
      ctx.fillRect(ox + 23, 6, 3, 5);
    }
    // body 20×14
    ctx.fillStyle = hex(P.ink);
    ctx.fillRect(ox + 3, 1, 20, 14);
    ctx.fillStyle = hex(P.peach);
    ctx.fillRect(ox + 4, 2, 18, 12);
    // label
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(ox + 6, 3, 14, 5);
    // window + reels
    ctx.fillStyle = hex(P.ink);
    ctx.fillRect(ox + 8, 9, 10, 4);
    ctx.fillStyle = hex(P.smoke);
    ctx.fillRect(ox + 9, 10, 2, 2);
    ctx.fillRect(ox + 15, 10, 2, 2);
  });
  canvasTexture(scene, 'badge_base', 16, 16, (ctx) => {
    ctx.fillStyle = hex(P.ink);
    ctx.fillRect(1, 0, 14, 16);
    ctx.fillRect(0, 1, 16, 14);
    ctx.fillStyle = hex(P.peach);
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = 'rgba(251,240,218,0.35)';
    ctx.fillRect(2, 2, 12, 1);
  });
  pixelSprite(
    scene,
    'tea',
    [
      '.kkkkkkkkkkkkk.',
      'kpppppppppppppk',
      'kp..c..c..c..pk',
      'kp...........pk',
      'kp.kkkkkkkk..pk',
      'kp.kccccccckkpk',
      'kp.kcaaaaack.kk',
      'kp.kcaaaaackkpk',
      'kp.kccccccck.pk',
      'kp..kcccccck.pk',
      'kp...kkkkkk..pk',
      'kp..kkkkkkkk.pk',
      'kpppppppppppppk',
      '.kkkkkkkkkkkkk.',
    ],
    { k: hex(P.ink), p: hex(P.peach), c: hex(P.cream), a: hex(P.lampAmber) },
  );

  // ---------------------------------------------------------------- player shots (amber/cream, 75% alpha, elongated, no outline)
  canvasTexture(scene, 'shot_hum', 2, 6, (ctx) => {
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(0, 0, 2, 2);
    ctx.fillStyle = hex(P.lampAmber);
    ctx.fillRect(0, 2, 2, 4);
  });
  canvasTexture(scene, 'shot_wave', 5, 9, (ctx) => {
    // note head with stem
    ctx.fillStyle = hex(P.lampAmber);
    ctx.fillRect(3, 0, 1, 6);
    ctx.fillRect(4, 0, 1, 2);
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(0, 5, 4, 3);
    ctx.fillRect(1, 8, 2, 1);
  });
  canvasTexture(scene, 'shot_chorus', 3, 7, (ctx) => {
    ctx.fillStyle = hex(P.lampAmber);
    ctx.fillRect(1, 0, 1, 7);
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(1, 0, 1, 2);
    ctx.fillRect(0, 1, 1, 1);
    ctx.fillRect(2, 1, 1, 1);
  });
  canvasTexture(scene, 'shot_echo', 7, 4, (ctx) => {
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(1, 0, 5, 1);
    ctx.fillRect(0, 1, 1, 1);
    ctx.fillRect(6, 1, 1, 1);
    ctx.fillStyle = hex(P.lampAmber);
    ctx.fillRect(2, 2, 3, 1);
    ctx.fillRect(1, 3, 1, 1);
    ctx.fillRect(5, 3, 1, 1);
  });
  for (const w of [28, 36, 44]) {
    canvasTexture(scene, `shot_bass_${w}`, w, 6, (ctx) => {
      ctx.fillStyle = hex(P.lampAmber);
      ctx.fillRect(2, 1, w - 4, 4);
      ctx.fillRect(1, 2, w - 2, 2);
      ctx.fillStyle = hex(P.cream);
      ctx.fillRect(3, 2, w - 6, 1);
    });
  }
  for (const w of [6, 10, 14]) {
    canvasTexture(scene, `shot_organ_${w}`, w, 16, (ctx) => {
      ctx.fillStyle = 'rgba(246,178,107,0.85)';
      ctx.fillRect(0, 0, w, 16);
      ctx.fillStyle = hex(P.cream);
      ctx.fillRect(Math.floor(w / 2) - 1, 0, Math.max(2, Math.floor(w / 3)), 16);
      ctx.fillStyle = 'rgba(251,240,218,0.9)';
      ctx.fillRect(0, 8, w, 1); // "pipe" tick every 8px (texture repeats every 16)
      ctx.fillRect(0, 0, w, 1);
    });
  }
  canvasTexture(scene, 'shot_note', 5, 7, (ctx) => {
    // helper notes (encore note / constellation help) — cream
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(3, 0, 1, 5);
    ctx.fillRect(0, 4, 4, 3);
  });

  generateBulletTextures(scene);
  if (!bulletHueWatched) {
    bulletHueWatched = true;
    // §11 accessibility: the bullet colour applies at once (also from the Tea Break), repainted in place.
    // Holds only the game-wide TextureManager, not the (Boot) scene.
    const textures = { textures: scene.textures };
    settings.on('change', ({ key }) => {
      if (key === 'bulletHue') generateBulletTextures(textures);
    });
  }
}

let bulletHueWatched = false;

/**
 * Enemy bullets: body in the chosen bullet hue, cream core, 1px ink rim. Repainted in place when the
 * "bullet color" accessibility option changes (live bullets keep their Texture and change colour at once).
 */
export function generateBulletTextures(scene: Pick<Phaser.Scene, 'textures'>): void {
  const hue = settings.get('bulletHue');
  const body = hue === 'sky' ? hex(P.bulletAltSky) : hue === 'cream' ? hex(P.cream) : hex(P.roseStatic);
  const core = hue === 'cream' ? hex(P.ink) : hex(P.cream);
  const rim = hex(P.ink);
  const rimW = hue === 'cream' ? 2 : 1;
  redrawCanvas(scene, 'eb_orb', 9, 9, (ctx) => {
    pixelCircle(ctx, 4, 4, 4, rim);
    pixelCircle(ctx, 4, 4, 4 - rimW, body);
    pixelCircle(ctx, 4, 4, 1, core);
  });
  redrawCanvas(scene, 'eb_big', 13, 13, (ctx) => {
    pixelCircle(ctx, 6, 6, 6, rim);
    pixelCircle(ctx, 6, 6, 6 - rimW, body);
    pixelCircle(ctx, 6, 6, 2, core);
  });
  redrawCanvas(scene, 'eb_petal', 7, 11, (ctx) => {
    // oval, long axis = travel direction (texture points "up"; sprites are rotated to velocity)
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.ellipse(3.5, 5.5, 3.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(3.5, 5.5, 3.5 - rimW, 5.5 - rimW, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = core;
    ctx.fillRect(3, 3, 1, 4);
  });
  redrawCanvas(scene, 'eb_ring', 11, 11, (ctx) => {
    pixelCircle(ctx, 5, 5, 5, rim);
    pixelCircle(ctx, 5, 5, 5 - rimW, body);
    pixelCircle(ctx, 5, 5, 3, rim);
    pixelCircle(ctx, 5, 5, 2, 'rgba(0,0,0,0)');
    ctx.clearRect(4, 3, 3, 5);
    ctx.clearRect(3, 4, 5, 3);
  });
}
