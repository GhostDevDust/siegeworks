// The battlefield in 3D (three.js): a tabletop tower-defense map seen from above at an angle. Each side's base stands
// at its end, its fortress on its three rows, and every card played becomes a little low-poly piece on a coloured base
// (blue for you, red for them). This module only draws and animates; the rules live in engine.js.
//
//   const b = createBoard3D(hostDiv, { onTile: (r, c) => ..., speed: () => 1 })
//   b.sync(state, { me, showTraps, ready, done, sel }); b.setHighlights(...); await b.move(uid, [r, c]) ...
import * as THREE from '../vendor/three.module.js';
import { CARDS, COLOSSUS } from './cards.js';

const W = 5, H = 7;
const tx = (c) => c - 2;            // tile centre in world x
const tz = (r) => r - 3;            // tile centre in world z (row 0 is far for player 1's camera... see setView)
const PITCH = 0.84;                 // camera tilt from the ground, radians (about 48 degrees)
const MODEL = 1.5;                  // how big the pieces are against a tile

// ---------- colours ----------
const PAL = {
  bb: { skin: 0xd9a47c, armor: 0xc8963e, cloth: 0xa8282b, accent: 0xc0302b, metal: 0xd4a84f, dark: 0x3a2717, wood: 0x7a5233, hair: 0x3b2414, marble: 0xe9e3d6, horse: 0x7d5435, feather: 0x5a4636, gold: 0xe8c25a },
  fs: { skin: 0x7a5a9e, armor: 0x3b2450, cloth: 0x4b2f6b, accent: 0x3ff0d8, metal: 0x2a1b3a, dark: 0x1c1226, glow: 0x3ff0d8, glow2: 0xa77bff, acid: 0x8cff5a, bone: 0xd9cfb8, flesh: 0x8a4a78 },
  mc: { skin: 0x8a96a3, armor: 0x5b6470, cloth: 0x3a4149, accent: 0xe07b1f, metal: 0x9aa5b1, dark: 0x262b31, glow: 0xff3b30, glow2: 0x58c8ff, yellow: 0xf2c230, tread: 0x22262b },
  w: { wood: 0x8b5a2b, wood2: 0x5e3b1c, iron: 0x555b63, rope: 0xc9a96e, stone: 0x9a968d, stone2: 0x77736a, red: 0xb3262e, bronze: 0xb7863a, fire: 0xff8a2a },
};
const SIDE = { me: 0x2f9fd8, meReady: 0x55d6ff, meDone: 0x4b6170, foe: 0xd9473d, foeDim: 0x8a3a34 };
const HL = { attack: 0xd4473a, defense: 0x3b7fd8, special: 0x9a5bd6, workshop: 0xc38a3d, gold: 0xf0c869, foe: 0xff5c50, me: 0x58d2ff, build: 0x22b455 };

// ---------- geometry and material caches ----------
const geoCache = new Map(), matCache = new Map();
const geo = (key, make) => { let g = geoCache.get(key); if (!g) { g = make(); geoCache.set(key, g); } return g; };
const BOX = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const CYL = (rt, rb, h, s = 10) => geo(`c${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const SPH = (r, s = 10) => geo(`s${r},${s}`, () => new THREE.SphereGeometry(r, s, Math.max(6, Math.round(s * 0.7))));
const CONE = (r, h, s = 8) => geo(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const TOR = (r, t, arc = Math.PI * 2, s = 16) => geo(`t${r},${t},${arc},${s}`, () => new THREE.TorusGeometry(r, t, 6, s, arc));
const ICO = (r, d = 0) => geo(`i${r},${d}`, () => new THREE.IcosahedronGeometry(r, d));
const DOD = (r) => geo(`d${r}`, () => new THREE.DodecahedronGeometry(r, 0));
function MAT(color, glow = 0, o = {}) {
  const key = `${color}|${glow}|${o.opacity ?? 1}|${o.metal ?? 0.1}|${o.rough ?? 0.75}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: o.rough ?? 0.75, metalness: o.metal ?? 0.1,
      emissive: glow ? color : 0x000000, emissiveIntensity: glow, transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1, depthWrite: (o.opacity ?? 1) >= 1 });
    matCache.set(key, m);
  }
  return m;
}
// a mesh: geometry, colour, position, rotation, scale (and glow / material options)
function P(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, glow = 0, o) {
  const m = new THREE.Mesh(g, MAT(color, glow, o));
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
  m.castShadow = !(o && o.noShadow); m.receiveShadow = true;
  return m;
}
const GRP = (...kids) => { const g = new THREE.Group(); for (const k of kids.flat()) if (k) g.add(k); return g; };
const ROT = (obj, x = 0, y = 0, z = 0) => { obj.rotation.set(x, y, z); return obj; };
const AT = (obj, x = 0, y = 0, z = 0) => { obj.position.set(x, y, z); return obj; };
const SC = (obj, s) => { obj.scale.setScalar(s); return obj; };

// ================= little people and creatures (forward is -z) =================
function humanoid(p, o = {}) {
  const g = GRP(
    P(BOX(0.075, 0.2, 0.085), o.legs ?? p.cloth, -0.055, 0.1, 0), P(BOX(0.075, 0.2, 0.085), o.legs ?? p.cloth, 0.055, 0.1, 0),
    P(BOX(0.22, 0.22, 0.13), o.body ?? p.armor, 0, 0.31, 0),
    P(BOX(0.24, 0.06, 0.15), o.belt ?? p.cloth, 0, 0.2, 0),
    P(BOX(0.06, 0.19, 0.07), o.body ?? p.armor, -0.145, 0.31, 0, 0, 0, 0.12), P(BOX(0.06, 0.19, 0.07), o.body ?? p.armor, 0.145, 0.31, 0, 0, 0, -0.12),
    P(SPH(0.082, 9), o.skin ?? p.skin, 0, 0.5, 0));
  if (o.helmet) g.add(P(SPH(0.09, 9), o.helmetColor ?? p.metal, 0, 0.525, 0.005, 0, 0, 0, 1, 0.8, 1));
  if (o.crest) g.add(P(BOX(0.025, 0.08, 0.19), p.accent, 0, 0.61, 0.02));
  if (o.hair) g.add(P(BOX(0.05, 0.16, 0.05), p.hair ?? 0x3b2414, 0, 0.46, 0.08));
  if (o.crown) g.add(P(TOR(0.07, 0.016, Math.PI * 2, 12), p.gold ?? 0xe8c25a, 0, 0.575, 0, Math.PI / 2, 0, 0, 1, 1, 1, 0.35),
    ...[0, 1, 2, 3, 4].map((k) => P(CONE(0.018, 0.06, 4), p.gold ?? 0xe8c25a, Math.cos(k * 1.26) * 0.07, 0.61, Math.sin(k * 1.26) * 0.07, 0, 0, 0, 1, 1, 1, 0.35)));
  if (o.cape) g.add(P(BOX(0.24, 0.34, 0.02), p.cloth, 0, 0.3, 0.085, 0.15, 0, 0));
  if (o.shield) {
    const r = o.bigShield ? 0.16 : 0.12;
    g.add(P(CYL(r, r, 0.03, 14), o.shieldColor ?? p.metal, -0.19, 0.3, -0.05, Math.PI / 2, 0, 0.1, 1, 1, 1, 0, { metal: 0.5, rough: 0.4 }),
      P(CYL(r * 0.35, r * 0.35, 0.04, 10), p.accent, -0.19, 0.3, -0.07, Math.PI / 2, 0, 0.1));
  }
  if (o.spear) g.add(P(CYL(0.011, 0.011, 0.78, 5), p.wood ?? 0x7a5233, 0.17, 0.42, -0.06, -0.38, 0, 0), P(CONE(0.025, 0.08, 5), p.metal, 0.17, 0.79, -0.2, -0.38, 0, 0, 1, 1, 1, 0, { metal: 0.6 }));
  if (o.sword) g.add(P(BOX(0.028, 0.3, 0.012), 0xd8dde2, 0.17, 0.36, -0.12, -0.6, 0, 0, 1, 1, 1, 0, { metal: 0.7, rough: 0.3 }), P(BOX(0.09, 0.02, 0.025), p.metal, 0.17, 0.24, -0.04, -0.6, 0, 0));
  if (o.axe) g.add(P(CYL(0.014, 0.014, 0.6, 5), p.wood ?? 0x5e3b1c, 0.2, 0.4, -0.04, -0.2, 0, 0), P(BOX(0.02, 0.14, 0.11), 0xb8bec4, 0.2, 0.66, -0.12, -0.2, 0, 0, 1, 1, 1, 0, { metal: 0.6 }));
  if (o.bow) g.add(P(TOR(0.16, 0.012, Math.PI, 10), p.wood ?? 0x5e3b1c, -0.17, 0.36, -0.11, 0, Math.PI / 2, Math.PI / 2), P(CYL(0.004, 0.004, 0.32, 4), 0xf0ead8, -0.17, 0.36, -0.11));
  if (o.lance) g.add(P(CYL(0.02, 0.012, 0.8, 6), p.glow ?? p.accent, 0.17, 0.38, -0.16, -1.2, 0, 0, 1, 1, 1, 0.9));
  if (o.scale) g.scale.setScalar(o.scale);
  return g;
}

function robot(p, o = {}) {
  const g = GRP(
    P(BOX(0.085, 0.2, 0.1), p.dark, -0.07, 0.1, 0), P(BOX(0.085, 0.2, 0.1), p.dark, 0.07, 0.1, 0),
    P(BOX(0.27, 0.27, 0.18), p.armor, 0, 0.33, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.5, rough: 0.45 }),
    P(BOX(0.28, 0.05, 0.19), p.accent, 0, 0.42, 0),
    P(BOX(0.15, 0.11, 0.14), p.metal, 0, 0.53, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.5, rough: 0.4 }),
    P(BOX(0.12, 0.03, 0.02), p.glow, 0, 0.54, -0.072, 0, 0, 0, 1, 1, 1, 1.4),
    P(BOX(0.07, 0.22, 0.08), p.armor, -0.18, 0.32, 0), P(BOX(0.07, 0.22, 0.08), p.armor, 0.18, 0.32, 0));
  if (o.rifle) g.add(P(BOX(0.04, 0.05, 0.3), p.dark, 0.18, 0.3, -0.13));
  if (o.launcher) g.add(P(CYL(0.05, 0.05, 0.34, 8), p.accent, 0.16, 0.56, -0.02, Math.PI / 2, 0, 0), P(CYL(0.035, 0.035, 0.02, 8), 0x111111, 0.16, 0.56, -0.19, Math.PI / 2, 0, 0));
  if (o.hardhat) g.add(P(SPH(0.09, 10), p.yellow, 0, 0.59, 0, 0, 0, 0, 1, 0.55, 1));
  if (o.wrench) g.add(P(BOX(0.025, 0.2, 0.025), p.metal, 0.2, 0.3, -0.1, -0.5, 0, 0), P(TOR(0.03, 0.012, Math.PI * 1.5, 8), p.metal, 0.2, 0.39, -0.16));
  if (o.fists) g.add(P(BOX(0.1, 0.1, 0.1), p.dark, -0.19, 0.18, -0.02), P(BOX(0.1, 0.1, 0.1), p.dark, 0.19, 0.18, -0.02));
  if (o.scale) g.scale.setScalar(o.scale);
  return g;
}

function horse(p, o = {}) {
  const coat = o.coat ?? p.horse ?? 0x7d5435;
  const g = GRP(
    P(BOX(0.18, 0.17, 0.44), coat, 0, 0.36, 0),
    ...[[-0.06, -0.15], [0.06, -0.15], [-0.06, 0.15], [0.06, 0.15]].map(([x, z]) => P(CYL(0.026, 0.022, 0.3, 6), coat, x, 0.15, z)),
    P(BOX(0.09, 0.22, 0.1), coat, 0, 0.5, -0.21, 0.55, 0, 0), P(BOX(0.08, 0.08, 0.16), coat, 0, 0.6, -0.3),
    P(BOX(0.03, 0.16, 0.03), o.mane ?? 0x2b1b10, 0, 0.36, 0.24, 0.6, 0, 0));
  if (o.wings) g.add(P(BOX(0.34, 0.02, 0.16), 0xf4f1ea, -0.22, 0.5, 0, 0, 0, 0.5), P(BOX(0.34, 0.02, 0.16), 0xf4f1ea, 0.22, 0.5, 0, 0, 0, -0.5));
  if (o.rider) { const r = humanoid(p, { helmet: true, crest: true, spear: true }); r.scale.setScalar(0.75); r.position.set(0, 0.3, 0.02); g.add(r); }
  return g;
}

function winged(p, o = {}) {
  const wing = o.wing ?? p.feather ?? p.cloth;
  const g = GRP(
    P(SPH(0.11, 9), o.body ?? p.skin, 0, 0.42, 0, 0, 0, 0, 1, 1.2, 1.1),
    P(SPH(0.07, 9), o.head ?? p.skin, 0, 0.58, -0.05),
    P(BOX(0.42, 0.02, 0.18), wing, -0.25, 0.5, 0.02, 0, 0, 0.45, 1, 1, 1, o.wingGlow || 0), P(BOX(0.42, 0.02, 0.18), wing, 0.25, 0.5, 0.02, 0, 0, -0.45, 1, 1, 1, o.wingGlow || 0),
    P(CONE(0.02, 0.1, 4), 0x2a2a2a, -0.04, 0.27, -0.02, Math.PI, 0, 0), P(CONE(0.02, 0.1, 4), 0x2a2a2a, 0.04, 0.27, -0.02, Math.PI, 0, 0));
  if (o.eyes) g.add(P(SPH(0.018, 6), o.eyes, -0.03, 0.6, -0.11, 0, 0, 0, 1, 1, 1, 1.5), P(SPH(0.018, 6), o.eyes, 0.03, 0.6, -0.11, 0, 0, 0, 1, 1, 1, 1.5));
  if (o.hair) g.add(P(SPH(0.075, 8), p.hair ?? 0x2b1b10, 0, 0.61, -0.03, 0, 0, 0, 1, 0.7, 1.1));
  g.userData.hover = 0.18;
  return g;
}

function beast(p, o = {}) {
  const hide = o.hide ?? p.skin;
  const g = GRP(
    P(CYL(0.06, 0.05, 0.26, 7), o.legs ?? p.dark, -0.09, 0.13, 0), P(CYL(0.06, 0.05, 0.26, 7), o.legs ?? p.dark, 0.09, 0.13, 0),
    P(SPH(0.2, 10), hide, 0, 0.44, 0, 0, 0, 0, 1.1, 1.05, 0.9),
    P(CYL(0.055, 0.05, 0.3, 7), hide, -0.24, 0.42, -0.03, 0, 0, 0.35), P(CYL(0.055, 0.05, 0.3, 7), hide, 0.24, 0.42, -0.03, 0, 0, -0.35),
    P(SPH(0.11, 9), o.headColor ?? hide, 0, 0.7, -0.05, 0, 0, 0, 1, 1, 1.15));
  if (o.horns) g.add(P(CONE(0.035, 0.16, 6), 0xe8dcc4, -0.1, 0.8, -0.04, 0, 0, 0.9), P(CONE(0.035, 0.16, 6), 0xe8dcc4, 0.1, 0.8, -0.04, 0, 0, -0.9));
  if (o.eye) g.add(P(SPH(0.05, 9), 0xf6f2e8, 0, 0.72, -0.15), P(SPH(0.022, 6), 0x111111, 0, 0.72, -0.19));
  if (o.axe) g.add(P(CYL(0.018, 0.018, 0.62, 6), p.wood ?? 0x5e3b1c, 0.3, 0.42, -0.12, -0.3, 0, 0), P(BOX(0.03, 0.2, 0.16), 0xb8bec4, 0.3, 0.7, -0.22, -0.3, 0, 0, 1, 1, 1, 0, { metal: 0.6 }));
  if (o.club) g.add(P(CYL(0.05, 0.025, 0.5, 6), p.wood ?? 0x5e3b1c, 0.3, 0.45, -0.12, -0.4, 0, 0), P(DOD(0.09), 0x8a8a80, -0.3, 0.62, -0.1));
  if (o.scythes) g.add(P(CONE(0.03, 0.5, 5), p.bone ?? 0xd9cfb8, -0.3, 0.5, -0.22, -1.3, 0, 0.3), P(CONE(0.03, 0.5, 5), p.bone ?? 0xd9cfb8, 0.3, 0.5, -0.22, -1.3, 0, -0.3));
  if (o.eggs) g.add(...[[-0.18, 0.3, 0.14], [0.18, 0.32, 0.12], [0, 0.26, 0.2], [-0.1, 0.55, 0.15]].map(([x, y, z]) => P(SPH(0.07, 8), p.glow ?? 0x3ff0d8, x, y, z, 0, 0, 0, 1, 1, 1, 0.8)));
  if (o.glowEyes) g.add(P(SPH(0.02, 6), o.glowEyes, -0.04, 0.73, -0.16, 0, 0, 0, 1, 1, 1, 1.6), P(SPH(0.02, 6), o.glowEyes, 0.04, 0.73, -0.16, 0, 0, 0, 1, 1, 1, 1.6));
  if (o.scale) g.scale.setScalar(o.scale);
  return g;
}

function bug(p, o = {}) {
  const g = GRP(P(SPH(0.12, 9), o.body ?? p.armor, 0, 0.16, 0.02, 0, 0, 0, 1.1, 0.55, 1.4), P(SPH(0.07, 8), o.body ?? p.armor, 0, 0.17, -0.15),
    P(SPH(0.02, 6), p.glow, -0.035, 0.19, -0.21, 0, 0, 0, 1, 1, 1, 1.6), P(SPH(0.02, 6), p.glow, 0.035, 0.19, -0.21, 0, 0, 0, 1, 1, 1, 1.6));
  for (const side of [-1, 1]) for (const z of [-0.08, 0.02, 0.12]) g.add(P(CYL(0.012, 0.008, 0.22, 4), p.dark, side * 0.15, 0.1, z, 0, 0, side * 1.1));
  if (o.sac) g.add(P(SPH(0.08, 8), p.acid, 0, 0.27, 0.08, 0, 0, 0, 1, 1, 1, 0.9));
  if (o.scale) g.scale.setScalar(o.scale);
  return g;
}

function wraith(p) {
  return GRP(P(CONE(0.15, 0.62, 7), p.dark, 0, 0.31, 0), P(SPH(0.08, 8), p.cloth, 0, 0.64, -0.01),
    P(SPH(0.018, 6), p.glow2, -0.03, 0.65, -0.07, 0, 0, 0, 1, 1, 1, 1.8), P(SPH(0.018, 6), p.glow2, 0.03, 0.65, -0.07, 0, 0, 0, 1, 1, 1, 1.8),
    P(CONE(0.02, 0.24, 4), p.glow2, -0.17, 0.35, -0.1, -1.1, 0, 0.2, 1, 1, 1, 0.6), P(CONE(0.02, 0.24, 4), p.glow2, 0.17, 0.35, -0.1, -1.1, 0, -0.2, 1, 1, 1, 0.6));
}

function worm(p) {
  return GRP(...[0, 1, 2, 3].map((k) => P(SPH(0.1 - k * 0.015, 8), k % 2 ? p.flesh : p.cloth, 0, 0.1 + (k === 0 ? 0.06 : 0), -0.12 + k * 0.1)),
    P(TOR(0.05, 0.015, Math.PI * 2, 10), p.glow, 0, 0.2, -0.2, 0, 0, 0, 1, 1, 1, 1.4));
}

function drone(p, o = {}) {
  const g = GRP(P(SPH(0.1, 9), p.armor, 0, 0.42, 0, 0, 0, 0, 1.2, 0.6, 1.2, 0, { metal: 0.5 }), P(SPH(0.03, 6), p.glow, 0, 0.42, -0.11, 0, 0, 0, 1, 1, 1, 1.6));
  for (const [x, z] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) g.add(P(BOX(0.2, 0.02, 0.02), p.dark, x / 2, 0.44, z / 2, 0, Math.atan2(x, z), 0), P(CYL(0.08, 0.08, 0.01, 10), 0xd0d6dc, x, 0.47, z, 0, 0, 0, 1, 1, 1, 0, { opacity: 0.6 }));
  if (o.guns) g.add(P(BOX(0.025, 0.025, 0.16), p.dark, -0.05, 0.37, -0.1), P(BOX(0.025, 0.025, 0.16), p.dark, 0.05, 0.37, -0.1));
  g.userData.hover = 0.12;
  return g;
}

function bioDrone(p) {
  const g = GRP(P(CYL(0.15, 0.12, 0.07, 10), p.armor, 0, 0.42, 0), P(SPH(0.06, 8), p.glow, 0, 0.47, 0, 0, 0, 0, 1, 1, 1, 1.2));
  for (let k = 0; k < 3; k++) g.add(P(BOX(0.04, 0.02, 0.24), p.bone, Math.cos(k * 2.09) * 0.17, 0.42, Math.sin(k * 2.09) * 0.17, 0, -k * 2.09 + 0.5, 0));
  g.userData.hover = 0.15; g.userData.spin = 2;
  return g;
}

function saucer(p) {
  const g = GRP(P(CYL(0.42, 0.34, 0.08, 18), p.armor, 0, 0.62, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.5 }), P(SPH(0.17, 12), p.glow2, 0, 0.68, 0, 0, 0, 0, 1, 0.6, 1, 0.5),
    P(CONE(0.25, 0.55, 12), p.glow, 0, 0.3, 0, 0, 0, 0, 1, 1, 1, 0.5, { opacity: 0.18, noShadow: true }));
  for (let k = 0; k < 8; k++) g.add(P(SPH(0.025, 6), p.glow, Math.cos(k * 0.785) * 0.38, 0.6, Math.sin(k * 0.785) * 0.38, 0, 0, 0, 1, 1, 1, 1.6));
  g.userData.hover = 0.05; g.userData.spin = 0.4;
  return g;
}

// ================= machines =================
function treads(p, w = 0.36, l = 0.46) {
  return [P(BOX(0.09, 0.1, l), p.tread ?? 0x22262b, -w / 2, 0.06, 0), P(BOX(0.09, 0.1, l), p.tread ?? 0x22262b, w / 2, 0.06, 0)];
}
function walkerLegs(p, n = 4, h = 0.3) {
  const out = [];
  const spots = n === 2 ? [[-0.1, 0], [0.1, 0]] : [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]];
  for (const [x, z] of spots) out.push(P(CYL(0.035, 0.025, h, 6), p.dark, x, h / 2, z, z * 1.2, 0, -x * 1.2), P(BOX(0.08, 0.03, 0.1), p.dark, x * 1.25, 0.015, z * 1.25));
  return out;
}
function tankBody(p, kind) {
  const g = GRP(...treads(p), P(BOX(0.3, 0.14, 0.38), p.armor, 0, 0.18, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.45, rough: 0.5 }), P(BOX(0.31, 0.03, 0.39), p.accent, 0, 0.26, 0));
  if (kind === 'drill') g.add(P(CONE(0.1, 0.3, 10), 0xb6bcc2, 0, 0.2, -0.33, -Math.PI / 2, 0, 0, 1, 1, 1, 0, { metal: 0.7, rough: 0.3 }));
  if (kind === 'cannon') g.add(P(BOX(0.16, 0.1, 0.16), p.metal, 0, 0.32, 0.02), P(CYL(0.035, 0.035, 0.46, 8), p.dark, 0, 0.33, -0.24, Math.PI / 2, 0, 0));
  if (kind === 'hull') g.add(P(BOX(0.34, 0.18, 0.3), p.metal, 0, 0.36, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.5 }), P(SPH(0.06, 8), p.accent, 0, 0.4, -0.15, 0, 0, 0, 1, 1, 1, 1.2));
  return g;
}

function turretBase(p, top) {
  return GRP(P(CYL(0.26, 0.3, 0.14, 8), p.dark ?? 0x333333, 0, 0.07, 0), P(BOX(0.28, 0.12, 0.26), p.armor, 0, 0.2, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.45 }), top);
}

function stoneTower(o = {}) {
  const st = o.stone ?? PAL.w.stone, st2 = o.stone2 ?? PAL.w.stone2;
  const g = GRP(P(CYL(0.24, 0.28, 0.72, 10), st, 0, 0.36, 0), P(CYL(0.29, 0.29, 0.06, 10), st2, 0, 0.75, 0));
  for (let k = 0; k < 8; k++) g.add(P(BOX(0.07, 0.08, 0.07), st, Math.cos(k * 0.785) * 0.26, 0.82, Math.sin(k * 0.785) * 0.26));
  if (o.roof) g.add(P(CONE(0.3, 0.32, 10), o.roof, 0, 0.98, 0));
  if (o.archer) { const a = humanoid(PAL.bb, { helmet: true, bow: true }); a.scale.setScalar(0.55); a.position.set(0, 0.78, 0); g.add(a); }
  g.add(P(BOX(0.05, 0.12, 0.02), 0x1b1612, 0, 0.45, -0.27)); // a window
  return g;
}

// ================= the four bases =================
function baseFor(faction) {
  const g = new THREE.Group();
  if (faction === 'bb') { // an acropolis: a marble temple with red roof, columns and braziers
    const m = PAL.bb.marble, r = 0xa8342a;
    g.add(P(BOX(5.6, 0.22, 0.32), m, 0, 0.11, 0.2), P(BOX(3.4, 0.24, 1.4), 0xd8d0c0, 0, 0.12, 1.25));
    for (let k = 0; k < 6; k++) for (const z of [0.72, 1.78]) g.add(P(CYL(0.07, 0.08, 0.72, 8), m, -1.45 + k * 0.58, 0.6, z));
    g.add(P(BOX(3.5, 0.12, 1.35), m, 0, 1.02, 1.25), P(CYL(0.7, 0.7, 3.4, 3), r, 0, 1.18, 1.25, 0, 0, Math.PI / 2, 1, 0.35, 1));
    for (const x of [-2.45, 2.45]) g.add(P(CYL(0.04, 0.06, 0.45, 6), PAL.bb.metal, x, 0.45, 0.6), P(CYL(0.13, 0.08, 0.08, 8), PAL.bb.metal, x, 0.7, 0.6, 0, 0, 0, 1, 1, 1, 0, { metal: 0.6 }),
      P(CONE(0.09, 0.22, 6), 0xff9a2a, x, 0.84, 0.6, 0, 0, 0, 1, 1, 1, 1.4));
    for (const x of [-1.9, 1.9]) g.add(P(CYL(0.02, 0.02, 0.9, 5), PAL.bb.wood, x, 0.45, 0.35), P(BOX(0.02, 0.3, 0.22), PAL.bb.cloth, x, 0.72, 0.47));
  } else if (faction === 'fs') { // the hive: purple mounds, glowing spires, egg pods
    const c = PAL.fs;
    for (let k = -2; k <= 2; k++) g.add(P(SPH(0.32, 9), c.cloth, k * 1.15, 0.1, 0.25, 0, 0, 0, 1.1, 0.55, 0.8));
    for (const [x, z, s] of [[-1.6, 1.3, 0.75], [0, 1.6, 1], [1.6, 1.3, 0.75]]) {
      g.add(P(SPH(0.7 * s, 12), c.armor, x, 0, z, 0, 0, 0, 1, 0.75, 1));
      g.add(P(CONE(0.1 * s, 1.1 * s, 6), c.glow, x, 0.5 * s + 0.4, z, 0, 0, 0, 1, 1, 1, 0.9));
      for (let e = 0; e < 4; e++) g.add(P(SPH(0.07, 7), c.glow2, x + Math.cos(e * 1.6) * 0.55 * s, 0.25, z + Math.sin(e * 1.6) * 0.45 * s, 0, 0, 0, 1, 1, 1, 0.9));
    }
    for (const x of [-0.8, 0.8]) g.add(P(TOR(0.35, 0.04, Math.PI, 10), c.flesh, x, 0.05, 0.7, Math.PI / 2, 0, 0));
  } else if (faction === 'mc') { // the factory: steel hall, smokestacks, hazard-striped barrier
    const c = PAL.mc;
    g.add(P(BOX(5.6, 0.26, 0.22), c.armor, 0, 0.13, 0.2, 0, 0, 0, 1, 1, 1, 0, { metal: 0.5 }));
    for (let k = 0; k < 14; k++) g.add(P(BOX(0.18, 0.06, 0.23), k % 2 ? c.yellow : 0x1b1d20, -2.6 + k * 0.4, 0.29, 0.2));
    g.add(P(BOX(3.6, 0.85, 1.2), 0x4b535d, 0, 0.43, 1.35, 0, 0, 0, 1, 1, 1, 0, { metal: 0.4 }));
    for (let k = 0; k < 4; k++) g.add(P(CYL(0.45, 0.45, 0.9, 3), 0x3a4149, -1.35 + k * 0.9, 0.95, 1.35, 0, 0, Math.PI / 2, 1, 0.35, 1));
    for (let k = 0; k < 5; k++) g.add(P(BOX(0.36, 0.14, 0.02), 0xffd27a, -1.4 + k * 0.7, 0.55, 0.74, 0, 0, 0, 1, 1, 1, 1.2));
    for (const x of [-2.3, 2.3]) g.add(P(CYL(0.16, 0.2, 1.7, 10), c.armor, x, 0.85, 1.4), P(CYL(0.165, 0.165, 0.12, 10), c.accent, x, 1.4, 1.4), P(SPH(0.22, 8), 0x9aa0a6, x, 1.9, 1.4, 0, 0, 0, 1, 0.7, 1, 0, { opacity: 0.55 }));
  } else { // nobody yet: ruins
    for (let k = 0; k < 7; k++) g.add(P(BOX(0.4, 0.2 + (k % 3) * 0.12, 0.3), PAL.w.stone2, -2.4 + k * 0.8, 0.12, 0.3 + (k % 2) * 0.4, 0, k * 0.4, 0));
  }
  return g;
}

// ================= every card on the board =================
// The model for a unit: by card, plus whatever's bolted onto contraptions and the Colossus
function modelFor(u) {
  const id = u.card, d = CARDS[id], f = d.faction, p = PAL[f] || PAL.w;
  switch (id) {
    // Bloodbath
    case 'bb_king': return humanoid(p, { helmet: false, crown: true, cape: true, sword: true, shield: true, scale: 1.3, body: p.gold });
    case 'bb_raider': return humanoid(p, { helmet: true, crest: true, shield: true, spear: true });
    case 'bb_myrmidon': return humanoid(p, { helmet: true, crest: true, shield: true, sword: true, body: 0x8a6a34 });
    case 'bb_amazon': return humanoid(p, { bow: true, hair: true, body: 0x9a6a3a });
    case 'bb_hoplite': return humanoid(p, { helmet: true, crest: true, shield: true, bigShield: true, spear: true });
    case 'bb_archer': return GRP(P(CYL(0.3, 0.32, 0.16, 10), PAL.w.stone, 0, 0.08, 0), AT(humanoid(p, { helmet: true, bow: true }), 0, 0.16, 0));
    case 'bb_harpy': return winged(p, { hair: true, wing: p.feather });
    case 'bb_centaur': return horse(p, { rider: true });
    case 'bb_pegasus': return horse(p, { rider: true, wings: true, coat: 0xece8df, mane: 0xd8d2c2 });
    case 'bb_minotaur': return beast(p, { hide: 0x6b4a2f, horns: true, axe: true, scale: 1.1 });
    case 'bb_cyclops': return beast(p, { hide: 0xc9906a, eye: true, club: true, scale: 1.15 });
    case 'bb_zeus': return GRP(P(BOX(0.46, 0.16, 0.46), p.marble, 0, 0.08, 0), AT(humanoid({ ...p, skin: p.marble, armor: p.marble, cloth: 0xd8d0c0 }, { scale: 1.1 }), 0, 0.16, 0),
      P(BOX(0.04, 0.16, 0.02), 0xfff38a, 0.2, 0.86, -0.05, 0, 0, 0.5, 1, 1, 1, 1.6), P(BOX(0.04, 0.16, 0.02), 0xfff38a, 0.26, 0.74, -0.05, 0, 0, -0.5, 1, 1, 1, 1.6));
    case 'bb_medusa': return GRP(P(BOX(0.42, 0.14, 0.42), p.marble, 0, 0.07, 0), AT(humanoid({ ...p, skin: 0x7fa05a, armor: 0x3d5a3a, cloth: 0x2f4a2e }, { hair: false }), 0, 0.14, 0),
      ...[0, 1, 2, 3, 4, 5].map((k) => P(CONE(0.018, 0.12, 4), 0x4f7d34, Math.cos(k) * 0.08, 0.72, Math.sin(k) * 0.08, Math.sin(k) * 0.8, 0, Math.cos(k) * 0.8)));
    case 'bb_oracle': return GRP(...[0, 1, 2].map((k) => P(CYL(0.012, 0.012, 0.36, 4), p.metal, Math.cos(k * 2.09) * 0.1, 0.18, Math.sin(k * 2.09) * 0.1, Math.sin(k * 2.09) * 0.25, 0, -Math.cos(k * 2.09) * 0.25)),
      P(CYL(0.12, 0.07, 0.06, 10), p.metal, 0, 0.38, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.6 }), P(SPH(0.09, 8), 0xcfd2d6, 0, 0.52, 0, 0, 0, 0, 1, 1, 1, 0.2, { opacity: 0.6 }), P(SPH(0.07, 8), 0xcfd2d6, 0.04, 0.66, 0, 0, 0, 0, 1, 1, 1, 0.2, { opacity: 0.45 }));
    case 'bb_shieldwall': return GRP(P(BOX(0.92, 0.08, 0.2), PAL.w.stone2, 0, 0.04, 0), ...[-0.33, -0.11, 0.11, 0.33].map((x) => P(CYL(0.13, 0.13, 0.04, 14), p.metal, x, 0.24, 0, Math.PI / 2, 0, 0, 1, 1, 1, 0, { metal: 0.55, rough: 0.4 })),
      ...[-0.22, 0, 0.22].map((x) => P(CONE(0.02, 0.12, 4), 0xc8ccd0, x, 0.48, -0.03)));
    // Farsiders
    case 'fs_synapse': return GRP(P(CYL(0.24, 0.3, 0.08, 10), p.armor, 0, 0.04, 0), P(CYL(0.04, 0.07, 0.34, 7), p.flesh, 0, 0.25, 0),
      P(SPH(0.19, 12), 0xc96fa6, 0, 0.55, 0, 0, 0, 0, 1.1, 0.9, 1), P(TOR(0.14, 0.016, Math.PI * 2, 14), p.glow, 0, 0.6, 0, 1.2, 0.3, 0, 1, 1, 1, 1.4), P(TOR(0.12, 0.014, Math.PI * 2, 14), p.glow, 0, 0.52, 0, 0.3, 1.1, 0, 1, 1, 1, 1.4));
    case 'fs_skitter': return bug(p, { scale: 0.75 });
    case 'fs_spitter': return bug(p, { sac: true });
    case 'fs_stalker': return wraith(p);
    case 'fs_ripper': return bioDrone(p);
    case 'fs_lancer': return humanoid({ ...p, skin: p.skin, armor: p.armor, cloth: p.cloth }, { lance: true });
    case 'fs_brood': return beast(p, { hide: p.flesh, eggs: true, glowEyes: p.glow, scale: 1.05 });
    case 'fs_ravager': return winged(p, { body: p.armor, head: p.cloth, wing: p.glow2, wingGlow: 0.5, eyes: p.glow });
    case 'fs_leech': return worm(p);
    case 'fs_tyrant': return beast(p, { hide: p.armor, headColor: p.cloth, scythes: true, glowEyes: p.glow, scale: 1.25 });
    case 'fs_mothership': return saucer(p);
    case 'fs_spore': return GRP(P(CYL(0.22, 0.28, 0.1, 9), p.armor, 0, 0.05, 0), P(CYL(0.05, 0.08, 0.3, 7), p.flesh, 0, 0.25, 0), P(SPH(0.16, 10), 0x5b8a3a, 0, 0.5, 0),
      ...[0, 1, 2, 3, 4].map((k) => P(SPH(0.03, 6), p.acid, Math.cos(k * 1.26) * 0.15, 0.52 + Math.sin(k * 2) * 0.05, Math.sin(k * 1.26) * 0.15, 0, 0, 0, 1, 1, 1, 1.2)));
    case 'fs_barrier': return GRP(P(SPH(0.11, 8), p.armor, -0.4, 0.2, 0, 0, 0, 0, 1, 1.8, 1), P(SPH(0.11, 8), p.armor, 0.4, 0.2, 0, 0, 0, 0, 1, 1.8, 1),
      P(BOX(0.72, 0.42, 0.05), p.glow2, 0, 0.24, 0, 0, 0, 0, 1, 1, 1, 0.7, { opacity: 0.5, noShadow: true }));
    case 'fs_node': return GRP(P(SPH(0.26, 9), p.armor, 0, 0, 0, 0, 0, 0, 1, 0.5, 1), P(CONE(0.07, 0.5, 5), p.glow, 0, 0.32, 0, 0, 0, 0, 1, 1, 1, 0.9), P(CONE(0.05, 0.34, 5), p.glow, 0.1, 0.22, 0.05, 0, 0, -0.35, 1, 1, 1, 0.9), P(CONE(0.05, 0.3, 5), p.glow2, -0.1, 0.2, -0.04, 0, 0, 0.4, 1, 1, 1, 0.9));
    // Mech
    case 'mc_core': return coreModel(u);
    case 'mc_rivet': return robot(p, { rifle: true });
    case 'mc_rocket': return robot(p, { launcher: true });
    case 'mc_foreman': return robot(p, { hardhat: true, scale: 0.9 });
    case 'mc_repair': return robot(p, { wrench: true, scale: 0.75 });
    case 'mc_jugg': return robot(p, { fists: true, scale: 1.45 });
    case 'mc_drone': return drone(p);
    case 'mc_battledrone': return drone(p, { guns: true });
    case 'mc_siegewalker': return GRP(...walkerLegs(p, 4, 0.3), P(BOX(0.32, 0.16, 0.36), p.armor, 0, 0.36, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.45 }), P(CYL(0.05, 0.06, 0.4, 8), p.dark, 0, 0.5, -0.12, 1.0, 0, 0));
    case 'mc_legs': return GRP(...walkerLegs(p, 2, 0.36), P(BOX(0.3, 0.12, 0.2), p.armor, 0, 0.4, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.45 }), P(BOX(0.31, 0.03, 0.21), p.accent, 0, 0.47, 0));
    case 'mc_hull': return tankBody(p, 'hull');
    case 'mc_drill': return tankBody(p, 'drill');
    case 'mc_cannon': return tankBody(p, 'cannon');
    case 'mc_gatling': return turretBase(p, GRP(P(BOX(0.18, 0.12, 0.2), p.metal, 0, 0.32, 0), ...[-0.04, 0, 0.04].map((x) => P(CYL(0.016, 0.016, 0.3, 6), p.dark, x, 0.32 + (x === 0 ? 0.03 : 0), -0.2, Math.PI / 2, 0, 0))));
    case 'mc_battery': return turretBase(p, GRP(P(BOX(0.26, 0.16, 0.22), p.armor, 0, 0.36, 0, 0.5, 0, 0), ...[-0.07, 0, 0.07].flatMap((x) => [0.03, -0.03].map((y) => P(CYL(0.022, 0.022, 0.04, 6), p.glow, x, 0.4 + y, -0.11, Math.PI / 2 + 0.5, 0, 0, 1, 1, 1, 0.8)))));
    case 'mc_tesla': return GRP(P(CYL(0.22, 0.26, 0.12, 8), p.dark, 0, 0.06, 0), P(CYL(0.07, 0.1, 0.55, 8), p.metal, 0, 0.38, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.6 }),
      ...[0.3, 0.45, 0.6].map((y, k) => P(TOR(0.14 - k * 0.02, 0.022, Math.PI * 2, 14), 0xc7863a, 0, y, 0, Math.PI / 2, 0, 0, 1, 1, 1, 0, { metal: 0.6 })), P(SPH(0.09, 10), p.glow2, 0, 0.74, 0, 0, 0, 0, 1, 1, 1, 1.3));
    case 'mc_wall': return GRP(P(BOX(0.92, 0.46, 0.22), p.armor, 0, 0.23, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.5 }), ...[0, 1, 2, 3, 4, 5].map((k) => P(BOX(0.1, 0.08, 0.225), k % 2 ? p.yellow : 0x1b1d20, -0.38 + k * 0.152, 0.1, 0, 0, 0, 0.6)));
    case 'mc_shieldgen': return GRP(P(CYL(0.12, 0.16, 0.4, 8), p.armor, 0, 0.2, 0), P(SPH(0.06, 8), p.glow2, 0, 0.44, 0, 0, 0, 0, 1, 1, 1, 1.4), P(SPH(0.42, 14), p.glow2, 0, 0.05, 0, 0, 0, 0, 1, 0.8, 1, 0.4, { opacity: 0.16, noShadow: true }));
    // contraptions
    case 'w_frame': case 'mc_chassis': case 'fs_pod': case 'bb_trojan': case 'w_bombcart': return contraptionModel(u);
    // the fortress
    case 'f_palisade': return GRP(...[-0.36, -0.18, 0, 0.18, 0.36].map((x, k) => GRP(P(CYL(0.08, 0.085, 0.5 + (k % 2) * 0.06, 7), PAL.w.wood, x, 0.26, 0), P(CONE(0.08, 0.12, 7), PAL.w.wood2, x, 0.57 + (k % 2) * 0.06, 0))));
    case 'f_wall': return GRP(P(BOX(0.94, 0.46, 0.3), PAL.w.stone, 0, 0.23, 0), ...[-0.36, -0.12, 0.12, 0.36].map((x) => P(BOX(0.14, 0.12, 0.3), PAL.w.stone2, x, 0.52, 0)));
    case 'f_tower': return stoneTower({ archer: true });
    case 'f_gate': return GRP(AT(SC(stoneTower({ roof: 0x8a3a2a }), 0.62), -0.3, 0, 0), AT(SC(stoneTower({ roof: 0x8a3a2a }), 0.62), 0.3, 0, 0),
      P(BOX(0.34, 0.5, 0.24), PAL.w.stone, 0, 0.25, 0), P(BOX(0.22, 0.32, 0.25), 0x2a1d14, 0, 0.16, 0), ...[-0.06, 0, 0.06].map((x) => P(BOX(0.012, 0.3, 0.255), 0x555b63, x, 0.16, 0)));
    case 'f_oil': return GRP(P(CYL(0.22, 0.26, 0.22, 8), PAL.w.stone, 0, 0.11, 0), P(SPH(0.17, 10), 0x2a2a2a, 0, 0.34, 0, 0, 0, 0, 1, 0.8, 1, 0, { metal: 0.6 }), P(CYL(0.15, 0.15, 0.02, 12), 0xff8a2a, 0, 0.44, 0, 0, 0, 0, 1, 1, 1, 1.5),
      P(SPH(0.08, 7), 0xe8e8e8, 0.05, 0.58, 0, 0, 0, 0, 1, 1, 1, 0.2, { opacity: 0.4, noShadow: true }));
    case 'f_banner': return GRP(P(CYL(0.14, 0.18, 0.08, 8), PAL.w.stone2, 0, 0.04, 0), P(CYL(0.018, 0.018, 0.95, 6), PAL.w.wood2, 0, 0.5, 0), P(BOX(0.02, 0.36, 0.3), PAL.w.red, 0, 0.74, -0.15), P(SPH(0.03, 6), 0xe8c25a, 0, 0.98, 0, 0, 0, 0, 1, 1, 1, 0.6));
    case 'f_nest': return GRP(P(CYL(0.32, 0.36, 0.18, 10), PAL.w.stone, 0, 0.09, 0), AT(catapult(), 0, 0.18, 0));
    default: return GRP(P(BOX(0.4, 0.4, 0.4), 0x888888, 0, 0.2, 0));
  }
}

function catapult() {
  return GRP(P(BOX(0.36, 0.05, 0.4), PAL.w.wood, 0, 0.05, 0), P(BOX(0.04, 0.26, 0.04), PAL.w.wood2, -0.12, 0.18, 0.02), P(BOX(0.04, 0.26, 0.04), PAL.w.wood2, 0.12, 0.18, 0.02),
    P(BOX(0.28, 0.04, 0.04), PAL.w.wood2, 0, 0.3, 0.02), P(BOX(0.04, 0.04, 0.5), PAL.w.wood, 0, 0.32, 0.02, 0.7, 0, 0), P(CYL(0.06, 0.04, 0.05, 8), PAL.w.wood2, 0, 0.5, -0.17, 0.7, 0, 0));
}
function weaponModel(id) {
  switch (id) {
    case 'w_catapult': return catapult();
    case 'w_trebuchet': return GRP(P(BOX(0.06, 0.5, 0.06), PAL.w.wood2, -0.1, 0.25, 0), P(BOX(0.06, 0.5, 0.06), PAL.w.wood2, 0.1, 0.25, 0), P(BOX(0.04, 0.04, 0.7), PAL.w.wood, 0, 0.5, 0, 0.9, 0, 0), P(BOX(0.12, 0.12, 0.12), PAL.w.stone2, 0, 0.3, 0.2));
    case 'w_ram': return GRP(P(BOX(0.04, 0.24, 0.04), PAL.w.wood2, -0.12, 0.12, 0), P(BOX(0.04, 0.24, 0.04), PAL.w.wood2, 0.12, 0.12, 0), P(BOX(0.32, 0.04, 0.4), PAL.w.wood2, 0, 0.26, 0),
      P(CYL(0.055, 0.055, 0.62, 8), PAL.w.wood, 0, 0.12, -0.08, Math.PI / 2, 0, 0), P(CONE(0.075, 0.12, 8), PAL.w.iron, 0, 0.12, -0.44, -Math.PI / 2, 0, 0, 1, 1, 1, 0, { metal: 0.6 }));
    case 'w_ballista': return GRP(P(BOX(0.05, 0.16, 0.05), PAL.w.wood2, 0, 0.08, 0), P(BOX(0.06, 0.05, 0.42), PAL.w.wood, 0, 0.18, -0.04), P(TOR(0.22, 0.02, Math.PI, 10), PAL.w.wood2, 0, 0.19, -0.1, Math.PI / 2, 0, 0), P(CYL(0.012, 0.012, 0.46, 5), PAL.w.iron, 0, 0.21, -0.1, Math.PI / 2, 0, 0));
    case 'bb_greekfire': return GRP(P(CYL(0.09, 0.09, 0.24, 10), PAL.w.bronze, 0, 0.12, 0.04, 0, 0, 0, 1, 1, 1, 0, { metal: 0.6 }), P(CYL(0.025, 0.04, 0.26, 8), PAL.w.bronze, 0, 0.17, -0.18, Math.PI / 2, 0, 0, 1, 1, 1, 0, { metal: 0.6 }), P(CONE(0.05, 0.14, 7), 0xff8a2a, 0, 0.17, -0.37, -Math.PI / 2, 0, 0, 1, 1, 1, 1.3));
    case 'fs_lance': return GRP(P(SPH(0.08, 8), PAL.fs.armor, 0, 0.1, 0.05), P(CYL(0.03, 0.02, 0.5, 7), PAL.fs.glow2, 0, 0.13, -0.2, Math.PI / 2, 0, 0, 1, 1, 1, 1.1));
    case 'mc_rockets': return GRP(P(BOX(0.26, 0.14, 0.22), PAL.mc.armor, 0, 0.12, 0, 0.4, 0, 0), ...[-0.07, 0, 0.07].map((x) => P(CYL(0.025, 0.025, 0.05, 6), PAL.mc.glow, x, 0.16, -0.11, Math.PI / 2 + 0.4, 0, 0, 1, 1, 1, 0.8)));
    default: return null;
  }
}
function contraptionModel(u) {
  const parts = u.parts || [], has = (id) => parts.includes(id);
  const drive = parts.find((id) => id && CARDS[id].socket === 'drive');
  const weapon = parts.find((id) => id && CARDS[id].socket === 'weapon');
  const g = new THREE.Group();
  let deck = 0.22; // height of the top the weapon sits on
  if (u.card === 'bb_trojan') { // a wooden horse on wheels
    const w = PAL.w.wood;
    g.add(P(BOX(0.34, 0.05, 0.6), PAL.w.wood2, 0, 0.1, 0), P(BOX(0.24, 0.24, 0.46), w, 0, 0.36, 0),
      ...[[-0.08, -0.16], [0.08, -0.16], [-0.08, 0.16], [0.08, 0.16]].map(([x, z]) => P(BOX(0.05, 0.16, 0.05), w, x, 0.2, z)),
      P(BOX(0.12, 0.28, 0.12), w, 0, 0.58, -0.22, 0.45, 0, 0), P(BOX(0.11, 0.11, 0.2), w, 0, 0.72, -0.32), P(BOX(0.03, 0.18, 0.03), PAL.w.wood2, 0, 0.48, 0.24, 0.6, 0, 0));
    for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) g.add(P(CYL(0.08, 0.08, 0.04, 10), PAL.w.wood2, x, 0.08, z, 0, 0, Math.PI / 2));
    deck = 0.5;
  } else if (u.card === 'fs_pod') { // a living egg
    g.add(P(SPH(0.24, 10), PAL.fs.armor, 0, 0.34, 0, 0, 0, 0, 1, 1.15, 1), ...[0, 1, 2, 3].map((k) => P(SPH(0.04, 6), PAL.fs.glow, Math.cos(k * 1.57) * 0.22, 0.36, Math.sin(k * 1.57) * 0.22, 0, 0, 0, 1, 1, 1, 1.2)));
    deck = 0.58;
  } else if (u.card === 'w_bombcart') { // a cart of powder kegs with a lit fuse
    g.add(P(BOX(0.4, 0.05, 0.46), PAL.w.wood2, 0, 0.14, 0), ...[[-0.1, -0.08], [0.1, -0.08], [0, 0.12]].map(([x, z]) => P(CYL(0.09, 0.09, 0.18, 10), 0x6b4423, x, 0.26, z)),
      P(CYL(0.006, 0.006, 0.12, 4), 0x222222, 0, 0.42, 0.12), P(SPH(0.025, 6), 0xff9a2a, 0, 0.48, 0.12, 0, 0, 0, 1, 1, 1, 2));
    deck = 0.36;
  } else if (u.card === 'mc_chassis') { // a steel box
    g.add(P(BOX(0.48, 0.18, 0.52), PAL.mc.armor, 0, 0.22, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.5, rough: 0.45 }), P(BOX(0.49, 0.03, 0.53), PAL.mc.accent, 0, 0.32, 0));
    deck = 0.33;
  } else { // the plain siege frame: timber platform
    g.add(P(BOX(0.52, 0.06, 0.52), PAL.w.wood, 0, 0.2, 0), ...[[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].map(([x, z]) => P(BOX(0.05, 0.2, 0.05), PAL.w.wood2, x, 0.1, z)));
  }
  // drive
  if (drive === 'w_wheels' || (!drive && u.card === 'bb_trojan')) { if (u.card !== 'bb_trojan') for (const x of [-0.28, 0.28]) for (const z of [-0.18, 0.18]) g.add(P(CYL(0.1, 0.1, 0.05, 12), PAL.w.wood2, x, 0.1, z, 0, 0, Math.PI / 2)); }
  else if (drive === 'mc_treads') g.add(...treads(PAL.mc, 0.56, 0.56));
  else if (drive === 'fs_legs') for (const side of [-1, 1]) for (const z of [-0.18, 0, 0.18]) g.add(P(CYL(0.014, 0.01, 0.34, 4), PAL.fs.dark, side * 0.3, 0.12, z, 0, 0, side * 0.9));
  else if (drive === 'w_balloon') g.add(P(SPH(0.26, 12), 0xd9a441, 0, 1.0, 0, 0, 0, 0, 1, 1.15, 1), P(BOX(0.5, 0.04, 0.04), PAL.w.red, 0, 1.0, 0, 0, 0, 0, 1.05, 1, 1), ...[[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].map(([x, z]) => P(CYL(0.004, 0.004, 0.62, 3), PAL.w.rope, x * 0.8, 0.55, z * 0.8)));
  // armor bits
  if (has('w_plating')) g.add(P(BOX(0.04, 0.16, 0.42), PAL.w.iron, -0.27, deck - 0.02, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.6 }), P(BOX(0.04, 0.16, 0.42), PAL.w.iron, 0.27, deck - 0.02, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.6 }));
  if (has('mc_reactor')) g.add(P(SPH(0.07, 9), 0xff8a2a, 0.16, deck + 0.07, 0.16, 0, 0, 0, 1, 1, 1, 1.5));
  // weapon on top
  const wm = weapon && weaponModel(weapon);
  if (wm) { wm.position.y = deck; g.add(wm); }
  return g;
}

function coreModel(u) { // the Colossus Core, and whatever has docked onto it
  const c = PAL.mc, has = (id) => (u.docked || []).includes(id);
  const g = new THREE.Group();
  const legs = has('mc_legs'), y0 = legs ? 0.34 : 0.1;
  if (legs) g.add(...walkerLegs(c, 2, 0.36));
  g.add(P(BOX(0.32, 0.3, 0.28), c.armor, 0, y0 + 0.18, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.5, rough: 0.4 }), P(SPH(0.06, 8), c.glow, 0, y0 + 0.24, -0.14, 0, 0, 0, 1, 1, 1, 2));
  if (has('mc_hull')) g.add(P(BOX(0.4, 0.2, 0.34), c.metal, 0, y0 + 0.1, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.55 }), P(BOX(0.41, 0.04, 0.35), c.accent, 0, y0 + 0.21, 0));
  if (has('mc_drill')) g.add(P(BOX(0.08, 0.26, 0.1), c.armor, 0.26, y0 + 0.2, 0), P(CONE(0.07, 0.24, 9), 0xb6bcc2, 0.26, y0 + 0.14, -0.16, -Math.PI / 2, 0, 0, 1, 1, 1, 0, { metal: 0.7, rough: 0.3 }));
  if (has('mc_cannon')) g.add(P(BOX(0.08, 0.26, 0.1), c.armor, -0.26, y0 + 0.2, 0), P(CYL(0.035, 0.035, 0.36, 8), c.dark, -0.26, y0 + 0.24, -0.18, Math.PI / 2, 0, 0));
  if (has('mc_thrusters')) g.add(P(CYL(0.05, 0.07, 0.16, 8), c.dark, -0.09, y0 + 0.2, 0.17), P(CYL(0.05, 0.07, 0.16, 8), c.dark, 0.09, y0 + 0.2, 0.17), P(CONE(0.045, 0.12, 8), c.glow2, -0.09, y0 + 0.08, 0.17, Math.PI, 0, 0, 1, 1, 1, 1.4), P(CONE(0.045, 0.12, 8), c.glow2, 0.09, y0 + 0.08, 0.17, Math.PI, 0, 0, 1, 1, 1, 1.4));
  if (has('mc_hardplate')) g.add(P(BOX(0.36, 0.08, 0.3), 0x6c7682, 0, y0 + 0.36, 0, 0, 0, 0, 1, 1, 1, 0, { metal: 0.6 }));
  if (u.kw && u.kw.colossus) { g.scale.setScalar(1.45); g.add(P(TOR(0.3, 0.02, Math.PI * 2, 20), 0xffd76a, 0, 0.02, 0, Math.PI / 2, 0, 0, 1, 1, 1, 1.2)); }
  return g;
}

function trapModel(id) {
  if (id === 'f_snare') return GRP(P(TOR(0.2, 0.018, Math.PI * 2, 14), PAL.w.rope, 0, 0.02, 0, Math.PI / 2, 0, 0), ...[0, 1, 2, 3, 4].map((k) => P(BOX(0.07, 0.01, 0.04), 0x4f6b2e, Math.cos(k * 1.3) * 0.14, 0.02, Math.sin(k * 1.3) * 0.14, 0, k, 0)));
  return GRP(P(BOX(0.46, 0.02, 0.46), 0x2a2118, 0, 0.005, 0), ...[-0.13, 0, 0.13].flatMap((x) => [-0.13, 0, 0.13].map((z) => P(CONE(0.022, 0.1, 4), 0x9a8f80, x, 0.05, z))));
}

// ================= the board itself =================
// Calm mode (Settings): no camera shake and no idle breathing, for anyone who finds the motion too much
let CALM = localStorage.getItem('siegeworks:calm') === '1';
export const isCalm = () => CALM;
export function setCalm(v) { CALM = !!v; localStorage.setItem('siegeworks:calm', CALM ? '1' : '0'); }

export function createBoard3D(host, { onTile, onHover, speed = () => 1, framing = 'game', groundFirst = false } = {}) {
  const phone = Math.min(screen.width, screen.height) < 600;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  const canvas = renderer.domElement;
  canvas.className = 'b3-canvas';
  const overlay = document.createElement('div');
  overlay.className = 'b3-overlay';
  host.append(canvas, overlay);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a2230);
  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 60);
  scene.add(new THREE.HemisphereLight(0xeef4ff, 0x4a4030, 1.6));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.position.set(-4, 9, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target);

  // ---------- ground: grass all around, the board's 35 tiles on a stone plinth ----------
  const world = new THREE.Group();
  scene.add(world);
  const grass = P(BOX(40, 0.1, 40), 0x4a7038, 0, -0.16, 0);
  grass.castShadow = false;
  world.add(grass);
  world.add(P(BOX(5.5, 0.14, 7.5), 0x2e2a24, 0, -0.08, 0)); // plinth under the tiles
  // scenery: trees and rocks around the edges (fixed layout, so it doesn't move between games)
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 46; k++) {
    const side = k % 2 ? 1 : -1, x = side * (3.4 + rnd() * 3.5), z = -9 + rnd() * 18;
    if (rnd() < 0.62) world.add(GRP(P(CYL(0.05, 0.07, 0.3, 6), 0x5a3b22, x, 0.05, z), P(CONE(0.32 + rnd() * 0.12, 0.8 + rnd() * 0.3, 7), rnd() < 0.5 ? 0x2f5a2a : 0x3c6b31, x, 0.6, z)));
    else world.add(P(DOD(0.14 + rnd() * 0.16), 0x7a776f, x, 0.02, z, rnd(), rnd(), rnd(), 1, 0.7, 1));
  }
  const tiles = [];
  const tileGroup = new THREE.Group();
  world.add(tileGroup);
  const relicDecor = new THREE.Group();
  world.add(relicDecor);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const m = new THREE.Mesh(BOX(0.94, 0.08, 0.94), MAT(0x777777));
    m.position.set(tx(c), -0.04, tz(r)); m.receiveShadow = true;
    m.userData = { r, c };
    tileGroup.add(m); tiles.push(m);
  }
  for (const [r, c] of [[3, 1], [3, 3]]) { // the two Relics: a ring of stones round a glowing obelisk
    relicDecor.add(P(TOR(0.3, 0.035, Math.PI * 2, 18), 0xe0b852, tx(c), 0.01, tz(r), Math.PI / 2, 0, 0, 1, 1, 1, 0.35),
      ...[0, 1, 2, 3, 4, 5].map((k) => P(DOD(0.045), 0x9a968d, tx(c) + Math.cos(k * 1.05) * 0.38, 0.03, tz(r) + Math.sin(k * 1.05) * 0.38)));
  }
  const moatGroup = new THREE.Group(); world.add(moatGroup);
  const trapGroup = new THREE.Group(); world.add(trapGroup);
  const bases = [new THREE.Group(), new THREE.Group()];
  world.add(bases[0], bases[1]);
  const baseFaction = [undefined, undefined];
  let lastMoat = null, lastTraps = null;
  let active = performance.now(); // last time anything changed; when idle the board draws less often
  const poke = () => { active = performance.now(); };

  const GROUND = { bb: [0xd9d0bd, 0xc9b693], fs: [0x4a2c5e, 0x3d2550], mc: [0x5d6670, 0x525a63], none: [0x58544c, 0x4c4842], field: [0x4f7a3a, 0x476f34] };
  function paintTiles(factions) {
    for (const m of tiles) {
      const { r, c } = m.userData;
      const zone = r >= 4 ? factions[0] : r <= 2 ? factions[1] : 'field';
      const pair = GROUND[zone || 'none'];
      m.material = MAT(pair[(r + c) % 2]);
    }
  }

  // ---------- highlights: one overlay per tile ----------
  const hlGroup = new THREE.Group(); world.add(hlGroup);
  const hls = [];
  const planeG = geo('hlplane', () => new THREE.PlaneGeometry(0.9, 0.9));
  const ringG = geo('hlring', () => new THREE.RingGeometry(0.3, 0.38, 24));
  const dotG = geo('hldot', () => new THREE.CircleGeometry(0.1, 16));
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const mk = (g) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(tx(c), 0.012, tz(r)); m.visible = false; m.renderOrder = 2; hlGroup.add(m); return m; };
    hls.push({ plane: mk(planeG), ring: mk(ringG), dot: mk(dotG) });
  }
  let pulse = [], actionable = new Set();
  function setHighlights(h = {}) {
    poke();
    pulse = [];
    actionable = new Set([...(h.target || []), ...(h.move || []), ...(h.blink || []), ...(h.lane || []), ...(h.dock || [])]);
    const col = HL[h.colorKey] ?? HL.gold;
    hls.forEach((t, k) => {
      t.plane.visible = t.ring.visible = t.dot.visible = false;
      if (h.target && h.target.has(k)) {
        t.plane.visible = true; t.plane.material.color.setHex(col); t.plane.material.opacity = 0.42; pulse.push(t.plane);
        if (h.colorKey === 'build') { t.ring.visible = true; t.ring.material.color.setHex(col); t.ring.material.opacity = 0.95; } // the fortress editor: a clear mark on pale ground too
      }
      if (h.range && h.range.has(k)) { t.plane.visible = true; t.plane.material.color.setHex(HL.foe); t.plane.material.opacity = 0.16; }
      if (h.lane && h.lane.has(k)) { t.plane.visible = true; t.plane.material.color.setHex(HL.me); t.plane.material.opacity = 0.2; pulse.push(t.plane); }
      if ((h.move && h.move.has(k)) || (h.blink && h.blink.has(k))) { t.dot.visible = true; t.dot.material.color.setHex(HL.me); t.dot.material.opacity = 0.95; }
      if (h.dock && h.dock.has(k)) { t.ring.visible = true; t.ring.material.color.setHex(HL.me); t.ring.material.opacity = 0.9; pulse.push(t.ring); }
      if (h.hover === k) { t.plane.visible = true; if (!pulse.includes(t.plane) && !(h.range && h.range.has(k))) { t.plane.material.color.setHex(0xffffff); t.plane.material.opacity = 0.1; } }
    });
  }

  // ---------- units ----------
  const models = new Map(); // uid -> { group, inner, base, tag, sig, r, c, owner, hover }
  const baseG = CYL(0.4, 0.44, 0.07, 22);
  const selRing = P(TOR(0.5, 0.04, Math.PI * 2, 28), 0xffffff, 0, 0.1, 0, Math.PI / 2, 0, 0, 1, 1, 1, 1.2, { noShadow: true });
  selRing.visible = false; world.add(selRing);
  let viewer = 0, view = 0;

  function sigOf(u) { return [u.card, u.owner, (u.parts || []).join(','), (u.docked || []).join(','), u.kw.colossus ? 1 : 0].join('|'); }
  function build(u) {
    const group = new THREE.Group();
    const base = new THREE.Mesh(baseG, MAT(SIDE.me));
    base.position.y = 0.03; base.castShadow = false; base.receiveShadow = true;
    const inner = modelFor(u);
    inner.scale.multiplyScalar(MODEL);
    inner.position.y = 0.07 + (inner.userData.hover || 0);
    // face the enemy: player 1's pieces face +z, player 2's face -z
    inner.rotation.y = u.owner === 0 ? 0 : Math.PI;
    group.add(base, inner);
    group.traverse((o) => { o.userData.uid = u.uid; });
    world.add(group);
    const tag = document.createElement('div');
    tag.className = 'b3-tag';
    overlay.append(tag);
    const d = CARDS[u.card];
    return { group, inner, base, tag, sig: sigOf(u), r: u.r, c: u.c, owner: u.owner, hover: inner.userData.hover || 0, spin: inner.userData.spin || 0,
      s0: inner.scale.clone(), y0: inner.position.y, phase: (u.uid * 1.7) % 6.28, alive: d.form === 'unit' || d.form === 'king' || d.form === 'component' };
  }
  function place(m, r, c) { m.r = r; m.c = c; m.group.position.set(tx(c), 0, tz(r)); }
  function drop(uid) { const m = models.get(uid); if (!m) return; world.remove(m.group); m.tag.remove(); models.delete(uid); }

  function tagHtml(u, info) {
    const pill = `<span class="pill">${info.atk != null ? `<b class="a">${info.atk}</b>` : ''}<b class="h${u.dmg > 0 ? ' hurt' : ''}">${info.hp}</b>${info.armor ? `<b class="r">${info.armor}</b>` : ''}</span>`;
    return pill + (info.icons || '');
  }

  // Bring the board in line with a game state. info(u) gives the numbers and icons for each unit's tag.
  function sync(s, o) {
    viewer = o.me;
    const factions = [s.players[0].faction, s.players[1].faction];
    paintTiles(factions);
    for (const p of [0, 1]) if (baseFaction[p] !== (factions[p] || null)) {
      baseFaction[p] = factions[p] || null;
      bases[p].clear();
      const b = baseFor(factions[p] || 'none');
      b.position.set(0, 0, p === 0 ? 4.15 : -4.15);
      b.scale.setScalar(1.12);
      b.rotation.y = p === 0 ? 0 : Math.PI;
      bases[p].add(b);
    }
    const moatSig = (s.moat || []).join(',');
    if (moatSig !== lastMoat) { lastMoat = moatSig; moatGroup.clear();
    for (const k of s.moat || []) {
      const r = Math.floor(k / W), c = k % W;
      moatGroup.add(P(BOX(0.96, 0.05, 0.96), 0x1f5f86, tx(c), -0.03, tz(r), 0, 0, 0, 1, 1, 1, 0.15, { metal: 0.3, rough: 0.15, opacity: 0.92, noShadow: true }),
        P(TOR(0.22, 0.012, Math.PI * 2, 16), 0x9fd4ff, tx(c) - 0.1, 0.0, tz(r) + 0.08, Math.PI / 2, 0, 0, 1, 1, 1, 0.4, { opacity: 0.5, noShadow: true }));
    } }
    const mine = o.showTraps ? (s.traps || []).filter((t) => t.owner === viewer) : [];
    const trapSig = mine.map((t) => `${t.id}${t.r}${t.c}`).join(',');
    if (trapSig !== lastTraps) { lastTraps = trapSig; trapGroup.clear(); for (const t of mine) trapGroup.add(AT(trapModel(t.id), tx(t.c), 0, tz(t.r))); }
    poke();
    const seen = new Set();
    for (const u of s.units) {
      seen.add(u.uid);
      let m = models.get(u.uid);
      if (m && m.sig !== sigOf(u)) { drop(u.uid); m = null; }
      if (!m) { m = build(u); models.set(u.uid, m); }
      if (!m.busy) place(m, u.r, u.c);
      const mine = u.owner === viewer;
      m.base.material = MAT(mine ? (o.ready && o.ready.has(u.uid) ? SIDE.meReady : o.done && o.done.has(u.uid) ? SIDE.meDone : SIDE.me) : SIDE.foe, mine && o.ready && o.ready.has(u.uid) ? 0.5 : 0.15);
      const info = o.info(u);
      m.tag.innerHTML = tagHtml(u, info);
      m.tag.className = 'b3-tag' + (mine ? ' me' : ' foe') + (info.dim ? ' dim' : '');
    }
    for (const uid of [...models.keys()]) if (!seen.has(uid)) drop(uid);
    // selection ring
    const selU = o.sel != null ? models.get(o.sel) : null;
    if (selU) { selRing.visible = true; selRing.position.set(tx(selU.c), 0.1, tz(selU.r)); } else selRing.visible = false;
  }

  // ---------- threats: dashed lines from enemy Sentries to what they'll hit, and badges ----------
  const threatGroup = new THREE.Group(); world.add(threatGroup);
  const threatTags = [];
  function setThreats(lines = [], badges = new Map()) {
    poke();
    threatGroup.clear();
    for (const el of threatTags) el.remove();
    threatTags.length = 0;
    for (const [a, b, kind] of lines) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(tx(a[1]), 0.45, tz(a[0])), new THREE.Vector3(tx(b[1]), 0.35, tz(b[0]))]);
      const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: kind === 'zeus' ? 0x8fd3ff : 0xff5c50, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.9 }));
      line.computeLineDistances();
      threatGroup.add(line);
    }
    for (const [uid, t] of badges) {
      const m = models.get(uid);
      if (!m) continue;
      const el = document.createElement('div');
      el.className = 'b3-threat';
      el.textContent = t.dies ? `−${t.n} ✖` : `−${t.n}`;
      el.dataset.uid = uid;
      overlay.append(el); threatTags.push(el);
    }
  }

  // ---------- camera ----------
  let width = 300, height = 300, padT = 0, padB = 0; // pads: screen pixels at the top and bottom covered by HTML bars
  const camRest = new THREE.Vector3();
  function frame() {
    const zc = framing === 'mine' ? (view === 0 ? 3.2 : -3.2) : 0;
    const dz = Math.cos(PITCH) * 20, dy = Math.sin(PITCH) * 20;
    camera.position.set(0, dy, view === 0 ? zc + dz : zc - dz);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, zc);
    camera.updateMatrixWorld();
    camRest.copy(camera.position);
    // fit what matters: the board (or your half and base) with a little of each base showing
    const pts = [], s = view === 0 ? 1 : -1;
    if (framing === 'mine') { for (const x of [-2.8, 2.8]) for (const z of [0.45 * s, 5.2 * s]) for (const y of [0, 0.9]) pts.push(new THREE.Vector3(x, y, z)); }
    else if (framing === 'menu') { for (let k = 0; k < 16; k++) pts.push(new THREE.Vector3(Math.cos(k * 0.39) * 4.6, 0, Math.sin(k * 0.39) * 4.6), new THREE.Vector3(Math.cos(k * 0.39) * 4.2, 1.2, Math.sin(k * 0.39) * 4.2)); }
    else {
      for (const x of [-2.7, 2.7]) {
        pts.push(new THREE.Vector3(x, 0, 4.55 * s), new THREE.Vector3(x, 0.9, 3.2 * s)); // your back row, and the front of your base
        pts.push(new THREE.Vector3(x, 0, -3.5 * s), new THREE.Vector3(x, 1.1, -4.75 * s)); // the front of theirs
      }
    }
    const inv = camera.matrixWorldInverse;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) { const v = p.clone().applyMatrix4(inv); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
    let w = maxX - minX, h = maxY - minY;
    const effH = Math.max(40, height - padT - padB); // fit the board between the pads
    const aspect = width / effH;
    if (w / h > aspect) h = w / aspect; else w = h * aspect;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, upp = h / effH;
    Object.assign(camera, { left: cx - w / 2, right: cx + w / 2, top: cy + h / 2 + padT * upp, bottom: cy - h / 2 - padB * upp });
    camera.updateProjectionMatrix();
  }
  function setView(v) { if (v !== view) { view = v; frame(); } }
  function resize(w, h, pad = {}) {
    poke();
    width = Math.max(50, w); height = Math.max(50, h); padT = pad.top || 0; padB = pad.bottom || 0;
    renderer.setSize(width, height, false);
    canvas.style.width = width + 'px'; canvas.style.height = height + 'px';
    frame();
  }

  // ---------- picking: what tile is under the pointer ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  // What the pointer means: a highlighted tile under it wins (a tall piece in front can overlap the tile you want);
  // otherwise the piece it's on, otherwise the ground. The fortress editor always takes the ground.
  function tileAt(ev) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    let floor = null;
    if (ray.ray.intersectPlane(ground, p)) {
      const c = Math.round(p.x + 2), r = Math.round(p.z + 3);
      if (r >= 0 && r < H && c >= 0 && c < W) floor = [r, c];
    }
    if (groundFirst || (floor && actionable.has(floor[0] * W + floor[1]))) return floor;
    const hits = ray.intersectObjects([...models.values()].map((m) => m.group), true);
    for (const hit of hits) { const m = models.get(hit.object.userData.uid); if (m) return [m.r, m.c]; }
    return floor;
  }
  let downAt = null;
  canvas.addEventListener('pointerdown', (ev) => { downAt = [ev.clientX, ev.clientY]; });
  canvas.addEventListener('pointerup', (ev) => {
    if (!downAt || Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) > 12) return;
    const t = tileAt(ev);
    if (t && onTile) onTile(t[0], t[1]);
  });
  canvas.addEventListener('pointermove', (ev) => { poke(); if (ev.pointerType !== 'mouse' || !onHover) return; const t = tileAt(ev); onHover(t ? t[0] * W + t[1] : -1); });
  canvas.addEventListener('pointerleave', () => onHover && onHover(-1));

  // ---------- screen positions for the HTML bits (tags, numbers) ----------
  const v3 = new THREE.Vector3();
  function screenOf(x, y, z) { v3.set(x, y, z).project(camera); return [(v3.x + 1) / 2 * width, (1 - v3.y) / 2 * height]; }
  const toward = () => (view === 0 ? 1 : -1); // toward the camera, in z

  // ---------- tweens and effects ----------
  const tweens = new Set();
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  function tween(ms, fn, e = ease) {
    poke();
    const dur = ms * speed();
    if (dur < 8) { fn(1); return Promise.resolve(); }
    return new Promise((res) => tweens.add({ t0: performance.now(), dur, fn, e, res }));
  }
  const wait = (ms) => tween(ms, () => {});
  const fx = new THREE.Group(); world.add(fx);
  function flashAt(x, z, color, size = 0.5, y = 0.35) {
    const m = new THREE.Mesh(SPH(0.5, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false }));
    m.position.set(x, y, z); fx.add(m);
    return tween(380, (t) => { m.scale.setScalar(size * (0.4 + t * 1.6)); m.material.opacity = 0.75 * (1 - t); }).then(() => { fx.remove(m); m.material.dispose(); });
  }
  function floatText(x, y, z, text, kind = 'dmg') {
    const el = document.createElement('div');
    el.className = 'b3-float ' + kind; el.textContent = text;
    const [sx, sy] = screenOf(x, y, z);
    el.style.left = sx + 'px'; el.style.top = sy + 'px';
    overlay.append(el);
    setTimeout(() => el.remove(), 1000);
  }
  const unitPos = (m) => m.group.position;
  const ringFx = geo('fxring', () => new THREE.RingGeometry(0.22, 0.32, 24));
  function dust(x, z, color = 0xcbb89a, size = 1) {
    const m = new THREE.Mesh(ringFx, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z); fx.add(m);
    return tween(420, (t) => { m.scale.setScalar(size * (0.6 + t * 1.6)); m.material.opacity = 0.7 * (1 - t); }, (t) => 1 - (1 - t) ** 2).then(() => { fx.remove(m); m.material.dispose(); });
  }
  const chipG = BOX(0.05, 0.05, 0.05);
  function sparks(x, y, z, color, n = 9, power = 1) { // little chips flying out and falling
    const bits = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(chipG, new THREE.MeshBasicMaterial({ color, transparent: true }));
      const a = Math.random() * Math.PI * 2, sp = (0.5 + Math.random() * 1.0) * power;
      m.userData.v = [Math.cos(a) * sp, (1.4 + Math.random() * 1.6) * power, Math.sin(a) * sp];
      m.position.set(x, y, z); fx.add(m); bits.push(m);
    }
    return tween(560, (t) => {
      const ts = t * 0.56;
      for (const m of bits) {
        const [vx, vy, vz] = m.userData.v;
        m.position.set(x + vx * ts, Math.max(0.02, y + vy * ts - 4.9 * ts * ts), z + vz * ts);
        m.rotation.set(ts * 9, ts * 7, 0);
        m.material.opacity = 1 - t * t;
      }
    }, (t) => t).then(() => { for (const m of bits) { fx.remove(m); m.material.dispose(); } });
  }
  let shakeAmt = 0;
  function shake(amount = 0.08, ms = 280) {
    if (speed() < 0.2 || CALM) return;
    shakeAmt = Math.max(shakeAmt, amount);
    tween(ms, (t) => { shakeAmt = amount * (1 - t); }, (t) => t).then(() => { shakeAmt = 0; });
  }

  // ---------- render loop ----------
  let last = performance.now(), alive = true, skip = 0;
  function loop(now) {
    if (!alive) return;
    requestAnimationFrame(loop);
    if (!tweens.size && now - active > 1500 && (skip++ % (framing === 'menu' ? 2 : 3))) return; // idle: 20 frames a second (the menu backdrop 30)
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (const t of [...tweens]) {
      const k = Math.min(1, (now - t.t0) / t.dur);
      t.fn(t.e(k));
      if (k >= 1) { tweens.delete(t); t.res(); }
    }
    const time = now / 1000;
    for (const m of models.values()) {
      if (m.hover && !m.animY) m.inner.position.y = m.y0 + Math.sin(time * 2.4 + m.c) * 0.04;
      if (m.spin) m.inner.rotation.y += m.spin * dt;
      if (m.alive && !m.animS) m.inner.scale.y = m.s0.y * (1 + (CALM ? 0 : Math.sin(time * 2.2 + m.phase) * 0.018)); // breathing
    }
    for (const p of pulse) p.material.opacity = (p.geometry === ringG ? 0.6 : 0.3) + Math.sin(time * 5) * 0.15;
    if (selRing.visible) selRing.scale.setScalar(1 + Math.sin(time * 5) * 0.05);
    if (framing === 'menu') world.rotation.y = time * 0.07;
    camera.position.copy(camRest);
    if (shakeAmt > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt));
    renderer.render(scene, camera);
    // HTML tags follow their units
    const dz = toward() * 0.5;
    for (const m of models.values()) {
      const p = unitPos(m);
      const [sx, sy] = screenOf(p.x, 0, p.z + dz);
      m.tag.style.transform = `translate(${sx}px, ${sy}px)`;
    }
    for (const el of threatTags) {
      const m = models.get(+el.dataset.uid);
      if (!m) continue;
      const p = unitPos(m);
      const [sx, sy] = screenOf(p.x, 0.95, p.z);
      el.style.transform = `translate(${sx}px, ${sy}px)`;
    }
  }
  requestAnimationFrame(loop);

  // ---------- animations the game calls ----------
  const api = {
    sync, setHighlights, setThreats, setView, resize,
    unitAt: (r, c) => { for (const [uid, m] of models) if (m.r === r && m.c === c) return uid; return null; },
    screenOfTile: (r, c) => screenOf(tx(c), 0.02, tz(r)),
    async spawn(u) { // the piece drops onto the table, lands with a puff and a little squash
      let m = models.get(u.uid);
      if (!m) { m = build(u); models.set(u.uid, m); place(m, u.r, u.c); m.base.material = MAT(u.owner === viewer ? SIDE.me : SIDE.foe, 0.15); }
      m.animY = m.animS = true;
      const x = tx(u.c), z = tz(u.r);
      await tween(300, (t) => { m.inner.position.y = m.y0 + 1.7 * (1 - t) * (1 - t); }, (t) => t * t);
      dust(x, z); sparks(x, 0.1, z, 0xcbb89a, 6, 0.5);
      await tween(170, (t) => { const k = Math.sin(t * Math.PI); m.inner.scale.set(m.s0.x * (1 + k * 0.12), m.s0.y * (1 - k * 0.18), m.s0.z * (1 + k * 0.12)); });
      m.inner.position.y = m.y0; m.inner.scale.copy(m.s0); m.animY = m.animS = false;
    },
    async move(uid, to, how) {
      const m = models.get(uid); if (!m) return;
      m.busy = true;
      const a = m.group.position.clone(), b = new THREE.Vector3(tx(to[1]), 0, tz(to[0]));
      const hop = how === 'blink' ? 0 : Math.min(0.5, a.distanceTo(b) * 0.18);
      if (how === 'blink') { flashAt(a.x, a.z, 0xa77bff, 0.8); m.group.position.copy(b); await flashAt(b.x, b.z, 0xa77bff, 0.8); }
      else { await tween(330, (t) => { m.group.position.lerpVectors(a, b, t); m.group.position.y = Math.sin(t * Math.PI) * hop; }); dust(b.x, b.z, 0xcbb89a, 0.6); }
      m.group.position.y = 0; m.r = to[0]; m.c = to[1]; m.busy = false;
    },
    async attack(uid, to, k, how) {
      const m = models.get(uid); if (!m) return;
      const a = m.group.position.clone(), b = new THREE.Vector3(tx(to[1]), 0, tz(to[0]));
      if (k === 'melee' || k === 'sweep') {
        m.busy = true;
        const mid = a.clone().lerp(b, 0.42);
        await tween(130, (t) => m.group.position.lerpVectors(a, mid, t));
        flashAt(b.x, b.z, 0xffffff, 0.45); sparks(b.x, 0.4, b.z, 0xfff1c4, 8, 0.8);
        await tween(150, (t) => m.group.position.lerpVectors(mid, a, t));
        m.busy = false;
        return;
      }
      if (k === 'zap' || k === 'beam') {
        const pts = [];
        for (let i = 0; i <= 6; i++) { const t = i / 6, p = a.clone().lerp(b, t); p.y = 0.45 + (i % 2 ? 0.12 : -0.05); p.x += i && i < 6 ? (Math.random() - 0.5) * 0.2 : 0; pts.push(p); }
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: k === 'beam' ? 0xffd76a : 0x9fdcff }));
        fx.add(line);
        await flashAt(b.x, b.z, k === 'beam' ? 0xffd76a : 0x9fdcff, 0.6);
        fx.remove(line);
        return;
      }
      const col = how === 'sentry' ? 0xff7a5c : k === 'pierce' ? 0xff9a2a : 0xffe08a;
      const shot = new THREE.Mesh(SPH(0.065, 8), new THREE.MeshBasicMaterial({ color: col }));
      const trail = [0, 1, 2, 3].map((i) => { const t = new THREE.Mesh(SPH(0.05 - i * 0.008, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55 - i * 0.12 })); fx.add(t); return t; });
      fx.add(shot);
      flashAt(a.x, a.z, col, 0.28, 0.5); // muzzle flash
      const arc = k === 'lob' ? 1.1 : 0.15;
      const at = (t) => { const p = a.clone().lerp(b, t); p.y = 0.45 + Math.sin(t * Math.PI) * arc; return p; };
      await tween(k === 'lob' ? 420 : 260, (t) => { shot.position.copy(at(t)); trail.forEach((m, i) => m.position.copy(at(Math.max(0, t - (i + 1) * 0.05)))); }, (t) => t);
      fx.remove(shot); for (const m of trail) { fx.remove(m); m.material.dispose(); }
      flashAt(b.x, b.z, 0xffb35c, 0.45); sparks(b.x, 0.4, b.z, 0xffc070, 7, 0.7);
      if (k === 'lob') dust(b.x, b.z, 0x9a8a70, 0.8);
    },
    async damage(uid, n) {
      const m = models.get(uid); if (!m) return;
      const p = m.group.position;
      floatText(p.x, 0.9, p.z, `−${n}`, 'dmg');
      flashAt(p.x, p.z, 0xff3b30, 0.5);
      if (n >= 4) shake(Math.min(0.16, 0.03 * n));
      const x0 = m.inner.position.x;
      await tween(180, (t) => { m.inner.position.x = x0 + Math.sin(t * Math.PI * 6) * 0.04 * (1 - t); });
      m.inner.position.x = x0;
    },
    hp(uid, value) { const m = models.get(uid); const b = m && m.tag.querySelector('.h'); if (b) b.textContent = value; },
    heal(uid, n) { const m = models.get(uid); if (m) floatText(m.group.position.x, 0.9, m.group.position.z, `+${n}`, 'heal'); return wait(150); },
    text(uid, text) { const m = models.get(uid); if (m) floatText(m.group.position.x, 1.05, m.group.position.z, text, 'info'); return wait(220); },
    textAt(r, c, text) { floatText(tx(c), 1.0, tz(r), text, 'info'); return wait(220); },
    async die(uid, how) { // topples over, breaks into chips and sinks away
      const m = models.get(uid); if (!m) return;
      m.busy = m.animS = m.animY = true;
      const p = m.group.position.clone();
      flashAt(p.x, p.z, how === 'abduct' ? 0x9fdcff : 0xff6b3d, 0.8);
      if (how === 'abduct') { await tween(420, (t) => { m.group.position.y = t * 1.8; m.inner.scale.copy(m.s0).multiplyScalar(Math.max(0.01, 1 - t * 0.8)); m.inner.rotation.y += 0.25; }); drop(uid); return; }
      sparks(p.x, 0.3, p.z, m.owner === viewer ? 0x7cc8ec : 0xe2655b, 12, 1);
      const r0 = m.inner.rotation.x;
      await tween(300, (t) => { m.inner.rotation.x = r0 + t * 1.45; m.inner.position.y = m.y0 + Math.sin(t * Math.PI) * 0.12; });
      await tween(260, (t) => { m.group.position.y = -t * 0.35; m.inner.scale.copy(m.s0).multiplyScalar(Math.max(0.01, 1 - t)); m.base.scale.setScalar(1 - t); });
      drop(uid);
    },
    async dock(uid, coreUid) {
      const m = models.get(uid), core = models.get(coreUid); if (!m || !core) return;
      m.busy = true;
      const a = m.group.position.clone(), b = core.group.position.clone();
      m.animS = true;
      await tween(420, (t) => { m.group.position.lerpVectors(a, b, t); m.group.position.y = Math.sin(t * Math.PI) * 0.9; m.inner.scale.copy(m.s0).multiplyScalar(1 - t * 0.6); });
      drop(uid);
      flashAt(b.x, b.z, 0x58c8ff, 0.9); sparks(b.x, 0.6, b.z, 0x9fe4ff, 10, 0.8);
    },
    async rebuild(u, big) { drop(u.uid); const m = build(u); models.set(u.uid, m); place(m, u.r, u.c); sparks(tx(u.c), 0.5, tz(u.r), 0xffd76a, big ? 22 : 8, big ? 1.4 : 0.8); if (big) { shake(0.14, 420); dust(tx(u.c), tz(u.r), 0xffd76a, 2.2); } await flashAt(tx(u.c), tz(u.r), 0xffd76a, big ? 2 : 1.2); },
    async bolt(r, c) {
      const x = tx(c), z = tz(r), pts = [];
      for (let i = 0; i <= 7; i++) pts.push(new THREE.Vector3(x + (i && i < 7 ? (Math.random() - 0.5) * 0.4 : 0), 4 - i * 0.55, z));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xcfeaff }));
      fx.add(line);
      shake(0.1);
      sparks(x, 0.3, z, 0xcfeaff, 10, 1);
      await flashAt(x, z, 0xcfeaff, 1.1);
      fx.remove(line);
    },
    async lane(c) {
      const m = new THREE.Mesh(BOX(0.96, 0.8, 7), new THREE.MeshBasicMaterial({ color: 0x6cbcff, transparent: true, opacity: 0.4, depthWrite: false }));
      m.position.set(tx(c), 0.4, 0); fx.add(m);
      await tween(500, (t) => { m.material.opacity = 0.4 * (1 - t); });
      fx.remove(m);
    },
    area(r, c, color = 0x6cbcff, size = 1.5) { return flashAt(tx(c), tz(r), color, size, 0.3); },
    async trap(r, c, id) {
      const t = AT(trapModel(id), tx(c), 0, tz(r)); fx.add(t);
      await tween(300, (k) => { t.position.y = Math.sin(k * Math.PI) * 0.15; });
      fx.remove(t);
      await flashAt(tx(c), tz(r), 0xff6b3d, 0.7);
    },
    oil(r, c) { return flashAt(tx(c), tz(r), 0xff8a2a, 1.8, 0.2); },
    explode(r, c) { shake(0.16, 360); sparks(tx(c), 0.3, tz(r), 0xff9a2a, 18, 1.5); dust(tx(c), tz(r), 0x5a4a3a, 2); return flashAt(tx(c), tz(r), 0xff7a2a, 2.4, 0.3); },
    flash(uid, color = 0xa77bff) { const m = models.get(uid); return m ? flashAt(m.group.position.x, m.group.position.z, color, 0.9) : Promise.resolve(); },
    clearUnits() { for (const uid of [...models.keys()]) drop(uid); },
    dispose() { alive = false; renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); overlay.remove(); },
  };
  return api;
}
