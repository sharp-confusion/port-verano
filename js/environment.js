// Day/night cycle, lighting, fog and weather (rain/fog). 1 real second = 1 game minute.
import * as THREE from 'three';
import { smoothstep } from './utils.js';

const COL = {
  night: new THREE.Color(0x0a1024), dusk: new THREE.Color(0xe39260), day: new THREE.Color(0x8fc6ef),
  grey: new THREE.Color(0x8d969f), moon: new THREE.Color(0x9fb4ff), sun: new THREE.Color(0xfff0d8), sunset: new THREE.Color(0xffa060),
};

export class Environment {
  constructor(scene, world, q) {
    this.scene = scene; this.world = world; this.q = q;
    this.time = 9; this.weather = 'clear'; this.mode = 'auto'; this.timer = 150 + Math.random() * 120;
    this.rain = 0; this.fogAmt = 0;
    scene.background = new THREE.Color();
    scene.fog = new THREE.Fog(0xffffff, 40, q.fog);
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a5236, 0.8);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.5);
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 400 });
    this.sun.shadow.bias = -0.0006;
    scene.add(this.hemi, this.sun, this.sun.target);
    this._sky = new THREE.Color(); this._tmp = new THREE.Color();
    this._makeSky();
    this._makeRain();
    this.setQuality(q);
  }

  setQuality(q) { this.q = q; this.sun.castShadow = q.shadows; }
  setWeather(mode) { this.mode = mode; if (mode !== 'auto') this.weather = mode; }
  get clock() {
    const h = Math.floor(this.time), m = Math.floor((this.time - h) * 60);
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }
  get wetness() { return this.rain; }

  // Gradient sky dome (deeper colour overhead, hazy horizon matching the fog) with a sun/moon glow.
  _makeSky() {
    this.skyU = {
      top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, glow: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
      fragmentShader: `uniform vec3 top, horizon, sunDir, sunCol; uniform float glow; varying vec3 vDir;
        void main(){
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 c = mix(horizon, top, pow(h, 0.55));
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          c += sunCol * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.35) * glow;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), mat);
    this.skyMesh.frustumCulled = false; this.skyMesh.renderOrder = -1;
    this.scene.add(this.skyMesh);
  }

  _makeRain() {
    const N = 1400;
    this.rainOff = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.rainOff[i * 3] = (Math.random() - 0.5) * 60;
      this.rainOff[i * 3 + 1] = Math.random() * 30;
      this.rainOff[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const geo = new THREE.BufferGeometry();
    this.rainAttr = new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.rainAttr);
    this.rainMesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaabbdd, transparent: true, opacity: 0.5 }));
    this.rainMesh.frustumCulled = false; this.rainMesh.visible = false;
    this.scene.add(this.rainMesh);
  }

  update(dt, focus, camPos) {
    this.time = (this.time + dt / 60) % 24;
    if (this.mode === 'auto') {
      this.timer -= dt;
      if (this.timer <= 0) {
        const r = Math.random();
        this.weather = r < 0.6 ? 'clear' : r < 0.82 ? 'rain' : 'fog';
        this.timer = 120 + Math.random() * 180;
      }
    }
    const k = 1 - Math.exp(-dt * 0.5);
    this.rain += ((this.weather === 'rain' ? 1 : 0) - this.rain) * k;
    this.fogAmt += ((this.weather === 'fog' ? 1 : 0) - this.fogAmt) * k;

    const ang = ((this.time - 6) / 24) * Math.PI * 2;   // 06:00 sunrise, 18:00 sunset
    const elev = Math.sin(ang);
    const day = smoothstep(-0.12, 0.3, elev);
    const dusk = smoothstep(0.35, 0.0, Math.abs(elev));
    const overcast = Math.max(this.rain * 0.65, this.fogAmt * 0.8);

    const sky = this._sky.copy(COL.night).lerp(COL.day, day).lerp(COL.dusk, dusk * 0.55);
    sky.lerp(this._tmp.copy(COL.grey).multiplyScalar(0.25 + 0.75 * day), overcast);
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    const far = this.q.fog * (1 - 0.4 * this.rain - 0.65 * this.fogAmt);
    this.scene.fog.far = far; this.scene.fog.near = far * 0.15;

    // Sun by day, moon (opposite side, bluish) by night. Snap focus to reduce shadow shimmer.
    const fx = Math.round(focus.x / 4) * 4, fz = Math.round(focus.z / 4) * 4;
    const sgn = elev >= 0 ? 1 : -1;
    this.sun.position.set(fx + Math.cos(ang) * 110 * sgn, Math.max(30, Math.abs(elev) * 150), fz + 50);
    this.sun.target.position.set(fx, 0, fz);
    this.sun.color.copy(COL.moon).lerp(COL.sun, day).lerp(COL.sunset, dusk * 0.6 * day);
    this.sun.intensity = (0.2 + 1.6 * day) * (1 - 0.5 * this.rain - 0.35 * this.fogAmt);
    this.hemi.intensity = (0.3 + 0.6 * day) * (1 - 0.25 * overcast);
    this.world.setNight(1 - day);
    this.world.setWet?.(this.rain);

    // sky dome follows the camera; horizon = fog colour so distant buildings fade into the haze
    const U = this.skyU;
    this.skyMesh.position.copy(camPos);
    U.horizon.value.copy(sky);
    U.top.value.copy(sky).multiplyScalar(0.55 + 0.1 * overcast).lerp(this._tmp.set(0x1d4f9c), day * 0.45 * (1 - overcast));
    U.sunDir.value.copy(this.sun.position).sub(this.sun.target.position).normalize();
    U.sunCol.value.copy(this.sun.color);
    U.glow.value = (1 - overcast) * (0.25 + 0.75 * Math.max(day, 0.15));

    // rain streaks around the camera
    if (this.rain > 0.03) {
      this.rainMesh.visible = true;
      this.rainMesh.material.opacity = 0.55 * this.rain;
      const o = this.rainOff, p = this.rainAttr.array, n = o.length / 3;
      for (let i = 0; i < n; i++) {
        let y = o[i * 3 + 1] - dt * 26;
        if (y < 0) y += 30;
        o[i * 3 + 1] = y;
        const x = camPos.x + o[i * 3], z = camPos.z + o[i * 3 + 2], wy = camPos.y - 12 + y;
        p[i * 6] = x; p[i * 6 + 1] = wy; p[i * 6 + 2] = z;
        p[i * 6 + 3] = x + 0.06; p[i * 6 + 4] = wy + 0.7; p[i * 6 + 5] = z;
      }
      this.rainAttr.needsUpdate = true;
    } else this.rainMesh.visible = false;
  }
}
