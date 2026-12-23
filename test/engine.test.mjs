import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame, apply, clone, replay, unitAt, hpOf, atkOf, moveTargets, attackTargets, playTargets, canBreach, legalActions,
  previewEnd, RULES, _test,
} from '../src/engine.js';
import { DECKS, CARDS } from '../src/cards.js';
import { botTurn } from '../src/bot.js';

const { spawn } = _test;
// A game with empty hands and nothing on the board, so each test builds exactly the position it needs
function blank(f0 = 'bb', f1 = 'mc') {
  const s = newGame({ seed: 1, factions: [f0, f1] });
  for (const P of s.players) { P.hand = []; P.cmd = 10; }
  return s;
}
const ready = (u) => { u.fresh = false; return u; };
const end = (s) => apply(s, { t: 'end', keep: -1 });

test('a new game deals 5 cards and 3 Command to the first player', () => {
  const s = newGame({ seed: 42, factions: ['bb', 'fs'] });
  assert.equal(s.players[0].hand.length, 5);
  assert.equal(s.players[0].cmd, 3);
  assert.equal(s.players[1].hand.length, 0);
  assert.equal(s.players[0].keep, RULES.keepHp);
  assert.equal(s.players[1].keep, RULES.keepHp + RULES.p2Keep);
  for (const f of ['bb', 'fs', 'mc']) assert.equal(DECKS[f].length, 20, f);
});

test('every card in every deck exists', () => {
  for (const f of ['bb', 'fs', 'mc']) for (const id of DECKS[f]) assert.ok(CARDS[id], id);
});

test('Attack units go in your Front row and cannot act the turn they arrive', () => {
  const s = blank();
  s.players[0].hand = ['bb_raider'];
  const t = playTargets(s, 0);
  assert.deepEqual(t.tiles.map(([r]) => r), [4, 4, 4, 4, 4]);
  apply(s, { t: 'play', i: 0, r: 4, c: 2 });
  const u = unitAt(s, 4, 2);
  assert.equal(u.card, 'bb_raider');
  assert.deepEqual(moveTargets(s, u), []);
  assert.throws(() => apply(s, { t: 'move', u: u.uid, r: 3, c: 2 }));
});

test('Defense goes in the Wall row, Special in the Keep row', () => {
  const s = blank();
  s.players[0].hand = ['bb_hoplite', 'bb_zeus'];
  assert.ok(playTargets(s, 0).tiles.every(([r]) => r === 5));
  assert.ok(playTargets(s, 1).tiles.every(([r]) => r === 6));
});

test('March is blocked by units, Leap and Fly go over them', () => {
  const s = blank();
  const raider = ready(spawn(s, 0, 'bb_raider', 4, 2));
  spawn(s, 1, 'mc_wall', 3, 2);
  assert.ok(!moveTargets(s, raider).some(([r, c]) => r === 2 && c === 2), 'march stops at the wall');
  const rider = ready(spawn(s, 0, 'bb_centaur', 4, 0));
  assert.deepEqual(moveTargets(s, rider).map((t) => t.join()).sort(), ['2,1', '3,2'].sort().filter((t) => t !== '3,2').concat(['5,2', '6,1']).sort());
  const harpy = ready(spawn(s, 0, 'bb_harpy', 4, 3));
  assert.ok(moveTargets(s, harpy).some(([r, c]) => r === 2 && c === 1), 'flies diagonally over the wall line');
});

test('Sentries fire on their own at the end of the enemy turn, at the closest enemy', () => {
  const s = blank('bb', 'mc');
  spawn(s, 1, 'mc_gatling', 1, 2);                      // Shoot 3 down lane 3
  const near = ready(spawn(s, 0, 'bb_raider', 3, 2));   // 2 tiles away
  const far = ready(spawn(s, 0, 'bb_raider', 4, 2));    // behind it: blocked
  const pv = previewEnd(s).events.filter((e) => e.e === 'attack' && e.how === 'sentry');
  assert.equal(pv.length, 1);
  assert.deepEqual([pv[0].r, pv[0].c], [3, 2]);
  end(s);
  assert.equal(hpOf(near), 1);
  assert.equal(hpOf(far), 3);
  assert.ok(!attackTargets(s, unitAt(s, 1, 2)).length, "a Sentry can't be fired by hand");
});

test('Breach: a unit in the enemy Keep row charges in for double its ATK (triple for Breakers)', () => {
  const s = blank('bb', 'mc');
  const raider = ready(spawn(s, 0, 'bb_raider', 1, 0));
  apply(s, { t: 'move', u: raider.uid, r: 0, c: 0 });
  assert.ok(canBreach(s, raider));
  const before = s.players[1].keep;
  apply(s, { t: 'breach', u: raider.uid });
  assert.equal(s.players[1].keep, before - 4);
  assert.equal(unitAt(s, 0, 0), null);
  assert.ok(s.players[0].discard.includes('bb_raider'), 'the card goes back to the discard pile');
  const mino = ready(spawn(s, 0, 'bb_minotaur', 0, 4));
  apply(s, { t: 'breach', u: mino.uid });
  assert.equal(s.players[1].keep, before - 4 - 12);
});

test('Contraptions: a frame with a weapon is a Sentry tower; add wheels and it drives', () => {
  const s = blank('mc', 'bb');
  s.players[0].hand = ['mc_chassis', 'w_ballista', 'w_wheels', 'mc_reactor'];
  apply(s, { t: 'play', i: 0, r: 5, c: 1 });
  const u = unitAt(s, 5, 1);
  assert.equal(u.kind, 'contraption');
  assert.equal(hpOf(u), 5);
  apply(s, { t: 'play', i: 0, r: 5, c: 1 }); // ballista
  assert.equal(u.kw.sentry, 1);
  assert.equal(atkOf(s, u), 3);
  apply(s, { t: 'play', i: 0, r: 5, c: 1 }); // wheels
  assert.ok(!u.kw.sentry);
  assert.equal(u.move.k, 'march');
  apply(s, { t: 'play', i: 0, r: 5, c: 1 }); // reactor: +1 ATK, +1 move
  assert.equal(atkOf(s, u), 4);
  u.fresh = false;
  assert.ok(moveTargets(s, u).some(([r, c]) => r === 3 && c === 1), 'March 2 with the reactor');
});

test('Breakers deal double damage to structures', () => {
  const s = blank('bb', 'mc');
  const mino = ready(spawn(s, 0, 'bb_minotaur', 2, 2));
  const wall = spawn(s, 1, 'mc_wall', 1, 2); // 6 HP, Armor 1
  apply(s, { t: 'attack', u: mino.uid, r: 1, c: 2 });
  assert.equal(unitAt(s, 1, 2), null, '4 ATK x2 - 1 armor = 7 >= 6');
  assert.equal(wall.dmg, 7);
});

test('Mind Hijack: the stolen unit goes home at the end of the turn', () => {
  const s = blank('fs', 'bb');
  const raider = spawn(s, 1, 'bb_raider', 3, 1);
  s.players[0].hand = ['fs_hijack'];
  apply(s, { t: 'play', i: 0, r: 3, c: 1 });
  assert.equal(raider.owner, 0);
  assert.ok(moveTargets(s, raider).length > 0);
  end(s);
  assert.equal(unitAt(s, 3, 1).owner, 1);
});

test('EMP stops enemy Sentries from firing', () => {
  const s = blank('mc', 'bb');
  spawn(s, 1, 'bb_archer', 1, 2);
  const rivet = ready(spawn(s, 0, 'mc_rivet', 3, 2));
  s.players[0].hand = ['mc_emp'];
  apply(s, { t: 'play', i: 0, r: 0, c: 2 });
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
  const ready = s.units.filter((u) => u.card === 'fs_skitter' && !u.fresh);
  assert.equal(ready.length, 2);
});

test('The siege clock starts eating Keeps on turn 10', () => {
  const s = blank();
  s.players[0].turns = RULES.clock - 1; s.players[1].turns = RULES.clock - 2;
  const k = s.players[1].keep;
  end(s); // player 2 starts their turn 9: no clock yet
  assert.equal(s.players[1].keep, k);
  const k0 = s.players[0].keep;
  end(s); // player 1 starts turn 10
  assert.equal(s.players[0].keep, k0 - 1);
});

test('A friend can join an online match after the first turn', () => {
  const s = newGame({ seed: 9, factions: ['mc', null], names: ['Dustin'] });
  end(s);
  assert.equal(s.awaitingJoin, true);
  assert.throws(() => apply(s, { t: 'end', keep: -1 }));
  apply(s, { t: 'join', faction: 'fs', name: 'Jeff' });
  assert.equal(s.active, 1);
  assert.equal(s.players[1].hand.length, 5);
  assert.equal(s.players[1].name, 'Jeff');
});

test('bot games finish and replay to the identical board', () => {
  for (const [a, b, seed] of [['bb', 'fs', 3], ['mc', 'bb', 4], ['fs', 'mc', 5]]) {
    const s = newGame({ seed, factions: [a, b] });
    const turns = [];
    while (!s.over && s.turn < 60) turns.push(botTurn(s));
    assert.ok(s.over, 'someone wins');
    assert.equal(JSON.stringify(replay({ seed, factions: [a, b] }, turns)), JSON.stringify(s));
  }
});

test('every legal action applies cleanly', () => {
  const s = newGame({ seed: 77, factions: ['bb', 'mc'] });
  let n = 0;
  while (!s.over && s.turn < 30) {
    for (const a of legalActions(s)) { apply(clone(s), a); n++; }
    botTurn(s);
  }
  assert.ok(n > 100);
});
