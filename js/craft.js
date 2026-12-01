// Aircraft, boats and the player's drone. Crafts duck-type the Vehicle interface (pos, h, vx, vz, speed,
// spec, type, state, health, damage, radius) so enter/exit, camera, HUD and trading work unchanged.
// Controls (ctrl): throttle = stick Y (W/S), steer = stick X (A/D), up = Space / THR+, down = Shift / THR−.
//  Plane: up/down change engine power, W climb / S dive (S brakes on the ground), A/D bank & turn.
//  Heli:  up/down = collective (rise/sink), W/S tilt forward/back, A/D yaw.
//  Boat:  drives like a car on water.
import * as THREE from 'three';
import { onLand } from './citymap.js';
import { clamp } from './utils.js';

export const CRAFT = {
  plane: { name: 'Skylark',  len: 9,   wid: 2.2, camDist: 17, camH: 3,   max: 85 },
  heli:  { name: 'Hornet',   len: 9,   wid: 2.6, camDist: 13, camH: 2.6, max: 45 },
  boat:  { name: 'Riptide',  len: 6.5, wid: 2.4, camDist: 10, camH: 2.2, max: 32 },
};
export const HANGAR_SHOP = [['plane', 90000], ['heli', 120000]];
const M = c => new THREE.MeshLambertMaterial({ color: c });

function build(type, color) {
  const g = new THREE.Group(), body = M(color), dark = M(0x222222), glass = M(0x9fd0ff), white = M(0xeeeeee);
  const add = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  let rotor = null;
  if (type === 'plane') {
    add(1.4, 1.4, 8, body, 0, 1.4, 0); add(1.2, 0.6, 1.6, glass, 0, 2.2, 1.6);
    add(11, 0.18, 1.8, white, 0, 1.5, 0.4); add(4, 0.15, 1.1, white, 0, 1.6, -3.6); add(0.15, 1.6, 1.1, body, 0, 2.4, -3.6);
    rotor = add(0.15, 2.2, 0.12, dark, 0, 1.4, 4.05);
    add(0.2, 0.9, 0.2, dark, 1.2, 0.45, 0.5); add(0.2, 0.9, 0.2, dark, -1.2, 0.45, 0.5); add(0.2, 0.7, 0.2, dark, 0, 0.35, 3);
  } else if (type === 'heli') {
    add(2.2, 2, 4.4, body, 0, 1.6, 0); add(1.9, 1.1, 1.4, glass, 0, 1.9, 2.1); add(0.4, 0.5, 5, body, 0, 2, -4.4);
    add(0.2, 1.4, 0.8, white, 0, 2.6, -6.8); add(0.15, 0.15, 3.6, dark, 0.9, 0.3, 0); add(0.15, 0.15, 3.6, dark, -0.9, 0.3, 0);
    rotor = add(11, 0.08, 0.4, dark, 0, 2.85, 0);
  } else {
    add(2.4, 0.8, 6.5, body, 0, 0.4, 0); add(1.8, 0.5, 1.6, glass, 0, 1.05, 0.6); add(2.2, 0.3, 0.6, white, 0, 0.9, -3.1);
  }
  return { g, rotor };
}

export class Craft {
  constructor(type, scene, color = 0xd35400) {
    this.type = type; this.spec = CRAFT[type];
    const b = build(type, color); this.group = b.g; this.rotor = b.rotor; scene.add(this.group);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.h = 0; this.pitch = 0; this.roll = 0; this.fwd = 0; this.throttle = 0; this.steer = 0; this.slip = 0;
    this.health = 1000; this.state = 'ok'; this.driver = null; this.radius = this.spec.wid / 2;
    this.onGround = true; this.persistent = true; this.siren = false; this.flat = false; this.parked = true; this.color = color; this.t = 0;
  }
  get vx() { return this.vel.x; } get vz() { return this.vel.z; }
  get speed() { return this.type === 'boat' ? this.fwd : Math.hypot(this.vel.x, this.vel.y, this.vel.z); }
  get airborne() { return this.type !== 'boat' && !this.onGround; }
  damage(n) { if (this.state === 'ok') this.health -= n; }
  setPaint() { /* aircraft keep their livery */ }

  update(dt, c, G, flyBonus = 0) {
    this.t += dt;
    if (this.state !== 'ok') { if (this.state === 'sinking') { this.pos.y -= dt * 0.8; this.group.position.copy(this.pos); } return; }
    if (this.health <= 0) { this.crash(G); return; }
    if (!c) c = { throttle: 0, steer: 0, up: false, down: false };
    if (this.type === 'plane') this._plane(dt, c, G, flyBonus);
    else if (this.type === 'heli') this._heli(dt, c, G, flyBonus);
    else this._boat(dt, c, G);
    this.group.position.copy(this.pos);
    if (this.type === 'boat') this.group.position.y = Math.sin(this.t * 1.6) * 0.08 - 0.15;
    this.group.rotation.set(this.type === 'plane' ? -this.pitch : this.pitch, this.h, this.roll, 'YXZ');
    if (this.rotor) {
      if (this.type === 'plane') this.rotor.rotation.z += dt * 40 * this.throttle;
      else this.rotor.rotation.y += dt * (this.onGround && !this.driver ? 2 : 28);
    }
  }

  _plane(dt, c, G, bonus) {
    const s = this.spec;
    this.throttle = clamp(this.throttle + ((c.up ? 1 : 0) - (c.down ? 1 : 0)) * 0.6 * dt, 0, 1);
    let sp = this.fwd;
    sp += (this.throttle * s.max - sp) * 0.25 * dt - Math.sin(this.pitch) * 9.8 * dt;
    if (this.onGround) {
      if (c.throttle < -0.2) sp -= 14 * dt;
      sp = Math.max(0, sp);
      this.h -= c.steer * 0.7 * dt * clamp(sp / 8, 0, 1);
      this.pitch = 0; this.roll = 0;
      if (sp > 32 && c.throttle > 0.3) { this.pitch = 0.2; this.onGround = false; }
    } else {
      this.pitch = clamp(this.pitch + c.throttle * 0.9 * dt, -0.9, 0.9);
      this.roll += (c.steer * 0.9 - this.roll) * 2 * dt;
      this.h -= this.roll * 1.1 * (1 + bonus) * dt;
      if (sp < 26) this.pitch -= (26 - sp) * 0.03 * dt;     // stall: the nose drops
    }
    this.fwd = sp;
    const cp = Math.cos(this.pitch);
    this.vel.set(Math.sin(this.h) * cp * sp, Math.sin(this.pitch) * sp, Math.cos(this.h) * cp * sp);
    this.pos.addScaledVector(this.vel, dt);
    if (this.pos.y <= 0) {
      if (!this.onGround) {
        if (this.vel.y < -7 || Math.abs(this.roll) > 0.5 || !onLand(this.pos.x, this.pos.z)) { this.crash(G); return; }
        this.onGround = true; this.pitch = 0;
      }
      this.pos.y = 0;
      if (!onLand(this.pos.x, this.pos.z)) { this.crash(G); return; }
    }
    if (G.world.pointBlocked(this.pos.x, this.pos.y + 1.2, this.pos.z)) {
      if (this.onGround && sp < 12) { this.pos.addScaledVector(this.vel, -dt * 2); this.fwd = 0; }
      else this.crash(G);
    }
  }

  _heli(dt, c, G, bonus) {
    const up = (c.up ? 1 : 0) - (c.down ? 1 : 0);
    if (this.onGround && up <= 0 && this.driver) { this.vel.set(0, 0, 0); this.pos.y = 0; this.pitch = 0; this.roll = 0; this.fwd = 0; return; }
    if (!this.driver) { // unmanned: settle down
      if (this.onGround) return;
      this.vel.y = Math.max(this.vel.y - 6 * dt, -8);
    } else {
      this.onGround = false;
      this.vel.y += (up * 9 - this.vel.y) * 2 * dt;
      this.h -= c.steer * 1.3 * (1 + bonus) * dt;
      const a = c.throttle * 16;
      this.vel.x += Math.sin(this.h) * a * dt; this.vel.z += Math.cos(this.h) * a * dt;
    }
    this.vel.x *= 1 - 0.7 * dt; this.vel.z *= 1 - 0.7 * dt;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > this.spec.max) { this.vel.x *= this.spec.max / hs; this.vel.z *= this.spec.max / hs; }
    this.fwd = hs;
    this.pitch += (c.throttle * 0.25 - this.pitch) * 3 * dt;
    this.roll += (c.steer * 0.12 - this.roll) * 3 * dt;
    const ox = this.pos.x, oy = this.pos.y, oz = this.pos.z;
    this.pos.addScaledVector(this.vel, dt);
    if (this.pos.y <= 0) {
      this.pos.y = 0;
      if (this.vel.y < -9) this.damage(400);
      if (!onLand(this.pos.x, this.pos.z)) { this.crash(G); return; }
      this.vel.y = 0;
      if (hs < 3) this.onGround = true;
    }
    if (G.world.pointBlocked(this.pos.x, this.pos.y + 1.5, this.pos.z)) {
      this.pos.set(ox, oy, oz);
      const imp = this.vel.length();
      this.vel.multiplyScalar(-0.4);
      this.damage(imp * 25);
      G.audio.crash(imp, 0);
    }
  }

  _boat(dt, c, G) {
    const s = this.spec, fx = Math.sin(this.h), fz = Math.cos(this.h), rx = -fz, rz = fx;
    let vf = this.vel.x * fx + this.vel.z * fz, vs = this.vel.x * rx + this.vel.z * rz;
    if (c.throttle > 0) vf += 8 * c.throttle * (1 - vf / s.max) * dt;
    else if (c.throttle < 0) vf += 5 * c.throttle * dt;
    vf -= vf * 0.35 * dt;
    vs *= Math.exp(-1.6 * dt);
    this.h -= c.steer * 1.1 * dt * clamp(Math.abs(vf) / 5, 0, 1) * Math.sign(vf || 1);
    this.vel.set(fx * vf + rx * vs, 0, fz * vf + rz * vs);
    this.fwd = vf; this.slip = Math.abs(vs);
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    if (onLand(nx, nz) || Math.abs(nx) > 1900 || Math.abs(nz) > 1900) {
      const imp = Math.abs(vf);
      this.vel.multiplyScalar(-0.3); this.fwd = -vf * 0.3;
      if (imp > 8) { this.damage(imp * 20); G.audio.crash(imp, 0); }
    } else { this.pos.x = nx; this.pos.z = nz; }
    this.pos.y = 0;
    this.pitch = -clamp(vf / s.max, 0, 1) * 0.12;
    this.roll = c.steer * 0.08 * clamp(Math.abs(vf) / 10, 0, 1);
    if (Math.abs(vf) > 6 && Math.random() < 0.5) G.particles.smoke(this.pos.x - fx * 3, 0.2, this.pos.z - fz * 3);
  }

  crash(G) {
    this.state = this.type === 'boat' ? 'sinking' : 'wreck';
    this.vel.set(0, 0, 0);
    G.combat.explode(this.pos.x, Math.max(1, this.pos.y), this.pos.z, 9, 180, 'npc');
    this.group.traverse(o => { if (o.material) o.material = M(0x1a1a1a); });
    if (G.player.vehicle === this) G.player.health = 0;
  }
}

// Player drone: scout (marks hostiles on the minimap) or attack (light gun). Range 250 m, battery 90 s.
export class PlayerDrone {
  constructor(scene) {
    const g = new THREE.Group(), add = (w, h, d, c, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); o.position.set(x, y, z); g.add(o); return o; };
    add(0.5, 0.2, 0.5, 0x333333); add(1.4, 0.05, 0.1, 0x111111).rotation.y = Math.PI / 4; add(1.4, 0.05, 0.1, 0x111111).rotation.y = -Math.PI / 4;
    add(0.1, 0.1, 0.1, 0x33ff66, 0, 0.12, 0.2);
    g.visible = false; scene.add(g);
    this.group = g; this.pos = new THREE.Vector3(); this.active = false; this.battery = 0; this.cool = 0; this.scanT = 0;
    this.h = 0; this.spec = { name: 'Drone', camDist: 3.5, camH: 0.3, max: 18 }; this.type = 'drone'; this.vel = new THREE.Vector3();
  }
  get speed() { return this.vel.length(); }
  launch(G) {
    const P = G.player.pos;
    this.pos.set(P.x, P.y + 2.2, P.z); this.vel.set(0, 0, 0); this.h = G.player.facing;
    this.active = true; this.battery = 90; this.group.visible = true;
    G.ui.toast(`${G.economy.drone === 'attack' ? 'Attack' : 'Scout'} drone up — ENTER/E or G to recall`, 2.5);
  }
  recall(G) { this.active = false; this.group.visible = false; G.rig.first = true; }

  update(dt, G) {
    if (!this.active) return;
    const inp = G.input, yaw = G.rig.yaw, P = G.player.pos;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const up = (inp.rawHeld('jump') || inp.rawHeld('brake') ? 1 : 0) - (inp.rawHeld('sprint') || inp.rawHeld('handbrake') ? 1 : 0);
    const tx = (fx * inp.move.y + rx * inp.move.x) * 18, tz = (fz * inp.move.y + rz * inp.move.x) * 18;
    this.vel.x += (tx - this.vel.x) * 4 * dt; this.vel.z += (tz - this.vel.z) * 4 * dt; this.vel.y += (up * 8 - this.vel.y) * 4 * dt;
    const ox = this.pos.x, oy = this.pos.y, oz = this.pos.z;
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = clamp(this.pos.y, 0.8, 80);
    if (G.world.pointBlocked(this.pos.x, this.pos.y, this.pos.z)) { this.pos.set(ox, oy, oz); this.vel.multiplyScalar(-0.3); }
    const d = Math.hypot(this.pos.x - P.x, this.pos.z - P.z);
    if (d > 250) { this.pos.x = P.x + (this.pos.x - P.x) * 250 / d; this.pos.z = P.z + (this.pos.z - P.z) * 250 / d; }
    if (Math.hypot(this.vel.x, this.vel.z) > 0.5) this.h = Math.atan2(this.vel.x, this.vel.z);
    this.group.position.copy(this.pos); this.group.rotation.set(0, this.h, 0);
    this.cool -= dt;
    if (G.economy.drone === 'attack' && inp.isHeld('fire') && this.cool <= 0) {
      this.cool = 0.15;
      const dir = new THREE.Vector3(); G.camera.getWorldDirection(dir);
      const hit = G.combat.hitscan(G.camera.position, dir, 200, 'player', this.pos.distanceTo(G.camera.position) + 0.5);
      G.combat.applyHit(hit, 12, 'player', dir);
      G.combat.tracer(this.pos, hit.point);
      G.audio.gunshot(0);
      G.police.crime(3, this.pos);
    }
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 1;
      let n = 0;
      for (const p of G.peds.list) if (p.alive && p.kind !== 'civ' && p.pos.distanceTo(this.pos) < 120) { p.spotted = 8; n++; }
      if (n && !this._told) { this._told = true; G.ui.toast(`Drone spotted ${n} armed targets`, 1.5); }
    }
    if ((this.battery -= dt) <= 0) { G.ui.toast('Drone battery empty', 1.5); this.recall(G); }
  }
}

// Owns all crafts; keeps a plane + helicopter at the airport and boats at the marinas when you are nearby.
export class Fleet {
  constructor(G) {
    this.G = G; this.list = [];
    this.homes = [
      { type: 'plane', x: -650, z: 0, h: -Math.PI / 2, color: 0xd35400 },
      { type: 'heli', x: -650, z: 45, h: -Math.PI / 2, color: 0x1f6feb },
      { type: 'boat', x: 963, z: 0, h: 0, color: 0xecf0f1 },
      { type: 'boat', x: 0, z: 803.5, h: Math.PI / 2, color: 0xc0392b },
    ];
    this.checkT = 0;
  }
  spawn(type, x, z, h, color, y = 0) {
    const c = new Craft(type, this.G.scene, color);
    c.pos.set(x, y, z); c.h = h; c.update(0, null, this.G);
    this.list.push(c);
    return c;
  }
  findEnterable(p) {
    let best = null, bd = 1e9;
    for (const c of this.list) {
      if (c.state !== 'ok' || c.driver) continue;
      const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
      if (d < c.spec.len / 2 + 3.5 && d < bd && (c.type !== 'boat' || d < 7)) { bd = d; best = c; }
    }
    return best;
  }
  update(dt, ctrl, flyBonus) {
    const G = this.G, P = G.player.pos;
    for (const c of this.list) c.update(dt, c.driver === 'player' ? ctrl : null, G, flyBonus);
    if ((this.checkT -= dt) > 0) return;
    this.checkT = 2;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if (c.state !== 'ok' && Math.hypot(c.pos.x - P.x, c.pos.z - P.z) > 120 && c !== G.player.vehicle) { G.scene.remove(c.group); this.list.splice(i, 1); }
    }
    for (const h of this.homes) {
      if (Math.hypot(h.x - P.x, h.z - P.z) > 400) continue;
      const near = this.list.some(c => c.type === h.type && Math.hypot(c.pos.x - h.x, c.pos.z - h.z) < 30);
      if (!near && Math.hypot(h.x - P.x, h.z - P.z) > 60) this.spawn(h.type, h.x, h.z, h.h, h.color);
    }
  }
}
