// Screenshots of the game in a headless browser, plus any console errors.
//   node tools/shots.mjs [outdir]      (start tools/serve.mjs first)
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_DIR || 'puppeteer-core');
const out = path.resolve(process.argv[2] || 'shots');
fs.mkdirSync(out, { recursive: true });
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f));
const URL = process.env.URL || 'http://localhost:5178/';
const browser = await puppeteer.launch({ executablePath: exe, headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
async function page(w, h, scale = 1, mobile = false) {
  const p = await browser.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: scale, isMobile: mobile, hasTouch: mobile });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return p;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const [tag, w, h, sc, mob] of [['desk', 1440, 900, 1, false], ['phone', 390, 844, 2, true]]) {
  const p = await page(w, h, sc, mob);
  await p.goto(URL, { waitUntil: 'networkidle0' });
  await p.screenshot({ path: `${out}/${tag}-1-title.png` });
  await p.evaluate(() => document.querySelectorAll('.menu-buttons .btn')[1].click());
  await sleep(300);
  await p.screenshot({ path: `${out}/${tag}-2-setup.png`, fullPage: true });
  await p.evaluate(() => window.__sw.start({ mode: 'bot', factions: ['bb', 'mc'], names: ['Dustin', 'Mech bot'], seed: 11 }));
  await sleep(1600);
  await p.screenshot({ path: `${out}/${tag}-3-start.png` });
  await p.evaluate(() => window.__sw.select({ kind: 'card', i: 0 }));
  await sleep(300);
  await p.screenshot({ path: `${out}/${tag}-4-card.png` });
  await p.evaluate(() => { window.__sw.autoplay(10); });
  await sleep(500);
  await p.screenshot({ path: `${out}/${tag}-5-mid.png` });
  const uid = await p.evaluate(() => { const { G, E } = window.__sw; const u = G.s.units.find((x) => x.owner === G.s.active && (E.moveTargets(G.s, x).length || E.attackTargets(G.s, x).length)); if (u) window.__sw.select({ kind: 'unit', uid: u.uid }); return u && u.uid; });
  await sleep(300);
  await p.screenshot({ path: `${out}/${tag}-6-unit.png` });
  await p.close();
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no errors');
console.log('shots in', out);
