// On-foot player: low-poly character, camera-relative movement, sprint/stamina, jump, capsule collision.
import * as THREE from 'three';
import { lerpAngle } from './utils.js';

export class Player {
  constructor(scene, outfit = {}) {
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.vy = 0; this.onGround = true; this.facing = Math.PI; this.radius = 0.4;
    this.health = 100; this.maxHealth = 100; this.armor = 0; this.stamina = 100;
    this.exhausted = false; this.staminaDelay = 0; this.phase = 0; this.speed = 0; this.vehicle = null; this.aimFace = 0;
    this.outfit = Object.assign({ skin: 0xd9a37a, shirt: 0x2f6fb0, pants: 0x2b2b33, hair: 0x2a1b12, shoes: 0x151515 }, outfit);
    this.group = this._build();
    scene.add(this.group);
  }

  _build() {
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body); this.body = body;
    const M = c => new THREE.MeshLambertMaterial({ color: c });
    const o = this.outfit;
    this.mats = { skin: M(o.skin), shirt: M(o.shirt), pants: M(o.pants), hair: M(o.hair), shoes: M(o.shoes) };
    const box = (w, h, d, mat, x, y, z, parent) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
    };
    const mt = this.mats;
    box(0.56, 0.66, 0.3, mt.shirt, 0, 1.2, 0, body);
    box(0.3, 0.32, 0.3, mt.skin, 0, 1.71, 0, body);
    box(0.32, 0.08, 0.32, mt.hair, 0, 1.9, -0.01, body);
    const limb = (x, y, isLeg) => {
      const pivot = new THREE.Group(); pivot.position.set(x, y, 0); body.add(pivot);
      if (isLeg) { box(0.22, 0.8, 0.24, mt.pants, 0, -0.4, 0, pivot); box(0.24, 0.1, 0.32, mt.shoes, 0, -0.83, 0.04, pivot); }
      else { box(0.17, 0.6, 0.2, mt.shirt, 0, -0.29, 0, pivot); box(0.15, 0.14, 0.16, mt.skin, 0, -0.66, 0, pivot); }
      return pivot;
    };
    this.legL = limb(-0.14, 0.88, true); this.legR = limb(0.14, 0.88, true);
    this.armL = limb(-0.38, 1.5, false); this.armR = limb(0.38, 1.5, false);
    return root;
  }

  // Called every frame while in a vehicle: cars hide the player, motorcycles show a riding pose.
  syncToVehicle(v) {
    this.pos.copy(v.pos); this.facing = v.h; this.speed = Math.abs(v.speed);
    this.vel.set(v.vx, 0, v.vz); this.vy = 0; this.onGround = true;
    const ride = v.type === 'moto';
    this.group.visible = ride;
    if (!ride) return;
    this.legL.rotation.x = this.legR.rotation.x = -1.3;
    this.armL.rotation.x = this.armR.rotation.x = -1.2;
    this.body.position.set(0, 0.22, -0.35);
    this.body.rotation.z = v.mesh.rotation.z;
    this.group.position.copy(v.pos);
    this.group.rotation.y = v.h;
  }
  leaveVehicle() {
    this.group.visible = true;
    this.body.position.set(0, 0, 0); this.body.rotation.z = 0;
  }

  setOutfit(o) { Object.assign(this.outfit, o); for (const k in o) if (this.mats[k]) this.mats[k].color.setHex(o[k]); }

  update(dt, input, camYaw, world) {
    const mv = input.move, mag = Math.min(1, Math.hypot(mv.x, mv.y));
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let wx = fx * mv.y + rx * mv.x, wz = fz * mv.y + rz * mv.x;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }

    const sprint = input.isHeld('sprint') && mag > 0.2 && !this.exhausted;
    if (sprint) {
      this.stamina -= 20 * (1 - (this.staminaSkill || 0) / 250) * dt; this.staminaDelay = 1;
      if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; }
    } else {
      this.staminaDelay -= dt;
      if (this.staminaDelay <= 0) this.stamina = Math.min(100, this.stamina + 15 * dt);
      if (this.exhausted && this.stamina > 30) this.exhausted = false;
    }

    const injured = this.health < 30 ? 0.7 : 1; // badly hurt: slower, can't sprint as fast
    const target = mag > 0.05 ? (sprint ? 7.6 : 4.4 * Math.max(mag, 0.35)) * injured : 0;
    const k = 1 - Math.exp(-(this.onGround ? 14 : 3) * dt);
    this.vel.x += (wx * target - this.vel.x) * k;
    this.vel.z += (wz * target - this.vel.z) * k;
    if (this.aimFace > 0) { this.aimFace -= dt; this.facing = lerpAngle(this.facing, camYaw + Math.PI, 1 - Math.exp(-20 * dt)); }
    else if (target > 0.1) this.facing = lerpAngle(this.facing, Math.atan2(wx, wz), 1 - Math.exp(-12 * dt));

    if (input.pressed('jump') && this.onGround) { this.vy = 7.2; this.onGround = false; }
    this.vy -= 22 * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; this.onGround = true; }
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    world.collideCircle(this.pos, this.radius);
    world.clampToLand(this.pos);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this._animate(dt);
  }

  _animate(dt) {
    const s = this.speed, amp = Math.min(1, s / 4.4) * 0.75;
    this.phase += dt * s * 2.4;
    const sw = Math.sin(this.phase) * amp;
    if (!this.onGround) {
      this.legL.rotation.x = -0.6; this.legR.rotation.x = 0.3; this.armL.rotation.x = this.armR.rotation.x = -0.9;
    } else {
      this.legL.rotation.x = sw; this.legR.rotation.x = -sw;
      this.armL.rotation.x = -sw * 0.9; this.armR.rotation.x = sw * 0.9;
    }
    this.body.position.y = Math.abs(Math.cos(this.phase)) * 0.06 * amp;
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.facing;
  }
}
