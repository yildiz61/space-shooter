import Phaser from 'phaser';
import { PALETTE, hex } from '../theme/theme';
import { artRng, canvasTexture, framedTexture, pixelCircle, pixelLine, pixelSprite, starPath } from './pixelart';

const P = PALETTE;

/**
 * Gameplay textures that are not core/player: the Static (scribble enemies), the reception cone,
 * badges, HUD icons, panels and moon phases (DESIGN.md §2–§3, §5–§7).
 *
 * Enemy strips have 5 frames: 0–2 boil (played at 4 fps), 3 calm (smooth lines, eyes as arcs),
 * 4 alert (eyes open — used as the fire telegraph).
 */
export const ENEMY_FRAMES = { boil: [0, 1, 2], calm: 3, alert: 4 } as const;

type Eye = [number, number];

interface ScribbleOpts {
  w: number;
  h: number;
  seed: number;
  /** Base outline as a closed polyline (frame-local coords). */
  outline: (cx: number, cy: number) => [number, number][];
  eyes: Eye[];
  /** Extra details drawn on every frame (wings, antenna …). */
  extra?: (ctx: CanvasRenderingContext2D, frame: number, ox: number) => void;
  fill?: number;
  /** Number of scribble passes (more = more tangled). */
  passes?: number;
}

const lilac = hex(P.staticLilac);
const ink = hex(P.ink);

function drawEyes(ctx: CanvasRenderingContext2D, ox: number, eyes: Eye[], mode: 'sleepy' | 'calm' | 'alert'): void {
  for (const [ex, ey] of eyes) {
    const x = ox + ex;
    // lilac patch so the ink eye reads against the dark body
    ctx.fillStyle = lilac;
    ctx.fillRect(x - 1, ey - 1, 4, 3);
    ctx.fillStyle = ink;
    if (mode === 'sleepy') {
      // half-closed: a 2×1 slant
      ctx.fillRect(x, ey, 1, 1);
      ctx.fillRect(x + 1, ey + 1, 1, 1);
    } else if (mode === 'calm') {
      // closed, content: a little arc ∪
      ctx.fillRect(x - 1, ey, 1, 1);
      ctx.fillRect(x, ey + 1, 2, 1);
      ctx.fillRect(x + 2, ey, 1, 1);
    } else {
      // open: 2×2 pupil
      ctx.fillRect(x, ey, 2, 2);
    }
  }
}

function scribble(scene: Phaser.Scene, key: string, o: ScribbleOpts): void {
  const cx = o.w / 2;
  const cy = o.h / 2;
  const base = o.outline(cx, cy);
  framedTexture(scene, key, o.w, o.h, 5, (ctx, frame, ox) => {
    const calm = frame === 3;
    // body fill (dim) so the shape reads as a creature, not a doodle on glass
    ctx.fillStyle = hex(o.fill ?? P.velvet);
    ctx.beginPath();
    base.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(ox + x, y) : ctx.lineTo(ox + x, y)));
    ctx.closePath();
    ctx.fill();
    // outline: smooth when calm, otherwise jittered random walk (≤ 1 px), re-seeded per boil frame
    const rnd = artRng(o.seed * 31 + (calm ? 0 : frame + 1));
    const passes = calm ? 1 : (o.passes ?? 2);
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < base.length; i++) {
        const [x0, y0] = base[i];
        const [x1, y1] = base[(i + 1) % base.length];
        const j = () => (calm ? 0 : Math.round(rnd() * 2 - 1));
        pixelLine(ctx, ox + x0 + j(), y0 + j(), ox + x1 + j(), y1 + j(), lilac);
      }
      if (!calm && p > 0) {
        // a couple of tangled cross-strokes
        const a = base[Math.floor(rnd() * base.length)];
        const b = base[Math.floor(rnd() * base.length)];
        ctx.globalAlpha = 0.6;
        pixelLine(ctx, ox + a[0], a[1], ox + (a[0] + b[0]) / 2 + (rnd() * 4 - 2), (a[1] + b[1]) / 2 + (rnd() * 4 - 2), lilac);
        ctx.globalAlpha = 1;
      }
    }
    o.extra?.(ctx, frame, ox);
    drawEyes(ctx, ox, o.eyes, calm ? 'calm' : frame === 4 ? 'alert' : 'sleepy');
  });
}

/** Ellipse polyline. */
function ellipse(cx: number, cy: number, rx: number, ry: number, n = 14): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry)]);
  }
  return pts;
}

/** Rounded box polyline. */
function roundBox(x0: number, y0: number, x1: number, y1: number, r = 2): [number, number][] {
  return [
    [x0 + r, y0], [x1 - r, y0], [x1, y0 + r], [x1, y1 - r], [x1 - r, y1], [x0 + r, y1], [x0, y1 - r], [x0, y0 + r],
  ];
}

export function generateEnemyTextures(scene: Phaser.Scene): void {
  // fuzz — tangled knot, 10 px
  scribble(scene, 'en_fuzz', { w: 14, h: 14, seed: 11, outline: (cx, cy) => ellipse(cx, cy, 5, 5, 10), eyes: [[4, 6], [8, 6]], passes: 3 });

  // buzzer — scribble fly with two wing loops, 12 px
  scribble(scene, 'en_buzzer', {
    w: 18, h: 14, seed: 23,
    outline: (cx, cy) => ellipse(cx, cy + 2, 5, 4, 12),
    eyes: [[6, 8], [10, 8]],
    extra: (ctx, f, ox) => {
      ctx.globalAlpha = 0.7;
      const flap = f === 1 ? -1 : 0;
      for (const s of [-1, 1]) {
        const wx = ox + 9 + s * 5;
        for (const [x, y] of ellipse(wx, 4 + flap, 3, 2, 8)) ctx.fillStyle = lilac, ctx.fillRect(x, y, 1, 1);
      }
      ctx.globalAlpha = 1;
    },
  });

  // crinkle — tape-snake head + segments (segments have no eyes)
  scribble(scene, 'en_crinkle', { w: 14, h: 14, seed: 37, outline: () => roundBox(2, 2, 11, 11, 3), eyes: [[4, 6], [8, 6]] });
  scribble(scene, 'en_crinkle_seg', {
    w: 14, h: 14, seed: 41, outline: () => roundBox(3, 3, 10, 10, 2), eyes: [],
    extra: (ctx, f, ox) => {
      // the shiny tape stripe
      ctx.fillStyle = hex(P.smoke);
      ctx.fillRect(ox + 5, 6 + (f === 1 ? 1 : 0), 4, 1);
    },
  });

  // hisser — small portable radio with a speaker that brightens before it fires
  scribble(scene, 'en_hisser', {
    w: 20, h: 18, seed: 53, fill: P.velvet,
    outline: () => roundBox(2, 5, 17, 16, 2),
    eyes: [[5, 8], [12, 8]],
    extra: (ctx, f, ox) => {
      pixelLine(ctx, ox + 14, 5, ox + 17, 1, lilac); // antenna
      ctx.fillStyle = f === 4 ? hex(P.telegraphCoral) : hex(P.smoke);
      pixelCircle(ctx, ox + 10, 13, 2, ctx.fillStyle as string);
    },
  });

  // damper — foam cloud with nubs, 30×20
  scribble(scene, 'en_damper', {
    w: 34, h: 24, seed: 67,
    outline: (cx, cy) => {
      const pts: [number, number][] = [];
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const bump = 1 + 0.18 * Math.sin(a * 5);
        pts.push([Math.round(cx + Math.cos(a) * 14 * bump), Math.round(cy + Math.sin(a) * 8 * bump)]);
      }
      return pts;
    },
    eyes: [[12, 10], [20, 10]],
    extra: (ctx, f, ox) => {
      // nubs underneath (glow coral when about to fire)
      ctx.fillStyle = f === 4 ? hex(P.telegraphCoral) : hex(P.smoke);
      for (const x of [9, 16, 23]) ctx.fillRect(ox + x, 19, 2, 2);
    },
  });

  // feedback — ring with circling dots, 20 px
  scribble(scene, 'en_feedback', {
    w: 24, h: 24, seed: 79, fill: P.midnight,
    outline: (cx, cy) => ellipse(cx, cy, 9, 9, 16),
    eyes: [[9, 11], [14, 11]],
    extra: (ctx, f, ox) => {
      ctx.fillStyle = f === 4 ? hex(P.telegraphCoral) : lilac;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + f * 0.5;
        ctx.fillRect(Math.round(ox + 12 + Math.cos(a) * 11) - 1, Math.round(12 + Math.sin(a) * 11) - 1, 2, 2);
      }
    },
  });

  // wide eye — heavy eyelid, 28 px; alert frame = lids open
  framedTexture(scene, 'en_wide_eye', 32, 32, 5, (ctx, f, ox) => {
    const calm = f === 3;
    const open = f === 4;
    const rnd = artRng(91 + f);
    ctx.fillStyle = hex(P.velvet);
    pixelCircle(ctx, ox + 16, 16, 13, hex(P.velvet));
    // eyeball
    pixelCircle(ctx, ox + 16, 17, 9, hex(P.cream));
    ctx.fillStyle = ink;
    if (!calm) pixelCircle(ctx, ox + 16, 18, open ? 4 : 3, ink);
    // eyelid covers the top (less when open, fully closed when calm)
    const lid = calm ? 18 : open ? 9 : 14;
    ctx.fillStyle = hex(P.velvet);
    ctx.fillRect(ox + 5, 4, 23, lid);
    const base = ellipse(16, 16, 13, 13, 18);
    for (let i = 0; i < base.length; i++) {
      const j = () => (calm ? 0 : Math.round(rnd() * 2 - 1));
      const [x0, y0] = base[i];
      const [x1, y1] = base[(i + 1) % base.length];
      pixelLine(ctx, ox + x0 + j(), y0 + j(), ox + x1 + j(), y1 + j(), lilac);
    }
    // lid edge + lashes
    pixelLine(ctx, ox + 6, 4 + lid, ox + 26, 4 + lid, lilac);
    if (!calm) for (const x of [9, 14, 19, 24]) ctx.fillRect(ox + x, 5 + lid, 1, 2);
  });

  // wishling — shy scribble creature hugging a golden wish star (gold is allowed: it IS a star)
  scribble(scene, 'en_wishling', {
    w: 22, h: 22, seed: 103,
    outline: (cx, cy) => ellipse(cx, cy + 1, 8, 8, 14),
    eyes: [[7, 7], [13, 7]],
    extra: (ctx, _f, ox) => {
      ctx.fillStyle = hex(P.starGold);
      starPath(ctx, ox + 11, 14, 8, 5, 2.2);
      ctx.fill();
      ctx.fillStyle = hex(P.starWhite);
      ctx.fillRect(ox + 11, 13, 1, 2);
      // little arms hugging the star
      ctx.fillStyle = lilac;
      ctx.fillRect(ox + 5, 13, 3, 1);
      ctx.fillRect(ox + 15, 13, 3, 1);
    },
  });
}

/** Reception cone (lampAmber, very faint): apex at the bottom centre, ±16°, 240 px. */
export function generateConeTexture(scene: Phaser.Scene): void {
  const len = 240;
  const half = Phaser.Math.DegToRad(16);
  const w = Math.ceil(Math.tan(half) * len) * 2 + 2;
  canvasTexture(scene, 'listen_cone', w, len, (ctx) => {
    const cx = w / 2;
    ctx.fillStyle = 'rgba(246,178,107,0.10)';
    ctx.beginPath();
    ctx.moveTo(cx, len);
    ctx.lineTo(cx - Math.tan(half) * len, 0);
    ctx.lineTo(cx + Math.tan(half) * len, 0);
    ctx.closePath();
    ctx.fill();
    // dotted edges
    ctx.fillStyle = 'rgba(246,178,107,0.35)';
    for (let y = 0; y < len; y += 6) {
      const dx = Math.tan(half) * (len - y);
      ctx.fillRect(Math.round(cx - dx), y, 1, 2);
      ctx.fillRect(Math.round(cx + dx) - 1, y, 1, 2);
    }
  });
  // round reception area (64 px radius) around the ship
  canvasTexture(scene, 'listen_area', 130, 130, (ctx) => {
    ctx.fillStyle = 'rgba(246,178,107,0.35)';
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      ctx.fillRect(Math.round(65 + Math.cos(a) * 64), Math.round(65 + Math.sin(a) * 64), 1, 1);
    }
  });
}

const LETTERS: Record<string, string[]> = {
  W: ['x...x', 'x...x', 'x...x', 'x.x.x', 'x.x.x', 'xx.xx', 'x...x'],
  C: ['.xxx.', 'x...x', 'x....', 'x....', 'x....', 'x...x', '.xxx.'],
  E: ['xxxxx', 'x....', 'x....', 'xxxx.', 'x....', 'x....', 'xxxxx'],
  B: ['xxxx.', 'x...x', 'x...x', 'xxxx.', 'x...x', 'x...x', 'xxxx.'],
  O: ['.xxx.', 'x...x', 'x...x', 'x...x', 'x...x', 'x...x', '.xxx.'],
};

/** Badges 16×16 (peach square, ink rim, cream letter) + the watermark letters for mixtape labels. */
export function generateBadgeTextures(scene: Phaser.Scene): void {
  for (const [L, rows] of Object.entries(LETTERS)) {
    canvasTexture(scene, `badge_${L}`, 16, 16, (ctx) => {
      ctx.fillStyle = ink;
      ctx.fillRect(1, 0, 14, 16);
      ctx.fillRect(0, 1, 16, 14);
      ctx.fillStyle = hex(P.peach);
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillStyle = 'rgba(251,240,218,0.35)';
      ctx.fillRect(2, 2, 12, 1);
      ctx.fillStyle = hex(P.cream);
      rows.forEach((r, y) => [...r].forEach((c, x) => c === 'x' && ctx.fillRect(5 + x, 4 + y, 1, 1)));
    });
    canvasTexture(scene, `letter_${L}`, 5, 7, (ctx) => {
      ctx.fillStyle = hex(P.cream);
      rows.forEach((r, y) => [...r].forEach((c, x) => c === 'x' && ctx.fillRect(x, y, 1, 1)));
    });
  }
  // "+1" pip for the lost badge
  pixelSprite(scene, 'pip_plus1', ['.k....kk.', 'kck..kcck', '.k....kck', '......kck', '.....kccck'], { k: ink, c: hex(P.cream) });
  // tiny tuning needle above a single badge
  canvasTexture(scene, 'tune_needle', 1, 6, (ctx) => {
    ctx.fillStyle = hex(P.seaGlass);
    ctx.fillRect(0, 0, 1, 6);
  });
}

/** 12×12 icons (♪ ▶ ★ etc. are icons because the fonts lack them). */
const ICONS: Record<string, { rows: string[]; pal: Record<string, number> }> = {
  icon_note: { rows: ['.....cccc...', '.....c..cc..', '.....c...c..', '.....c......', '.....c......', '.....c......', '.....c......', '..cccc......', '.ccccc......', '.cccc.......', '............', '............'], pal: { c: P.cream } },
  icon_play: { rows: ['............', '..c.........', '..cc........', '..ccc.......', '..cccc......', '..ccccc.....', '..cccc......', '..ccc.......', '..cc........', '..c.........', '............', '............'], pal: { c: P.cream } },
  icon_star: { rows: ['.....g......', '.....g......', '....ggg.....', 'gggggwggggg.', '.ggggggggg..', '..ggggggg...', '..ggg.ggg...', '.ggg...ggg..', '.gg.....gg..', '............', '............', '............'], pal: { g: P.starGold, w: P.starWhite } },
  icon_cup: { rows: ['..c..c..c...', '...c..c..c..', '............', '.kkkkkkkkk..', '.kcccccccckk', '.kcaaaaaack.k', '.kcaaaaaackk', '.kcccccccck.', '..kcccccck..', '...kkkkkk...', '.kkkkkkkkkk.', '............'], pal: { c: P.cream, a: P.lampAmber, k: P.ink } },
  icon_antenna: { rows: ['.....ss.....', '....s..s....', '.....ss.....', '.....ss.....', '....s.ss....', '....s..s....', '...s....s...', '...s....s...', '..s......s..', '..ssssssss..', '............', '............'], pal: { s: P.seaGlass } },
  icon_moon: { rows: ['....cccc....', '..ccc.......', '.ccc........', '.cc.........', 'ccc.........', 'ccc.........', 'ccc.........', '.cc.........', '.ccc........', '..ccc.......', '....cccc....', '............'], pal: { c: P.cream } },
  icon_postcard: { rows: ['pppppppppppp', 'pccccccccccp', 'pcccccc.kk.p', 'pcccccc.kk.p', 'pccccccc...p', 'pkkkk.ccccccp', 'pcccccccccp', 'pkkk.cccccp', 'pcccccccccp', 'pppppppppppp', '............', '............'], pal: { p: P.peach, c: P.cream, k: P.smoke } },
  icon_cassette: { rows: ['kkkkkkkkkkkk', 'kppppppppppk', 'kpccccccccpk', 'kpccccccccpk', 'kppppppppppk', 'kppkkkkkkppk', 'kpkm.kk.mkpk', 'kppkkkkkkppk', 'kppppppppppk', 'kkkkkkkkkkkk', '............', '............'], pal: { k: P.ink, p: P.peach, c: P.cream, m: P.smoke } },
  icon_check: { rows: ['............', '..........s.', '.........ss.', '........ss..', '.s.....ss...', '.ss...ss....', '..ss.ss.....', '...sss......', '....s.......', '............', '............', '............'], pal: { s: P.seaGlass } },
  icon_signal: { rows: ['............', '.........gg.', '.........gg.', '......gg.gg.', '......gg.gg.', '...gg.gg.gg.', '...gg.gg.gg.', 'gg.gg.gg.gg.', 'gg.gg.gg.gg.', '............', '............', '............'], pal: { g: P.sage } },
  icon_reel: { rows: ['...kkkkk....', '..kmmmmmk...', '.kmm.k.mmk..', '.kmkkkkkmk..', '.km.kck.mk..', '.kmkkkkkmk..', '.kmm.k.mmk..', '..kmmmmmk...', '...kkkkk....', '............', '............', '............'], pal: { k: P.ink, m: P.smoke, c: P.cream } },
  icon_dial: { rows: ['............', 'kkkkkkkkkkkk', 'k.c.c.c.c.ck', 'k..........k', 'k.....s....k', 'k.....s....k', 'kkkkkkkkkkkk', '............', '............', '............', '............', '............'], pal: { k: P.smoke, c: P.cream, s: P.seaGlass } },
  // perk icons
  icon_tube: { rows: ['....cccc....', '...c....c...', '...c.aa.c...', '...c.aa.c...', '...c.aa.c...', '...c....c...', '...cccccc...', '...mmmmmm...', '....m..m....', '....m..m....', '............', '............'], pal: { c: P.cream, a: P.lampAmber, m: P.smoke } },
  icon_hands: { rows: ['............', '..c.c.c.....', '..c.c.c.c...', '..c.c.c.c...', '..ccccccc...', '..cccccccc..', '..ccccccc.c.', '...cccccc...', '....cccc....', '....cccc....', '............', '............'], pal: { c: P.cream } },
  icon_tape: { rows: ['............', '.kkkkkkkkkk.', '.kmmmmmmmmk.', '.km.kkkk.mk.', '.kmmmmmmmmk.', '.kkkkkkkkkk.', '............', '..s......s..', '.sss....sss.', '..s......s..', '............', '............'], pal: { k: P.ink, m: P.smoke, s: P.sage } },
  icon_paper: { rows: ['....cccc....', '..cc....cc..', '.c........c.', '.c...ss...c.', 'c...s..s...c', 'c...s..s...c', '.c...ss...c.', '.c........c.', '..cc....cc..', '....cccc....', '............', '............'], pal: { c: P.cream, s: P.seaGlass } },
  icon_encore: { rows: ['......cccc..', '......c..c..', '......c..c..', '......c..c..', '..cccc.cccc.', '.ccccccccc..', '.cccc.cccc..', '............', '...a.a.a....', '............', '............', '............'], pal: { c: P.cream, a: P.lampAmber } },
  icon_aura: { rows: ['....aaaa....', '..aa....aa..', '.a........a.', '.a...ss...a.', 'a...ssss...a', 'a...ssss...a', '.a...ss...a.', '.a........a.', '..aa....aa..', '....aaaa....', '............', '............'], pal: { a: P.lampAmber, s: P.seaGlass } },
  icon_littlemoon: { rows: ['............', '...ccc......', '..cc........', '..c.........', '..c.....s...', '..cc...sss..', '...ccc..s...', '............', '............', '............', '............', '............'], pal: { c: P.cream, s: P.seaGlass } },
  icon_pause: { rows: ['............', '..cc...cc...', '..cc...cc...', '..cc...cc...', '..cc...cc...', '..cc...cc...', '..cc...cc...', '..cc...cc...', '............', '............', '............', '............'], pal: { c: P.cream } },
};

export function generateIconTextures(scene: Phaser.Scene): void {
  for (const [key, def] of Object.entries(ICONS)) {
    const pal: Record<string, string> = {};
    for (const [ch, col] of Object.entries(def.pal)) pal[ch] = hex(col);
    pixelSprite(scene, key, def.rows.map((r) => r.slice(0, 12)), pal);
  }
  // boss moon: 8 phases from new to full, 10×10
  framedTexture(scene, 'moonphase', 10, 10, 8, (ctx, f, ox) => {
    pixelCircle(ctx, ox + 4.5, 4.5, 4, hex(P.velvet));
    const k = f / 7; // 0 new … 1 full
    ctx.fillStyle = hex(P.cream);
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        const dx = x - 4.5;
        const dy = y - 4.5;
        if (dx * dx + dy * dy > 16) continue;
        // lit from the right, growing to the left
        if (k > 0 && x >= Math.round(9 * (1 - k))) ctx.fillRect(ox + x, y, 1, 1);
      }
    }
  });
  // round HUD moons (lullabies): full + empty outline
  canvasTexture(scene, 'moon_full', 10, 10, (ctx) => pixelCircle(ctx, 4.5, 4.5, 4, hex(P.cream)));
  canvasTexture(scene, 'moon_empty', 10, 10, (ctx) => {
    pixelCircle(ctx, 4.5, 4.5, 4, hex(P.smoke));
    pixelCircle(ctx, 4.5, 4.5, 3, 'rgba(0,0,0,0)');
    ctx.clearRect(2, 2, 6, 6);
    ctx.clearRect(1, 3, 8, 4);
    ctx.clearRect(3, 1, 4, 8);
  });
  canvasTexture(scene, 'little_moon', 7, 7, (ctx) => {
    pixelCircle(ctx, 3, 3, 3, hex(P.cream));
    ctx.fillStyle = hex(P.smoke);
    ctx.fillRect(3, 2, 1, 1);
  });
}

/**
 * Panel 9-slice source (16×16, slices of 4): velvet 90 % fill, 1 px inner smoke border,
 * 1 px outer ink border, notched 2 px corners and 1 % paper speckles.
 */
export function generatePanelTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, 'panel', 16, 16, (ctx) => {
    ctx.fillStyle = ink;
    ctx.fillRect(2, 0, 12, 16);
    ctx.fillRect(0, 2, 16, 12);
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = hex(P.smoke);
    ctx.fillRect(2, 1, 12, 14);
    ctx.fillRect(1, 2, 14, 12);
    ctx.fillStyle = 'rgba(67,48,107,0.95)';
    ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = 'rgba(251,240,218,0.06)';
    ctx.fillRect(5, 6, 1, 1);
    ctx.fillRect(10, 9, 1, 1);
  });
  // postcard (listener mail) 96×128: cream with peach border
  canvasTexture(scene, 'postcard', 96, 128, (ctx) => {
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, 96, 128);
    ctx.fillStyle = hex(P.peach);
    ctx.fillRect(1, 1, 94, 126);
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(4, 4, 88, 120);
    // stamp with a star postmark
    ctx.fillStyle = hex(P.peach);
    ctx.fillRect(70, 8, 18, 20);
    ctx.fillStyle = hex(P.cream);
    for (let x = 70; x < 88; x += 3) {
      ctx.fillRect(x, 8, 1, 1);
      ctx.fillRect(x, 27, 1, 1);
    }
    ctx.strokeStyle = 'rgba(124,110,158,0.6)';
    ctx.beginPath();
    ctx.arc(72, 22, 7, 0, Math.PI * 2);
    ctx.stroke();
    // address lines
    ctx.fillStyle = 'rgba(124,110,158,0.35)';
    for (let y = 92; y < 118; y += 8) ctx.fillRect(48, y, 40, 1);
    ctx.fillRect(46, 36, 1, 82);
  });
  // 4×4 Bayer dither tile in ink (veils behind overlays; 50 % coverage, alpha set by the user)
  canvasTexture(scene, 'dither_ink', 4, 4, (ctx) => {
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    ctx.fillStyle = ink;
    for (let i = 0; i < 16; i++) if (bayer[i] < 12) ctx.fillRect(i % 4, Math.floor(i / 4), 1, 1);
  });
  // constellation nodes: dim 2 px smoke dot, lit 3×3 gold
  canvasTexture(scene, 'node_dim', 2, 2, (ctx) => {
    ctx.fillStyle = hex(P.smoke);
    ctx.fillRect(0, 0, 2, 2);
  });
  canvasTexture(scene, 'node_lit', 3, 3, (ctx) => {
    ctx.fillStyle = hex(P.starGold);
    ctx.fillRect(0, 0, 3, 3);
    ctx.fillStyle = hex(P.starWhite);
    ctx.fillRect(1, 1, 1, 1);
  });
  // lane marker pixel (tinted rectangles are used, this is for particles)
  canvasTexture(scene, 'px_cream', 1, 1, (ctx) => {
    ctx.fillStyle = hex(P.cream);
    ctx.fillRect(0, 0, 1, 1);
  });
}

export function generateGameTextures(scene: Phaser.Scene): void {
  generateEnemyTextures(scene);
  generateConeTexture(scene);
  generateBadgeTextures(scene);
  generateIconTextures(scene);
  generatePanelTextures(scene);
}

/**
 * Boss scribble overlay: tangled lilac strokes over the body (alpha = remaining HP, so the boss
 * gets sharper the calmer it becomes). `shape` limits strokes to an ellipse of w×h.
 */
export function scribbleOverlay(scene: Phaser.Scene, key: string, w: number, h: number, seed: number, density = 1): void {
  canvasTexture(scene, key, w, h, (ctx) => {
    const rnd = artRng(seed);
    const n = Math.round(((w * h) / 90) * density);
    ctx.globalAlpha = 0.75;
    let x = w / 2;
    let y = h / 2;
    for (let i = 0; i < n; i++) {
      const nx = Phaser.Math.Clamp(x + (rnd() - 0.5) * w * 0.35, 2, w - 3);
      const ny = Phaser.Math.Clamp(y + (rnd() - 0.5) * h * 0.35, 2, h - 3);
      const dx = (nx - w / 2) / (w / 2);
      const dy = (ny - h / 2) / (h / 2);
      if (dx * dx + dy * dy <= 0.9) {
        pixelLine(ctx, x, y, nx, ny, lilac);
        x = nx;
        y = ny;
      } else {
        x = w / 2 + (rnd() - 0.5) * w * 0.4;
        y = h / 2 + (rnd() - 0.5) * h * 0.4;
      }
    }
    ctx.globalAlpha = 1;
  });
}
