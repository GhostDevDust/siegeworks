import test from 'node:test';
import assert from 'node:assert/strict';
import { newRecord, encode, decode, rebuild } from '../src/link.js';
import { newGame, apply, clone, cleanName } from '../src/engine.js';
import { botTurn, seededRandom } from '../src/bot.js';
import { recap } from '../src/recap.js';

test('names from links are plain text and short', () => {
  assert.equal(cleanName('<img src=x onerror=alert(1)>'), 'img src=x onerror=alert(');
  assert.equal(cleanName('  Jeff   the\u0007 Great  '), 'Jeff the Great');
  assert.equal(cleanName('a'.repeat(40)).length, 24);
  const s = newGame({ seed: 1, factions: ['bb', 'mc'], names: ['<b>Dustin</b>', 'Jeff'] });
  assert.equal(s.players[0].name, 'bDustin/b');
  const t = newGame({ seed: 2, factions: ['bb', null], names: ['A'] });
  apply(t, { t: 'end', keep: -1 });
  apply(t, { t: 'join', faction: 'fs', name: '"><script>x</script>' });
  assert.ok(!/[<>"]/.test(t.players[1].name));
});

test('conceding ends the match for whoever conceded', () => {
  const s = newGame({ seed: 3, factions: ['bb', 'mc'] });
  apply(s, { t: 'end', keep: -1 });
  const ev = apply(s, { t: 'concede' });
  assert.equal(s.over, true);
  assert.equal(s.winner, 0);
  assert.equal(s.conceded, 1);
  assert.deepEqual(ev.find((e) => e.e === 'win'), { e: 'win', p: 0, how: 'concede' });
});

test('a message and a concede survive the trip through a link', async () => {
  const rng = seededRandom(7);
  const rec = newRecord({ seed: 7, faction: 'bb', name: 'Dustin' });
  let s = rebuild(rec);
  const t1 = botTurn(s, { rng }); t1[t1.length - 1].msg = 'Your move!';
  rec.turns.push(t1);
  s = rebuild(rec);
  const t2 = [{ t: 'join', faction: 'fs', name: 'Jeff' }];
  apply(s, t2[0]);
  t2.push({ t: 'concede' });
  rec.turns.push(t2);
  const back = await decode(await encode(rec));
  assert.equal(back.turns[0].at(-1).msg, 'Your move!');
  assert.deepEqual(back.turns[1][1], { t: 'concede' });
  const end = rebuild(back);
  assert.equal(end.over, true);
  assert.equal(end.winner, 0);
});

test('the recap of a turn says what was played, what died and how the Kings stand', () => {
  const rng = seededRandom(11);
  const s = newGame({ seed: 11, factions: ['bb', 'mc'], names: ['Dustin', 'Jeff'] });
  let found = null;
  for (let turn = 0; turn < 20 && !s.over && !found; turn++) {
    const before = clone(s), acts = botTurn(clone(s), { rng }), events = [];
    for (const a of acts) events.push(...apply(s, a));
    const viewer = 1 - before.active;
    const r = recap({ before, after: s, events, viewer, msg: 'hi' });
    assert.ok(r.lines.length > 0);
    assert.equal(r.life.length, 2);
    assert.equal(r.msg, 'hi');
    for (const l of r.lines) assert.equal(typeof l.text, 'string');
    if (events.some((e) => e.e === 'die')) found = r;
  }
  assert.ok(found, 'some turn in 20 had a unit die');
  assert.ok(found.lines.some((l) => /lost/.test(l.text)), found.lines.map((l) => l.text).join(' | '));
  console.log('   ' + found.lines.map((l) => l.text).join(' | '));
});
