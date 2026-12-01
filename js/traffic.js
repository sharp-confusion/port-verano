// Vehicle manager: pooling, spawning/despawning around the player (never popping into view),
// traffic AI (lane following, intersections, traffic lights, car-following), collisions, damage → fire → explosion.
import * as THREE from 'three';
import { Vehicle, PAINTS, SPECS } from './vehicles.js';
import { BLOCK, roadHalf, vRoad, hRoad, district, onLand, lightState, nodeArms } from './citymap.js';
import { clamp } from './utils.js';

const laneOff = k => (roadHalf(k) > 7 ? 5 : 3.5);
const parkOff = k => roadHalf(k) - 1.3;
// Right-hand traffic. Travel along +z has its right side at -x.
const lanePos = (axis, k, dir, along, off) => (axis === 'v' ? [k * BLOCK - dir * off, along] : [along, k * BLOCK + dir * off]);
const headingOf = (axis, dir) => (axis === 'v' ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? Math.PI / 2 : -Math.PI / 2);
const segExists = (axis, k, along) => (axis === 'v' ? vRoad(k, along) : hRoad(k, along));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const COAST = { throttle: 0, steer: 0, brake: false, handbrake: false };
const BRAKE = { throttle: 0, steer: 0, brake: true, handbrake: false };
const MIX = {
  downtown: { sedan: 4, hatch: 2, taxi: 2.5, suv: 1.5, sports: 1.5, muscle: 0.6, van: 1.5, bus: 0.5, limo: 0.4, truck: 0.4 },
  suburbs: { sedan: 4, hatch: 2.5, suv: 2.5, pickup: 1.5, van: 1.5, muscle: 0.8, sports: 0.8, truck: 0.4 },
  docks: { truck: 4, van: 3, pickup: 2, sedan: 1.5, suv: 1 }, beach: { sports: 2.5, muscle: 1.5, sedan: 2, hatch: 1.5, suv: 1.5, taxi: 1, van: 0.8 },
  uptown: { sedan: 4, taxi: 2, suv: 2, sports: 2, limo: 0.8, hatch: 1.5, van: 1, bus: 0.5 },
  westside: { sedan: 4, suv: 3, pickup: 2, hatch: 2, muscle: 1, van: 1 },
  airport: { van: 3, taxi: 2.5, sedan: 2, truck: 2, bus: 0.8, limo: 0.5 }, desert: { pickup: 3, truck: 2, suv: 1.5, sedan: 1, muscle: 1, van: 1 },
};
function pickType(d, parked) {
  const m = { ...MIX[d] };
  if (parked) m.moto = 1.5;
  let tot = 0; for (const k in m) tot += m[k];
  let r = Math.random() * tot;
  for (const k in m) { r -= m[k]; if (r <= 0) return k; }
  return 'sedan';
}

export class Traffic {
  // events: onImpact(v, impact), onExplode(v), onHitPlayer(speed), onHonk(v)
  constructor(scene, world, particles) {
    this.scene = scene; this.world = world; this.fx = particles;
    this.list = []; this.pool = {}; this.spawnT = 0; this.time = 0; this.events = {};
    this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._p = new THREE.Vector3();
    this.ca = [[0, 0], [0, 0]]; this.cb = [[0, 0], [0, 0]];
  }

  specName(type) { return SPECS[type].name; }

  setQuality(q) { this.q = q; for (const v of this.list) v.mesh.castShadow = q.shadows; }

  acquire(type) {
    const p = this.pool[type] || (this.pool[type] = []);
    const v = p.pop() || new Vehicle(type, this.scene);
    v.mesh.castShadow = this.q.shadows;
    this.list.push(v);
    return v;
  }
  release(v) {
    v.active = false; v.group.visible = false;
    const i = this.list.indexOf(v);
    if (i >= 0) this.list.splice(i, 1);
    this.pool[v.type].push(v);
  }

  findEnterable(p) {
    let best = null, bd = 1e9;
    for (const v of this.list) {
      if (v.state !== 'ok' || v.driver === 'player' || Math.abs(v.speed) > 4) continue;
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
      if (d < v.spec.len / 2 + 1.8 && d < bd) { bd = d; best = v; }
    }
    return best;
  }

  // Fill the area with traffic right away (used after loading / respawn).
  prime(player, camera) { for (let i = 0; i < 12; i++) this._spawnTick(player, camera, true); }

  update(dt, o) {
    this.time = o.time;
    const P = o.player;
    this.spawnT -= dt;
    if (this.spawnT <= 0) { this.spawnT = 0.4; this._spawnTick(P, o.camera, false); }
    for (const v of this.list) {
      let c;
      if (v.driver === 'player') c = o.playerCtrl;
      else if (v.ai && v.state === 'ok') c = v.ai.mode === 'chase' ? this._chase(v, dt, P) : this._ai(v, dt, P);
      else c = v.parked || v.state !== 'ok' ? BRAKE : COAST;
      v.drive(dt, c, o.wet);
      const imp = this._collideWorld(v);
      if (imp > 4) this._impact(v, imp);
      this._damageFx(v, dt);
    }
    this._collidePairs();
    if (!P.vehicle) this._collidePlayer(P);
    this._collidePeds();
    for (const v of this.list) v.updateVisual(dt);
  }

  // Pursuit driving: head straight for the player, reverse out when stuck, deploy crew when close.
  _chase(v, dt, P) {
    const a = v.ai, c = v.ctrl || (v.ctrl = { throttle: 0, steer: 0, brake: false, handbrake: false });
    if (a.leave) { a.mode = 'traffic-leave'; v.ai = null; v.wantDespawn = true; v.siren = false; return COAST; }
    const PV = P.vehicle, tp = PV ? PV.pos : P.pos, sp = v.speed;
    if (a.revT > 0) { a.revT -= dt; c.throttle = -1; c.steer = a.revSteer; c.brake = false; return c; }
    // 1) intercept: aim where the player will be, not where they are
    const pvx = PV ? PV.vx : P.vel.x, pvz = PV ? PV.vz : P.vel.z, pSp = Math.hypot(pvx, pvz);
    const d0 = Math.hypot(tp.x - v.pos.x, tp.z - v.pos.z);
    const lead = clamp(d0 / Math.max(Math.abs(sp) + 8, 12), 0, 2.5);
    let gx = tp.x + pvx * lead, gz = tp.z + pvz * lead;
    // 2) each car keeps its own flank offset to box the player in; 3) up close in a car: ram the rear corner (PIT)
    if (a.flank === undefined) a.flank = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 3);
    if (PV && pSp > 4) {
      const hx = pvx / pSp, hz = pvz / pSp;
      if (d0 > 18) { gx += -hz * a.flank; gz += hx * a.flank; }
      else if (d0 < 12) { gx = tp.x - hx * 1.6 + -hz * Math.sign(a.flank) * 0.9; gz = tp.z - hz * 1.6 + hx * Math.sign(a.flank) * 0.9; }
    }
    const dx = gx - v.pos.x, dz = gz - v.pos.z, d = Math.hypot(dx, dz);
    let diff = wrap(Math.atan2(dx, dz) - v.h);
    // 4) look ahead for buildings and steer around them
    if (Math.abs(sp) > 4 && (a.feelT = (a.feelT || 0) - dt) <= 0) {
      a.feelT = 0.15;
      const look = clamp(sp * 0.6, 8, 22), W = this.world, ray = ang => W.raycast(v.pos.x, 1, v.pos.z, Math.sin(ang), 0, Math.cos(ang), look);
      const hd = v.h + clamp(diff, -0.6, 0.6), ahead = ray(hd);
      a.avoid = 0;
      if (ahead < look * 0.8 && ahead < d) { const l = ray(hd + 0.6), r = ray(hd - 0.6); a.avoid = l > r ? 0.7 : -0.7; }
    }
    if (a.avoid) diff += a.avoid;
    c.steer = clamp(-diff * 2.5, -1, 1);
    const ram = PV && d0 < 12 && pSp > 4;
    const target = !PV && d < 18 ? 0 : ram ? Math.min(v.spec.max, pSp + 6) : Math.min(v.spec.max * 0.9, 8 + d * 0.35) * (Math.abs(diff) > 0.9 ? 0.55 : 1);
    const e = target - sp;
    c.throttle = e > 0 ? clamp(e * 0.5, 0, 1) : 0;
    c.brake = e < -2 || (Math.abs(diff) > 1.3 && sp > 12);
    c.handbrake = false;
    if (Math.abs(sp) < 1 && c.throttle > 0.4) { a.stuckT = (a.stuckT || 0) + dt; if (a.stuckT > 1.2) { a.revT = 1.1; a.revSteer = -c.steer; a.stuckT = 0; } }
    else a.stuckT = 0;
    if (!a.deployed && d0 < 22 && Math.abs(sp) < 2.5 && (!P.vehicle || Math.abs(P.vehicle.speed) < 3)) {
      a.deployed = true; this.events.onDeploy?.(v);
    }
    if (a.deployed) { v.ai = null; v.parked = true; }
    return c;
  }

  // Spawn a pursuit vehicle on a road out of view, 90–150 m from the player.
  spawnChaser(type, P, faction) {
    for (let i = 0; i < 8; i++) {
      const v = this._trySpawn(P.pos.x, P.pos.z, false, false, type, [90, 150]);
      if (v) {
        v.ai = { mode: 'chase', faction, deployed: false };
        v.driver = 'ai'; v.siren = faction === 'police'; v.persistent = true;
        return v;
      }
    }
    return null;
  }

  _collidePeds() {
    const peds = this.peds;
    if (!peds) return;
    for (const v of this.list) {
      const sp = Math.abs(v.speed);
      for (const p of peds.list) {
        if (!p.alive || Math.abs(p.pos.x - v.pos.x) > 5 || Math.abs(p.pos.z - v.pos.z) > 5) continue;
        for (const c of this._circles(v, this.ca)) {
          const dx = p.pos.x - c[0], dz = p.pos.z - c[1], d = Math.hypot(dx, dz), rr = v.radius + 0.35;
          if (d >= rr || d < 1e-6) continue;
          p.pos.x = c[0] + (dx / d) * rr; p.pos.z = c[1] + (dz / d) * rr;
          if (sp > 4) peds.damage(p, sp * 12, v.driver === 'player' ? 'player' : 'npc', dx / d, dz / d);
          break;
        }
      }
    }
  }

  _impact(v, imp) { v.damage(imp * imp * 1.1); this.events.onImpact?.(v, imp); }

  _circles(v, out) {
    const a = v.spec.len / 2 - v.radius, fx = Math.sin(v.h), fz = Math.cos(v.h);
    out[0][0] = v.pos.x + fx * a; out[0][1] = v.pos.z + fz * a;
    out[1][0] = v.pos.x - fx * a; out[1][1] = v.pos.z - fz * a;
    return out;
  }

  _collideWorld(v) {
    const r = v.radius, a = v.spec.len / 2 - r, fx = Math.sin(v.h), fz = Math.cos(v.h), p = this._p;
    let hit = 0;
    for (const s of [a, -a]) {
      p.set(v.pos.x + fx * s, 0.5, v.pos.z + fz * s);
      const ox = p.x, oz = p.z;
      this.world.collideCircle(p, r);
      const dx = p.x - ox, dz = p.z - oz;
      if (dx || dz) {
        v.pos.x += dx; v.pos.z += dz;
        const l = Math.hypot(dx, dz), nx = dx / l, nz = dz / l, vn = v.vx * nx + v.vz * nz;
        if (vn < 0) { v.vx -= nx * vn * 1.3; v.vz -= nz * vn * 1.3; hit = Math.max(hit, -vn); }
      }
    }
    const bx = v.pos.x, bz = v.pos.z;
    this.world.clampToLand(v.pos);
    if (v.pos.x !== bx) { hit = Math.max(hit, Math.abs(v.vx)); v.vx *= -0.3; }
    if (v.pos.z !== bz) { hit = Math.max(hit, Math.abs(v.vz)); v.vz *= -0.3; }
    return hit;
  }

  _collidePairs() {
    const L = this.list;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (Math.abs(a.pos.x - b.pos.x) > 9 || Math.abs(a.pos.z - b.pos.z) > 9) continue;
      const ca = this._circles(a, this.ca), cb = this._circles(b, this.cb), rr = a.radius + b.radius;
      const ma = a.spec.mass, mb = b.spec.mass, tot = ma + mb;
      for (const p of ca) for (const q of cb) {
        const dx = q[0] - p[0], dz = q[1] - p[1], d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = rr - d;
        a.pos.x -= nx * pen * mb / tot; a.pos.z -= nz * pen * mb / tot;
        b.pos.x += nx * pen * ma / tot; b.pos.z += nz * pen * ma / tot;
        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rel < 0) {
          const jmp = (-1.3 * rel) / (1 / ma + 1 / mb);
          a.vx -= (nx * jmp) / ma; a.vz -= (nz * jmp) / ma;
          b.vx += (nx * jmp) / mb; b.vz += (nz * jmp) / mb;
          if (-rel > 4) { this._impact(a, (-rel * mb / tot) * 1.4); this._impact(b, (-rel * ma / tot) * 1.4); }
        }
      }
    }
  }

  _collidePlayer(P) {
    for (const v of this.list) {
      if (Math.abs(v.pos.x - P.pos.x) > 6 || Math.abs(v.pos.z - P.pos.z) > 6 || P.pos.y > 1.8) continue;
      for (const c of this._circles(v, this.ca)) {
        const dx = P.pos.x - c[0], dz = P.pos.z - c[1], d = Math.hypot(dx, dz), rr = v.radius + 0.4;
        if (d >= rr || d < 1e-6) continue;
        const nx = dx / d, nz = dz / d;
        P.pos.x = c[0] + nx * rr; P.pos.z = c[1] + nz * rr;
        const app = v.vx * nx + v.vz * nz;
        if (app > 5) {
          P.health -= app * 3;
          P.vel.x = nx * app * 0.8 + v.vx * 0.4; P.vel.z = nz * app * 0.8 + v.vz * 0.4;
          P.vy = Math.min(8, app * 0.5); P.onGround = false;
          this.events.onHitPlayer?.(app);
        }
      }
    }
  }

  _damageFx(v, dt) {
    if (v.state === 'wreck') {
      v.wreckT += dt;
      if (v.wreckT < 20 && Math.random() < dt * 5) this.fx.smoke(v.pos.x, 1.2, v.pos.z, true);
      return;
    }
    if (v.state === 'ok' && v.health < 150) v.state = 'burning';
    const fx = Math.sin(v.h), fz = Math.cos(v.h), a = v.spec.len / 2 - 0.9;
    const ex = v.pos.x + fx * a, ez = v.pos.z + fz * a, ey = v.type === 'truck' ? 2.4 : 1.1;
    if (v.health < 450 && Math.random() < dt * (v.health < 250 ? 14 : 6)) this.fx.smoke(ex, ey, ez, v.health < 250);
    if (v.state === 'burning') {
      v.health -= 50 * dt;
      if (Math.random() < dt * 30) this.fx.fire(ex, ey, ez);
      if (v.health <= -100) this.explode(v);
    }
  }

  explode(v) {
    v.state = 'wreck'; v.wreckT = 0; v.ai = null; v.setPaint(0x161616);
    v.vx *= 0.3; v.vz *= 0.3;
    this.fx.explosion(v.pos.x, 1, v.pos.z);
    for (const o of this.list) {
      if (o === v) continue;
      const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z, d = Math.hypot(dx, dz);
      if (d < 9 && d > 0.01) {
        o.damage((9 - d) * 90);
        const k = ((9 - d) * 1.2) / o.spec.mass;
        o.vx += (dx / d) * k; o.vz += (dz / d) * k;
      }
    }
    this.events.onExplode?.(v);
  }

  _ai(v, dt, P) {
    const a = v.ai, sp = v.speed, c = v.ctrl || (v.ctrl = { throttle: 0, steer: 0, brake: false, handbrake: false });
    let target = a.cruise, ax, az;
    if (a.phase === 'seg') {
      const stopAlong = a.node * BLOCK - a.dir * (roadHalf(a.node) + 2.5);
      const along = a.axis === 'v' ? v.pos.z : v.pos.x;
      const remain = (stopAlong - along) * a.dir;
      const look = Math.max(2, Math.min(remain, 5 + Math.abs(sp) * 0.5));
      [ax, az] = lanePos(a.axis, a.k, a.dir, along + a.dir * look, a.lane);
      const kx = a.axis === 'v' ? a.k : a.node, kz = a.axis === 'v' ? a.node : a.k;
      const st = lightState(kx, kz, a.axis, this.time);
      const mustStop = st === 'r' || (st === 'y' && remain > Math.abs(sp) * 0.7);
      if (mustStop && remain > -1) target = Math.min(target, Math.sqrt(Math.max(0, remain - 0.5) * 10));
      if (remain < 1.5 && (!mustStop || remain < -1)) this._chooseNext(v);   // overshot the line → commit
    } else {
      [ax, az] = a.entry;
      target = Math.min(target, a.turnSpeed);
      if (Math.hypot(ax - v.pos.x, az - v.pos.z) < 3.5) a.phase = 'seg';
    }
    // car-following: anything in my lane ahead (vehicles and the player on foot)
    const fx = Math.sin(v.h), fz = Math.cos(v.h);
    let gap = Infinity, playerBlock = false;
    const check = (x, z, len, isPlayer) => {
      const dx = x - v.pos.x, dz = z - v.pos.z, al = dx * fx + dz * fz;
      if (al <= 0 || al > 32) return;
      if (Math.abs(dx * fz - dz * fx) > 2.2) return;
      const g = al - (len + v.spec.len) / 2;
      if (g < gap) { gap = g; playerBlock = isPlayer; }
    };
    for (const o of this.list) if (o !== v) check(o.pos.x, o.pos.z, o.spec.len, o.driver === 'player');
    if (!P.vehicle) check(P.pos.x, P.pos.z, 0.6, true);
    if (gap < Infinity) target = Math.min(target, Math.max(0, gap - 2.5) * 0.9);
    if (playerBlock && gap < 8 && Math.abs(sp) < 1) {
      a.honkT = (a.honkT || 0) + dt;
      if (a.honkT > 2.5) { a.honkT = -4; this.events.onHonk?.(v); }
    }
    const diff = wrap(Math.atan2(ax - v.pos.x, az - v.pos.z) - v.h);
    c.steer = clamp(-diff * 2.2, -1, 1);
    const e = target - sp;
    c.throttle = e > 0 ? clamp(e * 0.4, 0, 1) : 0;
    c.brake = e < -1.5;
    if (target > 2 && Math.abs(sp) < 0.5 && !playerBlock) a.stuck += dt; else a.stuck = 0;
    if (a.stuck > 8) v.wantDespawn = true;
    return c;
  }

  _chooseNext(v) {
    const a = v.ai, kx = a.axis === 'v' ? a.k : a.node, kz = a.axis === 'v' ? a.node : a.k;
    const arms = nodeArms(kx, kz), opts = [];
    const straight = a.axis === 'v' ? (a.dir > 0 ? arms.s : arms.n) : a.dir > 0 ? arms.e : arms.w;
    if (straight) opts.push({ axis: a.axis, k: a.k, dir: a.dir, w: 3 });
    if (a.axis === 'v') { if (arms.e) opts.push({ axis: 'h', k: kz, dir: 1, w: 1 }); if (arms.w) opts.push({ axis: 'h', k: kz, dir: -1, w: 1 }); }
    else { if (arms.s) opts.push({ axis: 'v', k: kx, dir: 1, w: 1 }); if (arms.n) opts.push({ axis: 'v', k: kx, dir: -1, w: 1 }); }
    if (!opts.length) opts.push({ axis: a.axis, k: a.k, dir: -a.dir, w: 1 });
    let r = Math.random() * opts.reduce((s, o) => s + o.w, 0), o = opts[0];
    for (const op of opts) { r -= op.w; if (r <= 0) { o = op; break; } }
    const isStraight = o.axis === a.axis && o.dir === a.dir;
    const nodeAlong = o.axis === 'v' ? kz * BLOCK : kx * BLOCK;
    const crossHalf = o.axis === 'v' ? roadHalf(kz) : roadHalf(kx);
    a.lane = laneOff(o.k);
    a.entry = lanePos(o.axis, o.k, o.dir, nodeAlong + o.dir * (crossHalf + 3), a.lane);
    a.axis = o.axis; a.k = o.k; a.dir = o.dir;
    a.node = (o.axis === 'v' ? kz : kx) + o.dir;
    a.cruise = roadHalf(o.k) > 7 ? 17 : 13;
    a.phase = 'turn'; a.turnSpeed = isStraight ? a.cruise : 7;
  }

  _spawnTick(P, camera, initial) {
    const q = this.q, px = P.pos.x, pz = P.pos.z;
    this._m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this._m);
    let traffic = 0, parked = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i];
      if (v.driver === 'player') continue;
      const d = Math.hypot(v.pos.x - px, v.pos.z - pz);
      const visible = this.frustum.containsPoint(this._v.set(v.pos.x, 1, v.pos.z));
      if (d > (v.persistent ? 500 : q.despawnR) || (v.wantDespawn && d > 40 && !visible) || (v.state === 'wreck' && v.wreckT > 45 && !visible)) {
        this.release(v); continue;
      }
      if (v.ai && v.ai.mode !== 'chase') traffic++; else if (v.parked && !v.persistent) parked++;
    }
    for (let t = 0; t < 4 && traffic < q.traffic; t++) if (this._trySpawn(px, pz, false, initial)) traffic++;
    for (let t = 0; t < 3 && parked < q.parked; t++) if (this._trySpawn(px, pz, true, initial)) parked++;
  }

  _trySpawn(px, pz, parked, initial, forceType = null, band = null, keepAI = false) {
    const R = this.q.spawnR, ang = Math.random() * Math.PI * 2;
    const r = band ? band[0] + Math.random() * (band[1] - band[0])
      : initial ? 20 + Math.random() * R * 0.8 : parked ? 30 + Math.random() * R * 0.6 : R * 0.45 + Math.random() * R * 0.55;
    const x = px + Math.cos(ang) * r, z = pz + Math.sin(ang) * r;
    const axis = Math.random() < 0.5 ? 'v' : 'h';
    const k = Math.round((axis === 'v' ? x : z) / BLOCK), along = axis === 'v' ? z : x;
    if (!segExists(axis, k, along)) return false;
    const rel = ((along % BLOCK) + BLOCK) % BLOCK;
    if (rel < 16 || rel > BLOCK - 16) return false;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const [sx, sz] = lanePos(axis, k, dir, along, parked ? parkOff(k) : laneOff(k));
    if (!onLand(sx, sz)) return false;
    if (!initial && this.frustum.containsPoint(this._v.set(sx, 1, sz))) return null;
    for (const o of this.list) if (Math.abs(o.pos.x - sx) < 10 && Math.abs(o.pos.z - sz) < 10) return null;
    const v = this.acquire(forceType || pickType(district(sx, sz), parked));
    const h = headingOf(axis, dir);
    const paint = forceType === 'police' ? 0x1d2b4a : forceType === 'swat' ? 0x151515 : forceType === 'army' ? 0x4b5320 : PAINTS[(Math.random() * PAINTS.length) | 0];
    v.reset(sx, sz, h, paint);
    if (forceType && !keepAI) return v;
    if (parked) v.parked = true;
    else {
      v.driver = 'ai';
      const cruise = roadHalf(k) > 7 ? 17 : 13;
      v.ai = { axis, k, dir, lane: laneOff(k), node: dir > 0 ? Math.ceil(along / BLOCK) : Math.floor(along / BLOCK), phase: 'seg', cruise, stuck: 0 };
      v.vx = Math.sin(h) * 9; v.vz = Math.cos(h) * 9;
    }
    return v;
  }
}
