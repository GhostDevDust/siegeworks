// The flows added Dec 2026, through the real page in headless browsers:
//   settings, music loading; continuing a bot match after a reload; a friend match between two browsers where the joiner
//   sees the host's opening turn, leaves mid-turn and picks up where they left off; the recap of a friend's turn with
//   their message; a hostile name staying plain text; conceding.
//   node tools/flows.mjs   (start tools/serve.mjs first; PUPPETEER_DIR as for soak.mjs)
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_DIR || 'puppeteer-core');
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f));
const URL = process.env.URL || 'http://localhost:5178/';
const browser = await puppeteer.launch({ executablePath: exe, headless: 'new', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const errors = [], fails = [];
const check = (ok, what) => { if (!ok) fails.push(what); console.log(ok ? 'ok  ' : 'FAIL', what); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(ctx, url, w = 1280, h = 800) {
  const p = await ctx.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push('console: ' + m.text()); });
  p.on('dialog', (d) => d.accept());
  await p.goto(url, { waitUntil: 'networkidle0' });
  return p;
}
const idle = async (p) => { for (let i = 0; i < 400; i++) { if (await p.evaluate(() => !window.__sw.G.busy)) return; const skip = await p.$('.skip'); if (skip) await skip.click().catch(() => {}); await sleep(100); } throw new Error('stuck busy'); };
// play some of the current turn (n actions of the bot's plan, not the end) or all of it
const playSome = (p, n = Infinity) => p.evaluate(async (n) => {
  const sw = window.__sw; sw.fast(); let k = 0;
  for (const a of sw.plan()) { if (a.t === 'end') break; if (k++ >= n) break; await sw.act(a); }
  return sw.G.acts.length;
}, n);
const endTurn = (p) => p.evaluate(async () => { const sw = window.__sw; sw.fast(); await sw.act({ t: 'end', keep: -1 }); });
const clickText = async (p, sel, text) => { const ok = await p.evaluate((sel, text) => { const b = [...document.querySelectorAll(sel)].find((x) => x.textContent.includes(text)); if (b) b.click(); return !!b; }, sel, text); return ok; };

// 1. settings and the music
{
  const ctx = await browser.createBrowserContext();
  const p = await open(ctx, URL);
  await p.mouse.click(5, 5); // (a gesture: lets the audio start)
  check(await clickText(p, 'button', 'Settings'), 'the title has Settings');
  await sleep(300);
  const st = await p.evaluate(() => ({ sliders: document.querySelectorAll('.settings input[type=range]').length, rows: document.querySelectorAll('.settings .setrow').length }));
  check(st.sliders === 2 && st.rows >= 7, `settings: music and sound sliders, ${st.rows} rows`);
  const music = await p.evaluate(async () => { const r = await fetch('audio/music/siegeworks-raise-the-walls.ogg'); return { ok: r.ok, type: r.headers.get('content-type'), size: (await r.arrayBuffer()).byteLength }; });
  check(music.ok && music.type === 'audio/ogg' && music.size > 100000, `the menu music is served (${music.type}, ${music.size} bytes)`);
  await ctx.close();
}

// 2. a bot match continues after the tab closes
{
  const ctx = await browser.createBrowserContext();
  let p = await open(ctx, URL);
  await p.evaluate(() => window.__sw.start({ mode: 'bot', factions: ['bb', 'mc'], names: ['Tester', 'Mech bot'], seed: 42, level: 'easy' }));
  await idle(p);
  await playSome(p); await endTurn(p); await idle(p); // a full round
  const n = await playSome(p, 2);
  const before = await p.evaluate(() => ({ turn: window.__sw.G.s.turn, units: window.__sw.G.s.units.length, cmd: window.__sw.G.s.players[0].cmd }));
  await p.close();
  p = await open(ctx, URL);
  check(await clickText(p, 'button', 'Continue'), 'the title offers Continue');
  await sleep(1500); await idle(p);
  const after = await p.evaluate(() => ({ turn: window.__sw.G.s.turn, units: window.__sw.G.s.units.length, cmd: window.__sw.G.s.players[0].cmd, mode: window.__sw.G.mode }));
  check(after.mode === 'bot' && after.turn === before.turn && after.units === before.units && after.cmd === before.cmd, `continued where it was (turn ${after.turn}, ${after.units} units, ${after.cmd} Command; ${n} actions in)`);
  await ctx.close();
}

// 3. a friend match by link, between two browsers
{
  const A = await browser.createBrowserContext(), B = await browser.createBrowserContext();
  let host = await open(A, URL);
  await host.evaluate(() => localStorage.setItem('siegeworks:name', 'Dustin'));
  await clickText(host, 'button', 'Play a friend'); await sleep(300);
  await clickText(host, 'button.faction', 'Mech'); await sleep(200);
  await clickText(host, 'button', 'Start the match'); await sleep(1500); await idle(host);
  await playSome(host); await endTurn(host); await sleep(800);
  // the host's line for their turn
  check(await clickText(host, '.saybox .chip', 'Your move!'), 'the share dialog has quick lines');
  await sleep(600);
  const link1 = await host.evaluate(() => document.querySelector('textarea.linkbox').value);
  // the friend: a hostile name, then their first turn, then they leave halfway
  const fr = await open(B, link1);
  await sleep(800);
  check(!!(await fr.$('.factions')), 'the friend gets the join screen');
  await fr.evaluate(() => { const i = document.querySelector('.panel input'); i.value = '<img src=x onerror="window.__pwned=1">Jeff'; i.dispatchEvent(new Event('input')); });
  await clickText(fr, 'button.faction', 'Farsiders'); await sleep(200);
  await clickText(fr, 'button', 'Join and take my turn');
  await sleep(1200);
  const sawReplay = await fr.evaluate(() => window.__sw.G.busy || !!document.querySelector('.skip'));
  await idle(fr);
  check(sawReplay, "the friend watches the host's opening turn first");
  const recap1 = await fr.evaluate(() => document.querySelector('.recap')?.innerText || '');
  check(/Your move!/.test(recap1) && /Played/.test(recap1), `the friend sees the host's line and a recap ("${recap1.replace(/\s+/g, ' ').slice(0, 90)}…")`);
  await clickText(fr, '.recap button', 'Your turn'); await sleep(300);
  const done = await playSome(fr, 2);
  await fr.close();
  const fr2 = await open(B, URL);
  const row = await fr2.evaluate(() => document.querySelector('.match-row')?.innerText || '');
  check(/Your turn/.test(row), `the friend's menu says it's their turn ("${row.replace(/\s+/g, ' ')}")`);
  await clickText(fr2, '.match-row button', 'Play'); await sleep(1500); await idle(fr2);
  const resumed = await fr2.evaluate(() => ({ acts: window.__sw.G.acts.length, joined: window.__sw.G.s.players[1].joined, name: window.__sw.G.s.players[1].name }));
  check(resumed.joined && resumed.acts === done, `picked up mid-turn: joined, ${resumed.acts} of ${done} actions kept`);
  check(!/[<>"]/.test(resumed.name), `the hostile name is plain text ("${resumed.name}")`);
  await playSome(fr2); await endTurn(fr2); await sleep(800);
  await fr2.evaluate(() => { const i = document.querySelector('.saybox input'); i.value = 'Ha! <b>bold</b>'; i.dispatchEvent(new Event('change')); });
  await sleep(600);
  const link2 = await fr2.evaluate(() => document.querySelector('textarea.linkbox').value);
  // back to the host: their friend's turn plays back, then the recap
  await host.close();
  const host2 = await open(A, link2);
  for (let i = 0; i < 100 && !(await host2.$('.recap')); i++) { const sk = await host2.$('.skip'); if (sk) await sk.click().catch(() => {}); await sleep(200); }
  host = host2;
  const recap2 = await host.evaluate(() => ({ text: document.querySelector('.recap')?.innerText || '', html: document.querySelector('.recap')?.innerHTML || '' }));
  check(/Ha! bbold\/b/.test(recap2.text) && !/<b>bold/.test(recap2.html), `the host sees the friend's line, as plain text ("${(recap2.text.match(/“?Ha![^\n]*/) || [''])[0]}")`);
  check(/HP/.test(recap2.text), 'the recap shows the Kings');
  // hover over every unit's info: nothing runs
  await host.evaluate(() => { const s = window.__sw.G.s; for (const u of s.units) { window.__sw.select({ kind: 'inspect', uid: u.uid }); } });
  check(!(await host.evaluate(() => window.__pwned)) && !(await fr2.evaluate(() => window.__pwned)), 'no script from the name ran');
  // the host concedes
  await clickText(host, '.recap button', 'Your turn'); await sleep(300);
  await host.click('.iconbtn'); await sleep(300);
  check(await clickText(host, '.dialog button', 'Concede'), 'the menu has Concede');
  await sleep(2500);
  const end = await host.evaluate(() => ({ over: window.__sw.G.s.over, winner: window.__sw.G.s.winner, conceded: window.__sw.G.s.conceded, share: document.querySelector('.dialog h2')?.textContent }));
  check(end.over && end.winner === 1 && end.conceded === 0, `conceding ends it: ${JSON.stringify(end)}`);
  await A.close(); await B.close();
}

// 4. the training match walks you through
{
  const ctx = await browser.createBrowserContext();
  const p = await open(ctx, URL);
  check(await clickText(p, 'button', 'Training match'), 'the title has the training match');
  await sleep(1500); await idle(p);
  const step = () => p.evaluate(() => ({ n: document.querySelector('.coach.training .stepno')?.textContent || '', txt: document.querySelector('.coach.training .txt')?.textContent || '' }));
  let st = await step();
  check(/Training 1 /.test(st.n), `step 1 shows (${st.n})`);
  await clickText(p, '.coach.training button', 'Next'); await sleep(200);
  st = await step(); check(/Play a card/.test(st.txt), `then: play a card (${st.n})`);
  await p.evaluate(async () => { const sw = window.__sw; sw.fast(); const a = sw.plan().find((x) => x.t === 'play'); await sw.act(a); });
  await sleep(300); st = await step(); check(/End turn/.test(st.txt), `after playing a card: end your turn (${st.n})`);
  await p.screenshot({ path: 'shots/new-training.png' });
  await endTurn(p); await idle(p); await sleep(400);
  st = await step(); check(/Move a piece/.test(st.txt), `after the bot's turn: move a piece (${st.n})`);
  const lvl = await p.evaluate(() => window.__sw.G.level);
  check(lvl === 'easy', `the bot is on easy (${lvl})`);
  await ctx.close();
}

console.log(errors.length ? '\n' + errors.join('\n') : '\nno page errors');
console.log(fails.length ? `${fails.length} failed` : 'all ok');
await browser.close();
process.exit(fails.length || errors.length ? 1 : 0);
