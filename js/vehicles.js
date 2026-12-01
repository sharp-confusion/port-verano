// Vehicle types, low-poly meshes (1 draw call per vehicle: body + glass + lamps + wheels merged,
// colored with vertex colors) and arcade handling (bicycle-ish model with lateral grip / drifting).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from './utils.js';
import { RAMPS } from './data.js';

// Height of the ramp surface under (x,z) (0 if none); remembers the ramp and its slope on the vehicle.
function rampHeight(v) {
  for (let i = 0; i < RAMPS.length; i++) {
    const r = RAMPS[i], dx = v.pos.x - r.x, dz = v.pos.z - r.z;
    if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue;
    const sh = Math.sin(r.h), ch = Math.cos(r.h), along = dx * sh + dz * ch, lat = dx * ch - dz * sh;
    if (Math.abs(lat) < r.W / 2 && along > -r.L / 2 && along < r.L / 2) {
      v.lastRamp = i;
      v.rampVy = (v.vx * sh + v.vz * ch) * (r.H / r.L);
      return ((along + r.L / 2) / r.L) * r.H;
    }
  }
  return 0;
}

// max m/s, accel/brake m/s², grip = lateral slip decay rate, steer = rad/s at full lock
export const SPECS = {
  sedan:  { name: 'Corsair',   len: 4.4, wid: 1.9,  max: 38, accel: 9,  brake: 22, grip: 7,   steer: 2.0, mass: 1,    camDist: 7.5, camH: 1.7 },
  sports: { name: 'Velox GT',  len: 4.3, wid: 1.95, max: 52, accel: 14, brake: 26, grip: 8.5, steer: 2.2, mass: 0.9,  camDist: 7.2, camH: 1.5 },
  van:    { name: 'Packmule',  len: 5.0, wid: 2.1,  max: 32, accel: 6.5, brake: 18, grip: 6,  steer: 1.7, mass: 1.5,  camDist: 8.5, camH: 2.2 },
  truck:  { name: 'Haulstar',  len: 6.8, wid: 2.4,  max: 28, accel: 5,  brake: 15, grip: 5.5, steer: 1.4, mass: 2.4,  camDist: 11,  camH: 2.8 },
  moto:   { name: 'Wasp 600',  len: 2.1, wid: 0.8,  max: 48, accel: 15, brake: 24, grip: 9,   steer: 2.8, mass: 0.45, camDist: 5.2, camH: 1.5 },
  police: { name: 'Interceptor', len: 4.5, wid: 1.95, max: 46, accel: 12, brake: 24, grip: 8, steer: 2.1, mass: 1.1, camDist: 7.5, camH: 1.7, base: 'sedan', bar: true },
  swat:   { name: 'Bulwark',   len: 5.2, wid: 2.2,  max: 36, accel: 8,  brake: 20, grip: 6.5, steer: 1.7, mass: 1.9,  camDist: 9,   camH: 2.3, base: 'van', bar: true },
  army:   { name: 'Mule 6x6',  len: 7.0, wid: 2.5,  max: 30, accel: 6,  brake: 16, grip: 6,   steer: 1.4, mass: 3,    camDist: 11,  camH: 2.9, base: 'truck', cargo: 0x4b5320 },
  hatch:  { name: 'Pip',       len: 3.8, wid: 1.75, max: 34, accel: 8.5, brake: 21, grip: 7.2, steer: 2.2, mass: 0.85, camDist: 7,   camH: 1.6 },
  suv:    { name: 'Ridgeback', len: 4.8, wid: 2.0,  max: 37, accel: 8,  brake: 20, grip: 6.5, steer: 1.8, mass: 1.4,  camDist: 8.2, camH: 2.0 },
  pickup: { name: 'Dustrunner', len: 5.3, wid: 2.0, max: 35, accel: 8,  brake: 19, grip: 6.2, steer: 1.7, mass: 1.5,  camDist: 8.5, camH: 2.1 },
  muscle: { name: 'Thunderhoof', len: 4.7, wid: 2.0, max: 49, accel: 13, brake: 22, grip: 6.6, steer: 2.0, mass: 1.15, camDist: 7.6, camH: 1.6 },
  taxi:   { name: 'Cabbie',    len: 4.4, wid: 1.9,  max: 38, accel: 9,  brake: 22, grip: 7,   steer: 2.0, mass: 1,    camDist: 7.5, camH: 1.7, base: 'sedan', paintFix: 0xf1c40f, roofSign: true },
  limo:   { name: 'Stretchline', len: 7.2, wid: 2.0, max: 36, accel: 7, brake: 18, grip: 6.5, steer: 1.5, mass: 1.8,  camDist: 10,  camH: 2.0, paintFix: 0x111111 },
  bus:    { name: 'Metroliner', len: 10, wid: 2.5,  max: 26, accel: 4.5, brake: 14, grip: 5.5, steer: 1.2, mass: 3.2, camDist: 13,  camH: 3.4, paintFix: 0x2e86c1 },
};
const LB_R = -2, LB_B = -3;
export const PAINTS = [0xc0392b, 0x2e86c1, 0xecf0f1, 0x1c1c1c, 0x7f8c8d, 0xf1c40f, 0x27ae60, 0x8e44ad, 0xd35400, 0x16a085, 0x95a5a6, 0x34495e];

const P = -1; // "paint" marker
const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
const bases = {};

function box(w, h, d, x, y, z, c) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return [g, c]; }
function wheel(r, w, x, z) { const g = new THREE.CylinderGeometry(r, r, w, 10); g.rotateZ(Math.PI / 2); g.translate(x, r, z); return [g, 0x181818]; }

function partsFor(type) {
  const s = SPECS[type];
  if (s.base) {
    const parts = basicParts(s.base, s);
    if (s.bar) {
      const y = s.base === 'van' ? 2.22 : 1.6;
      parts.push(box(0.6, 0.16, 0.3, -0.33, y, -0.2, LB_R), box(0.6, 0.16, 0.3, 0.33, y, -0.2, LB_B));
    }
    if (s.roofSign) parts.push(box(0.75, 0.24, 0.32, 0, 1.66, -0.2, 0xffe680));
    return parts;
  }
  return basicParts(type, s);
}

function basicParts(type, s) {
  const L = s.len, W = s.wid, G = 0x22313f, HL = 0xfff4c2, TL = 0xb3121c, TR = 0x2a2a2a;
  const lamps = (y, ins = 0.35) => [
    box(0.42, 0.16, 0.06, W / 2 - ins, y, L / 2 + 0.02, HL), box(0.42, 0.16, 0.06, -(W / 2 - ins), y, L / 2 + 0.02, HL),
    box(0.4, 0.14, 0.06, W / 2 - ins, y, -L / 2 - 0.02, TL), box(0.4, 0.14, 0.06, -(W / 2 - ins), y, -L / 2 - 0.02, TL)];
  const wheels4 = (r, ins = 0.85) => {
    const x = W / 2 - 0.12;
    return [wheel(r, 0.26, x, L / 2 - ins), wheel(r, 0.26, -x, L / 2 - ins), wheel(r, 0.26, x, -L / 2 + ins), wheel(r, 0.26, -x, -L / 2 + ins)];
  };
  switch (type) {
    case 'sedan': return [box(W, 0.62, L, 0, 0.66, 0, P), box(W * 0.86, 0.5, L * 0.48, 0, 1.22, -0.2, G), box(W * 0.84, 0.08, L * 0.42, 0, 1.5, -0.2, P),
      box(W + 0.04, 0.16, 0.14, 0, 0.42, L / 2, TR), box(W + 0.04, 0.16, 0.14, 0, 0.42, -L / 2, TR), ...lamps(0.78), ...wheels4(0.36)];
    case 'sports': return [box(W, 0.5, L, 0, 0.55, 0, P), box(W * 0.78, 0.4, L * 0.36, 0, 0.98, -0.25, G), box(W * 0.76, 0.06, L * 0.3, 0, 1.2, -0.3, P),
      box(W, 0.06, 0.4, 0, 1.05, -L / 2 + 0.25, P), box(0.08, 0.25, 0.08, 0.6, 0.88, -L / 2 + 0.25, TR), box(0.08, 0.25, 0.08, -0.6, 0.88, -L / 2 + 0.25, TR),
      ...lamps(0.62), ...wheels4(0.34, 0.8)];
    case 'van': return [box(W, 1.75, L, 0, 1.3, 0, P), box(W * 0.92, 0.62, 0.08, 0, 1.7, L / 2 + 0.02, G),
      box(0.06, 0.5, 1.0, W / 2 + 0.01, 1.7, L / 2 - 0.8, G), box(0.06, 0.5, 1.0, -W / 2 - 0.01, 1.7, L / 2 - 0.8, G),
      box(W + 0.04, 0.18, 0.14, 0, 0.5, L / 2, TR), ...lamps(0.85), ...wheels4(0.4, 0.9)];
    case 'truck': return [box(W * 0.8, 0.35, L, 0, 0.6, 0, TR), box(W, 1.7, 1.9, 0, 1.55, L / 2 - 0.95, P), box(W * 0.9, 0.7, 0.08, 0, 1.95, L / 2 + 0.02, G),
      box(W, 2.4, L - 2.3, 0, 2.0, -1.15, s.cargo || 0xe6e6e6), ...lamps(0.95, 0.4), ...wheels4(0.5, 1.0)];
    case 'hatch': return [box(W, 0.6, L, 0, 0.62, 0, P), box(W * 0.86, 0.52, L * 0.55, 0, 1.18, -0.25, G), box(W * 0.84, 0.08, L * 0.5, 0, 1.47, -0.25, P),
      box(W + 0.04, 0.16, 0.14, 0, 0.4, L / 2, TR), box(W + 0.04, 0.16, 0.14, 0, 0.4, -L / 2, TR), ...lamps(0.74, 0.3), ...wheels4(0.32, 0.7)];
    case 'suv': return [box(W, 0.85, L, 0, 0.88, 0, P), box(W * 0.9, 0.62, L * 0.62, 0, 1.6, -0.3, G), box(W * 0.9, 0.1, L * 0.6, 0, 1.96, -0.3, P),
      box(0.06, 0.06, L * 0.55, W * 0.4, 2.05, -0.3, TR), box(0.06, 0.06, L * 0.55, -W * 0.4, 2.05, -0.3, TR),
      box(W + 0.06, 0.22, 0.16, 0, 0.5, L / 2, TR), box(W + 0.06, 0.22, 0.16, 0, 0.5, -L / 2, TR), ...lamps(1.0), ...wheels4(0.45, 0.9)];
    case 'pickup': return [box(W, 0.8, L, 0, 0.88, 0, P), box(W * 0.9, 0.66, 1.7, 0, 1.6, 0.6, G), box(W * 0.9, 0.1, 1.7, 0, 1.96, 0.6, P),
      box(0.1, 0.42, 2.3, W / 2 - 0.05, 1.49, -1.35, P), box(0.1, 0.42, 2.3, -W / 2 + 0.05, 1.49, -1.35, P), box(W, 0.42, 0.1, 0, 1.49, -L / 2 + 0.05, P),
      box(W + 0.06, 0.2, 0.16, 0, 0.5, L / 2, TR), ...lamps(1.0), ...wheels4(0.45, 1.0)];
    case 'muscle': return [box(W, 0.55, L, 0, 0.6, 0, P), box(0.5, 0.14, 0.9, 0, 0.94, 1.2, TR), box(W * 0.8, 0.42, L * 0.34, 0, 1.08, -0.4, G),
      box(W * 0.78, 0.06, L * 0.3, 0, 1.31, -0.4, P), box(0.3, 0.02, L, 0.25, 0.885, 0, 0xf5f5f5), box(0.3, 0.02, L, -0.25, 0.885, 0, 0xf5f5f5),
      box(W + 0.04, 0.16, 0.14, 0, 0.42, L / 2, TR), box(W + 0.04, 0.16, 0.14, 0, 0.42, -L / 2, TR), ...lamps(0.66), ...wheels4(0.38, 0.85)];
    case 'limo': return [box(W, 0.6, L, 0, 0.64, 0, P), box(W * 0.86, 0.48, L * 0.7, 0, 1.18, -0.3, G), box(W * 0.84, 0.08, L * 0.66, 0, 1.44, -0.3, P),
      box(W + 0.04, 0.16, 0.14, 0, 0.42, L / 2, 0xbfbfbf), box(W + 0.04, 0.16, 0.14, 0, 0.42, -L / 2, 0xbfbfbf), ...lamps(0.76), ...wheels4(0.36, 1.0)];
    case 'bus': return [box(W, 2.6, L, 0, 1.65, 0, P), box(W + 0.02, 0.8, L * 0.84, 0, 2.25, -0.4, G), box(W * 0.9, 1.1, 0.08, 0, 2.0, L / 2 + 0.02, G),
      box(W + 0.02, 0.12, L, 0, 1.4, 0, 0xf5f5f5), box(1.6, 0.3, 0.06, 0, 3.05, L / 2 + 0.03, 0xffb020), ...lamps(0.9, 0.4), ...wheels4(0.55, 1.6)];
    default: return [box(0.3, 0.38, 1.3, 0, 0.72, 0, P), box(0.42, 0.3, 0.6, 0, 0.98, 0.2, P), box(0.32, 0.12, 0.7, 0, 1.0, -0.35, TR),
      box(0.8, 0.06, 0.06, 0, 1.18, 0.62, TR), box(0.2, 0.16, 0.06, 0, 1.02, 0.82, HL), box(0.16, 0.1, 0.06, 0, 0.92, -0.75, TL),
      wheel(0.33, 0.16, 0, 0.75), wheel(0.33, 0.16, 0, -0.75)];
  }
}

function getBase(type) {
  if (bases[type]) return bases[type];
  const geos = [], paint = [], barR = [], barB = [], c = new THREE.Color();
  let off = 0;
  for (const [g, col] of partsFor(type)) {
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    c.setHex(col === P ? 0xffffff : col === LB_R ? 0xff2020 : col === LB_B ? 0x2040ff : col);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (col === P) paint.push([off, n]);
    if (col === LB_R) barR.push([off, n]);
    if (col === LB_B) barB.push([off, n]);
    off += n; geos.push(g);
  }
  const geo = mergeGeometries(geos, false);
  geo.computeBoundingSphere();
  return (bases[type] = { geo, paint, barR, barB });
}

const NONE = { throttle: 0, steer: 0, brake: true, handbrake: false };

export class Vehicle {
  constructor(type, scene) {
    this.type = type; this.spec = SPECS[type];
    const b = getBase(type);
    this.geo = b.geo.clone(); this.paint = b.paint; this.barR = b.barR; this.barB = b.barB; this.sirenT = 0;
    this.mesh = new THREE.Mesh(this.geo, MAT);
    this.group = new THREE.Group(); this.group.add(this.mesh); this.group.visible = false;
    scene.add(this.group);
    this.pos = new THREE.Vector3(); this.vx = 0; this.vz = 0; this.h = 0; this.steer = 0; this.slip = 0;
    this.radius = type === 'moto' ? 0.45 : this.spec.wid / 2;
    this.active = false; this._c = new THREE.Color();
  }

  reset(x, z, h, color) {
    this.pos.set(x, 0, z); this.h = h; this.vx = this.vz = 0; this.steer = 0;
    this.health = 1000; this.state = 'ok'; this.driver = null; this.ai = null; this.parked = false;
    if (this.spec.paintFix !== undefined) color = this.spec.paintFix; // taxi yellow, black limo, blue bus
    this.persistent = false; this.wantDespawn = false; this.wreckT = 0; this.color = color;
    this.flat = false; this.siren = false; this.roadblock = false;
    this.y = 0; this.vy = 0; this.air = false; this.gripMul = 1; this.landImpact = 0;
    this.setPaint(color);
    this.active = true; this.group.visible = true;
    this.updateVisual();
  }

  setPaint(hex) {
    const a = this.geo.attributes.color;
    this._c.setHex(hex);
    for (const [o, n] of this.paint) for (let i = o; i < o + n; i++) a.setXYZ(i, this._c.r, this._c.g, this._c.b);
    a.needsUpdate = true;
  }

  get speed() { return this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h); }
  damage(n) { if (this.state !== 'wreck') this.health -= n; }

  // c: { throttle -1..1, steer -1..1 (+ = right), brake, handbrake }. wet 0..1 reduces grip.
  drive(dt, c, wet) {
    const s = this.flat ? this.flatSpec || (this.flatSpec = { ...this.spec, max: this.spec.max * 0.5, grip: this.spec.grip * 0.45, accel: this.spec.accel * 0.6 }) : this.spec;
    if (this.state !== 'ok') c = NONE;
    if (this.air) { // ballistic flight off a ramp: no traction
      this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
      this.vy -= 20 * dt; this.y += this.vy * dt;
      const g = rampHeight(this);
      if (this.y <= g) { this.landImpact = -this.vy; this.y = g; this.vy = 0; this.air = false; }
      return;
    }
    const fx = Math.sin(this.h), fz = Math.cos(this.h), rx = -fz, rz = fx;
    let vf = this.vx * fx + this.vz * fz, vs = this.vx * rx + this.vz * rz;
    const vf0 = vf;
    if (c.throttle > 0) {
      if (vf < -0.5) vf += s.brake * c.throttle * dt;
      else if (vf < s.max) vf += s.accel * c.throttle * (1 - 0.55 * vf / s.max) * dt;
    } else if (c.throttle < 0) {
      const t = -c.throttle;
      if (vf > 0.5) vf -= s.brake * t * dt;
      else if (vf > -s.max * 0.3) vf -= s.accel * 0.6 * t * dt;
    }
    const slow = (amt) => { vf -= Math.sign(vf) * Math.min(Math.abs(vf), amt); };
    if (c.brake) slow(s.brake * dt);
    slow((c.throttle === 0 ? 2.2 : 0.6) * dt);
    vf -= vf * Math.abs(vf) * 0.0012 * dt;
    let grip = s.grip * (1 - 0.35 * wet) * (this.gripMul || 1);
    if (c.handbrake) { grip *= 0.2; slow(5 * dt); }
    vs *= Math.exp(-grip * dt);
    this.slip = Math.abs(vs);
    // Velocity stays in the old frame; heading turns below → next frame the difference becomes lateral slip (drift).
    this.vx = fx * vf + rx * vs; this.vz = fz * vf + rz * vs;
    // smoothed longitudinal acceleration for body pitch (nose dives under braking, squats under throttle)
    if (dt > 0) this.accelS = (this.accelS || 0) + ((vf - vf0) / dt - (this.accelS || 0)) * (1 - Math.exp(-6 * dt));
    const sp = Math.abs(vf);
    this.steer += (c.steer - this.steer) * (1 - Math.exp(-8 * dt));
    const steerF = clamp(sp / 4, 0, 1) * (1 - 0.5 * clamp(sp / s.max, 0, 1));
    this.h -= this.steer * s.steer * steerF * Math.sign(vf) * (c.handbrake ? 1.4 : 1) * dt;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    const g = rampHeight(this);
    if (g > 0) { this.y = g; this.vy = this.rampVy; }
    else if (this.y > 0.05) this.air = true;     // just left the ramp top: keep its vertical speed
    else { this.y = 0; this.vy = 0; }
  }

  updateVisual(dt = 0) {
    if (this.barR.length && this.siren && this.state === 'ok' && (this.sirenT += dt) > 0.22) {
      this.sirenT = 0; this.sirenOn = !this.sirenOn;
      const a = this.geo.attributes.color;
      const paint = (ranges, hex) => { this._c.setHex(hex); for (const [o, n] of ranges) for (let i = o; i < o + n; i++) a.setXYZ(i, this._c.r, this._c.g, this._c.b); };
      paint(this.barR, this.sirenOn ? 0xff2020 : 0x330000); paint(this.barB, this.sirenOn ? 0x000033 : 0x2040ff);
      a.needsUpdate = true;
    }
    this.pos.y = this.y || 0;
    this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.group.rotation.y = this.h;
    // suspension feel: pitch with acceleration, body roll in corners (heavier vehicles lean more), springy settle
    const soft = this.type === 'moto' ? 0 : clamp(0.7 + (this.spec.mass || 1) * 0.3, 0.8, 1.6);
    const pitch = clamp(-(this.accelS || 0) * 0.0045 * soft, -0.07, 0.07);
    this.mesh.rotation.x = this.air ? clamp(-this.vy * 0.03, -0.5, 0.5) : (this.y > 0 ? -0.23 : pitch);
    const sf = clamp(Math.abs(this.speed) / 12, 0, 1);
    const rollT = this.type === 'moto' ? this.steer * sf * 0.45 : -this.steer * sf * 0.075 * soft;
    this.rollS = (this.rollS || 0) + (rollT - (this.rollS || 0)) * Math.min(1, dt * 7);
    this.mesh.rotation.z = this.rollS;
  }
}
