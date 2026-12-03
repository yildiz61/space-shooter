// Automated playtest with a simple in-page bot (aims at the boss / nearest Static, dodges bullets,
// grabs badges and stars, answers listener mail and tape's end with "confirm").
//
// Usage: node scripts/playtest.mjs [hash] [seconds] [outPrefix]
//   hash:   #play | #mid | #boss | #s<n> | #s<n>-mid | #s<n>-boss   (n = 0 A1 … 3 B2)
//   env:    DIST=<dir>   serve this build dir instead of ./dist
//           BOT=off      no bot (ship idles) · SHOTS=10,30,60  extra screenshots at these seconds
// Prints a JSON report: samples every 5 s, events (hits, tape ends, boss calmed/left, level-ups,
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
const port = 5200 + Math.floor(Math.random() * 3000);
await new Promise((r) => server.listen(port, '127.0.0.1', r));
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errors = [];
page.on('console', (m) => {
  if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver')) errors.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message} :: ${(e.stack || '').split('\n').slice(1, 4).join(' | ')}`));
await page.goto(`http://127.0.0.1:${port}/${hash}`);
await page.waitForFunction(() => window.__ok === 'game', null, { timeout: 30000 });

// ------------------------------------------------------------------ in-page bot + recorder
await page.evaluate((botOn) => {
  const W = window;
  const rec = { events: [], peaks: {}, lastSignal: null, lastLevel: null, lastStage: null, lastBoss: null, lastSection: null };
  W.__rec = rec;
  const pad = { x: 0, y: 0, fire: true, focus: false };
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
    if (!botOn) return;
    // ---- bot
    const p = gs.player;
    let tx = 180;
    let ty = 540;
    if (b && b.alive && !b.calmed && !b.leaving) {
      tx = b.x;
    } else {
      // badges / tea falling: catch them
      const badge = gs.gifts.badges.find((k) => k.img.active && k.img.y > 200);
      const mix = gs.gifts.mixtapes.find((m) => m.spr.active);
      const foes = gs.enemies.list.filter((e) => e.alive && !e.calming && e.spr.y > 20 && e.spr.y < 420);
      if (badge) {
        tx = badge.img.x;
        ty = Math.max(420, Math.min(580, badge.img.y + 40));
      } else if (mix) tx = mix.spr.x;
      else if (foes.length) {
        foes.sort((a, c) => Math.abs(a.spr.x - p.x) - Math.abs(c.spr.x - p.x));
        tx = foes[0].spr.x;
      }
    }
    // stars below the ship's line: drift toward them a little
    let dx = (tx - p.x) / 40;
    let dy = (ty - p.y) / 60;
    // dodge: repulsion from nearby bullets (stronger when closer and in front)
    let rx = 0;
    let ry = 0;
    let near = 0;
    for (const u of gs.bullets.list) {
      const ox = p.x - u.x;
      const oy = p.y - u.y;
      const dd = Math.hypot(ox, oy);
      if (dd < 70 && dd > 0.1) {
        const w = (70 - dd) / 70;
        rx += (ox / dd) * w * 3;
        ry += (oy / dd) * w * 3;
        if (dd < 34) near++;
      }
    }
    if (Math.hypot(rx, ry) > 0.25) {
      dx = rx;
      dy = ry;
    }
    pad.x = Math.max(-1, Math.min(1, dx));
    pad.y = Math.max(-1, Math.min(1, dy));
    pad.focus = near >= 2;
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
          boss: b ? `${b.def.id} ${Math.round(b.hpFrac * 100)}% ph${b.phase}` : null,
          lv: R?.level,
          weapon: R ? `${R.weapon}${R.weaponLevel}` : null,
          signal: R ? `${R.signal}/${R.maxSignal}` : null,
        };
      }, s),
    );
  }
}
await page.screenshot({ path: `${outPrefix}.png` });
const rec = await page.evaluate(() => ({ events: window.__rec.events, peaks: window.__rec.peaks }));
console.log(JSON.stringify({ hash, seconds: Number(secs), samples, events: rec.events, bulletPeaks: rec.peaks, errors: errors.slice(0, 30), errorCount: errors.length }, null, 1));
await browser.close();
server.close();
process.exit(errors.some((e) => e.startsWith('[pageerror]') || e.startsWith('[error]')) ? 1 : 0);
