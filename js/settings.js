import { storage, isTouchDevice } from './utils.js';

// radius = chunk streaming radius, tex = ground texture px per chunk, pr = max pixel ratio,
// fog = view distance, treeLod = max chunk distance at which trees are drawn.
// traffic/parked = vehicle counts kept around the player, spawnR/despawnR in metres.
export const QUALITY = {
  low:    { radius: 1, tex: 128, pr: 0.75, shadows: false, fog: 150, treeLod: 0, traffic: 6,  parked: 4, peds: 8, spawnR: 140, despawnR: 180 },
  medium: { radius: 2, tex: 256, pr: 1.25, shadows: false, fog: 300, treeLod: 1, traffic: 12, parked: 6, peds: 16, spawnR: 190, despawnR: 240 },
  high:   { radius: 3, tex: 512, pr: 2,    shadows: true,  fog: 440, treeLod: 2, traffic: 20, parked: 8, peds: 24, spawnR: 220, despawnR: 280 },
};

const defaults = {
  quality: isTouchDevice() ? 'medium' : 'high',
  sensitivity: 0.5,
  invertY: false,
  volume: 0.8,
  language: 'en',
  weather: 'auto',
  touchMode: 'auto',
  btnScale: 1,
  btnOpacity: 0.45,
  showFps: false,
};

export const settings = Object.assign({}, defaults, storage.get('pv_settings', {}));
export function saveSettings() { storage.set('pv_settings', settings); }
