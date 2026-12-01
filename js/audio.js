// Procedural Web Audio: engine (saw + square through a lowpass), tyre skid noise, crashes, explosions, horn.
// Started on the first user gesture (browsers block audio before that).
import { settings } from './settings.js';

const att = d => 1 / (1 + (d * d) / 400);

export class GameAudio {
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = settings.volume; this.master.connect(c.destination);
    const len = c.sampleRate;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this.eng = c.createGain(); this.eng.gain.value = 0;
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 800;
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = c.createOscillator(); this.o2.type = 'square';
    const g2 = c.createGain(); g2.gain.value = 0.5;
    this.o1.connect(this.engF); this.o2.connect(g2); g2.connect(this.engF);
    this.engF.connect(this.eng); this.eng.connect(this.master);
    this.o1.start(); this.o2.start();

    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 2;
    this.skidG = c.createGain(); this.skidG.gain.value = 0;
    s.connect(bp); bp.connect(this.skidG); this.skidG.connect(this.master); s.start();
  }

  setVolume(v) { if (this.master) this.master.gain.value = v; }
  suspend(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }

  // rpm 0..1, load 0..1
  engine(on, rpm, load) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, f = 40 + rpm * 150;
    this.eng.gain.setTargetAtTime(on ? 0.06 + 0.07 * load : 0, t, 0.05);
    this.o1.frequency.setTargetAtTime(f, t, 0.05);
    this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.engF.frequency.setTargetAtTime(400 + rpm * 1600 + load * 600, t, 0.05);
  }
  skid(a) { if (this.ctx) this.skidG.gain.setTargetAtTime(Math.min(0.22, a * 0.22), this.ctx.currentTime, 0.05); }

  _burst(dur, freq, vol) {
    if (!this.ctx || vol < 0.01) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur);
  }
  crash(intensity, dist) { this._burst(0.35, 900, Math.min(1, intensity / 15) * 0.6 * att(dist)); }
  explosion(dist) {
    this._burst(1.6, 500, 1.0 * att(dist * 0.5));
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(25, t + 1);
    g.gain.setValueAtTime(0.6 * att(dist * 0.5), t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1.2);
  }
  // short thud confirming a hit (deeper on a kill)
  hit(kill) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(kill ? 140 : 260, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.08);
    g.gain.setValueAtTime(kill ? 0.18 : 0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.12);
  }
  gunshot(dist, heavy = false) {
    const a = att(dist * 0.4);
    this._burst(heavy ? 0.35 : 0.12, heavy ? 1800 : 3500, 0.5 * a);
    this._burst(0.22, 400, (heavy ? 0.7 : 0.35) * a);
  }

  // Police siren: triangle wave swept by an LFO. level 0..1 (by distance to nearest police car).
  siren(level) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.sirG) {
      this.sirG = c.createGain(); this.sirG.gain.value = 0; this.sirG.connect(this.master);
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 900;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.6;
      const lg = c.createGain(); lg.gain.value = 320; lfo.connect(lg); lg.connect(o.frequency);
      o.connect(this.sirG); o.start(); lfo.start();
    }
    this.sirG.gain.setTargetAtTime(0.06 * level, c.currentTime, 0.1);
  }

  // Generated club music: kick / hat / bass / chord stabs on a lookahead scheduler.
  startMusic(style) {
    if (!this.ctx) return;
    this.stopMusic();
    const slow = style === 'sultry';   // slow, smoky track for the private dance
    const c = this.ctx, bpm = slow ? 70 : style === 'velvet' ? 96 : style === 'chip' ? 140 : 124, step = 60 / bpm / 4;
    const roots = slow ? [41, 39, 36, 38] : style === 'velvet' ? [45, 45, 41, 43] : style === 'chip' ? [48, 45, 41, 43] : [38, 38, 41, 36];
    const out = c.createGain(); out.gain.value = 0.5; out.connect(this.master); this.musicOut = out;
    let next = c.currentTime + 0.1, n = 0;
    const hz = m => 440 * Math.pow(2, (m - 69) / 12);
    const env = (node, t, v, d) => { node.gain.setValueAtTime(v, t); node.gain.exponentialRampToValueAtTime(0.001, t + d); };
    const tone = (type, f, t, v, d, f2) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
      env(g, t, v, d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02);
    };
    this.musicTimer = setInterval(() => {
      while (next < c.currentTime + 0.2) {
        const s = n % 16, bar = Math.floor(n / 16) % 4, root = roots[bar];
        if (slow) {
          if (s === 0 || s === 10) tone('sine', 120, next, 0.7, 0.4, 38);
          if (s === 4 || s === 12) { const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 2500; env(g, next, 0.12, 0.18); src.connect(f); f.connect(g); g.connect(out); src.start(next); src.stop(next + 0.2); }
          if (s % 4 === 0) tone('triangle', hz(root - 12 + (s === 8 ? 7 : 0)), next, 0.22, step * 3.8);
          if (s === 0) for (const iv of [12, 15, 19, 22]) tone('sine', hz(root + iv), next, 0.035, step * 15);
          if (s === 6 || s === 14) tone('sine', hz(root + 24 + (bar % 2 ? 3 : 7)), next, 0.05, step * 5);
          next += step; n++; continue;
        }
        if (s % 4 === 0) tone('sine', 150, next, 0.9, 0.25, 40);
        if (s % 4 === 2) { const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); src.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 7000; env(g, next, 0.25, 0.05); src.connect(f); f.connect(g); g.connect(out); src.start(next); src.stop(next + 0.06); }
        if (s % 2 === 0) tone('sawtooth', hz(root + (s === 6 || s === 14 ? 12 : 0)), next, 0.12, step * 1.6);
        if (s === 0 || s === 10) for (const iv of [12, 15, 19]) tone(style === 'velvet' ? 'triangle' : 'square', hz(root + iv + 12), next, 0.03, step * 3);
        next += step; n++;
      }
    }, 25);
  }
  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    if (this.musicOut) { this.musicOut.disconnect(); this.musicOut = null; }
  }

  horn(dist = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, g = c.createGain();
    g.gain.setValueAtTime(0.1 * att(dist), t); g.gain.setValueAtTime(0.1 * att(dist), t + 0.3); g.gain.linearRampToValueAtTime(0, t + 0.38);
    g.connect(this.master);
    for (const f of [392, 494]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + 0.4); }
  }
}
