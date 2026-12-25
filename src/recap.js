// What happened on the other player's turn, in words: for a friend's turn that arrives days later, when the board alone
// doesn't tell you what changed. Pure (no DOM): recap({ before, after, events, viewer, msg }) ->
//   { who, lines: [{ cls, text }], life: [{ mine, label, from, to }], msg }
// cls is 'bad' (it hurt you), 'good' (it hurt them) or '' (neutral). Plain text only: the screen puts it in text nodes.
import { CARDS, FACTIONS } from './cards.js';
import { lifePieces, hpOf } from './engine.js';

const nameOf = (id) => CARDS[id]?.name || 'a unit';
const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const counted = (ids) => { const n = new Map(); for (const id of ids) n.set(id, (n.get(id) || 0) + 1); return [...n].map(([id, k]) => (k > 1 ? `${nameOf(id)} ×${k}` : nameOf(id))); };

export function recap({ before, after, events, viewer, msg = '' }) {
  const them = 1 - viewer, P = after.players[them];
  const who = P.name || 'Your friend';
  const card = new Map(), owner = new Map(); // uid -> card / owner, for everything that was on the board at any point
  for (const u of before.units) { card.set(u.uid, u.card); owner.set(u.uid, u.owner); }
  for (const e of events) if (e.e === 'spawn') { card.set(e.uid, e.card); owner.set(e.uid, e.owner); }
  const lines = [], add = (cls, text) => lines.push({ cls, text });
  const mineOrTheirs = (uid) => (owner.get(uid) === viewer ? 'your' : 'their');

  // what they played
  const played = events.filter((e) => e.e === 'play' && e.p === them).map((e) => e.card);
  const join = events.find((e) => e.e === 'join');
  if (join) add('', `${who} joined as ${FACTIONS[join.faction].name}.`);
  if (played.length) add('', `Played ${list(counted(played))}.`);
  for (const e of events) {
    if (e.e === 'leader' && e.p === them) add('', `Used their leader power, ${FACTIONS[e.faction].leader.power}.`);
    if (e.e === 'colossus') add(e.p === viewer ? 'good' : 'bad', e.p === viewer ? 'Your Colossus is complete!' : 'Their Colossus is complete!');
    if (e.e === 'rage') add(e.p === viewer ? 'bad' : 'good', e.p === viewer ? 'One of your Synapses fell (your swarm gets +1 ATK).' : 'One of their Synapses fell (their swarm gets +1 ATK).');
    if (e.e === 'hijack') add(owner.get(e.uid) === viewer ? 'bad' : '', `They mind-controlled ${mineOrTheirs(e.uid)} ${nameOf(card.get(e.uid))}.`);
    if (e.e === 'trap') add(e.owner === viewer ? 'good' : 'bad', e.owner === viewer
      ? `Their ${nameOf(card.get(e.uid))} stepped on your hidden ${nameOf(e.id)}.`
      : `Your ${nameOf(card.get(e.uid))} stepped on their hidden ${nameOf(e.id)}.`);
  }
  // what died, and what killed it (the last attacker or trap before the blow)
  let by = null;
  const killsOfMine = [], killsOfTheirs = [];
  for (const e of events) {
    if (e.e === 'attack' || e.e === 'zeus' || e.e === 'oil') by = { uid: e.uid, sentry: e.how === 'sentry' };
    else if (e.e === 'trap') by = { trap: e.id, owner: e.owner };
    else if (e.e === 'explode') by = { text: 'an explosion' };
    else if (e.e === 'damage' && e.how === 'poison') by = { text: 'poison' };
    else if (e.e === 'die') {
      if (e.how === 'abduct') { (owner.get(e.uid) === viewer ? killsOfMine : killsOfTheirs).push(`${nameOf(e.card)} (abducted)`); continue; }
      const what = nameOf(e.card), killer = by?.uid != null ? nameOf(card.get(by.uid)) : by?.trap ? nameOf(by.trap) : by?.text;
      (owner.get(e.uid) === viewer ? killsOfMine : killsOfTheirs).push(killer ? `${what} (by ${killer})` : what);
    }
  }
  if (killsOfMine.length) add('bad', `You lost ${list(killsOfMine)}.`);
  if (killsOfTheirs.length) add('good', `They lost ${list(killsOfTheirs)}.`);
  if (!lines.length) add('', 'A quiet turn: nothing changed hands.');

  // the Kings (or Hivemind): how much health each side had before and after
  const health = (s, p) => lifePieces(s, p).reduce((n, u) => n + hpOf(u), 0);
  const label = (s, p, mine) => (s.players[p].faction === 'fs' ? (mine ? 'Your Hivemind' : 'Their Hivemind') : mine ? 'Your King' : 'Their King');
  const life = [viewer, them].filter((p) => before.players[p].joined || after.players[p].joined).map((p) => ({
    mine: p === viewer, label: label(after, p, p === viewer), from: before.players[p].joined ? health(before, p) : health(after, p), to: health(after, p),
  }));
  const win = events.find((e) => e.e === 'win');
  if (win) add(win.p === viewer ? 'good' : 'bad', win.how === 'concede' ? (win.p === viewer ? `${who} conceded. You win!` : 'You conceded.') : win.p === viewer ? 'You win!' : `${who} wins.`);
  return { who, lines, life, msg: String(msg || '') };
}
