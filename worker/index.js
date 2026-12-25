// Siegeworks match server (Cloudflare Worker + one Durable Object per match).
// It keeps each friend match so links can be short (?m=<id>), checks every turn with the real game engine before
// accepting it, gives each seat a secret token (so whoever has the link can watch but can't play your side, and two
// people can't play the same turn), and pings the other player when it's their turn (Web Push, no payload: the
// notification just says it's your turn; the game shows the rest).
//
//   POST /api/matches                       { rec }                       -> { id, token }   (the host, after turn 1)
//   GET  /api/matches/:id                                                 -> { rec, joined, updated }
//   POST /api/matches/:id/join              { turn }                      -> { token }       (the friend's first turn)
//   POST /api/matches/:id/turn              { seat, token, expect, turn } -> { ok, turns }   (409 if someone already played)
//   POST /api/matches/:id/push              { seat, token, sub }          -> { ok }          (where to ping this seat)
//   POST /api/matches/:id/msg               { seat, token, turns, msg }   -> { ok }          (a line on your last turn, until they've played)
//   POST /api/status                        { ids: [...] }                -> { matches: [{ id, turns, active, over, awaitingJoin, updated }] }
//   GET  /api/vapid                                                       -> { key }         (the public key for push)
//
// Still visible to a determined player: the seed, both decks and the traps are in the record the clients replay
// (the client rebuilds the board from it). Hiding those means the server sending each side its own view: later.
import { rebuild } from '../src/link.js';
import { apply, cleanName } from '../src/engine.js';

const MAX_BODY = 200_000, MAX_TURN = 400;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });
const fail = (status, error) => json({ error }, status);
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomId = (n) => { const a = crypto.getRandomValues(new Uint8Array(n)); return [...a].map((x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };
const sha = async (t) => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
async function body(req) {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Error('too big');
  return JSON.parse(text);
}
// a turn as sent by a client: a list of actions; free text (names, messages) cleaned the way the engine cleans it
function cleanTurn(turn) {
  if (!Array.isArray(turn) || !turn.length || turn.length > MAX_TURN) throw new Error('bad turn');
  return turn.map((a) => {
    if (!a || typeof a.t !== 'string') throw new Error('bad action');
    const c = { ...a };
    if (c.name != null) c.name = cleanName(c.name);
    if (c.msg != null) { c.msg = cleanName(c.msg, 80); if (!c.msg) delete c.msg; }
    return c;
  });
}
// play a turn onto a rebuilt board: every action has to be legal, and it has to end the turn (or the match)
function check(rec, seat, turn) {
  const s = rebuild(rec);
  if (s.over) throw new Error('the match is over');
  if (s.active !== seat) throw new Error('not your turn');
  for (const a of turn) apply(s, a);
  if (!s.over && s.active === seat) throw new Error('the turn has to end');
  return s;
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url), parts = url.pathname.split('/').filter(Boolean); // api, matches, :id, verb
    try {
      if (parts[0] !== 'api') return fail(404, 'not found');
      if (parts[1] === 'vapid') return json({ key: env.VAPID_PUBLIC || null });
      if (parts[1] === 'status' && req.method === 'POST') {
        const { ids } = await body(req);
        if (!Array.isArray(ids)) return fail(400, 'ids');
        const matches = await Promise.all(ids.slice(0, 40).filter((id) => /^[a-z2-9]{6,16}$/.test(id)).map(async (id) => {
          const r = await stub(env, id).fetch(new Request(`https://m/${id}/status`));
          return r.ok ? { id, ...(await r.json()) } : null;
        }));
        return json({ matches: matches.filter(Boolean) });
      }
      if (parts[1] !== 'matches') return fail(404, 'not found');
      if (parts.length === 2 && req.method === 'POST') {
        const id = randomId(10);
        return stub(env, id).fetch(new Request(`https://m/${id}/create`, { method: 'POST', body: await req.text() }));
      }
      const id = parts[2];
      if (!/^[a-z2-9]{6,16}$/.test(id || '')) return fail(404, 'no such match');
      const verb = parts[3] || 'get';
      if (!['get', 'join', 'turn', 'push', 'msg'].includes(verb)) return fail(404, 'not found');
      if ((verb === 'get') !== (req.method === 'GET')) return fail(405, 'method');
      return stub(env, id).fetch(new Request(`https://m/${id}/${verb}`, { method: req.method, body: req.method === 'POST' ? await req.text() : undefined }));
    } catch (err) {
      return fail(400, String(err.message || err));
    }
  },
};
const stub = (env, id) => env.MATCH.get(env.MATCH.idFromName(id));

// One match. Storage: 'm' = { rec, tokens: [hash0, hash1|null], subs: [sub|null, sub|null], updated }
export class Match {
  constructor(state, env) { this.state = state; this.env = env; }
  async fetch(req) {
    const [, verb] = new URL(req.url).pathname.split('/').filter(Boolean);
    try {
      const m = await this.state.storage.get('m');
      if (verb === 'create') {
        if (m) return fail(409, 'exists');
        const { rec } = await body(req);
        if (!rec || rec.v !== 3 || !Array.isArray(rec.turns) || rec.turns.length !== 1) return fail(400, 'a new match has the first turn in it');
        const clean = { ...rec, id: new URL(req.url).pathname.split('/')[1], n0: cleanName(rec.n0) || 'Player 1', turns: [cleanTurn(rec.turns[0])] };
        const s = rebuild(clean); // (throws if anything in it is illegal)
        if (!s.awaitingJoin) return fail(400, 'the first turn has to end');
        const token = randomId(24);
        await this.state.storage.put('m', { rec: clean, tokens: [await sha(token), null], subs: [null, null], updated: Date.now() });
        return json({ id: clean.id, token });
      }
      if (!m) return fail(404, 'no such match');
      if (verb === 'get') return json({ rec: m.rec, joined: !!m.tokens[1], updated: m.updated });
      if (verb === 'status') {
        const s = rebuild(m.rec);
        return json({ turns: m.rec.turns.length, active: s.active, over: s.over, winner: s.winner, awaitingJoin: s.awaitingJoin, names: s.players.map((p) => (p.joined ? p.name : null)), updated: m.updated });
      }
      const b = await body(req);
      if (verb === 'join') {
        if (m.tokens[1]) return fail(409, 'someone already joined');
        const turn = cleanTurn(b.turn);
        if (turn[0].t !== 'join') return fail(400, 'a join comes first');
        check(m.rec, 1, turn);
        const token = randomId(24);
        m.rec.turns.push(turn); m.tokens[1] = await sha(token); m.updated = Date.now();
        await this.state.storage.put('m', m);
        await this.ping(m, 0);
        return json({ token, turns: m.rec.turns.length });
      }
      const seat = b.seat === 1 ? 1 : 0;
      if (!m.tokens[seat] || m.tokens[seat] !== await sha(String(b.token || ''))) return fail(403, 'not your seat');
      if (verb === 'push') {
        const sub = b.sub;
        if (sub && (typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint))) return fail(400, 'bad subscription');
        m.subs[seat] = sub || null;
        await this.state.storage.put('m', m);
        return json({ ok: true });
      }
      if (verb === 'msg') { // the line that goes with your turn: only on the last turn, only if it was yours
        const n = m.rec.turns.length;
        if (b.turns !== n) return fail(409, 'they already played');
        if (rebuild(m.rec, n - 1).active !== seat) return fail(400, 'the last turn was not yours');
        const end = m.rec.turns[n - 1].findLast((a) => a.t === 'end');
        if (!end) return fail(400, 'no turn to add it to');
        const msg = cleanName(b.msg, 80);
        if (msg) end.msg = msg; else delete end.msg;
        await this.state.storage.put('m', m);
        return json({ ok: true, msg });
      }
      if (verb === 'turn') {
        if (b.expect !== m.rec.turns.length) return fail(409, 'the match moved on: reload it');
        const turn = cleanTurn(b.turn);
        check(m.rec, seat, turn);
        m.rec.turns.push(turn); m.updated = Date.now();
        await this.state.storage.put('m', m);
        await this.ping(m, 1 - seat);
        return json({ ok: true, turns: m.rec.turns.length });
      }
      return fail(404, 'not found');
    } catch (err) {
      return fail(400, String(err.message || err));
    }
  }
  // tell seat p it's their turn (if they asked to be told). A gone subscription is forgotten.
  async ping(m, p) {
    const sub = m.subs[p];
    if (!sub || !this.env.VAPID_PRIVATE_JWK || !this.env.VAPID_PUBLIC) return;
    try {
      const res = await webPush(sub, this.env);
      if (res.status === 404 || res.status === 410) { m.subs[p] = null; await this.state.storage.put('m', m); }
    } catch { /* a ping that doesn't go is not worth failing the turn for */ }
  }
}

// Web Push with no payload (so nothing to encrypt): a VAPID-signed POST to the browser's push service.
export async function vapidJwt(endpoint, env, now = Math.floor(Date.now() / 1000)) {
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud: new URL(endpoint).origin, exp: now + 12 * 3600, sub: env.VAPID_SUBJECT || 'https://ghostdevdust.com' })}`;
  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE_JWK), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${b64u(sig)}`;
}
export async function webPush(sub, env) {
  const jwt = await vapidJwt(sub.endpoint, env);
  return fetch(sub.endpoint, { method: 'POST', headers: { TTL: String(4 * 24 * 3600), Urgency: 'normal', Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC}`, 'Content-Length': '0' } });
}
