// Friend matches through the match server, in real browsers: short links, joining, the main menu noticing the other
// side's turn, watching someone else's match, and a turn that couldn't be sent going through later.
//   node tools/flows-server.mjs   (start tools/serve.mjs and, in worker/, npx wrangler dev; PUPPETEER_DIR as for soak.mjs)
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_DIR || 'puppeteer-core');
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f));
const URL = process.env.URL || 'http://localhost:5178/', API = process.env.API || 'http://localhost:8787';
const browser = await puppeteer.launch({ executablePath: exe, headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); console.log(ok ? 'ok  ' : 'FAIL', what); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(ctx, url) {
  const p = await ctx.newPage();
  await p.setViewport({ width: 1280, height: 800 });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  p.on('dialog', (d) => d.accept());
  await p.goto(url, { waitUntil: 'networkidle0' });
  return p;
}
const idle = async (p) => { for (let i = 0; i < 400; i++) { if (await p.evaluate(() => !window.__sw.G.busy)) return; const skip = await p.$('.skip'); if (skip) await skip.click().catch(() => {}); await sleep(100); } throw new Error('stuck busy'); };
const playTurn = (p) => p.evaluate(async () => { const sw = window.__sw; sw.fast(); for (const a of sw.plan()) { await sw.act(a); if (sw.G.s.over) break; } });
const clickText = (p, sel, text) => p.evaluate((sel, text) => { const b = [...document.querySelectorAll(sel)].find((x) => x.textContent.includes(text)); if (b) b.click(); return !!b; }, sel, text);
const dialog = (p) => p.evaluate(() => ({ h2: document.querySelector('.dialog h2')?.textContent || '', link: document.querySelector('textarea.linkbox')?.value || '' }));
const waitFor = async (p, sel, ms = 20000) => { for (let t = 0; t < ms; t += 200) { if (await p.$(sel)) return true; const sk = await p.$('.skip'); if (sk) await sk.click().catch(() => {}); await sleep(200); } return false; };

const A = await browser.createBrowserContext(), B = await browser.createBrowserContext(), C = await browser.createBrowserContext();
// the host
let host = await open(A, `${URL}?api=${API}`);
await host.evaluate(() => localStorage.setItem('siegeworks:name', 'Dustin'));
await clickText(host, 'button', 'Play a friend'); await sleep(300);
await clickText(host, 'button.faction', 'Bloodbath'); await sleep(200);
await clickText(host, 'button', 'Start the match'); await sleep(1500); await idle(host);
await playTurn(host); await sleep(1500);
let d = await dialog(host);
const id = (d.link.match(/[?&]m=([a-z2-9]+)/) || [])[1];
check(d.h2 === 'Invite a friend' && id && d.link.length < 80, `the host gets a short link (${d.link})`);
// the friend
const friend = await open(B, `${d.link}&api=${API}`);
await sleep(800);
check(!!(await friend.$('.factions')), 'the friend opens it and gets the join screen');
await friend.evaluate(() => { const i = document.querySelector('.panel input'); i.value = 'Jeff'; i.dispatchEvent(new Event('input')); });
await clickText(friend, 'button.faction', 'Mech'); await sleep(200);
await clickText(friend, 'button', 'Join and take my turn'); await sleep(1500); await idle(friend);
await friend.evaluate(() => document.querySelector('.recap .btn')?.click());
await playTurn(friend); await sleep(1500);
d = await dialog(friend);
check(d.h2 === 'Turn sent' && d.link.includes(`m=${id}`), `the friend's turn goes to the server ("${d.h2}")`);
const srv = await (await fetch(`${API}/api/matches/${id}`)).json();
check(srv.joined && srv.rec.turns.length === 2, `the server has both turns (${srv.rec.turns.length})`);
// the host comes back to the main menu: it notices
await host.close();
host = await open(A, URL);
await sleep(2000);
const row = await host.evaluate(() => document.querySelector('.match-row')?.innerText.replace(/\s+/g, ' ') || '');
check(/Your turn/.test(row), `the host's menu shows it's their turn ("${row}")`);
await clickText(host, '.match-row button', 'Play');
check(await waitFor(host, '.recap'), "the friend's turn plays back for the host, with the recap");
await host.evaluate(() => document.querySelector('.recap .btn')?.click());
// a stranger with the link can only watch
const stranger = await open(C, `${URL}?m=${id}&api=${API}`);
await sleep(1500); await idle(stranger);
const st = await stranger.evaluate(() => ({ seat: window.__sw.G.seat, hand: document.querySelector('.hand')?.innerText || '' }));
check(st.seat === -1, `a stranger with the link watches (seat ${st.seat})`);
// the host's next turn, sent while the server is unreachable
await host.evaluate(() => localStorage.setItem('siegeworks:api', 'http://localhost:9'));
await host.reload({ waitUntil: 'networkidle0' }); await sleep(800);
await host.evaluate(() => { location.href = location.pathname; });
await sleep(800);
// the menu can't reach the server: the match opens from this device's copy
await clickText(host, '.match-row button', 'Play'); await sleep(1500); await idle(host);
check(await host.evaluate(() => window.__sw.G.mode === 'link' && !!window.__sw.G.s), 'with the server down, the match still opens from this device');
await host.evaluate(() => document.querySelector('.recap .btn')?.click());
await playTurn(host); await sleep(2500);
d = await dialog(host);
check(/Couldn't send/.test(d.h2), `with the server down the turn waits ("${d.h2}")`);
await host.evaluate((api) => localStorage.setItem('siegeworks:api', api), API);
await host.goto(URL, { waitUntil: 'networkidle0' }); await sleep(1500);
const row2 = await host.evaluate(() => document.querySelector('.match-row')?.innerText.replace(/\s+/g, ' ') || '');
check(/not sent yet/.test(row2), `the menu says the turn is not sent yet ("${row2}")`);
await clickText(host, '.match-row button', 'Send'); await sleep(3000); await idle(host);
const after = await (await fetch(`${API}/api/matches/${id}`)).json();
check(after.rec.turns.length === 3, `once the server is back, the turn goes through (${after.rec.turns.length} turns on the server)`);
await A.close(); await B.close(); await C.close();
console.log(errors.length ? '\n' + errors.join('\n') : '\nno page errors');
console.log(fails.length ? `${fails.length} failed` : 'all ok');
await browser.close();
process.exit(fails.length || errors.length ? 1 : 0);
