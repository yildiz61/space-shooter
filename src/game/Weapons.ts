import Phaser from 'phaser';
import { DEPTH, GAME_H, GAME_W, LIMITS } from '../config';
import { Pool } from '../core/pool';
import { WEAPONS } from '../data/weapons';
import type { WeaponDef } from '../data/types';
import { audio } from '../audio/AudioDirector';
import { reducedMotion } from '../core/settings';

export type ShotKind = 'straight' | 'wave' | 'homing' | 'pulse';

export interface Shot {
  img: Phaser.GameObjects.Image;
  kind: ShotKind;
  weapon: string;
  vx: number;
  vy: number;
  /** Collision radius (pulse: half height; width via halfW). */
  r: number;
  halfW: number;
  damage: number;
  pierce: number;
  age: number;
  life: number;
  /** wave: amplitude / homing: turn rate (rad/s). */
  p0: number;
  /** wave: phase sign (+1 / −1 / 0). */
  p1: number;
  /** wave: base x. */
  p2: number;
  /** wave: distance travelled. */
  dist: number;
  /** bass L3: bullets it may still convert. */
  convert: number;
  hit: Set<number>;
  alive: boolean;
}

export interface WeaponContext {
  weapon: string;
  level: 1 | 2 | 3;
  damageMul: number;
  fireRateMul: number;
  listening: boolean;
  /** 0 = off, else every n-th volley adds a homing encore note. */
  encoreEvery: number;
}

export interface Homable {
  x: number;
  y: number;
}

/**
 * The Nachtlicht's six voices (DESIGN.md §6). Shots are amber/cream at 75 % alpha, elongated, never
 * outlined, and drawn *under* enemy bullets. The organ is a continuous beam that ticks 20×/s.
 */
export class WeaponSystem {
  readonly shots: Shot[] = [];
  private pool: Pool<Phaser.GameObjects.Image>;
  private cooldown = 0;
  private volley = 0;
  private encoreT = 0;
  readonly beam: Phaser.GameObjects.TileSprite;
  private beamGlow: Phaser.GameObjects.Image;
  /** Beam state for collision: active, x, half-width, damage per tick, tick ready this frame. */
  beamOn = false;
  beamX = 0;
  beamHalfW = 3;
  beamTop = 0;
  beamBottom = 0;
  beamTick = false;
  beamDamage = 0;
  private beamTickT = 0;
  /** Targets for homing shots, refreshed by the scene each frame. */
  targets: () => Homable[] = () => [];

  constructor(scene: Phaser.Scene) {
    this.pool = new Pool(LIMITS.MAX_PLAYER_BULLETS, () => {
      const img = scene.add.image(-50, -50, 'shot_hum').setDepth(DEPTH.PLAYER_BULLET).setAlpha(0.75);
      img.setActive(false).setVisible(false);
      return img;
    });
    this.beam = scene.add.tileSprite(0, 0, 6, 16, 'shot_organ_6').setOrigin(0.5, 1).setDepth(DEPTH.PLAYER_BULLET).setAlpha(0.75).setVisible(false);
    this.beamGlow = scene.add.image(0, 0, 'glow32').setDepth(DEPTH.PLAYER_BULLET).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.4).setVisible(false);
  }

  /** Called every frame. `firing` = trigger held / auto. Returns true if a volley (or beam tick) happened. */
  update(dtMs: number, firing: boolean, x: number, y: number, ctx: WeaponContext): boolean {
    const def = WEAPONS[ctx.weapon] ?? WEAPONS.hum;
    const L = def.levels[ctx.level - 1];
    this.beamTick = false;
    if (def.pattern === 'beam') {
      this.updateBeam(dtMs, firing, x, y, def, ctx);
      this.cooldown = 0;
      return this.beamTick;
    }
    this.hideBeam();
    this.cooldown -= dtMs;
    if (!firing || this.cooldown > 0) return false;
    // listening fires at half rate (§5); the chorus instead keeps its rate and closes its fan (§6)
    const rate = ctx.fireRateMul * (ctx.listening && def.pattern !== 'spread' ? 0.5 : 1);
    this.cooldown += L.cooldown / Math.max(0.2, rate);
    if (this.cooldown < 0) this.cooldown = 0;
    this.volley++;
    const dmg = L.damage * ctx.damageMul;
    const tex = def.texture;
    switch (def.pattern) {
      case 'twin':
        for (let i = 0; i < L.count; i++) this.spawn(tex, x + (i - (L.count - 1) / 2) * L.spread, y - 8, 'straight', def.id, { vy: -L.speed, damage: dmg, r: 3, life: 1.8 });
        break;
      case 'wave': {
        // 2 / 3 / 5 notes on opposing sine paths (amplitude 16 / 30, wavelength 96 px)
        const notes: { sign: number; amp: number }[] = [
          { sign: 1, amp: L.spread },
          { sign: -1, amp: L.spread },
        ];
        if (L.count >= 3) notes.push({ sign: 0, amp: 0 });
        if (L.count >= 5) notes.push({ sign: 1, amp: L.amp2 ?? 30 }, { sign: -1, amp: L.amp2 ?? 30 });
        for (const n of notes) this.spawn(tex, x, y - 8, 'wave', def.id, { vy: -L.speed, damage: dmg, r: 4, life: 1.8, p0: n.amp, p1: n.sign, p2: x });
        break;
      }
      case 'spread': {
        // listening focuses the choir to a quarter of the fan, so it still reaches a boss from below
        const half = Phaser.Math.DegToRad(L.spread / 2) * (ctx.listening ? 0.25 : 1);
        for (let i = 0; i < L.count; i++) {
          const a = -Math.PI / 2 + (L.count === 1 ? 0 : -half + (2 * half * i) / (L.count - 1));
          const s = this.spawn(tex, x, y - 8, 'straight', def.id, { vx: Math.cos(a) * L.speed, vy: Math.sin(a) * L.speed, damage: dmg, r: 3, life: 1.4 });
          s?.img.setRotation(a + Math.PI / 2);
        }
        break;
      }
      case 'homing':
        for (let i = 0; i < L.count; i++) {
          const a = -Math.PI / 2 + (i - (L.count - 1) / 2) * Phaser.Math.DegToRad(L.spread);
          this.spawn(tex, x + (i - (L.count - 1) / 2) * 5, y - 6, 'homing', def.id, {
            vx: Math.cos(a) * L.speed, vy: Math.sin(a) * L.speed, damage: dmg, r: 4, life: 2.5, pierce: L.pierce, p0: Phaser.Math.DegToRad(L.turnDeg ?? 220),
          });
        }
        break;
      case 'pulse': {
        const w = L.width ?? 28;
        this.spawn(`shot_bass_${w}`, x, y - 10, 'pulse', def.id, { vy: -L.speed, damage: dmg, r: 3, halfW: w / 2, life: (L.range ?? 190) / L.speed, pierce: L.pierce, convert: L.convert ?? 0 });
        break;
      }
    }
    if (ctx.encoreEvery > 0 && this.volley % ctx.encoreEvery === 0) this.encoreNote(x, y);
    audio.sfx('shot');
    return true;
  }

  private encoreNote(x: number, y: number): void {
    this.spawn('shot_note', x, y - 10, 'homing', 'encore', { vy: -240, damage: 12, r: 4, life: 2.5, p0: Phaser.Math.DegToRad(240) });
  }

  /** Constellation help in the finale: homing cream notes (8 damage). */
  helperNote(x: number, y: number): void {
    this.spawn('shot_note', x, y, 'homing', 'helper', { vy: -200, vx: (Math.random() - 0.5) * 80, damage: 8, r: 4, life: 3, p0: Phaser.Math.DegToRad(200) });
  }

  private updateBeam(dtMs: number, firing: boolean, x: number, y: number, def: WeaponDef, ctx: WeaponContext): void {
    if (!firing) {
      this.hideBeam();
      this.encoreT = 0;
      return;
    }
    const L = def.levels[ctx.level - 1];
    const w = L.width ?? 6;
    this.beamOn = true;
    this.beamX = x;
    this.beamHalfW = w / 2;
    this.beamTop = 0;
    this.beamBottom = y - 10;
    // steady hands: +8 % damage per tick for the organ; listening: half damage per tick
    this.beamDamage = L.damage * ctx.damageMul * ctx.fireRateMul * (ctx.listening ? 0.5 : 1);
    this.beam.setTexture(`shot_organ_${w}`).setSize(w, Math.max(1, y - 10)).setPosition(x, y - 10).setVisible(true);
    if (!reducedMotion()) this.beam.tilePositionY += dtMs * 0.12;
    this.beamGlow.setPosition(x, y - 12).setVisible(true);
    this.beamTickT -= dtMs;
    if (this.beamTickT <= 0) {
      this.beamTickT += L.cooldown;
      if (this.beamTickT < 0) this.beamTickT = 0;
      this.beamTick = true;
      if (Math.floor(this.volley++ % 6) === 0) audio.sfx('shot');
    }
    if (ctx.encoreEvery > 0) {
      this.encoreT += dtMs;
      if (this.encoreT >= 2000) {
        this.encoreT = 0;
        this.encoreNote(x, y);
      }
    }
  }

  private hideBeam(): void {
    if (!this.beamOn && !this.beam.visible) return;
    this.beamOn = false;
    this.beam.setVisible(false);
    this.beamGlow.setVisible(false);
  }

  private spawn(tex: string, x: number, y: number, kind: ShotKind, weapon: string, o: Partial<Shot>): Shot | null {
    const img = this.pool.obtain();
    if (!img) return null;
    img.setTexture(tex).setPosition(x, y).setRotation(0).setAlpha(0.75);
    const s: Shot = {
      img, kind, weapon, vx: 0, vy: -400, r: 3, halfW: 0, damage: 1, pierce: 0, age: 0, life: 2, p0: 0, p1: 0, p2: x, dist: 0, convert: 0, hit: new Set(), alive: true,
      ...o,
    };
    this.shots.push(s);
    return s;
  }

  /** Moves shots (wave paths, homing) and culls them. */
  integrate(dt: number): void {
    let targets: Homable[] | null = null;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (!s.alive) {
        this.shots.splice(i, 1);
        continue;
      }
      s.age += dt;
      const img = s.img;
      if (s.kind === 'wave') {
        s.dist += Math.abs(s.vy) * dt;
        img.y += s.vy * dt;
        img.x = s.p2 + s.p1 * s.p0 * Math.sin((s.dist / 96) * Math.PI * 2);
      } else if (s.kind === 'homing') {
        if (s.age > 0.1) {
          targets ??= this.targets();
          let best: Homable | null = null;
          let bd = 1e12;
          for (const t of targets) {
            const d = (t.x - img.x) ** 2 + (t.y - img.y) ** 2;
            if (d < bd) {
              bd = d;
              best = t;
            }
          }
          if (best) {
            const sp = Math.hypot(s.vx, s.vy);
            const cur = Math.atan2(s.vy, s.vx);
            const want = Math.atan2(best.y - img.y, best.x - img.x);
            const na = cur + Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(want - cur), -s.p0 * dt, s.p0 * dt);
            s.vx = Math.cos(na) * sp;
            s.vy = Math.sin(na) * sp;
          }
        }
        img.x += s.vx * dt;
        img.y += s.vy * dt;
        img.setRotation(Math.atan2(s.vy, s.vx) + Math.PI / 2);
      } else {
        img.x += s.vx * dt;
        img.y += s.vy * dt;
        if (s.kind === 'pulse') img.setAlpha(0.75 * Math.max(0.3, 1 - s.age / s.life));
      }
      if (s.age > s.life || img.y < -20 || img.y > GAME_H + 20 || img.x < -20 || img.x > GAME_W + 20) this.kill(s);
    }
  }

  /** Shot vs circle test (pulses are wide). */
  overlaps(s: Shot, x: number, y: number, r: number): boolean {
    if (s.kind === 'pulse') return Math.abs(s.img.x - x) <= s.halfW + r && Math.abs(s.img.y - y) <= s.r + r;
    const dx = s.img.x - x;
    const dy = s.img.y - y;
    const rr = s.r + r;
    return dx * dx + dy * dy <= rr * rr;
  }

  /** Beam vs circle (only on tick frames for damage; mixtape logic uses its own timer). */
  beamOverlaps(x: number, y: number, r: number): boolean {
    return this.beamOn && Math.abs(x - this.beamX) <= this.beamHalfW + r && y <= this.beamBottom + r && y >= this.beamTop - r;
  }

  /** Registers a hit on target id; returns false if this shot already hit it. Consumes pierce. */
  registerHit(s: Shot, id: number): boolean {
    if (s.hit.has(id)) return false;
    s.hit.add(id);
    if (s.pierce > 0) s.pierce--;
    else this.kill(s);
    return true;
  }

  kill(s: Shot): void {
    if (!s.alive) return;
    s.alive = false;
    this.pool.release(s.img);
  }

  clear(): void {
    for (const s of this.shots) this.kill(s);
    this.shots.length = 0;
    this.hideBeam();
  }
}
