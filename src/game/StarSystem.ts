import Phaser from 'phaser';
import { DEPTH, GAME_W, LIMITS } from '../config';
import { TUNING } from '../tuning';
import { reducedMotion } from '../core/settings';
import type { SkyMap } from './SkyMap';

export type StarKind = 'dust' | 'star' | 'wish' | 'shooting';

export interface StarPickup {
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image | null;
  kind: StarKind;
  value: number;
  vx: number;
  vy: number;
  /** Age (s). */
  t: number;
  x0: number;
  swayPhase: number;
  /** Captured by the magnet (keeps flying to the ship). */
  magnet: boolean;
  /** Auto-collected (boss star rain, encore). */
  auto: boolean;
  /** Constellation node this wish star lights (−1 = none). */
  node: number;
  alive: boolean;
}

export interface CollectInfo {
  kind: StarKind;
  /** Raw value (stardust 1, star 5, wish 10, merged values add up). */
  value: number;
  x: number;
  y: number;
  node: number;
  /** Harmony chain after this pickup and the multiplier it grants. */
  chain: number;
  mult: number;
}

export interface ShipView {
  x: number;
  y: number;
  alive: boolean;
  /** Listening (focus) or quiet hands: the reception cone is open. */
  coneOpen: boolean;
}

/**
 * Stars rise home (DESIGN.md §5): they burst out, slow down in 0.5 s, then rise with a gentle sway.
 * Bullets fall, stars rise — to get them you fly *under* them, toward the Static. Uncaught stars are
 * pinned to the sky map after 8 s (or above y 32). Collection: small magnet always; the reception
 * cone while listening or after "quiet hands". Each pickup extends the harmony chain.
 */
export class StarSystem {
  readonly list: StarPickup[] = [];
  private scene: Phaser.Scene;
  private sky: SkyMap;
  /** Tunables from perks (RunState getters are copied in each frame by the scene). */
  magnetRadius: number = TUNING.stars.magnetRadius;
  coneLength: number = TUNING.stars.coneLength;
  coneHalfAngle: number = TUNING.stars.coneHalfAngle;
  harmonyWindow: number = TUNING.harmony.windowSec;
  thresholds: [number, number] = [TUNING.harmony.thresholds[0], TUNING.harmony.thresholds[1]];
  /** Shooting star speed multiplier (constellation sense: 0.7). */
  shootingSlow = 1;

  chain = 0;
  private chainTimer = 0;
  private decayTimer = 0;
  onCollect: ((info: CollectInfo) => void) | null = null;
  onChainChanged: ((chain: number, mult: number) => void) | null = null;
  /** A missed shooting star (node 4 lost) or a wish star pinned. */
  onMissed: ((kind: StarKind) => void) | null = null;

  constructor(scene: Phaser.Scene, sky: SkyMap) {
    this.scene = scene;
    this.sky = sky;
  }

  get mult(): number {
    const [a, b] = this.thresholds;
    if (this.chain >= b) return TUNING.harmony.multipliers[1];
    if (this.chain >= a) return TUNING.harmony.multipliers[0];
    return 1;
  }

  private get countOnScreen(): number {
    let c = 0;
    for (const s of this.list) if (s.alive) c++;
    return c;
  }

  /**
   * Releases stars from a calmed thing: `dust` × stardust (1), `stars` × star (5), `wish` × wish star.
   * Above MAX_STARS new value merges into the nearest existing star instead of adding clutter.
   */
  release(x: number, y: number, dust: number, stars = 0, wish = 0, auto = false, node = -1): void {
    for (let i = 0; i < wish; i++) {
      const w = this.spawn('wish', x, y, TUNING.stars.values.wish, auto, true);
      if (w) w.node = node;
    }
    for (let i = 0; i < stars; i++) this.spawn('star', x, y, TUNING.stars.values.star, auto);
    for (let i = 0; i < dust; i++) this.spawn('dust', x, y, TUNING.stars.values.stardust, auto);
  }

  private spawn(kind: StarKind, x: number, y: number, value: number, auto: boolean, force = false): StarPickup | null {
    if (!force && this.countOnScreen >= LIMITS.MAX_STARS) {
      // merge into the nearest star (grows to a big star when it passes 5)
      let best: StarPickup | null = null;
      let bd = 1e9;
      for (const s of this.list) {
        if (!s.alive || s.kind === 'wish' || s.kind === 'shooting') continue;
        const d = (s.img.x - x) ** 2 + (s.img.y - y) ** 2;
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      if (best) {
        best.value += value;
        if (best.kind === 'dust' && best.value >= 5) {
          best.kind = 'star';
          best.img.setTexture('star', 0);
        }
        if (auto) best.auto = true;
      }
      return null;
    }
    const tex = kind === 'wish' ? 'wishstar' : kind === 'star' ? 'star' : 'stardust';
    const img = this.scene.add.image(x, y, tex, 0).setDepth(DEPTH.PICKUP + (kind === 'wish' ? 2 : 1));
    const glowKey = kind === 'wish' ? 'glow32_gold' : 'glow16';
    const glow = this.scene.add.image(x, y, glowKey).setDepth(DEPTH.PICKUP).setBlendMode(Phaser.BlendModes.ADD).setAlpha(kind === 'dust' ? 0.35 : 0.5);
    const a = Math.random() * Math.PI * 2;
    const sp = TUNING.stars.burstMin + Math.random() * (TUNING.stars.burstMax - TUNING.stars.burstMin);
    const s: StarPickup = { img, glow, kind, value, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, x0: x, swayPhase: Math.random() * Math.PI * 2, magnet: false, auto, node: -1, alive: true };
    this.list.push(s);
    return s;
  }

  /** Boss star rain / encore: stars that fly to the ship by themselves. */
  rain(x: number, y: number, stars: number, value: number = TUNING.stars.values.star): void {
    for (let i = 0; i < stars; i++) {
      const s = this.spawn('star', x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 30, value, true, true);
      if (s) s.t = -i * 0.08; // a gentle stream, not a burst
    }
  }

  /** Converts a single bullet into stardust (no burst, starts rising immediately). */
  dustAt(x: number, y: number): void {
    const s = this.spawn('dust', x, y, TUNING.stars.values.stardust, false);
    if (s) {
      s.vx *= 0.3;
      s.vy *= 0.3;
    }
  }

  /** The shooting star: crosses the upper 45 % in 2.5 s (cozy 3.5 s); must be touched. */
  shootingStar(fromLeft: boolean, y: number, crossSec: number, node = 3): void {
    const x = fromLeft ? -10 : GAME_W + 10;
    const img = this.scene.add.image(x, y, 'wishstar').setDepth(DEPTH.PICKUP + 3);
    const glow = this.scene.add.image(x, y, 'glow32_gold').setDepth(DEPTH.PICKUP).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6);
    const speed = (GAME_W + 20) / (crossSec / this.shootingSlow);
    this.list.push({ img, glow, kind: 'shooting', value: TUNING.stars.values.wish, vx: fromLeft ? speed : -speed, vy: 12, t: 0, x0: x, swayPhase: 0, magnet: false, auto: false, node, alive: true });
  }

  update(dt: number, ship: ShipView): void {
    const rm = reducedMotion();
    const T = TUNING.stars;
    // harmony chain: window, then silent decay of 5 per 0.5 s
    if (this.chain > 0) {
      if (this.chainTimer > 0) this.chainTimer -= dt;
      else {
        this.decayTimer += dt;
        while (this.decayTimer >= 0.5 && this.chain > 0) {
          this.decayTimer -= 0.5;
          this.chain = Math.max(0, this.chain - TUNING.harmony.decayPerHalfSec);
          this.onChainChanged?.(this.chain, this.mult);
        }
      }
    }
    const tanHalf = Math.tan(Phaser.Math.DegToRad(this.coneHalfAngle));
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      if (!s.alive) {
        this.list.splice(i, 1);
        continue;
      }
      s.t += dt;
      if (s.t < 0) {
        s.img.setVisible(false);
        s.glow?.setVisible(false);
        continue;
      }
      s.img.setVisible(true);
      s.glow?.setVisible(true);
      const img = s.img;
      const dx = ship.x - img.x;
      const dy = ship.y - img.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (s.kind === 'shooting') {
        img.x += s.vx * dt;
        img.y += s.vy * dt;
        img.rotation += dt * 3;
        if (ship.alive && dist <= T.shootingStarRadius + 3) {
          this.collect(s);
          continue;
        }
        if (img.x < -20 || img.x > GAME_W + 20) {
          this.sky.pin(Phaser.Math.Clamp(img.x, 4, GAME_W - 4), img.y, true);
          this.onMissed?.('shooting');
          this.kill(s);
          continue;
        }
        s.glow?.setPosition(img.x, img.y);
        continue;
      }

      let pulled = false;
      if (ship.alive) {
        if (s.auto) {
          const pull = 300 + Math.min(s.t, 2) * 120;
          img.x += (dx / dist) * pull * dt;
          img.y += (dy / dist) * pull * dt;
          pulled = true;
        } else if (s.magnet || (s.t > 0.2 && dist <= this.magnetRadius)) {
          s.magnet = true;
          img.x += (dx / dist) * T.magnetPull * dt;
          img.y += (dy / dist) * T.magnetPull * dt;
          pulled = true;
        } else if (ship.coneOpen && s.t > 0.2) {
          const up = img.y < ship.y; // the cone opens upward
          const inCone = up && ship.y - img.y <= this.coneLength && Math.abs(img.x - ship.x) <= tanHalf * (ship.y - img.y) + 2;
          if (inCone || dist <= T.coneRadius) {
            img.x += (dx / dist) * T.conePull * dt;
            img.y += (dy / dist) * T.conePull * dt;
            pulled = true;
          }
        }
      }
      if (!pulled) {
        if (s.t < T.burstTime) {
          // burst, decelerating to 0 in 0.5 s
          const k = Math.max(0, 1 - s.t / T.burstTime);
          img.x += s.vx * k * dt;
          img.y += s.vy * k * dt;
          s.x0 = img.x;
        } else {
          const rise = s.kind === 'wish' ? T.rise.wish : s.kind === 'star' ? T.rise.star : T.rise.stardust;
          img.y -= rise * dt;
          const sway = rm ? 0 : Math.sin((s.t - T.burstTime) * Math.PI * 2 * T.swayHz + s.swayPhase) * T.swayPx;
          img.x = s.x0 + sway;
        }
      } else {
        s.x0 = img.x;
      }
      if (s.kind === 'star' && !rm) img.setFrame(Math.floor(s.t * 2 + s.swayPhase) % 2);
      if (s.glow) {
        const breathe = rm ? 0 : 0.06 * Math.sin(s.t * Math.PI);
        s.glow.setPosition(img.x, img.y).setAlpha((s.kind === 'dust' ? 0.3 : 0.5) + breathe);
      }
      if (ship.alive && dist <= T.pickupRadius + 2) {
        this.collect(s);
        continue;
      }
      // pin uncaught stars (auto stars never pin)
      if (!s.auto && !pulled && (s.t > T.pinAfter || img.y < T.pinAboveY)) {
        this.sky.pin(img.x, img.y, s.kind === 'wish');
        if (s.kind === 'wish') this.onMissed?.('wish');
        this.kill(s);
      }
    }
  }

  private collect(s: StarPickup): void {
    this.chain++;
    this.chainTimer = this.harmonyWindow;
    this.decayTimer = 0;
    this.sky.onFreed?.();
    this.onCollect?.({ kind: s.kind, value: s.value, x: s.img.x, y: s.img.y, node: s.node, chain: this.chain, mult: this.mult });
    this.onChainChanged?.(this.chain, this.mult);
    this.kill(s);
  }

  /** Auto-collects everything on screen (finale "nodding off"). */
  collectAll(): void {
    for (const s of this.list) if (s.alive) s.auto = true;
  }

  kill(s: StarPickup): void {
    if (!s.alive) return;
    s.alive = false;
    s.img.destroy();
    s.glow?.destroy();
  }

  /** Stage end: everything still floating is pinned. */
  pinAll(): void {
    for (const s of this.list) if (s.alive) {
      this.sky.pin(s.img.x, s.img.y, s.kind === 'wish');
      this.kill(s);
    }
  }

  clear(): void {
    for (const s of this.list) this.kill(s);
    this.list.length = 0;
  }
}
