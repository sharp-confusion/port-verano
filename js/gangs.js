// Gang territories: members patrol their turf and attack the player inside it. Kill 8 members in a turf to
// start a turf war; beat the counter-attack wave to take it over (your crew then holds it, +$200/game hour).
import { GANGS } from './data.js';

const OWN_COLOR = 0x2ecc71;

export class Gangs {
  constructor(G) {
    this.G = G;
    this.turfs = [];
    for (const id in GANGS) GANGS[id].turfs.forEach((r, i) => this.turfs.push({ id: `${id}_${i}`, gang: id, rect: r, owner: id, kills: 0, war: null }));
    this.spawnT = 0; this.ambushes = [];
  }

  owners() { const o = {}; for (const t of this.turfs) o[t.id] = t.owner; return o; }
  loadOwners(o) { for (const t of this.turfs) if (o && o[t.id]) t.owner = o[t.id]; }
  ownedCount() { return this.turfs.filter(t => t.owner === 'player').length; }

  turfAt(x, z) {
    for (const t of this.turfs) { const r = t.rect; if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return t; }
    return null;
  }

  shouldAttack(p) {
    const P = this.G.player.pos, t = this.turfAt(P.x, P.z);
    if (p.attacked || (p.war && p.alive)) return true;
    return !!t && t.owner === p.gang && Math.hypot(P.x - p.pos.x, P.z - p.pos.z) < 60;
  }

  onKill(p) {
    if (p.kind !== 'gang') return;
    const t = this.turfs.find(t => t.id === p.turf);
    if (!t || t.owner !== p.gang) return;
    t.kills++;
    if (!t.war && t.kills >= 8) this._startWar(t);
  }

  _startWar(t) {
    const G = this.G, P = G.player.pos, g = GANGS[t.owner];
    t.war = [];
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2, s = G.peds.cornerInRect({ x0: P.x - 45, x1: P.x + 45, z0: P.z - 45, z1: P.z + 45 });
      const x = s ? s.x : P.x + Math.cos(a) * 30, z = s ? s.z : P.z + Math.sin(a) * 30;
      const m = G.peds.spawn('gang', x, z, { gang: t.owner, turf: t.id, color: g.color, weapon: Math.random() < 0.5 ? 'smg' : 'pistol', state: 'attack', hostile: true });
      m.war = true; t.war.push(m);
    }
    G.ui.toast(`Turf war with the ${g.name}!`, 3);
  }

  update(dt) {
    const G = this.G, P = G.player.pos;
    for (const t of this.turfs) {
      if (!t.war) continue;
      if (t.war.every(m => !m.alive || !G.peds.list.includes(m))) {
        const name = GANGS[t.owner].name;
        t.owner = 'player'; t.war = null; t.kills = 0;
        G.ui.toast(`Turf taken from the ${name}! +$200/hour`, 3.5);
        G.save();
      }
    }
    if ((this.spawnT -= dt) > 0) return;
    this.spawnT = 1;
    for (const t of this.turfs) {
      const r = t.rect, cx = Math.max(r.x0, Math.min(P.x, r.x1)), cz = Math.max(r.z0, Math.min(P.z, r.z1));
      if (Math.hypot(P.x - cx, P.z - cz) > 140) continue;
      const mine = t.owner === 'player';
      const members = G.peds.list.filter(p => p.alive && p.turf === t.id).length;
      if (members >= (mine ? 4 : 7)) continue;
      const s = G.peds.cornerInRect(r);
      if (!s || Math.hypot(s.x - P.x, s.z - P.z) < 25) continue;
      const color = mine ? OWN_COLOR : GANGS[t.owner].color;
      G.peds.spawn(mine ? 'own' : 'gang', s.x, s.z, { gang: mine ? 'player' : t.owner, turf: t.id, color, weapon: Math.random() < 0.7 ? 'pistol' : 'smg', state: 'guard' });
    }
  }

  // Trafficking risk: a rival gang car chases the player down.
  ambush() {
    const G = this.G, ids = Object.keys(GANGS), gang = ids[(Math.random() * ids.length) | 0];
    const v = G.traffic.spawnChaser('sedan', G.player, 'gang');
    if (!v) return false;
    v.setPaint(GANGS[gang].color); v.ai.gang = gang;
    G.ui.toast(`${GANGS[gang].name} are coming for you!`, 3);
    return v;
  }
  deployAmbush(v) {
    const G = this.G, gang = v.ai.gang || 'saltjaw';
    v.crew = [];
    for (let i = 0; i < 3; i++) {
      const s = i % 2 ? 1 : -1;
      const m = G.peds.spawn('gang', v.pos.x + Math.cos(v.h) * s * 2, v.pos.z - Math.sin(v.h) * s * 2 - i, { gang, color: GANGS[gang].color, weapon: 'smg', state: 'attack', hostile: true });
      m.attacked = true; v.crew.push(m);
    }
  }
}
