// Little synthesized sounds, and the music (two loops from music-lab: the menus, and the match). Mute and the two
// volumes are remembered in this browser.
let ctx = null, sfxOut = null, musicOut = null;
let muted = localStorage.getItem('siegeworks:muted') === '1';
const VOL_KEY = 'siegeworks:volume';
const vols = (() => { try { return { music: 0.6, sfx: 1, ...JSON.parse(localStorage.getItem(VOL_KEY) || '{}') }; } catch { return { music: 0.6, sfx: 1 }; } })();

export const isMuted = () => muted;
export function setMuted(m) { muted = m; localStorage.setItem('siegeworks:muted', m ? '1' : '0'); applyVolumes(); }
export const volume = (kind) => vols[kind];
export function setVolume(kind, v) { vols[kind] = Math.max(0, Math.min(1, v)); localStorage.setItem(VOL_KEY, JSON.stringify(vols)); applyVolumes(); }
function applyVolumes() {
  if (!ctx || !sfxOut) return;
  sfxOut.gain.setTargetAtTime(muted ? 0 : vols.sfx, ctx.currentTime, 0.05);
  musicOut.gain.setTargetAtTime(muted ? 0 : vols.music * 0.55, ctx.currentTime, 0.1);
}
export function unlock() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
    if (ctx) { sfxOut = ctx.createGain(); sfxOut.connect(ctx.destination); musicOut = ctx.createGain(); musicOut.connect(ctx.destination); applyVolumes(); }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  if (ctx && wanted !== playing.name) music(wanted); // (browsers only allow sound after a tap or a key)
}

// ---------- music: looping, gapless (decoded and looped in Web Audio, not an <audio> tag), crossfaded ----------
const TRACKS = { walls: 'audio/music/siegeworks-raise-the-walls.ogg', clock: 'audio/music/siegeworks-siege-clock.ogg' };
const buffers = {};
let wanted = null, playing = { name: null, src: null, gain: null };
const load = (name) => (buffers[name] ||= fetch(TRACKS[name]).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then((b) => ctx.decodeAudioData(b)).catch(() => null));
// music('walls' | 'clock' | null): what should be playing; it fades across
export function music(name) {
  wanted = name;
  if (!ctx || playing.name === name) return;
  const old = playing;
  if (old.src) { old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.45); old.src.stop(ctx.currentTime + 2.5); }
  playing = { name, src: null, gain: null };
  if (!name) return;
  load(name).then((buf) => {
    if (!buf || playing.name !== name || playing.src) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.loop = true; g.gain.value = 0.0001;
    src.connect(g).connect(musicOut); src.start();
    g.gain.setTargetAtTime(1, ctx.currentTime, 0.7);
    playing.src = src; playing.gain = g;
  });
}

function tone(freq, dur, { type = 'sine', vol = 0.15, slide = 0, delay = 0 } = {}) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(sfxOut); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, { vol = 0.2, freq = 1200, delay = 0 } = {}) {
  const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
  src.connect(f).connect(g).connect(sfxOut); src.start(t);
}

const SOUNDS = {
  deploy: () => { tone(330, 0.12, { type: 'triangle', vol: 0.12 }); tone(495, 0.14, { type: 'triangle', vol: 0.08, delay: 0.05 }); },
  move: () => noise(0.08, { vol: 0.08, freq: 900 }),
  hit: () => { noise(0.12, { vol: 0.25, freq: 1800 }); tone(140, 0.12, { type: 'square', vol: 0.05, slide: 0.5 }); },
  shoot: () => tone(880, 0.12, { type: 'square', vol: 0.05, slide: 0.35 }),
  zap: () => { tone(1400, 0.18, { type: 'sawtooth', vol: 0.05, slide: 0.2 }); noise(0.1, { vol: 0.1, freq: 4000 }); },
  boom: () => { tone(110, 0.6, { type: 'sine', vol: 0.35, slide: 0.3 }); noise(0.5, { vol: 0.3, freq: 600 }); },
  die: () => { noise(0.25, { vol: 0.2, freq: 700 }); tone(200, 0.25, { type: 'triangle', vol: 0.08, slide: 0.4 }); },
  heal: () => { tone(660, 0.12, { vol: 0.08 }); tone(990, 0.16, { vol: 0.06, delay: 0.06 }); },
  turn: () => { tone(392, 0.18, { type: 'triangle', vol: 0.1 }); tone(523, 0.26, { type: 'triangle', vol: 0.1, delay: 0.12 }); },
  bolt: () => { noise(0.4, { vol: 0.35, freq: 5000 }); tone(70, 0.5, { vol: 0.3, slide: 0.5 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, { type: 'triangle', vol: 0.12, delay: i * 0.12 })),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.4, { type: 'triangle', vol: 0.1, delay: i * 0.16 })),
  click: () => tone(600, 0.05, { type: 'triangle', vol: 0.05 }),
};

export function sfx(name) {
  if (muted || !ctx || !SOUNDS[name]) return;
  try { SOUNDS[name](); } catch { /* audio is a nice-to-have */ }
}
