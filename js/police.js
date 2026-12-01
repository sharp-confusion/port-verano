// Wanted system (1–5 stars) and police response: patrol cars → roadblocks + spike strips → SWAT + drones →
// helicopters → military. Search-zone mechanic: break line of sight, leave the zone, wait it out.
import * as THREE from 'three';
import { BLOCK, roadHalf, vRoad, hRoad } from './citymap.js';
import { WEAPONS } from './data.js';

const THRESH = [1, 40, 120, 260, 450];
const PLAN = [null,
  { police: 1 },
  { police: 2, block: true },
  { police: 2, swat: 1, drone: 1, block: true },
  { police: 3, swat: 1, heli: 1, drone: 1, block: true },
  { police: 2, army: 2, heli: 2, block: true }];
const CREW = { police: ['cop', 2], swat: ['swat', 4], army: ['soldier', 4] };
const CREW_WPN = { cop: 'pistol', swat: 'smg', soldier: 'rifle' };
const COPS = new Set(['cop', 'swat', 'soldier']);

function buildAir(type) {
  const g = new THREE.Group(), M = c => new THREE.MeshLambertMaterial({ color: c });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  let rotor;
  if (type === 'heli') {
    add(new THREE.BoxGeometry(2.2, 2, 4.6), M(0x1d2b4a), 0, 0, 0);
    add(new THREE.BoxGeometry(1.9, 1, 1.4), M(0x9fd0ff), 0, 0.3, 2.2);
    add(new THREE.BoxGeometry(0.4, 0.5, 5), M(0x1d2b4a), 0, 0.4, -4.6);
    add(new THREE.BoxGeometry(0.2, 1.4, 0.8), M(0xffffff), 0, 1, -7);
    rotor = add(new THREE.BoxGeometry(11, 0.08, 0.4), M(0x222222), 0, 1.25, 0);
  } else {
    add(new THREE.BoxGeometry(0.5, 0.25, 0.5), M(0xeeeeee), 0, 0, 0);
    add(new THREE.BoxGeometry(1.6, 0.06, 0.12), M(0x333333), 0, 0.05, 0).rotation.y = Math.PI / 4;
    add(new THREE.BoxGeometry(1.6, 0.06, 0.12), M(0x333333), 0, 0.05, 0).rotation.y = -Math.PI / 4;
    add(new THREE.BoxGeometry(0.12, 0.1, 0.12), M(0xff2020), 0, 0.2, 0);
    rotor = g;
  }
  return { group: g, rotor };
}

export class Police {
  constructor(G) {
    this.G = G;
    this.level = 0; this.heat = 0; this.lastSeen = { x: 0, z: 0 }; this.unseenT = 0; this.evadeT = 0; this.searching = false;
    this.air = []; this.airPool = { heli: [], drone: [] }; this.spikes = []; this.blockT = 15; this.spawnT = 0;
    this.arrestT = 0; this.pending = 0; this.maxStars = 0; this.visT = 0; this.seenNow = false;
    this.spikeMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  }

  get searchR() { return 50 + 30 * this.level; }

  copNear(pos, r) {
    for (const p of this.G.peds.list) if (p.alive && COPS.has(p.kind) && Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) < r) return true;
    for (const v of this.G.traffic.list) if (v.siren && v.state === 'ok' && Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z) < r) return true;
    return false;
  }
  crime(pts, pos) {
    if (this.G.clubs.active) return;
    if (this.level > 0 || this.copNear(pos, 50)) this.addHeat(pts);
    else this.pending = Math.max(this.pending, pts);
  }
  report() { this.addHeat(Math.max(15, this.pending)); this.pending = 0; }
  addHeat(pts) {
    this.heat += pts;
    let lv = 0;
    for (let i = 0; i < 5; i++) if (this.heat >= THRESH[i]) lv = i + 1;
    if (lv > this.level) { this.level = lv; this.blockT = Math.min(this.blockT, 10); }
    this.maxStars = Math.max(this.maxStars, this.level);
    this.G.stats.maxStars = Math.max(this.G.stats.maxStars || 0, this.level);
    const P = this.G.player.pos;
    this.lastSeen = { x: P.x, z: P.z }; this.unseenT = 0; this.searching = false; this.evadeT = 0;
  }
  setMin(level) { if (this.level < level) this.addHeat(THRESH[level - 1] - this.heat + 1); }

  clear(msg) {
    this.level = 0; this.heat = 0; this.searching = false; this.arrestT = 0; this.pending = 0;
    for (const v of this.G.traffic.list) if (v.ai && v.ai.mode === 'chase' && v.ai.faction === 'police') { v.ai.leave = true; }
    for (const v of this.G.traffic.list) if (v.siren) { v.siren = false; v.persistent = false; }
    for (const p of this.G.peds.list) if (p.alive && COPS.has(p.kind)) p.state = 'leave';
    for (const a of this.air) a.leaving = true;
    if (msg) this.G.ui.toast(msg, 2.5);
  }

  arrestTick(dt) { this.arrestT += dt * 1.6; if (this.arrestT > 1.5) { this.arrestT = 0; this.G.busted(); } }

  update(dt) {
    const G = this.G, P = G.player;
    this._updateSpikes(dt);
    this._updateAir(dt);
    let near = Infinity;
    for (const v of G.traffic.list) if (v.siren && v.state === 'ok') near = Math.min(near, Math.hypot(v.pos.x - P.pos.x, v.pos.z - P.pos.z));
    G.audio.siren(G.clubs.active ? 0 : Math.max(0, 1 - near / 120));
    this.arrestT = Math.max(0, this.arrestT - dt * 0.5);
    if (this.level === 0 || G.clubs.active) return;

    if ((this.visT -= dt) <= 0) {
      this.visT = 0.3;
      this.seenNow = false;
      for (const p of G.peds.list) if (p.alive && COPS.has(p.kind) && p.los && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 70) { this.seenNow = true; break; }
      if (!this.seenNow) for (const v of G.traffic.list) {
        if (!v.siren || v.state !== 'ok') continue;
        const dx = P.pos.x - v.pos.x, dz = P.pos.z - v.pos.z, d = Math.hypot(dx, dz);
        if (d < 45 && G.world.raycast(v.pos.x, 1.5, v.pos.z, dx / d, 0, dz / d, d) >= d - 1) { this.seenNow = true; break; }
      }
      if (!this.seenNow) for (const a of this.air) if (a.alive && !a.leaving && a.pos.distanceTo(P.pos) < 150) { this.seenNow = true; break; }
    }
    if (this.seenNow) { this.lastSeen = { x: P.pos.x, z: P.pos.z }; this.unseenT = 0; this.searching = false; this.evadeT = 0; }
    else {
      this.unseenT += dt;
      if (this.unseenT > 4) this.searching = true;
    }
    if (this.searching) {
      const out = Math.hypot(P.pos.x - this.lastSeen.x, P.pos.z - this.lastSeen.z) > this.searchR;
      this.evadeT = out ? this.evadeT + dt : Math.max(0, this.evadeT - dt);
      if (this.evadeT > 5 + 2 * this.level) { this.clear('You lost the cops'); return; }
    }

    if ((this.spawnT -= dt) <= 0) { this.spawnT = 1.5; this._spawnUnits(); }
    const plan = PLAN[this.level];
    if (plan.block && P.vehicle && Math.abs(P.vehicle.speed) > 10 && (this.blockT -= dt) <= 0) { this.blockT = 30; this.spawnRoadblock(); }
  }

  _spawnUnits() {
    const G = this.G, plan = PLAN[this.level], P = G.player;
    const count = t => G.traffic.list.filter(v => v.type === t && v.ai && v.ai.mode === 'chase').length;
    for (const t of ['police', 'swat', 'army']) if (plan[t] && count(t) < plan[t]) { G.traffic.spawnChaser(t, P, 'police'); return; }
    for (const t of ['heli', 'drone']) {
      if (plan[t] && this.air.filter(a => a.type === t && a.alive && !a.leaving).length < plan[t]) { this._spawnAir(t); return; }
    }
  }

  // Called when a chasing vehicle reaches the player: crew bails out and fights.
  deploy(v) {
    const G = this.G;
    if (v.ai?.faction === 'gang') { G.gangs.deployAmbush(v); return; }
    const [kind, n] = CREW[v.type] || CREW.police;
    const cops = G.peds.list.filter(p => p.alive && COPS.has(p.kind)).length;
    for (let i = 0; i < n && cops + i < 12; i++) {
      const s = i % 2 ? 1 : -1, lx = Math.cos(v.h) * s * (v.spec.wid / 2 + 0.8), lz = -Math.sin(v.h) * s * (v.spec.wid / 2 + 0.8);
      const w = kind === 'cop' && this.level >= 3 ? 'smg' : CREW_WPN[kind];
      G.peds.spawn(kind, v.pos.x + lx - Math.sin(v.h) * i * 0.8, v.pos.z + lz - Math.cos(v.h) * i * 0.8, { weapon: w, state: 'attack', hostile: true });
    }
  }

  spawnRoadblock(checkpoint = false) {
    const G = this.G, P = G.player, v = P.vehicle;
    const h = v ? v.h : P.facing, fx = Math.sin(h), fz = Math.cos(h);
    const alongX = Math.abs(fx) > Math.abs(fz);
    const k = Math.round((alongX ? P.pos.z : P.pos.x) / BLOCK);
    if (Math.abs((alongX ? P.pos.z : P.pos.x) - k * BLOCK) > 14) return false;
    const dir = Math.sign(alongX ? fx : fz) || 1;
    let along = (alongX ? P.pos.x : P.pos.z) + dir * 75;
    along = (Math.floor(along / BLOCK) + 0.5) * BLOCK;
    if (!(alongX ? hRoad(k, along) : vRoad(k, along))) return false;
    const half = roadHalf(k), c = k * BLOCK;
    const at = (a, lat) => (alongX ? [a, c + lat] : [c + lat, a]);
    const carH = alongX ? 0 : Math.PI / 2;
    for (const lat of [-half / 2, half / 2]) {
      const [x, z] = at(along, lat);
      const car = G.traffic.acquire('police');
      car.reset(x, z, carH, 0x1d2b4a); car.parked = true; car.siren = true; car.roadblock = true; car.checkpoint = checkpoint;
    }
    for (const lat of [-half / 2, half / 2]) {
      const [x, z] = at(along + dir * 4, lat);
      G.peds.spawn('cop', x, z, { weapon: 'pistol', state: checkpoint ? 'guard' : 'attack', hostile: !checkpoint });
    }
    const sa = along - dir * 14, [sx, sz] = at(sa, 0);
    const w = alongX ? 1.2 : half * 2, d = alongX ? half * 2 : 1.2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), this.spikeMat);
    m.position.set(sx, 0.04, sz); G.scene.add(m);
    this.spikes.push({ x0: sx - w / 2, x1: sx + w / 2, z0: sz - d / 2, z1: sz + d / 2, mesh: m, t: 0, checkpoint });
    return true;
  }

  _updateSpikes(dt) {
    const G = this.G, v = G.player.vehicle;
    for (let i = this.spikes.length - 1; i >= 0; i--) {
      const s = this.spikes[i];
      s.t += dt;
      if (v && !v.flat && v.type !== 'police' && v.pos.x > s.x0 - 1 && v.pos.x < s.x1 + 1 && v.pos.z > s.z0 - 1 && v.pos.z < s.z1 + 1) {
        v.flat = true; G.ui.toast('Tires shredded!', 2); G.audio.crash(8, 0);
        if (s.checkpoint) { this.setMin(2); G.ui.toast('Checkpoint run — cops are on you!', 2.5); }
      }
      if (s.checkpoint && G.economy.cargoCount() > 0 && Math.hypot(G.player.pos.x - s.mesh.position.x, G.player.pos.z - s.mesh.position.z) < 18 && this.level < 2) {
        this.setMin(2); G.ui.toast('Cargo spotted at the checkpoint!', 2.5);
      }
      if (s.t > 90 || Math.hypot(G.player.pos.x - s.mesh.position.x, G.player.pos.z - s.mesh.position.z) > 300) {
        G.scene.remove(s.mesh); s.mesh.geometry.dispose(); this.spikes.splice(i, 1);
      }
    }
  }

  _spawnAir(type) {
    const G = this.G, P = G.player.pos;
    const a = this.airPool[type].pop() || { type, ...buildAir(type), pos: new THREE.Vector3(), vel: new THREE.Vector3() };
    const ang = Math.random() * Math.PI * 2;
    a.pos.set(P.x + Math.cos(ang) * 160, type === 'heli' ? 45 : 25, P.z + Math.sin(ang) * 160);
    a.vel.set(0, 0, 0); a.hp = type === 'heli' ? 500 : 50; a.r = type === 'heli' ? 3 : 0.9;
    a.alive = true; a.leaving = false; a.ang = ang; a.shootT = 3; a.group.visible = true; a.group.rotation.set(0, 0, 0);
    G.scene.add(a.group);
    this.air.push(a);
  }

  _updateAir(dt) {
    const G = this.G, P = G.player.pos;
    for (let i = this.air.length - 1; i >= 0; i--) {
      const a = this.air[i], heli = a.type === 'heli';
      if (a.alive && a.hp <= 0) { a.alive = false; G.ui.toast(heli ? 'Chopper down!' : 'Drone down!', 1.5); }
      if (!a.alive) {
        a.vel.y -= 15 * dt; a.pos.addScaledVector(a.vel, dt); a.group.rotation.y += dt * 4;
        if (Math.random() < 0.6) G.particles.smoke(a.pos.x, a.pos.y, a.pos.z, true);
        if (a.pos.y <= 0.5) { if (heli) G.combat.explode(a.pos.x, 1, a.pos.z, 9, 200, 'npc'); this._releaseAir(i); }
      } else if (a.leaving || this.level === 0) {
        a.pos.y += 10 * dt; a.pos.x += a.vel.x * dt; a.pos.z += a.vel.z * dt;
        if (a.pos.y > 130) { this._releaseAir(i); continue; }
      } else {
        a.ang += dt * (heli ? 0.25 : 0.6);
        const R = heli ? 28 : 10, H = heli ? 30 : 13;
        const tx = P.x + Math.cos(a.ang) * R, ty = H, tz = P.z + Math.sin(a.ang) * R;
        a.vel.x += ((tx - a.pos.x) * 0.8 - a.vel.x) * Math.min(1, dt * 1.5);
        a.vel.y += ((ty - a.pos.y) * 0.8 - a.vel.y) * Math.min(1, dt * 1.5);
        a.vel.z += ((tz - a.pos.z) * 0.8 - a.vel.z) * Math.min(1, dt * 1.5);
        const sp = a.vel.length(); if (sp > 32) a.vel.multiplyScalar(32 / sp);
        a.pos.addScaledVector(a.vel, dt);
        a.group.rotation.y = Math.atan2(a.vel.x, a.vel.z);
        a.group.rotation.x = Math.min(0.3, sp * 0.01);
        if (heli && (a.shootT -= dt) <= 0 && !G.clubs.active) { a.shootT = 2.5 + Math.random(); G.combat.npcShoot(a, WEAPONS.rifle, 0.35); }
      }
      if (a.rotor) a.rotor.rotation.y += dt * (heli ? 25 : 0);
      a.group.position.copy(a.pos);
    }
  }
  _releaseAir(i) {
    const a = this.air[i];
    a.group.visible = false; this.G.scene.remove(a.group);
    this.air.splice(i, 1); this.airPool[a.type].push(a);
  }
}
