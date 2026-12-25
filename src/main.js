// Siegeworks in the browser: menus, the board, input, animations, and the three ways to play
// (the bot, pass and play, and a friend by link).
import { CARDS, FACTIONS, COLOSSUS, DECKS, RARITY_MAX, RARITY_NAMES, FORT_BUDGET, FORT_PIECES, DEFAULT_FORTS } from './cards.js';
import * as E from './engine.js';
import { botTurn, deckForLevel } from './bot.js';
import * as L from './link.js';
import * as PF from './profile.js';
import { h, esc, artUrl, leaderUrl, unitArt, ICONS, cardEl, unitCardEl, leaderEl, keywordList, unitStatus } from './ui.js';
import { sfx, unlock, isMuted, setMuted, music, volume, setVolume } from './sfx.js';
import { createBoard3D, isCalm, setCalm } from './board3d.js';
import { recap } from './recap.js';
import * as N from './net.js';

const app = document.getElementById('app');
const NAME_KEY = 'siegeworks:name', LEVEL_KEY = 'siegeworks:level', PACE_KEY = 'siegeworks:pace', TIPS_KEY = 'siegeworks:tips', THREAT_KEY = 'siegeworks:threats';
const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const G = {
  mode: null, s: null, view: 0, seat: 0, human: [true, true], rec: null, setup: null,
  level: localStorage.getItem(LEVEL_KEY) || 'medium', matchKey: null, profile: PF.loadProfile(),
  undo: [], acts: [], sel: null, pinned: -1, busy: false, speed: 1, confirmEnd: false,
  el: null, tok: new Map(), names: {}, logLines: [], threats: localStorage.getItem(THREAT_KEY) !== '0',
  pace: Number(localStorage.getItem(PACE_KEY)) || 1, // 1 = normal animations, 0.5 = fast
  hover: -1, hoverUid: null, coach: null, titleB3: null,
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms * G.speed * G.pace));

window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#m=') && !G.busy) openFromHash(); });
window.addEventListener('resize', () => { if (G.el) { layout(); render(); } if (G.fortResize) G.fortResize(); if (G.titleResize) G.titleResize(); });
// Keys on a computer: 1-9 pick a card, Esc cancels (or closes a dialog), Z undoes, Space or Enter ends the turn, L the leader power
window.addEventListener('keydown', (e) => {
  const t = e.target, tag = t && t.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
  if (e.key === 'Escape') {
    const ov = [...document.querySelectorAll('.overlay.closable')].pop();
    if (ov) ov.remove();
    else if (G.el && (G.sel || G.confirmEnd)) { G.sel = null; G.confirmEnd = false; render(); }
    return;
  }
  if (!G.el || !G.s || document.querySelector('.overlay')) return; // a dialog is open: leave the keys to it
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'z' || e.key === 'Z') { undo(); return; }
  if (e.key === 'l' || e.key === 'L') { onLeader(); return; }
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    if (tag === 'BUTTON') t.blur(); // don't also press whichever button was clicked last
    if (!e.repeat) onEnd();
    return;
  }
  if (/^[1-9]$/.test(e.key) && myTurn()) { const i = Number(e.key) - 1; if (i < G.s.players[G.s.active].hand.length) onCard(i); }
});
// Test hooks for the screenshot script
window.__sw = {
  G, E, start: (o) => startLocal(o),
  // play n turns instantly with the bot on both sides (for screenshots and soak tests)
  autoplay(n) { for (let k = 0; k < n && !G.s.over; k++) botTurn(G.s); G.view = G.mode === 'hotseat' ? G.s.active : G.view; render(); },
  select(sel) { G.sel = sel; render(); },
  act: (a, o) => act(a, o),
  fast() { G.speed = 0.02; },
  result() { showResult(); },
  // where a tile is on the screen (page coordinates), so a test can click it like a person would
  tileScreen(r, c) { const rect = G.el.board.getBoundingClientRect(); const [x, y] = G.b3.screenOfTile(r, c); return [rect.left + x, rect.top + y]; },
  fortTileScreen(r, c) { const rect = document.querySelector('.fort3d').getBoundingClientRect(); const [x, y] = G.fortB3.screenOfTile(r, c); return [rect.left + x, rect.top + y]; },
  // the bot's plan for whoever's turn it is, as a list of actions (the soak test plays them through the real UI)
  plan: () => botTurn(E.clone(G.s), { level: 'medium' }),
};


// ================= menus =================
function teardown() { // leave the game screen: stop the 3D board
  if (G.b3) { G.b3.dispose(); G.b3 = null; }
  if (G.titleB3) { G.titleB3.dispose(); G.titleB3 = null; G.titleResize = null; }
  document.querySelector('.title3d')?.remove();
  hideCoach();
  if (G.fortB3) { G.fortB3.dispose(); G.fortB3 = null; G.fortResize = null; }
  G.el = null;
}

function showTitle() {
  teardown();
  G.mode = null;
  music('walls');
  closeOverlays();
  if (location.hash || /[?&]m=/.test(location.search)) history.replaceState(null, '', location.pathname); // (the menu, not a match)
  const saved = Object.values(L.savedMatches()).sort((a, b) => b.updated - a.updated);
  app.replaceChildren(h('div.screen', {},
    h('div.menu-art', {}, ['bb', 'fs', 'mc'].map((f) => h('img', { src: leaderUrl(f), alt: FACTIONS[f].name }))),
    h('h1.logo', {}, 'SIEGEWORKS'),
    h('p.tagline', {}, 'Gods, aliens and war machines. One turn at a time.'),
    h('div.menu-buttons', {},
      localButton(),
      h('button.btn.primary', { onclick: () => showSetup('link') }, 'Play a friend', h('small', {}, 'Take your turn, send a link, they send one back')),
      h('button.btn', { onclick: () => showSetup('bot') }, 'Play the bot', h('small', {}, 'Practice against the computer')),
      h('button.btn', { onclick: startTraining }, 'Training match', h('small', {}, 'New? Learn the game step by step against an easy bot')),
      h('button.btn', { onclick: () => showSetup('hotseat') }, 'Pass and play', h('small', {}, 'Two players on one screen')),
      h('button.btn', { onclick: () => showFort() }, 'Your fortress', h('small', {}, 'Build the walls, towers and traps you start every match with')),
      h('button.btn', { onclick: () => showDecks() }, 'Your decks', h('small', {}, (() => { const c = PF.collectionCount(G.profile); return `${c.have} of ${c.max} cards collected · win cards by playing`; })())),
      h('button.btn', { onclick: showRules }, 'How to play'),
      h('button.btn', { onclick: showSettings }, 'Settings', h('small', {}, 'Music, sound, animations'))),
    saved.length ? matchList(saved) : null,
    h('p.tagline', { style: { marginTop: '14px', fontSize: '12px' } }, 'A Ghost Dev Dust prototype')));
  titleDiorama();
  refreshServerMatches();
}

// Behind the main menu: a match a few rounds in, turning slowly on the table
function titleDiorama() {
  const host = h('div.title3d');
  document.body.prepend(host);
  setTimeout(() => {
    if (!host.isConnected) return;
    const fs = ['bb', 'fs', 'mc'], a = fs[Math.floor(Math.random() * 3)], b = fs[(fs.indexOf(a) + 1 + Math.floor(Math.random() * 2)) % 3];
    const s = E.newGame({ seed: (Math.random() * 2 ** 31) | 0, factions: [a, b], names: ['A', 'B'], forts: [DEFAULT_FORTS[a], DEFAULT_FORTS[b]] });
    try { for (let k = 0; k < 7 && !s.over; k++) botTurn(s, { level: 'easy' }); } catch { /* a backdrop: whatever got played is fine */ }
    const b3 = G.titleB3 = createBoard3D(host, { framing: 'menu' });
    G.titleResize = () => b3.resize(window.innerWidth, window.innerHeight);
    G.titleResize();
    b3.sync(s, { me: 0, showTraps: false, ready: new Set(), done: new Set(), sel: null, info: () => ({ hp: '', icons: '' }) });
    requestAnimationFrame(() => host.classList.add('on'));
  }, 60);
}

function localButton() {
  const m = localSaved();
  if (!m) return null;
  let sub = '';
  try {
    const s = E.newGame({ seed: m.setup.seed, factions: m.setup.factions, names: m.setup.names, decks: m.setup.decks, forts: m.setup.forts });
    for (const a of m.acts) E.apply(s, a);
    if (s.over) return null;
    sub = `${m.setup.mode === 'bot' ? `vs the ${FACTIONS[m.setup.factions[1]].name} bot` : `${s.players[0].name} vs ${s.players[1].name}`} · round ${Math.min(E.RULES.rounds, Math.ceil(s.turn / 2))} of ${E.RULES.rounds}`;
  } catch { return null; }
  return h('button.btn.primary', { onclick: continueLocal }, 'Continue', h('small', {}, sub));
}

function matchList(saved) {
  const rows = saved.map((m) => {
    let status = '', yours = false, title = 'Match';
    try {
      const s = L.rebuild(m.rec), opp = s.players[1 - Math.max(0, m.seat)];
      title = `vs ${opp.joined ? opp.name : 'a friend'}${opp.faction ? ' (' + FACTIONS[opp.faction].name + ')' : ''}`;
      if (m.seat < 0) { title = `${s.players[0].name} vs ${s.players[1].joined ? s.players[1].name : '…'}`; status = s.over ? `${s.players[s.winner].name} won` : 'Watching'; }
      else if (m.unsent === m.rec.turns.length) { status = 'Your turn is not sent yet'; yours = true; }
      else if (s.over) status = s.winner === m.seat ? 'You won' : `${opp.name} won`;
      else if (s.awaitingJoin && m.seat === 1) { status = m.pending?.[0]?.t === 'join' ? 'Your turn (in progress)' : 'Your turn: pick your faction'; yours = true; }
      else if (s.awaitingJoin) status = 'Invite sent: waiting for them to join';
      else if (s.active === m.seat) { status = 'Your turn'; yours = true; }
      else status = `Waiting for ${opp.name}`;
      status += ` · round ${Math.ceil(s.turn / 2)}`;
    } catch { status = 'Unreadable'; }
    return h('div.match-row' + (yours ? '.yours' : ''), {},
      h('div.what', {}, h('b', {}, title), h('small', {}, status)),
      h('button.btn.small' + (yours ? '.primary' : ''), { onclick: () => openSaved(m) }, m.unsent === m.rec.turns.length ? 'Send' : yours ? 'Play' : 'Open'),
      h('button.btn.small', { title: 'Forget this match', onclick: () => { if (confirm('Forget this match on this device?')) { L.forgetMatch(m.id); showTitle(); } } }, '✕'));
  });
  return h('div.matches', {}, h('h3', {}, 'Your matches'), rows);
}

function factionGrid(selected, onPick) {
  return h('div.factions', {}, Object.values(FACTIONS).map((f) => {
    const sample = Object.values(CARDS).filter((c) => c.faction === f.id).slice(0, 6);
    return h(`button.faction.f-${f.id}${selected === f.id ? '.on' : ''}`, { onclick: () => onPick(f.id) },
      h('div.hero', { style: { backgroundImage: `url(${leaderUrl(f.id)})` } }),
      h('div.body', {},
        h('h4', {}, f.name), h('div.tag', {}, f.tag), h('p', {}, f.blurb),
        h('div.lead', {}, `Leader: ${f.leader.name}. ${f.leader.power}: ${f.leader.text}`),
        h('div.strip', {}, sample.map((c) => h('img', { src: artUrl(c.id), alt: c.name, title: c.name })))));
  }));
}

function factionChips(selected, onPick, withRandom) {
  const chips = Object.values(FACTIONS).map((f) => h('button.chip' + (selected === f.id ? '.on' : ''), { onclick: () => onPick(f.id) }, h('img', { src: leaderUrl(f.id) }), f.name));
  if (withRandom) chips.unshift(h('button.chip.random' + (selected === 'random' ? '.on' : ''), { onclick: () => onPick('random') }, 'Random'));
  return h('div.chips', {}, chips);
}

function showSetup(mode) {
  teardown();
  music('walls');
  const st = { a: null, b: mode === 'bot' ? 'random' : null, nameA: localStorage.getItem(NAME_KEY) || '', nameB: '' };
  const draw = () => {
    const ready = st.a && st.b;
    const nameIn = (key, ph) => h('input', { type: 'text', value: st[key], placeholder: ph, maxlength: 24, oninput: (e) => { st[key] = e.target.value; } });
    const parts = [h('h1.logo', { style: { fontSize: 'clamp(30px,6vw,48px)' } }, 'SIEGEWORKS')];
    if (mode === 'link') {
      parts.push(h('div.panel', {},
        h('h3', {}, 'Play a friend'),
        h('p', { style: { color: 'var(--muted)', marginTop: 0 } }, 'You take the first turn, then the game gives you a link to send. Your friend picks their faction when they open it, takes their turn, and sends a link back. No accounts.'),
        h('div.row', {}, h('span', {}, 'Your name'), nameIn('nameA', 'Your name')),
        h('div.seat-label', { style: { marginTop: '14px' } }, 'Your faction'), factionGrid(st.a, (f) => { st.a = f; st.b = 'friend'; draw(); })));
    } else if (mode === 'bot') {
      parts.push(h('div.panel', {}, h('div.seat-label', {}, 'Your faction'), factionGrid(st.a, (f) => { st.a = f; draw(); })));
      parts.push(h('div.panel', {}, h('div.seat-label', {}, 'The bot plays'), factionChips(st.b, (f) => { st.b = f; draw(); }, true),
        h('div.seat-label', { style: { marginTop: '14px' } }, 'Difficulty'),
        h('div.chips', {}, Object.entries(LEVELS).map(([k, name]) => h('button.chip.random' + (G.level === k ? '.on' : ''), { onclick: () => { G.level = k; localStorage.setItem(LEVEL_KEY, k); draw(); } }, name))),
        h('p', { style: { color: 'var(--muted)', fontSize: '13px', margin: '8px 0 0' } },
          G.level === 'easy' ? 'Easy: makes mistakes and sometimes ends its turn early.' : G.level === 'hard' ? 'Hard: hunts your King, guards its own, and brings cards you haven’t unlocked yet.' : 'Medium: plays sensibly and protects its King.')));
    } else {
      parts.push(h('div.panel', {}, h('div.row', {}, h('span.seat-label', {}, 'Player 1 (goes first)'), nameIn('nameA', 'Player 1')), factionGrid(st.a, (f) => { st.a = f; draw(); })));
      parts.push(h('div.panel', {}, h('div.row', {}, h('span.seat-label', {}, 'Player 2'), nameIn('nameB', 'Player 2')), factionChips(st.b, (f) => { st.b = f; draw(); })));
    }
    parts.push(h('div.actionbar', {},
      h('button.btn', { onclick: showTitle }, 'Back'),
      h('button.btn.primary', { disabled: !ready, onclick: () => go() }, !st.a ? 'Pick a faction' : mode === 'link' ? 'Start the match' : 'Start')));
    const y = window.scrollY;
    app.replaceChildren(h('div.screen', {}, parts));
    window.scrollTo(0, y);
  };
  const go = () => {
    if (st.nameA) localStorage.setItem(NAME_KEY, st.nameA.trim());
    const seed = (Math.random() * 2 ** 31) | 0;
    if (mode === 'link') {
      const rec = L.newRecord({ seed, faction: st.a, name: st.nameA.trim() || 'Player 1', deck: PF.deckFor(G.profile, st.a), fort: PF.fortFor(G.profile, st.a) });
      L.saveMatch(rec, 0, { seen: 0 });
      startLink(rec, 0);
    } else {
      const b = st.b === 'random' ? ['bb', 'fs', 'mc'][Math.floor(Math.random() * 3)] : st.b;
      const names = mode === 'bot' ? [st.nameA.trim() || 'You', `${FACTIONS[b].name} bot`] : [st.nameA.trim() || 'Player 1', st.nameB.trim() || 'Player 2'];
      const decks = mode === 'bot' ? [PF.deckFor(G.profile, st.a), deckForLevel(G.level, b)] : [null, null];
      const forts = [PF.fortFor(G.profile, st.a), DEFAULT_FORTS[b]];
      startLocal({ mode, factions: [st.a, b], names, seed, decks, forts, level: G.level });
    }
  };
  draw();
}

function showJoin(rec, { server = false } = {}) {
  teardown();
  music('walls');
  const st = { f: null, name: localStorage.getItem(NAME_KEY) || '' };
  const host = `${rec.n0} (${FACTIONS[rec.f0].name})`;
  const draw = () => app.replaceChildren(h('div.screen', {},
    h('h1.logo', { style: { fontSize: 'clamp(30px,6vw,48px)' } }, 'SIEGEWORKS'),
    h('div.panel', {},
      h('h3', {}, `${host} challenged you to a siege`),
      h('p', { style: { color: 'var(--muted)', marginTop: 0 } }, 'Pick your faction and take your turn. When you end it, you get a link to send back. New here? Read How to play first.'),
      h('div.row', {}, h('span', {}, 'Your name'), h('input', { type: 'text', value: st.name, maxlength: 24, placeholder: 'Your name', oninput: (e) => { st.name = e.target.value; } }),
        h('button.btn.small', { onclick: showRules }, 'How to play')),
      h('div.seat-label', { style: { marginTop: '14px' } }, 'Your faction'),
      factionGrid(st.f, (f) => { st.f = f; draw(); })),
    h('div.actionbar', {}, h('button.btn', { onclick: showTitle }, 'Not now'),
      h('button.btn.primary', { disabled: !st.f, onclick: () => {
        const name = st.name.trim() || 'Player 2';
        localStorage.setItem(NAME_KEY, name);
        startLink(rec, 1, { server, join: { t: 'join', faction: st.f, name, deck: PF.deckFor(G.profile, st.f), fort: PF.fortFor(G.profile, st.f) } });
      } }, st.f ? 'Join and take my turn' : 'Pick a faction'))));
  draw();
}

// ================= starting games =================
function startLocal({ mode, factions, names, seed, decks = [null, null], forts = [null, null], level = G.level, resume = null, training = false }) {
  G.tutorial = training ? { step: 0, did: {}, shown: -1 } : null;
  G.mode = mode; G.setup = { mode, factions, names, decks, forts, level };
  G.level = level; G.matchKey = 'b' + seed;
  G.s = resume ? resume.s : E.newGame({ seed, factions, names, decks, forts });
  G.human = mode === 'bot' ? [true, false] : [true, true];
  G.view = mode === 'hotseat' ? G.s.active : 0; G.seat = 0; G.rec = null;
  G.local = { v: 1, setup: { ...G.setup, seed }, acts: resume ? resume.acts.slice() : [], updated: Date.now() };
  saveLocal();
  beginGame();
  banner(mode === 'hotseat' ? `${G.s.players[G.s.active].name}'s turn` : 'Your turn', resume ? 'Picking up where you left off' : '');
  if (resume && !G.human[G.s.active]) botPlays();
}

async function startLink(rec, seat, { join, server = false } = {}) {
  G.tutorial = null;
  const saved = L.savedMatches()[rec.id];
  G.server = !!(server || saved?.server); // a match the match server keeps (short ?m= links), or one that travels in links
  G.mode = 'link'; G.rec = rec; G.seat = seat; G.view = Math.max(0, seat); G.human = [true, true]; G.setup = null; G.local = null; G.lastRecap = null; G.matchKey = 'l' + rec.id;
  const seen = saved?.seen ?? 0;
  const n = rec.turns.length;
  // what you'd already done this turn before you closed the tab (saved as you go), if this is still that turn
  let pending = !join && saved?.pendingAt === n && Array.isArray(saved.pending) ? saved.pending.slice() : [];
  if (!join && pending[0]?.t === 'join') join = pending.shift();
  if (!join && seat === 1 && L.rebuild(rec).awaitingJoin) return showJoin(rec); // you opened the invite but never picked a faction
  const replayLast = n > 0 && n > seen && L.rebuild(rec).active === seat; // (a joiner sees the host's opening turn too)
  G.s = L.rebuild(rec, replayLast ? n - 1 : n);
  beginGame();
  if (G.server) history.replaceState(null, '', location.pathname + '?m=' + rec.id);
  else history.replaceState(null, '', location.pathname + location.search + '#m=' + (await L.encode(rec)));
  L.saveMatch(rec, seat, { seen: n, ...(G.server ? { server: true } : {}) });
  if (seat < 0) banner('Watching', `${rec.n0}'s match`);
  if (replayLast) {
    const opp = G.s.players[1 - seat].name || 'Your friend';
    G.busy = true; render(); // nothing to touch until their turn has played back
    banner(`${opp}'s turn`);
    await wait(900);
    const skip = skipButton(), before = E.clone(G.s), events = [];
    for (const a of rec.turns[n - 1]) {
      const ev = E.apply(G.s, a);
      events.push(...ev);
      if (a.t === 'join') G.names = {};
      await animate(ev, { replay: true });
      render();
      await wait(140);
    }
    skip.remove(); G.speed = 1; G.busy = false;
    render();
    const last = rec.turns[n - 1], msg = last.find((a) => a.t === 'end')?.msg || '';
    G.lastRecap = recap({ before, after: G.s, events, viewer: seat, msg });
    if (!G.s.over) showRecap(G.lastRecap); // (on top of a board that is already yours to play)
  }
  if (join) { E.apply(G.s, join); G.acts = [join]; }
  for (const a of pending) { try { E.apply(G.s, a); G.acts.push(a); } catch { break; } } // pick up where you left off
  if (join || pending.length) { savePending(); render(); banner('Your turn', pending.length ? 'Picking up where you left off' : ''); }
  if (G.s.over) return showResult();
  if (G.server && saved?.unsent === rec.turns.length && seat >= 0) return resend(); // a turn of yours the server never got
  if (G.s.active !== seat && seat >= 0) showShare(await linkOf(), true);
}
const linkOf = async () => (G.server ? N.shortLink(G.rec.id) : L.linkFor(G.rec));

// ---- the match server (src/net.js, worker/). Opening a short link: the server's copy, unless this device has a turn
// the server hasn't got yet. Not your match: you can watch it.
async function openFromServer(id) {
  let data;
  const saved = L.savedMatches()[id];
  try { data = await N.getMatch(id); }
  catch (err) {
    if (saved && err.status !== 404) { // can't reach it: play from this device's copy; your turn goes when it's back
      toast("Can't reach the match server: playing from this device's copy. Your turn will be sent when it's back.", 'info');
      return startLink(saved.rec, saved.seat, { server: true });
    }
    showTitle(); toast(err.status === 404 ? "That match doesn't exist. Check the link." : "Couldn't reach the match server. Try again in a bit."); return;
  }
  let rec = data.rec;
  if (saved && saved.rec.turns.length > rec.turns.length) rec = saved.rec;
  let s;
  try { s = L.rebuild(rec); } catch { showTitle(); toast("That match didn't add up."); return; }
  let seat = saved?.seat;
  if (seat == null) seat = data.joined ? -1 : 1;
  const midJoin = saved?.pendingAt === rec.turns.length && saved.pending?.[0]?.t === 'join';
  if (s.awaitingJoin && seat === 1 && !midJoin) return showJoin(rec, { server: true });
  return startLink(rec, seat, { server: true });
}
// hand the turn you just played to the server: 'sent' | 'conflict' (the match moved on) | 'offline'
async function sendServer(turn) {
  const id = G.rec.id, saved = L.savedMatches()[id] || {}, n = G.rec.turns.length;
  try {
    if (n === 1 && G.seat === 0 && !saved.token) { // the host's first turn makes the match
      const r = await N.createMatch(G.rec);
      L.forgetMatch(id); G.rec.id = r.id; G.matchKey = 'l' + r.id; G.server = true;
      L.saveMatch(G.rec, 0, { seen: n, server: true, token: r.token });
    } else if (G.seat === 1 && !saved.token) { // the friend's first turn: joining
      const r = await N.joinMatch(id, turn);
      L.saveMatch(G.rec, 1, { token: r.token, server: true });
    } else await N.sendTurn(id, G.seat, saved.token, n - 1, turn);
    L.saveMatch(G.rec, G.seat, { unsent: null });
    const t = L.savedMatches()[G.rec.id].token;
    N.registerPush(G.rec.id, G.seat, t); // (only if pings are already on in this browser)
    history.replaceState(null, '', location.pathname + '?m=' + G.rec.id);
    return 'sent';
  } catch (err) {
    if (err.status === 409) return 'conflict';
    if (G.server) L.saveMatch(G.rec, G.seat, { unsent: n });
    return 'offline';
  }
}
// after your turn (or the last one), on a server match or a brand-new one when there's a server
async function deliver(turn, final = false) {
  if (N.online() && (G.server || (G.seat === 0 && G.rec.turns.length === 1))) {
    const r = await sendServer(turn);
    if (r === 'sent') return showShare(N.shortLink(G.rec.id), false, final);
    if (r === 'conflict') { toast('The match moved on without this turn. Loading it again.'); return openFromServer(G.rec.id); }
    if (G.server) return showUnsent();
  }
  const url = await L.linkFor(G.rec); // no server: the whole match goes in the link
  history.replaceState(null, '', '#' + url.split('#')[1]);
  return showShare(url, false, final);
}
function showUnsent() {
  const ov = overlay(h('div.dialog', {}, h('h2', {}, "Couldn't send your turn"),
    h('p', {}, "The match server didn't answer. Your turn is saved on this device: try again now, or open the match from the main menu later and it goes then."),
    h('div.row', {}, h('button.btn.primary', { onclick: () => { ov.remove(); resend(); } }, 'Try again'),
      h('button.btn', { onclick: () => { ov.remove(); showTitle(); } }, 'Main menu'))));
}
async function resend() {
  const r = await sendServer(G.rec.turns[G.rec.turns.length - 1]);
  if (r === 'sent') { toast('Turn sent.', 'info'); return G.s.over ? showResult() : showShare(N.shortLink(G.rec.id)); }
  if (r === 'conflict') { toast('The match moved on without this turn. Loading it again.'); return openFromServer(G.rec.id); }
  showUnsent();
}
// a friend match remembers the turn you're in the middle of, so closing the tab doesn't lose it
function savePending() { if (G.mode === 'link' && G.rec) L.saveMatch(G.rec, G.seat, { pending: G.acts, pendingAt: G.rec.turns.length }); }

function openSaved(m) {
  history.replaceState(null, '', location.pathname + location.search);
  if (m.server && N.online()) return openFromServer(m.id);
  startLink(m.rec, m.seat);
}
// server matches on the main menu: fetch any turns played since, then show the list again
async function refreshServerMatches() {
  const saved = Object.values(L.savedMatches()).filter((m) => m.server);
  if (!saved.length || !N.online()) return;
  let changed = false;
  try {
    const { matches } = await N.matchStatus(saved.map((m) => m.id));
    for (const st of matches) {
      const m = saved.find((x) => x.id === st.id);
      if (!m || st.turns <= m.rec.turns.length) continue;
      const { rec } = await N.getMatch(st.id);
      L.saveMatch(rec, m.seat, {}); changed = true;
    }
  } catch { return; }
  const list = document.querySelector('.matches');
  if (changed && list && G.mode === null) list.replaceWith(matchList(Object.values(L.savedMatches()).sort((a, b) => b.updated - a.updated)));
}

// ---- bot and pass-and-play matches are saved as you go (one at a time), so a closed tab can be continued
const LOCAL_KEY = 'siegeworks:local';
const localSaved = () => { try { const m = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); return m && m.v === 1 ? m : null; } catch { return null; } };
function saveLocal() {
  if (!G.local) return;
  if (G.s?.over) { localStorage.removeItem(LOCAL_KEY); return; }
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(G.local)); } catch { /* storage full: not worth breaking the game */ }
}
function recordLocal(a) { if (G.local) { G.local.acts.push(a); G.local.updated = Date.now(); saveLocal(); } }
function continueLocal() {
  const m = localSaved();
  if (!m) return showTitle();
  let s;
  try { s = E.newGame({ seed: m.setup.seed, factions: m.setup.factions, names: m.setup.names, decks: m.setup.decks, forts: m.setup.forts }); for (const a of m.acts) E.apply(s, a); }
  catch { localStorage.removeItem(LOCAL_KEY); toast("That match couldn't be continued."); return showTitle(); }
  startLocal({ ...m.setup, resume: { s, acts: m.acts } });
}

async function openFromHash() {
  let rec;
  try { rec = await L.decode(location.hash.slice(3)); } catch (err) { showTitle(); toast(/older version/.test(err.message) ? 'That match is from the first version of the game (with Keeps). Start a new one.' : "That match link didn't open. Ask for a fresh one."); return; }
  const saved = L.savedMatches()[rec.id];
  if (saved && saved.rec.turns.length > rec.turns.length) rec = saved.rec; // this device has a newer copy
  let s;
  try { s = L.rebuild(rec); } catch { showTitle(); toast("That match link didn't add up. Ask for a fresh one."); return; }
  let seat = saved?.seat;
  if (seat == null) seat = s.awaitingJoin ? 1 : s.active;
  const midJoin = saved?.pendingAt === rec.turns.length && saved.pending?.[0]?.t === 'join'; // they'd picked a faction and started
  if (s.awaitingJoin && seat === 1 && !midJoin) return showJoin(rec);
  startLink(rec, seat);
}

function beginGame() {
  teardown();
  music('clock');
  G.undo = []; G.acts = []; G.sel = null; G.pinned = -1; G.busy = false; G.speed = 1; G.confirmEnd = false; G.hover = -1; G.hoverUid = null;
  G.names = {}; G.logLines = [];
  buildGame();
  layout();
  render();
}

// ================= the game screen =================
function buildGame() {
  closeOverlays();
  const board = h('div.board3d');
  const el = G.el = {
    board,
    oppWho: h('div.who'), oppPills: h('div.pills'),
    enemyKeep: h('div.keepbar.enemy', { onclick: () => onLifeBar(1 - G.view) }), myKeep: h('div.keepbar.mine', { onclick: () => onLifeBar(G.view) }),
    strip: h('div.strip-info', { onclick: openInfoModal }), info: h('div.info'), log: h('div.log'),
    leader: h('button.leaderbtn', { onclick: onLeader }), cmd: h('div.cmd'),
    undo: h('button.btn.small', { onclick: undo }, 'Undo'), end: h('button.btn.endturn', { onclick: onEnd }, 'End turn'),
    hand: h('div.hand'), wrap: h('div.boardwrap', {}, board),
  };
  app.replaceChildren(h('div.game', {},
    h('header.bar.top', {}, h('button.iconbtn', { onclick: showMenu, title: 'Menu' }, '☰'), el.oppWho, el.oppPills),
    h('main.table', {},
      h('section.arena', {}, el.enemyKeep, el.wrap, el.myKeep, el.strip),
      h('aside.side', {}, el.info, el.log)),
    h('footer.dock', {}, h('div.controls', {}, el.leader, el.cmd, el.undo, el.end), el.hand)));
  G.b3 = createBoard3D(board, {
    onTile: (r, c) => onTile(r, c),
    onHover: (k) => {
      if (k === G.hover || !G.s) return;
      G.hover = k;
      const u = k >= 0 ? E.unitAt(G.s, Math.floor(k / E.W), k % E.W) : null;
      const uid = u ? u.uid : null;
      if (uid !== G.hoverUid) { G.hoverUid = uid; if (!G.sel) renderInfo(); }
      if (G.b3) G.b3.setHighlights({ ...highlights(), hover: k });
    },
    speed: () => G.speed * G.pace,
  });
}

function layout() {
  const w = G.el.wrap.clientWidth, hgt = G.el.wrap.clientHeight;
  // on landscape screens the King bars float over the board's edges: keep the tiles clear of them
  const over = getComputedStyle(G.el.enemyKeep).position === 'absolute';
  G.b3.resize(w, hgt, over ? { top: G.el.enemyKeep.offsetHeight + 12, bottom: G.el.myKeep.offsetHeight + 12 } : {});
}

const has = (list, r, c) => list.some((t) => (Array.isArray(t) ? t[0] === r && t[1] === c : t.r === r && t.c === c));
const ownTurn = () => G.s && !G.s.over && !G.s.awaitingJoin && G.human[G.s.active] && G.s.active === G.view && (G.mode !== 'link' || G.s.active === G.seat);
const myTurn = () => !G.busy && ownTurn(); // your turn, and nothing is animating
const nameOf = (p) => G.s.players[p].name;

// ================= rendering =================
function render() {
  if (!G.el || !G.s) return;
  const s = G.s, me = G.view, foe = 1 - me, P = s.players[me], Q = s.players[foe];
  const round = Math.min(E.RULES.rounds, Math.max(1, Math.ceil(s.turn / 2)));
  for (const u of s.units) G.names[u.uid] = { name: CARDS[u.card].name, owner: u.owner };
  // top bar: the opponent
  const qf = Q.faction;
  G.el.oppWho.replaceChildren(qf ? h('img', { src: leaderUrl(qf) }) : h('img', { src: 'art/cards/leader_bb.jpg', style: { filter: 'grayscale(1)' } }),
    h('div', {}, h('b', {}, Q.joined ? Q.name : 'Waiting for a friend'), h('small', {}, qf ? FACTIONS[qf].name : 'Not joined yet')));
  const turnTxt = s.over ? 'Game over' : s.awaitingJoin ? 'Waiting to join' : s.active === me ? (G.mode === 'hotseat' ? `${P.name}'s turn` : 'Your turn') : `${nameOf(s.active)}'s turn`;
  G.el.oppPills.replaceChildren(
    h('span.pill.turn-ind' + (!s.over && round >= E.RULES.rounds - 1 ? '.urgent' : ''), { title: `A match lasts ${E.RULES.rounds} rounds. If no King falls, the side with more of its King's health left wins.` }, turnTxt, ` · round ${round} of ${E.RULES.rounds}`),
    h('span.pill', { title: 'Cards in their hand' }, 'Hand ', h('b', {}, Q.hand.length)),
    h('span.pill', { title: 'Their deck / discard pile' }, 'Deck ', h('b', {}, Q.deck.length), ' / ', Q.discard.length),
    h('span.pill', { title: 'Their leader power charges' }, 'Power ', h('b', {}, `${Q.charge}/${E.CHARGE}`)));
  // the Keeps
  lifeBar(G.el.enemyKeep, foe); lifeBar(G.el.myKeep, me);
  // the battlefield
  const hl = highlights();
  const ready = new Set(), done = new Set();
  for (const u of s.units) {
    if (u.owner !== s.active) continue;
    if (myTurn() && (E.moveTargets(s, u).length || E.attackTargets(s, u).length || E.canDock(s, u))) ready.add(u.uid);
    else if (!u.kw.sentry && !u.fresh && (u.attacked || u.moved)) done.add(u.uid);
  }
  const selUid = G.sel?.kind === 'card2' ? E.unitAt(s, G.sel.r, G.sel.c)?.uid : G.sel?.uid;
  G.b3.setView(me);
  G.b3.sync(s, { me, showTraps: G.mode !== 'hotseat', ready, done, sel: selUid, info: (u) => tagInfo(u, done.has(u.uid)) });
  G.b3.setHighlights({ ...hl, hover: G.hover });
  const threat = myTurn() && G.threats ? threatMap() : { by: new Map(), lines: [] };
  G.b3.setThreats(threat.lines, threat.by);
  renderDock();
  renderInfo();
  renderLog();
  coach({ mine: myTurn(), turns: s.players[s.active].turns, played: G.acts.some((a) => a.t === 'play'), acted: G.acts.some((a) => a.t === 'move' || a.t === 'attack'), ready: ready.size > 0, threats: threat.lines.length > 0, round, mineToo: s.active === me });
}

// One-time tips for a first match, at the moment they matter. Each shows once per device; "No more tips" stops them.
const TIPS = [
  { id: 'cards', when: (c) => c.mine && !c.played, html: () => `<b>Play your cards.</b> Tap a card, then a glowing tile. You get <b>${E.RULES.cmd} Command</b> every turn: enough for most of your hand.` },
  { id: 'wait', when: (c) => c.mine && c.played && c.turns < 2, html: () => 'New pieces wait a turn before they move or attack (the little <b>z</b>). Play the rest of your hand, then press <b>End turn</b>.' },
  { id: 'units', when: (c) => c.mine && c.ready && !c.acted && c.turns >= 2, html: () => 'Tap one of your pieces: <b>blue dots</b> are where it can move, <b>red tiles</b> what it can hit. It can move, then attack.' },
  { id: 'sentry', when: (c) => c.mine && c.threats, html: () => 'The <b>red dashed lines</b> show what their towers and archers will shoot when you end your turn.' },
  { id: 'final', when: (c) => c.mineToo && c.round >= E.RULES.rounds - 1, html: (c) => `<b>Round ${c.round} of ${E.RULES.rounds}.</b> If no King falls by the end, the side with more of its King’s health left wins (the % on the bars).` },
];
// ---- the training match: a short guided match against the easy bot. Each step waits until you've done it.
// You play Bloodbath (Kyros fights in the open); the bot plays Mech with only its Core, no fortress, so it can be won.
const TRAINING = [
  { html: () => '<b>Your first siege.</b> Your King, <b>Kyros</b>, is on the bar below the board. Their King is the <b>Colossus Core</b> (the bar at the top). Kill it to win.', next: true },
  { html: () => `<b>Play a card:</b> tap a card in your hand, then a glowing tile. You have <b>${E.RULES.cmd} Command</b> a turn.`, done: (t) => t.did.play >= 1 },
  { html: () => 'Play the rest of your hand if you like. New pieces wait a turn before they act (the little <b>z</b>). Then press <b>End turn</b> (or Space).', done: (t) => t.did.end >= 1 },
  { html: () => '<b>Their turn.</b> Watch what the bot does. Their pieces are red, yours blue.', done: (t, c) => c.mine && t.did.end >= 1 },
  { html: () => '<b>Move a piece:</b> tap one of yours. <b>Blue dots</b> are where it can go. Move it toward their Core.', done: (t) => t.did.move >= 1, skip: true },
  { html: () => '<b>Attack:</b> tap a piece with an enemy in reach, then the <b>red tile</b>. Damage is ATK minus Armor, no dice.', done: (t) => t.did.attack >= 1, skip: true },
  { html: () => 'The <b>red dashed lines</b> are what their towers and archers will shoot when you end your turn. Step out of them, or take the hit.', next: true },
  { html: () => `Your <b>leader power</b> charges a pip a turn (bottom left). At 3, tap it (or press L): <b>${FACTIONS.bb.leader.power}</b>, ${FACTIONS.bb.leader.text.toLowerCase()}`, done: (t) => t.did.leader >= 1, skip: true },
  { html: () => '<b>Pin a card</b> (the bookmark on its corner) to keep it for next turn. The rest of your hand is discarded when you end your turn.', done: () => G.pinned >= 0, skip: true },
  { html: () => `That's the game. Kill their Core, or have more of your King's health left when the ${E.RULES.rounds} rounds are up. Finish this match, or leave any time from the menu (☰). Then build your <b>fortress</b> and your <b>deck</b> from the main menu.`, next: true, last: true },
];
function startTraining() {
  startLocal({ mode: 'bot', factions: ['bb', 'mc'], names: [localStorage.getItem(NAME_KEY) || 'You', 'Training bot'], seed: 20261224,
    decks: [null, null], forts: [DEFAULT_FORTS.bb, { life: DEFAULT_FORTS.mc.life, pieces: [] }], level: 'easy', training: true });
}
function trainingCoach(c) {
  const t = G.tutorial;
  while (TRAINING[t.step] && TRAINING[t.step].done?.(t, c)) t.step++; // (things you did ahead of time count)
  const st = TRAINING[t.step];
  if (!st || G.s.over) { hideCoach(); return; }
  if (t.shown === t.step && G.coach) return;
  hideCoach();
  if (!G.el) return;
  t.shown = t.step;
  const advance = () => { t.step++; t.shown = -1; trainingCoach(c); };
  const btns = [];
  if (st.next) btns.push(h('button.btn.small.primary', { onclick: () => { if (st.last) { G.tutorial = null; hideCoach(); } else advance(); } }, st.last ? 'Got it' : 'Next'));
  if (st.skip) btns.push(h('button.btn.small', { onclick: advance }, 'Skip this step'));
  btns.push(h('button.btn.small', { onclick: () => { G.tutorial = null; hideCoach(); } }, 'End training'));
  const el = h('div.coach.training', {}, h('div.stepno', {}, `Training ${Math.min(t.step + 1, TRAINING.length)} / ${TRAINING.length}`), h('div.txt', { html: st.html() }), h('div.row', {}, btns));
  G.coach = { el, tip: { when: () => true } };
  G.el.wrap.append(el);
}

const tipsSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(TIPS_KEY) || '[]')); } catch { return new Set(); } };
const markTip = (id) => { const t = tipsSeen(); t.add(id); localStorage.setItem(TIPS_KEY, JSON.stringify([...t])); };
function hideCoach() { if (G.coach) { G.coach.el.remove(); G.coach = null; } }
function coach(c) {
  if (G.tutorial) return trainingCoach(c);
  if (G.coach) { // a tip is up: it goes away by itself once it no longer applies
    if (G.coach.tip.when(c)) return;
    hideCoach();
  }
  if (!G.el || G.busy || G.s.over || document.querySelector('.overlay')) return;
  const seen = tipsSeen();
  if (seen.has('off')) return;
  const tip = TIPS.find((t) => !seen.has(t.id) && t.when(c));
  if (!tip) return;
  markTip(tip.id);
  const el = h('div.coach', {}, h('div.txt', { html: tip.html(c) }),
    h('div.row', {}, h('button.btn.small.primary', { onclick: () => hideCoach() }, 'Got it'),
      h('button.btn.small', { onclick: () => { markTip('off'); hideCoach(); } }, 'No more tips')));
  G.coach = { el, tip };
  G.el.wrap.append(el);
}

// What you lose with, shown above and below the board: the King's health, or the Hivemind's Synapses
function lifeBar(bar, p) {
  const s = G.s, P = s.players[p], who = p === G.view ? 'Your' : P.joined ? `${P.name}'s` : 'Their';
  const lives = E.lifePieces(s, p);
  if (!P.joined) { bar.replaceChildren(h('span.lbl', {}, 'Waiting for your friend to join')); return; }
  const share = Math.round(E.lifeShare(s, p) * 100);
  bar.style.setProperty('--share', Math.min(100, share) + '%');
  bar.title = `${share}% of ${p === G.view ? 'your' : 'their'} King's health left. If the ${E.RULES.rounds} rounds run out, the higher share wins.`;
  if (P.faction === 'fs') {
    bar.replaceChildren(h('span.ic', { html: ICONS.hive }), h('span.lbl', {}, p === G.view ? 'Your Hivemind' : 'Hivemind'),
      ...lives.map((u) => h('span.hp' + (E.hpOf(u) <= 3 ? '.low' : ''), { title: 'Synapse' }, `${E.hpOf(u)}`)), ...(lives.length ? [] : [h('span.hp.low', {}, 'gone')]),
      h('span.share', {}, share + '%'));
    return;
  }
  const k = lives[0];
  if (!k) { bar.replaceChildren(h('span.lbl', {}, `${who} King has fallen`)); return; }
  const name = k.docked ? (k.kw.colossus ? 'The Colossus' : 'Colossus Core') : CARDS[k.card].name;
  const kids = [h('span.ic', { html: ICONS.crown }), h('span.lbl', {}, p === G.view ? `Your King: ${name}` : name), h('span.hp' + (E.hpOf(k) <= 4 ? '.low' : ''), {}, `${E.hpOf(k)}/${k.maxHp} HP`)];
  if (k.docked && !k.kw.colossus) kids.push(h('span.parts', { title: 'Colossus parts docked' }, `parts ${COLOSSUS.filter((id) => k.docked.includes(id)).length}/4`));
  kids.push(h('span.share', {}, share + '%'));
  bar.replaceChildren(...kids);
}

// The little tag under each piece: ATK, HP, armor and status icons
function tagInfo(u, dim) {
  const s = G.s, icons = [];
  if (u.kw.sentry) icons.push(`<i class="ic sentry" title="Sentry">${ICONS.sentry}</i>`);
  if (u.shield) icons.push(`<i class="ic shield" title="Shield">${ICONS.shield}</i>`);
  if (u.poison) icons.push(`<i class="ic poison" title="Poisoned">${ICONS.poison}</i>`);
  if (E.isDisabled(s, u)) icons.push(`<i class="ic emp" title="Frozen">${ICONS.emp}</i>`);
  if (u.fresh && u.owner === s.active && !u.kw.sentry && (u.move.k !== 'none' || u.attack.k !== 'none')) icons.push('<i class="ic zz" title="Just arrived">z</i>');
  if (u.hijackFrom != null) icons.push('<i class="ic" title="Mind-controlled">?</i>');
  if (myTurn() && u.owner === s.active && E.canDock(s, u)) icons.push('<i class="ic dock">DOCK</i>');
  return { atk: u.attack.k !== 'none' || u.attack2 ? E.atkOf(s, u) : null, hp: E.hpOf(u), armor: E.armorOf(s, u), icons: icons.join(''), dim };
}

// What the enemy's defenses (and your own end-of-turn effects) would do if you ended the turn now
function threatMap() {
  const by = new Map(), lines = [];
  const { events } = E.previewEnd(G.s);
  let src = null;
  for (const e of events) {
    if (e.e === 'attack') { src = e; if (e.how === 'sentry' && !e.keep) { const u = G.s.units.find((x) => x.uid === e.uid); if (u) lines.push([[u.r, u.c], [e.r, e.c]]); } }
    if (e.e === 'zeus') lines.push([[...(() => { const z = G.s.units.find((x) => x.uid === e.uid); return z ? [z.r, z.c] : [e.r, e.c]; })()], [e.r, e.c], 'zeus']);
    if (e.e === 'damage') { const t = by.get(e.uid) || { n: 0 }; t.n += e.n; by.set(e.uid, t); }
    if (e.e === 'die') { const t = by.get(e.uid) || { n: 0 }; t.dies = true; by.set(e.uid, t); }
  }
  return { by, lines, src };
}

function highlights() {
  const s = G.s, out = { target: new Set(), move: new Set(), blink: new Set(), lane: new Set(), range: new Set(), dock: new Set(), colorKey: 'gold' };
  const add = (set, list) => { for (const t of list) { const [r, c] = Array.isArray(t) ? t : [t.r, t.c]; if (r != null) set.add(r * E.W + c); } };
  const sel = G.sel;
  if (!sel) { const hu = G.hoverUid != null && E.unitById(s, G.hoverUid); if (hu) add(out.range, E.rangeTiles(s, hu)); return out; }
  const mine = myTurn();
  if (sel.kind === 'card' && mine) {
    const id = s.players[s.active].hand[sel.i], t = E.playTargets(s, sel.i);
    out.colorKey = CARDS[id].type;
    if (t.mode === 'lane') add(out.lane, t.tiles); else add(out.target, t.tiles);
  } else if (sel.kind === 'card2' && mine) {
    add(out.blink, E.play2Targets(s, sel.i, sel.r, sel.c));
  } else if (sel.kind === 'leader' && mine) {
    add(out.target, E.leaderTargets(s) || []);
  } else if (sel.kind === 'unit' || sel.kind === 'inspect') {
    const u = E.unitById(s, sel.uid);
    if (!u) return out;
    if (sel.kind === 'unit' && mine && u.owner === s.active) {
      add(out.move, E.moveTargets(s, u));
      const at = E.attackTargets(s, u);
      add(out.target, at);
      out.colorKey = 'foe';
      const core = E.canDock(s, u);
      if (core) add(out.dock, [[core.r, core.c]]);
      if (!at.length) add(out.range, E.rangeTiles(s, u));
    } else add(out.range, E.rangeTiles(s, u));
  }
  return out;
}

function renderDock() {
  const s = G.s, me = G.view, P = s.players[me], mine = myTurn(), own = ownTurn();
  const f = P.faction;
  const L0 = f ? FACTIONS[f].leader : null;
  G.el.leader.className = 'leaderbtn' + (mine && E.leaderUsable(s) ? ' ready' : '') + (G.sel?.kind === 'leader' ? ' sel' : '');
  G.el.leader.replaceChildren(f ? h('img', { src: leaderUrl(f) }) : '', h('div', {}, h('div.pips', {}, [0, 1, 2].map((i) => h('i' + (i < P.charge ? '.on' : '')))), h('small', {}, L0 ? L0.power : '')));
  G.el.leader.disabled = !mine;
  G.el.cmd.replaceChildren(h('b', {}, own ? P.cmd : '–'), h('small', {}, 'Command'));
  G.el.undo.disabled = !mine || !G.undo.length;
  G.el.end.disabled = !mine;
  G.el.end.className = 'btn endturn' + (G.confirmEnd ? ' confirm' : ' primary');
  G.el.end.textContent = G.confirmEnd ? 'Really end?' : 'End turn';
  // the hand
  const hand = G.el.hand;
  hand.className = 'hand';
  if (s.over) { hand.replaceChildren(h('button.btn', { onclick: showResult }, 'See the result')); return; }
  if (!own || s.awaitingJoin) {
    hand.classList.add('waiting');
    const who = s.awaitingJoin ? 'your friend to join' : nameOf(s.active);
    const kids = [h('span', {}, G.busy ? `${nameOf(s.active)} is playing…` : `Waiting for ${who}`)];
    if (G.mode === 'link' && !G.busy && G.seat >= 0) kids.push(h('button.btn.small', { style: { marginLeft: '10px' }, onclick: async () => showShare(await linkOf(), true) }, G.server ? 'The match link' : 'Send the link again'));
    hand.replaceChildren(...kids);
    return;
  }
  if (!mine) hand.classList.add('busy');
  hand.replaceChildren(...P.hand.map((id, i) => {
    const cost = E.costOf(s, me, id);
    const el = cardEl(id, { cost, cls: (G.sel?.kind === 'card' && G.sel.i === i ? 'sel ' : '') + (E.canPlay(s, i) ? '' : 'cant') });
    el.addEventListener('click', () => onCard(i));
    const pin = h('button.pin' + (G.pinned === i ? '.on' : ''), { title: 'Keep this card for next turn', html: ICONS.pin, onclick: (e) => { e.stopPropagation(); G.pinned = G.pinned === i ? -1 : i; sfx('click'); renderDock(); } });
    el.append(pin);
    return el;
  }));
}

function infoContent() {
  const s = G.s, mine = myTurn(), me = G.view;
  const sel = G.sel || (G.hoverUid != null && E.unitById(s, G.hoverUid) ? { kind: 'inspect', uid: G.hoverUid } : null);
  const hint = (html) => h('div.hint', { html });
  if (sel?.kind === 'card' || sel?.kind === 'card2') {
    const id = s.players[s.active].hand[sel.i];
    if (!id) return null;
    const d = CARDS[id], t = E.playTargets(s, sel.i), cost = E.costOf(s, s.active, id);
    const where = d.form === 'part' ? 'Tap one of your contraptions with a free <b>' + d.socket + '</b> socket.'
      : d.form === 'component' ? 'Tap a glowing tile in your <b>Wall</b> row. Next to your Core it can <b>dock</b> next turn.'
      : d.form === 'corepart' ? 'Tap your <b>Colossus Core</b> to bolt it on.'
      : d.form === 'tactic' ? (t.mode === 'none' ? 'Press <b>Play</b> to use it.' : t.mode === 'lane' ? 'Tap a lane (column) with enemies in it.' : sel.kind === 'card2' ? 'Now tap where it should teleport to.' : 'Tap a highlighted unit.')
      : d.type === 'attack' ? 'Tap a glowing tile in your <b>Front</b> row.' : d.type === 'special' ? 'Tap a glowing tile in your <b>Keep</b> row.' : 'Tap a glowing tile in your <b>Wall</b> row.';
    const kids = [cardEl(id, { big: true, cost }), keywordList(d.kw || (d.give && d.give.kw) || (d.builtin && d.builtin.kw))];
    if (cost > s.players[s.active].cmd) kids.push(hint(`Costs <b>${cost}</b> Command; you have ${s.players[s.active].cmd}.`));
    else if (t.mode !== 'none' && !t.tiles.length) kids.push(hint('Nowhere to play this right now.'));
    else kids.push(hint(where));
    if (t.mode === 'none' && mine && cost <= s.players[s.active].cmd) kids.push(h('button.btn.primary', { onclick: () => act({ t: 'play', i: sel.i }) }, `Play ${d.name}`));
    return { kids, short: `<b>${d.name}</b>: ${d.text}`, img: artUrl(id) };
  }
  if (sel?.kind === 'leader') {
    const f = s.players[s.active].faction, L0 = FACTIONS[f].leader;
    const kids = [leaderEl(f)];
    if (!E.leaderUsable(s)) kids.push(hint(`Charging: ${s.players[s.active].charge}/${E.CHARGE}. It charges by 1 each turn.`));
    else if (L0.target === 'enemy') kids.push(hint('Tap an enemy to strike.'));
    else kids.push(h('button.btn.primary', { onclick: () => act({ t: 'leader' }) }, `Use ${L0.power}`));
    return { kids, short: `<b>${L0.power}</b>: ${L0.text}`, img: leaderUrl(f) };
  }
  if (sel?.kind === 'unit' || sel?.kind === 'inspect') {
    const u = E.unitById(s, sel.uid);
    if (!u) return null;
    const st = unitStatus(s, u, me);
    const kids = [unitCardEl(s, u), keywordList(u.kw), st ? h('div.status', {}, st) : null];
    if (sel.kind === 'unit' && mine) {
      const can = [];
      if (E.moveTargets(s, u).length) can.push('tap a <b>blue dot</b> to move');
      if (E.attackTargets(s, u).length) can.push('a <b>red tile</b> to attack');
      if (E.canDock(s, u)) can.push('<b>your Core</b> (cyan) to dock this part onto the Colossus');
      if (can.length) kids.push(hint(can.join(', ').replace(/^./, (x) => x.toUpperCase()) + '.'));
    }
    const owner = u.owner === me ? 'Your' : `${esc(s.players[u.owner].name)}'s`;
    return { kids, short: `${owner} <b>${CARDS[u.card].name}</b>: ${st || ''}`, img: artUrl(u.card) };
  }
  if (s.over) return { kids: [hint('The siege is over.')], short: 'The siege is over.' };
  if (!mine) return { kids: [hint(G.busy ? 'Watch what they do…' : 'Not your turn. Tap any unit to look at it.')], short: G.busy ? 'Watch what they do…' : 'Not your turn. Tap a unit to look at it.' };
  const P = s.players[s.active];
  const Q = s.players[1 - s.active];
  const goal = Q.faction === 'fs' ? 'destroy all their <b>Synapses</b>' : `kill their King, <b>${Q.faction === 'mc' ? 'the Colossus Core' : 'Kyros'}</b>`;
  const txt = `You have <b>${P.cmd} Command</b>. Play cards from your hand, then move and attack with your units. To win, ${goal}.`;
  const keys = matchMedia('(pointer: fine)').matches ? hint('<span class="keys"><kbd>1</kbd>–<kbd>9</kbd> cards · <kbd>Esc</kbd> cancel · <kbd>Z</kbd> undo · <kbd>L</kbd> leader · <kbd>Space</kbd> end turn</span>') : null;
  return { kids: [hint(txt), hint('Red dashed lines show what their Sentries will hit when you end your turn.'), keys], short: `<b>${P.cmd} Command.</b> Play cards, then move and attack. Win: ${goal}.` };
}

function renderInfo() {
  const c = infoContent();
  G.el.info.replaceChildren(...(c ? c.kids.filter(Boolean) : []));
  G.el.strip.replaceChildren(c?.img ? h('img', { src: c.img }) : '', h('div.txt', { html: c ? c.short : '' }), c?.img ? h('span', { style: { color: 'var(--gold)' } }, 'ⓘ') : '');
}

function openInfoModal() {
  const c = infoContent();
  if (!c || !c.img) return;
  const ov = overlay(h('div.dialog', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' } }, ...c.kids.filter(Boolean), h('button.btn', { onclick: () => ov.remove() }, 'Close')), true);
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  // buttons inside the modal (Play / Use) should close it after acting
  ov.querySelectorAll('.btn.primary').forEach((b) => b.addEventListener('click', () => ov.remove()));
}

function renderLog() {
  G.el.log.replaceChildren(...G.logLines.slice(-80).map(([cls, txt]) => h('div', { class: cls }, txt)));
  G.el.log.scrollTop = 1e9;
}
function log(cls, txt) { G.logLines.push([cls, txt]); if (G.logLines.length > 400) G.logLines.splice(0, 100); }

// ================= input =================
function onCard(i) {
  if (!myTurn()) return;
  sfx('click');
  G.confirmEnd = false;
  G.sel = G.sel?.kind === 'card' && G.sel.i === i ? null : { kind: 'card', i };
  render();
}

function onTile(r, c) {
  if (G.busy || !G.s) return;
  const s = G.s, sel = G.sel, u = E.unitAt(s, r, c);
  G.confirmEnd = false;
  if (myTurn()) {
    if (sel?.kind === 'card') {
      const t = E.playTargets(s, sel.i);
      if (t && t.mode === 'lane' && t.lanes.includes(c)) return act({ t: 'play', i: sel.i, r, c });
      if (t && t.mode === 'tile' && has(t.tiles, r, c)) {
        if (t.need2) { G.sel = { kind: 'card2', i: sel.i, r, c }; render(); return; }
        return act({ t: 'play', i: sel.i, r, c });
      }
    }
    if (sel?.kind === 'card2' && has(E.play2Targets(s, sel.i, sel.r, sel.c), r, c)) return act({ t: 'play', i: sel.i, r: sel.r, c: sel.c, r2: r, c2: c });
    if (sel?.kind === 'leader') { const lt = E.leaderTargets(s); if (lt && has(lt, r, c)) return act({ t: 'leader', r, c }); }
    if (sel?.kind === 'unit') {
      const su = E.unitById(s, sel.uid);
      if (su && su.owner === s.active) {
        const core = E.canDock(s, su);
        if (core && core.r === r && core.c === c) return act({ t: 'dock', u: su.uid });
        if (has(E.moveTargets(s, su), r, c)) return act({ t: 'move', u: su.uid, r, c }, { keepSel: true });
        if (E.attackTargets(s, su).some((x) => x.r === r && x.c === c)) return act({ t: 'attack', u: su.uid, r, c });
      }
    }
  }
  if (u && G.sel?.uid === u.uid) G.sel = null;
  else if (u) G.sel = { kind: myTurn() && u.owner === s.active ? 'unit' : 'inspect', uid: u.uid };
  else G.sel = null;
  render();
}

function onLifeBar(p) { // tap a bar to look at that side's King (or first Synapse)
  if (G.busy || !G.s) return;
  const k = E.lifePieces(G.s, p)[0];
  if (!k) return;
  if (myTurn() && G.sel?.kind === 'unit' && p !== G.view) { onTile(k.r, k.c); return; } // attacking it, if in reach
  G.sel = { kind: myTurn() && k.owner === G.s.active ? 'unit' : 'inspect', uid: k.uid };
  render();
}

function onLeader() {
  if (!myTurn()) return;
  sfx('click');
  G.sel = G.sel?.kind === 'leader' ? null : { kind: 'leader' };
  render();
}

function undo() {
  if (!myTurn() || !G.undo.length) return;
  const u = G.undo.pop();
  G.s = u.s; G.pinned = u.pinned; G.acts.length = u.acts; G.sel = null; G.confirmEnd = false;
  if (G.local && u.local != null) { G.local.acts.length = u.local; saveLocal(); }
  savePending();
  G.logLines.push(['', '(undone)']);
  render();
}

function onEnd() {
  if (!myTurn()) return;
  const s = G.s;
  const unitsLeft = s.units.some((u) => u.owner === s.active && (E.attackTargets(s, u).length || E.canDock(s, u) || (E.moveTargets(s, u).length && !u.kw.king)));
  const cardsLeft = s.players[s.active].hand.some((_, i) => E.canPlay(s, i));
  if ((unitsLeft || cardsLeft) && !G.confirmEnd) { G.confirmEnd = true; renderDock(); toast(unitsLeft ? 'Some of your units can still act.' : 'You still have Command to spend.', 'info'); return; }
  act({ t: 'end', keep: G.pinned });
}

async function act(a, { keepSel = false } = {}) {
  if (G.busy) return;
  const before = E.clone(G.s);
  let ev;
  try { ev = E.apply(G.s, a); } catch (err) { toast(err.message); return; }
  if (a.t !== 'end') G.undo.push({ s: before, pinned: G.pinned, acts: G.acts.length, local: G.local?.acts.length });
  if (ev.some((e) => e.e === 'trap')) { G.undo = []; toast('A hidden trap went off: no undoing past that.', 'info'); }
  G.acts.push(a);
  recordLocal(a);
  if (G.tutorial) G.tutorial.did[a.t] = (G.tutorial.did[a.t] || 0) + 1;
  if (a.t !== 'end') savePending();
  if (a.t === 'play') { if (G.pinned === a.i) G.pinned = -1; else if (G.pinned > a.i) G.pinned--; }
  G.sel = keepSel && a.u != null && E.unitById(G.s, a.u) ? { kind: 'unit', uid: a.u } : null;
  G.confirmEnd = false;
  G.busy = true;
  renderDock();
  await animate(ev, { replay: false });
  G.busy = false;
  render();
  if (G.s.over) return finish();
  if (a.t === 'end') await afterEnd();
}

async function afterEnd() {
  G.undo = []; G.pinned = -1; G.sel = null;
  if (G.mode === 'bot') return botPlays();
  if (G.mode === 'hotseat') return handoff();
  if (G.mode === 'link') {
    const turn = G.acts;
    G.rec.turns.push(turn); G.acts = [];
    L.saveMatch(G.rec, G.seat, { seen: G.rec.turns.length, pending: null, pendingAt: null });
    await deliver(turn);
  }
}

async function botPlays() {
  const s = G.s;
  G.busy = true; render();
  const skip = skipButton();
  while (!s.over && !G.human[s.active]) {
    await wait(350);
    const acts = botTurn(E.clone(s), { level: G.level });
    for (const a of acts) {
      const ev = E.apply(s, a);
      recordLocal(a);
      await animate(ev, { replay: true });
      render();
      if (s.over) break;
      await wait(160);
    }
  }
  skip.remove(); G.speed = 1; G.busy = false; G.acts = [];
  render();
  if (s.over) finish();
}

async function handoff() {
  const s = G.s, P = s.players[s.active];
  G.acts = [];
  await new Promise((res) => {
    const ov = overlay(h('div.dialog.handoff', {},
      h('img', { src: leaderUrl(P.faction) }), h('h2', {}, `${P.name}'s turn`),
      h('p', {}, 'Pass the device over. Your hand stays hidden until you tap.'),
      h('button.btn.primary', { onclick: () => { ov.remove(); res(); } }, 'Start my turn')));
  });
  G.view = s.active; G.b3.clearUnits();
  render();
  const last = P.turns === E.RULES.rounds;
  banner(last ? 'Final round' : 'Your turn', last ? 'Your last turn: if no King falls, more health left wins' : '');
}

async function finish() {
  if (G.mode === 'link' && G.acts.length) {
    const turn = G.acts;
    G.rec.turns.push(turn); G.acts = [];
    L.saveMatch(G.rec, G.seat, { seen: G.rec.turns.length, pending: null, pendingAt: null });
    await wait(900);
    return deliver(turn, true);
  }
  await wait(700);
  showResult();
}

// ================= animation =================
async function animate(events, { replay }) {
  const s = G.s, B = G.b3;
  for (const e of events) {
    const N = (uid) => (G.names[uid] ? G.names[uid].name : 'unit');
    const sideCls = (p) => (p === G.view ? 'me' : 'foe');
    switch (e.e) {
      case 'turn': {
        const local = G.human[e.p] && (G.mode !== 'link' || e.p === G.seat) && (G.mode !== 'hotseat' || e.p === G.view);
        const last = e.n === E.RULES.rounds;
        log('t', `${s.players[e.p].name}: turn ${e.n}${last ? ' (the last one)' : ''}`);
        if (local) { banner(last ? 'Final round' : 'Your turn', last ? 'Your last turn: if no King falls, more health left wins' : ''); sfx('turn'); await wait(last ? 1100 : 450); }
        else if (G.mode !== 'hotseat') { banner(last ? 'Final round' : `${s.players[e.p].name}'s turn`, last ? `${s.players[e.p].name}'s last turn` : ''); sfx('turn'); await wait(last ? 900 : 600); }
        break;
      }
      case 'play': {
        const d = CARDS[e.card];
        log(sideCls(e.p), G.mode !== 'hotseat' && e.p === G.view ? `You play ${d.name}` : `${s.players[e.p].name} plays ${d.name}`);
        if (replay) { // show the card they played, then it lands on the board
          const r = G.el.board.getBoundingClientRect();
          const fly = cardEl(e.card, { big: true, cls: 'playfly' });
          fly.style.left = r.left + r.width / 2 + 'px'; fly.style.top = r.top + r.height / 2 + 'px'; fly.style.position = 'fixed';
          document.body.append(fly); setTimeout(() => fly.remove(), 1150 * Math.max(G.speed * G.pace, 0.3));
          await wait(950);
        }
        break;
      }
      case 'spawn': {
        G.names[e.uid] = { name: CARDS[e.card].name, owner: e.owner };
        const u = E.unitById(s, e.uid) || { uid: e.uid, card: e.card, owner: e.owner, r: e.r, c: e.c, parts: null, docked: null, kw: {} };
        sfx('deploy');
        await B.spawn(u);
        break;
      }
      case 'attach': {
        const u = E.unitById(s, e.uid);
        if (u) await B.rebuild(u);
        B.text(e.uid, `+${CARDS[e.card].name}`);
        sfx('deploy');
        await wait(250);
        break;
      }
      case 'move': sfx('move'); await B.move(e.uid, e.to, e.how); break;
      case 'attack': {
        log(sideCls(G.names[e.uid]?.owner), `${N(e.uid)}${e.how === 'sentry' ? ' (Sentry)' : ''} → ${N(B.unitAt(e.r, e.c))}`);
        sfx(e.k === 'melee' || e.k === 'sweep' ? 'hit' : e.k === 'zap' ? 'zap' : e.k === 'beam' ? 'bolt' : 'shoot');
        await B.attack(e.uid, [e.r, e.c], e.k, e.how);
        break;
      }
      case 'damage': {
        if (e.how === 'poison') log('', `${N(e.uid)} takes 1 poison`);
        else if (e.how === 'explosion') log('', `${N(e.uid)} is caught in the blast`);
        else if (e.how === 'trap') log('', `${N(e.uid)} takes ${e.n} from the trap`);
        else if (e.how === 'crumble') log('', `${N(e.uid)} crumbles (${e.n})`);
        sfx('hit');
        B.hp(e.uid, Math.max(0, e.hp));
        await B.damage(e.uid, e.n);
        break;
      }
      case 'blocked': log('', `${N(e.uid)}'s Shield blocks the hit`); await B.text(e.uid, 'Blocked!'); break;
      case 'die': log('', `✖ ${N(e.uid)} ${e.how === 'abduct' ? 'is abducted' : 'is destroyed'}`); sfx('die'); await B.die(e.uid, e.how); break;
      case 'heal': sfx('heal'); B.hp(e.uid, e.hp); await B.heal(e.uid, e.n); break;
      case 'buff': case 'status': {
        if (e.uid != null) { log('', `${N(e.uid)}: ${e.text}`); await B.text(e.uid, e.text); }
        else { log('', e.text); if (e.p != null) banner(e.text); await wait(500); }
        break;
      }
      case 'dock': log(sideCls(G.names[e.uid]?.owner), `${N(e.uid)} docks onto the Colossus`); sfx('deploy'); await B.dock(e.uid, e.core); break;
      case 'colossus': {
        banner('COLOSSUS ASSEMBLED');
        log(sideCls(e.p), `${s.players[e.p].name}'s Colossus is complete!`);
        sfx('boom');
        const u = E.unitById(s, e.uid);
        if (u) await B.rebuild(u, true);
        await wait(900);
        break;
      }
      case 'rage': {
        banner('The hive rages');
        log(sideCls(e.p), `A Synapse falls: ${s.players[e.p].name}'s swarm gets +1 ATK`);
        sfx('zap');
        for (const u of s.units) if (u.owner === e.p && u.attack.k !== 'none') B.text(u.uid, '+1 ATK');
        await wait(700);
        break;
      }
      case 'petrify': log('', `Medusa turns ${N(e.target)} to stone`); sfx('zap'); B.area(e.r, e.c, 0xb8c0c8, 1.3); await B.textAt(e.r, e.c, 'Stone!'); break;
      case 'explode': log('', 'BOOM! The cart explodes'); sfx('boom'); await B.explode(e.r, e.c); break;
      case 'stasis': log(sideCls(e.p), 'Stasis Field: time stops'); sfx('zap'); await B.area(e.r, e.c, 0x6cbcff, 2.8); break;
      case 'trap': log(sideCls(e.owner), `${N(e.uid)} steps on a hidden ${CARDS[e.id].name}`); sfx('hit'); await B.trap(e.r, e.c, e.id); B.textAt(e.r, e.c, e.id === 'f_snare' ? 'Snared!' : 'Spikes!'); break;
      case 'oil': log('', 'Boiling oil pours down from the walls'); sfx('boom'); await B.oil(e.r, e.c); break;
      case 'zeus': log('', `Zeus hurls lightning at ${N(B.unitAt(e.r, e.c))}`); sfx('bolt'); await B.bolt(e.r, e.c); break;
      case 'leader': {
        const f = FACTIONS[e.faction];
        banner(f.leader.power);
        log(sideCls(e.p), `${s.players[e.p].name} uses ${f.leader.power}`);
        if (e.faction === 'bb' && e.r != null) { sfx('bolt'); await B.bolt(e.r, e.c); } else await wait(500);
        break;
      }
      case 'emp': log(sideCls(e.p), 'EMP blast'); sfx('zap'); await B.lane(e.c); break;
      case 'hijack': case 'release': log('', `${N(e.uid)} ${e.e === 'hijack' ? 'is mind-controlled' : 'snaps out of it'}`); B.flash(e.uid, 0xa77bff); await B.text(e.uid, e.e === 'hijack' ? 'Mind-controlled!' : 'Released'); break;
      case 'abduct': sfx('zap'); await B.area(e.r, e.c, 0x9fdcff, 1.3); break;
      case 'sacrifice': log('', `${N(e.uid)} is offered to the gods`); await B.flash(e.uid, 0xff3b30); break;
      case 'reshuffle': log('', `${s.players[e.p].name} reshuffles their discard pile`); break;
      case 'join': banner(`${s.players[1].name} joins as ${FACTIONS[e.faction].name}`); await wait(700); break;
      default: break;
    }
  }
}

// ================= overlays =================
function overlay(child, closable = false) { const ov = h('div.overlay' + (closable ? '.closable' : ''), {}, child); document.body.append(ov); return ov; }
function closeOverlays() { document.querySelectorAll('.overlay, .banner, .toast, .playfly, .skip').forEach((e) => e.remove()); }
function banner(text, sub) { document.querySelectorAll('.banner').forEach((x) => x.remove()); const b = h('div.banner' + (sub ? '.long' : ''), {}, text, sub ? h('small', {}, sub) : null); document.body.append(b); setTimeout(() => b.remove(), sub ? 2200 : 1350); }
function toast(text, kind) { document.querySelectorAll('.toast').forEach((t) => t.remove()); const t = h('div.toast', {}, text); if (kind === 'info') { t.style.background = '#1d2230'; t.style.borderColor = '#3a4152'; t.style.color = '#dfe6f3'; } document.body.append(t); setTimeout(() => t.remove(), 2300); }
function skipButton() { const b = h('button.btn.skip', { onclick: () => { G.speed = 0.02; b.remove(); } }, 'Skip ⏩'); document.body.append(b); return b; }

// What they did while you were away (a friend's turn, after it plays back): their message, what changed, the Kings
function showRecap(r) {
  return new Promise((done) => {
    const close = () => { ov.remove(); done(); };
    const ov = overlay(h('div.dialog.recap', {},
      h('h2', {}, `${r.who}'s turn`),
      r.msg ? h('div.saybubble', {}, h('q', {}, r.msg), h('small', {}, `— ${r.who}`)) : null,
      h('ul.recaplines', {}, r.lines.map((l) => h('li' + (l.cls ? '.' + l.cls : ''), {}, l.text))),
      h('div.recaplife', {}, r.life.map((x) => h('div' + (x.mine ? '.mine' : '.theirs'), {}, h('span', {}, x.label),
        h('b', {}, x.from === x.to ? `${x.to} HP` : `${x.from} → ${x.to} HP`)))),
      h('button.btn.primary', { onclick: close }, 'Your turn')), true);
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    new MutationObserver((_, mo) => { if (!ov.isConnected) { mo.disconnect(); done(); } }).observe(document.body, { childList: true });
  });
}

// A line to send with your turn: typed, or one of the quick ones
const QUICK_LINES = ['Your move!', 'Good luck.', 'Well played.', 'Ouch.', 'Ha!', 'Sorry, not sorry.'];

function showShare(url, again = false, final = false) {
  const s = G.s, opp = s.players[1 - G.seat];
  const first = !opp.joined;
  const title = final ? (s.winner === G.seat ? 'Victory! Send the final link' : 'Send the final link') : first ? 'Invite a friend' : `Your turn is done`;
  const msg = G.server
    ? (final ? `${opp.name} can see how it ended from the same link.` : first ? 'Send this link to a friend. They pick a faction and take their turn; this link stays the match from then on. The first person to open it joins, so send it to one person.'
      : again ? `The link to this match. It's ${opp.name}'s turn.` : `Your turn is in. ${opp.name} can open the same link, or the match from their main menu.`)
    : final ? `Send this so ${opp.name} can watch how it ended.`
    : first ? 'Send this link to a friend. They pick a faction, take their turn, and send you a link back. Anyone with the link can join, so send it to one person.'
      : `Send this link to ${opp.name}. When they've played, they'll send you one back. ${again ? '' : 'Your matches are also listed on the main menu.'}`;
  const ta = h('textarea.linkbox', { readonly: true }, url);
  const copy = h('button.btn.primary', { onclick: async () => { try { await navigator.clipboard.writeText(url); copy.textContent = 'Copied!'; } catch { ta.select(); document.execCommand('copy'); copy.textContent = 'Copied!'; } } }, 'Copy link');
  const share = navigator.share ? h('button.btn', { onclick: () => navigator.share({ title: 'Siegeworks', text: first ? 'Siege me in Siegeworks:' : 'Your turn in Siegeworks:', url }).catch(() => {}) }, 'Share…') : null;
  // a line to go with the turn you just played (it rides in the link, on your End turn)
  const endAct = !again && G.rec?.turns.length ? G.rec.turns[G.rec.turns.length - 1].findLast((a) => a.t === 'end') : null;
  let say = null;
  if (endAct) {
    const setMsg = async (text) => {
      const m = E.cleanName(text, 80);
      if (m) endAct.msg = m; else delete endAct.msg;
      L.saveMatch(G.rec, G.seat, {});
      input.value = m;
      if (G.server) { // the turn is already on the server: the line goes after it
        const sv = L.savedMatches()[G.rec.id];
        try { await N.setMessage(G.rec.id, G.seat, sv.token, G.rec.turns.length, m); toast(m ? 'Sent with your turn.' : 'Line removed.', 'info'); }
        catch (err) { toast(err.status === 409 ? 'Too late: they already played.' : "Couldn't send that line."); }
        return;
      }
      url = await L.linkFor(G.rec); ta.value = url; copy.textContent = 'Copy link';
      history.replaceState(null, '', '#' + url.split('#')[1]);
    };
    const input = h('input', { type: 'text', maxlength: 80, placeholder: 'Add a line for them (optional)', value: endAct.msg || '', onchange: (e) => setMsg(e.target.value) });
    say = h('div.saybox', {}, input, h('div.chips', {}, QUICK_LINES.map((q) => h('button.chip', { onclick: () => setMsg(q) }, q))));
  }
  // pings: a server match can tell you when it's your turn (the browser asks first)
  let ping = null;
  if (G.server && !final && N.pushState() !== 'unsupported') {
    const sv = L.savedMatches()[G.rec.id];
    if (N.pushState() === 'granted') { N.registerPush(G.rec.id, G.seat, sv?.token); ping = h('p.pingnote', {}, "You'll get a ping when it's your turn."); }
    else if (N.pushState() === 'default') ping = h('button.btn.small.pingbtn', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; const ok = await N.registerPush(G.rec.id, G.seat, sv?.token, true); b.replaceWith(h('p.pingnote', {}, ok ? "Pings on: you'll get one when it's your turn." : 'No pings (the browser said no).')); } }, '🔔 Ping me when it’s my turn');
  }
  const ov = overlay(h('div.dialog', {}, h('h2', {}, G.server && !first && !final && !again ? 'Turn sent' : title), h('p', {}, msg), say, ping, ta,
    h('div.row', { style: { marginTop: '12px' } }, copy, share,
      h('button.btn', { onclick: () => { ov.remove(); if (final) showResult(); } }, final ? 'See the result' : 'Look at the board'),
      h('button.btn', { onclick: () => { ov.remove(); showTitle(); } }, 'Main menu'))));
}

function showResult() {
  closeOverlays();
  const s = G.s, w = s.winner, loser = s.players[1 - w];
  const me = G.mode === 'hotseat' ? null : G.view;
  const won = me != null && w === me;
  const headline = me == null ? `${s.players[w].name} wins` : won ? 'Victory' : 'Defeat';
  music(null); // (the siege is over: the drums stop for the fanfare)
  sfx(me == null || won ? 'win' : 'lose');
  const timeUp = E.lifePieces(s, 1 - w).length && E.RULES.rounds * 2 <= s.turn;
  const pct = (p) => Math.round(E.lifeShare(s, p) * 100);
  const how = loser.faction === 'fs' ? 'wiped out the Hivemind' : loser.faction === 'mc' ? 'brought down the Colossus Core' : 'killed Kyros the Red';
  const line = s.conceded != null ? `${s.players[s.conceded].name} conceded in round ${Math.ceil(s.turn / 2)}.` : timeUp
    ? `${E.RULES.rounds} rounds are up. ${s.players[w].name}'s King came through with ${pct(w)}% of its health against ${pct(1 - w)}%.`
    : `${s.players[w].name}'s ${FACTIONS[s.players[w].faction].name} ${how} in round ${Math.ceil(s.turn / 2)}.`;
  const kids = [h('img', { src: leaderUrl(s.players[w].faction), style: { width: '110px', height: '110px', borderRadius: '50%', objectFit: 'cover', border: '3px solid var(--gold)' } }),
    h('div.big', {}, headline),
    h('p', {}, line)];
  // cards won: 3 for a win, 1 for a loss (bot and friend matches)
  if (me != null && s.conceded === me) kids.push(h('p', { style: { color: 'var(--muted)', fontSize: '13px' } }, 'No cards for a match you conceded.'));
  else if (me != null) {
    const got = PF.grantRewards(G.profile, s.players[me].faction, won, G.matchKey);
    if (got && got.length) {
      kids.push(h('h3', { style: { margin: '6px 0' } }, won ? `You won ${got.length} cards` : 'You won a card'),
        h('div.rewards', {}, got.map((id, k) => { const c = cardEl(id, { cls: 'reward' }); c.style.animationDelay = `${0.25 + k * 0.35}s`; c.append(h('div.newtag', {}, (G.profile.owned[id] || 0) === 1 ? 'NEW' : `×${G.profile.owned[id]}`)); return c; })),
        h('p', { style: { color: 'var(--muted)', fontSize: '13px' } }, 'Put them in a deck from Your decks on the main menu.'));
      sfx('heal');
    } else if (got === null) kids.push(h('p', { style: { color: 'var(--muted)', fontSize: '13px' } }, 'You already collected the cards for this match.'));
  }
  kids.push(h('div.row', { style: { justifyContent: 'center' } },
    G.setup ? h('button.btn.primary', { onclick: () => startLocal({ ...G.setup, decks: G.setup.mode === 'bot' ? [PF.deckFor(G.profile, G.setup.factions[0]), G.setup.decks[1]] : G.setup.decks, forts: [PF.fortFor(G.profile, G.setup.factions[0]), G.setup.forts[1]], seed: (Math.random() * 2 ** 31) | 0 }) }, 'Rematch') : null,
    me != null ? h('button.btn', { onclick: () => showDecks(s.players[me].faction) }, 'Your decks') : null,
    h('button.btn', { onclick: () => closeOverlays() }, 'Look at the board'),
    h('button.btn', { onclick: showTitle }, 'Main menu')));
  overlay(h('div.dialog.result', {}, kids), true);
}

// ================= the fortress =================
// What you start every match with: your King (or Synapses) and the walls, towers and traps you built, on your three rows
function showFort(faction = 'bb') {
  teardown();
  music('walls');
  G.mode = null;
  closeOverlays();
  const P = G.profile;
  let fort = PF.fortFor(P, faction);
  let pick = 'f_wall'; // the piece being placed
  let moving = -1;     // which King / Synapse is being moved, if any
  let hover = -1;
  const lifeId = faction === 'bb' ? 'bb_king' : faction === 'mc' ? 'mc_core' : 'fs_synapse';
  const at = (rel, c) => {
    const li = fort.life.findIndex(([r, cc]) => r === rel && cc === c);
    if (li >= 0) return { life: li };
    const pi = fort.pieces.findIndex(([, r, cc]) => r === rel && cc === c);
    return pi >= 0 ? { piece: pi, id: fort.pieces[pi][0] } : null;
  };
  const tryFort = (next) => {
    const bad = E.fortProblem(faction, next);
    if (bad) { toast(bad, 'info'); return false; }
    fort = next; sfx('click');
    return true;
  };
  const onTileClick = (rel, c) => {
    const here = at(rel, c), next = structuredClone(fort);
    if (moving >= 0) {
      if (here) { moving = here.life ?? -1; draw(); return; }
      next.life[moving] = [rel, c];
      if (tryFort(next)) moving = -1;
      draw(); return;
    }
    if (here && here.life != null) { moving = here.life; draw(); return; }
    if (here) { next.pieces.splice(here.piece, 1); fort = next; sfx('click'); draw(); return; }
    next.pieces.push([pick, rel, c]);
    tryFort(next);
    draw();
  };
  // the fortress as a little game state the 3D board can draw: your side only, as player 1 at the bottom
  const asState = () => {
    let uid = 1;
    const unit = (id, r, c) => { const d = CARDS[id]; return { uid: uid++, card: id, owner: 0, r, c, parts: null, docked: id === 'mc_core' ? [] : null, kw: { ...(d.kw || {}) }, dmg: 0, attack: d.attack || { k: 'none' }, attack2: null, maxHp: d.hp }; };
    const units = fort.life.map(([rel, c]) => unit(lifeId, E.H - 1 - rel, c));
    const traps = [], moat = [];
    for (const [id, rel, c] of fort.pieces) {
      const d = CARDS[id], r = E.H - 1 - rel;
      if (d.trap) traps.push({ owner: 0, id, r, c }); else if (d.terrain) moat.push(r * E.W + c); else units.push(unit(id, r, c));
    }
    return { players: [{ faction }, { faction: null }], units, traps, moat };
  };
  const host = h('div.fort3d');
  const b3 = G.fortB3 = createBoard3D(host, {
    framing: 'mine', groundFirst: true,
    onTile: (r, c) => { if (r >= E.H - 3) onTileClick(E.H - 1 - r, c); },
    onHover: (k) => { hover = k; b3.setHighlights({ target: valid, colorKey: moving >= 0 ? 'me' : 'build', hover: k }); },
  });
  // where the picked piece (or the King being moved) could go: every empty tile that keeps the fortress legal
  let valid = new Set();
  const validTiles = () => {
    const out = new Set();
    for (let rel = 0; rel < 3; rel++) for (let c = 0; c < E.W; c++) {
      if (at(rel, c)) continue;
      const next = structuredClone(fort);
      if (moving >= 0) next.life[moving] = [rel, c]; else next.pieces.push([pick, rel, c]);
      if (!E.fortProblem(faction, next)) out.add((E.H - 1 - rel) * E.W + c);
    }
    return out;
  };
  G.fortResize = () => { const w = host.clientWidth; b3.resize(w, Math.min(460, Math.max(240, w * 0.62))); };
  const sync = () => {
    const st = asState();
    const movingUid = moving >= 0 ? st.units[moving].uid : null;
    b3.sync(st, { me: 0, showTraps: true, ready: new Set(), done: new Set(), sel: movingUid,
      info: (u) => ({ atk: u.attack.k !== 'none' ? CARDS[u.card].atk : null, hp: CARDS[u.card].hp, armor: (CARDS[u.card].kw && CARDS[u.card].kw.armor) || 0, icons: u.kw.sentry ? `<i class="ic sentry">${ICONS.sentry}</i>` : '' }) });
    b3.setHighlights({ target: valid, colorKey: moving >= 0 ? 'me' : 'build', hover });
  };
  const draw = () => {
    const cost = E.fortCost(fort), bad = E.fortProblem(faction, fort);
    valid = validTiles();
    const left = FORT_BUDGET - cost, pc = CARDS[pick].fort;
    const hintTxt = moving >= 0 ? `Tap a glowing tile to move your ${faction === 'fs' ? 'Synapse' : 'King'} there.`
      : valid.size ? `Tap a glowing tile to build a ${CARDS[pick].name} (${pc} pt${pc > 1 ? 's' : ''}). Tap something you built to take it down. Tap your ${faction === 'fs' ? 'Synapses' : 'King'} to move ${faction === 'fs' ? 'one' : 'him'}.`
        : pc > left ? `A ${CARDS[pick].name} costs ${pc} and you have ${left} point${left === 1 ? '' : 's'} left. Tap something you built to take it down.`
          : `No room for a ${CARDS[pick].name}: it goes in your ${CARDS[pick].trap || CARDS[pick].terrain ? 'Wall or Front' : 'Keep or Wall'} row, and each row needs some open tiles. Take something down or pick another piece.`;
    const palette = FORT_PIECES.map((id) => {
      const d = CARDS[id];
      return h('button.fortpick' + (pick === id && moving < 0 ? '.on' : ''), { onclick: () => { pick = id; moving = -1; draw(); } },
        h('div.pic' + (d.terrain ? '.water' : ''), { style: d.terrain ? {} : { backgroundImage: `url(${artUrl(id)})` } }),
        h('div.txt', {}, h('b', {}, d.name), h('span.pts', {}, `${d.fort} pt${d.fort > 1 ? 's' : ''}`), h('small', {}, d.text)));
    });
    const y = window.scrollY;
    app.replaceChildren(h('div.screen', {},
      h('h1.logo', { style: { fontSize: 'clamp(30px,6vw,48px)' } }, 'YOUR FORTRESS'),
      h('p.tagline', {}, `Every match starts with this already built on your side of the map. ${FORT_BUDGET} points to spend. Traps are hidden from your opponent.`),
      factionChips(faction, (f) => showFort(f)),
      h('div.fortbuilder', {},
        h('div.panel.fortview', {},
          h('h3', {}, `${FACTIONS[faction].name} fortress: ${cost}/${FORT_BUDGET} points`),
          h('div.fortmeter', {}, h('i', { style: { width: Math.min(100, cost / FORT_BUDGET * 100) + '%' } })),
          h('p.forthint', {}, hintTxt),
          host,
          bad ? h('p', { style: { color: '#ff9b8f', fontSize: '13px' } }, bad) : h('p', { style: { color: 'var(--good)', fontSize: '13px' } }, 'Ready. Save it to use it in your next match.')),
        h('div.panel.fortpalette', {}, h('h3', {}, 'Build'), palette)),
      h('div.actionbar', {},
        h('button.btn', { onclick: showTitle }, 'Back'),
        h('button.btn', { onclick: () => { fort = structuredClone(DEFAULT_FORTS[faction]); moving = -1; draw(); } }, 'Default'),
        h('button.btn', { onclick: () => { fort = { life: fort.life, pieces: [] }; moving = -1; draw(); } }, 'Clear'),
        h('button.btn.primary', { disabled: !!bad, onclick: () => { P.forts[faction] = structuredClone(fort); PF.saveProfile(P); toast('Fortress saved. Your next match starts with it.', 'info'); } }, 'Save fortress'))));
    window.scrollTo(0, y);
    G.fortResize();
    sync();
  };
  draw();
}

// ================= decks =================
function showDecks(faction = 'bb') {
  teardown();
  music('walls');
  G.mode = null;
  closeOverlays();
  const P = G.profile;
  let list = PF.deckFor(P, faction);
  const count = (id) => list.filter((x) => x === id).length;
  const draw = () => {
    const bad = PF.problemFor(P, faction, list);
    const col = PF.collectionCount(P);
    const deckRows = [...new Set(list)].sort((a, b) => CARDS[a].cost - CARDS[b].cost || CARDS[a].name.localeCompare(CARDS[b].name)).map((id) =>
      h('button.deckrow.t-' + CARDS[id].type, { onclick: () => { list.splice(list.indexOf(id), 1); sfx('click'); draw(); }, title: 'Take one out' },
        h('span.cost', {}, CARDS[id].cost), h('span.nm', {}, CARDS[id].name), h('span.n', {}, '×' + count(id))));
    const pool = PF.poolFor(faction).map((id) => {
      const d = CARDS[id], own = P.owned[id] || 0, max = Math.min(own, RARITY_MAX[d.rarity]), inDeck = count(id);
      const el = cardEl(id, { cls: (own ? '' : 'locked ') + (inDeck >= max ? 'maxed' : '') });
      el.append(h('div.owned', {}, own ? `${inDeck}/${max}` : ''));
      if (!own) el.append(h('div.lockicon', { html: ICONS.lock, title: 'Win matches to unlock' }));
      el.addEventListener('click', () => {
        if (!own) return toast(`Locked. ${RARITY_NAMES[d.rarity]} card: win matches with ${FACTIONS[faction].name} to find it.`, 'info');
        if (inDeck >= max) return toast(`You can't add more ${d.name}.`, 'info');
        if (list.length >= 20) return toast('The deck has 20 cards. Take one out first.', 'info');
        list.push(id); sfx('click'); draw();
      });
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); const ov = overlay(h('div.dialog', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' } }, cardEl(id, { big: true }), keywordList(d.kw || (d.give && d.give.kw) || (d.builtin && d.builtin.kw)), h('button.btn', { onclick: () => ov.remove() }, 'Close')), true); ov.addEventListener('click', (ev) => { if (ev.target === ov) ov.remove(); }); });
      return el;
    });
    const y = window.scrollY;
    app.replaceChildren(h('div.screen', {},
      h('h1.logo', { style: { fontSize: 'clamp(30px,6vw,48px)' } }, 'YOUR DECKS'),
      h('p.tagline', {}, `${col.have} of ${col.max} cards collected · ${P.wins} wins, ${P.losses} losses · win 3 cards for a victory, 1 for a defeat`),
      factionChips(faction, (f) => showDecks(f)),
      h('div.deckbuilder', {},
        h('div.panel.decklist', {},
          h('h3', {}, `${FACTIONS[faction].name} deck: ${list.length}/20`),
          h('p', { style: { color: 'var(--muted)', fontSize: '12.5px', marginTop: 0 } }, PF.DECK_RULES + ' Tap a card here to take it out.'),
          h('div.deckrows', {}, deckRows),
          bad ? h('p', { style: { color: '#ff9b8f', fontSize: '13px' } }, bad) : h('p', { style: { color: 'var(--good)', fontSize: '13px' } }, 'Ready to play.')),
        h('div.panel.pool', {},
          h('h3', {}, 'Collection'),
          h('p', { style: { color: 'var(--muted)', fontSize: '12.5px', marginTop: 0 } }, 'Tap a card to add it. Locked cards are won after matches. Right-click (or long-press) to read a card.'),
          h('div.poolgrid', {}, pool))),
      h('div.actionbar', {},
        h('button.btn', { onclick: showTitle }, 'Back'),
        h('button.btn', { onclick: () => { list = DECKS[faction].slice(); draw(); } }, 'Starter deck'),
        h('button.btn.primary', { disabled: !!bad, onclick: () => { P.decks[faction] = list.slice(); PF.saveProfile(P); toast('Deck saved.', 'info'); } }, 'Save deck'))));
    window.scrollTo(0, y);
  };
  draw();
}

function showMenu() {
  const ov = overlay(h('div.dialog', {},
    h('h2', {}, 'Menu'),
    h('div.menu-buttons', { style: { width: '100%' } },
      h('button.btn', { onclick: () => { ov.remove(); showRules(); } }, 'How to play'),
      h('button.btn', { onclick: () => { ov.remove(); showLog(); } }, 'Battle log'),
      h('button.btn', { onclick: () => { ov.remove(); showSettings(); } }, 'Settings'),
      G.mode === 'link' && G.seat >= 0 ? h('button.btn', { onclick: async () => { ov.remove(); showShare(await linkOf(), true); } }, 'Match link') : null,
      G.lastRecap ? h('button.btn', { onclick: () => { ov.remove(); showRecap(G.lastRecap); } }, 'Their last turn') : null,
      G.s && !G.s.over ? h('button.btn', { disabled: !myTurn(), title: myTurn() ? '' : 'You can concede on your turn', onclick: () => {
        if (!confirm(G.mode === 'hotseat' ? `Concede for ${nameOf(G.s.active)}?` : 'Concede this match? The other side wins.')) return;
        ov.remove(); act({ t: 'concede' });
      } }, 'Concede') : null,
      h('button.btn', { onclick: () => { ov.remove(); showTitle(); } }, 'Leave to the main menu'),
      h('button.btn', { onclick: () => ov.remove() }, 'Back to the game'))), true);
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
}

// Settings: the two volumes, mute, animation speed, calm mode, Sentry warnings and tips. Everything is remembered.
function showSettings() {
  const toggle = (label, get, set) => { const b = h('button.btn.small', { onclick: () => { set(!get()); b.textContent = get() ? 'On' : 'Off'; b.classList.toggle('primary', get()); } }, get() ? 'On' : 'Off'); if (get()) b.classList.add('primary'); return h('div.setrow', {}, h('span', {}, label), b); };
  const slider = (label, kind) => h('div.setrow', {}, h('span', {}, label),
    h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(volume(kind) * 100), 'aria-label': label, oninput: (e) => { setVolume(kind, e.target.value / 100); if (kind === 'sfx') sfx('click'); } }));
  const ov = overlay(h('div.dialog.settings', {},
    h('h2', {}, 'Settings'),
    slider('Music', 'music'),
    slider('Sound effects', 'sfx'),
    toggle('Sound', () => !isMuted(), (v) => setMuted(!v)),
    toggle('Fast animations', () => G.pace < 1, (v) => { G.pace = v ? 0.5 : 1; localStorage.setItem(PACE_KEY, String(G.pace)); }),
    toggle('Calm mode (no screen shake or idle motion)', isCalm, setCalm),
    toggle('Sentry warnings (red dashed lines)', () => G.threats, (v) => { G.threats = v; localStorage.setItem(THREAT_KEY, v ? '1' : '0'); render(); }),
    toggle('Tips for a first match', () => !tipsSeen().has('off'), (v) => { localStorage.setItem(TIPS_KEY, v ? '[]' : '["off"]'); hideCoach(); }),
    h('button.btn.primary', { style: { marginTop: '12px' }, onclick: () => ov.remove() }, 'Done')), true);
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
}

function showLog() {
  const ov = overlay(h('div.dialog', {}, h('h2', {}, 'Battle log'), h('div.log', { style: { maxHeight: '60vh' } }, G.logLines.slice(-150).map(([cls, txt]) => h('div', { class: cls }, txt))), h('button.btn', { style: { marginTop: '10px' }, onclick: () => ov.remove() }, 'Close')), true);
  const lg = ov.querySelector('.log'); lg.scrollTop = 1e9;
}

function showRules() {
  const sw = (v) => h('span.swatch', { style: { background: `var(--${v})` } });
  const ov = overlay(h('div.dialog.rules', {},
    h('h2', {}, 'How to play'),
    h('p', {}, `Kill the enemy King before they kill yours. You each take a turn, then hand it over: in person, against the bot, or by sending a link. A match lasts ${E.RULES.rounds} rounds at most: if no King has fallen by then, the side with more of its King’s health left (as a share of what it started with) wins.`),
    h('h3', {}, 'Each side wins differently'),
    h('ul', {},
      h('li', {}, h('b', {}, 'Bloodbath: '), 'their King, Kyros the Red, is a fighter. Units next to him get +1 ATK, so he leads from the front, and if he falls they lose.'),
      h('li', {}, h('b', {}, 'Farsiders: '), 'no King. A Hivemind of three Synapses in their back row. Destroy them all to win. Each one that dies gives the rest of the swarm +1 ATK, and they can grow new ones.'),
      h('li', {}, h('b', {}, 'Mech: '), 'their King is the Colossus Core. Its four parts (Legs, Hull, Drill Arm, Cannon Arm) arrive as vehicles in the Wall row and dock onto the Core a turn later. With all four it becomes the Colossus: huge, with a Titan Beam that hits anything within 4. Kill the parts before they dock, or the Core before it grows.')),
    h('h3', {}, 'Your fortress'),
    h('ul', {},
      h('li', {}, `Before you play, build your fortress (main menu: Your fortress). You get ${FORT_BUDGET} points for walls, watchtowers, a gatehouse your own units walk through, boiling oil, war banners, catapult nests, moats and hidden traps, and you choose where your King (or Synapses) stands.`),
      h('li', {}, 'It is already built on your side of the map when any match starts, whether you challenge someone or they challenge you.'),
      h('li', {}, 'Traps are hidden from your opponent until something steps on them. Fliers pass over traps and moats.')),
    h('h3', {}, 'The board'),
    h('ul', {},
      h('li', {}, 'Your three rows are at the bottom: Front, Wall and Keep. Theirs mirror them at the top. The middle row is the Field.'),
      h('li', {}, 'Hold a gold Relic in the Field (have a unit on it when your turn starts) for +1 Command.')),
    h('h3', {}, 'Your turn'),
    h('ul', {},
      h('li', {}, `You draw up to 5 cards and get ${E.RULES.cmd} Command to spend, usually enough to play your whole hand.`),
      h('li', {}, 'Play cards in any order. New units wait a turn before acting.'),
      h('li', {}, 'Each unit can move, then attack, once a turn. Tap a unit to see where it can go (blue dots) and what it can hit (red).'),
      h('li', {}, 'Undo anything until you end your turn. Pin one card to keep it for next turn; the rest are discarded.'),
      h('li', {}, h('b', {}, 'Sentries'), ' (towers, archers, turrets) fire on their own at the end of the enemy turn. Red dashed lines show what they will hit if you end your turn now.'),
      h('li', {}, 'Your leader power charges one pip a turn and can be used at 3.'),
      h('li', {}, `Going second: you draw ${E.RULES.p2Draw} extra card and get +${E.RULES.p2Bonus} Command on your first ${E.RULES.p2Turns} turns.`),
      h('li', {}, h('b', {}, 'The last rounds: '), `from round ${E.RULES.fever}, siege fever: everything hits +${E.RULES.feverAtk}. From round ${E.RULES.crumble}, walls and towers crumble, losing ${E.RULES.crumbleDmg} HP at the start of their owner's turn. Go for the King.`)),
    h('h3', {}, 'Decks and cards'),
    h('ul', {},
      h('li', {}, 'Every match against the bot or a friend wins you cards: 3 for a win, 1 for a loss. Build your 20-card deck from them in Your decks.'),
      h('li', {}, 'Up to 3 copies of a Common, 2 of a Rare (blue gem) and 1 of a Legendary (gold gem).')),
    h('h3', {}, 'Card types'),
    h('table', {}, h('tbody', {},
      h('tr', {}, h('td', {}, sw('attack'), 'Attack'), h('td', {}, 'Goes in your Front row. Moves up and fights.')),
      h('tr', {}, h('td', {}, sw('defense'), 'Defense'), h('td', {}, 'Goes in your Wall row. Walls, guards and Sentry towers.')),
      h('tr', {}, h('td', {}, sw('special'), 'Special'), h('td', {}, 'Gods and heroes for your Keep row, and one-shot tactics.')),
      h('tr', {}, h('td', {}, sw('workshop'), 'Workshop'), h('td', {}, 'Contraptions: build a Frame in your Wall row, then bolt parts on. A Weapon makes it a Sentry tower; add a Drive and it rolls out. Mech’s Colossus parts are Workshop cards too.')))),
    h('h3', {}, 'Moving and attacking'),
    h('table', {}, h('tbody', {},
      h('tr', {}, h('td', {}, 'Step'), h('td', {}, '1 tile any direction, like a chess king')),
      h('tr', {}, h('td', {}, 'March N'), h('td', {}, 'up to N tiles straight (no diagonals), blocked by units')),
      h('tr', {}, h('td', {}, 'Leap'), h('td', {}, 'the chess knight’s L, over anything')),
      h('tr', {}, h('td', {}, 'Fly N'), h('td', {}, 'up to N tiles in any straight line, over anything')),
      h('tr', {}, h('td', {}, 'Melee / Sweep'), h('td', {}, 'an adjacent enemy / every adjacent enemy')),
      h('tr', {}, h('td', {}, 'Shoot N'), h('td', {}, 'the first unit in a straight line, up to N away')),
      h('tr', {}, h('td', {}, 'Lob N'), h('td', {}, 'any enemy 2 to N away, over anything')),
      h('tr', {}, h('td', {}, 'Pierce N / Zap N'), h('td', {}, 'every enemy in a line / any enemy within N')))),
    h('p', { style: { color: 'var(--muted)', fontSize: '12px' } }, 'Damage is ATK minus the target’s Armor (at least 1). No dice: the only luck is the draw.'),
    h('button.btn.primary', { onclick: () => ov.remove() }, 'Got it')), true);
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
}

// start (last, once everything above is defined)
const startId = new URLSearchParams(location.search).get('m');
if (startId && /^[a-z2-9]{6,16}$/.test(startId)) openFromServer(startId);
else if (location.hash.startsWith('#m=')) openFromHash(); else showTitle();
