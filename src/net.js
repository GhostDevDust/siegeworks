// Talking to the match server (worker/). Off unless there's a server address: then a friend match gets a short link
// (?m=<id>), each turn is sent to the server (which checks it), and the other player can be pinged when it's their
// turn. With no server (or if it can't be reached) matches travel in the long #m= links, as before.
//   ?api=http://localhost:8787 sets the address for this browser (for testing), ?api=off clears it.
const DEFAULT_API = 'https://siegeworks-matches.ghostdevdust.workers.dev'; // the match server (worker/, deployed Dec 24)
const API_KEY = 'siegeworks:api';
export const API = (() => {
  try {
    const q = new URLSearchParams(location.search).get('api');
    if (q != null) localStorage.setItem(API_KEY, q === 'off' ? '' : q.replace(/\/+$/, ''));
    const v = localStorage.getItem(API_KEY);
    return v != null ? v : DEFAULT_API;
  } catch { return DEFAULT_API; }
})();
export const online = () => !!API;

async function call(path, body) {
  const res = await fetch(API + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(data.error || `server said ${res.status}`); err.status = res.status; throw err; }
  return data;
}
export const createMatch = (rec) => call('/api/matches', { rec });
export const getMatch = (id) => call(`/api/matches/${id}`);
export const joinMatch = (id, turn) => call(`/api/matches/${id}/join`, { turn });
export const sendTurn = (id, seat, token, expect, turn) => call(`/api/matches/${id}/turn`, { seat, token, expect, turn });
export const setMessage = (id, seat, token, turns, msg) => call(`/api/matches/${id}/msg`, { seat, token, turns, msg });
export const matchStatus = (ids) => call('/api/status', { ids });
export const shortLink = (id) => `${location.origin}${location.pathname}?m=${id}`;

// ---------- "ping me when it's my turn" (Web Push) ----------
export const pushSupported = () => online() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const pushState = () => (!pushSupported() ? 'unsupported' : Notification.permission); // default | granted | denied
const b64urlBytes = (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
async function subscription(ask) {
  const reg = await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub) return sub;
  if (!ask) return null;
  if (await Notification.requestPermission() !== 'granted') return null;
  const { key } = await call('/api/vapid');
  if (!key) return null;
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlBytes(key) });
}
// tell the server where to ping this seat. ask = may show the browser's permission prompt (only from a tap)
export async function registerPush(id, seat, token, ask = false) {
  if (!pushSupported() || (!ask && Notification.permission !== 'granted')) return false;
  try {
    const sub = await subscription(ask);
    if (!sub) return false;
    await call(`/api/matches/${id}/push`, { seat, token, sub: sub.toJSON() });
    return true;
  } catch { return false; }
}
