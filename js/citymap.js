// Pure, deterministic city layout. Shared by world streaming, collision, minimap and full map.
// Roads run along every multiple of BLOCK on both axes (with exceptions for airport/beach).
import { clamp, hash2 } from './utils.js';

export const BLOCK = 80;
export const CHUNK = 160;               // 2x2 blocks per streamed chunk
export const LAND = { x0: -1600, x1: 960, z0: -1600, z1: 800 };   // west (Cedar Ridge) and north (Northgate) added
export const CHUNK_RANGE = { x0: -10, x1: 5, z0: -10, z1: 4 };
export const ROAD_END_Z = 720;          // south of this is the beach sand

export const DISTRICTS = {
  downtown: { name: 'Meridian Center',      ground: '#7a7d80', map: '#585c63' },
  suburbs:  { name: 'Palm Hollow',          ground: '#5f8a46', map: '#3d5e34' },
  docks:    { name: 'Ironwake Docks',       ground: '#7d776b', map: '#5e594f' },
  beach:    { name: 'Coral Strip',          ground: '#d8c48c', map: '#b9a46b' },
  airport:  { name: 'Verano International', ground: '#7f9461', map: '#5f7148' },
  desert:   { name: 'Dustline Flats',       ground: '#cfa56a', map: '#a7814d' },
  uptown:   { name: 'Northgate',            ground: '#787b80', map: '#55595f' },
  westside: { name: 'Cedar Ridge',          ground: '#628c4a', map: '#3f6035' },
};

export function inAirportCore(x, z) { return x < -480 && x > -960 && Math.abs(z) < 320; }

export function district(x, z) {
  if (inAirportCore(x, z)) return 'airport';
  if (z > 640) return 'beach';
  if (x > 640) return 'docks';
  if (Math.hypot(x + 640, z + 1200) < 320) return 'uptown';   // second skyline in the north
  if (x < -960) return 'westside';
  if (z < -560) return 'desert';
  if (Math.hypot(x, z) < 360) return 'downtown';
  return 'suburbs';
}

export const roadHalf = k => (k % 4 === 0 ? 10 : 7);   // avenues every 4th line are wider

// vertical road (constant x = k*BLOCK) exists at position z?
export function vRoad(k, z) {
  if (k <= -20 || k >= 12) return false;
  if (z < LAND.z0 || z > ROAD_END_Z) return false;
  return !inAirportCore(k * BLOCK, z);
}
// horizontal road (constant z = k*BLOCK) exists at position x?
export function hRoad(k, x) {
  if (k <= -20 || k * BLOCK > ROAD_END_Z) return false;
  if (x <= LAND.x0 || x >= LAND.x1) return false;
  return !inAirportCore(x, k * BLOCK);
}

// Which of the four arms of grid node (kx,kz) have a road. n = -z, s = +z, w = -x, e = +x.
export function nodeArms(kx, kz) {
  const x = kx * BLOCK, z = kz * BLOCK, h = BLOCK / 2;
  return { n: vRoad(kx, z - h), s: vRoad(kx, z + h), w: hRoad(kz, x - h), e: hRoad(kz, x + h) };
}
const sigCache = new Map();
export function isSignalized(kx, kz) {
  const key = kx * 1000 + kz;
  let v = sigCache.get(key);
  if (v === undefined) { const a = nodeArms(kx, kz); v = a.n + a.s + a.w + a.e >= 3; sigCache.set(key, v); }
  return v;
}
// Traffic light state for traffic moving along `axis` ('v' = along z, 'h' = along x). 24 s cycle, offset per node.
export function lightState(kx, kz, axis, t) {
  if (!isSignalized(kx, kz)) return 'g';
  const p = (t + (hash2(kx, kz, 77) % 240) / 10) % 24;
  if (axis === 'v') return p < 10 ? 'g' : p < 12 ? 'y' : 'r';
  return p >= 12 && p < 22 ? 'g' : p >= 22 ? 'y' : 'r';
}

export const PADS = [
  { x0: -930, x1: -560, z0: -215, z1: -185, c: '#3b3d40', runway: true },
  { x0: -930, x1: -560, z0: 175, z1: 205, c: '#3b3d40', runway: true },
  { x0: -600, x1: -575, z0: -215, z1: 205, c: '#4a4c50' },
  { x0: -720, x1: -600, z0: -70, z1: 70, c: '#5a5c60' },
];

export const onLand = (x, z) => x > LAND.x0 && x < LAND.x1 && z > LAND.z0 && z < LAND.z1;

export function snapToRoad(x, z) {
  let kx = clamp(Math.round(x / BLOCK), -19, 11);
  const kz = clamp(Math.round(z / BLOCK), -19, 9);
  if (inAirportCore(kx * BLOCK, kz * BLOCK)) kx = -6;
  return { x: kx * BLOCK, z: kz * BLOCK };
}

// Simple Manhattan GPS route along the road grid.
export function gpsRoute(px, pz, tx, tz) {
  const a = snapToRoad(px, pz), b = snapToRoad(tx, tz);
  return [[px, pz], [a.x, a.z], [b.x, a.z], [b.x, b.z], [tx, tz]];
}

export function forEachRoadSegment(x0, z0, x1, z1, cb) {
  for (let kx = Math.ceil((x0 - 10) / BLOCK); kx * BLOCK <= x1 + 10; kx++)
    for (let kz = Math.floor(z0 / BLOCK); kz * BLOCK < z1; kz++) {
      const s = kz * BLOCK;
      if (vRoad(kx, s + BLOCK / 2)) cb('v', kx, s, s + BLOCK);
    }
  for (let kz = Math.ceil((z0 - 10) / BLOCK); kz * BLOCK <= z1 + 10; kz++)
    for (let kx = Math.floor(x0 / BLOCK); kx * BLOCK < x1; kx++) {
      const s = kx * BLOCK;
      if (hRoad(kz, s + BLOCK / 2)) cb('h', kz, s, s + BLOCK);
    }
}

function segRect(ctx, t, k, a, b, h) {
  const c = k * BLOCK;
  if (t === 'v') ctx.fillRect(c - h, a, 2 * h, b - a); else ctx.fillRect(a, c - h, b - a, 2 * h);
}

// Draw the city in WORLD coordinates (caller sets the canvas transform).
// opts.detail: sidewalks + lane markings (ground textures). opts.map: map palette.
export function drawCity(ctx, x0, z0, x1, z1, opts = {}) {
  const pal = opts.map ? 'map' : 'ground';
  ctx.fillStyle = opts.map ? '#1f4f6e' : '#2a6f97';
  ctx.fillRect(x0, z0, x1 - x0, z1 - z0);

  for (let kx = Math.floor(x0 / BLOCK); kx * BLOCK < x1; kx++)
    for (let kz = Math.floor(z0 / BLOCK); kz * BLOCK < z1; kz++) {
      const bx = kx * BLOCK, bz = kz * BLOCK;
      if (!onLand(bx + 40, bz + 40)) continue;
      ctx.fillStyle = DISTRICTS[district(bx + 40, bz + 40)][pal];
      ctx.fillRect(bx, bz, BLOCK, BLOCK);
    }

  for (const p of PADS) {
    if (p.x1 < x0 || p.x0 > x1 || p.z1 < z0 || p.z0 > z1) continue;
    ctx.fillStyle = opts.map ? '#8a8d92' : p.c;
    ctx.fillRect(p.x0, p.z0, p.x1 - p.x0, p.z1 - p.z0);
    if (opts.detail && p.runway) {
      ctx.fillStyle = '#e8e8e8';
      const zc = (p.z0 + p.z1) / 2;
      for (let x = p.x0 + 10; x < p.x1 - 10; x += 20) ctx.fillRect(x, zc - 0.4, 10, 0.8);
      for (let i = 0; i < 6; i++) { ctx.fillRect(p.x0 + 4, p.z0 + 3 + i * 4.4, 14, 2); ctx.fillRect(p.x1 - 18, p.z0 + 3 + i * 4.4, 14, 2); }
    }
  }

  const segs = [];
  forEachRoadSegment(x0, z0, x1, z1, (t, k, a, b) => segs.push([t, k, a, b]));
  if (opts.detail) {
    ctx.fillStyle = '#a5a49e';
    for (const s of segs) segRect(ctx, s[0], s[1], s[2], s[3], roadHalf(s[1]) + 3);
  }
  ctx.fillStyle = opts.map ? '#c9c9c9' : '#38393c';
  for (const s of segs) segRect(ctx, s[0], s[1], s[2], s[3], roadHalf(s[1]));

  if (opts.detail) {
    for (const [t, k, a, b] of segs) {
      const c = k * BLOCK, h = roadHalf(k), lo = a + 12, hi = b - 12;
      const rect = (off, w, from, len) => (t === 'v' ? ctx.fillRect(c + off - w / 2, from, w, len) : ctx.fillRect(from, c + off - w / 2, len, w));
      if (h > 7) {
        ctx.fillStyle = '#e8c040';
        rect(-0.4, 0.25, lo, hi - lo); rect(0.4, 0.25, lo, hi - lo);
        ctx.fillStyle = '#dddddd';
        for (let p = lo; p < hi; p += 8) { rect(-5, 0.25, p, 3); rect(5, 0.25, p, 3); }
      } else {
        ctx.fillStyle = '#e8c040';
        for (let p = lo; p < hi; p += 7) rect(0, 0.3, p, 3.5);
      }
      // stop lines + crosswalk stripes at both ends
      ctx.fillStyle = '#e6e6e6';
      for (const end of [a + 10.5, b - 11.5]) for (let o = -h + 1; o < h - 1; o += 1.6) rect(o + 0.4, 0.8, end, 1);
    }
  }
}
