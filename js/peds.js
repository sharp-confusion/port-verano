// Pedestrians: civilians walking sidewalk routes (corner-to-corner graph), idling, reacting to violence
// (flee / call police / fight back); armed hostiles (gang, cop, SWAT, soldier) with cover-less combat AI;
// cash drops. One merged vertex-colored mesh per ped.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLOCK, roadHalf, onLand, inAirportCore, ROAD_END_Z } from './citymap.js';
import { WEAPONS } from './data.js';
import { lerpAngle } from './utils.js';

const SKIN = [0xf1c9a5, 0xd9a37a, 0xa86b45, 0x6b4228];
const SHIRT = [0xc0392b, 0x2980b9, 0x27ae60, 0xf39c12, 0xecf0f1, 0x8e44ad, 0x2c3e50, 0xe67e22, 0xf5b7b1];
const PANTS = [0x2b2b33, 0x34495e, 0x5d4a3a, 0x1f3a5f, 0x7f8c8d, 0xc8b48a];
const HAIR = [0x1a1a1a, 0x3b2a1a, 0x7a5230, 0xd8b45a, 0x999999];
const UNIFORM = { cop: [0x1f3a93, 0x101830, 0x101830], swat: [0x1a1a1a, 0x1a1a1a, 0x111111], soldier: [0x4b5320, 0x3d4420, 0x4b5320] };
const HP = { civ: 60, gang: 90, cop: 100, swat: 150, soldier: 200, own: 120 };
const ACC = { gang: 0.4, cop: 0.5, swat: 0.6, soldier: 0.7, own: 0.5 };
const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
const pick = a => a[(Math.random() * a.length) | 0];

function buildGeo() {
  const parts = [[0.22, 0.8, 0.24, -0.14, 0.44, 0, 'p'], [0.22, 0.8, 0.24, 0.14, 0.44, 0, 'p'], [0.56, 0.66, 0.3, 0, 1.2, 0, 's'],
    [0.17, 0.62, 0.2, -0.38, 1.2, 0, 's'], [0.17, 0.62, 0.2, 0.38, 1.2, 0, 's'], [0.3, 0.32, 0.3, 0, 1.71, 0, 'k'],
    [0.33, 0.1, 0.33, 0, 1.91, 0, 'h'], [0.1, 0.14, 0.42, 0.38, 0.9, 0.2, 'g']];
  const geos = [], roles = [];
  for (const [w, h, d, x, y, z, r] of parts) {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    geos.push(g);
    for (let i = 0; i < g.attributes.position.count; i++) roles.push(r);
  }
  return { geo: mergeGeometries(geos), roles };
}

const cornerPos = c => [c.kx * BLOCK + c.sx * (roadHalf(c.kx) + 1.5), c.kz * BLOCK + c.sz * (roadHalf(c.kz) + 1.5)];
function cornerOk(c) {
  if (Math.abs(c.kx) > 11 || c.kz < -11 || c.kz > 9) return false;
  const [x, z] = cornerPos(c);
  return onLand(x, z) && !inAirportCore(x, z) && z < ROAD_END_Z + 5;
}

export class Peds {
  constructor(G) {
    this.G = G; this.list = []; this.pool = []; this.pickups = []; this.pickPool = [];
    this._c = new THREE.Color(); this.spawnT = 0;
    this.cashGeo = new THREE.BoxGeometry(0.35, 0.2, 0.35);
    this.cashMat = new THREE.MeshBasicMaterial({ color: 0x3cff6a });
  }

  _make() {
    const { geo, roles } = buildGeo();
    const mesh = new THREE.Mesh(geo, MAT); mesh.castShadow = true;
    this.G.scene.add(mesh);
    return { mesh, roles, pos: new THREE.Vector3() };
  }

  _paint(p, cols) {
    const a = p.mesh.geometry.attributes.color;
    p.roles.forEach((r, i) => { this._c.setHex(cols[r]); a.setXYZ(i, this._c.r, this._c.g, this._c.b); });
    a.needsUpdate = true;
  }

  // kind: civ | gang | cop | swat | soldier | own (player's crew). o: { gang, turf, weapon, state, hostile, color }
  spawn(kind, x, z, o = {}) {
    const p = this.pool.pop() || this._make();
    const skin = pick(SKIN);
    let cols;
    if (UNIFORM[kind]) { const [s, pa, h] = UNIFORM[kind]; cols = { s, p: pa, h, k: skin, g: 0x111111 }; }
    else if (kind === 'gang' || kind === 'own') cols = { s: o.color, p: pick(PANTS), h: o.color, k: skin, g: 0x111111 };
    else { const hair = pick(HAIR); cols = { s: pick(SHIRT), p: pick(PANTS), h: hair, k: skin, g: skin }; }
    if (!o.weapon && cols.g === 0x111111) cols.g = skin;
    this._paint(p, cols);
    Object.assign(p, {
      kind, gang: o.gang || null, turf: o.turf || null, weapon: o.weapon || null, hp: HP[kind], alive: true,
      state: o.state || 'walk', t: 0, facing: Math.random() * 6.28, speed: 1.1 + Math.random() * 0.6,
      shootT: 0.8 + Math.random(), burst: 0, los: false, losT: 0, hostile: !!o.hostile, deadT: 0,
      goal: null, corner: null, threat: null, attacked: false, idleFor: 3,
      wounded: false, hitDir: null, fallDir: 0, fallFrom: null, cowerFor: 0,
    });
    if (p.bloodPool) { p.bloodPool.visible = false; this.poolFree?.push(p.bloodPool); p.bloodPool = null; }
    p.mesh.scale.y = 1;
    p.pos.set(x, 0, z);
    p.mesh.visible = true; p.mesh.rotation.set(0, p.facing, 0);
    if (p.state === 'walk') p.corner = this.nearestCorner(x, z);
    this.list.push(p);
    return p;
  }

  spawnFleeing(x, z, fx, fz) { const p = this.spawn('civ', x, z, { state: 'flee' }); p.threat = { x: fx, z: fz }; }

  nearestCorner(x, z) {
    const kx = Math.round(x / BLOCK), kz = Math.round(z / BLOCK);
    return { kx, kz, sx: x >= kx * BLOCK ? 1 : -1, sz: z >= kz * BLOCK ? 1 : -1 };
  }
  nextCorner(c) {
    if (!c) return null;
    const opts = [
      [{ ...c, sx: -c.sx }, 1], [{ ...c, sz: -c.sz }, 1],
      [{ kx: c.kx + c.sx, kz: c.kz, sx: -c.sx, sz: c.sz }, 2.5], [{ kx: c.kx, kz: c.kz + c.sz, sx: c.sx, sz: -c.sz }, 2.5],
    ].filter(([o]) => cornerOk(o));
    if (!opts.length) return null;
    let r = Math.random() * opts.reduce((s, o) => s + o[1], 0);
    for (const [o, w] of opts) { r -= w; if (r <= 0) return o; }
    return opts[0][0];
  }

  // Violence nearby → civilians flee / call the police / fight back; gangs turn hostile.
  noise(pos, r, kind, src) {
    for (const p of this.list) {
      if (!p.alive) continue;
      const d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z);
      if (d > r) continue;
      if (p.kind === 'civ') {
        if (p.state === 'flee' || p.state === 'fight' || p.state === 'call') continue;
        const roll = Math.random();
        if (src === 'player' && kind !== 'explosion' && roll < 0.1 && d < 20) { p.state = 'fight'; p.t = 0; }
        else if (roll < 0.3 && d > 8) { p.state = 'call'; p.t = 0; }
        else { p.state = 'flee'; p.threat = { x: pos.x, z: pos.z }; p.t = 0; }
      } else if (p.kind === 'gang' && src === 'player' && d < 40) { p.hostile = true; p.state = 'attack'; }
    }
  }

  damage(p, dmg, src, dx = 0, dz = 0) {
    if (!p.alive) return;
    p.hp -= dmg;
    p.hitDir = { x: dx, z: dz };
    if (p.hp <= 0) { this.kill(p, src); return; }
    if (p.hp < 35) p.wounded = true; // limps from now on
    if (src !== 'player') return;
    p.attacked = true;
    if (p.kind === 'civ') {
      if (p.state !== 'fight') { p.state = Math.random() < 0.2 ? 'fight' : 'flee'; p.threat = { x: this.G.player.pos.x, z: this.G.player.pos.z }; p.t = 0; }
    } else if (p.kind !== 'own') { p.hostile = true; p.state = 'attack'; }
  }

  kill(p, src) {
    const G = this.G;
    p.alive = false; p.state = 'dead'; p.deadT = 0; p.mesh.scale.y = 1;
    // fall away from the shot over half a second (animated in update), then a blood pool spreads
    const h = p.hitDir || { x: -Math.sin(p.facing), z: -Math.cos(p.facing) };
    p.fallDir = Math.atan2(h.x, h.z); p.fallFrom = { x: p.pos.x, z: p.pos.z };
    p.bloodPool = this._pool(p.pos.x + h.x * 0.9, p.pos.z + h.z * 0.9);
    const drop = { civ: [0.35, 5, 40], gang: [0.6, 20, 90], cop: [0.3, 10, 50], swat: [0.3, 20, 60], soldier: [0.3, 30, 80], own: [0, 0, 0] }[p.kind];
    if (Math.random() < drop[0]) this.dropCash(p.pos.x, p.pos.z, Math.round(drop[1] + Math.random() * (drop[2] - drop[1])));
    if (src === 'player') {
      G.police.crime(p.kind === 'civ' ? 25 : p.kind === 'gang' ? 6 : 50, p.pos);
      G.gangs.onKill(p);
      G.stats.kills++;
    }
    this.noise(p.pos, 30, 'death', src);
  }

  // dark red decal under a body; grows in update, released with the body
  _pool(x, z) {
    if (!this.poolGeo) {
      this.poolGeo = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
      this.poolMat = new THREE.MeshBasicMaterial({ color: 0x4a0606, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      this.poolFree = [];
    }
    const m = this.poolFree.pop() || new THREE.Mesh(this.poolGeo, this.poolMat);
    m.position.set(x, 0.03, z); m.scale.setScalar(0.05); m.visible = true;
    if (!m.parent) this.G.scene.add(m);
    return m;
  }

  dropCash(x, z, amount) {
    const m = this.pickPool.pop() || new THREE.Mesh(this.cashGeo, this.cashMat);
    m.position.set(x, 0.3, z); m.visible = true; this.G.scene.add(m);
    this.pickups.push({ mesh: m, x, z, amount, t: 0 });
  }

  los(p, tp) {
    const ox = p.pos.x, oz = p.pos.z, dx = tp.x - ox, dz = tp.z - oz, d = Math.hypot(dx, dz);
    if (d < 1) return true;
    return this.G.world.raycast(ox, 1.5, oz, dx / d, -0.2 / d, dz / d, d) >= d - 0.6;
  }

  update(dt) {
    const G = this.G, P = G.player, q = G.q;
    if ((this.spawnT -= dt) <= 0) { this.spawnT = 0.5; this._spawnAmbient(); }

    for (const p of this.list) {
      p.t += dt;
      if (!p.alive) {
        p.deadT += dt;
        if (p.deadT < 0.7) { // topple: rotate about the feet, slide a little with the hit
          const k = Math.min(1, p.deadT / 0.5), e = k * k;
          p.mesh.rotation.set(-Math.PI / 2 * e, p.fallDir + Math.PI, 0, 'YXZ');
          p.mesh.position.set(p.fallFrom.x, 0.2 * e, p.fallFrom.z);
        }
        if (p.bloodPool) p.bloodPool.scale.setScalar(Math.min(1.1, 0.05 + p.deadT * 0.12));
        continue;
      }
      // someone aiming a gun at you: civilians freeze and cower, then run (or call the police)
      if (p.kind === 'civ' && (p.state === 'walk' || p.state === 'idle') && G.game.aiming && !P.vehicle) {
        const cam = G.camera, dx = p.pos.x - cam.position.x, dz = p.pos.z - cam.position.z, d = Math.hypot(dx, dz);
        const f = this._fwd || (this._fwd = new THREE.Vector3()); cam.getWorldDirection(f);
        if (d < 25 && (dx * f.x + dz * f.z) / d > 0.97) { p.state = 'cower'; p.t = 0; p.threat = { x: P.pos.x, z: P.pos.z }; }
      }
      let mx = 0, mz = 0, sp = 0;
      const toP = () => { const dx = P.pos.x - p.pos.x, dz = P.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d, d]; };
      switch (p.state) {
        case 'walk': {
          if (!p.goal) {
            const c = this.nextCorner(p.corner);
            if (!c) { p.state = 'idle'; p.t = 0; break; }
            p.corner = c; const [x, z] = cornerPos(c); p.goal = { x, z };
          }
          const dx = p.goal.x - p.pos.x, dz = p.goal.z - p.pos.z, d = Math.hypot(dx, dz);
          if (d < 0.7) { p.goal = null; if (Math.random() < 0.08) { p.state = 'idle'; p.t = 0; p.idleFor = 2 + Math.random() * 6; } }
          else { mx = dx / d; mz = dz / d; sp = p.speed; }
          break;
        }
        case 'idle': if (p.t > p.idleFor) { p.state = 'walk'; p.goal = null; if (!p.corner) p.corner = this.nearestCorner(p.pos.x, p.pos.z); } break;
        case 'flee': {
          const dx = p.pos.x - p.threat.x, dz = p.pos.z - p.threat.z, d = Math.hypot(dx, dz) || 1;
          mx = dx / d; mz = dz / d; sp = 5.2;
          if (p.t > 9) { p.state = 'walk'; p.goal = null; p.corner = this.nearestCorner(p.pos.x, p.pos.z); }
          break;
        }
        case 'call': {
          const [dx, dz] = toP(); p.facing = Math.atan2(dx, dz);
          if (p.t > 3) { G.police.report(p.pos); p.state = 'flee'; p.threat = { x: P.pos.x, z: P.pos.z }; p.t = 0; }
          break;
        }
        case 'fight': {
          const [dx, dz, d] = toP();
          if (P.vehicle || p.t > 15 || d > 30 || G.clubs.active) { p.state = 'flee'; p.threat = { x: P.pos.x, z: P.pos.z }; p.t = 0; break; }
          if (d > 1.3) { mx = dx; mz = dz; sp = 4.6; }
          else { p.facing = Math.atan2(dx, dz); if ((p.shootT -= dt) <= 0) { p.shootT = 1; G.hurtPlayer(6); G.audio.crash(3, 0); } }
          break;
        }
        case 'attack': [mx, mz, sp] = this._attack(p, dt); break;
        case 'guard': { // own crew / idle gang: hang around their spot, turn on intruders
          if (p.t > 4) { p.t = 0; p.facing += (Math.random() - 0.5) * 2; }
          if (p.kind === 'gang' && G.gangs.shouldAttack(p)) { p.state = 'attack'; p.hostile = true; }
          break;
        }
        case 'leave': { const [dx, dz] = toP(); mx = -dx; mz = -dz; sp = 3; break; }
        case 'cower': { // crouched, facing the gun
          const [dx, dz] = toP(); p.facing = Math.atan2(dx, dz);
          if (p.t > (p.cowerFor || (p.cowerFor = 2.5 + Math.random() * 2.5))) { p.cowerFor = 0; p.state = Math.random() < 0.3 ? 'call' : 'flee'; p.threat = { x: P.pos.x, z: P.pos.z }; p.t = 0; }
          break;
        }
      }
      p.mesh.scale.y = p.state === 'cower' ? 0.62 : 1;
      if (p.wounded) sp *= 0.55;
      if (sp > 0) {
        const ox = p.pos.x, oz = p.pos.z;
        p.pos.x += mx * sp * dt; p.pos.z += mz * sp * dt;
        G.world.collideCircle(p.pos, 0.35);
        G.world.clampToLand(p.pos);
        const moved = Math.hypot(p.pos.x - ox, p.pos.z - oz);
        if (moved < sp * dt * 0.3) {
          if (p.state === 'walk') { p.goal = null; p.corner = this.nearestCorner(p.pos.x, p.pos.z); }
          else if (p.state === 'flee') p.threat = { x: p.threat.x + (Math.random() - 0.5) * 40, z: p.threat.z + (Math.random() - 0.5) * 40 };
        }
        if (p.state !== 'attack') p.facing = lerpAngle(p.facing, Math.atan2(mx, mz), 1 - Math.exp(-10 * dt));
      }
      const bob = sp > 0 ? Math.abs(Math.sin(p.t * (sp > 3 ? 12 : 7))) * 0.07 : 0;
      p.mesh.position.set(p.pos.x, bob, p.pos.z);
      p.mesh.rotation.set(0, p.facing, p.wounded && sp > 0 ? Math.sin(p.t * 6) * 0.12 : 0); // limp sway
    }

    // cleanup: far away, or dead for a while and out of view
    const fr = G.traffic.frustum, v3 = this._v || (this._v = new THREE.Vector3());
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i], d = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z);
      const gone = d > 170 || (!p.alive && p.deadT > 25 && !fr.containsPoint(v3.set(p.pos.x, 1, p.pos.z)))
        || (p.state === 'leave' && d > 50 && !fr.containsPoint(v3.set(p.pos.x, 1, p.pos.z)));
      if (gone) {
        p.mesh.visible = false; this.list.splice(i, 1); this.pool.push(p);
        if (p.bloodPool) { p.bloodPool.visible = false; this.poolFree.push(p.bloodPool); p.bloodPool = null; }
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      k.t += dt; k.mesh.rotation.y += dt * 3;
      const take = !P.vehicle && Math.hypot(P.pos.x - k.x, P.pos.z - k.z) < 1.4;
      if (take) { G.economy.add(k.amount); G.ui.toast(`+$${k.amount}`, 1); }
      if (take || k.t > 60) { k.mesh.visible = false; G.scene.remove(k.mesh); this.pickPool.push(k.mesh); this.pickups.splice(i, 1); }
    }
  }

  _attack(p, dt) {
    const G = this.G, P = G.player;
    if (p.kind !== 'gang' && p.kind !== 'own' && G.police.level === 0) { p.state = 'leave'; return [0, 0, 0]; }
    if (p.kind === 'gang' && !G.gangs.shouldAttack(p)) { p.state = 'guard'; p.hostile = false; return [0, 0, 0]; }
    if (G.clubs.active) return [0, 0, 0];
    const tp = P.vehicle ? P.vehicle.pos : P.pos, dx = tp.x - p.pos.x, dz = tp.z - p.pos.z, d = Math.hypot(dx, dz) || 1;
    if ((p.losT -= dt) <= 0) { p.losT = 0.4 + Math.random() * 0.3; p.los = d < 90 && this.los(p, tp); }
    p.facing = lerpAngle(p.facing, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
    const w = p.weapon ? WEAPONS[p.weapon] : null;
    const arrest = p.kind === 'cop' && G.police.level === 1 && G.game.time - G.combat.lastShot > 6 && !P.vehicle;
    if (!w || arrest) {
      if (d > 1.2) return [dx / d, dz / d, 4.6];
      if (arrest) G.police.arrestTick(dt);
      else if ((p.shootT -= dt) <= 0) { p.shootT = 1; G.hurtPlayer(8); }
      return [0, 0, 0];
    }
    const lo = p.kind === 'soldier' ? 10 : 6, hi = p.kind === 'soldier' ? 28 : 18;
    if (p.strafe === undefined) p.strafe = Math.random() < 0.5 ? -1 : 1;
    const ux = dx / d, uz = dz / d, sx = -uz * p.strafe, sz = ux * p.strafe; // sideways relative to the player
    let mx = 0, mz = 0, msp = 0;
    if (!p.los) { mx = ux * 0.7 + sx * 0.7; mz = uz * 0.7 + sz * 0.7; msp = 4.4; }          // flank around cover
    else if (d > hi) { mx = ux; mz = uz; msp = 4.4; }
    else if (d < lo) { mx = -ux; mz = -uz; msp = 2.5; }
    else { mx = sx; mz = sz; msp = 1.8; if (Math.random() < dt * 0.4) p.strafe *= -1; }  // strafe while shooting
    if (p.kind !== 'gang' && p.kind !== 'own') for (const o of this.list) { // law: keep 3 m apart
      if (o === p || !o.alive || o.kind !== p.kind) continue;
      const ox = p.pos.x - o.pos.x, oz = p.pos.z - o.pos.z, od = Math.hypot(ox, oz);
      if (od < 3 && od > 0.01) { mx += ox / od * 0.8; mz += oz / od * 0.8; msp = Math.max(msp, 2); }
    }
    const ml = Math.hypot(mx, mz);
    const mv = ml > 0.01 ? [mx / ml, mz / ml, msp] : [0, 0, 0];
    if ((p.shootT -= dt) <= 0 && p.los && d < (w.range || 60)) {
      G.combat.npcShoot(p, w, ACC[p.kind] || 0.4);
      if (w.auto) { if (p.burst > 0) { p.burst--; p.shootT = 1 / w.rate; } else { p.burst = 2; p.shootT = 1 + Math.random(); } }
      else p.shootT = 1.1 + Math.random() * 0.9;
    }
    return mv;
  }

  _spawnAmbient() {
    const G = this.G, P = G.player, q = G.q;
    if (G.clubs.active) return;
    const h = G.env.time, night = h < 5 || h > 23 ? 0.4 : 1;
    const civs = this.list.reduce((n, p) => n + (p.kind === 'civ' && p.alive ? 1 : 0), 0);
    if (civs >= Math.round(q.peds * night)) return;
    const ang = Math.random() * Math.PI * 2, r = 45 + Math.random() * 70;
    const c = this.nearestCorner(P.pos.x + Math.cos(ang) * r, P.pos.z + Math.sin(ang) * r);
    if (!cornerOk(c)) return;
    const [x, z] = cornerPos(c);
    if (G.traffic.frustum.containsPoint((this._v || (this._v = new THREE.Vector3())).set(x, 1, z)) && r < 90) return;
    if (G.gangs.turfAt(x, z)) return;
    const p = this.spawn('civ', x, z);
    p.corner = c;
  }

  // spawn on a random sidewalk corner inside a rectangle (used by gangs)
  cornerInRect(rc) {
    for (let i = 0; i < 10; i++) {
      const c = { kx: Math.round((rc.x0 + Math.random() * (rc.x1 - rc.x0)) / BLOCK), kz: Math.round((rc.z0 + Math.random() * (rc.z1 - rc.z0)) / BLOCK), sx: Math.random() < 0.5 ? 1 : -1, sz: Math.random() < 0.5 ? 1 : -1 };
      const [x, z] = cornerPos(c);
      if (cornerOk(c) && x > rc.x0 && x < rc.x1 && z > rc.z0 && z < rc.z1) return { c, x, z };
    }
    return null;
  }
}
