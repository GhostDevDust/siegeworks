import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame, apply, clone, replay, unitAt, hpOf, atkOf, moveTargets, attackTargets, playTargets, legalActions, canDock,
  previewEnd, deckProblem, coreOf, lifePieces, fortProblem, fortCost, fogFor, isMoat, lifeShare, RULES, _test,
} from '../src/engine.js';
import { DECKS, CARDS, COLOSSUS, DEFAULT_FORTS, FORT_BUDGET } from '../src/cards.js';
import { botTurn, seededRandom, HARD_DECKS, deckForLevel } from '../src/bot.js';

const { spawn } = _test;
// A game with empty hands and bare fortresses (just the Kings and Synapses), so each test builds the position it needs
const bare = (f) => ({ life: DEFAULT_FORTS[f].life, pieces: [] });
function blank(f0 = 'bb', f1 = 'mc', forts = [bare(f0), bare(f1)]) {
  const s = newGame({ seed: 1, factions: [f0, f1], forts });
  for (const P of s.players) { P.hand = []; P.cmd = 10; }
  return s;
}
const ready = (u) => { u.fresh = false; return u; };
const end = (s) => apply(s, { t: 'end', keep: -1 });

test('a new game puts the Kings, Synapses and fortresses on the board, deals 5 cards and 12 Command', () => {
  const s = newGame({ seed: 42, factions: ['bb', 'fs'] });
  assert.equal(s.players[0].hand.length, 5);
  assert.equal(s.players[0].cmd, RULES.cmd);
  assert.equal(unitAt(s, 5, 2).card, 'f_tower', "Bloodbath's default Watchtower");
  assert.ok(s.traps.some((t) => t.owner === 1), 'Farsiders brought hidden traps');
  assert.equal(unitAt(s, 6, 2).card, 'bb_king');
  assert.deepEqual(lifePieces(s, 1).map((u) => [u.r, u.c]), [[0, 0], [0, 2], [0, 4]]);
  const m = newGame({ seed: 2, factions: ['mc', 'bb'] });
  assert.equal(coreOf(m, 0).card, 'mc_core');
  for (const f of ['bb', 'fs', 'mc']) {
    assert.equal(deckProblem(f, DECKS[f]), null, f);
    assert.equal(deckProblem(f, HARD_DECKS[f]), null, 'hard ' + f);
  }
});

test('deck rules: 20 cards, your faction or Workshop, copies by rarity', () => {
  assert.match(deckProblem('bb', DECKS.bb.slice(1)), /exactly 20/);
  assert.match(deckProblem('bb', [...DECKS.bb.slice(1), 'fs_skitter']), /another faction/);
  assert.match(deckProblem('bb', [...DECKS.bb.slice(1), 'bb_zeus']), /Too many copies of Zeus/);
  assert.match(deckProblem('bb', [...DECKS.bb.slice(1), 'bb_king']), /can't go in a deck/);
  const mine = [...DECKS.bb.slice(0, 19), 'w_catapult'];
  assert.equal(deckProblem('bb', mine), null);
  const s = newGame({ seed: 3, factions: ['bb', 'mc'], decks: [mine, null] });
  assert.ok([...s.players[0].deck, ...s.players[0].hand].includes('w_catapult'), 'the custom deck is the one in play');
  for (const id of Object.keys(CARDS)) assert.ok(CARDS[id].text, id);
});

test('Attack units go in your Front row and cannot act the turn they arrive', () => {
  const s = blank();
  s.players[0].hand = ['bb_raider'];
  assert.ok(playTargets(s, 0).tiles.every(([r]) => r === 4));
  apply(s, { t: 'play', i: 0, r: 4, c: 2 });
  const u = unitAt(s, 4, 2);
  assert.deepEqual(moveTargets(s, u), []);
  assert.throws(() => apply(s, { t: 'move', u: u.uid, r: 3, c: 2 }));
});

test('Defense goes in the Wall row, Special in the Keep row, a new Synapse in the Keep row', () => {
  const s = blank('fs', 'bb');
  s.players[0].hand = ['fs_spore', 'fs_mutagen', 'fs_synapse'];
  assert.ok(playTargets(s, 0).tiles.every(([r]) => r === 5));
  assert.deepEqual(playTargets(s, 2).tiles.map((t) => t.join()), ['6,1', '6,3']);
});

test('March is blocked by units, Leap and Fly go over them', () => {
  const s = blank();
  const raider = ready(spawn(s, 0, 'bb_raider', 4, 2));
  spawn(s, 1, 'mc_wall', 3, 2);
  assert.ok(!moveTargets(s, raider).some(([r, c]) => r === 2 && c === 2), 'march stops at the wall');
  const rider = ready(spawn(s, 0, 'bb_centaur', 4, 0));
  assert.deepEqual(moveTargets(s, rider).map((t) => t.join()).sort(), ['2,1', '5,2', '6,1']);
  const harpy = ready(spawn(s, 0, 'bb_harpy', 4, 3));
  assert.ok(moveTargets(s, harpy).some(([r, c]) => r === 2 && c === 1), 'flies diagonally over the wall line');
});

test('Sentries fire on their own at the end of the enemy turn, at the closest enemy', () => {
  const s = blank('bb', 'mc');
  spawn(s, 1, 'mc_gatling', 1, 1);
  const near = ready(spawn(s, 0, 'bb_raider', 3, 1));
  const far = ready(spawn(s, 0, 'bb_raider', 4, 1));
  const pv = previewEnd(s).events.filter((e) => e.e === 'attack' && e.how === 'sentry');
  assert.deepEqual([pv[0].r, pv[0].c], [3, 1]);
  end(s);
  assert.equal(hpOf(near), 1);
  assert.equal(hpOf(far), 3);
});

test('Killing the enemy King wins', () => {
  const s = blank('mc', 'bb');
  const kyros = unitAt(s, 0, 2);
  kyros.dmg = kyros.maxHp - 1;
  const rivet = ready(spawn(s, 0, 'mc_rivet', 2, 2));
  apply(s, { t: 'attack', u: rivet.uid, r: 0, c: 2 }); // Shoot 3 up the lane
  assert.equal(s.over, true);
  assert.equal(s.winner, 0);
  assert.throws(() => end(s));
});

test('Kyros rallies the units next to him', () => {
  const s = blank('bb', 'mc');
  const r = spawn(s, 0, 'bb_raider', 5, 2);
  assert.equal(atkOf(s, r), 3, '2 + Rally');
  r.r = 4;
  assert.equal(atkOf(s, r), 2);
});

test('The Hivemind: every Synapse must fall, and each one lost enrages the swarm', () => {
  const s = blank('bb', 'fs');
  const stalker = spawn(s, 1, 'fs_stalker', 2, 2);
  const [a, b, c] = lifePieces(s, 1);
  for (const x of [a, b, c]) x.dmg = x.maxHp - 1;
  const harpy = ready(spawn(s, 0, 'bb_harpy', 1, 0));
  apply(s, { t: 'attack', u: harpy.uid, r: 0, c: 0 });
  assert.equal(s.over, false);
  assert.equal(atkOf(s, stalker), 4, 'the hive rages: +1 ATK');
  const h2 = ready(spawn(s, 0, 'bb_harpy', 1, 2));
  apply(s, { t: 'attack', u: h2.uid, r: 0, c: 2 });
  const h3 = ready(spawn(s, 0, 'bb_harpy', 1, 4));
  apply(s, { t: 'attack', u: h3.uid, r: 0, c: 4 });
  assert.equal(s.over, true);
  assert.equal(s.winner, 0);
});

test('The Colossus: parts arrive as vehicles, dock a turn later, and four make the Colossus', () => {
  const s = blank('mc', 'bb');
  const core = coreOf(s, 0);
  s.players[0].hand = [...COLOSSUS];
  s.players[0].cmd = 30;
  assert.ok(playTargets(s, 0).tiles.every(([r]) => r === 5), 'parts go in the Wall row');
  apply(s, { t: 'play', i: 0, r: 5, c: 1 });
  const legs = unitAt(s, 5, 1);
  assert.equal(canDock(s, legs), null, 'not on the turn it arrives');
  legs.fresh = false;
  assert.equal(canDock(s, legs), core);
  apply(s, { t: 'dock', u: legs.uid });
  assert.equal(unitAt(s, 5, 1), null);
  assert.deepEqual(core.docked, ['mc_legs']);
  assert.equal(core.maxHp, CARDS.mc_core.hp + 4);
  assert.equal(core.move.n, 2, 'March 2 with legs');
  for (const [i, c] of [[0, 2], [0, 3]]) apply(s, { t: 'play', i, r: 5, c });
  for (const u of s.units.filter((u) => u.owner === 0 && CARDS[u.card].form === 'component')) { u.fresh = false; apply(s, { t: 'dock', u: u.uid }); }
  assert.equal(core.kw.colossus, undefined);
  apply(s, { t: 'play', i: 0, r: 5, c: 1 });
  const last = unitAt(s, 5, 1);
  last.fresh = false;
  apply(s, { t: 'dock', u: last.uid });
  assert.equal(core.kw.colossus, 1);
  assert.equal(core.attack2.k, 'beam');
  const kyros = unitAt(s, 0, 2);
  core.r = 4; core.c = 2; core.attacked = false;
  assert.ok(attackTargets(s, core).some((t) => t.r === 0 && t.c === 2), 'the Titan Beam reaches 4 tiles');
  assert.ok(atkOf(s, core) >= 6);
  assert.ok(kyros);
});

test('Breakers deal double damage to structures', () => {
  const s = blank('bb', 'mc');
  const mino = ready(spawn(s, 0, 'bb_minotaur', 2, 3));
  const wall = spawn(s, 1, 'mc_wall', 1, 3);
  apply(s, { t: 'attack', u: mino.uid, r: 1, c: 3 });
  assert.equal(unitAt(s, 1, 3), null);
  assert.equal(wall.dmg, 7);
});

test('Mind Hijack: the stolen unit goes home at the end of the turn (and Kings can’t be taken)', () => {
  const s = blank('fs', 'bb');
  const raider = spawn(s, 1, 'bb_raider', 3, 1);
  s.players[0].hand = ['fs_hijack'];
  assert.ok(!playTargets(s, 0).tiles.some(([r, c]) => r === 0 && c === 2), 'not Kyros');
  apply(s, { t: 'play', i: 0, r: 3, c: 1 });
  assert.equal(raider.owner, 0);
  end(s);
  assert.equal(unitAt(s, 3, 1).owner, 1);
});

test('EMP stops enemy Sentries from firing', () => {
  const s = blank('mc', 'bb');
  spawn(s, 1, 'bb_archer', 1, 1);
  const rivet = ready(spawn(s, 0, 'mc_rivet', 3, 1));
  s.players[0].hand = ['mc_emp'];
  apply(s, { t: 'play', i: 0, r: 0, c: 1 });
  end(s);
  assert.equal(rivet.dmg, 0);
});

test('Skitterlings swarm and Hive Call brings two more, ready to go', () => {
  const s = blank('fs', 'mc');
  s.players[0].hand = ['fs_skitter'];
  apply(s, { t: 'play', i: 0, r: 4, c: 2 });
  assert.equal(s.units.filter((u) => u.card === 'fs_skitter').length, 2);
  s.players[0].charge = 3;
  apply(s, { t: 'leader' });
  assert.equal(s.units.filter((u) => u.card === 'fs_skitter' && !u.fresh).length, 2);
});

test('A Bomb Cart explodes when destroyed; Medusa turns the closest enemy to stone', () => {
  const s = blank('bb', 'mc');
  const cart = spawn(s, 1, 'w_bombcart', 2, 2);
  const mine = spawn(s, 0, 'bb_hoplite', 3, 2);
  const theirs = spawn(s, 1, 'mc_rivet', 2, 1);
  cart.dmg = 2;
  const raider = ready(spawn(s, 0, 'bb_raider', 3, 3));
  apply(s, { t: 'attack', u: raider.uid, r: 2, c: 2 });
  assert.equal(unitAt(s, 2, 2), null);
  assert.ok(mine.dmg > 0 && theirs.dmg > 0, 'the blast hits both sides');
  spawn(s, 0, 'bb_medusa', 6, 0);
  const rocket = spawn(s, 1, 'mc_rocket', 4, 0);
  end(s);
  assert.ok(rocket.disabledUntil > s.turn, 'petrified for the enemy turn');
});

test(`After ${RULES.rounds} rounds the side with more of its King's health left wins`, () => {
  const s = blank('bb', 'mc');
  s.players[0].turns = RULES.rounds; s.players[1].turns = RULES.rounds - 1;
  end(s); // player 1 ends their last turn; player 2 starts their last
  assert.equal(s.over, false);
  coreOf(s, 1).dmg = 4;
  end(s);
  assert.equal(s.over, true);
  assert.equal(s.winner, 0, 'the Core lost half its health, Kyros none');
  assert.ok(lifeShare(s, 0) > lifeShare(s, 1));
});

test('fortress rules: budget, rows, and room left to play cards', () => {
  for (const f of ['bb', 'fs', 'mc']) {
    assert.equal(fortProblem(f, DEFAULT_FORTS[f]), null, f);
    assert.ok(fortCost(DEFAULT_FORTS[f]) <= FORT_BUDGET);
  }
  assert.match(fortProblem('bb', { life: [[0, 2]], pieces: [['f_nest', 0, 0], ['f_nest', 0, 1], ['f_tower', 1, 2]] }), /Over budget/);
  assert.match(fortProblem('bb', { life: [[1, 2]], pieces: [] }), /King starts in your Keep row/);
  assert.match(fortProblem('bb', { life: [[0, 2]], pieces: [['f_wall', 2, 1]] }), /Keep or Wall row/);
  assert.match(fortProblem('bb', { life: [[0, 2]], pieces: [['f_palisade', 1, 0], ['f_palisade', 1, 1], ['f_palisade', 1, 2], ['f_palisade', 1, 3]] }), /2 open tiles in your Wall row/);
  assert.match(fortProblem('fs', { life: [[0, 0], [0, 2]], pieces: [] }), /three Synapses/);
  assert.equal(fortProblem('fs', { life: [[0, 0], [1, 2], [0, 4]], pieces: [['f_moat', 2, 2], ['f_snare', 1, 1]] }), null);
});

test('hidden traps spring on the first enemy to stop on them; the bot plans without seeing them', () => {
  const s = blank('bb', 'mc', [bare('bb'), { life: [[0, 2]], pieces: [['f_spikes', 2, 1], ['f_snare', 2, 3]] }]);
  assert.equal(fogFor(s, 0).traps.length, 0, "player 1 can't see player 2's traps");
  assert.equal(fogFor(s, 1).traps.length, 2);
  const raider = ready(spawn(s, 0, 'bb_raider', 3, 1));
  apply(s, { t: 'move', u: raider.uid, r: 2, c: 1 });
  assert.equal(raider.dmg, 3, 'Spike Trap: 3 damage');
  assert.equal(s.traps.length, 1, 'used up');
  const harpy = ready(spawn(s, 0, 'bb_harpy', 4, 3));
  apply(s, { t: 'move', u: harpy.uid, r: 2, c: 3 });
  assert.equal(harpy.dmg, 0, 'fliers pass over');
  harpy.r = 3; harpy.moved = false;
  const hop = ready(spawn(s, 0, 'bb_hoplite', 3, 3));
  harpy.r = 4;
  apply(s, { t: 'move', u: hop.uid, r: 2, c: 3 });
  assert.equal(hop.dmg, 1);
  assert.ok(hop.disabledUntil > s.turn + 2, 'Snare: stuck through its next turn');
});

test('moats block walking; your own Gatehouse lets you through; boiling oil scalds attackers', () => {
  const s = blank('bb', 'mc', [{ life: [[0, 2]], pieces: [['f_moat', 2, 2], ['f_gate', 1, 1]] }, { life: [[0, 2]], pieces: [['f_oil', 1, 3]] }]);
  assert.ok(isMoat(s, 4, 2));
  const raider = ready(spawn(s, 0, 'bb_raider', 5, 2));
  assert.ok(!moveTargets(s, raider).some(([r, c]) => (r === 4 || r === 3) && c === 2), 'can’t wade through the moat');
  const hop = ready(spawn(s, 0, 'bb_hoplite', 6, 1));
  hop.move = { k: 'march', n: 2 };
  assert.ok(moveTargets(s, hop).some(([r, c]) => r === 4 && c === 1), 'through its own gate');
  const enemy = ready(spawn(s, 1, 'mc_rivet', 4, 1));
  enemy.move = { k: 'march', n: 2 }; s.active = 1;
  assert.ok(!moveTargets(s, enemy).some(([r, c]) => r === 6 && c === 1), 'enemies have to break the gate');
  s.active = 0;
  const near = ready(spawn(s, 0, 'bb_raider', 2, 3));
  end(s);
  assert.equal(near.dmg, 2, 'boiling oil');
});

test('A friend can join an online match after the first turn, with their own deck', () => {
  const s = newGame({ seed: 9, factions: ['mc', null], names: ['Dustin'] });
  end(s);
  assert.equal(s.awaitingJoin, true);
  const deck = [...DECKS.fs.slice(0, 19), 'w_trebuchet'];
  apply(s, { t: 'join', faction: 'fs', name: 'Jeff', deck, fort: { life: [[0, 1], [0, 2], [0, 3]], pieces: [['f_moat', 2, 0]] } });
  assert.ok(isMoat(s, 2, 0), "Jeff's fortress is built on his side");
  assert.equal(s.active, 1);
  assert.equal(s.players[1].hand.length, 5 + RULES.p2Draw, 'going second: an extra card');
  assert.equal(lifePieces(s, 1).length, 3);
  assert.ok([...s.players[1].deck, ...s.players[1].hand].includes('w_trebuchet'));
});

test('bot games finish and replay to the identical board, at every level', () => {
  for (const [a, b, seed, la, lb] of [['bb', 'fs', 3, 'medium', 'hard'], ['mc', 'bb', 4, 'easy', 'medium'], ['fs', 'mc', 5, 'hard', 'hard']]) {
    const decks = [deckForLevel(la, a), deckForLevel(lb, b)];
    const s = newGame({ seed, factions: [a, b], decks });
    const rng = seededRandom(seed), turns = [];
    while (!s.over && s.turn < 80) turns.push(botTurn(s, { level: s.active ? lb : la, rng }));
    assert.ok(s.over, 'someone wins');
    assert.equal(JSON.stringify(replay({ seed, factions: [a, b], decks }, turns)), JSON.stringify(s));
  }
});

test('every legal action applies cleanly', () => {
  for (const [a, b] of [['bb', 'mc'], ['fs', 'bb'], ['mc', 'fs']]) {
    const s = newGame({ seed: 77, factions: [a, b], decks: [HARD_DECKS[a], HARD_DECKS[b]] });
    const rng = seededRandom(77);
    let n = 0;
    while (!s.over && s.turn < 30) {
      for (const x of legalActions(s)) { apply(clone(s), x); n++; }
      botTurn(s, { rng });
    }
    assert.ok(n > 100);
  }
});
