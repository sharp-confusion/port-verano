// Pooled CPU particles (ring buffer, one draw call per system): smoke, fire, explosions.
import * as THREE from 'three';

function spriteTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

class System {
  constructor(scene, n, size, additive, tex) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3).fill(-9999); this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.base = new Float32Array(n * 3); this.rise = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    this.pa = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.ca = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pa); g.setAttribute('color', this.ca);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      size, map: tex, vertexColors: true, transparent: true, depthWrite: false, opacity: 0.85,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, r, g, b, rise = 0) {
    const i = this.i; this.i = (i + 1) % this.n;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.base.set([r, g, b], i * 3);
    this.life[i] = this.max[i] = life; this.rise[i] = rise;
  }
  update(dt) {
    const p = this.pos, v = this.vel, c = this.col, b = this.base;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { p[i * 3 + 1] = -9999; continue; }
      const k = this.life[i] / this.max[i];
      v[i * 3 + 1] += this.rise[i] * dt;
      v[i * 3] *= 1 - dt; v[i * 3 + 2] *= 1 - dt;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      c[i * 3] = b[i * 3] * k; c[i * 3 + 1] = b[i * 3 + 1] * k; c[i * 3 + 2] = b[i * 3 + 2] * k;
    }
    this.pa.needsUpdate = true; this.ca.needsUpdate = true;
  }
}

export class Particles {
  constructor(scene) {
    const tex = spriteTex();
    this.smokeSys = new System(scene, 400, 2.4, false, tex);
    this.fireSys = new System(scene, 300, 1.3, true, tex);
    this.bloodSys = new System(scene, 300, 0.28, false, tex);
    this.dustSys = new System(scene, 200, 0.6, false, tex);
  }
  // spray of blood along the bullet direction (dx, dz), falls under gravity
  blood(x, y, z, dx = 0, dz = 0, n = 10) {
    for (let i = 0; i < n; i++) {
      const s = 1 + Math.random() * 3;
      this.bloodSys.emit(x, y, z, dx * s + (Math.random() - 0.5) * 1.5, Math.random() * 2, dz * s + (Math.random() - 0.5) * 1.5,
        0.5 + Math.random() * 0.4, 0.45 + Math.random() * 0.15, 0.02, 0.02, -9);
    }
  }
  // bullet hitting concrete/asphalt: dust puff plus a couple of sparks
  impact(x, y, z) {
    for (let i = 0; i < 5; i++) this.dustSys.emit(x, y, z, (Math.random() - 0.5) * 1.2, Math.random() * 1.2, (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.4, 0.62, 0.6, 0.56, 0.3);
    for (let i = 0; i < 3; i++) this.fireSys.emit(x, y, z, (Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5, 0.12, 1, 0.8, 0.4, -8);
  }
  smoke(x, y, z, dark = false) {
    const s = dark ? 0.12 : 0.55;
    this.smokeSys.emit(x, y, z, (Math.random() - 0.5) * 0.8, 1 + Math.random(), (Math.random() - 0.5) * 0.8, 2.2, s, s, s * 1.05, 0.6);
  }
  fire(x, y, z) {
    this.fireSys.emit(x + (Math.random() - 0.5) * 0.8, y, z + (Math.random() - 0.5) * 0.8, 0, 2 + Math.random() * 2, 0, 0.6, 1, 0.45 + Math.random() * 0.3, 0.1, 1);
  }
  explosion(x, y, z) {
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random(), sp = 4 + Math.random() * 10;
      this.fireSys.emit(x, y, z, Math.cos(a) * sp * (1 - u * 0.5), u * 10, Math.sin(a) * sp * (1 - u * 0.5), 0.5 + Math.random() * 0.6, 1, 0.5 + Math.random() * 0.4, 0.15, -6);
    }
    for (let i = 0; i < 30; i++) this.smokeSys.emit(x, y + 1, z, (Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6, 3, 0.15, 0.15, 0.15, 0.5);
  }
  update(dt) { this.smokeSys.update(dt); this.fireSys.update(dt); this.bloodSys.update(dt); this.dustSys.update(dt); }
}
