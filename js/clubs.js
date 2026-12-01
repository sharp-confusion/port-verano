// Club interiors (separate scenes): Neon Mirage nightclub and The Velvet Room, whose back room is an
// age-gated 18+ VIP lounge (R-rated, non-explicit: skimpy outfits, suggestive dancing, fade-to-black).
import * as THREE from 'three';
import { fmt } from './menus.js';

const SKIN = [0xf1c9a5, 0xd9a37a, 0xa86b45, 0x6b4228];
const pick = a => a[(Math.random() * a.length) | 0];

// small canvas textures for outfits (cached)
let _seq = null;
function sequinTex() {
  if (_seq) return _seq;
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  for (let y = 0; y < 32; y += 4) for (let x = 0; x < 32; x += 4) { const v = 150 + Math.random() * 105 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + ((y / 4) % 2) * 2, y, 3, 3); }
  _seq = new THREE.CanvasTexture(c); _seq.wrapS = _seq.wrapT = THREE.RepeatWrapping; _seq.repeat.set(2, 2); _seq.colorSpace = THREE.SRGBColorSpace;
  return _seq;
}
const _net = {};
function fishnetTex(skinHex) { // skin with a dark diamond net over it (stockings)
  if (_net[skinHex]) return _net[skinHex];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#' + skinHex.toString(16).padStart(6, '0'); g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(15,10,12,0.85)'; g.lineWidth = 2;
  for (let i = -64; i < 128; i += 10) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); t.colorSpace = THREE.SRGBColorSpace;
  return (_net[skinHex] = t);
}

// Low-poly dancer with pivots for animation. revealing = two-piece outfit with bare arms/legs/midriff + heels.
function makeDancer(revealing) {
  const root = new THREE.Group(), body = new THREE.Group(), torso = new THREE.Group();
  root.add(body); body.position.y = 0.88; body.add(torso);
  const M = c => new THREE.MeshLambertMaterial({ color: c });
  const skinCol = pick(SKIN), skin = M(skinCol);
  // dancer outfits: matte, sequined (sparkly metallic), or latex-look (high gloss); optional fishnet stockings
  let outfit;
  if (revealing) {
    const kind = pick(['matte', 'sequin', 'sequin', 'latex', 'latex']);
    if (kind === 'sequin') outfit = new THREE.MeshStandardMaterial({ color: pick([0xc9a227, 0xd4145a, 0xb0b8c8, 0x7b2cbf]), metalness: 0.85, roughness: 0.25, emissive: 0x221018, map: sequinTex(), flatShading: true });
    else if (kind === 'latex') outfit = new THREE.MeshStandardMaterial({ color: pick([0x0a0a0a, 0x8a0018, 0x1a0030]), metalness: 0.1, roughness: 0.08 });
    else outfit = M(pick([0xd4145a, 0x111111, 0xc9a227, 0x7b2cbf, 0xe0e0e0]));
  } else outfit = M(pick([0xc0392b, 0x2980b9, 0x27ae60, 0xf39c12, 0x8e44ad, 0xecf0f1]));
  const legMat = revealing && Math.random() < 0.45 ? new THREE.MeshLambertMaterial({ color: 0xffffff, map: fishnetTex(skinCol) }) : null;
  const pants = revealing ? outfit : M(pick([0x2b2b33, 0x34495e, 0x1f3a5f])), hair = M(pick([0x1a1a1a, 0x7a5230, 0xd8b45a, 0x8b1a1a]));
  const box = (w, h, d, m, x, y, z, p) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); p.add(o); return o; };
  if (revealing) {
    box(0.42, 0.16, 0.24, outfit, 0, 0, 0, body);          // bottoms
    box(0.4, 0.26, 0.22, skin, 0, 0.21, 0, torso);         // midriff
    box(0.46, 0.16, 0.27, outfit, 0, 0.42, 0.01, torso);   // top
    box(0.44, 0.12, 0.24, skin, 0, 0.56, 0, torso);        // shoulders
  } else box(0.5, 0.66, 0.3, outfit, 0, 0.32, 0, torso);
  box(0.28, 0.3, 0.28, skin, 0, 0.82, 0, torso);
  box(0.3, revealing ? 0.55 : 0.1, 0.12, hair, 0, revealing ? 0.72 : 0.99, -0.12, torso);
  const limb = (x, y, leg, parent) => {
    const pv = new THREE.Group(); pv.position.set(x, y, 0); parent.add(pv);
    if (leg) { box(0.17, 0.82, 0.19, revealing ? (legMat || skin) : pants, 0, -0.41, 0, pv); box(0.16, 0.12, 0.26, revealing ? outfit : M(0x151515), 0, -0.84, 0.04, pv); }
    else box(0.13, 0.6, 0.15, revealing ? skin : outfit, 0, -0.3, 0, pv);
    return pv;
  };
  return { root, body, torso, legL: limb(-0.11, 0, true, body), legR: limb(0.11, 0, true, body),
    armL: limb(-0.3, 0.58, false, torso), armR: limb(0.3, 0.58, false, torso), phase: Math.random() * 6 };
}

function animDancer(d, t, style) {
  const p = t + d.phase;
  if (style === 'stage') {             // slow hip sway, body roll, arms overhead, turning
    d.body.rotation.z = Math.sin(p * 1.6) * 0.18;
    d.body.position.x = Math.sin(p * 1.6) * 0.08;
    d.torso.rotation.x = Math.sin(p * 3.2) * 0.12;
    d.torso.rotation.z = -Math.sin(p * 1.6) * 0.12;
    d.armL.rotation.z = -2.6 + Math.sin(p * 1.6) * 0.3; d.armR.rotation.z = 2.6 + Math.sin(p * 1.6 + 1) * 0.3;
    d.legL.rotation.x = Math.max(0, Math.sin(p * 1.6)) * 0.25; d.legR.rotation.x = Math.max(0, -Math.sin(p * 1.6)) * 0.25;
    d.root.rotation.y += 0.004;
  } else if (style === 'tease') {      // close-up: deep slow hip roll, lean-in, hands sliding down, hair flip
    const s = Math.sin(p * 1.2), s2 = Math.sin(p * 2.4);
    d.body.rotation.z = s * 0.28;
    d.body.position.x = s * 0.14;
    d.body.position.y = 0.88 - Math.abs(s2) * 0.12;
    d.torso.rotation.x = 0.25 + s2 * 0.15;
    d.torso.rotation.z = -s * 0.2;
    d.torso.rotation.y = Math.sin(p * 0.6) * 0.5;
    d.armL.rotation.z = -0.4 - Math.max(0, s) * 2.2; d.armR.rotation.z = 0.4 + Math.max(0, -s) * 2.2;
    d.armL.rotation.x = -0.3 + s2 * 0.2; d.armR.rotation.x = -0.3 - s2 * 0.2;
    d.legL.rotation.x = Math.max(0, s) * 0.35; d.legR.rotation.x = Math.max(0, -s) * 0.35;
  } else {                              // club crowd: bounce + fist pumps
    d.body.position.y = 0.88 + Math.abs(Math.sin(p * 6.5)) * 0.1;
    d.armL.rotation.x = -1.5 - Math.sin(p * 6.5) * 0.9; d.armR.rotation.x = -0.4 + Math.sin(p * 3.2) * 0.5;
    d.torso.rotation.y = Math.sin(p * 3.2) * 0.3;
  }
}

// Private-dance routine, k = seconds (30 s). Suggestive club dancing, fully clothed, no contact:
// walk-in from the curtain, slow body rolls with eye contact, hair flip, turn with a look back, slow dip,
// leaning on the couch back, hip circles, spin and a final pose.
const ease = x => x * x * (3 - 2 * x), seg = (k, a, b) => Math.max(0, Math.min(1, (k - a) / (b - a)));
function animPrivate(d, k) {
  const sway = Math.sin(k * 1.4), roll = Math.sin(k * 2.8);
  d.body.position.set(sway * 0.12, 0.88, 0); d.body.rotation.set(0, 0, sway * 0.22);
  d.torso.rotation.set(roll * 0.12, 0, -sway * 0.15);
  d.legL.rotation.set(0, 0, 0); d.legR.rotation.set(0, 0, 0);
  d.armL.rotation.set(0, 0, 0); d.armR.rotation.set(0, 0, 0);
  let turn = 0;
  if (k < 3.5) {                                  // walk in, one foot in front of the other, hips swinging
    const w = Math.sin(k * 5);
    d.legL.rotation.x = w * 0.45; d.legR.rotation.x = -w * 0.45;
    d.body.rotation.z = w * 0.18; d.body.position.x = w * 0.06;
    d.armL.rotation.z = -0.25; d.armR.rotation.z = 0.25; d.armL.rotation.x = -w * 0.3; d.armR.rotation.x = w * 0.3;
    turn = -Math.PI / 2 * (1 - ease(seg(k, 2.6, 3.5)));          // walks in sideways, turns to face you
  } else if (k < 8.5) {                           // slow body roll, hands sliding down from overhead, holding eye contact
    const h = 1 - ease(seg(k, 3.8, 8));
    d.armL.rotation.z = -0.3 - h * 2.4; d.armR.rotation.z = 0.3 + h * 2.4;
    d.torso.rotation.x = 0.1 + roll * 0.2;
    d.body.position.y = 0.88 - Math.abs(roll) * 0.06;
  } else if (k < 10) {                            // hair flip: snap forward, then back
    const f = seg(k, 8.5, 10);
    d.torso.rotation.x = Math.sin(f * Math.PI * 2) * 0.55;
    d.armL.rotation.z = -2.6; d.armR.rotation.z = 2.6;
  } else if (k < 15) {                            // turn around, hips sway, look back over the shoulder
    turn = Math.PI * ease(seg(k, 10, 11)) - Math.PI * ease(seg(k, 14.3, 15));
    d.body.position.x = sway * 0.2; d.body.rotation.z = sway * 0.32;
    d.torso.rotation.y = 0.75 * ease(seg(k, 11, 12)) * (1 - ease(seg(k, 13.8, 14.3)));
    d.armL.rotation.z = -0.5; d.armR.rotation.z = 2.6 + sway * 0.2;
  } else if (k < 19.5) {                          // slow dip down and back up
    const dip = Math.sin(Math.PI * seg(k, 15, 19.5));
    d.body.position.y = 0.88 - dip * 0.42;
    d.legL.rotation.x = -dip * 0.9; d.legR.rotation.x = -dip * 0.9;
    d.legL.rotation.z = -dip * 0.35; d.legR.rotation.z = dip * 0.35;
    d.torso.rotation.x = dip * 0.45;
    d.armL.rotation.x = -dip * 1.1; d.armR.rotation.x = -dip * 1.1;
  } else if (k < 25) {                            // lean in, hands on the couch back either side, slow sway
    const lean = ease(seg(k, 19.5, 20.5)) * (1 - ease(seg(k, 24.3, 25)));
    d.torso.rotation.x = lean * 0.75 + roll * 0.08;
    d.armL.rotation.x = -lean * 1.9; d.armR.rotation.x = -lean * 1.9;
    d.armL.rotation.z = -lean * 0.35; d.armR.rotation.z = lean * 0.35;
    d.body.position.z = -lean * 0.15;
  } else if (k < 27.5) {                          // hip circles, hands on hips
    const a = k * 3.2;
    d.body.position.x = Math.cos(a) * 0.12; d.body.position.z = Math.sin(a) * 0.08;
    d.body.rotation.z = Math.cos(a) * 0.25; d.torso.rotation.z = -Math.cos(a) * 0.2;
    d.armL.rotation.z = -0.9; d.armR.rotation.z = 0.9; d.armL.rotation.x = -0.4; d.armR.rotation.x = -0.4;
  } else {                                        // spin, then a hand-on-hip pose
    turn = Math.PI * 2 * ease(seg(k, 27.5, 29));
    const pose = ease(seg(k, 29, 29.6));
    d.armL.rotation.z = -0.3 - pose * 0.5; d.armL.rotation.x = -pose * 0.4;
    d.armR.rotation.z = 0.3 + pose * 2.5;
    d.body.rotation.z = 0.2 * pose;
  }
  d.root.rotation.y = Math.PI + turn;   // Math.PI = facing the seat
}

function sign(text, color, w = 4) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0a12'; g.fillRect(0, 0, 512, 128);
  g.font = 'bold 64px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 24; g.fillStyle = color; g.fillText(text, 256, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: t }));
}

// Minimal collision "world" for an interior: several rooms (bounds) + solid boxes.
class Room {
  constructor(rooms, boxes) { this.rooms = rooms; this.boxes = boxes; this.cur = rooms[0]; }
  collideCircle(p, r) {
    for (const c of this.boxes) {
      const qx = Math.max(c.x0, Math.min(p.x, c.x1)), qz = Math.max(c.z0, Math.min(p.z, c.z1)), ex = p.x - qx, ez = p.z - qz, d2 = ex * ex + ez * ez;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = qx + (ex / d) * r; p.z = qz + (ez / d) * r; }
      else p.z = c.z1 + r;
    }
  }
  clampToLand(p) { const b = this.cur; p.x = Math.max(b.x0 + 0.5, Math.min(b.x1 - 0.5, p.x)); p.z = Math.max(b.z0 + 0.5, Math.min(b.z1 - 0.5, p.z)); }
  pointBlocked(x, y, z) {
    const b = this.cur;
    if (y < 0.1 || y > b.h - 0.2 || x < b.x0 + 0.2 || x > b.x1 - 0.2 || z < b.z0 + 0.2 || z > b.z1 - 0.2) return true;
    for (const c of this.boxes) if (y < c.h && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return true;
    return false;
  }
  raycast() { return 999; }
}

export class Clubs {
  constructor(G) { this.G = G; this.active = null; this.built = {}; this.t = 0; }

  _shell(scene, b, wall, floor) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, b.h, b.z1 - b.z0), new THREE.MeshLambertMaterial({ color: wall, side: THREE.BackSide }));
    m.position.set((b.x0 + b.x1) / 2, b.h / 2, (b.z0 + b.z1) / 2); scene.add(m);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: floor }));
    f.position.set((b.x0 + b.x1) / 2, 0.01, (b.z0 + b.z1) / 2); scene.add(f);
  }
  _solid(scene, boxes, x0, x1, z0, z1, h, color) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), new THREE.MeshLambertMaterial({ color }));
    m.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2); scene.add(m);
    boxes.push({ x0, x1, z0, z1, h });
  }

  // ---- Velvet Room look: dark plum walls, glossy tiles, velvet curtains, lit stage with poles,
  // back-lit bar with bottles, couches with candle tables, neon trim and a gold VIP room. ----
  _velvetDecor(scene, boxes, main, vip) {
    const canvasTex = (w, h, draw, rep) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
      return t;
    };
    const floorTex = canvasTex(128, 128, (g) => {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#1a0c14' : '#2b1220'; g.fillRect(i * 64, j * 64, 64, 64); }
      g.strokeStyle = '#4a2236'; g.lineWidth = 2; g.strokeRect(0, 0, 128, 128); g.strokeRect(0, 0, 64, 64); g.strokeRect(64, 64, 64, 64);
    }, [13, 10]);
    const wallTex = canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = '#2a0f22'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 32) { g.fillStyle = 'rgba(255,120,200,0.05)'; g.fillRect(x, 0, 14, h); }
      g.fillStyle = '#140810'; g.fillRect(0, h * 0.62, w, h * 0.38);                  // dark wainscot
      g.fillStyle = '#c9a227'; g.fillRect(0, h * 0.62, w, 3);                         // brass rail
    }, [8, 1]);
    const curtainTex = canvasTex(256, 64, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 32, 0);
      gr.addColorStop(0, '#3a0010'); gr.addColorStop(0.5, '#9a0f2e'); gr.addColorStop(1, '#3a0010');
      g.fillStyle = gr; for (let x = 0; x < w; x += 32) { g.save(); g.translate(x, 0); g.fillRect(0, 0, 32, h); g.restore(); }
    }, [3, 1]);
    const L = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0, ...o });
    const glow = c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
    const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
    const solid = (x0, x1, z0, z1, h, mat) => { add(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), mat, (x0 + x1) / 2, h / 2, (z0 + z1) / 2); boxes.push({ x0, x1, z0, z1, h }); };
    const neon = (x0, z0, x1, z1, y, c) => { const len = Math.hypot(x1 - x0, z1 - z0); const m = add(new THREE.BoxGeometry(0.06, 0.06, len), glow(c), (x0 + x1) / 2, y, (z0 + z1) / 2); m.rotation.y = Math.atan2(x1 - x0, z1 - z0); };
    const room = (b, wallMat, trim) => {
      const W = b.x1 - b.x0, D = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      add(new THREE.BoxGeometry(W, b.h, D), wallMat, cx, b.h / 2, cz).material.side = THREE.BackSide;
      add(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), L(0xffffff, { map: floorTex, roughness: 0.18, metalness: 0.2 }), cx, 0.01, cz);
      add(new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2), L(0x0a0508, { roughness: 1 }), cx, b.h - 0.01, cz);
      neon(b.x0 + 0.05, b.z0 + 0.05, b.x1 - 0.05, b.z0 + 0.05, b.h - 0.15, trim); neon(b.x0 + 0.05, b.z1 - 0.05, b.x1 - 0.05, b.z1 - 0.05, b.h - 0.15, trim);
      neon(b.x0 + 0.05, b.z0 + 0.05, b.x0 + 0.05, b.z1 - 0.05, b.h - 0.15, trim); neon(b.x1 - 0.05, b.z0 + 0.05, b.x1 - 0.05, b.z1 - 0.05, b.h - 0.15, trim);
    };
    const wallMat = L(0xffffff, { map: wallTex, roughness: 0.85 });
    room(main, wallMat, 0xff3a8a);
    room(vip, wallMat, 0xffc83a);

    // stage + runway: glossy black, pink LED edges, velvet curtain behind, two chrome poles, spotlights
    const stageMat = L(0x111014, { roughness: 0.15, metalness: 0.4 });
    solid(-5, 5, -10, -5, 0.6, stageMat);
    solid(-1, 1, -5, -3, 0.6, stageMat);
    neon(-5, -4.98, -1, -4.98, 0.6, 0xff3a8a); neon(1, -4.98, 5, -4.98, 0.6, 0xff3a8a);
    neon(-1, -3, 1, -3, 0.6, 0xff3a8a); neon(-1.02, -5, -1.02, -3, 0.6, 0xff3a8a); neon(1.02, -5, 1.02, -3, 0.6, 0xff3a8a);
    add(new THREE.PlaneGeometry(10, 4.4), L(0xffffff, { map: curtainTex, roughness: 0.9 }), 0, 2.8, -9.95);
    const chrome = L(0xdddddd, { roughness: 0.15, metalness: 0.9 });
    for (const x of [-3.7, 3.7, 0]) add(new THREE.CylinderGeometry(0.04, 0.04, 4.4, 10), chrome, x, 0.6 + 2.2, x === 0 ? -3.6 : -7.5);
    for (const x of [-3, 3]) {
      const sp = new THREE.SpotLight(0xffd0e8, 160, 12, 0.42, 0.5, 1.2); sp.position.set(x * 0.6, 4.9, -3.5); sp.target.position.set(x, 0.6, -7.5);
      scene.add(sp, sp.target);
      const cone = add(new THREE.ConeGeometry(1.4, 4.3, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc0e0, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), 0, 0, 0);
      cone.position.set((x * 0.6 + x) / 2, 2.75, (-3.5 - 7.5) / 2); cone.lookAt(x, 0.6, -7.5); cone.rotateX(-Math.PI / 2);
    }

    // bar: dark wood with brass top, pink under-glow, back-bar shelves of lit bottles, stools
    solid(10, 13, -4, 6, 1.1, L(0x3a1d12, { roughness: 0.5 }));
    add(new THREE.BoxGeometry(3.2, 0.06, 10.2), L(0xc9a227, { roughness: 0.25, metalness: 0.8 }), 11.5, 1.13, 1);
    neon(9.98, -4, 9.98, 6, 0.15, 0xff3a8a);
    for (let s = 0; s < 3; s++) {
      add(new THREE.BoxGeometry(0.4, 0.04, 9), L(0x1a0a0a), 12.75, 1.6 + s * 0.6, 1);
      neon(12.55, -3.5, 12.55, 5.5, 1.63 + s * 0.6, 0xffb060);
      for (let i = 0; i < 14; i++) add(new THREE.CylinderGeometry(0.05, 0.06, 0.32, 6), glow([0x3aff9a, 0xffb040, 0xff4060, 0x60b0ff, 0xf0f0f0][(i + s) % 5]), 12.75, 1.78 + s * 0.6, -3.2 + i * 0.62);
    }
    for (let z = -3; z <= 5; z += 1.6) {
      add(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 8), chrome, 9.3, 0.38, z);
      add(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 14), L(0x7a0a24, { roughness: 0.7 }), 9.3, 0.78, z);
    }

    // couches (seat + backrest in red velvet) with small tables and candles
    const velvetMat = L(0x8a0f2e, { roughness: 0.95 }), tableMat = L(0x111111, { roughness: 0.2, metalness: 0.5 });
    for (const x of [-8, -3, 3, 8]) {
      solid(x - 1, x + 1, 1, 2.5, 0.45, velvetMat);
      add(new THREE.BoxGeometry(2, 0.6, 0.25), velvetMat, x, 0.75, 2.4);
      add(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 16), tableMat, x, 0.55, 0.2);
      add(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), tableMat, x, 0.27, 0.2);
      add(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 8), glow(0xffb040), x, 0.63, 0.2);
    }
    // wall sconces along the side walls
    for (const z of [-6, 0, 6]) for (const x of [-12.95, 12.95]) if (!(x > 0 && z > -4.5)) add(new THREE.BoxGeometry(0.06, 0.5, 0.25), glow(0xffa860), x, 2.6, z);

    // ---- VIP lounge (x 30..58, z -12..12): central round stage, end stage, private booths, hot tub, bar ----
    const goldMat = L(0xc9a227, { roughness: 0.25, metalness: 0.8 }), curtainMat = L(0xffffff, { map: curtainTex, roughness: 0.9, side: THREE.DoubleSide });
    const spot = (x, y, z, tx, tz, ty = 0.5, c = 0xffd8e8, a = 0.45) => {
      const sp = new THREE.SpotLight(c, 170, 12, a, 0.5, 1.2); sp.position.set(x, y, z); sp.target.position.set(tx, ty, tz); scene.add(sp, sp.target);
    };
    // central round stage with gold rim, two poles and a halo of light
    add(new THREE.CylinderGeometry(2.6, 2.7, 0.5, 40), stageMat, 44, 0.25, 0); boxes.push({ x0: 41.8, x1: 46.2, z0: -2.2, z1: 2.2, h: 0.5 });
    const rim = add(new THREE.TorusGeometry(2.65, 0.05, 6, 60), glow(0xffc83a), 44, 0.5, 0); rim.rotation.x = Math.PI / 2;
    const halo = add(new THREE.TorusGeometry(2.4, 0.05, 6, 60), glow(0xff3a8a), 44, 4.9, 0); halo.rotation.x = Math.PI / 2;
    for (const z of [-1.2, 1.2]) add(new THREE.CylinderGeometry(0.04, 0.04, 4.4, 10), chrome, 44, 0.5 + 2.2, z);
    spot(44, 4.9, 4, 44, 0); spot(44, 4.9, -4, 44, 0, 0.5, 0xffe8c0);
    // end stage on the far wall with its own curtain and footlights
    solid(54.5, 58, -4.5, 4.5, 0.6, stageMat);
    add(new THREE.PlaneGeometry(9, 4.3), curtainMat, 57.95, 2.75, 0, -Math.PI / 2);
    for (let z = -4; z <= 4; z += 1) add(new THREE.SphereGeometry(0.07, 8, 6), glow(0xffe0a0), 54.45, 0.62, z);
    neon(54.48, -4.5, 54.48, 4.5, 0.6, 0xffc83a);
    add(new THREE.CylinderGeometry(0.04, 0.04, 4.3, 10), chrome, 56, 0.6 + 2.15, 0);
    spot(50, 4.9, 0, 56, 0, 0.6);
    // four private booths along the south wall: U-shaped velvet couch, curtain side panels, table with champagne
    for (const bx of [34, 40, 46, 52]) {
      solid(bx - 2, bx + 2, -12, -11.2, 1.1, velvetMat);                                   // back
      solid(bx - 2, bx - 1.4, -11.2, -9, 0.5, velvetMat); solid(bx + 1.4, bx + 2, -11.2, -9, 0.5, velvetMat); // sides
      solid(bx - 1.4, bx + 1.4, -11.2, -10.4, 0.45, velvetMat);                            // seat
      for (const s of [-1, 1]) add(new THREE.PlaneGeometry(1.4, 4.2), curtainMat, bx + s * 2.05, 2.5, -9.7, Math.PI / 2);
      add(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 16), tableMat, bx, 0.5, -9.4);
      add(new THREE.CylinderGeometry(0.05, 0.05, 0.48, 8), tableMat, bx, 0.24, -9.4);
      add(new THREE.CylinderGeometry(0.15, 0.12, 0.26, 12), chrome, bx, 0.66, -9.4);
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 6), glow(0x3aff9a), bx + 0.05, 0.82, -9.4);
      add(new THREE.BoxGeometry(3.6, 0.05, 0.05), glow(0xff3a8a), bx, 4.6, -11.95);
    }
    // hot tub with glowing water near the entrance side
    add(new THREE.CylinderGeometry(2, 2.1, 0.7, 32), L(0xe8e0d8, { roughness: 0.3 }), 35, 0.35, 1); boxes.push({ x0: 33.2, x1: 36.8, z0: -0.8, z1: 2.8, h: 0.7 });
    add(new THREE.CylinderGeometry(1.8, 1.8, 0.05, 32), new THREE.MeshBasicMaterial({ color: 0x3ac8ff, toneMapped: false, transparent: true, opacity: 0.85 }), 35, 0.62, 1);
    const tubLight = new THREE.PointLight(0x3ac8ff, 25, 8, 1.5); tubLight.position.set(35, 1, 1); scene.add(tubLight);
    // bar along the north wall with bottle shelves
    solid(39, 51, 10.4, 12, 1.1, L(0x2a1410, { roughness: 0.5 }));
    add(new THREE.BoxGeometry(12.2, 0.06, 1.8), goldMat, 45, 1.13, 11.2);
    neon(39, 10.38, 51, 10.38, 0.15, 0xffc83a);
    for (let i = 0; i < 18; i++) add(new THREE.CylinderGeometry(0.05, 0.06, 0.32, 6), glow([0x3aff9a, 0xffb040, 0xff4060, 0x60b0ff][i % 4]), 39.5 + i * 0.65, 1.75, 11.85);
    // lounge sofas facing the round stage
    for (const [x, z, ry] of [[38, 6, 0], [50, 6, 0], [38, -5.5, Math.PI], [50, -5.5, Math.PI]]) {
      solid(x - 1.6, x + 1.6, z - 0.5, z + 0.5, 0.45, velvetMat);
      add(new THREE.BoxGeometry(3.2, 0.6, 0.25), velvetMat, x, 0.75, z + (ry ? -0.5 : 0.5));
    }
    // gold pillars and a mirror wall section to make the room feel bigger
    for (const [x, z] of [[38, -9], [50, -9], [38, 9], [50, 9]]) add(new THREE.CylinderGeometry(0.25, 0.25, 5, 16), goldMat, x, 2.5, z);
    add(new THREE.PlaneGeometry(6, 3), L(0xb0b8c8, { roughness: 0.05, metalness: 1 }), 30.05, 2.5, -5, Math.PI / 2);
  }

  _mirrorBall(scene, x, y, z) {
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.6, flatShading: true, emissive: 0x9a8aa0 }));
    ball.position.set(x, y, z); scene.add(ball);
    return ball;
  }

  _build(type) {
    const G = this.G, E = G.economy, scene = new THREE.Scene(), boxes = [], spots = [], dancers = [], lights = [];
    scene.background = new THREE.Color(0x000000);
    const velvet = type !== 'night';
    scene.add(new THREE.AmbientLight(0xffffff, velvet ? 0.45 : 1.1), new THREE.HemisphereLight(0xffd6f0, 0x402040, velvet ? 0.5 : 0.8));
    const addLight = (c, x, z, y = 4.5, base = 70) => { const l = new THREE.PointLight(c, base, 32, 1.4); l.position.set(x, y, z); scene.add(l); lights.push({ l, x, z, base }); };
    let rooms, tiles = null, entry, style;

    if (type === 'night') {
      style = 'night';
      const main = { x0: -15, x1: 15, z0: -12, z1: 12, h: 6 }; rooms = [main];
      this._shell(scene, main, 0x3a2a5a, 0x2a2238);
      this._solid(scene, boxes, -3, 3, -12, -9.5, 1.2, 0x333344);             // DJ booth
      this._solid(scene, boxes, 12, 15, -8, 8, 1.1, 0x4a2a1a);                 // bar
      const s = sign('NEON MIRAGE', '#ff3fd0', 8); s.position.set(0, 4.2, -11.9); scene.add(s);
      tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.05, 1.9), new THREE.MeshBasicMaterial({ color: 0xffffff }), 64);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < 64; i++) { m4.makeTranslation(-7 + (i % 8) * 2, 0.03, -8 + Math.floor(i / 8) * 2); tiles.setMatrixAt(i, m4); tiles.setColorAt(i, new THREE.Color(0x000000)); }
      scene.add(tiles);
      for (let i = 0; i < 12; i++) { const d = makeDancer(false); d.root.position.set(-6 + Math.random() * 12, 0, -7 + Math.random() * 12); d.root.rotation.y = Math.random() * 6; scene.add(d.root); dancers.push([d, 'club']); }
      for (const [c, x, z] of [[0xff2fd0, -8, -6], [0x2fd0ff, 8, -6], [0x7d2fff, -8, 6], [0xffb02f, 8, 6]]) addLight(c, x, z);
      spots.push({ x: 0, z: 10.5, r: 1.6, name: 'Exit', act: () => this.exit() },
        { x: 11, z: 0, r: 1.6, name: 'Bar – free drink (+25 health)', act: () => this._drink() });
      entry = { x: 0, z: 9, h: Math.PI };
    } else {
      style = 'velvet';
      const main = { x0: -13, x1: 13, z0: -10, z1: 10, h: 5 }, vip = { x0: 30, x1: 58, z0: -12, z1: 12, h: 5 };
      rooms = [main, vip];
      this._velvetDecor(scene, boxes, main, vip);
      const s = sign('THE VELVET ROOM', '#ff4d6d', 8); s.position.set(0, 4.25, -9.9); scene.add(s);
      const v = sign('VIP · 18+', '#ffd700', 3); v.position.set(-12.9, 2.6, -7); v.rotation.y = Math.PI / 2; scene.add(v);
      // make the VIP door impossible to miss: glowing gold doorway and a floor ring in front of it
      const gold = new THREE.MeshBasicMaterial({ color: 0xffd23a, toneMapped: false });
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.4), new THREE.MeshBasicMaterial({ color: 0x2a0010, toneMapped: false }));
      door.position.set(-12.95, 1.2, -7); door.rotation.y = Math.PI / 2; scene.add(door);
      for (const [w, h, y, z] of [[0.15, 2.6, 1.3, -7.9], [0.15, 2.6, 1.3, -6.1], [1.95, 0.15, 2.55, -7]]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, w === 0.15 ? 0.15 : w), gold); bar.position.set(-12.9, y, z); scene.add(bar);
      }
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.5, 32).rotateX(-Math.PI / 2), gold);
      ring.position.set(-11.5, 0.03, -7); scene.add(ring);
      for (const x of [-3, 3]) { const d = makeDancer(true); d.root.position.set(x, 0.6, -7.5); scene.add(d.root); dancers.push([d, 'stage']); }
      // roaming dancer: now and then walks over and gives the player a short flirty dance on the house
      const roam = makeDancer(true); roam.root.position.set(-9, 0, -3); scene.add(roam.root);
      this.roamer = { d: roam, home: { x: -9, z: -3 }, state: 'idle', t: 20 + Math.random() * 25 };
      for (let i = 0; i < 6; i++) { const d = makeDancer(false); d.root.position.set(-9 + i * 3.5, 0, 4 + (i % 2) * 2); d.root.rotation.y = Math.PI; scene.add(d.root); dancers.push([d, 'club']); }
      // VIP dancers: two on the round stage, one on the end stage, one by the hot tub; guests at the bar
      for (const [x, y, z] of [[44, 0.5, -0.6], [44, 0.5, 0.6], [55.6, 0.6, -1.2], [32, 0, 4.5]]) { const d = makeDancer(true); d.root.position.set(x, y, z); d.root.rotation.y = Math.random() * 6; scene.add(d.root); dancers.push([d, 'stage']); }
      for (const x of [41, 45, 49]) { const d = makeDancer(false); d.root.position.set(x, 0, 9.6); d.root.rotation.y = 0; scene.add(d.root); dancers.push([d, 'club']); }
      const vs = sign('VIP LOUNGE', '#ffd700', 6); vs.position.set(57.9, 4.15, 0); vs.rotation.y = -Math.PI / 2; scene.add(vs);
      const vs2 = sign('VIP · 18+', '#ffd700', 4); vs2.position.set(44, 3.9, 11.9); vs2.rotation.y = Math.PI; scene.add(vs2);
      // moody coloured fill lights (they drift and pulse in update); stage spotlights are static
      for (const [c, x, z, b] of [[0xff3a8a, -8, -2, 35], [0x8a3aff, 8, -2, 35], [0xffa040, 0, 6, 25]]) addLight(c, x, z, 4.5, b);
      for (const [c, x, z, b] of [[0xff2a60, 36, -6, 30], [0xffc040, 44, 6, 28], [0xa040ff, 52, -6, 30], [0xff6aa0, 52, 6, 25]]) addLight(c, x, z, 4.4, b);
      this.mirrorBall = this._mirrorBall(scene, 0, 4.3, 0);
      spots.push({ x: 0, z: 8.5, r: 1.6, name: 'Exit', act: () => this.exit() },
        { x: 9.3, z: 1, r: 1.6, name: 'Bar – free drink (+25 health)', act: () => this._drink() },
        { x: -11.5, z: -7, r: 1.8, name: 'VIP lounge (18+)', act: () => this._vipDoor() },
        { x: 31.5, z: 10.5, r: 1.6, name: 'Back to the main room', act: () => this._tp(rooms[0], -10.5, -7, Math.PI / 2) },
        { x: 45, z: 9.6, r: 2, name: 'VIP bar – free champagne', act: () => { G.player.health = G.player.maxHealth; G.ui.toast('Champagne on the house. 🍾 Full health', 2); } },
        { x: 34, z: -8.6, r: 1.4, name: 'Booth 1 – order champagne (free)', act: () => { G.ui.toast('Bottle service is on its way. 🍾', 2); } },
        ...[40, 46, 52].map((bx, i) => ({ x: bx, z: -8.6, r: 1.4, name: bx === 52 ? 'Booth 4 – VIP experience, two dancers (free)' : `Booth ${i + 2} – private dance (free)`, act: () => this._privateDance(bx, bx === 52) })),
        { x: 35, z: 3.6, r: 1.4, name: 'Hot tub – relax (refills stamina)', act: () => { G.player.stamina = 100; G.ui.toast('Bubbles, music, neon. Stamina refilled.', 2); } });
      entry = { x: 0, z: 7, h: Math.PI };
    }
    return { scene, room: new Room(rooms, boxes), rooms, spots, dancers, lights, tiles, entry, style };
  }

  enter(place) {
    const G = this.G, E = G.economy;
    const owner = !!E.owned[place.id];
    const go = () => {
      const c = this.built[place.club] || (this.built[place.club] = this._build(place.club));
      this.active = c; this.place = place;
      c.room.cur = c.rooms[0];
      c.scene.add(G.player.group);
      G.player.pos.set(c.entry.x, 0, c.entry.z); G.player.facing = c.entry.h; G.player.vel.set(0, 0, 0);
      G.rig.yaw = c.entry.h + Math.PI; G.rig.first = true;
      G.audio.startMusic(c.style);
      G.ui.toast(place.club === 'velvet' ? 'The Velvet Room – the 18+ VIP lounge is the gold door at the back left' : `${place.name} – the 18+ VIP lounge is at The Velvet Room (purple marker on the map)`, 5);
    };
    if (owner) go();
    else go(); // entry is free for now
  }

  exit() {
    const G = this.G, p = this.place;
    G.scene.add(G.player.group);
    G.player.pos.set(p.x, 0, p.z); G.rig.first = true;
    G.audio.stopMusic();
    this.active = null;
  }

  near(pos) { return this.active?.spots.find(s => Math.hypot(pos.x - s.x, pos.z - s.z) < s.r) || null; }

  _tp(room, x, z, h) {
    const G = this.G;
    this.active.room.cur = room;
    G.player.pos.set(x, 0, z); G.player.facing = h; G.rig.yaw = h + Math.PI; G.rig.first = true;
  }
  _drink() { const G = this.G; { G.player.health = Math.min(G.player.maxHealth, G.player.health + 25); G.ui.toast('Cheers! +25 health', 1.5); } }
  _vipDoor() {
    const G = this.G, E = G.economy;
    const enterVip = () => {
      const owner = !!E.owned[this.place.id];
      const go = () => this._tp(this.active.rooms[1], 32.5, 8.5, -Math.PI / 2);
      if (owner) { G.ui.toast('Welcome back, boss.', 1.5); go(); }
      else go(); // VIP entry is free for now
    };
    if (E.ageOK) enterVip();
    else G.menus.confirm('The VIP lounge is an 18+ area. Confirm that you are 18 or older to enter.', () => { E.ageOK = true; G.save(); enterVip(); }, '18+ Age Check');
  }
  // Private dance in a VIP booth, shown as a scene: the player sits on the booth couch, the room dims,
  // a slow track plays, and a dancer performs a choreographed routine (fully clothed, no contact) while the
  // camera slowly pushes in. duo = the longer "VIP experience" where a second dancer joins for the finale.
  _privateDance(bx = 46, duo = false) {
    const G = this.G, c = this.active;
    if (this.pd || !c) return;
    const mk = () => { const d = makeDancer(true); c.scene.add(d.root); return d; };
    // fresh dancers each time so outfits vary
    for (const d of this.pdDancers || []) c.scene.remove(d.root);
    this.pdDancers = duo ? [mk(), mk()] : [mk()];
    if (!this.pdLight) { this.pdLight = new THREE.PointLight(0xff9ac8, 30, 7, 1.3); c.scene.add(this.pdLight); }
    this.pdLight.position.set(bx, 3.2, -9.3); this.pdLight.visible = true;
    this.pdAmb = c.scene.children.filter(o => o.isAmbientLight || o.isHemisphereLight).map(l => [l, l.intensity]);
    const total = duo ? 38 : 30;
    this.pd = { t: 0, bx, total, duo, seat: { x: bx, z: -10.75 }, line: 0 };
    this.pd.lines = duo
      ? [[0.5, 'The lights drop. Someone steps through the curtain…'], [5, '"Eyes on me. Hands on the couch." 😉'], [11, '"Like what you see?" she whispers over her shoulder.'],
        [16, 'She takes it slow… really slow. 🔥'], [24, 'A second dancer slips in: "Room for one more?" 💋'], [30, 'Two of them, perfectly in sync. You forget to breathe.'], [36, '"VIP treatment. Don\'t tell the others."']]
      : [[0.5, 'The lights drop. Someone steps through the curtain…'], [5, '"Sit back, relax. Rules are rules — hands to yourself." 😉'], [11, '"Like what you see?" she whispers over her shoulder.'],
        [16, 'She takes it slow… really slow. 🔥'], [21, '"You\'re blushing," she laughs, leaning in close. 💋'], [28, '"Same time next week, VIP?"']];
    G.audio.startMusic('sultry');
    G.cinematic = cam => {
      const s = this.pd, k = s ? s.t : total, f = ease(Math.min(1, k / total));
      const a = 0.9 - f * 1.8, r = 3.4 - f * 1.5;
      cam.position.set(bx + Math.sin(a) * r, 2.25 - f * 0.6 + Math.sin(k * 0.3) * 0.08, -10.3 + Math.cos(a) * r);
      cam.lookAt(bx, 1.0, -10.1);
    };
  }
  _pdUpdate(dt) {
    const G = this.G, s = this.pd, P = G.player, [d1, d2] = this.pdDancers;
    s.t += dt;
    const k = s.t, bx = s.bx;
    P.pos.set(s.seat.x, 0, s.seat.z); P.facing = 0; P.vel.set(0, 0, 0);
    P.group.position.set(s.seat.x, -0.35, s.seat.z); P.group.rotation.y = 0;
    while (s.line < s.lines.length && k >= s.lines[s.line][0]) G.ui.toast(s.lines[s.line++][1], 4.5);
    // dim the room around the booth (eases in and back out)
    this.dimMul = 1 - 0.7 * ease(Math.min(1, k / 1.5)) * (1 - ease(seg(k, s.total - 1, s.total)));
    for (const [l, i0] of this.pdAmb) l.intensity = i0 * this.dimMul;
    // main dancer: walks in from the curtain side, then the routine; in duo mode she loops the middle part
    let k1 = k;
    if (s.duo) k1 = k < 25 ? k : k < s.total - 2.5 ? 19.5 + ((k - 25) % 8) : 27.5 + (k - (s.total - 2.5));
    const walk1 = ease(Math.min(1, k1 / 3.2));
    const x1 = s.duo ? bx + 0.55 * ease(seg(k, 24, 26)) : bx;
    d1.root.position.set(bx + 1.9 + (x1 - bx - 1.9) * walk1, 0, -9.85);
    animPrivate(d1, k1);
    if (d2) {
      d2.root.visible = k >= 24;
      if (k >= 24) {
        const k2r = k - 24, k2 = k2r < 11.5 ? k2r : 27.5 + (k2r - 11.5);
        const walk2 = ease(Math.min(1, k2 / 3.2));
        d2.root.position.set(bx - 1.9 + 1.35 * walk2, 0, -9.85);
        animPrivate(d2, k2);
        if (k2 < 3.5) d2.root.rotation.y = Math.PI + Math.PI / 2 * (1 - ease(seg(k2, 2.6, 3.5))); // enters from the other side
      }
    }
    const skip = k > 1 && (G.input.pressed('enter') || G.input.pressed('interact'));
    if (k >= s.total || skip) {
      this.pd = null; G.cinematic = null; this.dimMul = 1;
      for (const [l, i0] of this.pdAmb) l.intensity = i0;
      for (const d of this.pdDancers) d.root.visible = false;
      this.pdLight.visible = false;
      G.audio.startMusic('velvet');
      P.pos.set(bx, 0, -8.6); P.facing = 0; G.rig.yaw = Math.PI; G.rig.first = true;
      G.input.pressedSet.delete('enter'); G.input.pressedSet.delete('interact');
      G.ui.toast(s.duo ? 'They blow you a kiss and disappear behind the curtain.' : 'She blows you a kiss and slips back through the curtain.', 3);
    }
  }
  _roam(dt, c) {
    const R = this.roamer, d = R.d, P = this.G.player.pos, inMain = c.room.cur === c.rooms[0];
    const walkTo = (x, z, stop) => {
      const dx = x - d.root.position.x, dz = z - d.root.position.z, l = Math.hypot(dx, dz);
      d.root.rotation.y = Math.atan2(dx, dz);
      if (l < stop) return true;
      d.root.position.x += (dx / l) * 1.6 * dt; d.root.position.z += (dz / l) * 1.6 * dt;
      d.legL.rotation.x = Math.sin(this.t * 7) * 0.4; d.legR.rotation.x = -d.legL.rotation.x;
      return false;
    };
    R.t -= dt;
    if (R.state === 'idle') { animDancer(d, this.t, 'stage'); if (R.t <= 0 && inMain) R.state = 'approach'; }
    else if (R.state === 'approach') {
      if (!inMain) { R.state = 'return'; return; }
      if (walkTo(P.x, P.z, 1.1)) {
        R.state = 'tease'; R.t = 9;
        const lines = ['She catches your eye, bites her lip… "This one\'s on the house, handsome." 😉', 'She leans in close: "You look like you need a little attention." 💋', '"Don\'t move," she whispers, and starts to dance just for you. 🔥'];
        this.G.ui.toast(lines[(Math.random() * lines.length) | 0], 4);
      }
    } else if (R.state === 'tease') {
      animDancer(d, this.t, 'tease');
      const face = Math.atan2(P.x - d.root.position.x, P.z - d.root.position.z);
      // mostly facing you, with a slow turn-around every few seconds
      d.root.rotation.y = face + (Math.sin(this.t * 0.7) > 0.6 ? Math.PI * (Math.sin(this.t * 0.7) - 0.6) / 0.4 : 0);
      if (R.t <= 0 || Math.hypot(P.x - d.root.position.x, P.z - d.root.position.z) > 4) { R.state = 'return'; }
    } else if (walkTo(R.home.x, R.home.z, 0.3)) { R.state = 'idle'; R.t = 45 + Math.random() * 45; }
  }

  update(dt) {
    const c = this.active;
    if (!c) return;
    this.t += dt;
    for (const [d, style] of c.dancers) animDancer(d, this.t, style);
    if (this.pd) this._pdUpdate(dt);
    if (c.style === 'velvet' && this.roamer) this._roam(dt, c);
    c.lights.forEach((o, i) => { o.l.position.x = o.x + Math.sin(this.t * 1.3 + i) * 3; o.l.position.z = o.z + Math.cos(this.t * 1.1 + i) * 3; o.l.intensity = o.base * (this.dimMul ?? 1) * (1 + Math.sin(this.t * 4 + i * 2) * 0.35); });
    if (c.style === 'velvet' && this.mirrorBall) this.mirrorBall.rotation.y += dt * 0.6;
    if (c.tiles && Math.floor(this.t * 4) !== this._beat) {
      this._beat = Math.floor(this.t * 4);
      const col = new THREE.Color();
      for (let i = 0; i < 64; i++) c.tiles.setColorAt(i, col.setHSL(Math.random(), 1, Math.random() < 0.5 ? 0.5 : 0.08));
      c.tiles.instanceColor.needsUpdate = true;
    }
  }
}
