// Money, properties & businesses (passive income), shops (guns, outfits, respray), garages, and the
// contraband trading loop: suppliers → cargo → buyers with fluctuating district prices, stash houses,
// couriers, police checkpoints and rival ambushes. Also the in-game phone.
import * as THREE from 'three';
import { PLACES, MARKER_COLORS, GOODS, CARGO_CAP, WEAPONS, WEAPON_ORDER, OUTFITS, GANGS, DEALER_STOCK, STOREFRONTS } from './data.js';
import { el, fmt } from './menus.js';
import { openCasino } from './casino.js';
import { PAINTS } from './vehicles.js';
import { CRAFT, HANGAR_SHOP } from './craft.js';

const BUYERS = PLACES.filter(p => p.type === 'buyer');
const SUPPLIERS = PLACES.filter(p => p.type === 'supplier');
const GARAGE_SHOP = [['van', 15000], ['truck', 28000], ['sports', 60000], ['moto', 9000], ['sedan', 8000]];
const UPG = ['sound', 'lights', 'security'];

export class Economy {
  constructor(G) {
    this.G = G;
    this.money = 500; this.owned = {}; this.upgrades = {}; this.stash = {}; this.stashCap = {}; this.couriers = {};
    this.runs = []; this.cargo = {}; this.garage = {}; this.outfit = 0; this.outfits = [0]; this.ageOK = false; this.spawn = null; this.hangar = []; this.drone = null;
    this.prices = {};
    for (const b of BUYERS) { this.prices[b.id] = {}; for (const g in GOODS) this.prices[b.id][g] = 1.1 + Math.random() * 0.7; }
    this.supMult = {}; for (const s of SUPPLIERS) this.supMult[s.id] = 0.5 + Math.random() * 0.15;
    this.riskT = 40; this.pulse = 0;
    const geo = new THREE.CylinderGeometry(1, 1, 0.12, 20, 1, true);
    this.markers = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }), PLACES.length);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    PLACES.forEach((p, i) => {
      const r = p.vehicle ? 3 : 1.1;
      m.makeScale(r, 8, r); m.setPosition(p.x, 0.5, p.z);
      this.markers.setMatrixAt(i, m); this.markers.setColorAt(i, c.setHex(MARKER_COLORS[p.type]));
    });
    this.markers.frustumCulled = false;
    G.scene.add(this.markers);
    this._buildSigns();
  }

  // Lit name signs, awnings and shop windows on each place's building (see STOREFRONTS).
  _buildSigns() {
    const scene = this.G.scene, glassMat = new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.55 });
    const doorMat = new THREE.MeshBasicMaterial({ color: 0x22262b });
    const signTex = (text, bg, fg) => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 112;
      const g = c.getContext('2d');
      g.fillStyle = bg; g.fillRect(0, 0, 512, 112);
      g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(5, 5, 502, 102);
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      let size = 64; do { g.font = `bold ${size}px system-ui, sans-serif`; size -= 4; } while (g.measureText(text).width > 470 && size > 20);
      g.fillText(text, 256, 58);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
    };
    const hex = n => '#' + n.toString(16).padStart(6, '0');
    for (const s of STOREFRONTS) {
      const p = s.place, col = MARKER_COLORS[p.type] ?? 0xffffff, rotY = -s.side * Math.PI / 2;
      const face = s.front - s.side * 0.08, big = p.type === 'casino' || p.type === 'club';
      const label = p.type === 'casino' ? 'CASINO' : p.name.toUpperCase();
      const mat = new THREE.MeshBasicMaterial({ map: signTex(label, big ? '#140a1e' : '#1b1f24', hex(col)), toneMapped: false });
      const sw = Math.min(s.sz - 1, big ? s.sz * 0.8 : 9), sh = sw * 112 / 512;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), mat);
      sign.position.set(face, Math.min(s.h - sh / 2 - 0.4, big ? s.h * 0.6 : 4.6), s.z); sign.rotation.y = rotY;
      scene.add(sign);
      if (big) { // a second, larger sign standing on the roof, visible from far away
        const roof = new THREE.Mesh(new THREE.PlaneGeometry(sw * 1.1, sh * 1.1), mat);
        roof.position.set(s.front + s.side * 1, s.h + sh * 0.6, s.z); roof.rotation.y = rotY;
        scene.add(roof);
      }
      // awning over the entrance and a glass shop window with a dark door
      const aw = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, Math.min(s.sz - 1, 8)), new THREE.MeshLambertMaterial({ color: col }));
      aw.position.set(s.front - s.side * 0.8, 3.1, s.z); aw.rotation.z = s.side * 0.25;
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(s.sz - 2, 7), 2.2), glassMat);
      glass.position.set(face - s.side * 0.02, 1.6, s.z); glass.rotation.y = rotY;
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.3), doorMat);
      door.position.set(face - s.side * 0.04, 1.15, s.z); door.rotation.y = rotY;
      scene.add(aw, glass, door);
    }
  }

  add(n) { this.money += n; }
  spend(n, silent = false) {
    if (this.money < n) { this.G.ui.toast('Not enough money', 1.5); return false; }
    this.money -= n;
    if (!silent) this.G.save();
    return true;
  }
  cap() { const v = this.G.player.vehicle; return CARGO_CAP[v ? v.type : 'foot'] ?? 0; }
  cargoCount() { let n = 0; for (const k in this.cargo) n += this.cargo[k]; return n; }
  loseCargo(why) { if (this.cargoCount()) { this.cargo = {}; this.G.ui.toast(`Cargo lost (${why})`, 2.5); } }
  price(buyerId, g) { return Math.round(GOODS[g].base * this.prices[buyerId][g]); }
  supPrice(supId, g) { return Math.round(GOODS[g].base * this.supMult[supId]); }

  nearPlace(pos, inVeh) {
    for (const p of PLACES) {
      const r = p.vehicle ? 5 : 2;
      if ((p.vehicle || !inVeh || ['supplier', 'buyer', 'stash'].includes(p.type)) && Math.hypot(pos.x - p.x, pos.z - p.z) < r) return p;
    }
    return null;
  }

  update(dt) {
    this.pulse += dt;
    this.markers.material.opacity = 0.4 + Math.sin(this.pulse * 3) * 0.15;
    const G = this.G;
    // trafficking risk while hauling cargo in a vehicle
    if (this.cargoCount() > 0 && G.player.vehicle && Math.abs(G.player.vehicle.speed) > 6 && (this.riskT -= dt) <= 0) {
      this.riskT = 45;
      const r = Math.random();
      if (r < 0.2 && G.police.spawnRoadblock(true)) G.ui.toast('Police checkpoint ahead!', 2.5);
      else if (r < 0.38) G.gangs.ambush();
    }
  }

  // once per game hour
  hourTick() {
    const G = this.G;
    let inc = 0;
    for (const p of PLACES) if (p.income && this.owned[p.id]) { const u = this.upgrades[p.id] || {}; inc += p.income * (1 + 0.2 * UPG.reduce((s, k) => s + (u[k] || 0), 0)); }
    inc += G.gangs.ownedCount() * 200;
    if (inc) { this.add(inc); G.ui.toast(`+${fmt(inc)} business income`, 2); }
    for (const b of BUYERS) for (const g in GOODS) {
      const m = this.prices[b.id][g] + (Math.random() - 0.5) * 0.2 + (1.4 - this.prices[b.id][g]) * 0.08;
      this.prices[b.id][g] = Math.max(0.8, Math.min(2.0, m));
    }
    for (const s of SUPPLIERS) this.supMult[s.id] = Math.max(0.4, Math.min(0.75, this.supMult[s.id] + (Math.random() - 0.5) * 0.06));
    for (let i = this.runs.length - 1; i >= 0; i--) {
      const r = this.runs[i];
      if (--r.hours > 0) continue;
      this.runs.splice(i, 1);
      if (Math.random() < 0.85) { const pay = Math.round(r.count * this.price(r.buyer, r.good) * 0.85); this.add(pay); G.ui.toast(`Courier delivered ${r.count}× ${GOODS[r.good].name}: +${fmt(pay)}`, 3); }
      else G.ui.toast(`Courier run busted — ${r.count}× ${GOODS[r.good].name} seized`, 3);
    }
    G.save();
  }

  interact(p) {
    const fn = { gunshop: this._gunshop, outfits: this._outfits, spray: this._spray, casino: () => openCasino(this.G), club: this._club,
      safehouse: this._safehouse, garage: this._garage, hangar: this._hangar, supplier: this._supplier, buyer: this._buyer, stash: this._stash,
      food: this._food, pharmacy: this._pharmacy, dealer: this._dealer }[p.type];
    fn.call(this, p);
  }

  // simple one-screen shop: items = [{ label, price, can(), buy() }]
  _shop(p, title, items) {
    this.G.menus.open(p.name, [{ name: title, render: (b, rer) => {
      b.append(this._money());
      for (const it of items) b.append(el('div', { class: 'row' }, el('span', {}, it.label),
        el('button', { disabled: this.money < it.price || (it.can && !it.can()), onclick: () => { if (this.spend(it.price)) { it.buy(); this.G.save(); rer(); } } }, fmt(it.price))));
    } }]);
  }
  _food(p) {
    const P = this.G.player, heal = n => () => { P.health = Math.min(P.maxHealth, P.health + n); this.G.ui.toast('Tasty.', 1.2); };
    const hurt = () => P.health < P.maxHealth;
    this._shop(p, 'Menu', [
      { label: 'Snack (+20 health)', price: 12, can: hurt, buy: heal(20) },
      { label: 'Meal (+50 health)', price: 35, can: hurt, buy: heal(50) },
      { label: 'Family feast (full health)', price: 80, can: hurt, buy: heal(100) },
    ]);
  }
  _pharmacy(p) {
    const P = this.G.player;
    this._shop(p, 'Pharmacy', [
      { label: 'First-aid kit (full health)', price: 150, can: () => P.health < P.maxHealth, buy: () => { P.health = P.maxHealth; } },
      { label: 'Light vest (+40 armor)', price: 250, can: () => P.armor < 100, buy: () => { P.armor = Math.min(100, P.armor + 40); } },
      { label: 'Energy drink (refill stamina)', price: 8, buy: () => { P.stamina = 100; P.exhausted = false; } },
    ]);
  }
  _dealer(p) {
    const G = this.G;
    this._shop(p, 'Showroom', DEALER_STOCK.map(s => ({
      label: `${G.traffic.specName ? G.traffic.specName(s.type) : s.type} (delivered outside)`, price: s.price,
      buy: () => {
        const v = G.traffic.acquire(s.type);
        if (!v) return;
        v.reset(p.lot.x, p.lot.z, 0, (Math.random() * 0xffffff) | 0);
        v.parked = true; v.persistent = true;
        G.ui.toast('Your new ride is parked outside.', 2.5);
      },
    })));
  }

  _buyProperty(p, rer) {
    return el('button', { class: 'primary', disabled: this.money < p.price, onclick: () => { if (this.spend(p.price)) { this.owned[p.id] = true; this.G.ui.toast(`You now own ${p.name}`, 2.5); this.G.save(); rer(); } } }, `Buy for ${fmt(p.price)}`);
  }
  _money() { return el('p', { class: 'money' }, 'Cash: ', fmt(this.money)); }

  _gunshop(p) {
    const C = this.G.combat, P = this.G.player;
    this.G.menus.open(p.name, [{ name: 'Weapons', render: (b, rer) => {
      b.append(this._money());
      for (const id of WEAPON_ORDER) {
        const w = WEAPONS[id];
        if (!w.price) continue;
        const own = !!C.inv[id];
        b.append(el('div', { class: 'row' }, el('span', {}, w.name, own ? el('small', {}, ` (${C.inv[id].mag + C.inv[id].ammo})`) : null),
          el('span', {},
            own ? null : el('button', { onclick: () => { if (this.spend(w.price)) { C.give(id, w.ammoPack || 0); C.select(id); rer(); } } }, fmt(w.price)),
            own && w.ammoPack ? el('button', { onclick: () => { if (this.spend(w.ammoPrice * w.ammoPack)) { C.give(id, w.ammoPack); rer(); } } }, `Ammo ×${w.ammoPack} ${fmt(w.ammoPrice * w.ammoPack)}`) : null)));
      }
      b.append(el('div', { class: 'row' }, el('span', {}, `Body armor (${Math.round(P.armor)}/100)`),
        el('button', { disabled: P.armor >= 100, onclick: () => { if (this.spend(500)) { P.armor = 100; rer(); } } }, fmt(500))));
      b.append(el('div', { class: 'row' }, el('span', {}, 'Scout drone (G to fly, marks armed targets)'),
        el('button', { disabled: !!this.drone, onclick: () => { if (this.spend(3000)) { this.drone = 'scout'; rer(); } } }, this.drone ? 'Owned' : fmt(3000))));
      b.append(el('div', { class: 'row' }, el('span', {}, 'Attack drone upgrade (adds a light gun)'),
        el('button', { disabled: this.drone !== 'scout', onclick: () => { if (this.spend(12000)) { this.drone = 'attack'; rer(); } } }, this.drone === 'attack' ? 'Owned' : fmt(12000))));
    } }]);
  }

  _outfits(p) {
    const P = this.G.player;
    this.G.menus.open(p.name, [{ name: 'Outfits', render: (b, rer) => {
      b.append(this._money());
      OUTFITS.forEach((o, i) => {
        const own = this.outfits.includes(i);
        b.append(el('div', { class: 'row' }, el('span', {}, el('i', { class: 'swatch', style: `background:#${o.shirt.toString(16).padStart(6, '0')}` }), o.name),
          el('button', { disabled: this.outfit === i, onclick: () => {
            if (!own && !this.spend(o.price)) return;
            if (!own) this.outfits.push(i);
            this.outfit = i; P.setOutfit({ shirt: o.shirt, pants: o.pants, hair: o.hair }); this.G.save(); rer();
          } }, this.outfit === i ? 'Wearing' : own ? 'Wear' : fmt(o.price))));
      });
    } }]);
  }

  _spray(p) {
    const G = this.G, v = G.player.vehicle;
    if (!v) { G.ui.toast('Drive in with a vehicle', 1.5); return; }
    const cost = 100 + Math.round((1000 - Math.max(0, v.health)) * 0.3);
    G.menus.open(p.name, [{ name: 'Service', render: (b) => {
      b.append(this._money(), el('p', {}, `${v.spec.name} — condition ${Math.max(0, Math.round(v.health / 10))}%${v.flat ? ', tires shredded' : ''}.`),
        G.police.level ? el('p', { class: 'warn' }, G.police.seenNow ? 'Cops have eyes on you — lose them first!' : 'A fresh coat of paint will throw the cops off.') : null,
        el('button', { class: 'primary', onclick: () => {
          if (G.police.level && G.police.seenNow) { G.ui.toast('Not while they can see you!', 1.5); return; }
          if (!this.spend(cost)) return;
          v.health = 1000; v.flat = false; v.state = 'ok';
          v.color = PAINTS[(Math.random() * PAINTS.length) | 0]; v.setPaint(v.color);
          if (G.police.level) G.police.clear('Fresh paint — wanted level cleared');
          G.menus.close();
        } }, `Respray & repair — ${fmt(cost)}`));
    } }]);
  }

  _club(p) {
    const G = this.G;
    const tabs = [{ name: 'Visit', render: (b) => {
      b.append(el('p', {}, p.club === 'velvet' ? 'A gentlemen\'s club with a stage show and an 18+ VIP lounge in the back.' : 'The hottest dance floor in Port Verano.'),
        el('button', { class: 'primary', onclick: () => { G.menus.close(); G.clubs.enter(p); } }, this.owned[p.id] ? 'Enter (owner)' : `Enter — cover ${fmt(20)}`));
    } }, { name: 'Business', render: (b, rer) => this._businessPanel(p, b, rer) }];
    G.menus.open(p.name, tabs);
  }

  _businessPanel(p, b, rer) {
    b.append(this._money());
    if (!this.owned[p.id]) { b.append(el('p', {}, `Passive income: ${fmt(p.income)} per game hour before upgrades.`), this._buyProperty(p, rer)); return; }
    const u = this.upgrades[p.id] || (this.upgrades[p.id] = {});
    const inc = p.income * (1 + 0.2 * UPG.reduce((s, k) => s + (u[k] || 0), 0));
    b.append(el('p', {}, `Earning ${fmt(inc)} per game hour.`));
    for (const k of UPG) {
      const lvl = u[k] || 0, cost = 10000 * (lvl + 1);
      b.append(el('div', { class: 'row' }, el('span', {}, `${k[0].toUpperCase() + k.slice(1)} — level ${lvl}/3`),
        el('button', { disabled: lvl >= 3, onclick: () => { if (this.spend(cost)) { u[k] = lvl + 1; this.G.save(); rer(); } } }, lvl >= 3 ? 'Max' : `Upgrade ${fmt(cost)}`)));
    }
  }

  _safehouse(p) {
    const G = this.G;
    G.menus.open(p.name, [{ name: 'Safehouse', render: (b, rer) => {
      b.append(this._money());
      if (!this.owned[p.id]) { b.append(el('p', {}, 'Own it to save your game, heal up and respawn here.'), this._buyProperty(p, rer)); return; }
      b.append(el('p', {}, this.spawn === p.id ? 'This is your respawn point.' : ''),
        el('button', { class: 'primary', onclick: () => { G.player.health = G.player.maxHealth; this.spawn = p.id; G.save(); G.ui.toast('Rested & saved', 1.5); rer(); } }, 'Rest & save game'));
    } }]);
  }

  _garage(p) {
    const G = this.G, T = G.traffic;
    G.menus.open(p.name, [{ name: 'Garage', render: (b, rer) => {
      b.append(this._money());
      if (!this.owned[p.id]) { b.append(el('p', {}, `Stores up to ${p.slots} vehicles. Buy delivery vans and trucks here.`), this._buyProperty(p, rer)); return; }
      const list = this.garage[p.id] || (this.garage[p.id] = []);
      const v = G.player.vehicle;
      b.append(el('button', { disabled: !v || list.length >= p.slots || v.siren, onclick: () => {
        list.push({ type: v.type, color: v.color }); G.exitVehicle(); T.release(v); G.save(); rer();
      } }, v ? `Store ${v.spec.name} (${list.length}/${p.slots})` : 'Drive a vehicle in to store it'));
      list.forEach((s, i) => b.append(el('div', { class: 'row' }, el('span', {}, `${T.specName(s.type)}`), el('button', { onclick: () => {
        list.splice(i, 1);
        const nv = T.acquire(s.type); nv.reset(p.x, p.z, 0, s.color); nv.parked = true; nv.persistent = true;
        G.save(); G.menus.close();
      } }, 'Take out'))));
      b.append(el('h3', {}, 'Buy a vehicle'));
      for (const [type, price] of GARAGE_SHOP) b.append(el('div', { class: 'row' }, el('span', {}, `${T.specName(type)} — cargo ${CARGO_CAP[type]}`),
        el('button', { disabled: list.length >= p.slots, onclick: () => { if (this.spend(price)) { list.push({ type, color: PAINTS[(Math.random() * PAINTS.length) | 0] }); this.G.save(); rer(); } } }, fmt(price))));
    } }]);
  }

  _hangar(p) {
    const G = this.G;
    G.menus.open(p.name, [{ name: 'Hangar', render: (b, rer) => {
      b.append(this._money());
      if (!this.owned[p.id]) { b.append(el('p', {}, 'Own aircraft and park them here. (A public Skylark and Hornet usually wait on the apron.)'), this._buyProperty(p, rer)); return; }
      this.hangar.forEach((type, i) => b.append(el('div', { class: 'row' }, el('span', {}, CRAFT[type].name), el('button', { onclick: () => {
        G.fleet.spawn(type, -660, -40 - i * 14, -Math.PI / 2, 0x111111); G.ui.toast(`${CRAFT[type].name} waiting on the apron`, 2); G.menus.close();
      } }, 'Roll out'))));
      b.append(el('h3', {}, 'Buy aircraft'));
      for (const [type, price] of HANGAR_SHOP) b.append(el('div', { class: 'row' }, el('span', {}, `${CRAFT[type].name} (${type})`),
        el('button', { disabled: this.hangar.includes(type), onclick: () => { if (this.spend(price)) { this.hangar.push(type); rer(); } } }, this.hangar.includes(type) ? 'Owned' : fmt(price))));
    } }]);
  }

  _supplier(p) {
    const G = this.G;
    G.menus.open(p.name, [{ name: 'Buy goods', render: (b, rer) => {
      const free = this.cap() - this.cargoCount();
      b.append(this._money(), el('p', {}, `Cargo ${this.cargoCount()}/${this.cap()} ${G.player.vehicle ? `(${G.player.vehicle.spec.name})` : '(on foot — bring a van or truck for more)'}`));
      for (const g of p.goods) {
        const pr = this.supPrice(p.id, g);
        b.append(el('div', { class: 'row' }, el('span', {}, `${GOODS[g].name} — ${fmt(pr)}/crate`),
          el('span', {}, ...[1, 5, 'max'].map(n => {
            const k = n === 'max' ? Math.min(free, Math.floor(this.money / pr)) : n;
            return el('button', { disabled: k <= 0 || k > free || this.money < pr * k, onclick: () => { if (this.spend(pr * k)) { this.cargo[g] = (this.cargo[g] || 0) + k; rer(); } } }, n === 'max' ? `Max (${k})` : `+${n}`);
          }))));
      }
      b.append(el('p', { class: 'small' }, 'Sell at buyers across the city. Prices differ by district and change every hour. Watch for checkpoints and rival crews.'));
    } }]);
  }

  _buyer(p) {
    this.G.menus.open(p.name, [{ name: 'Sell goods', render: (b, rer) => {
      b.append(this._money());
      for (const g in GOODS) {
        const have = this.cargo[g] || 0, pr = this.price(p.id, g);
        b.append(el('div', { class: 'row' }, el('span', {}, `${GOODS[g].name} — ${fmt(pr)}/crate`, have ? el('small', {}, ` (you have ${have})`) : null),
          el('button', { disabled: !have, onclick: () => {
            this.add(pr * have); this.cargo[g] = 0;
            this.prices[p.id][g] = Math.max(0.8, this.prices[p.id][g] - 0.04 * have);
            this.G.stats.deliveries = (this.G.stats.deliveries || 0) + have;
            this.G.ui.toast(`Sold ${have}× for ${fmt(pr * have)}`, 2); this.G.save(); rer();
          } }, have ? `Sell all ${fmt(pr * have)}` : '—')));
      }
    } }]);
  }

  _stash(p) {
    const G = this.G;
    G.menus.open(p.name, [{ name: 'Stash', render: (b, rer) => {
      b.append(this._money());
      if (!this.owned[p.id]) { b.append(el('p', {}, 'Store crates safely and run couriers from here.'), this._buyProperty(p, rer)); return; }
      const s = this.stash[p.id] || (this.stash[p.id] = {}), cap = this.stashCap[p.id] || 20, inStash = Object.values(s).reduce((a, n) => a + n, 0);
      b.append(el('p', {}, `Stored ${inStash}/${cap} crates.`));
      for (const g in GOODS) {
        const have = this.cargo[g] || 0, st = s[g] || 0;
        if (!have && !st) continue;
        b.append(el('div', { class: 'row' }, el('span', {}, `${GOODS[g].name}: carrying ${have}, stored ${st}`), el('span', {},
          el('button', { disabled: !have || inStash >= cap, onclick: () => { const k = Math.min(have, cap - inStash); s[g] = st + k; this.cargo[g] = have - k; G.save(); rer(); } }, 'Deposit'),
          el('button', { disabled: !st || this.cargoCount() >= this.cap(), onclick: () => { const k = Math.min(st, this.cap() - this.cargoCount()); s[g] = st - k; this.cargo[g] = have + k; G.save(); rer(); } }, 'Withdraw'))));
      }
      const nextCap = cap === 20 ? [50, 10000] : cap === 50 ? [100, 25000] : null;
      if (nextCap) b.append(el('button', { onclick: () => { if (this.spend(nextCap[1])) { this.stashCap[p.id] = nextCap[0]; rer(); } } }, `Expand to ${nextCap[0]} crates — ${fmt(nextCap[1])}`));
      if (!this.couriers[p.id]) b.append(el('button', { onclick: () => { if (this.spend(5000)) { this.couriers[p.id] = true; rer(); } } }, `Hire a courier — ${fmt(5000)}`));
      else {
        b.append(el('h3', {}, 'Courier runs (2 game hours, 85% success, 85% of buyer price)'));
        for (const g in s) if (s[g] > 0) for (const by of BUYERS) b.append(el('div', { class: 'row' }, el('span', {}, `${s[g]}× ${GOODS[g].name} → ${by.name} (${fmt(this.price(by.id, g))})`),
          el('button', { onclick: () => { this.runs.push({ good: g, count: s[g], buyer: by.id, hours: 2 }); s[g] = 0; G.ui.toast('Courier dispatched', 1.5); G.save(); rer(); } }, 'Send')));
      }
    } }]);
  }

  // ---- phone ----
  openPhone() {
    const G = this.G;
    const businesses = { name: 'Businesses', render: (b, rer) => {
      b.append(this._money());
      const owned = PLACES.filter(p => this.owned[p.id]);
      if (!owned.length) b.append(el('p', {}, 'You don\'t own anything yet. Look for glowing markers around the city.'));
      for (const p of owned) b.append(el('div', { class: 'row' }, el('span', {}, p.name), el('small', {}, p.income ? `${fmt(p.income * (1 + 0.2 * UPG.reduce((s, k) => s + ((this.upgrades[p.id] || {})[k] || 0), 0)))}/h` : p.type)));
      b.append(el('p', { class: 'small' }, `Turf income: ${fmt(G.gangs.ownedCount() * 200)}/h · Couriers en route: ${this.runs.length}`));
    } };
    const trade = { name: 'Trade', render: (b) => {
      b.append(el('p', {}, `Cargo: ${Object.entries(this.cargo).filter(e => e[1]).map(([g, n]) => `${n}× ${GOODS[g].name}`).join(', ') || 'empty'} (capacity ${this.cap()})`));
      const t = el('table', { class: 'prices' }, el('tr', {}, el('th', {}, ''), ...BUYERS.map(by => el('th', {}, by.name))));
      for (const g in GOODS) t.append(el('tr', {}, el('td', {}, GOODS[g].name), ...BUYERS.map(by => el('td', {}, fmt(this.price(by.id, g))))));
      b.append(t, el('p', { class: 'small' }, 'Suppliers: ' + SUPPLIERS.map(s => `${s.name} (${s.goods.map(g => GOODS[g].name).join(', ')})`).join(' · ')));
    } };
    const turf = { name: 'Turf', render: (b) => {
      for (const t of G.gangs.turfs) b.append(el('div', { class: 'row' }, el('span', {}, `${GANGS[t.gang].name} turf #${t.id.split('_')[1] * 1 + 1}`),
        el('small', {}, t.owner === 'player' ? 'YOURS' : t.war ? 'WAR!' : `held by ${GANGS[t.owner].name} (${t.kills}/8)`)));
    } };
    const missions = { name: 'Missions', render: (b, rer) => G.missions.renderPhone(b, rer) };
    const stats = { name: 'Stats', render: (b) => {
      const s = G.stats;
      b.append(el('p', {}, `Kills: ${s.kills || 0} · Highest wanted: ${s.maxStars || 0}★ · Crates delivered: ${s.deliveries || 0} · Times flatlined: ${s.deaths || 0} · Times cuffed: ${s.arrests || 0}`));
      for (const k of ['driving', 'shooting', 'flying', 'stamina']) b.append(el('div', { class: 'row' }, el('span', {}, k[0].toUpperCase() + k.slice(1)),
        el('span', { class: 'skill' }, el('i', { style: `width:${Math.round(G.skills[k])}%` }))));
      if (this.drone) b.append(el('button', { onclick: () => { G.menus.close(); G.launchDrone(); } }, `Launch ${this.drone} drone`));
      b.append(
        el('div', { class: 'btnrow' }, el('button', { onclick: () => { G.menus.close(); G.actions.openMap(); } }, 'Open map'),
          el('button', { onclick: () => { G.menus.close(); G.actions.pause(); G.ui.showPanel('settings'); } }, 'Settings')));
    } };
    G.menus.open('Phone', [missions, businesses, trade, turf, stats]);
  }
}
