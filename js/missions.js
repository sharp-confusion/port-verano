// Mission engine (checkpoints, objectives, timers, failure conditions, rewards), the 9-mission story,
// side activities (street races, taxi, vigilante, armored-truck heist), stunt jumps, collectibles, skills.
import * as THREE from 'three';
import { PLACES, GOODS, RAMPS, GANGS } from './data.js';
import { BLOCK, roadHalf, onLand, inAirportCore, gpsRoute } from './citymap.js';
import { el, fmt } from './menus.js';
import { rng } from './utils.js';

const at = id => PLACES.find(p => p.id === id);
const DINER = { x: -71.4, z: 120 };
const NORTHGATE = { x: -628.4, z: -1160 };   // Vera Lisk's tower (uptown district)
const CEDAR = { x: -1268.4, z: 40 };         // Tito's new street (westside district)
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- helpers used by mission definitions ----------
function spawnSquad(G, n, rect, o) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = G.peds.cornerInRect(rect);
    const x = s ? s.x : (rect.x0 + rect.x1) / 2 + (Math.random() - 0.5) * 10, z = s ? s.z : (rect.z0 + rect.z1) / 2 + (Math.random() - 0.5) * 10;
    const p = G.peds.spawn(o.kind || 'gang', x, z, { gang: o.gang, color: o.color, weapon: o.weapon, state: o.state || 'attack', hostile: true });
    p.attacked = true; p.mission = true; if (o.hp) p.hp = o.hp;
    out.push(p);
  }
  return out;
}
const allDown = (G, list) => list.every(p => !p.alive || !G.peds.list.includes(p));
const inVeh = G => !!G.player.vehicle;

function storyDefs(G) {
  const P = () => G.player;
  return [
    { id: 'm1', title: 'Fresh Off the Ferry', giver: 'Mama Rosa', start: DINER, reward: 1500,
      intro: 'Mama Rosa slides you a coffee. "My nephew Tito needs a ride and you need work. Grab any car — nobody in this town locks them — and get to his place in Palm Hollow."',
      steps: [
        { text: 'Get a vehicle (steal any car).', done: () => inVeh(G) },
        { text: 'Drive to Tito\'s place in Palm Hollow.', target: () => ({ x: at('safe1').x, z: at('safe1').z, r: 8 }), vehicle: true },
      ] },
    { id: 'm2', title: 'Collections', giver: 'Mama Rosa', start: DINER, reward: 2500,
      intro: '"Lenny Fontaine owes the diner six months of tabs. Go remind him. Don\'t come back empty-handed."',
      steps: [
        { text: 'Find Lenny in the eastern suburbs.', target: { x: 300, z: -360, r: 25 },
          setup: d => { d.lenny = spawnSquad(G, 1, { x0: 260, x1: 340, z0: -400, z1: -320 }, { kind: 'gang', gang: 'saints', color: 0xf1c40f, weapon: null, state: 'guard', hp: 140 })[0]; d.lenny.attacked = false; } },
        { text: 'Take Lenny down.', target: d => ({ x: d.lenny.pos.x, z: d.lenny.pos.z, r: 0 }), setup: d => { d.lenny.state = 'fight'; d.lenny.kind = 'civ'; },
          done: d => !d.lenny.alive, fail: d => (Math.hypot(d.lenny.pos.x - P().pos.x, d.lenny.pos.z - P().pos.z) > 200 ? 'Lenny got away' : null) },
        { text: 'Bring the money back to the diner.', target: { ...DINER, r: 4 } },
      ] },
    { id: 'm3', title: 'Hot Wheels', giver: 'Dex "Wire" Moreno', start: { x: 88.6, z: 200 }, reward: 5000,
      intro: 'Dex flips a key fob. "Some trust-fund kid parked a Velox GT in Meridian Center. A client in the docks wants it — mint condition. Three minutes once you\'re behind the wheel."',
      steps: [
        { text: 'Steal the Velox GT.', target: d => ({ x: d.car.pos.x, z: d.car.pos.z, r: 0 }),
          setup: d => { d.car = G.traffic.acquire('sports'); d.car.reset(-154.5, -280, 0, 0xf1c40f); d.car.parked = true; d.car.persistent = true; },
          done: d => P().vehicle === d.car, fail: d => (d.car.state !== 'ok' ? 'The Velox is wrecked' : null) },
        { text: 'Deliver the Velox GT to the Dockside Garage.', target: () => ({ x: at('garage1').x, z: at('garage1').z, r: 7 }), vehicle: true, timer: 180,
          done: d => P().vehicle === d.car, fail: d => (d.car.state !== 'ok' || d.car.health < 300 ? 'The Velox is trashed' : null) },
      ] },
    { id: 'm4', title: 'Dock Rats', giver: 'Dex "Wire" Moreno', start: { x: 88.6, z: 200 }, reward: 6000,
      intro: '"The Saltjaw Crew are taxing our shipments at Pier 9. Go make them reconsider. Take this — on the house." (You receive a Viper SMG.)',
      steps: [
        { text: 'Head to the Ironwake docks.', target: { x: 820, z: -200, r: 40 }, setup: () => G.combat.give('smg', 90) },
        { text: 'Clear out the Saltjaw crew.', setup: d => { d.crew = spawnSquad(G, 6, { x0: 760, x1: 900, z0: -280, z1: -120 }, { gang: 'saltjaw', color: GANGS.saltjaw.color, weapon: 'pistol' }); },
          done: d => allDown(G, d.crew) },
      ] },
    { id: 'm5', title: 'First Shipment', giver: 'Pier 9 Warehouse', start: { x: at('sup_docks').x, z: at('sup_docks').z }, reward: 8000,
      intro: 'The foreman loads crates of Ghost Chips. "Sandbar Exchange on the Coral Strip is expecting these. Rival crews know it\'s coming."',
      steps: [
        { text: 'Get a vehicle — you are carrying 6 crates.', setup: () => { G.economy.cargo.chips = (G.economy.cargo.chips || 0) + 6; }, done: () => inVeh(G) },
        { text: 'Deliver the crates to Sandbar Exchange.', target: () => ({ x: at('buy_beach').x, z: at('buy_beach').z, r: 6 }), timer: 300,
          setup: d => { d.amb = 25; }, tick: (d, dt) => { if ((d.amb -= dt) <= 0 && !d.ambushed) { d.ambushed = true; G.gangs.ambush(); } },
          fail: () => ((G.economy.cargo.chips || 0) < 6 ? 'The cargo was lost' : null), onDone: () => { G.economy.cargo.chips -= 6; } },
      ] },
    { id: 'm6', title: 'Heat Wave', giver: 'Captain Hale', start: () => ({ x: at('buy_dt').x, z: at('buy_dt').z }), reward: 7000,
      intro: 'A man in a creased uniform leans on your car. "Captain Hale. I can make problems disappear — but first I need to see you can handle heat. My boys are about to get an anonymous tip."',
      steps: [{ text: 'Lose your 3-star wanted level.', setup: () => G.police.setMin(3), done: () => G.police.level === 0 }] },
    { id: 'm7', title: 'Sky Courier', giver: 'Dex "Wire" Moreno', start: { x: at('hangar').x, z: at('hangar').z }, reward: 12000,
      intro: '"Package needs to go up and around the city — through the drop markers — and back. Don\'t scratch my Skylark."',
      steps: [
        { text: 'Get in the Skylark on the airport apron.', target: d => ({ x: d.plane.pos.x, z: d.plane.pos.z, r: 0 }),
          setup: d => { d.plane = G.fleet.spawn('plane', -660, -30, -Math.PI / 2, 0xf1c40f); }, done: d => P().vehicle === d.plane,
          fail: d => (d.plane.state !== 'ok' ? 'The Skylark was destroyed' : null) },
        ...[[-350, -150, 60], [-60, -260, 130], [220, 0, 150], [0, 260, 110], [-360, 160, 60]].map(([x, z, y], i) => (
          { text: `Fly through drop marker ${i + 1}/5.`, target: { x, z, y, r: 16, ring: true }, vehicle: true, fail: d => (d.plane.state !== 'ok' ? 'The Skylark was destroyed' : null) })),
        { text: 'Land back at the airport and stop.', target: { x: -745, z: 0, r: 260 }, vehicle: true,
          done: d => d.plane.onGround && Math.abs(d.plane.fwd) < 4, fail: d => (d.plane.state !== 'ok' ? 'The Skylark was destroyed' : null) },
      ] },
    { id: 'm8', title: 'The Gilded Job', giver: 'Dex "Wire" Moreno', start: { x: at('casino').x, z: at('casino').z - 12 }, reward: 40000,
      intro: '"The Gilded Wheel moves its weekly take tonight. Wire gets you thirty seconds on the vault door at the side entrance. Hold the spot, then vanish."',
      steps: [
        { text: 'Hold the vault door until the drill finishes.', target: { x: at('casino').x, z: at('casino').z, r: 9 }, setup: d => { d.hold = 0; G.police.setMin(4); },
          done: (d, dt) => { const near = Math.hypot(P().pos.x - at('casino').x, P().pos.z - at('casino').z) < 9; if (near) d.hold += dt; return d.hold >= 30; },
          label: d => `Drilling ${Math.min(100, Math.round(d.hold / 0.3))}%` },
        { text: 'Escape — lose the cops.', done: () => G.police.level === 0 },
      ] },
    { id: 'm9', title: 'King of Port Verano', giver: 'Mama Rosa', start: DINER, reward: 100000,
      intro: '"Big Jonah of the Saltjaw Crew put a price on your head. Show this city who runs it: take a turf, then take Jonah."',
      steps: [
        { text: 'Take over any gang turf (kill 8 members inside it, then win the turf war).', setup: d => { d.owned = G.gangs.ownedCount(); }, done: d => G.gangs.ownedCount() > d.owned },
        { text: 'Big Jonah is holed up at the Saltjaw HQ. Finish him.', target: { x: 880, z: -200, r: 50 },
          setup: d => { d.boss = spawnSquad(G, 1, { x0: 840, x1: 940, z0: -260, z1: -140 }, { gang: 'saltjaw', color: 0x111111, weapon: 'rifle', hp: 800 })[0];
            d.guards = spawnSquad(G, 4, { x0: 800, x1: 950, z0: -300, z1: -100 }, { gang: 'saltjaw', color: GANGS.saltjaw.color, weapon: 'smg' }); },
          done: d => !d.boss.alive },
      ] },
    // ---- chapter 2: the new districts ----
    { id: 'm10', title: 'Northgate Welcome', giver: 'Vera Lisk', start: NORTHGATE, reward: 15000,
      intro: 'A woman in a silver coat checks her watch. "Vera Lisk. I run Northgate. My client lands at the airport and hates waiting. Take my limo — and if it gets a scratch, so do you."',
      steps: [
        { text: 'Get in Vera\'s limousine.', target: d => ({ x: d.car.pos.x, z: d.car.pos.z, r: 0 }),
          setup: d => { d.car = G.traffic.acquire('limo'); d.car.reset(-636.5, -1130, 0); d.car.parked = true; d.car.persistent = true; },
          done: d => P().vehicle === d.car, fail: d => (d.car.state !== 'ok' ? 'The limo is wrecked' : null) },
        { text: 'Pick up the client at the airport terminal.', target: { x: -570, z: -90, r: 10 }, vehicle: true, timer: 210,
          done: d => P().vehicle === d.car, fail: d => (d.car.state !== 'ok' || d.car.health < 450 ? 'The limo is too damaged' : null) },
        { text: 'Bring the client to Northgate without wrecking the limo.', target: { ...NORTHGATE, r: 10 }, vehicle: true, timer: 240,
          done: d => P().vehicle === d.car, fail: d => (d.car.state !== 'ok' || d.car.health < 350 ? 'The limo is too damaged' : null) },
      ] },
    { id: 'm11', title: 'Cedar Ridge Cookout', giver: 'Tito', start: CEDAR, reward: 14000,
      intro: 'Tito waves a spatula. "Moved out west to Cedar Ridge, nice and quiet. Except the Dust Kings think my street is theirs now. Help me hold it — two waves, maybe three."',
      steps: [
        { text: 'Defend Tito\'s street – wave 1.', target: { ...CEDAR, r: 40 }, setup: d => { G.combat.give('shotgun', 24); d.w = spawnSquad(G, 5, { x0: -1340, x1: -1220, z0: -40, z1: 120 }, { gang: 'dust', color: GANGS.dust.color, weapon: 'pistol' }); },
          done: d => allDown(G, d.w) },
        { text: 'Here comes wave 2 – they brought SMGs.', setup: d => { d.w = spawnSquad(G, 6, { x0: -1360, x1: -1200, z0: -60, z1: 140 }, { gang: 'dust', color: GANGS.dust.color, weapon: 'smg' }); },
          done: d => allDown(G, d.w) },
      ] },
    { id: 'm12', title: 'Wrong Number', giver: 'Dex "Wire" Moreno', start: { x: 88.6, z: 200 }, reward: 16000,
      intro: '"A city bus has our phones hidden under the back seat. Don\'t ask. Take the whole bus to the Dockside Garage. Yes, the whole bus."',
      steps: [
        { text: 'Steal the Metroliner bus.', target: d => ({ x: d.bus.pos.x, z: d.bus.pos.z, r: 0 }),
          setup: d => { d.bus = G.traffic.acquire('bus'); d.bus.reset(83.5, 320, 0); d.bus.parked = true; d.bus.persistent = true; },
          done: d => P().vehicle === d.bus, fail: d => (d.bus.state !== 'ok' ? 'The bus is wrecked' : null) },
        { text: 'Drive the bus to the Dockside Garage – the police are on to you.', target: () => ({ x: at('garage1').x, z: at('garage1').z, r: 9 }), vehicle: true, timer: 240,
          setup: () => G.police.setMin(2), done: d => P().vehicle === d.bus, fail: d => (d.bus.state !== 'ok' ? 'The bus is wrecked' : null) },
      ] },
    { id: 'm13', title: 'Velvet Rope', giver: 'Velvet Room manager', start: () => ({ x: at('velvet').x, z: at('velvet').z - 10 }), reward: 18000,
      intro: 'The manager adjusts his tie. "Saints crew wants protection money from my club. You\'re the protection now."',
      steps: [
        { text: 'Take out the Saints outside the Velvet Room.', setup: d => { const v = at('velvet'); d.w = spawnSquad(G, 7, { x0: v.x - 60, x1: v.x + 60, z0: v.z - 60, z1: v.z + 60 }, { gang: 'saints', color: 0xf1c40f, weapon: 'pistol' }); },
          done: d => allDown(G, d.w) },
        { text: 'Their boss showed up himself – take him down.', target: d => ({ x: d.boss.pos.x, z: d.boss.pos.z, r: 0 }),
          setup: d => { const v = at('velvet'); d.boss = spawnSquad(G, 1, { x0: v.x - 20, x1: v.x + 20, z0: v.z - 20, z1: v.z + 20 }, { gang: 'saints', color: 0x111111, weapon: 'smg', hp: 300 })[0]; },
          done: d => !d.boss.alive },
      ] },
    { id: 'm14', title: 'Dust Devil', giver: 'Vera Lisk', start: NORTHGATE, reward: 20000,
      intro: '"Courier bike, five drop points across the northern flats, four minutes. My buyers don\'t wait and neither does the sun."',
      steps: [
        { text: 'Get on the courier bike.', target: d => ({ x: d.bike.pos.x, z: d.bike.pos.z, r: 0 }),
          setup: d => { d.bike = G.traffic.acquire('moto'); d.bike.reset(-636.5, -1110, 0, 0xe67e22); d.bike.parked = true; d.bike.persistent = true; },
          done: d => P().vehicle === d.bike },
        ...[[-320, -1360], [0, -1440], [160, -1120], [-160, -880], [-560, -960]].map(([x, z], i) => (
          { text: `Drop point ${i + 1}/5.`, target: { x, z, r: 9 }, vehicle: true, timer: 80,
            fail: d => (d.bike.state !== 'ok' ? 'The bike is wrecked' : null) })),
      ] },
    { id: 'm15', title: 'Penthouse', giver: 'Mama Rosa', start: DINER, reward: 150000,
      intro: '"Vera Lisk was using you. She sold your name to the Saltjaw. Northgate tower, top floor guards, her bodyguards downstairs. Finish this." (You receive a Longreach .50.)',
      steps: [
        { text: 'Go to Northgate.', target: { x: -640, z: -1200, r: 60 }, setup: () => G.combat.give('sniper', 15) },
        { text: 'Take out Vera\'s bodyguards.', setup: d => { d.g = spawnSquad(G, 8, { x0: -720, x1: -560, z0: -1280, z1: -1120 }, { kind: 'gang', gang: 'saltjaw', color: 0x222222, weapon: 'rifle' }); },
          done: d => allDown(G, d.g) },
        { text: 'Vera is escaping – stop her.', setup: d => { d.boss = spawnSquad(G, 1, { x0: -700, x1: -580, z0: -1260, z1: -1140 }, { gang: 'saltjaw', color: 0xc0c0c0, weapon: 'smg', hp: 500 })[0]; },
          target: d => ({ x: d.boss.pos.x, z: d.boss.pos.z, r: 0 }), done: d => !d.boss.alive },
      ] },
  ];
}

const RACES = [
  { id: 'r1', name: 'Meridian Sprint', nodes: [[0, -1], [0, 2], [2, 2], [2, -2], [-2, -2], [-2, 1], [0, 1]] },
  { id: 'r2', name: 'Coral Coast Run', nodes: [[-6, 8], [-2, 8], [2, 8], [6, 8], [6, 5], [2, 5], [-2, 5]] },
  { id: 'r3', name: 'Dustline Dash', nodes: [[-6, -8], [-2, -8], [2, -8], [6, -8], [6, -10], [-6, -10]] },
];

export class Missions {
  constructor(G) {
    this.G = G; this.story = 0; this.cur = null; this.raceBest = {}; this.jumpsDone = []; this.shellGot = []; this.taxiLevel = 0; this.vigLevel = 1;
    this.defs = storyDefs(G);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 60, 20, 1, true), beamMat); this.beam.visible = false; G.scene.add(this.beam);
    this.startBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 40, 16, 1, true), beamMat.clone()); this.startBeam.material.color.set(0xffaa00); G.scene.add(this.startBeam);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(14, 0.9, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffd700 })); this.ring.visible = false; G.scene.add(this.ring);
    this._ramps(); this._shells();
    this.jump = null;
  }

  // ---------- world props ----------
  _ramps() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#111' : '#ffcc00'; g.fillRect(0, i * 8, 64, 8); }
    const mat = new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) });
    for (const r of RAMPS) {
      const len = Math.hypot(r.L, r.H), m = new THREE.Mesh(new THREE.BoxGeometry(r.W, 0.3, len), mat);
      m.position.set(r.x, r.H / 2, r.z); m.rotation.set(-Math.atan2(r.H, r.L), r.h, 0, 'YXZ'); m.receiveShadow = true;
      this.G.scene.add(m);
    }
  }
  _shells() {
    const r = rng(777); this.shellPos = [];
    while (this.shellPos.length < 30) {
      const kx = Math.round((r() - 0.5) * 22), kz = Math.round(-11 + r() * 20), sx = r() < 0.5 ? 1 : -1, sz = r() < 0.5 ? 1 : -1;
      const x = kx * BLOCK + sx * (roadHalf(kx) + 1.5), z = kz * BLOCK + sz * (roadHalf(kz) + 1.5);
      if (onLand(x, z) && !inAirportCore(x, z) && z < 725) this.shellPos.push({ x, z });
    }
    this.shells = new THREE.InstancedMesh(new THREE.ConeGeometry(0.35, 0.6, 6), new THREE.MeshBasicMaterial({ color: 0xffd23f }), 30);
    this.shells.frustumCulled = false; this.G.scene.add(this.shells);
    this._m = new THREE.Matrix4();
  }

  // ---------- engine ----------
  nextStory() { return this.defs[this.story] || null; }
  startPos(def) { return typeof def.start === 'function' ? def.start() : def.start; }
  nearStart(pos) {
    const d = this.nextStory();
    if (!d || this.cur) return null;
    const s = this.startPos(d);
    return Math.hypot(pos.x - s.x, pos.z - s.z) < 3 ? d : null;
  }
  offerStory(def) {
    this.G.menus.confirm(def.intro, () => this.start(def, 'story'), `${def.giver}: ${def.title}`);
  }

  start(def, kind) {
    if (this.cur) this.fail('Replaced by a new job', true);
    this.cur = { def, kind, i: -1, d: {}, t0: this.G.game.time };
    this.G.ui.toast(def.title.toUpperCase(), 2.5);
    this._next();
  }
  _step() { return this.cur.def.steps[this.cur.i]; }
  _target(s) { return !s.target ? null : typeof s.target === 'function' ? s.target(this.cur.d) : s.target; }
  _next() {
    const c = this.cur;
    c.i++;
    if (c.i >= c.def.steps.length) { this._pass(); return; }
    const s = this._step();
    c.timer = s.timer ?? null;
    s.setup?.(c.d);
    const tg = this._target(s);
    const G = this.G;
    if (tg && tg.r) { G.game.waypoint = { x: tg.x, z: tg.z }; G.game.route = gpsRoute(G.player.pos.x, G.player.pos.z, tg.x, tg.z); } else { G.game.waypoint = null; G.game.route = null; }
  }
  _pass() {
    const G = this.G, c = this.cur, def = c.def;
    let reward = def.reward || 0;
    if (def.onPass) reward = def.onPass(c) ?? reward;
    if (reward) G.economy.add(reward);
    G.ui.toast(`MISSION PASSED${reward ? ` +${fmt(reward)}` : ''}`, 3.5);
    if (c.kind === 'story') { this.story++; if (this.story >= this.defs.length) setTimeout(() => G.ui.toast('You run Port Verano. Thanks for playing!', 5), 3800); }
    this.cur = null; this._clear();
    G.save();
    if (c.kind === 'taxi') setTimeout(() => !this.cur && this.startTaxi(), 1500);
    if (c.kind === 'vigilante') { this.vigLevel++; setTimeout(() => !this.cur && this.startVigilante(), 2500); }
  }
  fail(reason, silent = false) {
    if (!this.cur) return;
    if (!silent) this.G.ui.toast(`MISSION FAILED — ${reason}`, 3.5);
    this.cur.def.cleanup?.(this.cur.d);
    this.cur = null; this._clear();
  }
  _clear() { this.G.game.waypoint = null; this.G.game.route = null; this.G.game.timer = null; this.G.game.objectiveText = null; }
  cancel() { this.fail('Cancelled'); }

  update(dt) {
    const G = this.G, P = G.player, pos = P.vehicle ? P.vehicle.pos : P.pos;
    this._updateProps(dt, pos);
    const next = this.nextStory();
    this.startBeam.visible = !this.cur && !!next;
    if (this.startBeam.visible) { const s = this.startPos(next); this.startBeam.position.set(s.x, 20, s.z); }
    const c = this.cur;
    this.beam.visible = this.ring.visible = false;
    if (!c) return;
    const s = this._step();
    G.game.objectiveText = s.label ? `${s.text} ${s.label(c.d)}` : s.text;
    G.game.timer = c.timer != null ? fmtT(Math.max(0, c.timer)) : c.def.clock ? fmtT(G.game.time - (c.d.t0 ?? G.game.time)) : null;
    if (c.timer != null && (c.timer -= dt) <= 0) { this.fail('Out of time'); return; }
    const f = s.fail?.(c.d);
    if (f) { this.fail(f); return; }
    s.tick?.(c.d, dt);
    const tg = this._target(s);
    let reached = true;
    if (tg) G.game.waypoint = { x: tg.x, z: tg.z };
    if (tg && tg.r) {
      if (tg.ring) { this.ring.visible = true; this.ring.position.set(tg.x, tg.y, tg.z); this.ring.lookAt(pos.x, tg.y, pos.z); }
      else { this.beam.visible = true; this.beam.position.set(tg.x, 30, tg.z); this.beam.scale.set(Math.min(tg.r, 12), 1, Math.min(tg.r, 12)); }
      const dy = tg.y != null ? Math.abs(pos.y - tg.y) : 0;
      reached = Math.hypot(pos.x - tg.x, pos.z - tg.z) < tg.r && dy < tg.r && (!s.vehicle || !!P.vehicle);
      G.game.waypoint = { x: tg.x, z: tg.z };
    }
    if (reached && (!s.done || s.done(c.d, dt))) { s.onDone?.(c.d); this._next(); }
  }

  onPlayerDown(why) { if (this.cur) this.fail(why); }

  // ---------- stunts, collectibles ----------
  _updateProps(dt, pos) {
    const G = this.G, v = G.player.vehicle;
    if (v && v.air && v.y !== undefined) { if (!this.jump) this.jump = { t: 0, ramp: v.lastRamp, x: v.pos.x, z: v.pos.z }; this.jump.t += dt; }
    else if (this.jump) {
      const j = this.jump, dist = Math.hypot(pos.x - j.x, pos.z - j.z);
      this.jump = null;
      if (j.t > 0.9 && j.ramp != null) {
        if (!this.jumpsDone.includes(j.ramp) && dist > 20) { this.jumpsDone.push(j.ramp); G.economy.add(1000); G.ui.toast(`UNIQUE STUNT BONUS +$1,000 (${this.jumpsDone.length}/${RAMPS.length})`, 3); G.save(); }
        else { G.economy.add(100); G.ui.toast(`Stunt jump ${dist.toFixed(0)} m +$100`, 2); }
      }
      if (v && v.landImpact > 12) v.damage(v.landImpact * 15);
    }
    for (let i = 0; i < this.shellPos.length; i++) {
      const sp = this.shellPos[i], got = this.shellGot.includes(i);
      this._m.makeRotationY(G.game.time * 2); this._m.setPosition(sp.x, got ? -50 : 0.6 + Math.sin(G.game.time * 3 + i) * 0.15, sp.z);
      this.shells.setMatrixAt(i, this._m);
      if (!got && Math.hypot(pos.x - sp.x, pos.z - sp.z) < 1.8) {
        this.shellGot.push(i); G.economy.add(250);
        G.ui.toast(`Golden seashell ${this.shellGot.length}/30 +$250`, 2);
        if (this.shellGot.length === 30) { G.economy.add(25000); G.ui.toast('All 30 seashells! +$25,000', 4); }
        G.save();
      }
    }
    this.shells.instanceMatrix.needsUpdate = true;
  }

  // ---------- side activities ----------
  startRace(r) {
    const pts = r.nodes.map(([kx, kz]) => ({ x: kx * BLOCK, z: kz * BLOCK }));
    let dist = 0; for (let i = 1; i < pts.length; i++) dist += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const gold = dist / 26, silver = dist / 22, bronze = dist / 18;
    const steps = [{ text: `Get to the start of ${r.name} in a vehicle.`, target: { ...pts[0], r: 12 }, vehicle: true, onDone: () => { this.cur.d.t0 = this.G.game.time; } },
      ...pts.slice(1).map((p, i) => ({ text: `Checkpoint ${i + 1}/${pts.length - 1}`, target: { ...p, r: 12 }, vehicle: true }))];
    this.start({ title: r.name, steps, clock: true, reward: 0, onPass: c => {
      const tm = this.G.game.time - c.d.t0, best = this.raceBest[r.id];
      if (!best || tm < best) this.raceBest[r.id] = tm;
      const medal = tm <= gold ? ['GOLD', 3000] : tm <= silver ? ['SILVER', 1500] : tm <= bronze ? ['BRONZE', 700] : ['no medal', 0];
      setTimeout(() => this.G.ui.toast(`${fmtT(tm)} — ${medal[0]}`, 3), 3600);
      return medal[1];
    } }, 'race');
  }

  startTaxi() {
    const G = this.G, P = G.player;
    const vt = P.vehicle?.type;
    if (!vt || ['moto', 'plane', 'heli', 'boat'].includes(vt)) { G.ui.toast('You need a car for taxi work', 2); return; }
    const pick = (rMin, rMax) => { for (let i = 0; i < 30; i++) { const a = Math.random() * 6.28, r = rMin + Math.random() * (rMax - rMin); const s = G.peds.cornerInRect({ x0: P.pos.x + Math.cos(a) * r - 20, x1: P.pos.x + Math.cos(a) * r + 20, z0: P.pos.z + Math.sin(a) * r - 20, z1: P.pos.z + Math.sin(a) * r + 20 }); if (s) return s; } return null; };
    const from = pick(60, 140), to = pick(300, 700);
    if (!from || !to) { G.ui.toast('No fares nearby', 1.5); return; }
    const dist = Math.hypot(to.x - from.x, to.z - from.z), pay = Math.round(40 + dist * 0.25);
    const stopped = () => P.vehicle && Math.abs(P.vehicle.speed) < 3;
    this.start({ title: `Taxi fare #${++this.taxiLevel}`, reward: pay, steps: [
      { text: 'Pick up the passenger (stop next to them).', target: { x: from.x, z: from.z, r: 8 }, vehicle: true, setup: d => { d.p = G.peds.spawn('civ', from.x, from.z, { state: 'guard' }); }, done: stopped,
        onDone: d => { d.p.mesh.visible = false; G.peds.list.splice(G.peds.list.indexOf(d.p), 1); } },
      { text: `Drive the passenger to the destination (${fmt(pay)} fare).`, target: { x: to.x, z: to.z, r: 9 }, vehicle: true, timer: Math.round(dist / 11 + 25), done: stopped },
    ] }, 'taxi');
  }

  startVigilante() {
    const G = this.G;
    const steps = [{ text: `Vigilante level ${this.vigLevel}: take out the armed crew.`, setup: d => { d.v = G.gangs.ambush(); if (!d.v) d.none = true; },
      target: d => (d.v ? { x: d.v.pos.x, z: d.v.pos.z, r: 0 } : null),
      done: d => d.none || d.v.state !== 'ok' || (d.v.crew && allDown(G, d.v.crew)) }];
    this.start({ title: 'Vigilante', reward: 400 * this.vigLevel, steps }, 'vigilante');
  }

  startArmored() {
    const G = this.G, P = G.player;
    let v = null;
    for (let i = 0; i < 25 && !v; i++) v = G.traffic._trySpawn(P.pos.x, P.pos.z, false, false, 'swat', [120, 220], true);
    if (!v) { G.ui.toast('No armored truck on the streets right now — try again', 2); return; }
    v.setPaint(0x8a8f94); v.health = 3000; v.persistent = true;
    this.start({ title: 'Armored Truck', reward: 0, steps: [{ text: 'Stop the armored truck and grab the cash.', target: () => ({ x: v.pos.x, z: v.pos.z, r: 0 }),
      done: () => v.state !== 'ok' || v.health < 1500, onDone: () => {
        for (let i = 0; i < 3; i++) G.peds.dropCash(v.pos.x + (Math.random() - 0.5) * 6, v.pos.z + (Math.random() - 0.5) * 6, 2000);
        G.police.setMin(3); G.ui.toast('Cash bags everywhere — grab them!', 2.5);
      } }] }, 'heist');
  }

  renderPhone(b, rer) {
    const G = this.G, next = this.nextStory();
    if (this.cur) b.append(el('div', { class: 'row' }, el('span', {}, `Active: ${this.cur.def.title}`), el('button', { onclick: () => { this.cancel(); rer(); } }, 'Cancel')));
    b.append(el('h3', {}, `Story ${this.story}/${this.defs.length}`),
      el('p', {}, next ? `Next: "${next.title}" from ${next.giver} — go to the orange beam.` : 'Story complete — you run Port Verano.'),
      next ? el('button', { onclick: () => { const s = this.startPos(next); G.game.waypoint = { ...s }; G.game.route = gpsRoute(G.player.pos.x, G.player.pos.z, s.x, s.z); G.menus.close(); } }, 'Set GPS to mission start') : null,
      el('h3', {}, 'Jobs'),
      el('div', { class: 'btnrow wrap' },
        el('button', { onclick: () => { G.menus.close(); this.startTaxi(); } }, 'Taxi fares'),
        el('button', { onclick: () => { G.menus.close(); this.startVigilante(); } }, `Vigilante (lvl ${this.vigLevel})`),
        el('button', { onclick: () => { G.menus.close(); this.startArmored(); } }, 'Armored truck heist')),
      el('h3', {}, 'Street races'),
      ...RACES.map(r => el('div', { class: 'row' }, el('span', {}, `${r.name}${this.raceBest[r.id] ? ` — best ${fmtT(this.raceBest[r.id])}` : ''}`),
        el('button', { onclick: () => { G.menus.close(); this.startRace(r); } }, 'Race'))),
      el('p', { class: 'small' }, `Stunt jumps ${this.jumpsDone.length}/${RAMPS.length} (yellow ramps on the avenues) · Golden seashells ${this.shellGot.length}/30`));
  }
}
