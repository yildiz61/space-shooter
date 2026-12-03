// Automated playtest with a simple in-page bot (aims at the boss / nearest Static, dodges bullets,
// grabs badges and stars, answers listener mail and tape's end with "confirm").
//
// Usage: node scripts/playtest.mjs [hash] [seconds] [outPrefix]
//   hash:   #play | #mid | #boss | #s<n> | #s<n>-mid | #s<n>-boss   (n = 0 A1 … 3 B2)
//           Every hash starts a NEW run: Hum I, level 1, no perks, even at a late mid-boss or boss.
//           That is far weaker than a real run arrives there, so set a loadout for balance checks:
//   env:    WEAPON=wave3   weapon id + level 1-3 (hum, wave, chorus, echo, bass, organ; see src/data/weapons.ts)
//           LEVEL=6        run level (XP restarts at 0 of that level)
//           PERKS=warm_tubes:2,steady_hands:1   perk ranks (ids from src/data/perks.ts, capped at maxStacks)
//           DIST=<dir>     serve this build dir instead of ./dist
//           BOT=off        no bot (ship idles) · SHOTS=10,30,60  extra screenshots at these seconds
//           CHIP=0.02      chips every active boss by this fraction of its max HP per second (outside
//                          its breaths), so a weak bot still reaches the calm, the finale and the sign-off
// The loadout is applied at the new run's start, before the first checkpoint, so a rewind keeps it.
// Bot at a boss: stands at y 500, slightly beside the boss centre (the centre lane takes the aimed and
// falling patterns), aims ahead of a moving boss; with a weapon at level 2+ it only grabs badges that
// show its own letter (tea and lost badges always).
// Prints a JSON report: loadout, samples every 5 s, events (hits, tape ends, boss calmed/left, level-ups,
// stage changes), bullet peaks per section and every console error / page error.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  pw = require(execSync('npm root -g').toString().trim() + '/playwright');
}
const [hash = '#play', secs = '60', outPrefix = 'playtest'] = process.argv.slice(2);
// optional loadout (WEAPON / LEVEL / PERKS), see the header
const WEAPON_IDS = ['hum', 'wave', 'chorus', 'echo', 'bass', 'organ'];
const wm = process.env.WEAPON ? /^([a-z]+)([123])?$/.exec(process.env.WEAPON.trim()) : null;
if (process.env.WEAPON && (!wm || !WEAPON_IDS.includes(wm[1]))) throw new Error(`WEAPON=${process.env.WEAPON}: expected <id>[1-3] with id in ${WEAPON_IDS.join(', ')}`);
const want = {
  weapon: wm ? wm[1] : null,
  weaponLevel: wm ? Number(wm[2] || 1) : null,
  level: process.env.LEVEL ? Math.max(1, Math.floor(Number(process.env.LEVEL)) || 1) : null,
  perks: (process.env.PERKS || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const [id, n = '1'] = s.split(':');
    return [id.trim(), Math.max(1, Math.floor(Number(n)) || 1)];
  }),
};
const root = path.resolve(process.env.DIST || 'dist');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(root, p);
    if (!file.startsWith(root)) throw new Error('outside');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
// port 0: the OS picks a free ephemeral port (a random 5200–8200 pick could hit one Chromium refuses,
// e.g. 6697 → net::ERR_UNSAFE_PORT, or one already taken by a parallel run)
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { port } = server.address();
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errors = [];
page.on('console', (m) => {
  if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver')) errors.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message} :: ${(e.stack || '').split('\n').slice(1, 4).join(' | ')}`));
// The loadout goes in right after the Game scene's new-run reset, before the stage builds its
// checkpoint and the mixtapes that wait at a mid-boss / boss entry (the pre-boss pair offers your letter).
await page.addInitScript((w) => {
  if (!w.weapon && !w.level && !w.perks.length) return;
  const apply = (R) => {
    const unknown = [];
    if (w.weapon) {
      R.weapon = w.weapon;
      R.weaponLevel = w.weaponLevel;
    }
    if (w.level) {
      R.level = w.level;
      R.xp = 0;
    }
    for (const [id, n] of w.perks) {
      // applyMail per rank keeps the side effects (spare tape raises max signal, capped at maxStacks)
      for (let i = R.rank(id); i < n; i++) R.applyMail({ kind: 'perk', id });
      if (!R.perks[id]) unknown.push(id);
      else R.seenPerks.add(id);
    }
    return unknown;
  };
  window.__applyLoadout = apply;
  let run;
  Object.defineProperty(window, '__run', {
    configurable: true,
    get: () => run,
    set: (R) => {
      run = R;
      const reset = R.reset;
      R.reset = function (...a) {
        const out = reset.apply(this, a);
        if (!window.__loadoutUnknown) window.__loadoutUnknown = apply(this);
        return out;
      };
    },
  });
}, want);
await page.goto(`http://127.0.0.1:${port}/${hash}`);
await page.waitForFunction(() => window.__ok === 'game', null, { timeout: 30000 });
const loadout = await page.evaluate(() => {
  const R = window.__run;
  if (window.__applyLoadout && !window.__loadoutUnknown) {
    // no new-run reset seen: apply it now and make it the current checkpoint (same checkpoint, so the
    // fail counter stays)
    window.__loadoutUnknown = window.__applyLoadout(R);
    R.saveCheckpoint(R.checkpoint?.checkpoint ?? 'start');
  }
  return { weapon: `${R.weapon}${R.weaponLevel}`, level: R.level, perks: { ...R.perks }, signal: `${R.signal}/${R.maxSignal}`, unknownPerks: window.__loadoutUnknown ?? [] };
});
if (loadout.unknownPerks.length) {
  console.error(`PERKS: unknown perk ids ${loadout.unknownPerks.join(', ')} (see src/data/perks.ts)`);
  await browser.close();
  server.close();
  process.exit(2);
}

const chip = Number(process.env.CHIP || 0);
if (chip > 0) {
  await page.evaluate((c) => {
    setInterval(() => {
      const bo = window.__game.scene.getScene('Game')?.boss;
      if (bo && bo.alive && !bo.calmed && !bo.leaving && !bo.draining && !bo.inBreath) bo.damage(bo.maxHp * c);
    }, 1000);
  }, chip);
}

// ------------------------------------------------------------------ in-page bot + recorder
await page.evaluate((botOn) => {
  const W = window;
  const rec = { events: [], peaks: {}, lastSignal: null, lastLevel: null, lastStage: null, lastBoss: null, lastSection: null };
  W.__rec = rec;
  const pad = { x: 0, y: 0, fire: true, focus: false };
  // boss tracking for the bot: smoothed vx (aim-ahead) and the side of the centre lane it stands on
  const bt = { boss: null, x: 0, vx: 0, at: 0, side: 1 };
  if (botOn) W.__input.virtual = pad;
  const t0 = performance.now();
  const ev = (type, extra = {}) => rec.events.push({ s: Math.round((performance.now() - t0) / 100) / 10, type, ...extra });
  const step = () => {
    requestAnimationFrame(step);
    const g = W.__game;
    const gs = g.scene.getScene('Game');
    if (!gs || !gs.sys.isActive() || !gs.player) return;
    const d = gs.director;
    // ---- record
    const sec = d ? d.section : null;
    if (sec !== rec.lastSection) {
      ev('section', { section: sec, stage: gs.stage?.id });
      rec.lastSection = sec;
    }
    // economy counters (wrap the scene's hooks once per GameScene run)
    if (!gs.__wrapped || gs.__wrappedStars !== gs.stars) {
      gs.__wrapped = true;
      gs.__wrappedStars = gs.stars;
      const c = (rec.counts ??= { released: 0, collected: 0, missed: 0, calmed: 0, badges: 0, starlight: 0 });
      const rel = gs.stars.release.bind(gs.stars);
      gs.stars.release = (...a) => { c.released += (a[2] || 0) + (a[3] || 0) + (a[4] || 0); return rel(...a); };
      const oc = gs.stars.onCollect;
      gs.stars.onCollect = (info) => { c.collected++; c.starlight += info.value * info.mult; oc?.(info); };
      const om = gs.stars.onMissed;
      gs.stars.onMissed = (k) => { c.missed++; om?.(k); };
      const pin = gs.sky.pin.bind(gs.sky);
      gs.sky.pin = (...a) => { c.pinned = (c.pinned || 0) + 1; return pin(...a); };
      const ec = gs.enemies.hooks.onCalmed;
      gs.enemies.hooks.onCalmed = (e, bonus) => { c.calmed++; ec(e, bonus); };
      const op = gs.gifts.open.bind(gs.gifts);
      gs.gifts.open = (...a) => { c.opened = (c.opened || 0) + 1; return op(...a); };
      const ob = gs.gifts.hooks.onBadge;
      gs.gifts.hooks.onBadge = (...a) => { c.badges++; ob(...a); };
    }
    const key = `${gs.stage?.id}:${sec}`;
    rec.peaks[key] = Math.max(rec.peaks[key] ?? 0, gs.bullets.list.length);
    const R = W.__run;
    if (gs.stage?.id !== rec.lastStage) {
      ev('stage', { stage: gs.stage?.id });
      rec.lastStage = gs.stage?.id;
    }
    const b = gs.boss;
    const bossKey = b ? `${b.def.id}:${b.calmed ? 'calmed' : b.leaving ? 'leaving' : 'active'}` : null;
    if (bossKey !== rec.lastBoss) {
      if (bossKey) ev('boss', { state: bossKey, hp: Math.round(b.hpFrac * 100), t: Math.round(b.t) });
      rec.lastBoss = bossKey;
    }
    if (R) {
      if (rec.lastSignal !== null && R.signal < rec.lastSignal) ev('hit', { signal: R.signal });
      if (rec.lastLevel !== null && R.level > rec.lastLevel) ev('level', { level: R.level });
      rec.lastSignal = R.signal;
      rec.lastLevel = R.level;
    }
    // gifts: track each falling badge/tea and how close the ship came
    rec.gifts ??= [];
    for (const k of gs.gifts.badges) {
      if (!k.__seen) {
        k.__seen = true;
        k.__min = 1e9;
        rec.gifts.push(k);
        ev('gift', { kind: k.kind, letters: k.letters.join(''), x: Math.round(k.img.x), y: Math.round(k.img.y) });
      }
    }
    for (const k of rec.gifts) {
      if (k.__done) continue;
      if (k.alive) k.__min = Math.min(k.__min, Math.hypot(k.img.x - gs.player.x, k.img.y - gs.player.y));
      else {
        k.__done = true;
        // grabbed = the ship came within reach (a pair's partner dissolves early without being caught)
        ev('gift-end', { kind: k.kind, letter: k.letters[k.idx] ?? '', grabbed: k.t < k.life && k.img.y <= 660 && k.__min <= 24, minDist: Math.round(k.__min), y: Math.round(k.img.y), t: Math.round(k.t * 10) / 10 });
      }
    }
    if (!botOn) return;
    // ---- bot
    const p = gs.player;
    let tx = 180;
    let ty = 540;
    // stars float upward after a calm: listening (focus) opens the reception cone and pulls them in
    const stars = gs.stars.list.filter((s) => s.alive && s.img.active && s.img.y < p.y && s.img.y > 40 && !s.auto && s.kind !== 'shooting');
    let listen = false;
    // a weapon at level 2+ is worth keeping: only take a tuning badge while it shows our own letter
    // (tea and lost badges always); anything else is gently avoided below
    const keep = R && R.weapon !== 'hum' && R.weaponLevel >= 2;
    const wanted = (k) => !keep || k.kind !== 'badge' || k.letters[k.idx] === R.weaponLetter;
    const onScreen = gs.gifts.badges.filter((k) => k.alive && k.img.active && k.img.y > 60 && k.img.y < 640);
    const badge = onScreen.find(wanted);
    const avoid = onScreen.filter((k) => !wanted(k));
    // boss vx, smoothed over ~0.3 s (bosses move by tweens, so there is no velocity to read)
    const now = performance.now();
    if (b && b.alive) {
      if (bt.boss !== b) {
        bt.boss = b;
        bt.vx = 0;
        bt.side = p.x < b.x ? -1 : 1;
      } else {
        const dts = (now - bt.at) / 1000;
        if (dts > 0.001 && dts < 0.25) bt.vx += (1 - Math.exp(-dts / 0.3)) * ((b.x - bt.x) / dts - bt.vx);
      }
      bt.x = b.x;
      bt.at = now;
    } else bt.boss = null;
    if (badge) {
      // badges / tea / lost badges falling: catch them first
      tx = badge.img.x;
      ty = Math.max(300, Math.min(590, badge.img.y + 2));
    } else if (b && b.alive && !b.calmed && !b.leaving) {
      // stand at y 500, beside the centre lane (aimed and falling patterns land on it) but still on the
      // hit zone: 24 px, less on small bosses (Hum's twin shots sit ±5 px), and lead a moving boss by
      // the shots' travel time (~380 px/s); switch sides near a wall
      ty = 500;
      const off = Math.min(24, 0.7 * (b.def.radius ?? 24));
      const lead = Math.max(-60, Math.min(60, (bt.vx * Math.max(0, p.y - b.y)) / 380));
      if (b.x + bt.side * off + lead < 24 || b.x + bt.side * off + lead > 336) bt.side = -bt.side;
      tx = Math.max(16, Math.min(344, b.x + bt.side * off + lead));
      // short-range weapons (bass pulses reach ~190 px): close in under the boss, never above y 260
      if (R?.weapon === 'bass') ty = Math.max(260, Math.min(500, b.y + 150 + 30 * (R.weaponLevel - 1)));
      if (stars.length && b.inBreath) listen = true;
    } else {
      const mix = gs.gifts.mixtapes.find((m) => m.spr.active && m.spr.x > 20 && m.spr.x < 340);
      const foes = gs.enemies.list.filter((e) => e.alive && !e.calming && e.spr.y > 20 && e.spr.y < 420);
      // lead the crossing mixtape (42 px/s) by the shots' travel time (~420 px/s)
      if (mix) tx = mix.spr.x + (mix.dir ?? 0) * 42 * Math.max(0, (p.y - mix.spr.y) / 420);
      else if (stars.length >= 2 || (stars.length && !foes.length)) {
        stars.sort((a, c) => Math.abs(a.img.x - p.x) - Math.abs(c.img.x - p.x));
        tx = stars[0].img.x;
        // stars rise: fly up under them (into the cone's 240 px reach), never above y 300
        ty = Math.max(300, Math.min(560, stars[0].img.y + 170));
        listen = true;
      } else if (foes.length) {
        foes.sort((a, c) => Math.abs(a.spr.x - p.x) - Math.abs(c.spr.x - p.x));
        tx = foes[0].spr.x;
      }
    }
    let dx = (tx - p.x) / 24;
    let dy = (ty - p.y) / 40;
    // dodge: repulsion from nearby bullets (stronger when closer and in front)
    let rx = 0;
    let ry = 0;
    let near = 0;
    for (const u of gs.bullets.list) {
      // bullets keep their position on the image (Bullet.img), not on the record itself
      const ox = p.x - u.img.x;
      const oy = p.y - u.img.y;
      const dd = Math.hypot(ox, oy);
      if (dd < 70 && dd > 0.1) {
        const w = (70 - dd) / 70;
        rx += (ox / dd) * w * 3;
        ry += (oy / dd) * w * 3;
        if (dd < 34) near++;
      }
    }
    for (const k of avoid) {
      const ox = p.x - k.img.x;
      const oy = p.y - k.img.y;
      const dd = Math.hypot(ox, oy);
      if (dd < 34 && dd > 0.1) {
        rx += (ox / dd) * ((34 - dd) / 34) * 2;
        ry += (oy / dd) * ((34 - dd) / 34) * 2;
      }
    }
    // at the bottom wall backing off does nothing: turn the push into a sidestep (out of a corner)
    if (p.y > 596 && ry > 0) {
      const dir = p.x < 40 ? 1 : p.x > 320 ? -1 : Math.abs(rx) > 0.1 ? Math.sign(rx) : p.x < 180 ? 1 : -1;
      rx += dir * ry;
      ry = 0;
    }
    // at a side wall backing off does nothing either (aimed volleys would pin the ship there for good):
    // keep the vertical dodge and drift back toward the target
    if ((p.x < 30 && rx < 0) || (p.x > 330 && rx > 0)) rx = 0.6 * (Math.sign(tx - p.x) || (p.x < 180 ? 1 : -1));
    if (Math.hypot(rx, ry) > 0.25) {
      // symmetric threats (a column falling straight onto the ship) cancel out sideways: step out
      // toward the roomier side instead of only backing off
      if (Math.abs(rx) < Math.abs(ry) * 0.35) rx += (p.x < 180 ? 1 : -1) * Math.abs(ry) * 0.8;
      dx = rx;
      dy = ry;
    }
    pad.x = Math.max(-1, Math.min(1, dx));
    pad.y = Math.max(-1, Math.min(1, dy));
    pad.focus = near >= 2 || listen;
    pad.fire = true;
  };
  requestAnimationFrame(step);
}, process.env.BOT !== 'off');

const shots = (process.env.SHOTS || '').split(',').filter(Boolean).map(Number);
const samples = [];
const t0 = Date.now();
let lastSample = -5;
while (Date.now() - t0 < Number(secs) * 1000) {
  await page.waitForTimeout(500);
  const s = (Date.now() - t0) / 1000;
  // overlays: listener mail, tape's end, postcard -> confirm
  const active = await page.evaluate(() => window.__game.scene.getScenes(true).map((x) => x.scene.key));
  if (active.includes('ListenerMail') || active.includes('TeaBreak') || active.includes('SignOff')) await page.keyboard.press('Enter');
  if (shots.length && s >= shots[0]) {
    await page.screenshot({ path: `${outPrefix}-${shots.shift()}s.png` });
  }
  if (s - lastSample >= 5) {
    lastSample = s;
    samples.push(
      await page.evaluate((sec) => {
        const g = window.__game;
        const gs = g.scene.getScene('Game');
        const R = window.__run;
        const b = gs?.boss;
        return {
          s: Math.round(sec),
          scenes: g.scene.getScenes(true).map((x) => x.scene.key).join(','),
          fps: Math.round(g.loop.actualFps),
          stage: gs?.stage?.id,
          section: gs?.director?.section,
          t: gs?.director ? Math.round(gs.director.t) : null,
          bullets: gs?.bullets?.list?.length,
          enemies: gs?.enemies?.list?.filter((e) => e.alive).length,
          boss: b ? `${b.def.id} ${Math.round(b.hpFrac * 100)}% ph${b.phase} @${Math.round(b.x)},${Math.round(b.y)}` : null,
          lv: R?.level,
          weapon: R ? `${R.weapon}${R.weaponLevel}` : null,
          signal: R ? `${R.signal}/${R.maxSignal}` : null,
          ship: gs?.player ? `${Math.round(gs.player.x)},${Math.round(gs.player.y)}` : null,
        };
      }, s),
    );
  }
}
await page.screenshot({ path: `${outPrefix}.png` });
const rec = await page.evaluate(() => ({ events: window.__rec.events, peaks: window.__rec.peaks, counts: window.__rec.counts }));
console.log(JSON.stringify({ hash, seconds: Number(secs), loadout: { ...loadout, unknownPerks: undefined }, samples, events: rec.events, bulletPeaks: rec.peaks, economy: rec.counts, errors: errors.slice(0, 30), errorCount: errors.length }, null, 1));
await browser.close();
server.close();
process.exit(errors.some((e) => e.startsWith('[pageerror]') || e.startsWith('[error]')) ? 1 : 0);
