import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { DEPTH, GAME_H, GAME_W, LIMITS, PLAY } from '../config';
import { TUNING, stageDrop } from '../tuning';
import { Rng } from '../core/rng';
import { settings, reducedMotion } from '../core/settings';
import { bus, listen } from '../core/bus';
import { t, tr } from '../core/i18n';
import { save, type ConstellationId } from '../core/save';
import { audio } from '../audio/AudioDirector';
import { run, type Checkpoint, type MailCard } from '../game/RunState';
import { Player } from '../game/Player';
import { BulletSystem } from '../game/Bullets';
import { EnemyManager, type Enemy } from '../game/Enemies';
import { WeaponSystem } from '../game/Weapons';
import { StarSystem, type CollectInfo } from '../game/StarSystem';
import { SkyMap } from '../game/SkyMap';
import { GiftSystem } from '../game/Gifts';
import { Boss } from '../game/Boss';
import { StageDirector, type Section } from '../game/StageDirector';
import { Effects } from '../game/Effects';
import { Finale, DAWN_HANDOFF_RGB, FINALE_BOSS_ID, SNOW_STAGE_ID } from '../game/Finale';
import { Background } from '../gfx/Background';
import { PostFx } from '../gfx/postfx';
import { ENEMIES } from '../data/enemies';
import { BOSSES } from '../data/bosses';
import { STAGES } from '../data/stages';
import { CONSTELLATIONS } from '../data/constellations';
import { WEAPONS } from '../data/weapons';
import type { StageDef } from '../data/types';
import { PALETTE, hex, textStyle } from '../theme/theme';
import { showStageCard } from '../ui/StageCard';
import { showPostcard } from '../ui/Postcard';
import { showCassetteFlip } from '../ui/CassetteFlip';
import { inputDevice } from '../ui/device';

export interface GameSceneData {
  /** Start a brand-new run (resets RunState). */
  newRun?: boolean;
  /** Begin this stage fresh (beginStage + start checkpoint). */
  fresh?: boolean;
  checkpoint?: Checkpoint;
  /** Debug/test: start the new run on this stage index (used by #s<n> boot hashes). */
  stage?: number;
  /** Reach 3 mixtape start: weapon id wave | chorus | echo (DESIGN.md §9). */
  startWeapon?: string;
}

/** Mixtape hit radius: the 20×14 cassette plus its paper wings (forgiving: it crosses at 42 px/s). */
const MIXTAPE_HIT_R = 14;

type Mode = 'play' | 'mail' | 'tapeEnd' | 'stageEnd';

/**
 * The broadcast itself: one stage of the cassette. Owns every gameplay system and wires them
 * together; the HUD runs as a parallel scene and listens on the event bus.
 */
export class GameScene extends BaseScene {
  stage!: StageDef;
  player!: Player;
  bullets!: BulletSystem;
  enemies!: EnemyManager;
  weapons!: WeaponSystem;
  stars!: StarSystem;
  sky!: SkyMap;
  gifts!: GiftSystem;
  director!: StageDirector;
  effects!: Effects;
  boss: Boss | null = null;
  private bg!: Background;
  private rng!: Rng;
  private mode: Mode = 'play';
  private now = 0;
  private quietT = 0;
  /** Touch "listen" toggle (HUD button). */
  touchListen = false;
  private levelWaitT = 0;
  private hitstopT = 0;
  private lastHitstop = -1;
  private lullaby: { g: Phaser.GameObjects.Graphics; t: number; x: number; y: number; hit: Set<number>; bossHit: boolean } | null = null;
  private lullabyCooldown = 0;
  private littleMoon: Phaser.GameObjects.Image | null = null;
  private moonCharge = 0;
  private moonAngle = 0;
  private aura: Phaser.GameObjects.Image | null = null;
  private wishNodes = new Map<number, number>();
  private hudCache = new Map<string, string>();
  private clockT = 0;
  private bossHpT = 0;
  private freedCount = 0;
  private stageStarlight = 0;
  private timeScale = 1;
  private calmCountThisSec = 0;
  private calmSecT = 0;
  /** B2: holes open in the snow static where stars are pinned and the Static is calmed (§10). */
  private snowHoles = false;
  /** B2 finale (constellation helpers, nodding off, dawn); null on every other stage. */
  private finale: Finale | null = null;
  private signedOff = false;
  /** endStage arrived during the level-up wind-down: the postcard follows the mail. */
  private endAfterMail = false;
  /** Focus was lost during the postcard / cassette flip: the next stage opens with a tea break. */
  private pausePending = false;

  constructor() {
    super('Game');
  }

  create(data: GameSceneData = {}): void {
    this.initBase();
    this.inputCtl.touchSensitivity = 1;
    this.inputCtl.onAutoFireToggle = (on) => {
      // the same key turns the postcard / cassette flip and leaves Tape's End: no "Fire off" there
      // (the next stage or rewind starts a fresh controller that fires again anyway)
      if (this.mode !== 'play' && this.mode !== 'mail') return;
      audio.sfx('tune');
      // quiet feedback, only when firing stops (the ship's shots already show it is back on)
      if (!on) bus.emit('message', { text: tr({ de: 'Feuer aus', en: 'Fire off' }), ms: 2000 });
    };
    // the scene object outlives restarts: every per-stage field starts fresh here
    this.mode = 'play';
    this.boss = null;
    this.lullaby = null;
    this.wishNodes.clear();
    this.hudCache.clear();
    this.timeScale = 1;
    this.freedCount = 0;
    this.stageStarlight = 0;
    this.littleMoon = null;
    this.aura = null;
    this.now = 0;
    this.moonCharge = 0;
    this.moonAngle = 0;
    this.lullabyCooldown = 0;
    this.levelWaitT = 0;
    this.hitstopT = 0;
    this.lastHitstop = -1;
    this.quietT = 0;
    this.calmSecT = 0;
    this.calmCountThisSec = 0;
    this.clockT = 0;
    this.bossHpT = 0;
    this.touchListen = false;
    this.endAfterMail = false;
    // a pause asked for during the postcard carries over into the next stage only
    this.pausePending = this.pausePending && !!data.fresh && !data.newRun;

    if (data.newRun) {
      run.reset(settings.get('difficulty'));
      // reach 3 (§9): the chosen mixtape is already in the deck, level 1, and the first-mixtape lead is skipped
      if (data.startWeapon && data.startWeapon !== 'hum' && WEAPONS[data.startWeapon]) {
        run.weapon = data.startWeapon;
        run.weaponLevel = 1;
        run.firstMixtapeDone = true;
      }
      run.unlocks = new Set(save.data.meta.unlocks);
      if (data.stage !== undefined) run.stageIndex = Phaser.Math.Clamp(data.stage, 0, STAGES.length - 1);
      data.fresh = true;
    }
    if (data.fresh) run.beginStage(run.stageIndex);
    const checkpoint = data.checkpoint ?? 'start';
    this.stage = STAGES[run.stageIndex] ?? STAGES[0];
    // §9: the stage start is a checkpoint too, and every checkpoint is saved (a new run replaces an old slot)
    if (data.fresh) this.checkpoint('start');
    if (run.earnedUnknown) {
      // an older resume slot without the run's constellations: the stages before this one were cleared
      run.earned = STAGES.slice(0, run.stageIndex).map((s) => {
        const rec = save.data.sky.constellations[s.constellation.id as ConstellationId];
        return { id: s.constellation.id, gold: rec?.gold ?? false };
      });
      run.earnedUnknown = false;
    }
    this.rng = new Rng(0x51a6e + this.stage.index * 977 + (checkpoint === 'start' ? 0 : checkpoint === 'midboss' ? 31 : 67));

    // ---------------------------------------------------------------- systems
    const st = this.stage;
    this.bg = new Background(this, { stage: st });
    this.sky = new SkyMap(this);
    this.sky.setConstellation(st.constellation, run.constellationMask);
    this.sky.drawEarned(run.earned.map((e) => ({ def: CONSTELLATIONS[e.id as keyof typeof CONSTELLATIONS], mask: 63, gold: e.gold })));
    this.sky.onFreed = () => this.freedCount++;

    this.bullets = new BulletSystem(this);
    const diff = TUNING.difficulty[run.difficulty] ?? TUNING.difficulty.lofi;
    this.bullets.mods = {
      speedMul: diff.bulletSpeedMul * (run.softerNight ? 0.9 : 1),
      maxSpeed: run.difficulty === 'nightshift' ? 140 : LIMITS.ENEMY_BULLET_SPEED_MAX,
      countMul: run.softerNight ? 0.75 : 1,
    };
    this.bullets.onConvert = (x, y) => this.stars.dustAt(x, y);
    this.bullets.safeFrom = () => this.player;
    this.bullets.telegraphMul = diff.telegraphMul;

    this.enemies = new EnemyManager(this, this.bullets, { onCalmed: (e, bonus) => this.onEnemyCalmed(e, bonus), playerPos: () => this.player }, this.rng);
    this.enemies.stageIndex = st.index;
    this.enemies.fireRateMul = diff.fireRateMul * (run.softerNight ? 0.75 : 1);
    this.enemies.telegraphMul = diff.telegraphMul;
    this.enemies.wishlingLifeMul = run.constellationSense ? 1.5 : 1;

    this.stars = new StarSystem(this, this.sky);
    this.stars.onCollect = (info) => this.onStarCollected(info);
    this.stars.onChainChanged = (chain, mult) => this.hud('harmony:changed', { chain, mult });
    this.stars.shootingSlow = run.constellationSense ? 0.7 : 1;

    this.weapons = new WeaponSystem(this);
    this.weapons.targets = () => {
      const list: { x: number; y: number }[] = [];
      this.enemies.forEachHittable((e) => list.push(e.spr));
      if (this.boss && this.boss.alive && !this.boss.calmed) list.push(this.boss.body);
      for (const m of this.gifts.mixtapes) if (m.alive) list.push(m.spr);
      return list;
    };

    this.gifts = new GiftSystem(this, this.rng, {
      onBadge: (letter, x, y) => this.onBadge(letter, x, y),
      onTea: (x, y) => {
        run.signal = Math.min(run.maxSignal, run.signal + 1);
        audio.sfx('tea');
        this.effects.floatText(x, y - 10, t('signal_plus'), textStyle('body', { color: hex(PALETTE.sage) }));
      },
      onLostBadge: (x, y) => {
        run.restoreLevel();
        audio.sfx('badge');
        this.effects.sparkle(x, y, PALETTE.peach, 4);
      },
      onStars: (x, y, dust, stars) => this.stars.release(x, y, dust, stars),
      currentLetter: () => run.weaponLetter,
      weaponLevel: () => run.weaponLevel,
      signalFull: () => run.signal >= run.maxSignal,
    });
    this.gifts.hitsToOpen = run.mixtapeHits;
    this.gifts.firstOfRun = !run.firstMixtapeDone;

    const livery = settings.get('livery');
    const skin = livery === 'cream' && save.has('livery_cream') ? 'ship_cream' : livery === 'deep' && save.has('livery_deep') ? 'ship_deep' : 'ship';
    this.player = new Player(this, GAME_W / 2, TUNING.player.startY, skin);
    this.player.hitRadius = run.hitboxRadius;
    this.player.alwaysShowHitbox = run.rank('paper_moon') > 0;
    this.player.setConeSize(run.coneLength, run.coneHalfAngle);
    this.player.grantInvulnerability(this.now, 1500);

    this.effects = new Effects(this, { puff: 'fx_puff', spark: 'fx_spark', ring: 'fx_ring' });
    new PostFx(this);

    // ---------------------------------------------------------------- B2: snow holes + the finale
    this.snowHoles = st.id === SNOW_STAGE_ID;
    // every pinned star (caught too late, a missed shooting star, the stage-end pin) opens the
    // keys filter a little; on B2 it also opens a hole in the snow
    const pinStar = this.sky.pin.bind(this.sky);
    this.sky.pin = (x, y, big) => {
      pinStar(x, y, big);
      audio.starPinned();
      if (this.snowHoles) this.bg.punchHole(x, y);
    };
    this.signedOff = false;
    this.finale =
      st.boss === FINALE_BOSS_ID
        ? new Finale({
            scene: this,
            weapons: this.weapons,
            stars: this.stars,
            bg: this.bg,
            ship: () => this.player,
            earned: () => run.earned,
          })
        : null;

    this.director = new StageDirector(
      st,
      {
        spawn: (req) => this.trySpawn(req.enemy, req.x, req.y, req.dir),
        // in-game hints follow the device in use (§12): the last one touched, else a finger seen, a pad connected, the keyboard
        message: (text, v) => {
          const d = inputDevice(this);
          bus.emit('message', { text: tr((d === 'touch' ? v?.touch : d === 'pad' ? v?.pad : undefined) ?? text) });
        },
        tea: () => this.gifts.dropTea(this.rng.range(80, GAME_W - 80), 60),
        mixtape: () => {
          this.gifts.spawnMixtape();
          run.firstMixtapeDone = true;
        },
        doubleMixtape: () => this.gifts.spawnDouble(),
        mixtapeOnScreen: () => this.gifts.mixtapeOnScreen,
        wishling: (i) => this.spawnWishling(i),
        shootingStar: () => this.spawnShootingStar(),
        startBoss: (id, mid) => this.announceBoss(id, mid),
        section: (s) => this.onSection(s),
        hostilesLeft: () => this.enemies.anyHostile,
      },
      this.rng,
      checkpoint,
    );
    this.director.mixtapeInterval = run.mixtapeInterval;
    this.director.countMul = run.softerNight ? 0.75 : 1;

    // ---------------------------------------------------------------- HUD + audio
    // the HUD starts (or restarts) on the next step, after this create: push the full state again as
    // soon as it listens, or it keeps its defaults (signal 3/3, LV 1 …) until each value changes
    const hud = this.scene.get('Hud');
    hud.events.once(Phaser.Scenes.Events.CREATE, () => {
      if (this.scene.isActive() || this.scene.isPaused()) this.pushHud(true);
    });
    listen(this, 'hud:refresh', () => this.pushHud(true));
    if (!this.scene.isActive('Hud')) this.scene.launch('Hud');
    else hud.scene.restart();
    this.scene.bringToTop('Hud');
    audio.setMelody(st.melody.root, st.melody.scale, st.melody.degrees);
    audio.playSongById(checkpoint === 'boss' ? st.bossSong : st.song);
    audio.setIntensity(1);
    audio.setLowSignal(run.signal === 1);
    // scene events outlive restarts: the resume listener is removed again on shutdown
    const onResume = () => this.inputCtl.flush();
    this.events.on(Phaser.Scenes.Events.RESUME, onResume);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.RESUME, onResume);
      this.cleanup();
    });

    this.fadeIn(500);
    if (checkpoint === 'start') showStageCard(this, st);
    this.pushHud(true);
    (window as unknown as { __ok: string }).__ok = 'game';
  }

  private cleanup(): void {
    this.bullets?.destroy();
    this.enemies?.clear();
    this.stars?.clear();
    this.gifts?.clear();
    this.weapons?.clear();
    this.boss?.destroy();
    this.boss = null;
    this.finale?.destroy();
    this.finale = null;
  }

  // ================================================================== frame

  override update(_time: number, deltaMs: number): void {
    if (this.mode === 'mail' || this.mode === 'tapeEnd') return;
    this.inputCtl.update();
    if (this.inputCtl.consumePause()) {
      // during the postcard / cassette flip Esc just turns the card (it is its back key), but a lost
      // focus (§11 "Pause bei Fokusverlust") opens the tea break as soon as the next stage begins
      if (this.mode !== 'stageEnd') this.pausePending = true;
      else if (!this.finale && (document.hidden || !document.hasFocus())) this.pausePending = true;
    }
    // (a pause carried over from the postcard waits for the fade-in, so the new stage shows behind the cup)
    if (this.pausePending && this.mode === 'play' && !this.cameras.main.fadeEffect.isRunning) {
      this.pausePending = false;
      this.openTeaBreak();
      return;
    }
    let dt = (Math.min(deltaMs, 50) / 1000) * settings.get('gameSpeed') * this.timeScale;
    if (this.hitstopT > 0) {
      this.hitstopT -= deltaMs / 1000;
      dt = 0;
    }
    this.now += dt * 1000;
    const now = this.now;
    const input = this.inputCtl;

    // ---------------------------------------------------------------- ship
    const alive = this.player.alive && this.mode === 'play';
    const firing = alive && input.fireHeld();
    const listening = alive && (input.focusHeld() || this.touchListen);
    this.quietT = firing ? 0 : this.quietT + dt;
    const coneOpen = listening || this.quietT >= TUNING.stars.quietHandsSec;
    const organ = (WEAPONS[run.weapon]?.pattern ?? '') === 'beam';
    this.player.speedMul = organ && firing ? TUNING.player.organSlow : 1;
    this.player.update(dt, now, input, listening, coneOpen);

    this.weapons.update(dt * 1000, firing, this.player.x, this.player.y - 6, {
      weapon: run.weapon,
      level: run.weaponLevel,
      damageMul: run.damageMul,
      fireRateMul: run.fireRateMul,
      listening,
      encoreEvery: run.encoreEvery,
    });
    this.weapons.integrate(dt);

    // ---------------------------------------------------------------- world
    this.bg.update(dt);
    this.director.update(dt);
    this.bullets.update(dt);
    this.enemies.update(dt);
    this.boss?.update(dt);
    this.finale?.update(dt, this.boss);
    this.stars.magnetRadius = run.magnetRadius;
    this.stars.coneLength = run.coneLength;
    this.stars.coneHalfAngle = run.coneHalfAngle;
    this.stars.harmonyWindow = run.harmonyWindow;
    this.stars.thresholds = run.harmonyThresholds;
    this.stars.update(dt, { x: this.player.x, y: this.player.y, alive: this.player.alive, coneOpen });
    this.gifts.update(dt, this.player);
    this.sky.update(dt);
    this.updatePerks(dt);
    this.updateLullaby(dt);

    // ---------------------------------------------------------------- collisions
    this.resolveShots();
    if (alive && !this.player.isInvulnerable(now)) this.checkPlayerHit();

    // ---------------------------------------------------------------- lullaby input
    if (input.consumeSpecial() && alive) this.castLullaby();
    if (this.lullabyCooldown > 0) this.lullabyCooldown -= dt;

    // ---------------------------------------------------------------- level-up breather
    if (run.pendingLevelUps > 0 && this.mode === 'play' && alive && !this.finale?.quiet) {
      this.levelWaitT += dt;
      const now8 = this.levelWaitT >= 8;
      const breather =
        settings.get('levelUpTiming') === 'now' ||
        (!this.bullets.anyWithin(this.player.x, this.player.y, 120) && !(this.boss && this.boss.patternRunning)) ||
        (now8 && !this.bullets.anyWithin(this.player.x, this.player.y, 80));
      if (breather) this.openListenerMail();
    }

    // ---------------------------------------------------------------- audio + hud
    this.calmSecT += dt;
    if (this.calmSecT >= 1) {
      this.calmSecT = 0;
      this.calmCountThisSec = 0;
    }
    audio.setIntensity(this.boss && !this.boss.calmed ? 3 : this.enemies.count > 0 ? 2 : 1);
    audio.setEnemyCount(this.enemies.count); // station noise follows the Static (deduplicated in audio)
    this.clockT -= dt;
    if (this.clockT <= 0) {
      this.clockT = 1;
      this.hud('clock:changed', { label: this.director.clockLabel });
    }
    if (this.boss && this.boss.alive && !this.boss.calmed) {
      this.bossHpT -= dt;
      if (this.bossHpT <= 0) {
        this.bossHpT = 0.1;
        bus.emit('boss:hp', { frac: this.boss.hpFrac });
      }
    }
    this.pushHud(false);
  }

  // ================================================================== spawning

  private trySpawn(enemyId: string, x: number, y: number, dir: 1 | -1): boolean {
    const def = ENEMIES[enemyId];
    if (!def) return true;
    const budget = run.difficulty === 'cozy' ? 28 : run.difficulty === 'nightshift' ? 40 : LIMITS.BULLET_BUDGET_WAVES;
    if (def.budget > 0 && this.enemies.budgetInUse + def.budget > budget) return false;
    // never spawn within 96 px of the ship
    if (Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) < LIMITS.SPAWN_SAFE_RADIUS) return false;
    return this.enemies.spawn(def, x, y, dir);
  }

  private spawnWishling(i: number): void {
    const fromLeft = i % 2 === 0;
    const y = this.rng.range(90, 220);
    // 1 s before: a soft "ding" and a rounded arrow at the edge
    audio.sfx('wishling');
    // a UI hint, not a pickup: cream like the shooting star's dotted path (starGold is for stars only, §2)
    const arrow = this.add.image(fromLeft ? 10 : GAME_W - 10, y, 'icon_play').setDepth(DEPTH.HUD - 1).setTint(PALETTE.cream).setAlpha(0.6);
    if (!fromLeft) arrow.setFlipX(true);
    this.time.delayedCall(1000, () => {
      arrow.destroy();
      const def = ENEMIES.wishling;
      if (this.enemies.spawn(def, fromLeft ? -14 : GAME_W + 14, y, fromLeft ? 1 : -1)) {
        const e = this.enemies.list[this.enemies.list.length - 1];
        this.wishNodes.set(e.id, i);
        if (run.constellationSense) e.spr.setTint(PALETTE.cream).setTintMode(Phaser.TintModes.ADD);
      }
    });
  }

  private spawnShootingStar(): void {
    const fromLeft = this.rng.chance(0.5);
    const y = this.rng.range(50, GAME_H * 0.4);
    const cross = run.difficulty === 'cozy' ? 3.5 : 2.5;
    // dotted path (cream 15 %) + glissando 1.2 s before
    const g = this.add.graphics().setDepth(DEPTH.PICKUP - 1);
    g.fillStyle(PALETTE.cream, 0.15);
    for (let x = 4; x < GAME_W; x += 8) g.fillRect(x, Math.round(y + (fromLeft ? x : GAME_W - x) * 0.033), 2, 1);
    audio.sfx('shootingStar');
    this.time.delayedCall(1200, () => {
      g.destroy();
      this.stars.shootingStar(fromLeft, y, cross, 3);
    });
  }

  // ================================================================== bosses

  private announceBoss(id: string, mid: boolean): void {
    const def = BOSSES[id];
    if (!def) {
      this.time.delayedCall(500, () => this.director.bossDone());
      return;
    }
    bus.emit('message', { text: t(mid ? 'interference_minor' : 'interference'), ms: 2000 });
    audio.sfx('bossWarn');
    if (!mid) audio.playSongById(this.stage.bossSong);
    this.enemies.bossPresent = true;
    this.time.delayedCall(2000, () => {
      if (!this.scene.isActive()) return;
      const leave = (run.difficulty === 'cozy' ? 60 : TUNING.boss.midbossLeaveSec) + (run.constellationSense ? 15 : 0);
      this.boss = new Boss(this, def, this.bullets, {
        playerPos: () => this.player,
        bulletsToStars: () => this.bullets.convertAll(),
        // boss songs: P2 brings 16th hats, P3 bass octaves (mid-bosses ride the stage song)
        onPhase: (b, i) => {
          if (!b.def.mid) audio.setBossPhase(i + 1);
        },
        onCalmed: (b) => this.onBossCalmed(b),
        onLeave: (b) => {
          bus.emit('message', { text: t('drifted_off', { name: tr(b.def.name) }) });
          bus.emit('boss:hide', undefined);
        },
        onGone: (b) => this.onBossGone(b),
      }, { leaveAfter: leave });
      this.boss.baseRate = this.enemies.fireRateMul;
      this.boss.telegraphMul = this.enemies.telegraphMul;
      bus.emit('boss:show', { name: tr(def.name), mid });
      bus.emit('boss:hp', { frac: 1 });
    });
  }

  private onBossCalmed(b: Boss): void {
    bus.emit('boss:hp', { frac: 0 });
    bus.emit('message', { text: t('goodnight', { name: tr(b.def.name) }), ms: 2600 });
    audio.sfx(b.def.mid ? 'calm' : 'bossDown');
    if (b.def.mid) {
      // 8 stars + the wish star (node 5); a cup of tea if the signal took damage
      this.stars.release(b.x, b.y, 0, TUNING.boss.midBossStars, 1, false, 4);
      if (run.signal < run.maxSignal) this.gifts.dropTea(b.x, b.y + 10);
      const midId = b.def.id as keyof typeof save.data.sky.midStars;
      if (midId in save.data.sky.midStars) {
        save.data.sky.midStars[midId] = true;
        save.persist();
      }
    } else {
      // star rain (auto-collected) + the wish star (node 6)
      this.time.delayedCall(1200, () => {
        this.stars.rain(b.x, b.y, TUNING.boss.stageBossStars, TUNING.boss.stageBossStarlight / TUNING.boss.stageBossStars);
        this.stars.release(b.x, b.y, 0, 0, 1, true, 5);
      });
      // §11: no shaking camera unless "Gentle sway" is on (then ≤ 0.004 for 200 ms)
      if (settings.get('sway')) this.effects.shake(LIMITS.SHAKE_MAX, LIMITS.SHAKE_MS);
    }
  }

  private onBossGone(b: Boss): void {
    this.boss = null;
    this.enemies.bossPresent = false;
    bus.emit('boss:hide', undefined);
    if (b.def.mid) {
      this.director.bossDone();
      audio.playSongById(this.stage.song);
    } else if (this.finale && b.def.id === FINALE_BOSS_ID) {
      // the finale has no postcard: dawn (≈ 20 s with the calm), then the station signs off (§10, §13)
      this.director.bossDone();
      this.mode = 'stageEnd';
      this.finale.startDawn(() => this.signOff());
    } else {
      this.director.bossDone();
      this.time.delayedCall(2500, () => this.endStage());
    }
  }

  // ================================================================== sections / checkpoints

  private onSection(s: Section): void {
    if (s === 'premid') this.checkpoint('midboss');
    if (s === 'breather') this.checkpoint('boss');
    if (s === 'wavesA' || s === 'wavesB') this.enemies.bossPresent = false;
  }

  private checkpoint(c: Checkpoint): void {
    run.saveCheckpoint(c);
    save.data.resume = {
      stage: this.stage.id,
      checkpoint: c,
      level: run.level,
      xp: run.xp,
      perks: { ...run.perks },
      weapon: run.weapon,
      weaponLevel: run.weaponLevel,
      signal: run.signal,
      maxSignal: run.maxSignal,
      lullabies: run.lullabies,
      lullabyMeter: run.lullabyMeter,
      seed: this.stage.index,
      rerollsLeft: run.rerollsLeft,
      failsAtCheckpoint: run.failsAtCheckpoint,
      difficulty: run.difficulty,
      constellationMask: run.constellationMask,
      earned: run.earned.map((e) => ({ ...e })),
      pendingLevelUps: run.pendingLevelUps,
    };
    save.persist();
  }

  // ================================================================== collisions

  private resolveShots(): void {
    const w = this.weapons;
    const boss = this.boss && this.boss.alive && !this.boss.calmed && !this.boss.leaving ? this.boss : null;
    for (const s of w.shots) {
      if (!s.alive) continue;
      // bass level 3 pulses convert bullets
      if (s.convert > 0) s.convert -= this.bullets.convertWithin(s.img.x, s.img.y, s.halfW, s.convert);
      // enemies
      let consumed = false;
      this.enemies.forEachHittable((e) => {
        if (consumed || !s.alive) return;
        if (!w.overlaps(s, e.spr.x, e.spr.y, e.def.radius)) return;
        if (!w.registerHit(s, e.id)) return;
        audio.sfx('hit');
        this.enemies.damage(e, s.damage, s.weapon);
        if (!s.alive) consumed = true;
      });
      if (!s.alive) continue;
      // boss zones
      if (boss) {
        for (const z of boss.zones) {
          if (!z.enabled) continue;
          if (!w.overlaps(s, z.target.x + z.ox, z.target.y + z.oy, z.r)) continue;
          if (!w.registerHit(s, -1)) break;
          boss.damage(s.damage, z.mul);
          audio.sfx('hit');
          break;
        }
      }
      if (!s.alive) continue;
      // mixtapes
      for (const m of this.gifts.mixtapes) {
        if (!m.alive) continue;
        if (!w.overlaps(s, m.spr.x, m.spr.y, MIXTAPE_HIT_R)) continue;
        if (!w.registerHit(s, 1_000_000 + m.id)) continue;
        this.gifts.hitMixtape(m);
        break;
      }
    }
    // organ beam ticks (20/s): everything in the column
    if (w.beamOn) {
      if (w.beamTick) {
        this.enemies.forEachHittable((e) => {
          if (w.beamOverlaps(e.spr.x, e.spr.y, e.def.radius)) this.enemies.damage(e, w.beamDamage, 'organ');
        });
        if (boss) {
          for (const z of boss.zones) {
            if (z.enabled && w.beamOverlaps(z.target.x + z.ox, z.target.y + z.oy, z.r)) {
              boss.damage(w.beamDamage, z.mul);
              break;
            }
          }
        }
      }
      for (const m of this.gifts.mixtapes) if (m.alive && w.beamOverlaps(m.spr.x, m.spr.y, MIXTAPE_HIT_R)) this.gifts.hitMixtape(m, true);
    }
  }

  private checkPlayerHit(): void {
    const p = this.player;
    const r = run.hitboxRadius;
    const b = this.bullets.hit(p.x, p.y, r);
    if (b) {
      this.onPlayerHit();
      return;
    }
    if (this.enemies.touching(p.x, p.y, r)) {
      this.onPlayerHit();
      return;
    }
    const boss = this.boss;
    // a boss nodding off (finale) never attacks again, not even by touch
    if (boss && boss.alive && !boss.calmed && !boss.leaving && !boss.draining) {
      if (Phaser.Math.Distance.Between(boss.x, boss.y, p.x, p.y) <= boss.def.radius * 0.7 + r) {
        this.onPlayerHit();
        return;
      }
      for (const h of boss.hazards) if (h.touches(p.x, p.y, r)) {
        this.onPlayerHit();
        return;
      }
    }
  }

  private onPlayerHit(): void {
    const p = this.player;
    // guardian wish: an automatic lullaby instead of the hit (an option; Cozy switches it on by default)
    if (settings.get('guardianWish') && run.lullabies > 0 && !this.lullaby) {
      this.castLullaby();
      return;
    }
    const res = run.takeHit();
    audio.sfx('hurt');
    this.bullets.convertWithin(p.x, p.y, TUNING.signal.hitClearRadius);
    p.grantInvulnerability(this.now, LIMITS.INVULN_MS);
    if (res.dropBadge) this.gifts.dropLost(p.x, p.y, run.weaponLetter);
    if (settings.get('sway')) this.effects.shake(LIMITS.SHAKE_MAX, LIMITS.SHAKE_MS);
    if (settings.get('vibration')) navigator.vibrate?.(15);
    audio.setLowSignal(run.signal === 1);
    if (res.tapeEnd) this.tapeEnd();
  }

  // ================================================================== stars & enemies

  private onEnemyCalmed(e: Enemy, bonus: number): void {
    const { x, y } = e.spr;
    if (this.snowHoles) this.bg.punchHole(x, y);
    const node = this.wishNodes.get(e.id);
    const drop = this.scaledDust(e.def.dust);
    if (e.def.wishling) {
      this.stars.release(x, y, drop.dust, drop.stars, 1, false, node ?? -1);
      this.wishNodes.delete(e.id);
    } else {
      this.stars.release(x, y, drop.dust, drop.stars + (e.def.starDrop && !e.def.segments ? e.def.starDrop : 0) + bonus);
    }
    if (this.calmCountThisSec++ < 8) audio.sfx('calm');
    if (!reducedMotion()) this.effects.poof(x, y, PALETTE.staticLilac, 1);
    // hit-stop for big ones (≥ 40 HP), at most every 250 ms
    if (e.maxHp >= 40 && this.now - this.lastHitstop > 250) {
      this.lastHitstop = this.now;
      this.hitstopT = LIMITS.HITSTOP_MS / 1000;
    }
  }

  /** Stardust drops scale with the stage like enemy HP (§7), the extra as whole stars: see stageDrop. */
  private scaledDust(dust: number): { dust: number; stars: number } {
    return stageDrop(dust, this.stage.index);
  }

  private onStarCollected(info: CollectInfo): void {
    const starlight = info.value * info.mult;
    const before = run.lullabies;
    run.addStarlight(starlight);
    this.stageStarlight += starlight;
    if (run.lullabies > before) audio.sfx('wishReady');
    audio.starNote(info.kind === 'star' || info.kind === 'wish' || info.kind === 'shooting');
    if (info.node >= 0) this.lightNode(info.node, info.x, info.y);
  }

  private lightNode(node: number, x: number, y: number): void {
    if (run.constellationMask & (1 << node)) return;
    run.constellationMask |= 1 << node;
    this.sky.lightNode(node);
    audio.sfx('node');
    this.effects.sparkle(x, y, PALETTE.starGold, 6);
    this.hud('constellation:changed', { id: this.stage.constellation.id, mask: run.constellationMask });
    if (run.constellationMask === 63) {
      // complete: +1 lullaby (or +60 starlight) and +1 signal (or +40 starlight)
      run.grantLullabyOrStarlight(TUNING.constellation.completeLullabyOrStarlight);
      run.grantSignalOrStarlight(TUNING.constellation.completeSignalOrStarlight);
      audio.sfx('constellation');
      bus.emit('message', { text: t('constellation_done', { name: tr(this.stage.constellation.name) }), ms: 2600 });
    }
  }

  private onBadge(letter: string, x: number, y: number): void {
    const res = run.grabBadge(letter);
    if (res === 'encore') {
      audio.sfx('encore');
      this.effects.floatText(x, y - 12, t('encore'), textStyle('arcade', { fontSize: '16px', color: hex(PALETTE.peach) }));
      // 12 stars fly to you (+60 starlight)
      this.stars.rain(x, y - 20, TUNING.encore.stars, TUNING.encore.starlight / TUNING.encore.stars);
    } else {
      audio.sfx('badge');
      const def = WEAPONS[run.weapon];
      this.effects.floatText(x, y - 12, `${tr(def.name)} ${'I'.repeat(run.weaponLevel)}`, textStyle('body', { color: hex(PALETTE.peach) }));
    }
  }

  // ================================================================== perks with a body

  private updatePerks(dt: number): void {
    // little moon: orbits (r 22, 1 rev/s) and turns the first bullet it touches into stardust
    const recharge = run.littleMoonRecharge;
    if (recharge > 0) {
      if (!this.littleMoon) this.littleMoon = this.add.image(0, 0, 'little_moon').setDepth(DEPTH.PLAYER + 1);
      this.moonAngle += dt * Math.PI * 2;
      const mx = this.player.x + Math.cos(this.moonAngle) * 22;
      const my = this.player.y + Math.sin(this.moonAngle) * 22;
      this.littleMoon.setPosition(mx, my).setVisible(this.player.alive);
      if (this.moonCharge > 0) this.moonCharge -= dt;
      this.littleMoon.setAlpha(this.moonCharge > 0 ? 0.3 : 1);
      if (this.moonCharge <= 0) {
        const b = this.bullets.hit(mx, my, 3);
        if (b) {
          this.bullets.convert(b);
          this.moonCharge = recharge;
        }
      }
    }
    // noise reduction aura
    const aura = run.aura;
    if (aura) {
      if (!this.aura) this.aura = this.add.image(0, 0, 'listen_area').setDepth(DEPTH.PLAYER - 3).setAlpha(0.25);
      this.aura.setPosition(this.player.x, this.player.y).setScale(aura.radius / 64);
      this.enemies.forEachHittable((e) => {
        if (Phaser.Math.Distance.Between(e.spr.x, e.spr.y, this.player.x, this.player.y) <= aura.radius + e.def.radius) this.enemies.damage(e, aura.dps * dt);
      });
    }
  }

  // ================================================================== lullaby

  private castLullaby(): void {
    if (this.lullaby || this.lullabyCooldown > 0 || !run.useLullaby()) return;
    const g = this.add.graphics().setDepth(DEPTH.FX);
    this.lullaby = { g, t: 0, x: this.player.x, y: this.player.y, hit: new Set(), bossHit: false };
    this.lullabyCooldown = TUNING.lullaby.cooldownSec;
    this.player.grantInvulnerability(this.now, TUNING.lullaby.invulnSec * 1000);
    this.gifts.openAll();
    audio.sfx('lullaby');
  }

  private updateLullaby(dt: number): void {
    const L = this.lullaby;
    if (!L) return;
    L.t += dt;
    const k = Math.min(1, L.t / TUNING.lullaby.ringSec);
    const r = (1 - Math.pow(1 - k, 3)) * TUNING.lullaby.ringRadius; // easeOutCubic
    L.g.clear();
    L.g.fillStyle(PALETTE.cream, 0.08 * (1 - k * 0.5));
    L.g.fillCircle(L.x, L.y, r);
    L.g.lineStyle(2, PALETTE.cream, 0.25);
    L.g.strokeCircle(L.x, L.y, r);
    this.bullets.convertWithin(L.x, L.y, r);
    this.enemies.forEachHittable((e) => {
      if (L.hit.has(e.id)) return;
      if (Phaser.Math.Distance.Between(L.x, L.y, e.spr.x, e.spr.y) <= r + e.def.radius) {
        L.hit.add(e.id);
        this.enemies.lullaby(e, TUNING.lullaby.enemyDamage, run.drowsySec);
      }
    });
    const boss = this.boss;
    if (boss && !L.bossHit && Phaser.Math.Distance.Between(L.x, L.y, boss.x, boss.y) <= r + boss.def.radius) {
      L.bossHit = true;
      boss.lullaby();
    }
    if (k >= 1) {
      this.tweens.add({ targets: L.g, alpha: 0, duration: 300, onComplete: () => L.g.destroy() });
      this.lullaby = null;
    }
  }

  // ================================================================== level-up / pause / tape end

  private openListenerMail(): void {
    this.mode = 'mail';
    this.levelWaitT = 0;
    audio.sfx('levelUp');
    const go = () => {
      audio.tapeStop(true);
      this.scene.pause();
      this.scene.launch('ListenerMail', { cards: run.drawMail(this.rng) });
    };
    if (reducedMotion()) go();
    else {
      // 0.4 s tape stop: everything slows to a halt
      this.tweens.addCounter({ from: 1, to: 0.05, duration: LIMITS.LEVELUP_WINDDOWN_MS, onUpdate: (tw) => (this.timeScale = tw.getValue() ?? 0), onComplete: go });
    }
  }

  /** Called by the ListenerMail scene. */
  applyMail(card: MailCard): void {
    run.applyMail(card);
    run.pendingLevelUps = Math.max(0, run.pendingLevelUps - 1);
    this.player.hitRadius = run.hitboxRadius;
    this.player.alwaysShowHitbox = run.rank('paper_moon') > 0;
    this.player.setConeSize(run.coneLength, run.coneHalfAngle);
    this.gifts.hitsToOpen = run.mixtapeHits;
    this.director.mixtapeInterval = run.mixtapeInterval;
    this.enemies.wishlingLifeMul = run.constellationSense ? 1.5 : 1;
    this.stars.shootingSlow = run.constellationSense ? 0.7 : 1;
    audio.setLowSignal(run.signal === 1);
  }

  /** Called by the ListenerMail scene after the chosen card was posted. */
  resumeFromMail(): void {
    this.timeScale = 1;
    // the finale's dawn may have begun during the wind-down: it keeps its own mode
    if (this.mode === 'mail') this.mode = 'play';
    this.player.grantInvulnerability(this.now, LIMITS.LEVELUP_GRACE_MS);
    audio.tapeStop(false);
    if (this.endAfterMail) {
      // the stage ended during the wind-down: the postcard starts now (its tweens run on resume)
      this.endAfterMail = false;
      this.endStage();
    }
    this.scene.resume();
  }

  private openTeaBreak(): void {
    audio.tapeStop(true);
    audio.sfx('pause');
    this.scene.pause();
    this.scene.launch('TeaBreak', { mode: 'pause' });
  }

  /** Called by TeaBreak / tape-end overlay. */
  resumeFromTea(): void {
    audio.tapeStop(false);
    this.scene.resume();
  }

  private tapeEnd(): void {
    this.mode = 'tapeEnd';
    this.player.alive = false;
    this.player.setVisible(false);
    this.weapons.clear();
    this.effects.poof(this.player.x, this.player.y, PALETTE.seaGlass, 1.4);
    this.time.delayedCall(900, () => {
      audio.tapeStop(true);
      this.scene.pause();
      // §9: "A softer night?" after the 2nd failure at the same checkpoint (rewind() counts it afterwards)
      this.scene.launch('TeaBreak', { mode: 'tapeEnd', offerSofter: run.offerSofter });
    });
  }

  /** Rewind to the last checkpoint (full signal; weapon/lullabies from the checkpoint). */
  rewind(softer = false): void {
    const c = run.rewind();
    if (softer) run.softerNight = true;
    audio.tapeStop(false);
    this.scene.restart({ checkpoint: c?.checkpoint ?? 'start' } satisfies GameSceneData);
  }

  eject(): void {
    audio.tapeStop(false);
    this.scene.stop('Hud');
    this.scene.start('Title');
  }

  // ================================================================== stage end

  private endStage(): void {
    if (this.mode === 'mail') {
      // a level-up wind-down is running: the mail comes first, then the postcard (resumeFromMail)
      this.endAfterMail = true;
      return;
    }
    if (this.mode === 'stageEnd') return;
    this.mode = 'stageEnd';
    this.recordStage();
    showPostcard(this, {
      stage: this.stage,
      mask: run.constellationMask,
      pinned: this.sky.pinnedPositions,
      perks: Object.keys(run.perks),
      onDone: () => this.nextStage(),
    });
  }

  /** Stage cleared: pins what still floats and saves the sky record (constellation, reach, lifetime starlight). */
  private recordStage(): void {
    this.stars.pinAll();
    // stage cleared: +1 signal
    run.signal = Math.min(run.maxSignal, run.signal + TUNING.signal.stageClearBonus);
    const cid = this.stage.constellation.id;
    const gold = run.constellationMask === 63;
    run.earned.push({ id: cid, gold });
    const rec = save.data.sky.constellations[cid];
    rec.earned = true;
    rec.gold = rec.gold || gold;
    // the lit nodes as a 6-bit mask (§5): missing nodes stay dimmed in the night sky
    rec.nodes = (rec.nodes | run.constellationMask) & 63;
    save.data.sky.stagesReached = Math.max(save.data.sky.stagesReached, this.stage.index + 1);
    if (cid === 'crescent') save.unlock('little_moon');
    save.addLifetime(this.stageStarlight);
    save.persist();
  }

  /**
   * B2 finale, after the dawn: the sky record is saved, the run is over (no resume), and the
   * station signs off (§1). The SignOff scene starts already at dawn and keeps the dawn song playing.
   */
  private signOff(): void {
    if (this.signedOff) return;
    this.signedOff = true;
    this.recordStage();
    save.data.resume = null;
    save.persist();
    const go = () => {
      this.scene.stop('Hud');
      this.scene.start('SignOff', { dawn: true });
    };
    // through a dusk rose as bright as the dawn, not through black; SignOff fades in from the same colour
    // (reduced motion: the 300 ms cross-fade every scene change uses, §3)
    const [r, g, b] = DAWN_HANDOFF_RGB;
    this.cameras.main.fadeOut(reducedMotion() ? 300 : 1200, r, g, b);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, go);
  }

  private nextStage(): void {
    const next = run.stageIndex + 1;
    if (next < STAGES.length) {
      run.stageIndex = next;
      const go = () => this.fadeTo(() => this.scene.restart({ fresh: true } satisfies GameSceneData));
      // A2 → B1: the cassette is flipped to side B (§1, §13 #4)
      if (next === 2) showCassetteFlip(this, go);
      else go();
    } else {
      save.data.resume = null;
      save.persist();
      this.fadeTo(() => {
        this.scene.stop('Hud');
        this.scene.start('SignOff');
      });
    }
  }

  // ================================================================== hud

  private hud<K extends 'signal:changed' | 'xp:changed' | 'weapon:changed' | 'lullaby:changed' | 'harmony:changed' | 'constellation:changed' | 'clock:changed'>(
    key: K,
    payload: Parameters<typeof bus.emit<K>>[1],
  ): void {
    const s = JSON.stringify(payload);
    if (this.hudCache.get(key) === s) return;
    this.hudCache.set(key, s);
    bus.emit(key, payload);
  }

  private pushHud(force: boolean): void {
    if (force) this.hudCache.clear();
    this.hud('signal:changed', { signal: run.signal, max: run.maxSignal });
    this.hud('xp:changed', { xp: run.xp, need: run.xpNeed, level: run.level, pending: run.pendingLevelUps });
    this.hud('weapon:changed', { weaponId: run.weapon, letter: run.weaponLetter, level: run.weaponLevel });
    this.hud('lullaby:changed', { count: run.lullabies, max: run.maxLullabies, meter: run.lullabyMeter / TUNING.lullaby.meterPerLullaby });
    this.hud('constellation:changed', { id: this.stage.constellation.id, mask: run.constellationMask });
    if (force) {
      this.hud('harmony:changed', { chain: 0, mult: 1 });
      this.hud('clock:changed', { label: this.director.clockLabel });
    }
  }

  /** For the HUD: fade elements near the ship. */
  get shipPos(): { x: number; y: number } {
    return { x: this.player?.x ?? GAME_W / 2, y: this.player?.y ?? GAME_H };
  }

  get playBounds(): typeof PLAY {
    return PLAY;
  }
}
