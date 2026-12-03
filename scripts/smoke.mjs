// Headless smoke test: serves dist/ via vite preview, loads the game, collects console errors,
// waits for window.__ok / window.__game readiness and writes a screenshot.
// Usage: node scripts/smoke.mjs [outPng] [waitMs]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
// Use the globally installed Playwright (matches the pre-installed browser); fall back to a local one.
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium } = pw;
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';

const out = process.argv[2] || 'smoke.png';
const waitMs = Number(process.argv[3] || 2500);
// Tiny static server for dist/ (avoids Vite's preview command lock and orphaned processes).
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const root = path.resolve('dist');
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
    res.end('not found');
  }
});
// port 0: the OS picks a free port (a random pick could hit one Chromium refuses, e.g. 4190)
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { port } = server.address();

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 540, height: 900 } });
const errors = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
await page.goto(`http://127.0.0.1:${port}/${process.env.SMOKE_HASH ?? ''}`);
await page.waitForTimeout(waitMs);
const ok = await page.evaluate(() => window.__ok ?? null);
await page.screenshot({ path: out });
console.log(JSON.stringify({ ok, errors }, null, 2));
await browser.close();
server.close();
process.exit(errors.some((e) => e.startsWith('[pageerror]') || e.startsWith('[error]')) ? 1 : 0);
