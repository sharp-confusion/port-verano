// Weapons & combat: player inventory/ammo/reload/recoil, hitscan against peds/vehicles/aircraft/world,
// NPC shooting, grenades & rockets, tracers, explosions. G = shared game context (see main.js).
import * as THREE from 'three';
import { WEAPONS, WEAPON_ORDER } from './data.js';

const _d = new THREE.Vector3(), _o = new THREE.Vector3();
const LAW = new Set(['cop', 'swat', 'soldier']);

function raySphere(o, d, cx, cy, cz, r) {
  const lx = cx - o.x, ly = cy - o.y, lz = cz - o.z, tc = lx * d.x + ly * d.y + lz * d.z;
  if (tc < 0) return Infinity;
  const d2 = lx * lx + ly * ly + lz * lz - tc * tc;
  if (d2 > r * r) return Infinity;
  return tc - Math.sqrt(r * r - d2);
}

export class Combat {
  constructor(G) {
    this.G = G;
    this.inv = { fists: { mag: 0, ammo: 0 } }; this.current = 'fists';
    this.cool = 0; this.reloadT = 0; this.bloom = 0; this.lastShot = -99;
    this.projectiles = []; this.projPool = { grenade: [], rocket: [] };
    this.projGeo = { grenade: new THREE.SphereGeometry(0.13, 6, 4), rocket: new THREE.CylinderGeometry(0.09, 0.09, 0.8, 6).rotateX(Math.PI / 2) };
    this.projMat = new THREE.MeshLambertMaterial({ color: 0x3d4a2a });
    const N = 48;
    this.tr = { n: N, i: 0, pos: new Float32Array(N * 6), col: new Float32Array(N * 6), life: new Float32Array(N) };
    const g = new THREE.BufferGeometry();
    this.tr.pa = new THREE.BufferAttribute(this.tr.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.tr.ca = new THREE.BufferAttribute(this.tr.col, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.tr.pa); g.setAttribute('color', this.tr.ca);
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    lines.frustumCulled = false;
    G.scene.add(lines);
  }

  get weapon() { return WEAPONS[this.current]; }
  give(id, ammo = 0) {
    const w = WEAPONS[id];
    if (!this.inv[id]) this.inv[id] = { mag: 0, ammo: 0 };
    const s = this.inv[id];
    s.ammo += ammo;
    if (w.mag && s.mag === 0) { const n = Math.min(w.mag, s.ammo); s.mag += n; s.ammo -= n; }
  }
  select(id) { if (this.inv[id]) { this.current = id; this.reloadT = 0; } }
  cycle(dir) {
    const owned = WEAPON_ORDER.filter(id => this.inv[id]);
    const i = owned.indexOf(this.current);
    this.select(owned[(i + dir + owned.length) % owned.length]);
  }
  ammoText() {
    const w = this.weapon, s = this.inv[this.current];
    if (w.melee) return '';
    return this.reloadT > 0 ? 'reloading…' : `${s.mag} / ${s.ammo}`;
  }
  startReload() {
    const w = this.weapon, s = this.inv[this.current];
    if (w.melee || this.reloadT > 0 || s.mag >= w.mag || s.ammo <= 0) return;
    this.reloadT = w.reload;
  }
  canFireNow() { const v = this.G.player.vehicle; return !v || this.current === 'pistol' || this.current === 'smg'; }

  update(dt, active) {
    this.cool -= dt;
    this.bloom = Math.max(0, this.bloom - dt * 2);
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const w = this.weapon, s = this.inv[this.current], n = Math.min(w.mag - s.mag, s.ammo);
        s.mag += n; s.ammo -= n;
      }
    }
    this._updateTracers(dt);
    this._updateProjectiles(dt);
    if (!active) return;
    const inp = this.G.input, w = this.weapon, s = this.inv[this.current];
    if (inp.pressed('weaponNext')) this.cycle(1);
    if (inp.pressed('weaponPrev')) this.cycle(-1);
    if (inp.pressed('reload')) this.startReload();
    if (!this.canFireNow()) return;
    const firing = w.auto ? inp.isHeld('fire') : inp.pressed('fire');
    if (!firing || this.cool > 0 || this.reloadT > 0) return;
    this.G.player.aimFace = 0.6;
    if (w.melee) { this.cool = 1 / w.rate; this._melee(w); return; }
    if (s.mag <= 0) { this.startReload(); return; }
    s.mag--; this.cool = 1 / w.rate; this.lastShot = this.G.game.time;
    if (w.throw) this._throw(w); else if (w.rocket) this._rocket(w); else this._fire(w);
    if (s.mag === 0) this.startReload();
  }

  _muzzle() {
    const P = this.G.player, f = P.facing;
    if (P.vehicle) return new THREE.Vector3(P.pos.x, 1.4, P.pos.z);
    return new THREE.Vector3(P.pos.x + Math.sin(f) * 0.5, P.pos.y + 1.4, P.pos.z + Math.cos(f) * 0.5);
  }

  // camera-centre aim ray (with touch aim assist and spread). Returns tStart (skip the bit behind the player).
  _aimRay(spread, range) {
    const cam = this.G.camera, P = this.G.player;
    cam.getWorldDirection(_d); _o.copy(cam.position);
    const inp = this.G.input;
    if (inp.cursorMode && inp.cursor) _d.set(inp.cursor.x, inp.cursor.y, 0.5).unproject(cam).sub(cam.position).normalize();
    if (this.G.game.touchUI) {
      let best = null, bestDot = Math.cos(0.15);
      for (const p of this.G.peds.list) {
        if (!p.alive) continue;
        const dx = p.pos.x - _o.x, dy = 1.2 - _o.y, dz = p.pos.z - _o.z, l = Math.hypot(dx, dy, dz);
        if (l > range) continue;
        const dot = (dx * _d.x + dy * _d.y + dz * _d.z) / l;
        if (dot > bestDot && (p.hostile || p.kind !== 'civ')) { bestDot = dot; best = p; }
      }
      if (best) _d.set(best.pos.x - _o.x, 1.2 - _o.y, best.pos.z - _o.z).normalize();
    }
    if (this.G.game.aiming && !P.vehicle) { // slight breathing sway while aiming, less with shooting skill
      const t = this.G.game.time, s = 0.004 * (1 - (this.G.skills?.shooting || 0) / 150);
      _d.x += Math.sin(t * 1.3) * s; _d.y += Math.sin(t * 2.1) * s * 0.6; _d.normalize();
    }
    if (spread) {
      _d.x += (Math.random() - 0.5) * 2 * spread; _d.y += (Math.random() - 0.5) * 2 * spread; _d.z += (Math.random() - 0.5) * 2 * spread;
      _d.normalize();
    }
    const pv = P.vehicle ? P.vehicle.pos : P.pos;
    return Math.max(0, (pv.x - _o.x) * _d.x + (1.4 - _o.y) * _d.y + (pv.z - _o.z) * _d.z) + 0.6;
  }

  // shooter: 'player' or the shooting ped/aircraft (excluded from hits)
  hitscan(o, d, max, shooter, tStart = 0) {
    const G = this.G, P = G.player;
    let best = G.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, max), hit = { kind: 'world', t: best };
    const take = (t, kind, obj, head) => { if (t > tStart && t < best) { best = t; hit = { kind, t, obj, head }; } };
    const side = q => (!q || !q.kind ? 'air' : LAW.has(q.kind) ? 'law' : q.kind === 'gang' ? 'g_' + q.gang : q.kind);
    const mySide = shooter === 'player' ? null : shooter.kind ? side(shooter) : 'law';
    for (const p of G.peds.list) {
      if (!p.alive || p === shooter || (mySide && side(p) === mySide)) continue;
      take(raySphere(o, d, p.pos.x, 1.15, p.pos.z, 0.45), 'ped', p, false);
      take(raySphere(o, d, p.pos.x, 1.72, p.pos.z, 0.24), 'ped', p, true);
    }
    for (const v of G.traffic.list) {
      if (shooter === 'player' && v === P.vehicle) continue;
      const fx = Math.sin(v.h), fz = Math.cos(v.h), a = v.spec.len / 2 - v.radius;
      for (const s of [a, -a]) take(raySphere(o, d, v.pos.x + fx * s, 0.9, v.pos.z + fz * s, v.radius + 0.15), 'vehicle', v);
    }
    for (const a of G.police.air) if (a.alive && a !== shooter) take(raySphere(o, d, a.pos.x, a.pos.y, a.pos.z, a.r), 'air', a);
    if (shooter !== 'player' && !P.vehicle && !G.clubs.active) take(raySphere(o, d, P.pos.x, P.pos.y + 1.2, P.pos.z, 0.5), 'player', P);
    hit.point = new THREE.Vector3(o.x + d.x * best, o.y + d.y * best, o.z + d.z * best);
    return hit;
  }

  applyHit(hit, dmg, src, d) {
    const G = this.G;
    if (src === 'player' && hit.kind !== 'world' && G.skills) G.skills.shooting = Math.min(100, G.skills.shooting + 0.08);
    if (hit.kind === 'ped') {
      const p = hit.obj, wasAlive = p.alive;
      G.peds.damage(p, dmg * (hit.head ? 2.5 : 1), src, d.x, d.z);
      G.particles.blood(hit.point.x, hit.point.y, hit.point.z, d.x, d.z, hit.head ? 16 : 10);
      if (src === 'player') G.ui.hitMarker(wasAlive && !p.alive, hit.head);
    }
    else if (hit.kind === 'vehicle') {
      hit.obj.damage(dmg * 0.8);
      if (hit.obj === G.player.vehicle && src !== 'player') G.hurtPlayer(dmg * 0.3);
      if (src === 'player' && hit.obj.siren) G.police.crime(30, hit.obj.pos);
    } else if (hit.kind === 'air') { hit.obj.hp -= dmg; if (src === 'player') G.police.crime(20, G.player.pos); }
    else if (hit.kind === 'player') { G.hurtPlayer(dmg); G.particles.blood(hit.point.x, hit.point.y, hit.point.z, d.x, d.z, 6); }
    else if (hit.t < 400) G.particles.impact(hit.point.x - d.x * 0.1, hit.point.y - d.y * 0.1, hit.point.z - d.z * 0.1);
  }

  tracer(a, b) {
    const T = this.tr, i = T.i;
    T.i = (i + 1) % T.n;
    T.pos.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6);
    T.life[i] = 0.07;
  }
  _updateTracers(dt) {
    const T = this.tr;
    for (let i = 0; i < T.n; i++) {
      const k = T.life[i] > 0 ? (T.life[i] -= dt) / 0.07 : 0;
      const v = Math.max(0, k);
      T.col.set([v, v * 0.85, v * 0.5, v, v * 0.85, v * 0.5], i * 6);
    }
    T.pa.needsUpdate = true; T.ca.needsUpdate = true;
  }

  _fire(w) {
    const G = this.G, P = G.player, muzzle = this._muzzle();
    // hip fire is less accurate than aimed fire; damage falls off toward max range
    const hip = G.game.aiming ? 1 : 1.8;
    for (let k = 0; k < (w.pellets || 1); k++) {
      const tStart = this._aimRay(w.spread * hip * (1 + this.bloom * 3) * (1 - (this.G.skills?.shooting || 0) / 250), w.range);
      const hit = this.hitscan(_o, _d, w.range + tStart, 'player', tStart);
      const falloff = Math.max(0.5, 1 - 0.5 * Math.max(0, hit.t - tStart) / w.range);
      this.applyHit(hit, w.dmg * falloff, 'player', _d);
      this.tracer(muzzle, hit.point);
    }
    G.rig.pitch = Math.max(-0.35, G.rig.pitch - w.recoil);
    this.bloom = Math.min(1, this.bloom + w.recoil * 3);
    G.audio.gunshot(0, w.pellets || w.dmg > 100);
    G.muzzleFlash?.(muzzle);
    G.peds.noise(P.pos, 45, 'gunshot', 'player');
    G.police.crime(4, P.pos);
  }

  _melee(w) {
    const G = this.G, P = G.player, fx = Math.sin(P.facing), fz = Math.cos(P.facing);
    for (const p of G.peds.list) {
      if (!p.alive) continue;
      const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d < w.range + 0.4 && (dx * fx + dz * fz) / (d || 1) > 0.4) {
        G.peds.damage(p, w.dmg, 'player', dx / (d || 1), dz / (d || 1));
        G.audio.crash(4, 0);
        G.police.crime(8, P.pos);
        break;
      }
    }
    G.peds.noise(P.pos, 10, 'melee', 'player');
  }

  _spawnProj(kind, pos, vel) {
    const m = this.projPool[kind].pop() || new THREE.Mesh(this.projGeo[kind], this.projMat);
    m.visible = true; this.G.scene.add(m);
    this.projectiles.push({ kind, mesh: m, pos: pos.clone(), vel, t: 0 });
  }
  _throw(w) {
    const P = this.G.player;
    this._aimRay(0, 50);
    this._spawnProj('grenade', this._muzzle(), new THREE.Vector3(_d.x * 15 + P.vel.x, _d.y * 15 + 4, _d.z * 15 + P.vel.z));
  }
  _rocket(w) {
    const muzzle = this._muzzle(), tStart = this._aimRay(0, w.range);
    const hit = this.hitscan(_o, _d, w.range + tStart, 'player', tStart);
    const dir = hit.point.clone().sub(muzzle).normalize();
    this._spawnProj('rocket', muzzle, dir.multiplyScalar(45));
    this.G.audio.gunshot(0, true);
    this.G.police.crime(10, this.G.player.pos);
  }

  _updateProjectiles(dt) {
    const G = this.G;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt;
      let boom = false;
      if (p.kind === 'grenade') {
        p.vel.y -= 20 * dt;
        const nx = p.pos.x + p.vel.x * dt, ny = p.pos.y + p.vel.y * dt, nz = p.pos.z + p.vel.z * dt;
        if (G.world.pointBlocked(nx, Math.max(ny, 0.2), nz) && ny > 0.15) { p.vel.x *= -0.4; p.vel.z *= -0.4; }
        else p.pos.set(nx, ny, nz);
        if (p.pos.y < 0.13) { p.pos.y = 0.13; p.vel.y *= -0.4; p.vel.x *= 0.6; p.vel.z *= 0.6; }
        boom = p.t > 2.2;
      } else {
        p.pos.addScaledVector(p.vel, dt);
        if (Math.random() < 0.8) G.particles.smoke(p.pos.x, p.pos.y, p.pos.z);
        boom = p.t > 6 || p.pos.y < 0.1 || G.world.pointBlocked(p.pos.x, p.pos.y, p.pos.z);
        for (const q of G.peds.list) if (!boom && q.alive && Math.hypot(q.pos.x - p.pos.x, 1.1 - p.pos.y, q.pos.z - p.pos.z) < 1.4) boom = true;
        for (const v of G.traffic.list) if (!boom && v !== G.player.vehicle && Math.hypot(v.pos.x - p.pos.x, 1 - p.pos.y, v.pos.z - p.pos.z) < v.spec.len / 2) boom = true;
        for (const a of G.police.air) if (!boom && a.alive && p.pos.distanceTo(a.pos) < a.r + 1) boom = true;
        p.mesh.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);
      }
      p.mesh.position.copy(p.pos);
      if (boom) {
        const w = WEAPONS[p.kind];
        this.explode(p.pos.x, Math.max(0.5, p.pos.y), p.pos.z, w.radius, w.dmg, 'player');
        p.mesh.visible = false; G.scene.remove(p.mesh);
        this.projPool[p.kind].push(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  // Area damage. opts.noVehicles when the source is itself an exploding vehicle (traffic handles those).
  explode(x, y, z, r, dmg, src, opts = {}) {
    const G = this.G, P = G.player;
    if (!opts.noFx) {
      G.particles.explosion(x, y, z);
      const dist = Math.hypot(P.pos.x - x, P.pos.z - z);
      G.audio.explosion(dist); G.flashAt(x, y, z); G.rig.shake(Math.max(0, 1.4 - dist * 0.025));
    }
    for (const p of G.peds.list) {
      const d = Math.hypot(p.pos.x - x, p.pos.z - z);
      if (p.alive && d < r) G.peds.damage(p, dmg * (1 - d / r), src, (p.pos.x - x) / (d || 1), (p.pos.z - z) / (d || 1));
    }
    if (!opts.noVehicles) for (const v of G.traffic.list) {
      const dx = v.pos.x - x, dz = v.pos.z - z, d = Math.hypot(dx, dz);
      if (d < r + 1) { v.damage(dmg * 6 * (1 - d / (r + 1))); const k = (r - d + 1) * 2 / v.spec.mass; v.vx += (dx / (d || 1)) * k; v.vz += (dz / (d || 1)) * k; }
    }
    for (const a of G.police.air) if (a.alive && a.pos.distanceTo(new THREE.Vector3(x, y, z)) < r + a.r) a.hp -= dmg;
    const pd = Math.hypot(P.pos.x - x, P.pos.z - z);
    if (pd < r && !G.clubs.active) G.hurtPlayer(dmg * (1 - pd / r) * (P.vehicle ? 0.4 : 0.8));
    G.peds.noise({ x, z }, 80, 'explosion', src);
    if (src === 'player') G.police.crime(20, { x, z });
  }

  // NPC (ped or aircraft) shoots at the player with the given accuracy 0..1.
  npcShoot(shooter, w, accuracy) {
    const G = this.G, P = G.player;
    const from = shooter.pos.y > 3 ? shooter.pos.clone() : new THREE.Vector3(shooter.pos.x, 1.45, shooter.pos.z);
    if (Math.hypot(from.x - P.pos.x, from.z - P.pos.z) < 60) G.muzzleFlash?.(from);
    const tp = P.vehicle ? P.vehicle.pos : P.pos;
    const to = new THREE.Vector3(tp.x, (P.vehicle ? 0.9 : tp.y + 1.2), tp.z);
    const dist = from.distanceTo(to);
    const err = (1 - accuracy) * 0.08 + Math.min(0.06, P.speed * 0.006) + dist * 0.0006;
    for (let k = 0; k < (w.pellets ? 4 : 1); k++) {
      _d.copy(to).sub(from).normalize();
      _d.x += (Math.random() - 0.5) * 2 * err; _d.y += (Math.random() - 0.5) * 2 * err; _d.z += (Math.random() - 0.5) * 2 * err;
      _d.normalize();
      const hit = this.hitscan(from, _d, w.range || 60, shooter, 0.5);
      this.applyHit(hit, w.dmg * 0.55, 'npc', _d);
      this.tracer(from, hit.point);
    }
    G.audio.gunshot(dist, w.dmg > 100);
  }
}
