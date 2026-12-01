// Entry point: renderer, shared game context G, state machine
// (loading → ready → playing ⇄ paused / map / menu / dead), main loop.
import * as THREE from 'three';
import { Input } from './input.js';
import { settings, QUALITY } from './settings.js';
import { World } from './world.js';
import { Environment } from './environment.js';
import { Player } from './player.js';
import { CameraRig } from './camera.js';
import { UI } from './ui.js';
import { Traffic } from './traffic.js';
import { Particles } from './particles.js';
import { GameAudio } from './audio.js';
import { Peds } from './peds.js';
import { Combat } from './combat.js';
import { Police } from './police.js';
import { Gangs } from './gangs.js';
import { Economy } from './economy.js';
import { Clubs } from './clubs.js';
import { Menus } from './menus.js';
import { saveGame, loadGame } from './save.js';
import { HOSPITAL, POLICE_STATION, PLACES, RADIO } from './data.js';
import { Fleet, PlayerDrone } from './craft.js';
import { Missions } from './missions.js';
import { t } from './i18n.js';
import { goFullscreen, isTouchDevice, clamp } from './utils.js';

const canvas = document.getElementById('game');
const input = new Input(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouchDevice(), powerPreference: 'high-performance' });
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// filmic tone mapping: softer highlights and more natural contrast than plain sRGB output
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.35;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 600);

let q = QUALITY[settings.quality] || QUALITY.medium;
const SPAWN = { x: 11.5, z: 40 };
const game = {
  state: 'loading', lastChange: 0, touchUI: false, time: 0, money: 0, wanted: 0,
  objective: 'objM3', waypoint: null, route: null, hint: '', aiming: false, hurtT: 0,
};

// Shared context passed to every system.
const G = { scene, camera, input, game, renderer, stats: { kills: 0, maxStars: 0, deaths: 0, arrests: 0 } };
Object.defineProperty(G, 'q', { get: () => q });
G.world = new World(scene, renderer, q);
G.env = new Environment(scene, G.world, q);
G.player = new Player(scene);
G.rig = new CameraRig(camera);
G.particles = new Particles(scene);
G.audio = new GameAudio();
G.traffic = new Traffic(scene, G.world, G.particles);
G.peds = new Peds(G);
G.traffic.peds = G.peds;
G.combat = new Combat(G);
G.police = new Police(G);
G.gangs = new Gangs(G);
G.clubs = new Clubs(G);
G.menus = new Menus(G);
G.economy = new Economy(G);
G.skills = { driving: 0, shooting: 0, flying: 0, stamina: 0 };
G.fleet = new Fleet(G);
G.drone = new PlayerDrone(scene);
G.missions = new Missions(G);
const { world, env, player, rig, traffic, peds, combat, police, gangs, economy, clubs, menus, audio, missions } = G;

const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2a6f97 }));
water.position.y = -0.35;
scene.add(water);
const flash = new THREE.PointLight(0xffa050, 0, 45);
scene.add(flash);

G.flashAt = (x, y, z) => { flash.position.set(x, y + 2, z); flash.intensity = 60; };
G.hurtPlayer = dmg => {
  if (game.state !== 'playing') return;
  const a = Math.min(player.armor, dmg * 0.66);
  player.armor -= a; player.health -= dmg - a;
  game.hurtT = 0.25;
};
let saveT = 0;
G.save = () => { saveT = 0; saveGame(G); };

function setState(s) { game.state = s; game.lastChange = performance.now(); }

const actions = G.actions = {
  start() { ui.hideStart(); audio.init(); if (game.touchUI) goFullscreen(); actions.play(); },
  play() { setState('playing'); audio.suspend(false); if (!game.touchUI) input.lockPointer(); },
  pause() { setState('paused'); audio.suspend(true); input.unlockPointer(); ui.showPause(true); },
  resume() { ui.showPause(false); actions.play(); },
  openMap() { setState('map'); input.unlockPointer(); ui.showMap(true); },
  closeMap() { ui.showMap(false); actions.play(); },
  openMenu() { setState('menu'); input.unlockPointer(); },
  closeMenu() { if (game.state === 'menu') actions.play(); },
  onSetting(key) {
    if (key === 'quality') applyQuality();
    if (key === 'touchMode') applyTouchMode();
    if (key === 'weather') env.setWeather(settings.weather);
    if (key === 'volume') audio.setVolume(settings.volume);
  },
};

const ui = G.ui = new UI({
  G, game, input, player, rig, env, actions,
  renderInfo: () => `${renderer.info.render.calls} calls · ${world.chunks.size} chunks · ${traffic.list.length} veh · ${peds.list.length} peds`,
});

input.onToggleRun = on => ui.toast(on ? 'Running ON (Caps Lock to walk)' : 'Walking (Caps Lock to run)', 1.4);
input.onAction = a => {
  if (performance.now() - game.lastChange < 200) return;
  const s = game.state;
  if (s === 'playing') {
    if (a === 'map' && !clubs.active) actions.openMap();
    else if (a === 'pause') actions.pause();
    else if (a === 'phone') economy.openPhone();
    else if ((a === 'wheel' || a === 'weapon')) menus.openWheel();
  } else if (s === 'map') { if (a === 'map' || a === 'pause') actions.closeMap(); }
  else if (s === 'menu') { if (a === 'pause' || a === 'phone' || a === 'wheel' || a === 'weapon') menus.close(); }
  else if (s === 'paused') { if (a === 'pause' && !ui.back()) actions.resume(); }
};

document.addEventListener('pointerlockchange', () => {
  if (!input.locked && game.state === 'playing' && !game.touchUI) actions.pause();
});

// ---- vehicle events ----
const distToPlayer = v => Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z);
traffic.events.onImpact = (v, imp) => {
  const d = distToPlayer(v);
  if (d < 60) audio.crash(imp, d);
  if (v === player.vehicle) {
    rig.shake(Math.min(0.6, imp * 0.03));
    if (imp > 14) G.hurtPlayer((imp - 14) * 2);
    if (imp > 6) police.crime(5, v.pos);
  }
};
traffic.events.onExplode = v => {
  const d = distToPlayer(v);
  audio.explosion(d); G.flashAt(v.pos.x, 1, v.pos.z);
  rig.shake(clamp(1.5 - d * 0.03, 0, 1.5));
  combat.explode(v.pos.x, 1, v.pos.z, 8, 120, 'npc', { noVehicles: true, noFx: true });
  if (player.vehicle === v) player.health = 0;
};
traffic.events.onHitPlayer = sp => { audio.crash(sp, 0); rig.shake(0.3); game.hurtT = 0.3; };
traffic.events.onHonk = v => audio.horn(distToPlayer(v));
traffic.events.onDeploy = v => police.deploy(v);

// who can see a spot: police within 60 m, civilians within 25 m
function witnesses(pos) {
  let cop = false, civ = 0;
  for (const p of peds.list) {
    if (!p.alive) continue;
    const d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z);
    if ((p.kind === 'cop' || p.kind === 'swat') && d < 60) cop = true;
    else if (p.kind === 'civ' && d < 25) civ++;
  }
  for (const c of traffic.list) if (c.siren && c.active && Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < 60) cop = true;
  return { cop, civ };
}

function enterVehicle(v) {
  if (v.driver === 'ai' || (v.ai && v.ai.mode === 'chase')) {
    const lx = Math.cos(v.h), lz = -Math.sin(v.h), o = v.spec.wid / 2 + 0.8;
    peds.spawnFleeing(v.pos.x + lx * o, v.pos.z + lz * o, player.pos.x, player.pos.z);
    // carjacking only gets reported if someone sees it: certain with a cop nearby, otherwise a coin flip per witness
    const w = witnesses(v.pos);
    if (w.cop || (w.civ > 0 && Math.random() < Math.min(0.85, 0.35 + w.civ * 0.15))) police.crime(15, v.pos);
    else ui.toast('Nobody reported it', 1.5);
  } else if (v.siren) police.crime(30, v.pos);
  else if (v.parked && !v.persistent && Math.random() < 0.3) { // car alarm
    audio.horn(0); setTimeout(() => audio.horn(0), 350);
    ui.toast('Car alarm!', 1.5);
    const w = witnesses(v.pos);
    if (w.cop || w.civ > 1) police.crime(8, v.pos);
  }
  v.driver = 'player'; v.ai = null; v.parked = false; v.persistent = true;
  player.vehicle = v;
  rig.idleLook = 10;
  ui.toast(v.spec.name, 1.5);
}

function exitVehicle() {
  const v = player.vehicle;
  if (!v) return;
  const spd = Math.abs(v.speed), lx = Math.cos(v.h), lz = -Math.sin(v.h), o = v.spec.wid / 2 + 0.9;
  player.vehicle = null;
  player.leaveVehicle();
  for (const s of [1, -1]) {
    player.pos.set(v.pos.x + lx * o * s, 0, v.pos.z + lz * o * s);
    const bx = player.pos.x, bz = player.pos.z;
    world.collideCircle(player.pos, 0.4);
    if (Math.hypot(player.pos.x - bx, player.pos.z - bz) < 0.3) break;
  }
  world.clampToLand(player.pos);
  player.facing = v.h;
  v.driver = null; v.parked = spd < 3; v.gripMul = 1;
  if (radioIdx) { radioIdx = 0; audio.stopMusic(); }
  if (spd > 8) {
    player.vel.set(v.vx * 0.5, 0, v.vz * 0.5); player.vy = 4; player.onGround = false;
    G.hurtPlayer(spd * 1.2);
    ui.toast(t('bailed'), 1.5);
  }
}
G.exitVehicle = exitVehicle;

function respawn(title, sub, at, penalty) {
  setState('dead');
  missions.onPlayerDown(title === 'CUFFED' ? 'You got cuffed' : 'You flatlined');
  if (G.drone.active) G.drone.recall(G);
  if (clubs.active) clubs.exit();
  if (player.vehicle) exitVehicle();
  menus.close();
  audio.engine(false, 0, 0); audio.skid(0);
  economy.loseCargo(title === 'CUFFED' ? 'seized by police' : 'dropped');
  police.clear();
  ui.showDeath(true, title, sub);
  setTimeout(() => {
    ui.showDeath(false);
    player.health = player.maxHealth; player.stamina = 100;
    player.pos.set(at.x, 0, at.z); player.vel.set(0, 0, 0); player.vy = 0;
    economy.money = Math.max(0, economy.money - penalty);
    rig.first = true;
    G.save();
    actions.play();
  }, 3500);
}
function die() {
  G.stats.deaths++;
  const home = PLACES.find(p => p.id === economy.spawn);
  respawn('FLATLINED', `Patched up${home ? '' : ' at St. Aurel Hospital'}. Bill: $${Math.min(economy.money, 250)}`, home || HOSPITAL, 250);
}
G.busted = () => {
  if (game.state !== 'playing') return;
  G.stats.arrests++;
  const fine = Math.min(2000, Math.round(economy.money * 0.1));
  for (const id in combat.inv) combat.inv[id].ammo = Math.floor(combat.inv[id].ammo / 2);
  respawn('CUFFED', `Released from Verano PD. Fine: $${fine}. Half your ammo was confiscated.`, POLICE_STATION, fine);
};

function applyQuality() {
  q = QUALITY[settings.quality] || QUALITY.medium;
  renderer.setPixelRatio(Math.min(devicePixelRatio, q.pr));
  renderer.shadowMap.enabled = q.shadows;
  world.setQuality(q); env.setQuality(q); traffic.setQuality(q);
  scene.traverse(o => { if (o.material && !Array.isArray(o.material)) o.material.needsUpdate = true; });
  camera.far = q.fog + 80;
  camera.updateProjectionMatrix();
}
// 'auto' follows the input actually used: a touch switches to touch controls,
// keyboard or real mouse movement switches back to desktop controls.
let lastInput = null; // 'touch' | 'desktop' | null (not yet known → guess from the device)
function noteInput(kind) {
  if (settings.touchMode !== 'auto' || kind === lastInput) return;
  const was = game.touchUI; lastInput = kind; applyTouchMode();
  if (game.touchUI !== was && game.state === 'ready') ui.showStart(game.touchUI);
}
addEventListener('pointerdown', e => noteInput(e.pointerType === 'touch' ? 'touch' : 'desktop'), true);
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) noteInput('desktop'); }, true);
addEventListener('keydown', () => noteInput('desktop'), true);

function applyTouchMode() {
  const auto = lastInput ? lastInput === 'touch' : isTouchDevice();
  game.touchUI = settings.touchMode === 'on' || (settings.touchMode === 'auto' && auto);
  input.touchActive = game.touchUI;
  document.body.classList.toggle('touch', game.touchUI);
  document.getElementById('touch').classList.toggle('hidden', !game.touchUI);
  if (game.touchUI) input.unlockPointer();
}
function onResize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', onResize);

async function load() {
  applyTouchMode(); applyQuality(); onResize();
  env.setWeather(settings.weather);
  let hadSave = false;
  try { hadSave = loadGame(G); } catch (e) { console.warn('Save could not be loaded, starting fresh', e); }
  // TEMPORARY: always start in front of The Velvet Room. Set TEMP_SPAWN to null to restore normal spawning.
  const TEMP_SPAWN = 'velvet';
  const home = PLACES.find(p => p.id === (TEMP_SPAWN || economy.spawn)) || SPAWN;
  player.pos.set(home.x, 0, home.z);
  player.facing = Math.PI; rig.yaw = 0;
  if (TEMP_SPAWN === 'velvet') { player.facing = -Math.PI / 2; rig.yaw = Math.PI / 2; } // face the club entrance
  if (!hadSave) { combat.give('pistol', 48); combat.select('pistol'); economy.money = 2500; }
  let total = null;
  for (;;) {
    const rem = world.update(player.pos.x, player.pos.z, 3);
    if (total === null) total = rem + 3;
    ui.setLoading(1 - rem / total);
    if (rem <= 0) break;
    // rAF pauses in background tabs; the timeout keeps loading going there.
    await new Promise(r => { const t = setTimeout(r, 50); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
  }
  rig.update(0, player, input, world);
  camera.updateMatrixWorld();
  const starter = traffic.acquire('sedan');
  starter.reset(home.x - 2.8, home.z - 5, Math.PI, 0xc0392b);
  starter.parked = true;
  traffic.prime(player, camera);
  ui.hideLoading();
  setState('ready');
  ui.showStart(game.touchUI);
  requestAnimationFrame(frame);
}

const ctrl = { throttle: 0, steer: 0, brake: false, handbrake: false, up: false, down: false };
const isCraft = v => !!v && (v.type === 'plane' || v.type === 'heli' || v.type === 'boat');
// camera proxy while flying the drone (speed 0 → no auto chase-swing, the player steers the view)
const droneView = { pos: G.drone.pos, speed: 0, facing: 0, vehicle: { pos: G.drone.pos, spec: G.drone.spec, h: 0, speed: 0 } };
let radioIdx = 0;
function cycleRadio() {
  radioIdx = (radioIdx + 1) % RADIO.length;
  const st = RADIO[radioIdx];
  if (st) { audio.startMusic(st.style); ui.toast(`📻 ${st.name}`, 1.5); } else { audio.stopMusic(); ui.toast('Radio off', 1); }
}
G.launchDrone = () => {
  if (!economy.drone) { ui.toast('Buy a drone at Iron & Ember Arms first', 2); return; }
  if (player.vehicle || clubs.active) { ui.toast('Get on foot to fly the drone', 1.5); return; }
  G.drone.launch(G);
};
const clock = new THREE.Clock();
let lightT = 0, lastCtx = '', lastHour = -1;

// muzzle flash: one shared point light, flashed for a few frames at the gun
const muzzleLight = new THREE.PointLight(0xffc070, 0, 16, 1.6); scene.add(muzzleLight);
let flashT = 0;
G.muzzleFlash = p => { muzzleLight.position.set(p.x, p.y + 0.1, p.z); flashT = 0.05; };
// headlights on the player's car at night
const headlight = new THREE.SpotLight(0xfff2d6, 0, 55, 0.55, 0.55, 1.1);
scene.add(headlight, headlight.target);
function updateCarLights(dt, inside) {
  flashT -= dt;
  muzzleLight.intensity = flashT > 0 ? 90 : 0;
  const v = player.vehicle, night = world.night || 0;
  if (v && !inside && night > 0.3 && v.type !== 'plane' && v.type !== 'heli' && v.state === 'ok') {
    const fx = Math.sin(v.h), fz = Math.cos(v.h), L = v.spec.len / 2;
    headlight.position.set(v.pos.x + fx * L, (v.pos.y || 0) + 1, v.pos.z + fz * L);
    headlight.target.position.set(v.pos.x + fx * (L + 22), 0, v.pos.z + fz * (L + 22));
    headlight.intensity = 260 * Math.min(1, (night - 0.3) * 3);
  } else headlight.intensity = 0;
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  input.update();
  const active = game.state === 'playing' && (game.touchUI || input.locked);
  ui.setClickOverlay(game.state === 'playing' && !game.touchUI && !input.locked);
  const inside = clubs.active;
  const W = inside ? inside.room : world;

  let nearVeh = null, place = null, spot = null;
  game.aiming = active && !player.vehicle && !inside && input.isHeld('aim') && !combat.weapon.melee;
  if (game.aiming) player.aimFace = 0.2;
  let msStart = null;
  const D = G.drone, sk = G.skills;
  if (active) {
    game.time += dt;
    if (input.pressed('drone') && !inside) { if (D.active) D.recall(G); else G.launchDrone(); }
    const v = player.vehicle;
    if (v) {
      ctrl.throttle = input.move.y; ctrl.steer = input.move.x;
      ctrl.brake = ctrl.up = input.rawHeld('jump') || input.rawHeld('brake');
      ctrl.handbrake = ctrl.down = input.rawHeld('sprint') || input.rawHeld('handbrake');
    }
    if (D.active) { D.update(dt, G); if (input.pressed('enter')) D.recall(G); }
    else if (v) {
      if (input.pressed('horn')) audio.horn(0);
      if (input.pressed('radio')) cycleRadio();
      // F also gets out, unless it is needed for a drive-in place (garage, respray…).
      const fExit = input.pressed('interact') && !economy.nearPlace(v.pos, true);
      if (input.pressed('enter') || fExit) { exitVehicle(); input.pressedSet.delete('interact'); }
    } else {
      player.update(dt, input, rig.yaw, W);
      if (!inside) {
        nearVeh = traffic.findEnterable(player.pos) || G.fleet.findEnterable(player.pos);
        // F also gets in, unless a mission start or shop is right here.
        const fEnter = input.pressed('interact') && !missions.nearStart(player.pos) && !economy.nearPlace(player.pos, false);
        if (nearVeh && (input.pressed('enter') || fEnter)) { enterVehicle(nearVeh); nearVeh = null; input.pressedSet.delete('interact'); }
      }
    }
    if (inside) {
      spot = clubs.near(player.pos);
      if (spot && input.pressed('interact')) spot.act();
      clubs.update(dt);
    } else {
      msStart = !player.vehicle && !D.active ? missions.nearStart(player.pos) : null;
      place = msStart ? null : economy.nearPlace(player.vehicle ? player.vehicle.pos : player.pos, !!player.vehicle);
      if (input.pressed('interact')) { if (msStart) missions.offerStory(msStart); else if (place) economy.interact(place); }
      combat.update(dt, !D.active);
      traffic.update(dt, { player, camera, wet: env.wetness, time: game.time, playerCtrl: ctrl });
      G.fleet.update(dt, ctrl, sk.flying / 300);
      peds.update(dt);
      police.update(dt);
      gangs.update(dt);
      economy.update(dt);
      missions.update(dt);
      const pv = player.vehicle;
      if (pv) {
        player.syncToVehicle(pv);
        const s = pv.spec, sp = Math.abs(pv.speed);
        if (isCraft(pv)) {
          audio.engine(pv.state === 'ok', pv.type === 'plane' ? 0.3 + pv.throttle * 0.6 : pv.type === 'heli' ? 0.55 : clamp(sp / s.max, 0.2, 1), 0.6);
          audio.skid(0);
          if (pv.airborne) sk.flying = Math.min(100, sk.flying + dt * 0.05);
        } else {
          const g = (sp / s.max) * 5, gear = Math.min(4, Math.floor(g));
          audio.engine(pv.state === 'ok', clamp(0.25 + (g - gear) * 0.75, 0, 1), Math.abs(ctrl.throttle));
          audio.skid(sp > 4 && !pv.air ? clamp((pv.slip - 2.5) / 6, 0, 1) : 0);
          sk.driving = Math.min(100, sk.driving + sp * dt * 0.0004);
          pv.gripMul = 1 + sk.driving / 400;
        }
      } else {
        audio.engine(false, 0, 0); audio.skid(0);
        if (player.speed > 6) sk.stamina = Math.min(100, sk.stamina + dt * 0.03);
      }
      player.staminaSkill = sk.stamina;
      if ((lightT -= dt) <= 0) { lightT = 0.25; world.updateLights(game.time); }
    }
    const hour = Math.floor(env.time);
    if (lastHour >= 0 && hour !== lastHour) economy.hourTick();
    lastHour = hour;
    if ((saveT += dt) > 30) G.save();
    if (player.health <= 0) die();
  } else combat.update(0, false);

  // context buttons + hints
  const armed = !combat.weapon.melee, pv = player.vehicle, craft = isCraft(pv) ? pv.type : null;
  const ctxList = D.active ? ['enter', 'brake', 'handbrake', ...(economy.drone === 'attack' ? ['fire'] : [])]
    : pv ? (craft ? (craft === 'boat' ? ['enter'] : ['enter', 'brake', 'handbrake'])
      : ['enter', 'brake', 'handbrake', 'horn', 'radio', ...(combat.canFireNow() ? ['fire'] : []), 'weapon'])
    : ['jump', 'sprint', 'fire', 'weapon', ...(armed ? ['aim'] : []), ...(nearVeh ? ['enter'] : []), ...(place || spot || msStart ? ['interact'] : [])];
  input.setContext(ctxList);
  const ctxKey = `${pv || D.active ? 'exit' : 'enter'}|${D.active ? 'drone' : craft || 'car'}`;
  if (ctxKey !== lastCtx) {
    lastCtx = ctxKey;
    const lbl = D.active || craft === 'heli' ? ['UP', 'DOWN'] : craft === 'plane' ? ['THR+', 'THR−'] : [t('brake'), t('handbrake')];
    document.querySelector('.tbtn[data-action=enter]').textContent = t(pv || D.active ? 'exit' : 'enter');
    document.querySelector('.tbtn[data-action=brake]').textContent = lbl[0];
    document.querySelector('.tbtn[data-action=handbrake]').textContent = lbl[1];
  }
  const key = game.touchUI ? 'USE' : 'F';
  game.hint = msStart ? `${key} – Start mission: ${msStart.title} (${msStart.giver})` : spot ? `${key} – ${spot.name}` : place ? `${key} – ${place.name}` : nearVeh ? `${t(game.touchUI ? 'hintEnterTouch' : 'hintEnter')} ${nearVeh.spec.name}` : '';
  game.objective = police.level ? 'objWanted' : economy.cargoCount() ? 'objCargo' : 'objM3';

  // camera: over-the-shoulder when aiming, scope zoom for the sniper
  // field of view widens with speed for a stronger sense of motion
  const spdFov = player.vehicle ? Math.min(1, Math.abs(player.vehicle.speed || player.vehicle.fwd || 0) / 40) * 12 : 0;
  const targetFov = game.aiming ? (combat.weapon.scope ? 15 : 50) : 65 + spdFov;
  if (Math.abs(camera.fov - targetFov) > 0.1) { camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix(); }
  rig.dist = game.aiming ? 2.8 : 5.5;
  if (D.active) { droneView.vehicle.h = D.h; rig.update(active ? dt : 0, droneView, input, W); }
  else if (G.cinematic) G.cinematic(camera, dt);   // scripted camera (e.g. the private dance)
  else rig.update(active ? dt : 0, player, input, W);
  updateCarLights(dt, inside);
  if (!inside) {
    world.update(player.pos.x, player.pos.z, 2);
    env.update(active ? dt : 0, player.pos, camera.position);
  }
  G.particles.update(active ? dt : 0);
  flash.intensity *= Math.exp(-8 * dt);
  water.position.x = Math.round(camera.position.x / 100) * 100;
  water.position.z = Math.round(camera.position.z / 100) * 100;
  game.money = economy.money;
  ui.update(dt);
  renderer.render(inside ? inside.scene : scene, camera);
  input.endFrame();
}

window.__pv = G;   // debug handle for the browser console
load();
