// Generic modal panels (shops, phone, casino…), confirm dialogs and the weapon wheel.
import { WEAPONS, WEAPON_ORDER } from './data.js';

const $ = s => document.querySelector(s);

// Tiny DOM builder: el('button', { onclick, class, disabled }, 'text', child...)
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (k.startsWith('on')) e[k] = v;
    else if (k === 'class') e.className = v;
    else if (k === 'disabled') e.disabled = !!v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
export const fmt = n => '$' + Math.round(n).toLocaleString('en-US');

export class Menus {
  constructor(G) {
    this.G = G; this.isOpen = false;
    this.root = $('#panel'); this.titleEl = $('#panelTitle'); this.tabsEl = $('#panelTabs'); this.body = $('#panelBody');
    $('#panelClose').onclick = () => this.close();
    this.wheel = $('#wheel');
    this.wheel.addEventListener('pointerdown', e => { if (e.target === this.wheel) this.close(); });
  }

  // tabs: [{ name, render(body, rerender) }]
  open(title, tabs, onClose) {
    if (!this.isOpen) this.G.actions.openMenu();
    this.isOpen = true; this.onClose = onClose;
    this.title = title; this.tabs = tabs; this.tab = 0;
    this.wheel.classList.add('hidden');
    this.root.classList.remove('hidden');
    this.render();
  }
  render() {
    if (!this.isOpen || !this.tabs) return;
    this.titleEl.textContent = this.title;
    this.tabsEl.innerHTML = '';
    if (this.tabs.length > 1) this.tabs.forEach((t, i) => this.tabsEl.append(el('button', { class: i === this.tab ? 'on' : '', onclick: () => { this.tab = i; this.render(); } }, t.name)));
    this.body.innerHTML = '';
    this.tabs[this.tab].render(this.body, () => this.render());
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.add('hidden'); this.wheel.classList.add('hidden');
    const cb = this.onClose; this.onClose = null; this.tabs = null;
    cb?.();
    this.G.actions.closeMenu();
  }
  confirm(text, yes, title = 'Confirm') {
    const tabs = [{ name: '', render: b => b.append(el('p', {}, text), el('div', { class: 'btnrow' },
      el('button', { class: 'primary', onclick: () => { yes(); if (this.tabs === tabs) this.close(); } }, 'Yes'),
      el('button', { onclick: () => this.close() }, 'No'))) }];
    this.open(title, tabs);
  }

  openWheel() {
    const C = this.G.combat;
    if (!this.isOpen) this.G.actions.openMenu();
    this.isOpen = true; this.tabs = null;
    this.root.classList.add('hidden');
    this.wheel.innerHTML = '';
    const owned = WEAPON_ORDER.filter(id => C.inv[id]);
    owned.forEach((id, i) => {
      const a = (i / owned.length) * Math.PI * 2 - Math.PI / 2, r = 140;
      const s = C.inv[id], w = WEAPONS[id];
      const b = el('button', { class: 'wslot' + (id === C.current ? ' on' : ''), style: `left:calc(50% + ${Math.cos(a) * r}px);top:calc(50% + ${Math.sin(a) * r}px)`,
        onclick: () => { C.select(id); this.close(); } }, el('b', {}, w.name), el('span', {}, w.melee ? '' : `${s.mag + s.ammo}`));
      this.wheel.append(b);
    });
    this.wheel.classList.remove('hidden');
  }
}
