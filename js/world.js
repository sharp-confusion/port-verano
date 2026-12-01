// Chunk-streamed procedural city. Chunk *data* (buildings, trees, colliders) is generated
// deterministically from the chunk coordinate and cached; *meshes* are built/disposed as the
// player moves. Each chunk = 1 ground plane + up to 4 building InstancedMeshes + 2 tree InstancedMeshes.
import * as THREE from 'three';
import { rng, hash2, clamp } from './utils.js';
import { BLOCK, CHUNK, CHUNK_RANGE, LAND, ROAD_END_Z, district, roadHalf, drawCity, inAirportCore, isSignalized, lightState } from './citymap.js';

const LIGHT_COL = { g: 0x22ff66, y: 0xffcc00, r: 0xff2a2a };

const PAL = {
  downtown: [0x8fa3b8, 0x6d7f94, 0xb8c4cf, 0x53606e, 0x9aa9a0, 0xc9b79c, 0x7d8fa8],
  suburbs: [0xe8d9b5, 0xd9a38f, 0xa9c4d9, 0xf2efe6, 0xc8d9a0, 0xe0b870],
  docks: [0x8a8f94, 0x9b7d5e, 0x6e7a83],
  containers: [0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12, 0x8e44ad, 0xd35400],
  beach: [0xf5d6c6, 0xbfe3e0, 0xf7e9a8, 0xffffff, 0xf3b6b1],
  desert: [0xb88a5a, 0x9e7650],
  greens: [0x3f7f35, 0x4d8f3c, 0x2f6b2f, 0x5a9a44],
};

function makeWindowTextures() {
  const W = 64, H = 256, rows = 16, cols = 4;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const wc = mk(), ec = mk(), w = wc.getContext('2d'), e = ec.getContext('2d');
  w.fillStyle = '#ffffff'; w.fillRect(0, 0, W, H);
  e.fillStyle = '#000000'; e.fillRect(0, 0, W, H);
  const r = rng(42);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const px = 5 + x * 15, py = y * 16 + 4;
    w.fillStyle = '#3e4c5c'; w.fillRect(px, py, 10, 9);
    const lit = r();
    if (lit < 0.45) { e.fillStyle = lit < 0.12 ? '#bcd8ff' : '#ffcf7a'; e.fillRect(px, py, 10, 9); }
  }
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { wall: tex(wc), emis: tex(ec) };
}

// Unit box with base at y=0; side UVs scaled by vScale (how many window rows show); roof/floor use a wall texel.
function boxGeo(vScale) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const idx = f * 4 + i;
    if (f === 2 || f === 3) uv.setXY(idx, 0.02, 0.99);
    else uv.setY(idx, uv.getY(idx) * vScale);
  }
  return g;
}

function genData(cx, cz) {
  const r = rng(hash2(cx, cz, 9001));
  const pick = a => a[(r() * a.length) | 0];
  const boxes = [], trees = [];
  const addBox = (x, z, w, d, h, c, plain = false) => boxes.push({ x, z, w, d, h, c, plain });
  const addTree = (x, z, s, type) => trees.push({ x, z, s, type, c: pick(PAL.greens) });

  for (let bx = 0; bx < 2; bx++) for (let bz = 0; bz < 2; bz++) {
    const kx = cx * 2 + bx, kz = cz * 2 + bz, X0 = kx * BLOCK, Z0 = kz * BLOCK;
    const lx0 = X0 + roadHalf(kx) + 3, lx1 = X0 + BLOCK - roadHalf(kx + 1) - 3;
    const lz0 = Z0 + roadHalf(kz) + 3, lz1 = Z0 + BLOCK - roadHalf(kz + 1) - 3;
    const W = lx1 - lx0, D = lz1 - lz0, mx = X0 + BLOCK / 2, mz = Z0 + BLOCK / 2;
    const d = district(mx, mz);

    if (d === 'downtown') {
      const cf = 1 - Math.min(1, Math.hypot(mx, mz) / 380);
      const roll = r();
      if (roll < 0.12) { // plaza with trees
        for (let i = 0; i < 6; i++) addTree(lx0 + 4 + r() * (W - 8), lz0 + 4 + r() * (D - 8), 0.9 + r() * 0.4, 'tree');
      } else if (roll < 0.4) {
        addBox(lx0 + W / 2, lz0 + D / 2, W * (0.6 + r() * 0.3), D * (0.6 + r() * 0.3), 30 + r() * (40 + 130 * cf), pick(PAL.downtown));
      } else {
        const sw = W / 2, sd = D / 2;
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
          if (r() < 0.12) continue;
          const w = sw * (0.62 + r() * 0.3), dd = sd * (0.62 + r() * 0.3);
          addBox(lx0 + sw * (i + 0.5) + (r() - 0.5) * (sw - w), lz0 + sd * (j + 0.5) + (r() - 0.5) * (sd - dd),
            w, dd, 14 + r() * (20 + 100 * cf), pick(PAL.downtown));
        }
      }
    } else if (d === 'suburbs') {
      if (r() < 0.12) { // park
        for (let i = 0; i < 12; i++) addTree(lx0 + 3 + r() * (W - 6), lz0 + 3 + r() * (D - 6), 0.8 + r() * 0.6, 'tree');
      } else {
        const cw = W / 3, cd = D / 3;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          const ccx = lx0 + cw * (i + 0.5), ccz = lz0 + cd * (j + 0.5);
          if (r() < 0.85) addBox(ccx, ccz, 8 + r() * 4, 8 + r() * 4, 4 + r() * 3, pick(PAL.suburbs));
          if (r() < 0.45) addTree(ccx + cw / 2 - 2, ccz + cd / 2 - 2, 0.7 + r() * 0.5, 'tree');
        }
      }
    } else if (d === 'docks') {
      const wd = D * 0.45;
      addBox(lx0 + W / 2, lz0 + wd / 2, W * (0.75 + r() * 0.2), wd * 0.9, 9 + r() * 5, pick(PAL.docks));
      const cols = Math.floor(W / 13);
      for (let i = 0; i < 3; i++) for (let j = 0; j < cols; j++) {
        if (r() < 0.25) continue;
        addBox(lx0 + 6.5 + j * 13, lz0 + wd + 4 + i * 4.2, 12, 2.5, 2.6 * (1 + ((r() * 3) | 0)), pick(PAL.containers), true);
      }
    } else if (d === 'beach') {
      if (Z0 < ROAD_END_Z) {
        const n = r() < 0.5 ? 1 : 2;
        for (let i = 0; i < n; i++) {
          const w = n === 1 ? W * 0.7 : W * 0.4;
          addBox(lx0 + (n === 1 ? W / 2 : W * (0.25 + i * 0.5)), lz0 + D * 0.4, w, D * (0.45 + r() * 0.2), 10 + r() * 28, pick(PAL.beach));
        }
        for (let x = lx0 + 4; x < lx1; x += 10) addTree(x, lz1 - 2, 0.9 + r() * 0.3, 'palm');
      } else {
        for (let x = X0 + 6; x < X0 + BLOCK; x += 14 + r() * 10) addTree(x, Z0 + 12 + r() * 14, 0.9 + r() * 0.4, 'palm');
        if (r() < 0.3) addBox(mx, Z0 + 40, 3, 3, 4, 0xe74c3c); // lifeguard hut
      }
    } else if (d === 'airport') {
      if (kx === -7 && kz === -1) addBox(lx0 + W / 2, lz0 + D / 2, W * 0.9, D * 0.9, 14, 0xc8ccd0); // terminal
      else if (kx === -7 && kz === 0) addBox(lx0 + W / 2, lz0 + D / 2, 7, 7, 32, 0xdfe3e6);    // control tower
      else if (kz === -4 || kz === 3) addBox(lx0 + W / 2, lz0 + D / 2, W * 0.7, D * 0.6, 12, 0x9aa3ab); // hangars
    } else { // desert
      if (r() < 0.25) addBox(lx0 + r() * W, lz0 + r() * D, 6 + r() * 4, 6 + r() * 4, 3 + r(), pick(PAL.desert));
      const n = 2 + ((r() * 4) | 0);
      for (let i = 0; i < n; i++) addTree(lx0 + r() * W, lz0 + r() * D, 0.8 + r() * 0.6, 'cactus');
      if (r() < 0.5) addBox(lx0 + r() * W, lz0 + r() * D, 2 + r() * 2, 2 + r() * 2, 1 + r(), 0x8d7a66, true);
    }
  }

  // traffic light poles on the corners of signalized intersections (2 per axis)
  const signals = [];
  for (let bx = 0; bx < 2; bx++) for (let bz = 0; bz < 2; bz++) {
    const kx = cx * 2 + bx, kz = cz * 2 + bz;
    if (!isSignalized(kx, kz)) continue;
    const x = kx * BLOCK, z = kz * BLOCK, hv = roadHalf(kx) + 1.6, hh = roadHalf(kz) + 1.6;
    signals.push({ x: x + hv, z: z + hh, kx, kz, axis: 'v' }, { x: x - hv, z: z - hh, kx, kz, axis: 'v' },
      { x: x - hv, z: z + hh, kx, kz, axis: 'h' }, { x: x + hv, z: z - hh, kx, kz, axis: 'h' });
  }

  const colliders = boxes.map(b => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2, h: b.h }));
  for (const t of trees) {
    const hw = t.type === 'cactus' ? 0.4 : 0.3;
    colliders.push({ x0: t.x - hw, x1: t.x + hw, z0: t.z - hw, z1: t.z + hw, h: 6 });
  }
  for (const s of signals) colliders.push({ x0: s.x - 0.2, x1: s.x + 0.2, z0: s.z - 0.2, z1: s.z + 0.2, h: 6 });
  return { boxes, trees, colliders, signals };
}

export class World {
  constructor(scene, renderer, q) {
    this.scene = scene; this.q = q;
    this.chunks = new Map(); this.cache = new Map();
    this.maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const { wall, emis } = makeWindowTextures();
    this.boxMat = new THREE.MeshLambertMaterial({ map: wall, emissive: 0xffffff, emissiveMap: emis, emissiveIntensity: 0 });
    this.plainMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.trunkMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.crownMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    this.geos = { tall: boxGeo(1), mid: boxGeo(0.5), low: boxGeo(0.125), plain: boxGeo(1) };
    this.trunkGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 6).translate(0, 0.5, 0);
    this.crownGeo = new THREE.IcosahedronGeometry(1, 0);
    this.groundGeo = new THREE.PlaneGeometry(CHUNK, CHUNK).rotateX(-Math.PI / 2);
    this.headGeo = new THREE.BoxGeometry(0.5, 1.3, 0.5).translate(0, 0.65, 0);
    this.headMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this._m = new THREE.Matrix4(); this._c = new THREE.Color();
  }

  key(cx, cz) { return cx + ',' + cz; }
  inRange(cx, cz) { return cx >= CHUNK_RANGE.x0 && cx <= CHUNK_RANGE.x1 && cz >= CHUNK_RANGE.z0 && cz <= CHUNK_RANGE.z1; }
  getData(cx, cz) {
    const k = this.key(cx, cz);
    let d = this.cache.get(k);
    if (!d) { d = genData(cx, cz); this.cache.set(k, d); }
    return d;
  }

  setNight(n) { this.boxMat.emissiveIntensity = n * 1.1; }

  setQuality(q) {
    this.q = q;
    for (const ch of this.chunks.values()) this._dispose(ch);
    this.chunks.clear();
    for (const m of [this.boxMat, this.plainMat, this.trunkMat, this.crownMat]) m.needsUpdate = true;
  }

  // Streams chunks around (px,pz). Builds at most `budget` chunks; returns how many are still missing.
  update(px, pz, budget = 2) {
    const ccx = Math.floor(px / CHUNK), ccz = Math.floor(pz / CHUNK), R = this.q.radius;
    for (const [k, ch] of this.chunks) {
      const dist = Math.max(Math.abs(ch.cx - ccx), Math.abs(ch.cz - ccz));
      if (dist > R + 1) { this._dispose(ch); this.chunks.delete(k); }
      else ch.trees.visible = dist <= this.q.treeLod;     // simple LOD: far chunks drop vegetation
    }
    const need = [];
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
      const cx = ccx + dx, cz = ccz + dz;
      if (this.inRange(cx, cz) && !this.chunks.has(this.key(cx, cz))) need.push({ cx, cz, d: dx * dx + dz * dz });
    }
    need.sort((a, b) => a.d - b.d);
    let built = 0;
    for (const n of need) {
      if (built >= budget) break;
      const ch = this._build(n.cx, n.cz);
      ch.trees.visible = Math.max(Math.abs(n.cx - ccx), Math.abs(n.cz - ccz)) <= this.q.treeLod;
      this.chunks.set(this.key(n.cx, n.cz), ch);
      built++;
    }
    return need.length - built;
  }

  _build(cx, cz) {
    const d = this.getData(cx, cz), x0 = cx * CHUNK, z0 = cz * CHUNK, q = this.q;
    const grp = new THREE.Group(), meshes = [];

    const S = q.tex, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d'), k = S / CHUNK;
    g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
    drawCity(g, x0, z0, x0 + CHUNK, z0 + CHUNK, { detail: true });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.maxAniso;
    const ground = new THREE.Mesh(this.groundGeo, new THREE.MeshLambertMaterial({ map: tex }));
    ground.position.set(x0 + CHUNK / 2, 0, z0 + CHUNK / 2);
    ground.receiveShadow = q.shadows;
    grp.add(ground);

    const kinds = { tall: [], mid: [], low: [], plain: [] };
    for (const b of d.boxes) kinds[b.plain ? 'plain' : b.h >= 40 ? 'tall' : b.h >= 14 ? 'mid' : 'low'].push(b);
    for (const kind in kinds) {
      const list = kinds[kind];
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(this.geos[kind], kind === 'plain' ? this.plainMat : this.boxMat, list.length);
      list.forEach((b, i) => {
        this._m.makeScale(b.w, b.h, b.d); this._m.setPosition(b.x, 0, b.z);
        mesh.setMatrixAt(i, this._m); mesh.setColorAt(i, this._c.setHex(b.c));
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = q.shadows;
      grp.add(mesh); meshes.push(mesh);
    }

    const trees = new THREE.Group();
    if (d.trees.length) {
      const n = d.trees.length;
      const trunk = new THREE.InstancedMesh(this.trunkGeo, this.trunkMat, n);
      const crown = new THREE.InstancedMesh(this.crownGeo, this.crownMat, n);
      d.trees.forEach((t, i) => {
        const s = t.type === 'palm' ? { th: 6 * t.s, tr: 0.35 * t.s, cr: 2.3 * t.s, sy: 0.4, tc: 0x8b6b4a, cc: 0x3f8f3a }
          : t.type === 'cactus' ? { th: 2.4 * t.s, tr: 0.7 * t.s, cr: 0, sy: 1, tc: 0x4c8a3c, cc: 0 }
          : { th: 2 * t.s, tr: 0.45 * t.s, cr: 1.9 * t.s, sy: 1.15, tc: 0x6b4a2f, cc: t.c };
        this._m.makeScale(s.tr, s.th, s.tr); this._m.setPosition(t.x, 0, t.z);
        trunk.setMatrixAt(i, this._m); trunk.setColorAt(i, this._c.setHex(s.tc));
        if (s.cr > 0) { this._m.makeScale(s.cr, s.cr * s.sy, s.cr); this._m.setPosition(t.x, s.th + s.cr * s.sy * 0.6, t.z); }
        else this._m.makeScale(0, 0, 0);
        crown.setMatrixAt(i, this._m); crown.setColorAt(i, this._c.setHex(s.cc || 0x000000));
      });
      for (const m of [trunk, crown]) { m.computeBoundingSphere(); m.castShadow = q.shadows; trees.add(m); meshes.push(m); }
    }
    grp.add(trees);

    let heads = null;
    if (d.signals.length) {
      const n = d.signals.length;
      const poles = new THREE.InstancedMesh(this.geos.plain, this.plainMat, n);
      heads = new THREE.InstancedMesh(this.headGeo, this.headMat, n);
      d.signals.forEach((s, i) => {
        this._m.makeScale(0.2, 5.6, 0.2); this._m.setPosition(s.x, 0, s.z);
        poles.setMatrixAt(i, this._m); poles.setColorAt(i, this._c.setHex(0x333333));
        this._m.makeTranslation(s.x, 5.6, s.z);
        heads.setMatrixAt(i, this._m); heads.setColorAt(i, this._c.setHex(0x22ff66));
      });
      heads.userData.states = new Array(n).fill('');
      for (const m of [poles, heads]) { m.computeBoundingSphere(); grp.add(m); meshes.push(m); }
    }
    this.scene.add(grp);
    return { cx, cz, grp, trees, meshes, ground, tex, heads, signals: d.signals };
  }

  // Recolor traffic light heads (only instances whose state changed).
  updateLights(t) {
    for (const ch of this.chunks.values()) {
      if (!ch.heads) continue;
      const st = ch.heads.userData.states;
      let dirty = false;
      ch.signals.forEach((s, i) => {
        const l = lightState(s.kx, s.kz, s.axis, t);
        if (st[i] !== l) { st[i] = l; ch.heads.setColorAt(i, this._c.setHex(LIGHT_COL[l])); dirty = true; }
      });
      if (dirty) ch.heads.instanceColor.needsUpdate = true;
    }
  }

  _dispose(ch) {
    this.scene.remove(ch.grp);
    ch.tex.dispose(); ch.ground.material.dispose();
    for (const m of ch.meshes) m.dispose();
  }

  // Push a vertical capsule (circle in XZ) out of building/tree boxes it overlaps below their roof.
  collideCircle(p, r) {
    const ccx = Math.floor(p.x / CHUNK), ccz = Math.floor(p.z / CHUNK);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!this.inRange(ccx + dx, ccz + dz)) continue;
      for (const c of this.getData(ccx + dx, ccz + dz).colliders) {
        if (p.y >= c.h || p.x < c.x0 - r || p.x > c.x1 + r || p.z < c.z0 - r || p.z > c.z1 + r) continue;
        const qx = clamp(p.x, c.x0, c.x1), qz = clamp(p.z, c.z0, c.z1);
        const ex = p.x - qx, ez = p.z - qz, d2 = ex * ex + ez * ez;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) { const dd = Math.sqrt(d2); p.x = qx + (ex / dd) * r; p.z = qz + (ez / dd) * r; }
        else {
          const l = p.x - c.x0, rr = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rr, t, b);
          if (m === l) p.x = c.x0 - r; else if (m === rr) p.x = c.x1 + r; else if (m === t) p.z = c.z0 - r; else p.z = c.z1 + r;
        }
      }
    }
  }

  pointBlocked(x, y, z) {
    if (y < 0) return true;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    if (!this.inRange(cx, cz)) return false;
    for (const c of this.getData(cx, cz).colliders)
      if (y < c.h + 0.3 && x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3) return true;
    return false;
  }

  // March a ray through building/tree boxes and the ground. Returns hit distance (or max).
  raycast(ox, oy, oz, dx, dy, dz, max) {
    if (dy < 0) { const tg = -oy / dy; if (tg < max) max = tg; }
    for (let t = 0.3; t < max; t += 0.5) if (this.pointBlocked(ox + dx * t, oy + dy * t, oz + dz * t)) return t;
    return max;
  }

  clampToLand(p) {
    p.x = clamp(p.x, LAND.x0 + 1, LAND.x1 - 1);
    p.z = clamp(p.z, LAND.z0 + 1, LAND.z1 - 1);
  }
}

export { inAirportCore };
