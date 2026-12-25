// The match server, against `npx wrangler dev` (worker/): a whole match played through the API by two bot "players",
// and every way it should say no. Also checks the push signature against the public key.
//   node tools/server-check.mjs [http://localhost:8787]
import fs from 'node:fs';
import { newRecord, rebuild } from '../src/link.js';
import { apply, clone } from '../src/engine.js';
import { botTurn, seededRandom } from '../src/bot.js';
import { vapidJwt } from '../worker/index.js';

const API = process.argv[2] || 'http://localhost:8787';
const fails = []; const check = (ok, what) => { if (!ok) fails.push(what); console.log(ok ? 'ok  ' : 'FAIL', what); };
const call = async (path, body) => { const r = await fetch(API + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); return { status: r.status, data: await r.json().catch(() => null) }; };
const rng = seededRandom(99);

// the host's first turn, then the match is made
const rec = newRecord({ seed: 99, faction: 'mc', name: 'Dustin<script>' });
rec.turns.push(botTurn(rebuild(rec), { rng }));
let r = await call('/api/matches', { rec });
check(r.status === 200 && /^[a-z2-9]{10}$/.test(r.data?.id) && r.data.token, `created a match (${r.data?.id})`);
const id = r.data.id, tok0 = r.data.token;
r = await call(`/api/matches/${id}`);
check(r.status === 200 && r.data.rec.turns.length === 1 && r.data.rec.n0 === 'Dustinscript' && !r.data.joined, `anyone with the id can read it (host name cleaned: "${r.data?.rec?.n0}")`);
let server = r.data.rec;

// joining
const s1 = rebuild(server);
const join = { t: 'join', faction: 'fs', name: '<img src=x>Jeff' };
apply(s1, join);
const t2 = [join, ...botTurn(clone(s1), { rng })];
r = await call(`/api/matches/${id}/join`, { turn: t2.slice(1) });
check(r.status === 400, `a join has to start with the join (${r.status} ${r.data?.error})`);
r = await call(`/api/matches/${id}/join`, { turn: [join, { t: 'move', u: 9999, r: 0, c: 0 }] });
check(r.status === 400, `an illegal move is refused (${r.data?.error})`);
r = await call(`/api/matches/${id}/join`, { turn: t2 });
check(r.status === 200 && r.data.token, 'the friend joins and plays their first turn');
const tok1 = r.data.token;
r = await call(`/api/matches/${id}/join`, { turn: t2 });
check(r.status === 409, `nobody else can join (${r.status})`);
server = (await call(`/api/matches/${id}`)).data.rec;
check(rebuild(server).players[1].name === 'img src=xJeff', `the friend's name is cleaned ("${rebuild(server).players[1].name}")`);

// turns: tokens, whose turn, and the turn count
const s = rebuild(server);
const t3 = botTurn(clone(s), { rng });
r = await call(`/api/matches/${id}/turn`, { seat: 0, token: tok1, expect: 2, turn: t3 });
check(r.status === 403, `the friend's token can't play the host's seat (${r.status})`);
r = await call(`/api/matches/${id}/turn`, { seat: 1, token: tok1, expect: 2, turn: t3 });
check(r.status === 400, `the friend can't play on the host's turn (${r.data?.error})`);
r = await call(`/api/matches/${id}/turn`, { seat: 0, token: tok0, expect: 1, turn: t3 });
check(r.status === 409, `a stale turn count is refused (${r.data?.error})`);
r = await call(`/api/matches/${id}/turn`, { seat: 0, token: tok0, expect: 2, turn: t3.filter((a) => a.t !== 'end') });
check(r.status === 400, `a turn that doesn't end is refused (${r.data?.error})`);
r = await call(`/api/matches/${id}/turn`, { seat: 0, token: tok0, expect: 2, turn: t3 });
check(r.status === 200 && r.data.turns === 3, 'the host plays turn 3');
r = await call(`/api/matches/${id}/turn`, { seat: 0, token: tok0, expect: 2, turn: t3 });
check(r.status === 409, 'the same turn twice is refused (two devices, one seat)');
r = await call(`/api/matches/${id}/msg`, { seat: 1, token: tok1, turns: 3, msg: 'not mine' });
check(r.status === 400, `you can't put words on their turn (${r.data?.error})`);
r = await call(`/api/matches/${id}/msg`, { seat: 0, token: tok0, turns: 3, msg: 'Your <i>move</i>!' });
check(r.status === 200 && (await call(`/api/matches/${id}`)).data.rec.turns[2].at(-1).msg === 'Your imove/i!', 'a line added to your own last turn, cleaned');
// a message rides along, cleaned
// play the rest out
const tokens = [tok0, tok1];
let n = 3, game = rebuild((await call(`/api/matches/${id}`)).data.rec);
while (!game.over && n < 60) {
  const seat = game.active, turn = botTurn(clone(game), { rng });
  if (n === 4) turn[turn.length - 1].msg = 'gg <b>wp</b>';
  r = await call(`/api/matches/${id}/turn`, { seat, token: tokens[seat], expect: n, turn });
  if (r.status !== 200) { check(false, `turn ${n + 1}: ${r.status} ${r.data?.error}`); break; }
  for (const a of turn) apply(game, a);
  n++;
}
const fin = (await call(`/api/matches/${id}`)).data.rec;
const mine = rebuild(fin);
check(mine.over && JSON.stringify(mine) === JSON.stringify(game), `a whole match through the server, the same board both sides (${fin.turns.length} turns, ${mine.winner === 0 ? 'host' : 'friend'} won)`);
check(fin.turns[4].at(-1).msg === 'gg bwp/b', `a message rides along, cleaned ("${fin.turns[4].at(-1).msg}")`);
r = await call(`/api/matches/${id}/turn`, { seat: game.active, token: tokens[game.active], expect: n, turn: [{ t: 'end', keep: -1 }] });
check(r.status === 400, `nothing after the end (${r.data?.error})`);
r = await call('/api/status', { ids: [id, 'nosuchmatch1', '../bad'] });
check(r.status === 200 && r.data.matches.length === 1 && r.data.matches[0].over === true, 'the status of several matches at once');

// push: storing a subscription needs the seat's token; the signature checks out against the public key
r = await call(`/api/matches/${id}/push`, { seat: 1, token: tok0, sub: { endpoint: 'https://push.example.com/abc' } });
check(r.status === 403, 'a subscription needs your own token');
r = await call(`/api/matches/${id}/push`, { seat: 1, token: tok1, sub: { endpoint: 'http://insecure.example.com/abc' } });
check(r.status === 400, 'push endpoints have to be https');
r = await call(`/api/matches/${id}/push`, { seat: 1, token: tok1, sub: { endpoint: 'https://push.example.com/abc', keys: {} } });
check(r.status === 200, 'a subscription is stored');
const key = (await call('/api/vapid')).data.key;
const vars = Object.fromEntries(fs.readFileSync(new URL('../worker/.dev.vars', import.meta.url), 'utf8').trim().split(/\r?\n/).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')]; }));
const jwt = await vapidJwt('https://fcm.googleapis.com/fcm/send/xyz', vars);
const [hd, cl, sg] = jwt.split('.');
const pub = await crypto.subtle.importKey('raw', Buffer.from(key, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
const okSig = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(sg, 'base64url'), new TextEncoder().encode(`${hd}.${cl}`));
const claims = JSON.parse(Buffer.from(cl, 'base64url').toString());
check(okSig && claims.aud === 'https://fcm.googleapis.com' && claims.exp > Date.now() / 1000, `the push signature verifies with the served public key (aud ${claims.aud})`);

console.log(fails.length ? `\n${fails.length} failed` : '\nall ok');
process.exit(fails.length ? 1 : 0);
