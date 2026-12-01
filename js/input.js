// Unified input: keyboard + mouse (pointer lock) and touch (virtual joystick, look pad, context buttons).
// Game code reads: input.move {x,y}, input.look {dx,dy}, input.isHeld(a), input.pressed(a).
// Menu-level actions (map/pause) are also pushed synchronously to input.onAction so pointer lock
// can be requested inside the user gesture.
import { storage } from './utils.js';

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyE: 'enter', KeyF: 'interact',
  Tab: 'map', KeyM: 'map', Escape: 'pause', KeyP: 'pause', KeyQ: 'wheel', KeyR: 'reload', KeyT: 'phone', KeyH: 'horn', KeyG: 'drone', KeyN: 'radio',
};

export const DEFAULT_LAYOUT = {
  jump: { x: 90, y: 80 }, sprint: { x: 77, y: 87 }, fire: { x: 91, y: 57 }, aim: { x: 79, y: 66 },
  enter: { x: 66, y: 76 }, interact: { x: 79, y: 44 }, weapon: { x: 93, y: 34 },
  map: { x: 50, y: 8 }, pause: { x: 58, y: 8 },
  brake: { x: 90, y: 80 }, handbrake: { x: 77, y: 87 }, horn: { x: 66, y: 60 }, phone: { x: 66, y: 8 }, radio: { x: 79, y: 70 },
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set(); this.pressedSet = new Set();
    this.move = { x: 0, y: 0 }; this.look = { dx: 0, dy: 0 };
    this.joy = { id: null, x: 0, y: 0, ox: 0, oy: 0 };
    this.lookTouch = { id: null, x: 0, y: 0 };
    this.sprintToggle = false; this.touchActive = false; this.editing = false;
    this.onAction = null;
    this.layout = storage.get('pv_layout', {});
    this._setupKeyboardMouse();
    this._setupTouch();
  }

  _press(a) {
    if (!this.held.has(a)) { this.pressedSet.add(a); this.onAction?.(a); }
    this.held.add(a);
  }

  _setupKeyboardMouse() {
    addEventListener('keydown', e => {
      if (e.code === 'CapsLock' && !e.repeat) { // run toggle on desktop (Shift still sprints while held)
        this.sprintToggle = !this.sprintToggle;
        this.onToggleRun?.(this.sprintToggle);
        return;
      }
      const a = KEYMAP[e.code];
      if (!a) return;
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      this._press(a);
    });
    addEventListener('keyup', e => { const a = KEYMAP[e.code]; if (a) this.held.delete(a); });
    addEventListener('blur', () => { this.held.clear(); });
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.canvas.addEventListener('mousedown', e => {
      if (this.noLock && !this.touchActive) this.lockPointer(); // keep trying to capture the mouse
      if (!this.locked) return;
      this._press(e.button === 2 ? 'aim' : 'fire');
    });
    addEventListener('mouseup', e => this.held.delete(e.button === 2 ? 'aim' : 'fire'));
    addEventListener('mousemove', e => {
      if (this.cursorMode) { // uncaptured mouse: aim at the cursor, turn by pushing it toward the edges (see update)
        this.cursor = { x: e.clientX / innerWidth * 2 - 1, y: -(e.clientY / innerHeight * 2 - 1) };
        return;
      }
      if (!this.locked) return;
      this.look.dx += e.movementX; this.look.dy += e.movementY;
    });
    document.addEventListener('mouseleave', () => { this.cursor = null; });
    addEventListener('blur', () => { this.cursor = null; });
    addEventListener('wheel', e => {
      if (!this.locked) return;
      const a = e.deltaY > 0 ? 'weaponNext' : 'weaponPrev';
      this._press(a); this.held.delete(a);
    }, { passive: true });
  }

  // noLock: pointer lock is unavailable (embedded views, some browsers) → play without it, mouse moves still look.
  // A single failure is often just the browser's cooldown after Esc, so only fall back after
  // repeated failures; any successful lock switches the fallback off again.
  get locked() { return document.pointerLockElement === this.canvas || this.noLock; }
  lockPointer() {
    if (!this._lockErr) {
      this._lockErr = true; this.lockFails = 0;
      const fail = () => { if (++this.lockFails >= 3) this.noLock = true; };
      document.addEventListener('pointerlockerror', fail);
      document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === this.canvas) { this.noLock = false; this.lockFails = 0; } });
      this._fail = fail;
    }
    try { const p = this.canvas.requestPointerLock({ unadjustedMovement: false }); if (p && p.catch) p.catch(() => {}); } catch { this._fail(); }
  }
  unlockPointer() { if (document.pointerLockElement === this.canvas) document.exitPointerLock(); }

  _setupTouch() {
    const $ = s => document.querySelector(s);
    const joyZone = $('#joyZone'), base = $('#joyBase'), knob = $('#joyKnob'), lookZone = $('#lookZone');
    const R = 55;
    joyZone.addEventListener('pointerdown', e => {
      if (this.joy.id !== null) return;
      e.preventDefault();
      this.joy.id = e.pointerId; try { joyZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const r = joyZone.getBoundingClientRect();
      this.joy.ox = e.clientX; this.joy.oy = e.clientY;
      base.style.left = (e.clientX - r.left) + 'px'; base.style.top = (e.clientY - r.top) + 'px';
      base.classList.add('active');
    });
    joyZone.addEventListener('pointermove', e => {
      if (e.pointerId !== this.joy.id) return;
      let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy;
      const m = Math.hypot(dx, dy);
      if (m > R) { dx *= R / m; dy *= R / m; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      this.joy.x = dx / R; this.joy.y = -dy / R;
    });
    const joyEnd = e => {
      if (e.pointerId !== this.joy.id) return;
      this.joy.id = null; this.joy.x = this.joy.y = 0;
      knob.style.transform = ''; base.style.left = ''; base.style.top = ''; base.classList.remove('active');
    };
    joyZone.addEventListener('pointerup', joyEnd); joyZone.addEventListener('pointercancel', joyEnd);

    lookZone.addEventListener('pointerdown', e => {
      if (this.lookTouch.id !== null) return;
      e.preventDefault();
      Object.assign(this.lookTouch, { id: e.pointerId, x: e.clientX, y: e.clientY });
      try { lookZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    lookZone.addEventListener('pointermove', e => {
      if (e.pointerId !== this.lookTouch.id) return;
      this.look.dx += (e.clientX - this.lookTouch.x) * 2;
      this.look.dy += (e.clientY - this.lookTouch.y) * 2;
      this.lookTouch.x = e.clientX; this.lookTouch.y = e.clientY;
    });
    const lookEnd = e => { if (e.pointerId === this.lookTouch.id) this.lookTouch.id = null; };
    lookZone.addEventListener('pointerup', lookEnd); lookZone.addEventListener('pointercancel', lookEnd);

    this.buttons = [...document.querySelectorAll('.tbtn')];
    for (const b of this.buttons) {
      const a = b.dataset.action;
      b.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        try { b.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
        if (this.editing) { b._drag = true; return; }
        if (a === 'sprint') { this.sprintToggle = !this.sprintToggle; b.classList.toggle('active', this.sprintToggle); return; }
        this._press(a); b.classList.add('active');
      });
      b.addEventListener('pointermove', e => {
        if (!this.editing || !b._drag) return;
        const x = (e.clientX / innerWidth) * 100, y = (e.clientY / innerHeight) * 100;
        this.layout[a] = { x: Math.max(3, Math.min(97, x)), y: Math.max(4, Math.min(96, y)) };
        this.applyLayout();
      });
      const up = () => {
        if (b._drag) { b._drag = false; storage.set('pv_layout', this.layout); return; }
        if (a !== 'sprint') { this.held.delete(a); b.classList.remove('active'); }
      };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    }
    this.applyLayout();
  }

  applyLayout() {
    for (const b of this.buttons) {
      const p = this.layout[b.dataset.action] || DEFAULT_LAYOUT[b.dataset.action];
      b.style.left = p.x + '%'; b.style.top = p.y + '%';
    }
  }
  resetLayout() { this.layout = {}; storage.set('pv_layout', this.layout); this.applyLayout(); }

  // Show only the contextual buttons that make sense right now (map/pause are always shown).
  setContext(list) {
    const key = list.join();
    if (key === this._ctxKey) return;
    this._ctxKey = key;
    for (const b of this.buttons) if (b.dataset.ctx) b.classList.toggle('ctx-hidden', !list.includes(b.dataset.action));
  }

  // Mouse can't be captured (embedded browser views): visible cursor, shots go through it.
  get cursorMode() { return this.noLock && document.pointerLockElement !== this.canvas && !this.touchActive; }

  update() {
    if (this.cursorMode && this.cursor) { // edge turning: the closer to the edge, the faster the camera turns
      const edge = (v, dz) => Math.sign(v) * Math.max(0, (Math.abs(v) - dz) / (1 - dz));
      this.look.dx += edge(this.cursor.x, 0.55) * 16;
      this.look.dy -= edge(this.cursor.y, 0.7) * 8;
    }
    let x = 0, y = 0;
    if (this.held.has('left')) x -= 1;
    if (this.held.has('right')) x += 1;
    if (this.held.has('up')) y += 1;
    if (this.held.has('down')) y -= 1;
    if (this.joy.id !== null) { x = this.joy.x; y = this.joy.y; }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    this.move.x = x; this.move.y = y;
  }

  isHeld(a) { return a === 'sprint' ? this.held.has('sprint') || this.sprintToggle : this.held.has(a); }
  rawHeld(a) { return this.held.has(a); }
  pressed(a) { return this.pressedSet.has(a); }
  endFrame() { this.pressedSet.clear(); this.look.dx = this.look.dy = 0; }
}
