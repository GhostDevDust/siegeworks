import test from 'node:test';
import assert from 'node:assert/strict';
import { newRecord, encode, decode, rebuild } from '../src/link.js';
import { apply, clone } from '../src/engine.js';
import { botTurn, seededRandom } from '../src/bot.js';
import { DECKS } from '../src/cards.js';

test('a whole match survives the trip through a link', async () => {
  const rng = seededRandom(1234);
  const rec = newRecord({ seed: 1234, faction: 'mc', name: 'Dustin', deck: [...DECKS.mc.slice(0, 19), 'w_balloon'] });
  let s = rebuild(rec);
  rec.turns.push(botTurn(s, { rng }));                        // Dustin's first turn
  s = rebuild(rec);
  assert.equal(s.awaitingJoin, true);
  const t2 = [{ t: 'join', faction: 'bb', name: 'Jeff', deck: [...DECKS.bb.slice(0, 19), 'w_trebuchet'] }];
  apply(s, t2[0]);
  t2.push(...botTurn(s, { rng }));
  rec.turns.push(t2);
  while (!s.over && rec.turns.length < 60) rec.turns.push(botTurn(s, { rng }));
  const code = await encode(rec);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  const back = await decode(code);
  assert.deepEqual(back, rec);
  assert.equal(JSON.stringify(rebuild(back)), JSON.stringify(s));
  console.log(`   ${rec.turns.length} turns, ${rec.turns.flat().length} actions -> ${code.length} characters`);
  assert.ok(code.length < 5000);
});
