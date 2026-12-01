// Club interiors (separate scenes): Neon Mirage nightclub and The Velvet Room, whose back room is an
// age-gated 18+ VIP lounge (R-rated, non-explicit: skimpy outfits, suggestive dancing, fade-to-black).
import * as THREE from 'three';
import { fmt } from './menus.js';

const SKIN = [0xf1c9a5, 0xd9a37a, 0xa86b45, 0x6b4228];
const pick = a => a[(Math.random() * a.length) | 0];

// Low-poly dancer with pivots for animation. revealing = two-piece outfit with bare arms/legs/midriff + heels.
function makeDancer(revealing) {
  const root = new THREE.Group(), body = new THREE.Group(), torso = new THREE.Group();
  root.add(body); body.position.y = 0.88; body.add(torso);
  const M = c => new THREE.MeshLambertMaterial({ color: c });
  const skin = M(pick(SKIN)), outfit = M(revealing ? pick([0xd4145a, 0x111111, 0xc9a227, 0x7b2cbf, 0xe0e0e0]) : pick([0xc0392b, 0x2980b9, 0x27ae60, 0xf39c12, 0x8e44ad, 0xecf0f1]));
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
    if (leg) { box(0.17, 0.82, 0.19, revealing ? skin : pants, 0, -0.41, 0, pv); box(0.16, 0.12, 0.26, revealing ? outfit : M(0x151515), 0, -0.84, 0.04, pv); }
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

  _build(type) {
    const G = this.G, E = G.economy, scene = new THREE.Scene(), boxes = [], spots = [], dancers = [], lights = [];
    scene.background = new THREE.Color(0x000000);
    scene.add(new THREE.AmbientLight(0xffffff, 1.1), new THREE.HemisphereLight(0xffd6f0, 0x402040, 0.8));
    const addLight = (c, x, z, y = 4.5) => { const l = new THREE.PointLight(c, 80, 32, 1.4); l.position.set(x, y, z); scene.add(l); lights.push({ l, x, z }); };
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
      const main = { x0: -13, x1: 13, z0: -10, z1: 10, h: 5 }, vip = { x0: 30, x1: 44, z0: -7, z1: 7, h: 4 };
      rooms = [main, vip];
      this._shell(scene, main, 0x5a1a30, 0x3a1a22);
      this._shell(scene, vip, 0x4a1030, 0x30101c);
      this._solid(scene, boxes, -5, 5, -10, -5, 0.6, 0x3a0a1a);               // stage
      this._solid(scene, boxes, 10, 13, -4, 6, 1.1, 0x4a2a1a);                 // bar
      for (const x of [-8, -3, 3, 8]) this._solid(scene, boxes, x - 1, x + 1, 1, 2.5, 0.8, 0x5a1020);   // seating
      const s = sign('THE VELVET ROOM', '#ff4d6d', 8); s.position.set(0, 3.8, -9.9); scene.add(s);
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
      // VIP lounge: booths + round stage
      this._solid(scene, boxes, 30, 32, -6, 6, 0.9, 0x5a1020);
      this._solid(scene, boxes, 42, 44, -6, 6, 0.9, 0x5a1020);
      this._solid(scene, boxes, 35.5, 38.5, -1.5, 1.5, 0.4, 0x3a0a1a);
      for (const [x, z] of [[37, 0], [31.2, -3]]) { const d = makeDancer(true); d.root.position.set(x, x > 33 ? 0.4 : 0.9, z); scene.add(d.root); dancers.push([d, 'stage']); }
      const vs = sign('VIP LOUNGE', '#ffd700', 5); vs.position.set(37, 3, -6.9); scene.add(vs);
      for (const [c, x, z] of [[0xff2050, -6, -5], [0xff60a0, 6, -5], [0xa02050, 0, 5]]) addLight(c, x, z, 4);
      for (const [c, x, z] of [[0xff1040, 34, 0], [0xc02080, 40, 0]]) addLight(c, x, z, 3.5);
      spots.push({ x: 0, z: 8.5, r: 1.6, name: 'Exit', act: () => this.exit() },
        { x: 9.3, z: 1, r: 1.6, name: 'Bar – free drink (+25 health)', act: () => this._drink() },
        { x: -11.5, z: -7, r: 1.8, name: 'VIP lounge (18+)', act: () => this._vipDoor() },
        { x: 33.5, z: 5.5, r: 1.6, name: 'Back to the main room', act: () => this._tp(rooms[0], -10.5, -7, Math.PI / 2) },
        { x: 34, z: -5, r: 1.6, name: 'Order champagne (free)', act: () => { G.ui.toast('Bottle service is on its way. 🍾', 2); } },
        { x: 41, z: -4.5, r: 1.6, name: 'Private dance (free)', act: () => this._privateDance() });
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
      const go = () => this._tp(this.active.rooms[1], 33.5, 3.5, -Math.PI / 2);
      if (owner) { G.ui.toast('Welcome back, boss.', 1.5); go(); }
      else go(); // VIP entry is free for now
    };
    if (E.ageOK) enterVip();
    else G.menus.confirm('The VIP lounge is an 18+ area. Confirm that you are 18 or older to enter.', () => { E.ageOK = true; G.save(); enterVip(); }, '18+ Age Check');
  }
  _privateDance() {
    const G = this.G;
    
    const f = document.getElementById('fade');
    f.textContent = 'A private dance in a curtained booth…';
    f.classList.add('show');
    setTimeout(() => { f.classList.remove('show'); G.ui.toast('That was something.', 2); }, 3500);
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
    if (c.style === 'velvet' && this.roamer) this._roam(dt, c);
    c.lights.forEach((o, i) => { o.l.position.x = o.x + Math.sin(this.t * 1.3 + i) * 3; o.l.position.z = o.z + Math.cos(this.t * 1.1 + i) * 3; o.l.intensity = 70 + Math.sin(this.t * 4 + i * 2) * 25; });
    if (c.tiles && Math.floor(this.t * 4) !== this._beat) {
      this._beat = Math.floor(this.t * 4);
      const col = new THREE.Color();
      for (let i = 0; i < 64; i++) c.tiles.setColorAt(i, col.setHSL(Math.random(), 1, Math.random() < 0.5 ? 0.5 : 0.08));
      c.tiles.instanceColor.needsUpdate = true;
    }
  }
}
