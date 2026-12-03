import Phaser from 'phaser';
import type { Boss, BossDef } from '../../game/Boss';
import { PALETTE, hex, textStyle } from '../../theme/theme';
import { canvasTexture } from '../../gfx/pixelart';
import { scribbleOverlay } from '../../gfx/gameTextures';
import { DEPTH, LIMITS } from '../../config';
import { tr } from '../../core/i18n';
import { reducedMotion } from '../../core/settings';

const P = PALETTE;
const LANES = Array.from({ length: 7 }, (_, i) => 36 + 48 * i);

/** Picks `n` lanes, never three neighbours in a row. */
function pickLanes(n: number): number[] {
  for (let guard = 0; guard < 50; guard++) {
    const idx = Phaser.Utils.Array.Shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, n).sort((a, b) => a - b);
    let ok = true;
    for (let i = 2; i < idx.length; i++) if (idx[i] - idx[i - 2] === 2) ok = false;
    if (ok) return idx;
  }
  return [0, 3, 6].slice(0, n);
}

/** Neon rain: lanes marked 1.0 s (24 px, coral 15 %), then a column of 3 orbs (spacing 20, 90 px/s). */
function* neonRain(b: Boss, lanes: number, every: number) {
  for (const i of pickLanes(lanes)) b.lane(LANES[i], 24, () => b.bullets.laneColumn(LANES[i], 3, 20, 90, 'orb', 40));
  yield every;
}

/**
 * A1 boss "Durchgehend geöffnet / Open All Night" (DESIGN.md §8): a tired crescent moon made of
 * neon tubes. 7000 HP, 112×80. The neon flickers at most 1 Hz between alpha 0.8 and 1.0.
 */
export const OPEN_ALL_NIGHT: BossDef = {
  id: 'open_all_night',
  name: { de: 'Durchgehend geöffnet', en: 'Open All Night' },
  mid: false,
  hp: 7000,
  texture: 'boss_neon',
  scribble: 'boss_neon_scribble',
  radius: 34,
  home: { x: 180, y: 96 },
  constellation: 'crescent',
  makeTextures(scene: Phaser.Scene) {
    canvasTexture(scene, 'boss_neon', 116, 84, (ctx) => {
      // crescent of neon tubes: outer arc + inner arc, lilac tube with cream core
      const tube = (r: number, a0: number, a1: number, cx: number, cy: number) => {
        for (const [w, col] of [[4, hex(P.ink)], [3, hex(P.staticLilac)], [1, hex(P.cream)]] as [number, string][]) {
          ctx.strokeStyle = col;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.arc(cx, cy, r, a0, a1);
          ctx.stroke();
        }
      };
      tube(38, Math.PI * 0.62, Math.PI * 2.38, 58, 42);
      tube(30, Math.PI * 0.85, Math.PI * 2.15, 70, 36);
      // tired eye on the crescent
      ctx.fillStyle = hex(P.cream);
      ctx.fillRect(34, 40, 10, 2);
      ctx.fillStyle = hex(P.ink);
      ctx.fillRect(36, 42, 6, 1);
      // horns
      ctx.fillStyle = hex(P.staticLilac);
      ctx.fillRect(16, 60, 4, 4);
      ctx.fillRect(96, 60, 4, 4);
    });
    scribbleOverlay(scene, 'boss_neon_scribble', 116, 84, 307, 1.3);
    canvasTexture(scene, 'neon_sign', 52, 18, (ctx) => {
      ctx.fillStyle = hex(P.ink);
      ctx.fillRect(0, 0, 52, 18);
      ctx.strokeStyle = hex(P.staticLilac);
      ctx.strokeRect(1.5, 1.5, 49, 15);
    });
  },
  setup(b) {
    const sign = b.part(b.scene.add.image(b.x + 18, b.y + 24, 'neon_sign').setDepth(DEPTH.BOSS + 1));
    const label = b.part(
      b.scene.add.text(b.x + 18, b.y + 24, tr({ de: 'OFFEN', en: 'OPEN' }), textStyle('body', { color: hex(P.staticLilac) })).setOrigin(0.5).setDepth(DEPTH.BOSS + 1),
    );
    b.mem.flicker = 0;
    (b as Boss & { sign?: Phaser.GameObjects.Image; label?: Phaser.GameObjects.Text }).sign = sign;
    (b as Boss & { label?: Phaser.GameObjects.Text }).label = label;
  },
  animate(b, dt) {
    const bb = b as Boss & { sign?: Phaser.GameObjects.Image; label?: Phaser.GameObjects.Text };
    bb.sign?.setPosition(b.x + 18, b.y + 26);
    bb.label?.setPosition(b.x + 18, b.y + 26);
    if (!b.calmed && !reducedMotion()) {
      // neon flicker ≤ 1 Hz, alpha 0.8–1.0
      b.mem.flicker += dt;
      const a = 0.9 + 0.1 * Math.sin(b.mem.flicker * Math.PI * 2 * 0.8);
      b.body.setAlpha(a);
    }
  },
  phases: [
    { threads: [(b) => neonRain(b, 3, 2.0)] },
    {
      threads: [
        function* (b) {
          // flicker rings, alternating horns
          const horn = (b.mem.horn = ((b.mem.horn ?? 0) + 1) % 2) === 0 ? b.at(-40, 20) : b.at(40, 20);
          yield* b.telegraph(horn, 800, 1.2);
          b.ring(horn, 16, 70, 'orb', 3, b.aim(horn));
          yield 1.0;
        },
      ],
    },
    {
      threads: [
        (b) => neonRain(b, 2, 2.0),
        function* (b) {
          yield 0.8;
          const tubeEnd = b.at(Math.random() < 0.5 ? -40 : 40, 20);
          yield* b.telegraph(tubeEnd, 800, 1.2);
          // nothing aimed fires from closer than 110 px (DESIGN.md §11): the volley is skipped
          if (Phaser.Math.Distance.BetweenPoints(tubeEnd, b.player) >= LIMITS.MIN_FIRE_DISTANCE) b.fan(tubeEnd, 3, 15, 95, 'petal');
          yield 0.8;
        },
      ],
    },
  ],
  onCalm(b) {
    const bb = b as Boss & { label?: Phaser.GameObjects.Text };
    // the sign turns to a warm "Closed"
    bb.label?.setText(tr({ de: 'ZU', en: 'CLOSED' })).setColor(hex(P.lampAmber));
    b.body.setAlpha(1);
    if (b.overlay) b.scene.tweens.add({ targets: b.overlay, alpha: 0, duration: 1500 });
    if (!reducedMotion()) {
      b.scene.tweens.add({ targets: b.body, scaleY: 0.92, duration: 600, yoyo: true, ease: 'Sine.easeInOut' });
      b.scene.tweens.add({ targets: [b.body, ...b.parts], alpha: 0, scale: 0.35, y: '-=70', duration: 3800, delay: 2000, ease: 'Sine.easeIn' });
    } else {
      b.scene.tweens.add({ targets: [b.body, ...b.parts], alpha: 0, duration: 300, delay: 5000 });
    }
    return 6;
  },
};
