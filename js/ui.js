// HUD, minimap, full map with GPS, pause/settings/controls menus, touch-layout editor.
import { district, DISTRICTS, drawCity, gpsRoute } from './citymap.js';
import { t, applyI18n } from './i18n.js';
import { settings, saveSettings } from './settings.js';
import { goFullscreen } from './utils.js';
import { PLACES, MARKER_COLORS, GANGS } from './data.js';

const $ = s => document.querySelector(s);
const MAPB = { x0: -1700, x1: 1060, z0: -1700, z1: 900 };
const LABELS = [['downtown', 0, 0], ['suburbs', -300, 420], ['suburbs', 320, -380], ['docks', 800, -60], ['uptown', -640, -1200], ['westside', -1280, 0],
  ['beach', 0, 760], ['airport', -720, 0], ['desert', 0, -800]];
const SPEC = [
  ['quality', 'select', ['low', 'medium', 'high']],
  ['sensitivity', 'range', [0.05, 3, 0.05]],
  ['invertY', 'check'],
  ['volume', 'range', [0, 1, 0.05]],
  ['language', 'select', ['en', 'de']],
  ['weather', 'select', ['auto', 'clear', 'rain', 'fog']],
  ['touchMode', 'select', ['auto', 'on', 'off']],
  ['btnScale', 'range', [0.6, 1.6, 0.05]],
  ['btnOpacity', 'range', [0.15, 0.9, 0.05]],
  ['showFps', 'check'],
];

export class UI {
  // o: { game, input, player, rig, env, actions:{start,play,resume,openMap,closeMap,onSetting} }
  constructor(o) {
    Object.assign(this, o);
    this.mini = $('#minimap'); this.mctx = this.mini.getContext('2d');
    this.big = $('#bigmap'); this.bctx = this.big.getContext('2d');
    this.routeTimer = 0; this.fpsT = 0; this.fpsN = 0; this.lastDistrict = null; this.toastT = 0;
    this.rotateDismissed = false; this.cache = {};
    this._buildBigBase();
    this._buildSettings();
    this._bind();
    applyI18n();
    this.applyButtonStyle();
  }

  _bind() {
    const A = this.actions;
    $('#btnStart').onclick = () => A.start();
    $('#clickToPlay').onclick = () => A.play();
    $('#btnResume').onclick = () => A.resume();
    $('#btnSettings').onclick = () => this.showPanel('settings');
    $('#btnControls').onclick = () => this.showPanel('controls');
    document.querySelectorAll('.btnBack').forEach(b => (b.onclick = () => this.showPanel('pause')));
    this.mini.addEventListener('pointerdown', e => { e.stopPropagation(); if (this.game.state === 'playing') A.openMap(); });
    $('#mapClose').onclick = () => A.closeMap();
    this.big.addEventListener('pointerdown', e => this._mapClick(e));
    $('#btnLayout').onclick = () => this.startLayoutEdit();
    $('#layoutDone').onclick = () => this.endLayoutEdit();
    $('#layoutReset').onclick = () => this.input.resetLayout();
    $('#btnFullscreen').onclick = () => goFullscreen();
    $('#rotateHint').onclick = () => { this.rotateDismissed = true; $('#rotateHint').classList.add('hidden'); };
  }

  _buildSettings() {
    const rows = $('#settingsRows');
    rows.innerHTML = '';
    for (const [key, type, opt] of SPEC) {
      const row = document.createElement('label');
      row.className = 'row';
      const lab = document.createElement('span'); lab.dataset.i18n = key; row.appendChild(lab);
      let el;
      if (type === 'select') {
        el = document.createElement('select');
        for (const v of opt) { const op = document.createElement('option'); op.value = v; op.dataset.i18n = v; el.appendChild(op); }
        el.value = settings[key];
        el.onchange = () => this._set(key, el.value);
      } else if (type === 'range') {
        el = document.createElement('input'); el.type = 'range';
        [el.min, el.max, el.step] = opt; el.value = settings[key];
        el.oninput = () => this._set(key, parseFloat(el.value));
      } else {
        el = document.createElement('input'); el.type = 'checkbox'; el.checked = !!settings[key];
        el.onchange = () => this._set(key, el.checked);
      }
      row.appendChild(el); rows.appendChild(row);
    }
  }

  _set(key, val) {
    settings[key] = val; saveSettings();
    if (key === 'language') applyI18n();
    if (key === 'btnScale' || key === 'btnOpacity') this.applyButtonStyle();
    this.actions.onSetting(key);
  }

  applyButtonStyle() {
    document.documentElement.style.setProperty('--btn-scale', settings.btnScale);
    document.documentElement.style.setProperty('--btn-op', settings.btnOpacity);
  }

  setLoading(p) { $('#loadbar').style.width = Math.round(p * 100) + '%'; }
  hideLoading() { $('#loading').classList.add('hidden'); $('#hud').classList.remove('hidden'); }
  showStart(touch) {
    $('#btnStart').textContent = t(touch ? 'tapToPlay' : 'clickToPlay');
    $('#startOverlay').classList.remove('hidden');
  }
  hideStart() { $('#startOverlay').classList.add('hidden'); }
  // brief X where the shot landed (screen centre, or the cursor when aiming with a visible cursor)
  hitMarker(kill, head) {
    let m = this._hm;
    if (!m) { m = this._hm = document.createElement('div'); m.id = 'hitmark'; document.body.appendChild(m); }
    const c = this.G.input.cursorMode && this.G.input.cursor;
    m.style.left = c ? ((c.x + 1) / 2 * 100) + '%' : '50%';
    m.style.top = c ? ((1 - c.y) / 2 * 100) + '%' : '50%';
    m.className = kill ? 'kill' : head ? 'head' : '';
    void m.offsetWidth; m.classList.add('show');
    this.G.audio.hit?.(kill);
  }
  setClickOverlay(v) { if (this.cache.click !== v) { this.cache.click = v; $('#clickToPlay').classList.toggle('hidden', !v); } }
  showPause(v) { $('#pauseMenu').classList.toggle('hidden', !v); if (v) this.showPanel('pause'); }
  showDeath(v, title = '', sub = '') {
    $('#deathTitle').textContent = title; $('#deathSub').textContent = sub;
    $('#deathScreen').classList.toggle('hidden', !v);
  }

  // blips shared by minimap and full map (world coordinates; u = 1 screen px in world units)
  _blips(c, u, big) {
    const G = this.G;
    for (const pl of PLACES) {
      c.fillStyle = '#' + MARKER_COLORS[pl.type].toString(16).padStart(6, '0');
      c.beginPath(); c.arc(pl.x, pl.z, (big ? 5 : 4) * u, 0, Math.PI * 2); c.fill();
    }
    const ms = G.missions, ns = ms && !ms.cur && ms.nextStory();
    if (ns) { const s = ms.startPos(ns); c.fillStyle = '#ffaa00'; c.strokeStyle = '#000'; c.lineWidth = 1.5 * u; c.beginPath(); c.arc(s.x, s.z, 7 * u, 0, Math.PI * 2); c.fill(); c.stroke(); }
    if (!big) for (const p of G.peds.list) {
      if (!p.alive || (p.kind === 'civ' && !p.hostile)) continue;
      c.fillStyle = ['cop', 'swat', 'soldier'].includes(p.kind) ? '#3f7bff' : p.kind === 'own' ? '#2ecc71' : p.hostile ? '#ff3030' : '#' + (GANGS[p.gang]?.color || 0x888888).toString(16).padStart(6, '0');
      c.fillRect(p.pos.x - 2.5 * u, p.pos.z - 2.5 * u, 5 * u, 5 * u);
    }
    for (const v of G.traffic.list) if (v.siren && v.state === 'ok') { c.fillStyle = (Date.now() / 250 | 0) % 2 ? '#ff3030' : '#3f7bff'; c.fillRect(v.pos.x - 3 * u, v.pos.z - 3 * u, 6 * u, 6 * u); }
    for (const a of G.police.air) if (a.alive) { c.strokeStyle = '#3f7bff'; c.lineWidth = 2 * u; c.beginPath(); c.arc(a.pos.x, a.pos.z, 5 * u, 0, Math.PI * 2); c.stroke(); }
    if (G.police.level && G.police.searching) {
      c.strokeStyle = '#ff4040aa'; c.lineWidth = 3 * u; c.setLineDash([8 * u, 6 * u]);
      c.beginPath(); c.arc(G.police.lastSeen.x, G.police.lastSeen.z, G.police.searchR, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    }
  }
  _turfs(c) {
    for (const t of this.G.gangs.turfs) {
      const r = t.rect, col = t.owner === 'player' ? 0x2ecc71 : GANGS[t.owner].color;
      c.fillStyle = '#' + col.toString(16).padStart(6, '0') + '40';
      c.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
    }
  }
  showMap(v) { $('#mapScreen').classList.toggle('hidden', !v); if (v) this.drawBigMap(); }
  showPanel(name) {
    this.panel = name;
    $('#pausePanel').classList.toggle('hidden', name !== 'pause');
    $('#settingsPanel').classList.toggle('hidden', name !== 'settings');
    $('#controlsPanel').classList.toggle('hidden', name !== 'controls');
  }
  // Esc/back handling inside menus. Returns true if consumed.
  back() {
    if (this.input.editing) { this.endLayoutEdit(); return true; }
    if (this.panel && this.panel !== 'pause') { this.showPanel('pause'); return true; }
    return false;
  }

  startLayoutEdit() {
    this.input.editing = true;
    document.body.classList.add('editing');
    $('#pauseMenu').classList.add('hidden');
    $('#layoutBar').classList.remove('hidden');
  }
  endLayoutEdit() {
    this.input.editing = false;
    document.body.classList.remove('editing');
    $('#layoutBar').classList.add('hidden');
    $('#pauseMenu').classList.remove('hidden');
  }

  toast(text, secs = 2.5) { const el = $('#toast'); el.textContent = text; el.classList.add('show'); this.toastT = secs; }

  update(dt) {
    const p = this.player, g = this.game, env = this.env;
    this._txt('#money', '$' + g.money.toLocaleString('en-US'));
    this._txt('#clock', env.clock);
    this._txt('#objective', g.objectiveText || t(g.objective));
    this._txt('#timer', g.timer || '');
    this._txt('#hint', g.hint || '');
    const C = this.G.combat, pol = this.G.police;
    this._txt('#wname', C.weapon.name);
    this._txt('#ammo', C.ammoText());
    g.wanted = pol.level;
    const flash = pol.level > 0 && pol.searching;
    if (this.cache.flash !== flash) { this.cache.flash = flash; $('#stars').classList.toggle('flash', flash); }
    const scoped = g.aiming && C.weapon.scope && !p.vehicle;
    const cursorAim = this.G.input.cursorMode;
    document.body.classList.toggle('cursor-aim', cursorAim && g.state === 'playing');
    this._toggle('#crosshair', g.state === 'playing' && !scoped && !cursorAim && (g.aiming || !C.weapon.melee));
    this._toggle('#scope', g.state === 'playing' && scoped);
    if (g.hurtT > 0) { g.hurtT -= dt; this._toggle('#hurtOn', true); } else this._toggle('#hurtOn', false);
    const v = p.vehicle;
    this._txt('#vehInfo', v ? `${v.spec.name} · ${Math.round(Math.abs(v.speed) * 3.6)} km/h${v.type === 'plane' || v.type === 'heli' ? ` · ${Math.round(v.pos.y)} m${v.type === 'plane' ? ` · thr ${Math.round(v.throttle * 100)}%` : ''}` : ''}` : '');
    this._w('#hpbar', p.health / p.maxHealth);
    this._w('#arbar', p.armor / 100);
    this._w('#stbar', p.stamina / 100);
    if (this.cache.stars !== g.wanted) {
      this.cache.stars = g.wanted;
      document.querySelectorAll('#stars span').forEach((s, i) => s.classList.toggle('on', i < g.wanted));
    }

    const d = district(p.pos.x, p.pos.z);
    if (d !== this.lastDistrict) { this.lastDistrict = d; this.toast(DISTRICTS[d].name); this._txt('#districtName', DISTRICTS[d].name); }
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) $('#toast').classList.remove('show');

    if (g.waypoint) {
      this.routeTimer -= dt;
      if (this.routeTimer <= 0) { this.routeTimer = 0.5; g.route = gpsRoute(p.pos.x, p.pos.z, g.waypoint.x, g.waypoint.z); }
      if (Math.hypot(p.pos.x - g.waypoint.x, p.pos.z - g.waypoint.z) < 15) { g.waypoint = null; g.route = null; this.toast(t('arrived')); }
    }

    this.drawMinimap();
    if (g.state === 'map') this.drawBigMap();

    this.fpsT += dt; this.fpsN++;
    if (this.fpsT >= 0.5) {
      const fps = $('#fps');
      fps.classList.toggle('hidden', !settings.showFps);
      fps.textContent = Math.round(this.fpsN / this.fpsT) + ' fps · ' + this.renderInfo();
      this.fpsT = 0; this.fpsN = 0;
    }

    const portrait = g.touchUI && innerHeight > innerWidth && !this.rotateDismissed;
    if (this.cache.portrait !== portrait) { this.cache.portrait = portrait; $('#rotateHint').classList.toggle('hidden', !portrait); }
  }

  _toggle(sel, v) {
    if (this.cache[sel] === v) return;
    this.cache[sel] = v;
    if (sel === '#hurtOn') $('#hurt').classList.toggle('on', v);
    else $(sel).classList.toggle('hidden', !v);
  }
  _txt(sel, v) { if (this.cache[sel] !== v) { this.cache[sel] = v; $(sel).textContent = v; } }
  _w(sel, f) { const v = Math.round(Math.max(0, Math.min(1, f)) * 100); if (this.cache[sel] !== v) { this.cache[sel] = v; $(sel).style.width = v + '%'; } }

  drawMinimap() {
    const c = this.mctx, S = this.mini.width, p = this.player.pos, yaw = this.rig.yaw, sc = S / 220, g = this.game;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); c.clip();
    c.translate(S / 2, S / 2); c.rotate(yaw); c.scale(sc, sc); c.translate(-p.x, -p.z);
    drawCity(c, p.x - 160, p.z - 160, p.x + 160, p.z + 160, { map: true });
    if (g.route) this._route(c, g.route, 4 / sc);
    if (g.waypoint) { c.fillStyle = '#ff4fd8'; c.beginPath(); c.arc(g.waypoint.x, g.waypoint.z, 5 / sc, 0, Math.PI * 2); c.fill(); }
    this._turfs(c);
    this._blips(c, 1 / sc, false);
    c.translate(p.x, p.z); c.rotate(-this.player.facing);
    this._arrow(c, 1 / sc);
    c.restore();
    c.fillStyle = '#fff'; c.font = 'bold 14px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('N', S / 2 + Math.sin(yaw) * S * 0.42, S / 2 - Math.cos(yaw) * S * 0.42);
  }

  _route(c, route, lw) {
    c.strokeStyle = '#d14cff'; c.lineWidth = lw; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(route[0][0], route[0][1]);
    for (let i = 1; i < route.length; i++) c.lineTo(route[i][0], route[i][1]);
    c.stroke();
  }
  _arrow(c, u) { // points toward +z in local space
    c.fillStyle = '#ffffff'; c.strokeStyle = '#000'; c.lineWidth = 1.5 * u;
    c.beginPath(); c.moveTo(0, 8 * u); c.lineTo(6 * u, -6 * u); c.lineTo(0, -2 * u); c.lineTo(-6 * u, -6 * u); c.closePath();
    c.fill(); c.stroke();
  }

  _buildBigBase() {
    const W = 1024, H = Math.round(W * (MAPB.z1 - MAPB.z0) / (MAPB.x1 - MAPB.x0)), s = W / (MAPB.x1 - MAPB.x0);
    this.mapScale = s;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    c.setTransform(s, 0, 0, s, -MAPB.x0 * s, -MAPB.z0 * s);
    drawCity(c, MAPB.x0, MAPB.z0, MAPB.x1, MAPB.z1, { map: true });
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.font = 'bold 16px system-ui'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = '#000a'; c.fillStyle = '#fff';
    for (const [d, x, z] of LABELS) {
      const px = (x - MAPB.x0) * s, pz = (z - MAPB.z0) * s;
      c.strokeText(DISTRICTS[d].name, px, pz); c.fillText(DISTRICTS[d].name, px, pz);
    }
    this.bigBase = cv;
    this.big.width = W; this.big.height = H;
  }

  drawBigMap() {
    const c = this.bctx, s = this.mapScale, g = this.game, p = this.player.pos;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.bigBase, 0, 0);
    c.setTransform(s, 0, 0, s, -MAPB.x0 * s, -MAPB.z0 * s);
    this._turfs(c);
    this._blips(c, 1 / s, true);
    if (g.route) this._route(c, g.route, 4 / s);
    if (g.waypoint) {
      c.fillStyle = '#ff4fd8'; c.strokeStyle = '#000'; c.lineWidth = 2 / s;
      c.beginPath(); c.arc(g.waypoint.x, g.waypoint.z, 9 / s, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    c.translate(p.x, p.z); c.rotate(-this.player.facing);
    this._arrow(c, 1.6 / s);
  }

  _mapClick(e) {
    e.preventDefault();
    const r = this.big.getBoundingClientRect();
    const x = MAPB.x0 + ((e.clientX - r.left) / r.width) * this.big.width / this.mapScale;
    const z = MAPB.z0 + ((e.clientY - r.top) / r.height) * this.big.height / this.mapScale;
    const g = this.game;
    if (g.waypoint && Math.hypot(g.waypoint.x - x, g.waypoint.z - z) < 40) { g.waypoint = null; g.route = null; }
    else { g.waypoint = { x, z }; this.routeTimer = 0; g.route = gpsRoute(this.player.pos.x, this.player.pos.z, x, z); this.toast(t('waypointSet'), 1.5); }
    this.drawBigMap();
  }
}
