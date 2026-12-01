// Third-person orbit camera with collision against buildings, vehicle chase mode, touch auto-recenter, shake.
import * as THREE from 'three';
import { clamp, lerpAngle } from './utils.js';
import { settings } from './settings.js';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0; this.pitch = 0.32; this.dist = 5.5; this.curDist = 5.5;
    this.focus = new THREE.Vector3(); this.idleLook = 0; this.first = true; this.shakeAmt = 0;
    this._dir = new THREE.Vector3();
  }

  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }

  update(dt, player, input, world) {
    const lk = input.look, sens = 0.0025 * settings.sensitivity, veh = player.vehicle;
    if (lk.dx || lk.dy) this.idleLook = 0; else this.idleLook += dt;
    this.yaw -= lk.dx * sens;
    this.pitch = clamp(this.pitch + lk.dy * sens * (settings.invertY ? -1 : 1), -0.35, 1.25);

    if (veh) {
      // chase cam: swing behind the vehicle when the player isn't looking around
      if (this.idleLook > 0.8 && Math.abs(veh.speed) > 2) {
        this.yaw = lerpAngle(this.yaw, veh.h + Math.PI, 1 - Math.exp(-3 * dt));
        this.pitch += (0.22 - this.pitch) * (1 - Math.exp(-1.5 * dt));
      }
    } else if (input.touchActive && this.idleLook > 1.5 && player.speed > 2) {
      this.yaw = lerpAngle(this.yaw, player.facing + Math.PI, 1 - Math.exp(-1.2 * dt));
    }

    const tgt = veh ? veh.pos : player.pos, fh = veh ? veh.spec.camH : 1.6;
    if (this.first) { this.focus.set(tgt.x, tgt.y + fh, tgt.z); this.first = false; }
    const fk = 1 - Math.exp(-(veh ? 20 : 14) * dt);
    this.focus.x += (tgt.x - this.focus.x) * fk;
    this.focus.y += (tgt.y + fh - this.focus.y) * fk;
    this.focus.z += (tgt.z - this.focus.z) * fk;

    const cp = Math.cos(this.pitch);
    const dir = this._dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const want = veh ? veh.spec.camDist + Math.min(2.5, Math.abs(veh.speed) * 0.06) : this.dist + (player.speed > 6 ? 0.8 : 0);
    let d = want;
    for (let t = 0.6; t <= want; t += 0.4) {
      if (world.pointBlocked(this.focus.x + dir.x * t, this.focus.y + dir.y * t, this.focus.z + dir.z * t)) { d = Math.max(0.8, t - 0.4); break; }
    }
    this.curDist = d < this.curDist ? d : this.curDist + (d - this.curDist) * (1 - Math.exp(-4 * dt));
    const c = this.camera.position;
    c.set(this.focus.x + dir.x * this.curDist, Math.max(0.3, this.focus.y + dir.y * this.curDist), this.focus.z + dir.z * this.curDist);
    this.camera.lookAt(this.focus);
    if (this.shakeAmt > 0.01) {
      const s = this.shakeAmt;
      c.x += (Math.random() - 0.5) * s; c.y += (Math.random() - 0.5) * s; c.z += (Math.random() - 0.5) * s;
      this.shakeAmt *= Math.exp(-6 * dt);
    }
  }
}
