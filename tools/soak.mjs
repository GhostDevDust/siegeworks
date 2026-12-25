// Plays through the real UI in a headless browser: a whole game against the bot, then a friend match passed back
// and forth between two separate browsers by link. Fails loudly on any page error.
//   node tools/soak.mjs        (start tools/serve.mjs first)
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_DIR || 'puppeteer-core');
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f));
const URL = process.env.URL || 'http://localhost:5178/';
const browser = await puppeteer.launch({ executablePath: exe, headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(ctx, url, w = 390, h = 844) {
  const p = await ctx.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await p.goto(url, { waitUntil: 'networkidle0' });
  return p;
}
// play the current player's turn with the bot's plan, through the UI's own act()
const playTurn = (p) => p.evaluate(async () => {
  const sw = window.__sw;
  for (const a of sw.plan()) { sw.fast(); await sw.act(a); if (sw.G.s.over) break; }
  return { turn: sw.G.s.turn, over: sw.G.s.over };
});
const idle = async (p) => { for (let i = 0; i < 400; i++) { if (await p.evaluate(() => !window.__sw.G.busy)) return; const skip = await p.$('.skip'); if (skip) await skip.click().catch(() => {}); await sleep(100); } throw new Error('stuck busy'); };

// 1. a whole game against the bot
{
  const ctx = await browser.createBrowserContext();
  const p = await open(ctx, URL);
  await p.evaluate(() => window.__sw.start({ mode: 'bot', factions: ['fs', 'bb'], names: ['Tester', 'Bot'], seed: 5 }));
  let r;
  for (let k = 0; k < 40; k++) { r = await playTurn(p); if (r.over) break; }
  await sleep(1500);
  const res = await p.evaluate(() => ({ over: window.__sw.G.s.over, winner: window.__sw.G.s.winner, round: Math.ceil(window.__sw.G.s.turn / 2), result: !!document.querySelector('.result') }));
  console.log('bot game:', JSON.stringify(res));
  if (!res.over || !res.result) errors.push('bot game did not finish with a result screen');
  await ctx.close();
}

// 2. a friend match by link, between two browsers that share nothing
{
  const A = await browser.createBrowserContext(), B = await browser.createBrowserContext();
  let pa = await open(A, URL);
  await pa.evaluate(() => document.querySelectorAll('.menu-buttons .btn')[0].click());
  await sleep(200);
  await pa.type('input[type=text]', 'Dustin');
  await pa.evaluate(() => document.querySelectorAll('.faction')[2].click()); // Mech
  await sleep(100);
  await pa.evaluate(() => document.querySelector('.actionbar .btn.primary').click());
  await sleep(500);
  await playTurn(pa);
  await sleep(400);
  let link = await pa.$eval('.linkbox', (t) => t.value);
  console.log('invite link length', link.length);
  // the friend opens it
  let pb = await open(B, link);
  await sleep(300);
  const joinTitle = await pb.$eval('.panel h3', (e) => e.textContent);
  console.log('friend sees:', joinTitle);
  await pb.type('input[type=text]', 'Jeff');
  await pb.evaluate(() => document.querySelectorAll('.faction')[1].click()); // Farsiders
  await sleep(100);
  await pb.evaluate(() => document.querySelector('.actionbar .btn.primary').click());
  await sleep(800);
  await idle(pb); // (the friend watches the host's opening turn first)
  const seatB = await pb.evaluate(() => ({ seat: window.__sw.G.seat, active: window.__sw.G.s.active, hand: window.__sw.G.s.players[1].hand.length }));
  console.log('friend joined:', JSON.stringify(seatB));
  let rounds = 0;
  for (; rounds < 30; rounds++) {
    let r = await playTurn(pb);
    await sleep(300);
    link = await pb.$eval('.linkbox', (t) => t.value);
    await pb.close();
    if (r.over) break;
    pa = await open(A, link);
    await idle(pa);
    const st = await pa.evaluate(() => ({ seat: window.__sw.G.seat, active: window.__sw.G.s.active }));
    if (st.seat !== 0 || st.active !== 0) { errors.push('Dustin should be on turn: ' + JSON.stringify(st)); break; }
    r = await playTurn(pa);
    await sleep(300);
    link = await pa.$eval('.linkbox', (t) => t.value);
    const snapA = await pa.evaluate(() => JSON.stringify(window.__sw.G.s));
    await pa.close();
    if (r.over) break;
    pb = await open(B, link);
    await idle(pb);
    const snapB = await pb.evaluate(() => JSON.stringify(window.__sw.G.s));
    if (snapA !== snapB) { errors.push(`boards differ after round ${rounds}`); break; }
  }
  console.log('link match: rounds played', rounds + 1, ' final link length', link.length);
  // the menu on each side lists the match
  const pm = await open(A, URL);
  console.log('Dustin\'s menu:', await pm.$$eval('.match-row', (rows) => rows.map((r) => r.innerText.replace(/\s+/g, ' ')).join(' | ')));
  await A.close(); await B.close();
}
await browser.close();
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no errors');
process.exit(errors.length ? 1 : 0);
