// Static game data: weapons, map places, gangs, trade goods, outfits. All names are original.
import { BLOCK, roadHalf } from './citymap.js';

// rate = shots/s, spread = radians, range in m, pellets for shotguns. price 0 = not sold.
export const WEAPONS = {
  fists:   { name: 'Fists',          slot: 0, melee: true, dmg: 12, rate: 2.5, range: 1.7 },
  bat:     { name: 'Slugger Bat',    slot: 1, melee: true, dmg: 32, rate: 1.6, range: 2.1, price: 150 },
  pistol:  { name: 'P9 Hawk',        slot: 2, dmg: 25, rate: 4,   mag: 12, reload: 1.2, range: 70,  spread: 0.015, recoil: 0.025, price: 600,  ammoPrice: 2, ammoPack: 36 },
  smg:     { name: 'Viper SMG',      slot: 3, dmg: 14, rate: 12,  mag: 30, reload: 1.6, range: 50,  spread: 0.04,  recoil: 0.012, auto: true, price: 1800, ammoPrice: 1, ammoPack: 90 },
  shotgun: { name: 'Boomstick 12',   slot: 4, dmg: 12, rate: 1.1, mag: 6,  reload: 2.2, range: 28,  spread: 0.09,  recoil: 0.09, pellets: 8, price: 1500, ammoPrice: 4, ammoPack: 24 },
  rifle:   { name: 'AR-7 Carbine',   slot: 5, dmg: 30, rate: 8,   mag: 30, reload: 2.0, range: 130, spread: 0.012, recoil: 0.02, auto: true, price: 4500, ammoPrice: 2, ammoPack: 90 },
  sniper:  { name: 'Longreach .50',  slot: 6, dmg: 150, rate: 0.8, mag: 5, reload: 2.8, range: 400, spread: 0.001, recoil: 0.12, scope: true, price: 8000, ammoPrice: 10, ammoPack: 15 },
  grenade: { name: 'Frag Grenade',   slot: 7, throw: true, dmg: 160, radius: 7, rate: 1, mag: 1, reload: 0.4, price: 300, ammoPrice: 150, ammoPack: 3 },
  rocket:  { name: 'Thumper RPG',    slot: 8, rocket: true, dmg: 260, radius: 8, rate: 0.5, mag: 1, reload: 2.5, range: 300, price: 20000, ammoPrice: 800, ammoPack: 3 },
};
export const WEAPON_ORDER = ['fists', 'bat', 'pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'grenade', 'rocket'];

// sidewalk spot beside a vertical road: block kz, road kx, side ±1. onRoad = parking lane (vehicle markers).
const spot = (kx, kz, side, onRoad = false) => ({ x: kx * BLOCK + side * (onRoad ? roadHalf(kx) - 1.5 : roadHalf(kx) + 1.6), z: kz * BLOCK + 40 });

export const PLACES = [
  { id: 'gunshop', type: 'gunshop', name: 'Iron & Ember Arms', ...spot(1, 1, 1) },
  { id: 'outfits', type: 'outfits', name: 'Threadline Outfitters', ...spot(-1, -1, -1) },
  { id: 'spray1', type: 'spray', name: 'Respray & Repair', vehicle: true, ...spot(-2, 1, 1, true) },
  { id: 'spray2', type: 'spray', name: 'Respray & Repair', vehicle: true, ...spot(5, -5, -1, true) },
  { id: 'casino', type: 'casino', name: 'The Gilded Wheel Casino', ...spot(0, 8, 1) },
  { id: 'nightclub', type: 'club', club: 'night', name: 'Neon Mirage Nightclub', price: 60000, income: 600, ...spot(2, -2, 1) },
  { id: 'velvet', type: 'club', club: 'velvet', name: 'The Velvet Room · 18+ VIP', price: 90000, income: 900, ...spot(3, 8, -1) },
  { id: 'safe1', type: 'safehouse', name: 'Palm Hollow Bungalow', price: 8000, ...spot(-4, 4, 1) },
  { id: 'safe2', type: 'safehouse', name: 'Meridian Loft', price: 45000, ...spot(0, -2, -1) },
  { id: 'garage1', type: 'garage', name: 'Dockside Garage', price: 12000, slots: 4, vehicle: true, ...spot(9, 0, 1, true) },
  { id: 'hangar', type: 'hangar', name: 'Verano Hangar 3', price: 150000, ...spot(-6, 0, -1) },
  { id: 'sup_docks', type: 'supplier', name: 'Pier 9 Warehouse', goods: ['chips', 'ink'], ...spot(10, -2, 1) },
  { id: 'sup_air', type: 'supplier', name: 'Skyfreight Cargo', goods: ['watches', 'silk'], ...spot(-6, -3, -1) },
  { id: 'sup_desert', type: 'supplier', name: 'Rattlesnake Depot', goods: ['barrel', 'chips'], ...spot(-3, -9, 1) },
  { id: 'buy_dt', type: 'buyer', name: 'Lotus Pawn', ...spot(-2, -1, 1) },
  { id: 'buy_beach', type: 'buyer', name: 'Sandbar Exchange', ...spot(-3, 8, 1) },
  { id: 'buy_sub', type: 'buyer', name: 'Hollow Swap Meet', ...spot(5, 3, -1) },
  { id: 'buy_desert', type: 'buyer', name: 'Dustline Truckstop', ...spot(4, -9, -1) },
  { id: 'stash_docks', type: 'stash', name: 'Ironwake Stash House', price: 20000, ...spot(11, 2, -1) },
  { id: 'stash_desert', type: 'stash', name: 'Dustline Stash House', price: 15000, ...spot(-6, -10, 1) },
  { id: 'food1', type: 'food', name: 'Taco Loco Stand', ...spot(2, 3, 1) },
  { id: 'food2', type: 'food', name: 'Big Bun Burgers', ...spot(-3, -4, -1) },
  { id: 'pharmacy', type: 'pharmacy', name: 'Greenleaf Pharmacy', ...spot(-1, 5, -1) },
  { id: 'gunshop2', type: 'gunshop', name: 'Desert Iron Supply', ...spot(-5, -6, 1) },
  { id: 'outfits2', type: 'outfits', name: 'Seabreeze Boutique', ...spot(1, 6, 1) },
  { id: 'dealer', type: 'dealer', name: 'Sunline Motors', ...spot(6, 1, 1), lot: spot(6, 1, 1, true) },
];
// A dedicated building for each place, its front on the lot edge facing the street the marker is on.
// [width along the street, depth, height, facade colour]
const SF_SIZE = {
  casino: [34, 26, 22, 0xd4b45a], club: [20, 16, 10, 0x2b1d3d], gunshop: [12, 12, 7, 0x5e5247], outfits: [14, 12, 8, 0xf0dbe6],
  spray: [16, 14, 6, 0x9fb2c2], safehouse: [12, 12, 9, 0xe8dcc4], garage: [16, 14, 6, 0x8c98a3], hangar: [24, 20, 12, 0xa8b0b8],
  supplier: [24, 18, 9, 0x8a7b6a], buyer: [12, 12, 6, 0xc9c2a8], stash: [12, 12, 6, 0x7c6f62], food: [10, 9, 5, 0xf5d9a8],
  pharmacy: [12, 12, 6, 0xe9f5ec], dealer: [24, 16, 7, 0xdfe7ef],
};
export const STOREFRONTS = PLACES.map(p => {
  const kx = Math.round(p.x / BLOCK), side = Math.sign(p.x - kx * BLOCK) || 1;
  const [w, d, h, c] = SF_SIZE[p.type] || [12, 12, 7, 0xcccccc];
  const front = kx * BLOCK + side * (roadHalf(kx) + 3);
  return { id: p.id, place: p, side, front, x: front + side * d / 2, z: p.z, sx: d, sz: w, h: p.id === 'safe2' ? 26 : h, c };
});

// vehicles sold at the car dealer (delivered to the parking lane outside)
export const DEALER_STOCK = [
  { type: 'moto', price: 4500 }, { type: 'hatch', price: 6500 }, { type: 'sedan', price: 9000 }, { type: 'van', price: 11000 },
  { type: 'pickup', price: 13000 }, { type: 'suv', price: 18000 }, { type: 'truck', price: 16000 }, { type: 'muscle', price: 26000 },
  { type: 'sports', price: 32000 }, { type: 'limo', price: 45000 }, { type: 'bus', price: 38000 },
];
export const HOSPITAL = { x: -148.5, z: -120 };
export const POLICE_STATION = spot(1, -1, 1);

export const MARKER_COLORS = {
  gunshop: 0xff5544, outfits: 0xff66cc, spray: 0x44aaff, casino: 0xffd700, club: 0xcc44ff, safehouse: 0x66ff66,
  garage: 0x44ddff, hangar: 0xaaaaaa, supplier: 0xff9933, buyer: 0x33ff99, stash: 0xddaa55,
  food: 0xffaa22, pharmacy: 0xeeeeff, dealer: 0x3366ff,
};

export const GANGS = {
  saltjaw: { name: 'Saltjaw Crew', color: 0x1abc9c, turfs: [{ x0: 720, x1: 960, z0: -320, z1: -80 }, { x0: 720, x1: 960, z0: 80, z1: 320 }] },
  dust:    { name: 'Dust Kings',   color: 0xe67e22, turfs: [{ x0: -400, x1: -160, z0: -960, z1: -720 }, { x0: 160, x1: 400, z0: -960, z1: -720 }] },
  saints:  { name: 'Hollow Saints', color: 0x9b59b6, turfs: [{ x0: -480, x1: -240, z0: 400, z1: 640 }, { x0: 400, x1: 640, z0: 400, z1: 640 }] },
};

// Abstract trade goods (crates). base = reference price per crate.
export const GOODS = {
  chips:   { name: 'Ghost Chips',   base: 400 },
  silk:    { name: 'Silk Bolts',    base: 250 },
  ink:     { name: 'Dragon Ink',    base: 600 },
  barrel:  { name: 'Old Barrel Rum', base: 300 },
  watches: { name: 'Gold Ticks',    base: 800 },
};
export const CARGO_CAP = { foot: 1, moto: 2, sports: 3, sedan: 4, van: 10, truck: 20, hatch: 3, suv: 6, pickup: 8, muscle: 3, taxi: 4, limo: 5, bus: 14, police: 0, swat: 0, army: 0, plane: 8, heli: 4, boat: 6 };

// Stunt ramps on straight road segments: h = heading of travel up the ramp, L length, W width, H height.
export const RAMPS = [
  { x: 0, z: 200, h: 0 }, { x: -320, z: -440, h: Math.PI }, { x: 520, z: 320, h: Math.PI / 2 },
  { x: -120, z: -640, h: -Math.PI / 2 }, { x: 640, z: -200, h: 0 }, { x: -200, z: 640, h: Math.PI / 2 },
].map(r => ({ ...r, L: 12, W: 7, H: 2.8 }));

export const RADIO = [null, { name: 'Pulse 104 FM', style: 'night' }, { name: 'Velvet Slow Jams', style: 'velvet' }, { name: 'Chiptune Coast', style: 'chip' }];

export const OUTFITS = [
  { name: 'Street Basic',   price: 0,    shirt: 0x2f6fb0, pants: 0x2b2b33, hair: 0x2a1b12 },
  { name: 'Beach Bum',      price: 250,  shirt: 0xf39c12, pants: 0x3fa7d6, hair: 0x6b4a2f },
  { name: 'Night Owl',      price: 600,  shirt: 0x111111, pants: 0x1a1a1a, hair: 0x111111 },
  { name: 'Dock Worker',    price: 400,  shirt: 0xd35400, pants: 0x34495e, hair: 0x3b2a1a },
  { name: 'High Roller',    price: 2500, shirt: 0xecf0f1, pants: 0xbfa15a, hair: 0x2a1b12 },
  { name: 'Crimson Boss',   price: 6000, shirt: 0x8e1b1b, pants: 0x101010, hair: 0x101010 },
];
