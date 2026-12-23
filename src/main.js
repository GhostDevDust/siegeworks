// Siegeworks in the browser: menus, the board, input, animations, and the three ways to play
// (the bot, pass and play, and a friend by link).
import { CARDS, FACTIONS, COLOSSUS, DECKS, RARITY_MAX, RARITY_NAMES, FORT_BUDGET, FORT_PIECES, DEFAULT_FORTS } from './cards.js';
import * as E from './engine.js';
import { botTurn, deckForLevel } from './bot.js';
import * as L from './link.js';
import * as PF from './profile.js';
import { h, artUrl, leaderUrl, unitArt, ICONS, cardEl, unitCardEl, leaderEl, keywordList, unitStatus } from './ui.js';
import { sfx, unlock, isMuted, setMuted } from './sfx.js';

const app = document.getElementById('app');
const NAME_KEY = 'siegeworks:name', LEVEL_KEY = 'siegeworks:level';
const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const G = {
  mode: null, s: null, view: 0, seat: 0, human: [true, true], rec: null, setup: null,
  level: localStorage.getItem(LEVEL_KEY) || 'medium', matchKey: null, profile: PF.loadProfile(),
  undo: [], acts: [], sel: null, pinned: -1, busy: false, speed: 1, confirmEnd: false,
  el: null, tok: new Map(), names: {}, logLines: [], threats: true,
};
let T = 72;
const wait = (ms) => new Promise((r) => setTimeout(r, ms * G.speed));

window.addEventListener('pointerdown', unlock);
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#m=') && !G.busy) openFromHash(); });
window.addEventListener('resize', () => { if (G.el) { layout(); render(); } });
// Test hooks for the screenshot script
window.__sw = {
  G, E, start: (o) => startLocal(o),
  // play n turns instantly with the bot on both sides (for screenshots and soak tests)
  autoplay(n) { for (let k = 0; k < n && !G.s.over; k++) botTurn(G.s); G.view = G.mode === 'hotseat' ? G.s.active : G.view; render(); },
  select(sel) { G.sel = sel; render(); },
  act: (a, o) => act(a, o),
  fast() { G.speed = 0.02; },
  result() { showResult(); },
  // the bot's plan for whoever's turn it is, as a list of actions (the soak test plays them through the real UI)
  plan: () => botTurn(E.clone(G.s), { level: 'medium' }),
};

if (location.hash.startsWith('#m=')) openFromHash(); else showTitle();

// ================= menus =================
function showTitle() {
  G.mode = null; G.el = null;
  closeOverlays();
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  const saved = Object.values(L.savedMatches()).sort((a, b) => b.updated - a.updated);
  app.replaceChildren(h('div.screen', {},
    h('div.menu-art', {}, ['bb', 'fs', 'mc'].map((f) => h('img', { src: leaderUrl(f), alt: FACTIONS[f].name }))),
    h('h1.logo', {}, 'SIEGEWORKS'),
    h('p.tagline', {}, 'Gods, aliens and war machines. One turn at a time.'),
    h('div.menu-buttons', {},
      h('button.btn.primary', { onclick: () => showSetup('link') }, 'Play a friend', h('small', {}, 'Take your turn, send a link, they send one back')),
      h('button.btn', { onclick: () => showSetup('bot') }, 'Play the bot', h('small', {}, 'Practice against the computer')),
      h('button.btn', { onclick: () => showSetup('hotseat') }, 'Pass and play', h('small', {}, 'Two players on one screen')),
      h('button.btn', { onclick: () => showFort() }, 'Your fortress', h('small', {}, 'Build the walls, towers and traps you start every match with')),
      h('button.btn', { onclick: () => showDecks() }, 'Your decks', h('small', {}, (() => { const c = PF.collectionCount(G.profile); return `${c.have} of ${c.max} cards collected · win cards by playing`; })())),
      h('button.btn', { onclick: showRules }, 'How to play')),
    saved.length ? matchList(saved) : null,
    h('p.tagline', { style: { marginTop: '14px', fontSize: '12px' } }, 'A Ghost Dev Dust prototype')));
}

function matchList(saved) {
  const rows = saved.map((m) => {
    let status = '', yours = false, title = 'Match';
    try {
      const s = L.rebuild(m.rec), opp = s.players[1 - m.seat];
      title = `vs ${opp.joined ? opp.name : 'a friend'}${opp.faction ? ' (' + FACTIONS[opp.faction].name + ')' : ''}`;
      if (s.over) status = s.winner === m.seat ? 'You won' : `${opp.name} won`;
      else if (s.awaitingJoin) status = 'Invite sent: waiting for them to join';
      else if (s.active === m.seat) { status = 'Your turn'; yours = true; }
      else status = `Waiting for ${opp.name}`;
      status += ` · round ${Math.ceil(s.turn / 2)}`;
    } catch { status = 'Unreadable'; }
    return h('div.match-row' + (yours ? '.yours' : ''), {},
      h('div.what', {}, h('b', {}, title), h('small', {}, status)),
      h('button.btn.small' + (yours ? '.primary' : ''), { onclick: () => openSaved(m) }, yours ? 'Play' : 'Open'),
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

function showJoin(rec) {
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
        startLink(rec, 1, { join: { t: 'join', faction: st.f, name, deck: PF.deckFor(G.profile, st.f), fort: PF.fortFor(G.profile, st.f) } });
      } }, st.f ? 'Join and take my turn' : 'Pick a faction'))));
  draw();
}

// ================= starting games =================
function startLocal({ mode, factions, names, seed, decks = [null, null], forts = [null, null], level = G.level }) {
  G.mode = mode; G.setup = { mode, factions, names, decks, forts, level };
  G.level = level; G.matchKey = 'b' + seed;
  G.s = E.newGame({ seed, factions, names, decks, forts });
  G.human = mode === 'bot' ? [true, false] : [true, true];
  G.view = 0; G.seat = 0; G.rec = null;
  beginGame();
  banner(mode === 'hotseat' ? `${G.s.players[0].name}'s turn` : 'Your turn');
}

async function startLink(rec, seat, { join } = {}) {
  G.mode = 'link'; G.rec = rec; G.seat = seat; G.view = seat; G.human = [true, true]; G.setup = null; G.matchKey = 'l' + rec.id;
  const saved = L.savedMatches()[rec.id];
  const seen = saved?.seen ?? 0;
  const n = rec.turns.length;
  const replayLast = !join && n > 0 && n > seen && L.rebuild(rec).active === seat;
  G.s = L.rebuild(rec, replayLast ? n - 1 : n);
  beginGame();
  history.replaceState(null, '', location.pathname + location.search + '#m=' + (await L.encode(rec)));
  if (join) {
    E.apply(G.s, join);
    G.acts = [join];
    L.saveMatch(rec, seat, { seen: n });
    render();
    banner('Your turn');
    return;
  }
  L.saveMatch(rec, seat, { seen: n });
  if (replayLast) {
    const opp = G.s.players[1 - seat].name || 'Your friend';
    G.busy = true; render(); // nothing to touch until their turn has played back
    banner(`${opp}'s turn`);
    await wait(900);
    const skip = skipButton();
    for (const a of rec.turns[n - 1]) {
      const ev = E.apply(G.s, a);
      if (a.t === 'join') G.names = {};
      await animate(ev, { replay: true });
      render();
      await wait(140);
    }
    skip.remove(); G.speed = 1; G.busy = false;
    render();
  }
  if (G.s.over) return showResult();
  if (G.s.active !== seat) showShare(await L.linkFor(rec), true);
}

function openSaved(m) {
  history.replaceState(null, '', location.pathname + location.search);
  startLink(m.rec, m.seat);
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
  if (s.awaitingJoin && seat === 1) return showJoin(rec);
  startLink(rec, seat);
}

function beginGame() {
  G.undo = []; G.acts = []; G.sel = null; G.pinned = -1; G.busy = false; G.speed = 1; G.confirmEnd = false;
  G.tok = new Map(); G.names = {}; G.logLines = [];
  buildGame();
  layout();
  render();
}

// ================= the game screen =================
function buildGame() {
  closeOverlays();
  const tiles = [];
  const board = h('div.board', {});
  for (let sr = 0; sr < E.H; sr++) for (let sc = 0; sc < E.W; sc++) {
    const t = h('div.tile', { onclick: () => { const [r, c] = fromScreen(sr, sc); onTile(r, c); } });
    t.dataset.sr = sr; t.dataset.sc = sc;
    tiles.push(t); board.append(t);
  }
  const tokens = h('div.tokens'), fx = h('div.fx');
  const ground = { top: h('div.ground.top'), mid: h('div.ground.mid'), bottom: h('div.ground.bottom') };
  board.prepend(ground.top, ground.mid, ground.bottom);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'threats');
  board.append(tokens, svg, fx);
  const el = G.el = {
    board, tiles, tokens, fx, svg, ground,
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
}

function layout() {
  const g = app.querySelector('.game');
  g.style.setProperty('--t', '40px');
  const w = G.el.wrap.clientWidth - 12, hgt = G.el.wrap.clientHeight - 16;
  T = Math.max(40, Math.min(112, Math.floor(Math.min(w / 5, hgt / 7))));
  g.style.setProperty('--t', T + 'px');
}

const toScreen = (r, c) => (G.view === 0 ? [r, c] : [E.H - 1 - r, E.W - 1 - c]);
const fromScreen = (sr, sc) => (G.view === 0 ? [sr, sc] : [E.H - 1 - sr, E.W - 1 - sc]);
const center = (r, c) => { const [sr, sc] = toScreen(r, c); return { x: sc * T + T / 2, y: sr * T + T / 2 }; };
const has = (list, r, c) => list.some((t) => (Array.isArray(t) ? t[0] === r && t[1] === c : t.r === r && t.c === c));
const myTurn = () => G.s && !G.busy && !G.s.over && !G.s.awaitingJoin && G.human[G.s.active] && G.s.active === G.view && (G.mode !== 'link' || G.s.active === G.seat);
const nameOf = (p) => G.s.players[p].name;

// ================= rendering =================
function render() {
  if (!G.el || !G.s) return;
  const s = G.s, me = G.view, foe = 1 - me, P = s.players[me], Q = s.players[foe];
  for (const u of s.units) G.names[u.uid] = { name: CARDS[u.card].name, owner: u.owner };
  // top bar: the opponent
  const qf = Q.faction;
  G.el.oppWho.replaceChildren(qf ? h('img', { src: leaderUrl(qf) }) : h('img', { src: 'art/cards/leader_bb.jpg', style: { filter: 'grayscale(1)' } }),
    h('div', {}, h('b', {}, Q.joined ? Q.name : 'Waiting for a friend'), h('small', {}, qf ? FACTIONS[qf].name : 'Not joined yet')));
  const turnTxt = s.over ? 'Game over' : s.awaitingJoin ? 'Waiting to join' : s.active === me ? (G.mode === 'hotseat' ? `${P.name}'s turn` : 'Your turn') : `${nameOf(s.active)}'s turn`;
  G.el.oppPills.replaceChildren(
    h('span.pill.turn-ind', { title: `A match lasts ${E.RULES.rounds} rounds. If no King falls, the side with more of its King's health left wins.` }, turnTxt, ` · round ${Math.min(E.RULES.rounds, Math.max(1, Math.ceil(s.turn / 2)))} of ${E.RULES.rounds}`),
    h('span.pill', { title: 'Cards in their hand' }, 'Hand ', h('b', {}, Q.hand.length)),
    h('span.pill', { title: 'Their deck / discard pile' }, 'Deck ', h('b', {}, Q.deck.length), ' / ', Q.discard.length),
    h('span.pill', { title: 'Their leader power charges' }, 'Power ', h('b', {}, `${Q.charge}/${E.CHARGE}`)));
  // the Keeps
  lifeBar(G.el.enemyKeep, foe); lifeBar(G.el.myKeep, me);
  // what's selected
  const hl = highlights();
  // the ground: each side's half is painted in its faction's colours
  G.el.ground.top.className = `ground top g-${Q.faction || 'none'}`;
  G.el.ground.bottom.className = `ground bottom g-${P.faction || 'none'}`;
  // tiles
  for (const t of G.el.tiles) {
    const sr = +t.dataset.sr, sc = +t.dataset.sc, [r, c] = fromScreen(sr, sc);
    const zone = sr <= 2 ? 'foe' : sr >= 4 ? 'mine' : 'mid';
    let cls = `tile ${zone}${(sr + sc) % 2 ? ' alt' : ''}`;
    if (E.RELICS.some(([rr, cc]) => rr === r && cc === c)) cls += ' relic';
    if (E.isMoat(s, r, c)) cls += ' moat';
    const trap = s.traps.find((x) => x.r === r && x.c === c && x.owner === me);
    if (trap && G.mode !== 'hotseat') cls += ' mytrap ' + trap.id;
    const k = r * E.W + c;
    if (hl.target.has(k)) cls += ' target';
    if (hl.move.has(k)) cls += ' move';
    if (hl.blink.has(k)) cls += ' blink';
    if (hl.lane.has(k)) cls += ' lane';
    if (hl.range.has(k)) cls += ' range';
    if (hl.dock.has(k)) cls += ' dock';
    t.className = cls;
    t.style.left = sc * T + 'px'; t.style.top = sr * T + 'px';
    t.style.setProperty('--hl', hl.color);
    const lbl = sc === 4 ? ['Keep', 'Wall', 'Front', 'Field', 'Front', 'Wall', 'Keep'][sr] : '';
    const key = lbl + (trap && G.mode !== 'hotseat' ? trap.id : '');
    if (t.dataset.key !== key) {
      t.dataset.key = key;
      t.replaceChildren(...[lbl ? h('span.rowlbl', {}, lbl) : null, trap && G.mode !== 'hotseat' ? h('span.trapmark', { title: `Your hidden ${CARDS[trap.id].name}: ${CARDS[trap.id].text}` }, trap.id === 'f_snare' ? 'snare' : 'spikes') : null].filter(Boolean));
    }
  }
  // units
  const seen = new Set();
  const threat = myTurn() && G.threats ? threatMap() : { by: new Map(), lines: [] };
  for (const u of s.units) {
    seen.add(u.uid);
    let el = G.tok.get(u.uid);
    if (!el) { el = h('div.tok'); G.el.tokens.append(el); G.tok.set(u.uid, el); placeTok(el, u.r, u.c); }
    drawTok(el, u, threat.by.get(u.uid));
    placeTok(el, u.r, u.c);
  }
  for (const [uid, el] of G.tok) if (!seen.has(uid)) { el.remove(); G.tok.delete(uid); }
  drawThreatLines(threat.lines);
  renderDock();
  renderInfo();
  renderLog();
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

function placeTok(el, r, c) {
  const [sr, sc] = toScreen(r, c);
  el.style.transform = `translate(${sc * T}px, ${sr * T}px)`;
}

function drawTok(el, u, threat) {
  const s = G.s, me = G.view, mine = u.owner === me;
  const ready = myTurn() && u.owner === s.active && (E.moveTargets(s, u).length || E.attackTargets(s, u).length || E.canDock(s, u));
  const done = u.owner === s.active && !u.kw.sentry && !u.fresh && (u.attacked || (u.moved && !E.attackTargets(s, u).length && !E.canDock(s, u)));
  const sel = G.sel && (G.sel.uid === u.uid || (G.sel.kind === 'card2' && G.sel.r === u.r && G.sel.c === u.c));
  el.className = `tok ${mine ? 'me' : 'foe'} ${u.kind}${CARDS[u.card].form === 'fort' ? ' fort' : ''}${ready ? ' ready' : ''}${done ? ' done' : ''}${sel ? ' sel' : ''}${E.isDisabled(s, u) ? ' disabled' : ''}${u.kw.king ? ' king' : ''}${u.kw.synapse ? ' synapse' : ''}${u.docked ? ' core' : ''}${u.kw.colossus ? ' colossus' : ''}`;
  const icons = [];
  if (u.kw.sentry) icons.push(h('span.ic.sentry', { title: 'Sentry', html: ICONS.sentry }));
  if (u.shield) icons.push(h('span.ic.shield', { title: 'Shield', html: ICONS.shield }));
  if (u.poison) icons.push(h('span.ic.poison', { title: 'Poisoned', html: ICONS.poison }));
  if (E.isDisabled(s, u)) icons.push(h('span.ic.emp', { title: 'EMP', html: ICONS.emp }));
  if (u.fresh && u.owner === s.active && !u.kw.sentry && (u.move.k !== 'none' || u.attack.k !== 'none')) icons.push(h('span.ic.zz', { title: 'Just arrived' }, 'z'));
  if (u.hijackFrom != null) icons.push(h('span.ic', { title: 'Mind-controlled' }, '?'));
  const kids = [h('div.disc', { style: { backgroundImage: `url(${unitArt(u)})` } }), h('div.icons', {}, icons)];
  if (u.kw.king) kids.push(h('div.crown', { title: 'King', html: ICONS.crown }));
  if (u.kw.synapse) kids.push(h('div.crown.hive', { title: 'Synapse', html: ICONS.hive }));
  if (u.docked) kids.push(h('div.parts.coreparts', {}, COLOSSUS.map((id) => (u.docked.includes(id) ? h('i', { title: CARDS[id].name, style: { backgroundImage: `url(${artUrl(id)})` } }) : h('i.empty', { title: `${CARDS[id].name}: not docked yet` })))));
  if (u.attack.k !== 'none' || u.attack2) kids.push(h('div.badge.atk', {}, E.atkOf(s, u)));
  kids.push(h('div.badge.hp' + (u.dmg > 0 ? '.hurt' : ''), {}, E.hpOf(u)));
  const arm = E.armorOf(s, u);
  if (arm) kids.push(h('div.badge.arm', { title: 'Armor' }, `◆${arm}`));
  if (u.kind === 'contraption') kids.push(h('div.parts', {}, u.parts.map((p, j) => (p ? h('i', { title: CARDS[p].name, style: { backgroundImage: `url(${artUrl(p)})` } }) : h('i.empty', { title: `Empty ${u.sockets[j]} socket` })))));
  if (threat) kids.push(h('div.threat', {}, threat.dies ? `−${threat.n} ✖` : `−${threat.n}`));
  if (myTurn() && u.owner === s.active && E.canDock(s, u)) kids.push(h('div.breachtag.docktag', {}, 'DOCK'));
  el.replaceChildren(...kids);
  el.dataset.uid = u.uid;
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

function drawThreatLines(lines) {
  const svg = G.el.svg;
  svg.replaceChildren();
  for (const [a, b, kind] of lines) {
    const B = center(...b);
    const A = center(...a);
    const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    ln.setAttribute('x1', A.x); ln.setAttribute('y1', A.y); ln.setAttribute('x2', B.x); ln.setAttribute('y2', B.y);
    ln.setAttribute('stroke', kind === 'zeus' ? '#8fd3ff' : '#ff5c50'); ln.setAttribute('stroke-width', '2.5'); ln.setAttribute('stroke-dasharray', '6 5'); ln.setAttribute('opacity', '.8');
    svg.append(ln);
  }
}

function highlights() {
  const s = G.s, out = { target: new Set(), move: new Set(), blink: new Set(), lane: new Set(), range: new Set(), dock: new Set(), color: 'var(--gold)' };
  const add = (set, list) => { for (const t of list) { const [r, c] = Array.isArray(t) ? t : [t.r, t.c]; if (r != null) set.add(r * E.W + c); } };
  const sel = G.sel;
  if (!sel) return out;
  const mine = myTurn();
  if (sel.kind === 'card' && mine) {
    const id = s.players[s.active].hand[sel.i], t = E.playTargets(s, sel.i);
    out.color = `var(--${CARDS[id].type})`;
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
      out.color = 'var(--foe)';
      const core = E.canDock(s, u);
      if (core) add(out.dock, [[core.r, core.c]]);
      if (!at.length) add(out.range, E.rangeTiles(s, u));
    } else add(out.range, E.rangeTiles(s, u));
  }
  return out;
}

function renderDock() {
  const s = G.s, me = G.view, P = s.players[me], mine = myTurn();
  const f = P.faction;
  const L0 = f ? FACTIONS[f].leader : null;
  G.el.leader.className = 'leaderbtn' + (mine && E.leaderUsable(s) ? ' ready' : '') + (G.sel?.kind === 'leader' ? ' sel' : '');
  G.el.leader.replaceChildren(f ? h('img', { src: leaderUrl(f) }) : '', h('div', {}, h('div.pips', {}, [0, 1, 2].map((i) => h('i' + (i < P.charge ? '.on' : '')))), h('small', {}, L0 ? L0.power : '')));
  G.el.leader.disabled = !mine;
  G.el.cmd.replaceChildren(h('b', {}, mine ? P.cmd : '–'), h('small', {}, 'Command'));
  G.el.undo.disabled = !mine || !G.undo.length;
  G.el.end.disabled = !mine;
  G.el.end.className = 'btn endturn' + (G.confirmEnd ? ' confirm' : ' primary');
  G.el.end.textContent = G.confirmEnd ? 'Really end?' : 'End turn';
  // the hand
  const hand = G.el.hand;
  hand.className = 'hand';
  if (s.over) { hand.replaceChildren(h('button.btn', { onclick: showResult }, 'See the result')); return; }
  if (!mine || s.awaitingJoin) {
    hand.classList.add('waiting');
    const who = s.awaitingJoin ? 'your friend to join' : nameOf(s.active);
    const kids = [h('span', {}, G.busy ? `${nameOf(s.active)} is playing…` : `Waiting for ${who}`)];
    if (G.mode === 'link' && !G.busy) kids.push(h('button.btn.small', { style: { marginLeft: '10px' }, onclick: async () => showShare(await L.linkFor(G.rec), true) }, 'Send the link again'));
    hand.replaceChildren(...kids);
    return;
  }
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
  const s = G.s, sel = G.sel, mine = myTurn(), me = G.view;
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
    const owner = u.owner === me ? 'Your' : `${s.players[u.owner].name}'s`;
    return { kids, short: `${owner} <b>${CARDS[u.card].name}</b>: ${st || ''}`, img: artUrl(u.card) };
  }
  if (s.over) return { kids: [hint('The siege is over.')], short: 'The siege is over.' };
  if (!mine) return { kids: [hint(G.busy ? 'Watch what they do…' : 'Not your turn. Tap any unit to look at it.')], short: G.busy ? 'Watch what they do…' : 'Not your turn. Tap a unit to look at it.' };
  const P = s.players[s.active];
  const Q = s.players[1 - s.active];
  const goal = Q.faction === 'fs' ? 'destroy all their <b>Synapses</b>' : `kill their King, <b>${Q.faction === 'mc' ? 'the Colossus Core' : 'Kyros'}</b>`;
  const txt = `You have <b>${P.cmd} Command</b>. Play cards from your hand, then move and attack with your units. To win, ${goal}.`;
  return { kids: [hint(txt), hint('Red dashed lines show what their Sentries will hit when you end your turn.')], short: `<b>${P.cmd} Command.</b> Play cards, then move and attack. Win: ${goal}.` };
}

function renderInfo() {
  const c = infoContent();
  G.el.info.replaceChildren(...(c ? c.kids.filter(Boolean) : []));
  G.el.strip.replaceChildren(c?.img ? h('img', { src: c.img }) : '', h('div.txt', { html: c ? c.short : '' }), c?.img ? h('span', { style: { color: 'var(--gold)' } }, 'ⓘ') : '');
}

function openInfoModal() {
  const c = infoContent();
  if (!c || !c.img) return;
  const ov = overlay(h('div.dialog', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' } }, ...c.kids.filter(Boolean), h('button.btn', { onclick: () => ov.remove() }, 'Close')));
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
  if (a.t !== 'end') G.undo.push({ s: before, pinned: G.pinned, acts: G.acts.length });
  G.acts.push(a);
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
    G.rec.turns.push(G.acts); G.acts = [];
    L.saveMatch(G.rec, G.seat, { seen: G.rec.turns.length });
    const url = await L.linkFor(G.rec);
    history.replaceState(null, '', '#' + url.split('#')[1]);
    showShare(url);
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
  G.view = s.active; G.tok.forEach((el) => el.remove()); G.tok.clear();
  render();
  banner('Your turn');
}

async function finish() {
  if (G.mode === 'link' && G.acts.length) {
    G.rec.turns.push(G.acts); G.acts = [];
    L.saveMatch(G.rec, G.seat, { seen: G.rec.turns.length });
    const url = await L.linkFor(G.rec);
    history.replaceState(null, '', '#' + url.split('#')[1]);
    await wait(900);
    return showShare(url, false, true);
  }
  await wait(700);
  showResult();
}

// ================= animation =================
function tokOf(uid) { return G.tok.get(uid); }
function ensureTok(uid, fallback) {
  let el = G.tok.get(uid);
  if (el) return el;
  const u = E.unitById(G.s, uid) || fallback;
  if (!u) return null;
  el = h('div.tok'); G.el.tokens.append(el); G.tok.set(uid, el);
  if (u.maxHp != null) drawTok(el, u);
  else { el.className = `tok ${u.owner === G.view ? 'me' : 'foe'} unit`; el.replaceChildren(h('div.disc', { style: { backgroundImage: `url(${artUrl(u.card)})` } })); }
  placeTok(el, u.r, u.c);
  return el;
}
function fxAt(cls, x, y, size = T) { const el = h('div.' + cls, { style: { left: x - size / 2 + 'px', top: y - size / 2 + 'px', width: size + 'px', height: size + 'px' } }); G.el.fx.append(el); setTimeout(() => el.remove(), 900); return el; }
function float(text, x, y, kind = 'dmg') { const el = h('div.float.' + kind, { style: { left: x + 'px', top: y + 'px' } }, text); G.el.fx.append(el); setTimeout(() => el.remove(), 950); }
function tokPoint(uid) { const u = E.unitById(G.s, uid); if (u) return center(u.r, u.c); const el = tokOf(uid); if (!el) return null; const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform); return m ? { x: +m[1] + T / 2, y: +m[2] + T / 2 } : null; }
function tokPointDom(uid) { const el = tokOf(uid); if (!el) return tokPoint(uid); const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform); return m ? { x: +m[1] + T / 2, y: +m[2] + T / 2 } : null; }
async function projectile(from, to, cls = 'shot', arc = 0) {
  if (!from || !to || G.speed < 0.2) return;
  const el = h('div.' + cls.split(' ').join('.'), { style: { left: '0px', top: '0px' } });
  G.el.fx.append(el);
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - arc };
  const anim = el.animate([{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: `translate(${mid.x}px, ${mid.y}px)`, offset: 0.5 }, { transform: `translate(${to.x}px, ${to.y}px)` }], { duration: 300 * G.speed + 20, easing: 'ease-in' });
  await anim.finished.catch(() => {});
  el.remove();
}
async function lunge(uid, to) {
  const el = tokOf(uid), from = tokPointDom(uid);
  if (!el || !from || !to || G.speed < 0.2) return;
  const base = el.style.transform, dx = (to.x - from.x) * 0.38, dy = (to.y - from.y) * 0.38;
  const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(base);
  const bx = +m[1], by = +m[2];
  el.style.zIndex = 9;
  await el.animate([{ transform: base }, { transform: `translate(${bx + dx}px, ${by + dy}px)` }, { transform: base }], { duration: 260 * G.speed + 20, easing: 'ease-in-out' }).finished.catch(() => {});
  el.style.zIndex = '';
}
function setBadge(uid, cls, val) { const el = tokOf(uid); const b = el && el.querySelector('.badge.' + cls); if (b) b.textContent = val; }

// Which unit stands where, as the screen shows it right now (the state has already moved on)
function domPositions() {
  const m = new Map();
  for (const [uid, el] of G.tok) {
    const mm = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform);
    if (!mm) continue;
    const [r, c] = fromScreen(Math.round(+mm[2] / T), Math.round(+mm[1] / T));
    m.set(r * E.W + c, uid);
  }
  return m;
}

async function animate(events, { replay }) {
  const s = G.s;
  const pos = domPositions();
  const forget = (uid) => { for (const [k, v] of pos) if (v === uid) pos.delete(k); };
  for (const e of events) {
    if (e.e === 'move') { forget(e.uid); pos.set(e.to[0] * E.W + e.to[1], e.uid); }
    if (e.e === 'spawn') pos.set(e.r * E.W + e.c, e.uid);
    const N = (uid) => (G.names[uid] ? G.names[uid].name : 'unit');
    const sideCls = (p) => (p === G.view ? 'me' : 'foe');
    switch (e.e) {
      case 'turn': {
        const local = G.human[e.p] && (G.mode !== 'link' || e.p === G.seat) && (G.mode !== 'hotseat' || e.p === G.view);
        log('t', `${s.players[e.p].name}: turn ${e.n}`);
        if (local) { banner('Your turn'); sfx('turn'); await wait(450); }
        else if (G.mode !== 'hotseat') { banner(`${s.players[e.p].name}'s turn`); sfx('turn'); await wait(600); }
        break;
      }
      case 'play': {
        const d = CARDS[e.card];
        log(sideCls(e.p), `${s.players[e.p].name} plays ${d.name}`);
        if (replay) {
          const r = G.el.board.getBoundingClientRect();
          const fly = cardEl(e.card, { big: true, cls: 'playfly' });
          fly.style.left = r.left + r.width / 2 + 'px'; fly.style.top = r.top + r.height / 2 + 'px'; fly.style.position = 'fixed';
          document.body.append(fly); setTimeout(() => fly.remove(), 1150 * Math.max(G.speed, 0.3));
          await wait(950);
        }
        break;
      }
      case 'spawn': {
        G.names[e.uid] = { name: CARDS[e.card].name, owner: e.owner };
        const el = ensureTok(e.uid, { uid: e.uid, card: e.card, owner: e.owner, r: e.r, c: e.c });
        if (el && G.speed > 0.2) el.animate([{ opacity: 0, transform: el.style.transform + ' scale(.4)' }, { opacity: 1, transform: el.style.transform }], { duration: 260 });
        sfx('deploy');
        await wait(200);
        break;
      }
      case 'attach': {
        const p = tokPointDom(e.uid);
        if (p) { fxAt('flash', p.x, p.y); float(`+${CARDS[e.card].name}`, p.x, p.y - T / 3, 'info'); }
        const u = E.unitById(s, e.uid), el = tokOf(e.uid);
        if (u && el) drawTok(el, u);
        sfx('deploy');
        await wait(300);
        break;
      }
      case 'move': {
        const el = tokOf(e.uid);
        if (el) placeTok(el, e.to[0], e.to[1]);
        if (e.how === 'blink' || e.how === 'pull') { const p = center(e.to[0], e.to[1]); fxAt('flash bolt', p.x, p.y); }
        sfx('move');
        await wait(e.how ? 320 : 300);
        break;
      }
      case 'attack': {
        const from = tokPointDom(e.uid);
        const to = center(e.r, e.c);
        const target = N(pos.get(e.r * E.W + e.c));
        log(sideCls(G.names[e.uid]?.owner), `${N(e.uid)}${e.how === 'sentry' ? ' (Sentry)' : ''} → ${target}`);
        if (e.k === 'melee' || e.k === 'sweep') { sfx('hit'); await lunge(e.uid, to); }
        else if (e.k === 'zap') { sfx('zap'); await projectile(from, to, 'shot zap'); }
        else { sfx(e.k === 'beam' ? 'bolt' : 'shoot'); await projectile(from, to, e.k === 'beam' ? 'shot zap' : e.how === 'sentry' ? 'shot sentry' : 'shot', e.k === 'lob' ? T * 1.2 : 0); }
        break;
      }
      case 'damage': {
        const p = tokPointDom(e.uid);
        if (p) { float(`−${e.n}`, p.x, p.y - T * 0.15); const el = tokOf(e.uid); if (el && G.speed > 0.2) el.querySelector('.disc')?.animate([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 180 }); }
        setBadge(e.uid, 'hp', Math.max(0, e.hp));
        if (e.how === 'poison') log('', `${N(e.uid)} takes 1 poison`);
        else if (e.how === 'clock') log('', `The siege drags on: ${N(e.uid)} crumbles for ${e.n}`);
        else if (e.how === 'explosion') log('', `${N(e.uid)} is caught in the blast`);
        sfx('hit');
        await wait(170);
        break;
      }
      case 'blocked': { const p = tokPointDom(e.uid); if (p) float('Blocked!', p.x, p.y, 'info'); log('', `${N(e.uid)}'s Shield blocks the hit`); await wait(250); break; }
      case 'die': {
        forget(e.uid);
        const el = tokOf(e.uid), p = tokPointDom(e.uid);
        if (p) fxAt(e.how === 'abduct' ? 'flash bolt' : 'flash die', p.x, p.y, T * 1.2);
        log('', `✖ ${N(e.uid)} ${e.how === 'abduct' ? 'is abducted' : 'is destroyed'}`);
        sfx('die');
        if (el) { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); G.tok.delete(e.uid); }
        await wait(260);
        break;
      }
      case 'heal': { const p = tokPointDom(e.uid); if (p) float(`+${e.n}`, p.x, p.y, 'heal'); setBadge(e.uid, 'hp', e.hp); sfx('heal'); await wait(150); break; }
      case 'buff': case 'status': {
        const p = e.uid != null ? tokPointDom(e.uid) : null;
        if (p) float(e.text, p.x, p.y - T / 3, 'info');
        else if (e.p != null) banner(e.text);
        if (e.uid != null) log('', `${N(e.uid)}: ${e.text}`); else log('', e.text);
        await wait(e.uid != null ? 280 : 500);
        break;
      }
      case 'dock': {
        const el = tokOf(e.uid);
        log(sideCls(G.names[e.uid]?.owner), `${N(e.uid)} docks onto the Colossus`);
        if (el && G.speed > 0.2) {
          const [sr, sc] = toScreen(e.to[0], e.to[1]);
          await el.animate([{ transform: el.style.transform }, { transform: `translate(${sc * T}px, ${sr * T}px) scale(.5)`, opacity: 0.3 }], { duration: 420, easing: 'ease-in' }).finished.catch(() => {});
        }
        if (el) { el.remove(); G.tok.delete(e.uid); }
        sfx('deploy');
        break;
      }
      case 'colossus': {
        const p = tokPointDom(e.uid);
        banner('COLOSSUS ASSEMBLED');
        log(sideCls(e.p), `${s.players[e.p].name}'s Colossus is complete!`);
        if (p) { fxAt('flash bolt', p.x, p.y, T * 2.4); fxAt('flash', p.x, p.y, T * 1.6); }
        const el = tokOf(e.uid), u = E.unitById(s, e.uid);
        if (el && u) drawTok(el, u);
        sfx('boom');
        await wait(1100);
        break;
      }
      case 'rage': {
        banner('The hive rages');
        log(sideCls(e.p), `A Synapse falls: ${s.players[e.p].name}'s swarm gets +1 ATK`);
        for (const u of s.units) if (u.owner === e.p && u.attack.k !== 'none') { const p = tokPointDom(u.uid); if (p) float('+1', p.x, p.y - T / 3, 'info'); }
        sfx('zap');
        await wait(700);
        break;
      }
      case 'petrify': {
        const p = center(e.r, e.c);
        fxAt('flash', p.x, p.y, T * 1.4);
        float('Stone!', p.x, p.y - T / 3, 'info');
        log('', `Medusa turns ${N(e.target)} to stone`);
        sfx('zap');
        await wait(450);
        break;
      }
      case 'explode': {
        const p = center(e.r, e.c);
        fxAt('flash die', p.x, p.y, T * 3);
        sfx('boom');
        log('', 'BOOM! The cart explodes');
        await wait(350);
        break;
      }
      case 'stasis': {
        const p = center(e.r, e.c);
        fxAt('flash bolt', p.x, p.y, T * 3);
        sfx('zap');
        log(sideCls(e.p), 'Stasis Field: time stops');
        await wait(450);
        break;
      }
      case 'trap': {
        const p = center(e.r, e.c);
        fxAt('flash die', p.x, p.y, T * 1.4);
        float(e.id === 'f_snare' ? 'Snared!' : 'Spikes!', p.x, p.y - T / 2, 'info');
        log(sideCls(e.owner), `${N(e.uid)} steps on a hidden ${CARDS[e.id].name}`);
        sfx('hit');
        await wait(500);
        break;
      }
      case 'oil': {
        const p = center(e.r, e.c);
        fxAt('flash', p.x, p.y, T * 3);
        log('', 'Boiling oil pours down from the walls');
        sfx('boom');
        await wait(350);
        break;
      }
      case 'clock': {
        const p = tokPointDom(e.uid);
        if (p) float('The siege drags on', p.x, p.y - T / 2, 'info');
        await wait(300);
        break;
      }
      case 'zeus': {
        const p = center(e.r, e.c);
        fxAt('flash bolt', p.x, p.y, T * 1.6); sfx('bolt');
        log('', `Zeus hurls lightning at ${N(pos.get(e.r * E.W + e.c))}`);
        await wait(350);
        break;
      }
      case 'leader': {
        const f = FACTIONS[e.faction];
        banner(f.leader.power);
        log(sideCls(e.p), `${s.players[e.p].name} uses ${f.leader.power}`);
        if (e.faction === 'bb' && e.r != null) { const p = center(e.r, e.c); fxAt('flash bolt', p.x, p.y, T * 1.8); sfx('bolt'); }
        await wait(600);
        break;
      }
      case 'emp': {
        const [, sc] = toScreen(0, e.c);
        const el = h('div.lanefx', { style: { left: sc * T + 'px' } }); G.el.fx.append(el); setTimeout(() => el.remove(), 700);
        sfx('zap'); log(sideCls(e.p), 'EMP blast'); await wait(450);
        break;
      }
      case 'hijack': case 'release': { const p = tokPointDom(e.uid); if (p) { fxAt('flash bolt', p.x, p.y); float(e.e === 'hijack' ? 'Mind-controlled!' : 'Released', p.x, p.y - T / 3, 'info'); } log('', `${N(e.uid)} ${e.e === 'hijack' ? 'is mind-controlled' : 'snaps out of it'}`); await wait(350); break; }
      case 'abduct': { const p = center(e.r, e.c); fxAt('flash bolt', p.x, p.y, T * 1.5); sfx('zap'); await wait(300); break; }
      case 'sacrifice': { const p = tokPointDom(e.uid); if (p) fxAt('flash die', p.x, p.y); log('', `${N(e.uid)} is offered to the gods`); await wait(200); break; }
      case 'reshuffle': log('', `${s.players[e.p].name} reshuffles their discard pile`); break;
      case 'join': banner(`${s.players[1].name} joins as ${FACTIONS[e.faction].name}`); await wait(700); break;
      default: break;
    }
  }
}

// ================= overlays =================
function overlay(child) { const ov = h('div.overlay', {}, child); document.body.append(ov); return ov; }
function closeOverlays() { document.querySelectorAll('.overlay, .banner, .toast, .playfly, .skip').forEach((e) => e.remove()); }
function banner(text) { const b = h('div.banner', {}, text); document.body.append(b); setTimeout(() => b.remove(), 1350); }
function toast(text, kind) { document.querySelectorAll('.toast').forEach((t) => t.remove()); const t = h('div.toast', {}, text); if (kind === 'info') { t.style.background = '#1d2230'; t.style.borderColor = '#3a4152'; t.style.color = '#dfe6f3'; } document.body.append(t); setTimeout(() => t.remove(), 2300); }
function skipButton() { const b = h('button.btn.skip', { onclick: () => { G.speed = 0.02; b.remove(); } }, 'Skip ⏩'); document.body.append(b); return b; }

function showShare(url, again = false, final = false) {
  const s = G.s, opp = s.players[1 - G.seat];
  const first = !opp.joined;
  const title = final ? (s.winner === G.seat ? 'Victory! Send the final link' : 'Send the final link') : first ? 'Invite a friend' : `Your turn is done`;
  const msg = final ? `Send this so ${opp.name} can watch how it ended.`
    : first ? 'Send this link to a friend. They pick a faction, take their turn, and send you a link back. Anyone with the link can join, so send it to one person.'
      : `Send this link to ${opp.name}. When they've played, they'll send you one back. ${again ? '' : 'Your matches are also listed on the main menu.'}`;
  const ta = h('textarea.linkbox', { readonly: true }, url);
  const copy = h('button.btn.primary', { onclick: async () => { try { await navigator.clipboard.writeText(url); copy.textContent = 'Copied!'; } catch { ta.select(); document.execCommand('copy'); copy.textContent = 'Copied!'; } } }, 'Copy link');
  const share = navigator.share ? h('button.btn', { onclick: () => navigator.share({ title: 'Siegeworks', text: first ? 'Siege me in Siegeworks:' : 'Your turn in Siegeworks:', url }).catch(() => {}) }, 'Share…') : null;
  const ov = overlay(h('div.dialog', {}, h('h2', {}, title), h('p', {}, msg), ta,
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
  sfx(me == null || won ? 'win' : 'lose');
  const timeUp = E.lifePieces(s, 1 - w).length && E.RULES.rounds * 2 <= s.turn;
  const pct = (p) => Math.round(E.lifeShare(s, p) * 100);
  const how = loser.faction === 'fs' ? 'wiped out the Hivemind' : loser.faction === 'mc' ? 'brought down the Colossus Core' : 'killed Kyros the Red';
  const line = timeUp
    ? `${E.RULES.rounds} rounds are up. ${s.players[w].name}'s King came through with ${pct(w)}% of its health against ${pct(1 - w)}%.`
    : `${s.players[w].name}'s ${FACTIONS[s.players[w].faction].name} ${how} in round ${Math.ceil(s.turn / 2)}.`;
  const kids = [h('img', { src: leaderUrl(s.players[w].faction), style: { width: '110px', height: '110px', borderRadius: '50%', objectFit: 'cover', border: '3px solid var(--gold)' } }),
    h('div.big', {}, headline),
    h('p', {}, line)];
  // cards won: 3 for a win, 1 for a loss (bot and friend matches)
  if (me != null) {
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
  overlay(h('div.dialog.result', {}, kids));
}

// ================= the fortress =================
// What you start every match with: your King (or Synapses) and the walls, towers and traps you built, on your three rows
function showFort(faction = 'bb') {
  G.mode = null; G.el = null;
  closeOverlays();
  const P = G.profile;
  let fort = PF.fortFor(P, faction);
  let pick = 'f_wall'; // the piece being placed, or 'life' to move the King / a Synapse
  let moving = -1;
  const lifeId = faction === 'bb' ? 'bb_king' : faction === 'mc' ? 'mc_core' : 'fs_synapse';
  const at = (rel, c) => {
    const li = fort.life.findIndex(([r, cc]) => r === rel && cc === c);
    if (li >= 0) return { life: li };
    const pi = fort.pieces.findIndex(([, r, cc]) => r === rel && cc === c);
    return pi >= 0 ? { piece: pi, id: fort.pieces[pi][0] } : null;
  };
  const tryFort = (next, okMsg) => {
    const bad = E.fortProblem(faction, next);
    if (bad) { toast(bad, 'info'); return false; }
    fort = next; if (okMsg) sfx('click');
    return true;
  };
  const onTileClick = (rel, c) => {
    const here = at(rel, c);
    const next = structuredClone(fort);
    if (moving >= 0) { // put the King / Synapse down here
      if (here) { moving = here.life ?? -1; draw(); return; }
      next.life[moving] = [rel, c];
      if (tryFort(next, true)) moving = -1;
      draw(); return;
    }
    if (here && here.life != null) { moving = here.life; draw(); return; }
    if (here) { next.pieces.splice(here.piece, 1); fort = next; sfx('click'); draw(); return; } // take it out
    next.pieces.push([pick, rel, c]);
    tryFort(next, true);
    draw();
  };
  const draw = () => {
    const cost = E.fortCost(fort), bad = E.fortProblem(faction, fort);
    const grid = h('div.fortgrid.g-' + faction);
    for (const rel of [2, 1, 0]) for (let c = 0; c < E.W; c++) {
      const here = at(rel, c);
      const tile = h('button.forttile' + (rel === 0 ? '.keep' : rel === 1 ? '.wall' : '.front'), { onclick: () => onTileClick(rel, c) });
      if (c === 4) tile.append(h('span.rowlbl', {}, ['Keep', 'Wall', 'Front'][rel]));
      if (here && here.life != null) tile.append(h('div.fortpiece.life' + (moving === here.life ? '.moving' : ''), { style: { backgroundImage: `url(${artUrl(lifeId)})` } }, h('span', { html: faction === 'fs' ? ICONS.hive : ICONS.crown })));
      else if (here) {
        const d = CARDS[here.id];
        if (d.terrain === 'moat') tile.classList.add('moat');
        else if (d.trap) tile.append(h('span.trapmark', {}, here.id === 'f_snare' ? 'snare' : 'spikes'));
        else tile.append(h('div.fortpiece', { style: { backgroundImage: `url(${artUrl(here.id)})` }, title: d.name }));
      }
      grid.append(tile);
    }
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
        h('div.panel', {},
          h('h3', {}, `${FACTIONS[faction].name} fortress: ${cost}/${FORT_BUDGET} points`),
          h('div.fortmeter', {}, h('i', { style: { width: Math.min(100, cost / FORT_BUDGET * 100) + '%' } })),
          h('p.forthint', {}, moving >= 0 ? `Tap a tile to move your ${faction === 'fs' ? 'Synapse' : 'King'}.` : `Tap a tile to build a ${CARDS[pick].name} there. Tap something you built to take it down. Tap your ${faction === 'fs' ? 'Synapses' : 'King'} to move ${faction === 'fs' ? 'one' : 'him'}.`),
          h('div.fortfield', {}, h('span', {}, 'the Field, then the enemy, are this way ↑')),
          grid,
          bad ? h('p', { style: { color: '#ff9b8f', fontSize: '13px' } }, bad) : h('p', { style: { color: 'var(--good)', fontSize: '13px' } }, 'Ready. Save it to use it in your next match.')),
        h('div.panel.fortpalette', {}, h('h3', {}, 'Build'), palette)),
      h('div.actionbar', {},
        h('button.btn', { onclick: showTitle }, 'Back'),
        h('button.btn', { onclick: () => { fort = structuredClone(DEFAULT_FORTS[faction]); moving = -1; draw(); } }, 'Default'),
        h('button.btn', { onclick: () => { fort = { life: fort.life, pieces: [] }; moving = -1; draw(); } }, 'Clear'),
        h('button.btn.primary', { disabled: !!bad, onclick: () => { P.forts[faction] = structuredClone(fort); PF.saveProfile(P); toast('Fortress saved. Your next match starts with it.', 'info'); } }, 'Save fortress'))));
    window.scrollTo(0, y);
  };
  draw();
}

// ================= decks =================
function showDecks(faction = 'bb') {
  G.mode = null; G.el = null;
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
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); const ov = overlay(h('div.dialog', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' } }, cardEl(id, { big: true }), keywordList(d.kw || (d.give && d.give.kw) || (d.builtin && d.builtin.kw)), h('button.btn', { onclick: () => ov.remove() }, 'Close'))); });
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
      h('button.btn', { onclick: (e) => { setMuted(!isMuted()); e.target.textContent = isMuted() ? 'Sound: off' : 'Sound: on'; } }, isMuted() ? 'Sound: off' : 'Sound: on'),
      h('button.btn', { onclick: (e) => { G.threats = !G.threats; e.target.textContent = G.threats ? 'Sentry warnings: on' : 'Sentry warnings: off'; render(); } }, G.threats ? 'Sentry warnings: on' : 'Sentry warnings: off'),
      G.mode === 'link' ? h('button.btn', { onclick: async () => { ov.remove(); showShare(await L.linkFor(G.rec), true); } }, 'Match link') : null,
      h('button.btn', { onclick: () => { ov.remove(); showTitle(); } }, 'Leave to the main menu'),
      h('button.btn', { onclick: () => ov.remove() }, 'Back to the game'))));
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
}

function showLog() {
  const ov = overlay(h('div.dialog', {}, h('h2', {}, 'Battle log'), h('div.log', { style: { maxHeight: '60vh' } }, G.logLines.slice(-150).map(([cls, txt]) => h('div', { class: cls }, txt))), h('button.btn', { style: { marginTop: '10px' }, onclick: () => ov.remove() }, 'Close')));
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
      h('li', {}, `Going second: you draw ${E.RULES.p2Draw} extra card and get +${E.RULES.p2Bonus} Command on your first ${E.RULES.p2Turns} turns.`)),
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
    h('button.btn.primary', { onclick: () => ov.remove() }, 'Got it')));
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
}
