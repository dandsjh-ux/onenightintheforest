// Audio: seamless forest ambience, narration queue with captions, procedural
// loops (crickets, fire crackle, stream) and synthesized sound effects.
import { clamp } from './util.js';

export class GameAudio {
  constructor() {
    this.ctx = null; this.muted = false; this.lines = {}; this.level = 'y3';
    this.enc = new Map(); this.dec = new Map(); this.queue = []; this.current = null;
    this.onCaption = () => {}; this.onCaptionEnd = () => {};
    this.duck = 1; this.speed = 1;
  }
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 1; this.master.connect(ctx.destination);
    this.ambBus = ctx.createGain(); this.ambBus.connect(this.master);
    this.narrBus = ctx.createGain(); this.narrBus.gain.value = 1.0; this.narrBus.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 0.8; this.sfxBus.connect(this.master);
    // shared white noise
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    // forest ambience
    this.amb = ctx.createGain(); this.amb.gain.value = 0; this.amb.connect(this.ambBus);
    this.loadAmbience('audio/forest-ambience.mp3');
    // procedural loops
    this.cricketG = this.loopBuffer(this.makeCrickets(), 0);
    this.fireG = this.loopBuffer(this.makeCrackle(), 0);
    const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1100; sf.Q.value = 0.6;
    this.streamG = this.loopBuffer(this.noiseBuf, 0, sf);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.23; lg.gain.value = 380; lfo.connect(lg); lg.connect(sf.frequency); lfo.start();
    this.blowG = this.loopBuffer(this.noiseBuf, 0, Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' }));
    document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend(); else ctx.resume(); });
  }
  async loadAmbience(url) {
    try {
      const ab = await (await fetch(url)).arrayBuffer();
      const buf = await this.ctx.decodeAudioData(ab);
      // trim decoder padding so the loop is gapless
      const d = buf.getChannelData(0);
      let s = 0; while (s < d.length && Math.abs(d[s]) < 1e-4) s++;
      let e = d.length - 1; while (e > s && Math.abs(d[e]) < 1e-4) e--;
      const src = this.ctx.createBufferSource();
      src.buffer = buf; src.loop = true; src.loopStart = s / buf.sampleRate; src.loopEnd = (e + 1) / buf.sampleRate;
      src.connect(this.amb); src.start(0, src.loopStart);
      this.ambReady = true;
    } catch (err) { console.warn('ambience', err); }
  }
  loopBuffer(buf, vol, filter) {
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const g = this.ctx.createGain(); g.gain.value = vol;
    if (filter) { src.connect(filter); filter.connect(g); } else src.connect(g);
    g.connect(this.ambBus); src.start();
    return g;
  }
  makeCrickets() {
    const sr = 22050, len = sr * 4, b = this.ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    const voices = [[4300, 0.8, 0.0], [4750, 1.0, 0.3], [5150, 0.5, 0.17], [3900, 2.0, 1.1]];
    for (const [f, per, off] of voices) {
      for (let t0 = off; t0 < 4; t0 += per) for (let k = 0; k < 3; k++) {
        const st = Math.floor((t0 + k * 0.035) * sr), n = Math.floor(0.022 * sr);
        for (let i = 0; i < n && st + i < len; i++) { const e = Math.sin((Math.PI * i) / n); d[st + i] += Math.sin((2 * Math.PI * f * i) / sr) * e * 0.12; }
      }
    }
    return b;
  }
  makeCrackle() {
    const sr = 22050, len = sr * 3, b = this.ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    let br = 0;
    for (let i = 0; i < len; i++) { br = br * 0.985 + (Math.random() * 2 - 1) * 0.06; d[i] = br * 0.9; }
    for (let k = 0; k < 70; k++) {
      const st = Math.floor(Math.random() * (len - 400)), n = 40 + Math.floor(Math.random() * 260), a = 0.15 + Math.random() * 0.55;
      for (let i = 0; i < n; i++) d[st + i] += (Math.random() * 2 - 1) * a * Math.exp(-i / (n * 0.25));
    }
    const fade = 800; for (let i = 0; i < fade; i++) { d[i] *= i / fade; d[len - 1 - i] *= i / fade; }
    return b;
  }
  set(gainNode, v, time = 0.3) { if (!this.ctx) return; gainNode.gain.setTargetAtTime(v, this.ctx.currentTime, time); }

  // ---------- per-frame mix ----------
  mix(env, fireLevel, fireDist, streamDist, dt) {
    if (!this.ctx) return;
    const talking = !!(this.current && this.current.src);
    this.duck += ((talking ? 0.5 : 1) - this.duck) * Math.min(1, dt * 3);
    this.amb.gain.value = (this.ambReady ? 1.15 : 0) * env.amb * this.duck;
    this.cricketG.gain.value = env.night * 0.11 * this.duck;
    this.fireG.gain.value = fireLevel * clamp(1 - fireDist / 16, 0, 1) ** 1.5 * 0.9;
    this.streamG.gain.value = clamp(1 - streamDist / 20, 0, 1) ** 2 * 0.16 * this.duck;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 1; }

  // ---------- narration ----------
  setLevel(level, lines) { this.level = level; this.lines = lines; }
  url(id) { return `audio/${this.level}/${id}.mp3`; }
  async fetchEnc(id) {
    if (this.enc.has(id)) return this.enc.get(id);
    const p = fetch(this.url(id)).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    this.enc.set(id, p);
    return p;
  }
  prefetch(ids) {
    const q = ids.filter(id => !this.enc.has(id));
    const run = async () => { while (q.length) await this.fetchEnc(q.shift()); };
    run(); run();
  }
  async buffer(id) {
    if (this.dec.has(id)) return this.dec.get(id);
    const ab = await this.fetchEnc(id);
    if (!ab || !this.ctx) return null;
    try {
      const buf = await this.ctx.decodeAudioData(ab.slice(0));
      this.dec.set(id, buf);
      if (this.dec.size > 8) this.dec.delete(this.dec.keys().next().value);
      return buf;
    } catch { return null; }
  }
  // mode: 'story' (queued), 'step' (queued, replaces older waiting steps), 'soon' (next in line), 'react' (cuts in now), 'minor' (dropped if anything is talking)
  say(id, mode = 'story') {
    return new Promise(resolve => {
      if (!this.lines[id]) { resolve(false); return; }
      const item = { id, mode, resolve };
      if (mode === 'minor' && (this.current || this.queue.length)) { resolve(false); return; }
      if (mode === 'react') { this.stop(); this.queue.unshift(item); }
      else if (mode === 'soon') { // plays next: lets a story line finish, but jumps the queue
        if (!(this.current && (this.current.mode === 'story' || this.current.mode === 'step'))) this.stop();
        this.queue.unshift(item);
      }
      else {
        // a new step instruction replaces older ones still waiting (the player was quicker than the guide)
        if (mode === 'step') this.queue = this.queue.filter(q => q.mode !== 'step' || (q.resolve(false), false));
        if (this.current && (this.current.mode === 'react' || this.current.mode === 'minor')) this.stop();
        this.queue.push(item);
      }
      this.pump();
    });
  }
  stop() {
    const c = this.current; if (!c) return;
    this.current = null;
    if (c.src) { c.src.onended = null; try { c.src.stop(); } catch {} }
    clearTimeout(c.timer); c.resolve(false);
  }
  stopAll() { for (const q of this.queue) q.resolve(false); this.queue = []; this.stop(); this.onCaptionEnd(); }
  busy() { return !!this.current || this.queue.length > 0; }
  async pump() {
    if (this.current || !this.queue.length) return;
    const item = this.current = this.queue.shift();
    const line = this.lines[item.id];
    const buf = await this.buffer(item.id);
    if (this.current !== item) return;
    this.onCaption(line, item.id);
    const finish = () => {
      if (this.current !== item) return;
      this.current = null; item.resolve(true); this.onCaptionEnd(item.id); this.pump();
    };
    if (!buf || this.muted || this.speed > 1) {
      const words = line.t.replace(/\[[^\]]*\]/g, '').split(/\s+/).length;
      item.timer = setTimeout(finish, ((words / 2.6) * 1000 + 600) / this.speed);
    } else {
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.connect(this.narrBus);
      src.onended = finish; src.start(); item.src = src;
    }
  }

  // ---------- sound effects ----------
  t() { return this.ctx.currentTime; }
  env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  tone(f, dur, { type = 'sine', vol = 0.3, a = 0.005, to = null, delay = 0, pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.t() + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    this.env(g, t, a, vol, dur);
    let out = g;
    if (pan) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    o.connect(g); out.connect(this.sfxBus); o.start(t); o.stop(t + a + dur + 0.05);
  }
  noise(dur, { type = 'bandpass', f = 1000, q = 1, vol = 0.3, a = 0.005, to = null, delay = 0, pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.t() + delay, s = this.ctx.createBufferSource(), fl = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
    this.env(g, t, a, vol, dur);
    s.connect(fl); fl.connect(g);
    let out = g;
    if (pan) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    out.connect(this.sfxBus);
    s.start(t, Math.random() * 1.5); s.stop(t + a + dur + 0.05);
  }
  step(surface) {
    const v = 0.85 + Math.random() * 0.3;
    if (surface === 'wood') { this.tone(120 * v, 0.09, { vol: 0.35 }); this.noise(0.06, { type: 'lowpass', f: 500, vol: 0.2 }); }
    else if (surface === 'pebble') { for (let i = 0; i < 3; i++) this.noise(0.03, { type: 'highpass', f: 2500 * v, vol: 0.12, delay: i * 0.02 }); }
    else if (surface === 'leaves') { this.noise(0.12, { f: 1300 * v, q: 0.8, vol: 0.2 }); this.noise(0.05, { type: 'highpass', f: 3500, vol: 0.08, delay: 0.02 }); }
    else { this.noise(0.1, { type: 'lowpass', f: 900 * v, vol: 0.22 }); }
  }
  sfx(name, opt = {}) {
    if (!this.ctx) return;
    const N = (d, o) => this.noise(d, o), T = (f, d, o) => this.tone(f, d, o);
    switch (name) {
      case 'chop': T(95, 0.16, { vol: 0.8, to: 55 }); N(0.07, { f: 2600, q: 0.7, vol: 0.5 }); N(0.2, { type: 'lowpass', f: 700, vol: 0.25, delay: 0.02 }); break;
      case 'clunk': T(220, 0.08, { vol: 0.3, type: 'triangle' }); N(0.04, { f: 1800, vol: 0.2 }); break;
      case 'split': N(0.25, { f: 1500, q: 0.5, vol: 0.5, to: 400 }); T(70, 0.2, { vol: 0.6 }); break;
      case 'knock': T(420, 0.05, { vol: 0.45, type: 'triangle' }); N(0.03, { f: 1500, vol: 0.3 }); break;
      case 'splash': N(0.5, { type: 'lowpass', f: 3000, to: 300, vol: 0.45 }); N(0.25, { type: 'highpass', f: 2500, vol: 0.12 }); break;
      case 'plop': T(700, 0.09, { vol: 0.3, to: 180 }); N(0.08, { type: 'lowpass', f: 1500, vol: 0.2 }); break;
      case 'whoosh': N(0.35, { f: 400, to: 2400, q: 1.2, vol: 0.35 }); break;
      case 'reel': for (let i = 0; i < 4; i++) N(0.012, { type: 'highpass', f: 4000, vol: 0.18, delay: i * 0.04 }); break;
      case 'snap': T(1200, 0.06, { vol: 0.3, to: 300, type: 'square' }); N(0.1, { type: 'highpass', f: 3000, vol: 0.3 }); break;
      case 'strike': N(0.12, { type: 'highpass', f: 3200, vol: 0.4 }); for (let i = 0; i < 3; i++) T(2500 + Math.random() * 2000, 0.05, { vol: 0.08, delay: i * 0.03 }); break;
      case 'whoomp': N(0.7, { type: 'lowpass', f: 250, to: 1400, vol: 0.6, a: 0.05 }); break;
      case 'hiss': N(2.0, { type: 'highpass', f: 2800, vol: 0.4, a: 0.02 }); N(1.2, { type: 'lowpass', f: 600, vol: 0.3 }); break;
      case 'pickup': T(660, 0.1, { vol: 0.25, type: 'triangle', to: 990 }); T(1320, 0.12, { vol: 0.12, type: 'sine', delay: 0.07 }); break;
      case 'good': [523, 659, 784, 1047].forEach((f, i) => T(f, 0.18, { vol: 0.22, type: 'triangle', delay: i * 0.09 })); break;
      case 'bad': T(330, 0.25, { vol: 0.2, to: 220 }); break;
      case 'stars': for (let i = 0; i < 6; i++) T(1500 + Math.random() * 1800, 0.12, { vol: 0.08, delay: i * 0.05 }); break;
      case 'build': [392, 523, 659, 784, 1047, 1319].forEach((f, i) => T(f, 0.3, { vol: 0.14, type: 'triangle', delay: i * 0.07 })); N(0.8, { type: 'highpass', f: 5000, vol: 0.06 }); break;
      case 'zip': for (let i = 0; i < 14; i++) N(0.02, { f: 2600 + i * 40, vol: 0.14, delay: i * 0.03 }); break;
      case 'crunch': for (let i = 0; i < 3; i++) N(0.06, { f: 1800, q: 0.6, vol: 0.3, delay: i * 0.14 }); break;
      case 'sip': T(500, 0.25, { vol: 0.12, to: 300 }); N(0.3, { type: 'lowpass', f: 800, vol: 0.12, delay: 0.05 }); break;
      case 'click': N(0.02, { type: 'highpass', f: 3000, vol: 0.35 }); T(1800, 0.03, { vol: 0.1 }); break;
      case 'tap': T(900, 0.03, { vol: 0.08 }); break;
      case 'bubble': for (let i = 0; i < 9; i++) T(300 + Math.random() * 600, 0.05, { vol: 0.12, delay: i * 0.12 + Math.random() * 0.05, to: 900 }); N(1.2, { type: 'lowpass', f: 900, vol: 0.15 }); break;
      case 'pour': N(1.6, { type: 'bandpass', f: 900, q: 0.5, vol: 0.3, a: 0.1 }); break;
      case 'bite': T(800, 0.06, { vol: 0.25, type: 'square', to: 600 }); N(0.2, { type: 'lowpass', f: 2000, vol: 0.35 }); break;
      case 'owl': {
        const p = opt.pan || 0;
        T(380, 0.38, { vol: 0.28, to: 340, a: 0.06, pan: p });
        T(400, 0.18, { vol: 0.22, to: 370, a: 0.03, delay: 0.75, pan: p });
        T(390, 0.6, { vol: 0.26, to: 330, a: 0.06, delay: 1.0, pan: p });
        break;
      }
      case 'coin': T(988, 0.07, { vol: 0.16, type: 'square' }); T(1319, 0.28, { vol: 0.14, type: 'square', delay: 0.07 }); T(2637, 0.2, { vol: 0.05, delay: 0.08 }); break;
      case 'treasure': [784, 988, 1175, 1568, 1976].forEach((f, i) => T(f, 0.25, { vol: 0.12, type: 'triangle', delay: i * 0.06 })); for (let i = 0; i < 6; i++) T(2500 + Math.random() * 2500, 0.1, { vol: 0.05, delay: 0.2 + i * 0.06 }); break;
      case 'knock3': { const p = opt.pan || 0; for (let i = 0; i < 3; i++) { T(150, 0.09, { vol: 0.3, to: 110, type: 'triangle', delay: i * 0.42, pan: p }); N(0.05, { type: 'lowpass', f: 900, vol: 0.25, delay: i * 0.42, pan: p }); } break; }
      case 'bfcall': { const p = opt.pan || 0; T(300, 1.3, { vol: 0.1, to: 210, a: 0.35, type: 'triangle', pan: p }); T(240, 1.5, { vol: 0.09, to: 160, a: 0.35, delay: 1.2, type: 'triangle', pan: p }); break; }
      case 'rustle': { const p = opt.pan || 0; for (let i = 0; i < 4; i++) N(0.14, { f: 1400 + Math.random() * 900, q: 0.7, vol: (opt.vol || 0.22) * (1 - i * 0.15), delay: i * 0.13, pan: p }); N(0.12, { type: 'lowpass', f: 300, vol: 0.12, delay: 0.25, pan: p }); break; }
      case 'thud': { const p = opt.pan || 0; T(65, 0.18, { vol: opt.vol || 0.3, to: 45, pan: p }); N(0.08, { type: 'lowpass', f: 400, vol: (opt.vol || 0.3) * 0.6, pan: p }); break; }
      case 'yuck': T(260, 0.35, { vol: 0.16, to: 150, type: 'sawtooth' }); N(0.3, { type: 'lowpass', f: 700, vol: 0.2, delay: 0.05 }); break;
      case 'yawn': T(320, 0.9, { vol: 0.08, to: 180, a: 0.2 }); break;
      case 'tummy': T(90, 0.5, { vol: 0.25, to: 60, type: 'triangle' }); T(70, 0.4, { vol: 0.2, to: 110, delay: 0.4, type: 'triangle' }); break;
    }
  }
  blowing(on) { if (this.blowG) this.set(this.blowG, on ? 0.25 : 0, 0.08); }
}
