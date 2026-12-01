// localStorage save/load of progress: money, properties, stash, garage, hangar, outfits, weapons, turf,
// story progress, side-activity records, collectibles, skills and stats.
import { storage } from './utils.js';
import { OUTFITS } from './data.js';

const KEY = 'pv_save';
const ECON = ['money', 'owned', 'upgrades', 'stash', 'stashCap', 'couriers', 'runs', 'garage', 'outfit', 'outfits', 'ageOK', 'spawn', 'hangar', 'drone'];
const MISS = ['story', 'shellGot', 'jumpsDone', 'raceBest', 'vigLevel', 'taxiLevel'];

export function saveGame(G) {
  const s = { v: 2, inv: G.combat.inv, current: G.combat.current, armor: G.player.armor, turfs: G.gangs.owners(), stats: G.stats, skills: G.skills };
  for (const k of ECON) s[k] = G.economy[k];
  s.missions = {}; for (const k of MISS) s.missions[k] = G.missions[k];
  storage.set(KEY, s);
}

export function loadGame(G) {
  const s = storage.get(KEY, null);
  if (!s) return false;
  const E = G.economy;
  for (const k of ECON) if (s[k] !== undefined) E[k] = s[k];
  if (s.missions) for (const k of MISS) if (s.missions[k] !== undefined) G.missions[k] = s.missions[k];
  if (s.inv) { G.combat.inv = s.inv; G.combat.inv.fists = G.combat.inv.fists || { mag: 0, ammo: 0 }; G.combat.select(s.current || 'fists'); }
  G.player.armor = s.armor || 0;
  G.gangs.loadOwners(s.turfs);
  Object.assign(G.stats, s.stats || {});
  Object.assign(G.skills, s.skills || {});
  const o = OUTFITS[E.outfit];
  if (o) G.player.setOutfit({ shirt: o.shirt, pants: o.pants, hair: o.hair });
  return true;
}

export function resetSave() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
