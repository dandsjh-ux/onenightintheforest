// Story, tasks, interactables, hunger, stars, upgrades, foraging and animals.
import * as THREE from 'three';
import { P, CAMP_Y, height, groundY, streamX, streamW, streamS, pathDist, PATHS, BOUND_SOFT } from './terrain.js';
import * as M from './models.js';
import * as MG from './minigames.js';
import { rng, rand, pick, shuffle, clamp, lerp, smooth, wait } from './util.js';

export const FOOD = {
  sandwich: { name: 'Sandwich', emoji: '🥪', eat: 30 },
  apple: { name: 'Apple', emoji: '🍎', eat: 15 },
  granola: { name: 'Granola bar', emoji: '🍫', eat: 15 },
  sausage: { name: 'Sausage', emoji: '🌭', raw: true, cooked: 25 },
  fish: { name: 'Fish', emoji: '🐟', raw: true, cooked: 30 },
  trout: { name: 'Trout', emoji: '🐠', raw: true, cooked: 40 },
  mushroom: { name: 'Mushrooms', emoji: '🍄', raw: true, cooked: 12 },
  blackberry: { name: 'Blackberries', emoji: '🫐', eat: 6 },
  blueberry: { name: 'Blueberries', emoji: '🫐', eat: 6 },
  hazelnut: { name: 'Hazelnuts', emoji: '🌰', eat: 6 },
  marshmallows: { name: 'Marshmallows', emoji: '🍡', raw: true, note: 'toast at night' },
};
export const UPGRADES = [
  { id: 'lantern', name: 'Camp lantern', emoji: '🏮', cost: 15 },
  { id: 'bench', name: 'Log bench', emoji: '🪵', cost: 20 },
  { id: 'bunting', name: 'Bunting flags', emoji: '🎏', cost: 25 },
  { id: 'tent2', name: 'Bigger dome tent', emoji: '⛺', cost: 40 },
  { id: 'chairs', name: 'Camp chairs & rug', emoji: '🪑', cost: 35 },
  { id: 'lights', name: 'Fairy lights', emoji: '✨', cost: 45 },
  { id: 'hammock', name: 'Hammock', emoji: '🏝️', cost: 45 },
  { id: 'tent3', name: 'Cosy bell tent', emoji: '🎪', cost: 70, needs: 'tent2' },
];
const NATURE_DEF = [
  ['blackberry', '🫐', 'Blackberries', 'Blackberries'], ['blueberry', '🫐', 'Blueberries', 'Bilberries'], ['hazelnut', '🌰', 'Hazelnuts', 'Hazelnuts'],
  ['mushroom', '🍄', 'Mushroom', 'Chanterelle'], ['toadstool', '🍄', 'Toadstool', 'Fly agaric'], ['pinecone', '🌲', 'Pine cone', 'Pine cone'],
  ['acorn', '🌰', 'Acorn', 'Acorn'], ['feather', '🪶', 'Feather', 'Jay feather'], ['fish', '🐟', 'Fish', 'Fish'], ['trout', '🐠', 'Trout', 'Brown trout'],
  ['deer', '🦌', 'Deer', 'Roe deer'], ['rabbit', '🐇', 'Rabbit', 'Rabbit'], ['squirrel', '🐿️', 'Squirrel', 'Red squirrel'], ['fox', '🦊', 'Fox', 'Red fox'], ['owl', '🦉', 'Owl', 'Tawny owl'],
  ['bigfoot', '👣', 'Bigfoot', 'Bigfoot'],
  ['deathcap', '🍄', 'Death cap', 'Death cap'], ['nightshade', '🫐', 'Deadly nightshade', 'Deadly nightshade'], ['yew', '🌲', 'Yew berries', 'Yew berries'], ['foxglove', '🌸', 'Foxglove', 'Foxglove'],
  ['antler', '🦴', 'Antler', 'Shed antler'], ['fossil', '🐚', 'Fossil', 'Ammonite fossil'], ['arrowhead', '🏹', 'Arrowhead', 'Flint arrowhead'], ['crystal', '💎', 'Crystal', 'Quartz crystal'],
  ['clover', '🍀', 'Four-leaf clover', 'Four-leaf clover'], ['nest', '🐦', "Bird's nest", 'Abandoned nest'], ['snakeskin', '🐍', 'Snake skin', 'Shed snake skin'],
];
// poisonous look-alikes, and what you see before you know the name
const POISON = new Set(['toadstool', 'deathcap', 'nightshade', 'yew', 'foxglove']);
const CHECK = {
  blackberry: 'Dark purple berries on a prickly bush', blueberry: 'Small blue berries on a low bush', hazelnut: 'Brown nuts on the ground',
  toadstool: 'A red mushroom with white spots', deathcap: 'A pale, greenish-white mushroom', nightshade: 'Shiny black berries on a leafy plant',
  yew: 'Bright red berries on a dark green bush', foxglove: 'Tall purple flowers shaped like bells',
};
const RARE = ['antler', 'fossil', 'arrowhead', 'crystal', 'clover', 'nest', 'snakeskin'];
const CHAPTERS = ['arrive', 'pitch', 'wood', 'dusk', 'dinner', 'night', 'sleep', 'morning'];

export class Game {
  constructor(ctx) {
    Object.assign(this, ctx); // scene, camera, world, audio, input, player, ui, Q, params, data, torch
    this.FOOD = FOOD; this.UPGRADES = UPGRADES;
    this.tickers = new Set(); this.waits = []; this.its = [];
    this.paused = false; this.locked = false; this.mode = 'title'; this.acting = false;
    this.speed = +this.params.get('speed') || 1;
    this.clock = 17.9; this.cap = 17.9; this.rate = 0; this.anim = null;
    this.S = {
      stars: 0, starsTotal: 0, hunger: 75, inv: { sandwich: 2, apple: 1, granola: 1, sausage: 3, marshmallows: 1 },
      flags: {}, found: {}, words: new Set(), upgrades: new Set(), fishCaught: 0,
      coins: 0, coinsTotal: 0, prints: 0, bfSeen: 0, known: {}, sick: 0, poisonSpotted: 0, rareFound: 0,
      tinder: 0, kindling: 0, logs: 0, extraLogs: 0, debris: 5, pegs: 0, ropes: 0, litter: 5, chapter: '', step: '', spotTries: 0,
    };
    this.objText = ''; this.objTarget = null; this.bIdx = 0; this.bCool = 0; this.lastProgress = 0; this.t = 0;
    this._v = new THREE.Vector3();
  }

  // ---------- helpers ----------
  addTicker(fn) { this.tickers.add(fn); return () => this.tickers.delete(fn); }
  until(fn) { return new Promise(r => { if (fn()) r(); else this.waits.push({ fn, r }); }); }
  say(id) { return this.audio.say(id, 'story'); }
  lock(on) {
    this.locked = on; this.player.locked = on;
    this.input.enabled = !on && !this.paused;
    if (on) { this.input.reset(); this.player.cancelAuto(); this.ui.action(null); this._lastAct = null; }
    else this.player.view = null;
  }
  setPaused(on) { this.paused = on; this.input.enabled = !on && !this.locked; if (on) this.input.reset(); }
  addStars(n) { this.S.stars += n; this.S.starsTotal += n; this.ui.stars(this.S.stars, true); this.audio.sfx('stars'); this.lastProgress = this.t; }
  addCoins(n) { this.S.coins += n; this.S.coinsTotal += n; this.ui.coins(this.S.coins, true); this.audio.sfx('coin'); this.lastProgress = this.t; }
  swapCoins() { const S = this.S, n = S.coins; if (!n) return; S.coins = 0; S.stars += n * 5; this.ui.coins(0); this.ui.stars(S.stars, true); this.audio.sfx('stars'); this.ui.toast(`🪙 ${n} → ⭐ ${n * 5}`); }
  panTo(x, z) { const p = this.player.pos; return clamp(Math.sin(Math.atan2(x - p.x, z - p.z) - Math.atan2(-Math.sin(this.player.yaw), -Math.cos(this.player.yaw))), -0.9, 0.9); }
  flash() { const fl = document.getElementById('flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); }
  learn(w) { this.S.words.add(w); }
  found(id) { if (!this.S.found[id]) { this.S.found[id] = true; return true; } return false; }
  get NATURE() { const k = this.level === 'y7' ? 3 : 2; return NATURE_DEF.map(n => ({ id: n[0], emoji: n[1], name: n[k] })); }
  natureName(id) { return this.NATURE.find(n => n.id === id)?.name || id; }
  setObj(text, target) { this.objText = text; this.objTarget = target; this.lastProgress = this.t; }
  timeTo(h, secs) { return new Promise(r => { this.anim = { from: this.clock, to: h, t: 0, dur: secs / Math.max(1, this.speed), r }; }); }
  phase(cap, minutes) { this.cap = cap; this.rate = Math.max(0, cap - this.clock) / (minutes * 60); }
  fullscreen() {
    const d = document.documentElement;
    try { (d.requestFullscreen || d.webkitRequestFullscreen)?.call(d)?.catch?.(() => {}); } catch {}
    try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch {}
  }
  setQuality(q) { localStorage.setItem('onitf-q', q); location.href = location.pathname + '?level=' + this.level + '&q=' + q; }
  nextQ() {
    if (!this.qpool || !this.qpool.length) this.qpool = shuffle([...this.L.questions]);
    return this.qpool.pop();
  }

  // ---------- interactables ----------
  addIt(o) {
    const it = Object.assign({ y: 1, r: 2.6, pick: 64, range: 40, icon: '✋', on: () => true }, o);
    if (o.glow) it.glow = this.world.fx.addGlow(it.x, it.y, it.z, o.glow, o.glowSize || 9);
    this.its.push(it);
    return it;
  }
  actOf(it) {
    if (it.dead) return null;
    if (it.dyn) return it.dyn();
    return it.on() ? it : null;
  }
  runIt(it) {
    const act = it._act;
    if (!act || this.acting) return;
    this.acting = true;
    this.player.cancelAuto();
    Promise.resolve((act.fn || act.use).call(this, it)).catch(e => console.error(e)).finally(() => { this.acting = false; });
  }
  useNearest() { if (this.near && !this.locked && !this.paused && this.mode === 'play') this.runIt(this.near); }
  handleTap(x, y) {
    if (this.locked || this.paused || this.mode !== 'play') return;
    const v = this._v, p = this.player.pos;
    let best = null, bd = 1e9;
    for (const it of this.its) {
      if (!it._act) continue;
      const d = Math.hypot(p.x - it.x, p.z - it.z);
      if (d > it.range) continue;
      v.set(it.x, it.y, it.z).project(this.camera);
      if (v.z > 1) continue;
      const sx = (v.x + 1) / 2 * innerWidth, sy = (1 - v.y) / 2 * innerHeight;
      const pr = Math.max(it.pick, 230 / Math.max(d, 0.6));
      const sd = Math.hypot(sx - x, sy - y);
      if (sd < pr && sd / pr < bd) { best = it; bd = sd / pr; }
    }
    if (best) {
      const d = Math.hypot(p.x - best.x, p.z - best.z);
      if (d <= best.r) this.runIt(best);
      else this.player.walkTo(best.x, best.z, Math.max(0.6, best.r * 0.7), () => { if (best._act && !this.locked) this.runIt(best); });
      return;
    }
    const g = this.rayGround(x, y);
    if (g) { this.player.walkTo(g.x, g.z, 0.4); this.world.fx.burst(g.x, height(g.x, g.z) + 0.1, g.z, '#fff2c0', 6, 0.5, 3, 0.5); }
  }
  rayGround(x, y) {
    const v = this._v.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1, 0.5).unproject(this.camera);
    const o = this.camera.position, d = v.sub(o).normalize();
    let prev = 0;
    for (let t = 0.5; t < 45; t += 0.5) {
      const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
      if (py < height(px, pz)) {
        let a = prev, b = t;
        for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (o.y + d.y * m < height(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
        return { x: o.x + d.x * b, z: o.z + d.z * b };
      }
      prev = t;
    }
    return null;
  }

  // ---------- setup ----------
  start(level) {
    this.level = level; this.L = this.data.levels[level];
    const lines = Object.assign({}, this.L.lines);
    for (const q of this.L.questions) lines['q_' + q.id] = { t: q.say, w: [] };
    this.audio.setLevel(level, lines);
    this.audio.speed = this.speed;
    this.audio.onCaption = (line, id) => this.ui.caption(line, id);
    this.audio.onCaptionEnd = () => this.ui.captionEnd();
    this.audio.prefetch(['intro', 'move', 'spot_q', 'spot_good', 'spot_stream', 'spot_tree', 'clear', 'sheet', 'poles', 'pegs', 'ropes', 'inside', 'tent_done', 'wood_intro', 'b1', 'ok1', 'no1', 'h1']);
    setTimeout(() => this.audio.prefetch(Object.keys(lines)), 4000);
    this.setupWorld();
    this.mode = 'play';
    this.ui.hud(true); this.ui.stars(0); this.ui.hunger(this.S.hunger);
    this.player.place(P.start.x, P.start.z, Math.PI / 2 - 0.08, -0.02);
    this.player.pos.y = groundY(P.start.x, P.start.z);
    this.clock = 17.5;
    this.run(this.params.get('skip'));
  }

  setupWorld() {
    const W = this.world, C = W.camp, t1 = C.t1;
    [t1.sheet, t1.poles, t1.fabric, ...t1.pegs, ...t1.ropes, t1.inside].forEach(m => (m.visible = false));
    const fx = W.fx;
    // campsite rings
    const ringMat = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.rings = [P.spotA, P.spotB, P.tent].map((s, i) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.85, 40), ringMat.clone());
      m.rotation.x = -Math.PI / 2; m.position.set(s.x, height(s.x, s.z) + 0.08, s.z); m.visible = false;
      this.scene.add(m);
      const which = ['stream', 'tree', 'good'][i];
      this.addIt({ x: s.x, z: s.z, y: height(s.x, s.z) + 0.6, r: 2.6, pick: 90, label: 'Camp here?', icon: '⛺', on: () => this.S.step === 'spot' && !m.userData.tried, use: () => this.chooseSpot(which, m) });
      return m;
    });
    // small items: debris, tinder, kindling, litter
    const item = (kind, x, z, glow, on, use, label, icon, s = 1.5, tag = '') => {
      const geo = M.ITEM[kind]();
      const m = M.mesh(geo); m.scale.setScalar(s); m.rotation.y = Math.random() * 6;
      m.position.set(x, height(x, z), z); this.scene.add(m);
      const it = this.addIt({ x, z, y: height(x, z) + 0.35, r: 2.3, glow, label, icon, on, use: () => { m.visible = false; it.dead = true; use(it); } });
      it.mesh = m; it.tag = tag;
      return it;
    };
    const tp = P.tent;
    [[-0.6, -0.5, 'stone'], [0.7, 0.4, 'pinecone'], [-0.3, 0.9, 'twig'], [0.9, -0.8, 'stone'], [-1.0, 0.2, 'pinecone']].forEach(([dx, dz, k]) =>
      item(k, tp.x + dx, tp.z + dz, '#ffe08a', () => this.S.step === 'clear', () => { this.S.debris--; this.audio.sfx('pickup'); this.ui.toast(`🧹 ${5 - this.S.debris}/5`); }, 'Pick up', '🧹', 1.6, 'debris'));
    [[8.6, -9.4], [-8.2, 9.9], [13.3, 5.7]].forEach(([x, z]) =>
      item('tinder', x, z, '#ffd27a', () => this.S.flags.woodTask && this.S.tinder < 3, () => this.gotFuel('tinder'), 'Collect tinder', '🌾', 1.4, 'fuel'));
    [[-10, -8.5], [5.5, 11], [13, -3], [-3, 12.6], [-11.5, 2.5]].forEach(([x, z]) =>
      item('kindling', x, z, '#ffd27a', () => this.S.flags.woodTask && this.S.kindling < 5, () => this.gotFuel('kindling'), 'Collect kindling', '🥢', 1.3, 'fuel'));
    this.litter = [[3.5, -1.2, 'can'], [-4.2, 6.2, 'wrapper'], [6.2, 7.6, 'bottle'], [-6.6, -5.2, 'paper'], [9.2, -1.1, 'wrapper']].map(([x, z, k]) => {
      const it = item(k, x, z, '#9fe0ff', () => this.S.step === 'litter', () => { this.S.litter--; this.audio.sfx('pickup'); this.ui.toast(`♻️ ${5 - this.S.litter}/5`); this.addStars(2); }, 'Pick up rubbish', '♻️', 1.6, 'litter');
      it.mesh.visible = false; return it;
    });
    // tent pegs and guy ropes
    t1.group.updateMatrixWorld(true);
    t1.pegs.forEach((peg, i) => {
      const wp = peg.getWorldPosition(new THREE.Vector3());
      peg.userData.hits = 0;
      this.addIt({ x: wp.x, z: wp.z, y: CAMP_Y + 0.3, r: 2.4, pick: 50, label: 'Hammer the peg', icon: '🔨', glow: '#ffe08a', glowSize: 6,
        on: () => this.S.step === 'pegs' && peg.userData.hits < 3,
        use: () => { peg.userData.hits++; peg.position.y = 0.25 - peg.userData.hits * 0.08; this.audio.sfx('knock'); this.world.fx.burst(wp.x, CAMP_Y + 0.1, wp.z, '#c9a46a', 4, 0.6, 3, 0.4); if (peg.userData.hits === 3) { this.S.pegs++; this.ui.toast(`🔨 ${this.S.pegs}/4`); } } });
    });
    t1.ropes.forEach((rope, i) => {
      const wp = t1.group.localToWorld(new THREE.Vector3(0, 0, i === 0 ? 2.4 : -2.4));
      this.addIt({ x: wp.x, z: wp.z, y: CAMP_Y + 0.3, r: 2.4, pick: 60, label: 'Pull the rope tight', icon: '🪢', glow: '#ffe08a', glowSize: 7,
        on: () => this.S.step === 'ropes' && !rope.visible,
        use: () => { rope.visible = true; this.S.ropes++; this.audio.sfx('knock'); this.audio.sfx('zip'); this.ui.toast(`🪢 ${this.S.ropes}/2`); } });
    });
    // tent (staged actions)
    this.addIt({ x: P.tent.x, z: P.tent.z, y: CAMP_Y + 0.8, r: 3.2, pick: 110, dyn: () => this.tentAction() });
    this.addIt({ x: P.fire.x, z: P.fire.z, y: CAMP_Y + 0.4, r: 3.0, pick: 90, dyn: () => this.fireAction() });
    this.addIt({ x: P.board.x, z: P.board.z, y: CAMP_Y + 1.3, r: 2.8, pick: 90, label: 'Camp board', icon: '🏕️', on: () => this.S.flags.tentDone && this.S.chapter !== 'sleep' && !this.S.flags.packed,
      use: () => { if (!this.S.flags.boardIntro) { this.S.flags.boardIntro = true; this.audio.say('board_intro', 'react'); } this.ui.board(); } });
    this.addIt({ x: P.chop.x, z: P.chop.z, y: CAMP_Y + 0.6, r: 2.6, pick: 80, dyn: () => {
      const S = this.S; if (!S.flags.woodTask) return null;
      if (S.logs < 3) return { label: `Chop logs (${S.logs}/3)`, icon: '🪓', fn: () => this.doChop(3 - S.logs) };
      if (S.extraLogs < 6 && S.chapter !== 'sleep') return { label: 'Chop more logs', icon: '🪓', fn: () => this.doChop(1) };
      return null;
    } });
    this.addIt({ x: P.fishRock.x, z: P.fishRock.z, y: height(P.fishRock.x, P.fishRock.z) + 0.8, r: 3.0, pick: 90, label: 'Go fishing', icon: '🎣', glow: '#8fd3ff', glowSize: 10,
      on: () => this.S.chapter !== 'sleep' && !this.S.flags.packed, use: () => this.doFish() });
    this.addIt({ x: P.waterPt.x, z: P.waterPt.z, y: height(P.waterPt.x, P.waterPt.z) + 0.4, r: 2.8, pick: 90, label: 'Fill the kettle', icon: '🫖', glow: '#8fd3ff',
      on: () => this.S.flags.waterTask && !this.S.flags.kettleFull, use: () => this.fillKettle() });
    this.addIt({ x: P.blanket.x, z: P.blanket.z, y: CAMP_Y + 0.3, r: 2.6, pick: 90, dyn: () => (this.S.chapter === 'night' && !this.S.flags.stars ? { label: 'Look at the stars', icon: '✨', fn: () => this.doStars() } : null) });
    this.spawnForage();
    this.spawnFauna();
    this.spawnRare();
    this.spawnBigfoot();
  }

  // ---------- staged tent / fire actions ----------
  tentAction() {
    const S = this.S, C = this.world.camp, t1 = C.t1;
    if (S.step === 'sheet') return { label: 'Lay the groundsheet', icon: '🟩', fn: () => { t1.sheet.visible = true; this.audio.sfx('whoosh'); this.world.fx.burst(P.tent.x, CAMP_Y + 0.2, P.tent.z, '#ffe08a', 10, 1, 4, 0.6); S.flags.sheet = true; } };
    if (S.step === 'poles') return { label: 'Put in the tent poles', icon: '📏', fn: () => { t1.poles.visible = true; t1.fabric.visible = true; this.audio.sfx('zip'); this.world.fx.burst(P.tent.x, CAMP_Y + 1.2, P.tent.z, '#ffe08a', 12, 1, 4, 0.6); S.flags.poles = true; } };
    if (S.step === 'inside') return { label: 'Make it cosy', icon: '🛌', fn: () => { t1.inside.visible = true; this.audio.sfx('zip'); S.flags.inside = true; } };
    if (S.step === 'bed') return { label: 'Go to sleep', icon: '😴', fn: () => { S.flags.bed = true; } };
    if (S.step === 'pack' && !S.flags.packed) return { label: 'Pack up the tent', icon: '🎒', fn: () => this.packTent() };
    return null;
  }
  fireAction() {
    const S = this.S, f = S.flags;
    if (S.chapter === 'dusk' && !f.fireLit) return { label: 'Build the fire', icon: '🔥', fn: () => this.doFire() };
    if (S.chapter === 'morning' && f.fireLit && f.fireOut && !f.breakfast && this.rawFood().length)
      return { label: 'Relight the fire', icon: '🔥', fn: () => { f.fireOut = false; this.world.fx.fire.target = 1; this.audio.sfx('strike'); setTimeout(() => this.audio.sfx('whoomp'), 350); } };
    if (!f.fireLit || f.fireOut) return null;
    if (f.kettleFull && !f.kettleHung) return { label: 'Hang the kettle', icon: '🫖', fn: () => this.hangKettle() };
    if (S.chapter === 'night' && !f.marsh) return { label: 'Toast marshmallows', icon: '🍡', fn: () => this.doMarsh() };
    if (S.step === 'fireOut') return { label: 'Put out the fire', icon: '💧', fn: () => this.fireOut() };
    if (this.rawFood().length) return { label: 'Cook food', icon: '🍳', fn: () => this.doCook() };
    return null;
  }
  rawFood() { return ['sausage', 'fish', 'trout', 'mushroom'].filter(k => this.S.inv[k] > 0); }

  async chooseSpot(which, ring) {
    const S = this.S;
    S.spotTries++;
    if (which === 'good') {
      S.flags.spot = true; this.audio.sfx('good');
      this.addStars(S.spotTries === 1 ? 10 : 5); this.ui.toast(S.spotTries === 1 ? '⭐ Great choice! +10' : '⭐ +5');
      this.audio.say('spot_good', 'react');
    } else {
      ring.userData.tried = true; ring.material.color.set('#ff8a6a'); ring.material.opacity = 0.35;
      this.audio.sfx('bad'); this.audio.say(which === 'stream' ? 'spot_stream' : 'spot_tree', 'react');
      if (which === 'tree') this.player.faceTo(P.spotB.x + 0.8, height(P.spotB.x, P.spotB.z) + 6, P.spotB.z - 0.6, 2.5);
    }
  }
  gotFuel(kind) {
    const S = this.S;
    S[kind]++;
    this.audio.sfx('pickup'); this.addStars(2);
    this.ui.toast(kind === 'tinder' ? `🌾 Tinder ${S.tinder}/3` : `🥢 Kindling ${S.kindling}/5`);
    if (!S.flags['first_' + kind]) { S.flags['first_' + kind] = true; this.audio.say(kind, 'story'); }
  }
  onLogChopped() {
    const S = this.S;
    if (S.logs < 3) S.logs++; else S.extraLogs++;
    this.world.camp.pile.visible = true;
  }
  async doChop(n) { await MG.chop(this, n); if (this.S.logs >= 3 && !this.S.flags.chopDone) { this.S.flags.chopDone = true; this.say('chop_done'); } }
  async doFish() { await MG.fish(this); }
  async doFire() {
    const ok = await MG.lightFire(this);
    if (ok) { this.S.flags.fireLit = true; this.audio.say('fire_lit', 'react'); }
    else { const fp = this.world.camp.fire; fp.tinder.visible = fp.kindling.visible = fp.logs.visible = false; this.world.fx.fire.target = 0; }
  }
  async fillKettle() {
    this.lock(true);
    this.player.faceTo(streamX(P.waterPt.z), -0.5, P.waterPt.z, 4);
    this.audio.sfx('bubble'); this.world.fx.burst(streamX(P.waterPt.z) + 2, -0.5, P.waterPt.z, '#cfe6ff', 12, 0.8, 4, 0.8);
    await wait(1500); this.lock(false);
    this.S.flags.kettleFull = true; this.ui.toast('🫖 The kettle is full!');
    this.addStars(5); this.audio.say('water_done', 'react');
  }
  hangKettle() {
    const fp = this.world.camp.fire;
    fp.tripod.visible = fp.kettle.visible = true;
    this.S.flags.kettleHung = true; this.audio.sfx('knock'); this.addStars(3);
    this.audio.say('kettle_hung', 'react');
  }
  async doCook() {
    const opts = this.rawFood().map(k => ({ label: FOOD[k].name, icon: FOOD[k].emoji, value: k, sub: `×${this.S.inv[k]}` }));
    if (!this.S.flags.cookIntro) { this.S.flags.cookIntro = true; this.audio.say('cook_intro', 'soon'); }
    const k = await this.ui.choose('What do you want to cook?', opts);
    if (!k) return;
    this.S.inv[k]--;
    const r = await MG.cook(this, k);
    const gain = r === 'good' ? FOOD[k].cooked : Math.round(FOOD[k].cooked * 0.4);
    this.S.hunger = Math.min(100, this.S.hunger + gain);
    this.audio.sfx('crunch');
    this.ui.toast(`${FOOD[k].emoji} ${r === 'good' ? 'Yum!' : 'Crunchy…'} +${gain} food`);
    if (r === 'good') this.addStars(8);
    if (this.S.chapter === 'dinner') this.S.flags.dinner = true;
    if (this.S.chapter === 'morning') this.S.flags.breakfast = true;
  }
  async doMarsh() {
    this.audio.say('marsh', 'soon');
    const r = await MG.cook(this, 'marshmallow');
    this.S.inv.marshmallows = 0;
    this.S.hunger = Math.min(100, this.S.hunger + (r === 'good' ? 8 : 4));
    this.ui.toast(r === 'good' ? '🍡 Perfect golden marshmallows!' : '🍡 A bit burnt… still sweet!');
    if (r === 'good') this.addStars(8);
    this.S.flags.marsh = true;
    await wait(1200);
    this.audio.sfx('sip'); this.S.hunger = Math.min(100, this.S.hunger + 10);
    this.say('cocoa'); this.ui.toast('☕ Hot chocolate! +10 food');
  }
  async doStars() { const ok = await MG.stargaze(this); if (ok) this.S.flags.stars = true; }
  async fireOut() {
    this.lock(true);
    this.player.faceTo(P.fire.x, CAMP_Y + 0.2, P.fire.z, 4);
    this.audio.sfx('pour'); await wait(500); this.audio.sfx('hiss');
    const fx = this.world.fx;
    for (let i = 0; i < 6; i++) setTimeout(() => fx.burst(P.fire.x, CAMP_Y + 0.4, P.fire.z, '#d8dde2', 6, 0.7, 7, 1.6), i * 250);
    fx.fire.target = 0;
    await wait(2000);
    const fp = this.world.camp.fire; fp.kettle.visible = fp.tripod.visible = false;
    this.S.flags.fireOut = true; this.addStars(5); this.lock(false);
  }
  async packTent() {
    this.lock(true);
    const C = this.world.camp;
    this.audio.sfx('zip');
    const g = [C.t1.group, C.t2.group, C.t3.group].find(x => x.visible);
    for (let i = 0; i <= 20; i++) { g.scale.set(1, 1 - i / 20, 1); await wait(40); }
    g.visible = false; C.tentCol.on = false;
    this.world.fx.burst(P.tent.x, CAMP_Y + 0.5, P.tent.z, '#ffe08a', 16, 1.2, 5, 0.8);
    this.S.flags.packed = true; this.addStars(10); this.lock(false);
  }
  eat(k) {
    const S = this.S, f = FOOD[k];
    if (!S.inv[k]) return false;
    if (f.raw) { this.audio.say('raw', 'react'); this.ui.toast(f.note === 'toast at night' ? '🍡 Toast these on the campfire at night!' : '🔥 Cook it on the campfire first!'); return false; }
    S.inv[k]--; S.hunger = Math.min(100, S.hunger + f.eat);
    this.audio.sfx('crunch'); this.ui.toast(`${f.emoji} Yum! +${f.eat} food`);
    if (S.chapter === 'morning') S.flags.breakfast = true;
    return true;
  }
  async buyUpgrade(id) {
    const S = this.S, u = UPGRADES.find(x => x.id === id);
    if (S.stars < u.cost) { this.audio.say('need_stars', 'react'); this.ui.toast(`You need ⭐ ${u.cost}. You have ⭐ ${S.stars}.`); return; }
    const tries = await this.ui.question(this.nextQ());
    S.stars -= u.cost; this.ui.stars(S.stars, true);
    this.build(id);
    setTimeout(() => this.audio.say(id === 'tent2' ? 'up_tent2' : id === 'tent3' ? 'up_tent3' : pick(['up1', 'up2']), 'react'), 300);
    if (tries === 1) this.addStars(2);
  }
  build(id) {
    const S = this.S, C = this.world.camp, up = C.up;
    S.upgrades.add(id);
    const show = o => { o.visible = true; };
    let at = new THREE.Vector3(P.tent.x, CAMP_Y + 1, P.tent.z);
    if (id === 'lantern') { show(up.lantern); at = up.lantern.position.clone(); }
    if (id === 'bench') { show(up.bench); at = up.bench.position.clone(); }
    if (id === 'bunting') { show(up.posts); show(up.bunting); at.set(-2, 2.5, -8); }
    if (id === 'lights') { show(up.posts); show(up.lights); at.set(6, 2.5, 0); }
    if (id === 'chairs') { show(up.chairs); at.set(P.fire.x, 0.8, P.fire.z); }
    if (id === 'hammock') { show(up.hammock); at.set(-8.5, 1.5, -8); }
    if (id === 'tent2' || id === 'tent3') {
      if (!S.flags.packed) {
        C.t1.group.visible = false; C.t2.group.visible = id === 'tent2'; C.t3.group.visible = id === 'tent3';
        C.tentCol.r = id === 'tent2' ? 1.9 : 2.6;
      }
    }
    this.audio.sfx('build');
    for (let i = 0; i < 3; i++) setTimeout(() => this.world.fx.burst(at.x, at.y, at.z, ['#ffe08a', '#ff9ecf', '#9fe0ff'][i], 14, 1.6, 6, 1.0), i * 180);
    this.ui.toast(`🏕️ ${UPGRADES.find(x => x.id === id).name} built!`);
  }
  async quiz() {
    const tries = await this.ui.question(this.nextQ());
    const n = tries === 1 ? 10 : 5;
    this.addStars(n); this.ui.toast(`❓ Quiz +${n} ⭐`);
  }

  // ---------- foraging ----------
  spawnForage() {
    const R = rng(77);
    const counts = { blackberry: 6, blueberry: 6, hazelnut: 5, mushroom: 5, toadstool: 4, pinecone: 5, acorn: 5, feather: 4, deathcap: 3, nightshade: 4, yew: 3, foxglove: 3 };
    const scale = { blackberry: 1.1, blueberry: 1.4, hazelnut: 2, mushroom: 2, toadstool: 1.8, pinecone: 2, acorn: 2.2, feather: 2.2, deathcap: 1.9, nightshade: 1.2, yew: 1.3, foxglove: 1.5 };
    const col = this.world.col;
    const spot = (nearPath) => {
      for (let k = 0; k < 200; k++) {
        let x, z;
        if (nearPath) {
          const pth = PATHS[1 + Math.floor(R() * 3)], i = Math.floor(R() * (pth.length - 1)), t = R();
          const [ax, az] = pth[i], [bx, bz] = pth[i + 1];
          const a = R() * 6.28, d = 1.6 + R() * 3.5;
          x = ax + (bx - ax) * t + Math.cos(a) * d; z = az + (bz - az) * t + Math.sin(a) * d;
        } else { const a = R() * 6.28, d = 20 + R() * 62; x = Math.cos(a) * d; z = Math.sin(a) * d; }
        const r = Math.hypot(x, z);
        if (r < 17 || r > 82) continue;
        if (streamS(x, z) < streamW(z) + 1.4) continue;
        if (col.blocked(x, z, 0.9)) continue;
        return [x, z];
      }
      return [30, 30];
    };
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
    this.poisonIts = [];
    for (const [type, n] of Object.entries(counts)) {
      const im = new THREE.InstancedMesh(M.ITEM[type](), M.MAT.flat, n);
      for (let i = 0; i < n; i++) {
        const [x, z] = spot(i % 2 === 0);
        const y = height(x, z);
        _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.28);
        _s.setScalar(scale[type]);
        im.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s));
        const it = this.addIt({ x, z, y: y + 0.35, r: 2.3, pick: 56, label: this.forageLabel(type), icon: CHECK[type] ? '🔍' : '🧺', glow: '#ffe08a', glowSize: 8,
          on: () => this.S.chapter !== 'sleep', use: () => this.collect(type, im, i, it) });
        it.type = type;
        Object.defineProperty(it, 'label', { get: () => this.forageLabel(type) });
        if (POISON.has(type)) this.poisonIts.push(it);
      }
      im.computeBoundingSphere(); this.scene.add(im);
    }
  }
  forageLabel(type) {
    if (POISON.has(type) || type === 'blackberry' || type === 'blueberry') return this.S.known[type] && !POISON.has(type) ? 'Pick berries' : 'Look closely';
    return { hazelnut: 'Pick up nuts', mushroom: 'Pick mushrooms', pinecone: 'Collect it', acorn: 'Collect it', feather: 'Collect it' }[type];
  }
  poisonLine(type) { return type === 'toadstool' ? 'f_toadstool' : 'p_' + type; }
  async collect(type, im, i, it) {
    const S = this.S, poison = POISON.has(type), emo = this.NATURE.find(x => x.id === type).emoji, name = this.natureName(type);
    if (CHECK[type] && !S.known[type]) {
      // first time you meet each kind of berry, nut or mushroom: is it safe to eat?
      const ans = await this.ui.choose('🤔 Is it safe to eat?', [{ label: 'Safe to eat', icon: '😋', value: 'eat' }, { label: 'Poisonous!', icon: '☠️', value: 'leave' }], `${emo} ${CHECK[type]}`);
      if (!ans || it.dead) return;
      S.known[type] = true;
      if (poison) {
        it.dead = true; this.found(type);
        if (ans === 'leave') {
          S.poisonSpotted++;
          this.audio.sfx('good'); this.addStars(6); this.addCoins(1);
          this.ui.toast(`☠️ Right! ${name}: poisonous! +6 ⭐ +1 🪙`);
          this.audio.say(this.poisonLine(type), 'react');
        } else this.getSick(type);
        return;
      }
      if (ans === 'leave') { this.audio.say('p_safe', 'react'); this.ui.toast(`✅ ${name}: these are safe to eat`); }
      else this.audio.sfx('good');
    } else if (poison) {
      it.dead = true; this.found(type); S.poisonSpotted++;
      this.audio.sfx('bad'); this.addStars(1);
      this.ui.toast(`☠️ ${name}: poisonous! Leave it. +1 ⭐`);
      return;
    }
    it.dead = true;
    const first = this.found(type);
    im.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); im.instanceMatrix.needsUpdate = true;
    this.audio.sfx('pickup');
    if (FOOD[type]) S.inv[type] = (S.inv[type] || 0) + 1;
    this.world.fx.burst(it.x, it.y, it.z, '#ffe08a', 8, 1, 4, 0.6);
    const n = first ? 5 : 2; this.addStars(n);
    this.ui.toast(`${emo} ${name} ${FOOD[type] ? '→ 🎒' : ''} +${n} ⭐`);
    if (first) this.say('f_' + type);
  }
  getSick(type) {
    const S = this.S;
    S.sick = 30; S.hunger = Math.max(0, S.hunger - 15);
    this.audio.sfx('yuck'); setTimeout(() => this.audio.sfx('tummy'), 600);
    this.ui.toast(`🤢 Yuck! ${this.natureName(type)}: poisonous! −15 food`);
    const line = this.poisonLine(type);
    this.audio.say('p_sick', 'react').then(ok => { if (ok) this.audio.say(line, 'soon'); });
  }

  // ---------- rare treasures near the edge of the map ----------
  spawnRare() {
    const R = rng(909), col = this.world.col;
    RARE.forEach((type, k) => {
      let x = 60, z = 60;
      for (let t = 0; t < 300; t++) {
        const a = (k / RARE.length) * Math.PI * 2 + 0.4 + (R() - 0.5) * 0.7, d = 73 + R() * 10;
        x = Math.cos(a) * d; z = Math.sin(a) * d;
        if (streamS(x, z) < streamW(z) + 2 || col.blocked(x, z, 1.2)) continue;
        break;
      }
      const y = height(x, z);
      const m = M.mesh(M.ITEM[type]()); m.scale.setScalar(2.2); m.rotation.y = R() * 6.28;
      m.position.set(x, y, z); this.scene.add(m);
      const it = this.addIt({ x, z, y: y + 0.4, r: 2.4, pick: 60, label: 'Rare treasure!', icon: '✨', glow: '#d9a8ff', glowSize: 10,
        on: () => this.S.chapter !== 'sleep', use: () => this.collectRare(type, m, it) });
    });
  }
  collectRare(type, m, it) {
    const S = this.S;
    it.dead = true; m.visible = false; this.found(type); S.rareFound++;
    this.audio.sfx('treasure'); this.addCoins(3); this.addStars(8);
    for (let i = 0; i < 3; i++) setTimeout(() => this.world.fx.burst(it.x, it.y, it.z, ['#d9a8ff', '#ffe08a', '#9fe0ff'][i], 12, 1.4, 6, 0.9), i * 160);
    this.ui.toast(`${this.NATURE.find(x => x.id === type).emoji} ${this.natureName(type)}! Rare treasure! +3 🪙 +8 ⭐`);
    this.audio.say('r_' + type, 'react');
  }

  // ---------- Bigfoot ----------
  spawnBigfoot() {
    const m = M.bigfoot(); m.group.visible = false; this.scene.add(m.group);
    const B = this.bf = { m, state: 'off', x: 0, z: -60, yaw: 0, t: 0, ph: 0, wait: 0, dx: 0, dz: 1, stepD: 0, left: false, rustle: 6, spotted: false, script: null };
    B.it = this.addIt({ x: 0, z: -60, y: -50, r: 40, range: 50, pick: 80, label: 'Bigfoot!', icon: '👣',
      on: () => (B.state === 'lurk' || B.state === 'leave') && !B.spotted && !B.script, use: () => this.spotBigfoot() });
    const N = 48, im = new THREE.InstancedMesh(M.footprint(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), N);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < N; i++) im.setMatrixAt(i, zero);
    im.frustumCulled = false; im.renderOrder = 2; this.scene.add(im);
    this.prints = { im, slots: [] };
    for (let i = 0; i < N; i++) {
      const sl = { i, on: false, used: false, t: 0 };
      sl.it = this.addIt({ x: 0, z: 0, y: -50, r: 2.4, pick: 55, label: 'Photo of the footprint', icon: '📷', glow: '#f6e2b0', glowSize: 5,
        on: () => sl.on && this.S.chapter !== 'sleep', use: () => this.collectPrint(sl) });
      this.prints.slots.push(sl);
    }
  }
  placePrint(x, z, yaw, left) {
    if (streamS(x, z) < streamW(z) + 0.6 || Math.hypot(x, z) > 88) return;
    const PR = this.prints, sl = PR.slots.find(q => !q.used) || PR.slots.find(q => !q.on) || PR.slots.reduce((a, b) => (a.t < b.t ? a : b));
    const y = groundY(x, z), e = 0.35, up = new THREE.Vector3(0, 1, 0);
    const n = new THREE.Vector3(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(up, n).multiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
    PR.im.setMatrixAt(sl.i, new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.07, z), q, new THREE.Vector3(left ? -1 : 1, 1, 1)));
    PR.im.instanceMatrix.needsUpdate = true;
    sl.on = true; sl.used = true; sl.t = this.t; sl.it.x = x; sl.it.z = z; sl.it.y = y + 0.25; sl.it.dead = false;
    this.world.fx.moveGlow(sl.it.glow, x, y + 0.22, z);
  }
  trail(x0, z0, dir, n) {
    for (let j = 0; j < n; j++) {
      const sd = j % 2 ? 0.22 : -0.22;
      this.placePrint(x0 + Math.sin(dir) * j * 1.3 + Math.cos(dir) * sd, z0 + Math.cos(dir) * j * 1.3 - Math.sin(dir) * sd, dir, j % 2 === 1);
    }
  }
  placeTrails() {
    // a few old trails out in the forest, waiting to be found
    const R = rng(4242), col = this.world.col, made = [];
    for (let k = 0; k < 200 && made.length < 3; k++) {
      const a = R() * Math.PI * 2, d = 26 + R() * 42, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (streamS(x, z) < streamW(z) + 3 || col.blocked(x, z, 1) || made.some(([mx, mz]) => Math.hypot(mx - x, mz - z) < 22)) continue;
      made.push([x, z]);
      this.trail(x, z, Math.atan2(x, z) + (R() - 0.5) * 1.6, 6);
    }
  }
  collectPrint(sl) {
    const S = this.S;
    sl.on = false; sl.it.dead = true;
    S.prints++;
    this.audio.sfx('click'); this.flash(); this.addCoins(1);
    this.world.fx.burst(sl.it.x, sl.it.y, sl.it.z, '#ffd56a', 10, 1, 4, 0.7);
    this.ui.toast(`📷 Bigfoot footprint! +1 🪙`);
    if (!S.flags.bfPrint) { S.flags.bfPrint = true; this.audio.say('bf_print', 'react'); }
  }
  bfLurk(forward) {
    const B = this.bf, p = this.player.pos, col = this.world.col;
    const base = Math.atan2(-Math.sin(this.player.yaw), -Math.cos(this.player.yaw));
    let fall = null;
    for (let k = 0; k < 90; k++) {
      const a = forward ? base + rand(-0.5, 0.5) : rand(0, Math.PI * 2), d = rand(16, 26);
      const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d, r = Math.hypot(x, z);
      if (r > 80 || r < 14 || streamS(x, z) < streamW(z) + 2 || col.blocked(x, z, 1.1)) continue;
      if (col.blocked(x, z, 3.2)) { fall = [x, z]; break; }   // a tree trunk close by to hide behind
      if (!fall) fall = [x, z];
    }
    if (!fall) return false;
    [B.x, B.z] = fall; B.yaw = Math.atan2(p.x - B.x, p.z - B.z);
    B.state = 'lurk'; B.t = 0; B.spotted = false; B.nagged = false; B.rustle = rand(3, 6);
    return true;
  }
  bfLeave() {
    const B = this.bf, p = this.player.pos;
    let dx = B.x - p.x, dz = B.z - p.z; const d = Math.hypot(dx, dz) || 1, r = Math.hypot(B.x, B.z) || 1, o = r > 70 ? -0.7 : 0.6;
    dx = dx / d + (B.x / r) * o; dz = dz / d + (B.z / r) * o;
    const l = Math.hypot(dx, dz) || 1; B.dx = dx / l; B.dz = dz / l; B.yaw = Math.atan2(B.dx, B.dz);
    B.state = 'leave'; B.t = 0; B.stepD = 1.2;
    if (d < 60) this.audio.sfx('bfcall', { pan: this.panTo(B.x, B.z) });
  }
  spotBigfoot() {
    const B = this.bf, S = this.S, p = this.player.pos;
    if (B.spotted) return;
    B.spotted = true; S.bfSeen++;
    this.audio.sfx('click'); this.flash();
    if (this.found('bigfoot')) { this.addStars(20); this.addCoins(3); this.ui.toast('👣 You spotted Bigfoot! +20 ⭐ +3 🪙'); this.audio.say('bf_spot', 'react'); }
    else { this.addCoins(2); this.ui.toast('👣 Bigfoot again! +2 🪙'); }
    if (B.state === 'lurk') { B.state = 'startle'; B.t = 0; B.yaw = Math.atan2(p.x - B.x, p.z - B.z); }
  }
  updateBigfoot(dt) {
    const B = this.bf, S = this.S, f = S.flags, p = this.player.pos, h = this.clock, m = B.m;
    const evening = h >= 19.7 && h < 23.3 && (S.chapter === 'dinner' || S.chapter === 'night');
    if (!f.bfIntro && evening && f.fireLit && !this.locked && !this.paused && !this.acting && !this.audio.busy() && this.bfLurk(true)) {
      f.bfIntro = true; this.placeTrails();
      this.audio.sfx('knock3', { pan: this.panTo(B.x, B.z) });
      setTimeout(() => this.audio.say('bf_hear', 'soon'), 1300);
    }
    let moving = false;
    if (B.script) {
      const sc = B.script; sc.t += dt;
      const k = clamp(sc.t / sc.dur, 0, 1), nx = lerp(sc.ax, sc.bx, k), nz = lerp(sc.az, sc.bz, k);
      B.stepD += Math.hypot(nx - B.x, nz - B.z); B.x = nx; B.z = nz; B.yaw = Math.atan2(sc.bx - sc.ax, sc.bz - sc.az); moving = true;
      if (B.stepD > 1.3) { B.stepD = 0; B.left = !B.left; const sd = B.left ? 0.22 : -0.22; this.placePrint(B.x + Math.cos(B.yaw) * sd, B.z - Math.sin(B.yaw) * sd, B.yaw, B.left); }
      if (k >= 1) { B.script = null; B.state = 'off'; }
    } else if (!evening || !f.bfIntro) {
      B.state = 'off';
    } else {
      const dp = Math.hypot(p.x - B.x, p.z - B.z);
      if (B.state === 'off') { B.state = 'wait'; B.wait = 10; }
      if (B.state === 'wait') { if ((B.wait -= dt) < 0 && !this.locked && !this.bfLurk(false)) B.wait = 3; }
      else if (B.state === 'lurk') {
        B.t += dt;
        let dd = Math.atan2(p.x - B.x, p.z - B.z) - B.yaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); B.yaw += dd * Math.min(1, dt * 1.5);
        if ((B.rustle -= dt) < 0) { B.rustle = rand(8, 13); if (dp < 45 && !this.locked) this.audio.sfx(Math.random() < 0.3 ? 'knock3' : 'rustle', { pan: this.panTo(B.x, B.z), vol: 0.2 }); }
        if (dp < 10) {
          this.bfLeave();
          if (!S.found.bigfoot && !f.bfMiss) setTimeout(() => { if (!this.bf.spotted && !f.bfMiss && !this.audio.busy()) { f.bfMiss = true; this.audio.say('bf_miss', 'minor'); } }, 2500);
        } else if (B.t > 110) this.bfLeave();
        else if (B.t > 45 && !B.nagged && !this.locked) { B.nagged = true; this.ui.toast('👀 Something big is watching you from the trees…'); }
      } else if (B.state === 'startle') { B.t += dt; if (B.t > 1.1) this.bfLeave(); }
      else if (B.state === 'leave') {
        B.t += dt; moving = true;
        const sp = 2.6 * dt; B.x += B.dx * sp; B.z += B.dz * sp; B.stepD += sp;
        if (B.stepD > 1.3) {
          B.stepD = 0; B.left = !B.left; const sd = B.left ? 0.22 : -0.22;
          this.placePrint(B.x + B.dz * sd, B.z - B.dx * sd, B.yaw, B.left);
          if (dp < 30) this.audio.sfx('thud', { pan: this.panTo(B.x, B.z), vol: 0.3 * (1 - dp / 30) });
        }
        const ax = B.x + B.dx * 2.5, az = B.z + B.dz * 2.5;
        if (streamS(ax, az) < streamW(az) + 1.2 || Math.hypot(ax, az) > 86) {
          const sx = B.dz, sz = -B.dx, flip = streamS(B.x + sx * 3, B.z + sz * 3) < streamS(B.x - sx * 3, B.z - sz * 3) || Math.hypot(B.x + sx * 3, B.z + sz * 3) > 86;
          B.dx = flip ? -sx : sx; B.dz = flip ? -sz : sz; B.yaw = Math.atan2(B.dx, B.dz);
        }
        if (B.t > 9) { B.state = 'wait'; B.wait = rand(35, 55); }
      }
    }
    const vis = !!B.script || B.state === 'lurk' || B.state === 'startle' || B.state === 'leave';
    m.group.visible = vis;
    if (!vis) { B.it.y = -50; return; }
    const gy = groundY(B.x, B.z);
    if (moving) {
      B.ph += dt * 5.2; const s1 = Math.sin(B.ph);
      m.legL.rotation.x = s1 * 0.55; m.legR.rotation.x = -s1 * 0.55; m.armL.rotation.x = -s1 * 0.45; m.armR.rotation.x = s1 * 0.45;
      m.group.position.set(B.x, gy + Math.abs(Math.cos(B.ph)) * 0.06, B.z);
    } else {
      B.ph += dt; const s1 = Math.sin(B.ph * 0.8);
      m.legL.rotation.x = m.legR.rotation.x = 0; m.armL.rotation.x = s1 * 0.06; m.armR.rotation.x = -s1 * 0.06;
      m.group.position.set(B.x, gy, B.z);
    }
    m.group.rotation.y = B.yaw; m.group.rotation.z = moving ? 0 : Math.sin(B.ph * 0.5) * 0.03;
    B.it.x = B.x; B.it.z = B.z; B.it.y = gy + 1.6;
  }

  // ---------- animals ----------
  spawnFauna() {
    const defs = [
      { kind: 'deer', make: M.deer, home: P.glade, rad: 7, speed: 0.9, flee: 7, fleeSpeed: 5, when: h => h < 20.2 || h > 29.4 },
      { kind: 'deer', make: M.deer, home: { x: 46, z: -33 }, rad: 5, speed: 0.8, flee: 7, fleeSpeed: 5, when: h => h < 19.8 || h > 29.6 },
      { kind: 'rabbit', make: M.rabbit, home: { x: 24, z: 23 }, rad: 6, speed: 0.9, flee: 4, fleeSpeed: 4.5, hop: true, when: h => h < 20.6 || h > 29.3 },
      { kind: 'rabbit', make: M.rabbit, home: { x: 33, z: -18 }, rad: 6, speed: 0.9, flee: 4, fleeSpeed: 4.5, hop: true, when: h => h < 20.6 || h > 29.3 },
      { kind: 'squirrel', make: M.squirrel, home: { x: -3, z: -29 }, rad: 5, speed: 1.4, flee: 4, fleeSpeed: 5, hop: true, when: h => h < 19.9 || h > 29.6 },
      { kind: 'squirrel', make: M.squirrel, home: { x: 40, z: 12 }, rad: 5, speed: 1.4, flee: 4, fleeSpeed: 5, hop: true, when: h => h < 19.9 || h > 29.6 },
      { kind: 'fox', make: M.fox, home: { x: 15, z: -15 }, rad: 8, speed: 0.9, flee: 6, fleeSpeed: 4, when: h => h > 19.6 && h < 30.6 },
    ];
    this.critters = defs.map(d => {
      const m = d.make(); this.scene.add(m.group);
      const c = Object.assign({}, d, { g: m.group, head: m.head, x: d.home.x + rand(-2, 2), z: d.home.z + rand(-2, 2), state: 'idle', timer: rand(1, 4), tx: 0, tz: 0, yaw: rand(0, 6), hidden: 0, ph: rand(0, 6) });
      c.it = this.addIt({ x: c.x, z: c.z, y: 1, r: 30, range: 34, pick: 70, label: 'Look!', icon: '📷', on: () => c.g.visible && c.state !== 'gone', use: () => this.spot(c) });
      return c;
    });
    // the owl
    const o = M.owl();
    const ob = height(P.owlTree.x, P.owlTree.z);
    o.group.position.set(P.owlTree.x + 0.9, ob + 3.35, P.owlTree.z + 0.35);
    o.group.rotation.y = Math.atan2(-o.group.position.x, -o.group.position.z);
    const branch = M.mesh(M.rod([P.owlTree.x, ob + 3.0, P.owlTree.z], [P.owlTree.x + 1.6, ob + 3.5, P.owlTree.z + 0.6], 0.08, '#5a3d26'));
    this.scene.add(o.group, branch);
    this.owl = o;
    this.addIt({ x: o.group.position.x, z: o.group.position.z, y: o.group.position.y + 0.4, r: 16, range: 22, pick: 90, label: 'Look! An owl!', icon: '🦉',
      on: () => o.group.visible && !this.S.flags.owl && this.S.flags.owlHeard, use: () => this.spotOwl() });
  }
  spot(c) {
    this.audio.sfx('click');
    const fl = document.getElementById('flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    if (this.found(c.kind)) { this.say('a_' + c.kind); this.addStars(10); this.ui.toast(`📷 ${this.natureName(c.kind)}! +10 ⭐`); }
    else this.ui.toast(`📷 ${this.natureName(c.kind)}`);
  }
  spotOwl() {
    this.S.flags.owl = true; this.found('owl');
    this.audio.sfx('click'); this.addStars(15); this.ui.toast('🦉 You found the owl! +15 ⭐');
    const fl = document.getElementById('flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    this.audio.say('owl_found', 'react');
  }
  updateFauna(dt) {
    const p = this.player.pos, h = this.clock;
    for (const c of this.critters) {
      const vis = c.when(h) && c.state !== 'gone';
      if (c.state === 'gone' && (c.hidden -= dt) < 0) { c.state = 'idle'; c.x = c.home.x; c.z = c.home.z; }
      c.g.visible = vis && !c.script ? true : !!c.script;
      if (!c.g.visible) continue;
      const dp = Math.hypot(p.x - c.x, p.z - c.z);
      if (dp > 70 && !c.script) continue;
      let mv = 0;
      if (c.script) {
        const s = c.script; s.t += dt;
        const k = clamp(s.t / s.dur, 0, 1);
        c.x = lerp(s.ax, s.bx, k); c.z = lerp(s.az, s.bz, k); c.yaw = Math.atan2(s.bx - s.ax, s.bz - s.az); mv = 1;
      } else if (c.state !== 'flee' && dp < c.flee && !this.locked) { c.state = 'flee'; c.timer = 3.5; }
      if (!c.script) {
        if (c.state === 'flee') {
          const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz) || 1;
          c.yaw = Math.atan2(dx, dz); c.x += (dx / d) * c.fleeSpeed * dt; c.z += (dz / d) * c.fleeSpeed * dt; mv = 2;
          if ((c.timer -= dt) < 0) { c.state = 'gone'; c.hidden = 12; c.g.visible = false; }
        } else if (c.state === 'idle') {
          if ((c.timer -= dt) < 0) { c.state = 'walk'; const a = rand(0, 6.28), r = rand(0, c.rad); c.tx = c.home.x + Math.cos(a) * r; c.tz = c.home.z + Math.sin(a) * r; }
        } else if (c.state === 'walk') {
          const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
          if (d < 0.3) { c.state = 'idle'; c.timer = rand(2, 6); }
          else { const ty = Math.atan2(dx, dz); let dd = ty - c.yaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); c.yaw += dd * Math.min(1, dt * 4); c.x += Math.sin(c.yaw) * c.speed * dt; c.z += Math.cos(c.yaw) * c.speed * dt; mv = 1; }
        }
        if (streamS(c.x, c.z) < streamW(c.z) + 0.5) { c.state = 'idle'; c.timer = 1; c.x = c.home.x; c.z = c.home.z; }
      }
      c.ph += dt * (mv === 2 ? 14 : 8);
      const hop = c.hop && mv ? Math.abs(Math.sin(c.ph)) * (c.kind === 'rabbit' ? 0.18 : 0.1) : 0;
      c.g.position.set(c.x, groundY(c.x, c.z) + hop + (c.kind === 'deer' && mv ? Math.abs(Math.sin(c.ph)) * 0.04 : 0), c.z);
      c.g.rotation.y = c.yaw;
      if (c.head) c.head.rotation.x = c.state === 'idle' ? 0.9 + Math.sin(this.t * 0.7 + c.ph) * 0.15 : 0;
      c.it.x = c.x; c.it.z = c.z; c.it.y = c.g.position.y + 0.6;
    }
    // owl only at night
    const night = h > 20.4 && h < 29.6;
    this.owl.group.visible = night;
    this.owl.glow.material.opacity = night ? 0.8 : 0;
    if (night) this.owl.group.rotation.z = Math.sin(this.t * 0.6) * 0.05;
  }

  // ---------- story ----------
  async run(skip) {
    let i = 0;
    if (skip && CHAPTERS.includes(skip)) {
      i = CHAPTERS.indexOf(skip);
      for (let k = 0; k < i; k++) this.complete(CHAPTERS[k]);
      if (i >= CHAPTERS.indexOf('dusk')) this.player.place(P.fire.x + 4, P.fire.z + 3, Math.atan2(4, 3), -0.1);
      this.player.pos.y = groundY(this.player.pos.x, this.player.pos.z);
    }
    for (; i < CHAPTERS.length; i++) { this.S.chapter = CHAPTERS[i]; await this['ch_' + CHAPTERS[i]](); this.complete(CHAPTERS[i]); }
    this.mode = 'end'; this.ui.hud(false); this.ui.end();
  }
  complete(ch) {
    const S = this.S, f = S.flags, C = this.world.camp, fp = C.fire;
    if (ch === 'arrive') { f.spot = true; this.rings.forEach(r => (r.visible = false)); }
    if (ch === 'pitch') {
      const t1 = C.t1; [t1.sheet, t1.poles, t1.fabric, ...t1.ropes, t1.inside].forEach(m => (m.visible = true));
      t1.pegs.forEach(p => { p.visible = true; p.position.y = 0.01; p.userData.hits = 3; });
      f.tentDone = true; C.tentCol.on = true; C.blanket.visible = true; S.step = '';
      this.its.filter(it => it.tag === 'debris').forEach(it => { it.dead = true; it.mesh.visible = false; });
    }
    if (ch === 'wood') {
      f.woodTask = true; S.tinder = 3; S.kindling = 5; S.logs = Math.max(3, S.logs); C.pile.visible = true; f.chopDone = true;
      this.its.filter(it => it.tag === 'fuel').forEach(it => { it.dead = true; it.mesh.visible = false; });
    }
    if (ch === 'dusk') { if (this.cap < 20.3) this.phase(20.3, 6); f.torch = true; f.fireLit = true; fp.tinder.visible = fp.kindling.visible = fp.logs.visible = true; this.world.fx.fire.target = 1; this.world.fx.fire.level = 1; if (this.clock < 19.6) this.clock = 19.6; }
    if (ch === 'dinner') { f.waterTask = f.kettleFull = f.kettleHung = f.dinner = true; fp.tripod.visible = fp.kettle.visible = true; if (this.clock < 20.4) this.clock = 20.4; }
    if (ch === 'night') { f.marsh = f.stars = f.owl = f.owlHeard = f.fireOut = f.bed = true; this.world.fx.fire.target = 0; this.world.fx.fire.level = 0; fp.tripod.visible = fp.kettle.visible = false; if (this.clock < 22.4) this.clock = 22.4; }
    if (ch === 'sleep') { f.slept = true; if (this.clock < 29.5) this.clock = 29.5; }
  }
  async ch_arrive() {
    const S = this.S;
    this.phase(19.0, 13);
    this.setObj('Listen to your guide', null);
    await wait(1200);
    await this.say('intro');
    this.showHint();
    const wp = { x: 15, z: 6 };
    this.setObj('Walk to the glowing light', wp);
    this.say('move');
    await this.until(() => Math.hypot(this.player.pos.x - wp.x, this.player.pos.z - wp.z) < 4 || Math.hypot(this.player.pos.x, this.player.pos.z) < 12);
    S.step = 'spot';
    this.rings.forEach(r => (r.visible = true));
    this.setObj('Choose a campsite: tap a glowing circle', () => this.nearestRing());
    this.say('spot_q');
    await this.until(() => S.flags.spot);
    this.rings.forEach(r => (r.visible = false));
    await this.until(() => !this.audio.busy());
  }
  nearestRing() {
    const p = this.player.pos; let best = null, bd = 1e9;
    [P.spotA, P.spotB, P.tent].forEach((s, i) => { if (this.rings[i].userData.tried) return; const d = Math.hypot(p.x - s.x, p.z - s.z); if (d < bd) { bd = d; best = s; } });
    return best;
  }
  nearestIt(filter) {
    const p = this.player.pos; let best = null, bd = 1e9;
    for (const it of this.its) if (it._act && filter(it)) { const d = Math.hypot(p.x - it.x, p.z - it.z); if (d < bd) { bd = d; best = it; } }
    return best;
  }
  async ch_pitch() {
    const S = this.S, C = this.world.camp;
    S.step = 'clear';
    this.setObj(() => `Clear the ground (${5 - S.debris}/5)`, () => this.nearestIt(it => it.tag === 'debris'));
    this.audio.say('clear', 'step');
    await this.until(() => S.debris <= 0);
    this.addStars(5);
    S.step = 'sheet'; this.setObj('Lay the groundsheet: tap the tent spot', P.tent); this.audio.say('sheet', 'step');
    await this.until(() => S.flags.sheet);
    S.step = 'poles'; this.setObj('Put in the tent poles', P.tent); this.audio.say('poles', 'step');
    await this.until(() => S.flags.poles);
    C.t1.pegs.forEach(p => (p.visible = true));
    S.step = 'pegs'; this.setObj(() => `Hammer in the tent pegs (${S.pegs}/4)`, () => this.nearestIt(it => it.label === 'Hammer the peg')); this.audio.say('pegs', 'step');
    await this.until(() => S.pegs >= 4);
    S.step = 'ropes'; this.setObj(() => `Pull the guy ropes tight (${S.ropes}/2)`, () => this.nearestIt(it => it.label === 'Pull the rope tight')); this.audio.say('ropes', 'step');
    await this.until(() => S.ropes >= 2);
    S.step = 'inside'; this.setObj('Make the tent cosy', P.tent); this.audio.say('inside', 'step');
    await this.until(() => S.flags.inside);
    S.step = ''; S.flags.tentDone = true; C.tentCol.on = true; C.blanket.visible = true;
    this.audio.sfx('build'); this.world.fx.burst(P.tent.x, CAMP_Y + 1.5, P.tent.z, '#ffe08a', 20, 2, 6, 1.2);
    this.addStars(15); this.ui.toast('⛺ Your tent is ready! +15 ⭐');
    this.setObj('Look at the camp board', P.board);
    await this.say('tent_done');
  }
  async ch_wood() {
    const S = this.S;
    S.flags.woodTask = true;
    this.setObj(() => `Collect tinder ${S.tinder}/3 · kindling ${S.kindling}/5 · chop logs ${Math.min(S.logs, 3)}/3`, () => {
      if (S.tinder < 3 || S.kindling < 5) return this.nearestIt(it => it.tag === 'fuel');
      return P.chop;
    });
    await wait(2500);
    this.say('wood_intro');
    await this.until(() => S.tinder >= 3 && S.kindling >= 5 && S.logs >= 3);
    this.addStars(10); this.ui.toast('🔥 You have everything for a fire! +10 ⭐');
    await this.until(() => !this.audio.busy() && !this.locked);
  }
  async ch_dusk() {
    const S = this.S;
    this.setObj('Watch the sunset…', null);
    await this.timeTo(19.6, 9);
    this.phase(20.3, 9);
    S.flags.torch = true;
    this.setObj('Build the campfire', P.fire);
    this.say('sunset');
    await this.until(() => S.flags.fireLit);
    this.addStars(15);
  }
  async ch_dinner() {
    const S = this.S;
    await this.until(() => !this.audio.busy());
    S.flags.waterTask = true;
    this.setObj('Fill the kettle at the stream', P.waterPt);
    this.say('water');
    await this.until(() => S.flags.kettleFull);
    this.setObj('Hang the kettle over the fire', P.fire);
    await this.until(() => S.flags.kettleHung);
    this.setObj('Cook dinner on the campfire', P.fire);
    if (!S.flags.cookIntro) { S.flags.cookIntro = true; this.say('cook_intro'); }
    await this.until(() => S.flags.dinner);
    await this.until(() => !this.locked);
    this.say('dinner_done');
  }
  async ch_night() {
    const S = this.S, f = S.flags;
    this.setObj('Night is falling…', null);
    await this.until(() => !this.audio.busy());
    await this.timeTo(20.95, 9);
    this.phase(22.3, 10);
    this.say('night');
    const t0 = this.t;
    this.setObj(() => { const l = []; if (!f.marsh) l.push('🍡 toast marshmallows'); if (!f.stars) l.push('✨ look at the stars'); if (f.owlHeard && !f.owl) l.push('🦉 find the owl'); return l.length ? 'Night jobs: ' + l.join(' · ') : 'Night jobs done!'; },
      () => (!f.marsh ? P.fire : !f.stars ? P.blanket : f.owlHeard && !f.owl ? { x: this.owl.group.position.x, z: this.owl.group.position.z } : null));
    await this.until(() => (f.marsh || f.stars || this.t - t0 > 40) && !this.audio.busy() && !this.locked);
    f.owlHeard = true;
    this.hootTimer = 0;
    this.say('owl_hear');
    await this.until(() => f.marsh && f.stars && f.owl);
    await this.until(() => !this.audio.busy() && !this.locked);
    f.nightDone = true; S.step = 'fireOut';
    this.setObj('Put out the campfire', P.fire);
    this.say('fire_out');
    await this.until(() => f.fireOut);
    S.step = 'bed';
    this.setObj('Go to bed in your tent', P.tent);
    this.say('bed');
    await this.until(() => f.bed);
  }
  async ch_sleep() {
    const S = this.S, C = this.world.camp, sky = this.world.sky;
    S.step = ''; this.setObj('', null);
    this.lock(true); this.audio.sfx('zip'); this.audio.sfx('yawn'); C.tentCol.on = false;
    await this.ui.fade(1, 1200);
    const yaw = C.tentYaw;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    // lie at the tent door, looking out at the camp and the stars
    const door = (C.t3.group.visible ? 2.47 : C.t2.group.visible ? 2.75 : 1.2) + 0.35;
    // (lie a little to one side of the small tent's front guy rope so it isn't right in front of your eyes)
    const sideOff = C.t1.group.visible ? 0.55 : 0;
    this.player.place(P.tent.x + dx * door + dz * sideOff, P.tent.z + dz * door - dx * sideOff, yaw + Math.PI, 0.36);
    this.player.eye = 0.5; this.player.pos.y = groundY(this.player.pos.x, this.player.pos.z);
    S.flags.torch = false;
    const fox = this.critters.find(c => c.kind === 'fox');
    const side = new THREE.Vector3(dz, 0, -dx);
    const base = new THREE.Vector3(P.tent.x + dx * 7, 0, P.tent.z + dz * 7);
    await this.ui.fade(0.35, 1500);
    const axis = new THREE.Vector3(0, Math.sin(0.9), -Math.cos(0.9)).normalize();
    const off = this.addTicker(dt => sky.starGroup.rotateOnWorldAxis(axis, -dt * 0.035));
    const tAnim = this.timeTo(28.9, 24);
    setTimeout(() => { fox.script = { t: 0, dur: 9, ax: base.x + side.x * 8, az: base.z + side.z * 8, bx: base.x - side.x * 8, bz: base.z - side.z * 8 }; }, 7000);
    // a shadowy visitor in the night…
    const far = new THREE.Vector3(P.tent.x + dx * 14, 0, P.tent.z + dz * 14), B = this.bf;
    setTimeout(() => { B.x = far.x - side.x * 13; B.z = far.z - side.z * 13; B.stepD = 0; B.script = { t: 0, dur: 11, ax: B.x, az: B.z, bx: far.x + side.x * 13, bz: far.z + side.z * 13 }; S.flags.bfNight = true; }, 9500);
    await this.say('sleep');
    await tAnim;
    off(); fox.script = null; fox.state = 'idle'; fox.x = fox.home.x; fox.z = fox.home.z; B.script = null; B.state = 'off';
    await this.ui.fade(1, 1200);
    sky.starGroup.quaternion.identity();
    this.clock = 29.45; S.hunger = Math.min(S.hunger, 28);
    this.player.eye = 1.55; C.tentCol.on = !S.flags.packed; S.flags.torch = true;
    this.player.place(P.tent.x + dx * 3.2, P.tent.z + dz * 3.2, -Math.PI / 2, 0.05);
    this.player.pos.y = groundY(this.player.pos.x, this.player.pos.z);
    this.lock(false);
    await this.ui.fade(0, 1800);
  }
  async ch_morning() {
    const S = this.S, f = S.flags;
    this.phase(31.5, 8);
    this.setObj('Good morning!', null);
    await this.say('dawn');
    if (f.bfNight) this.ui.toast('👣 Bigfoot walked past your tent in the night! Look for its footprints.');
    this.setObj('Eat breakfast: open your 🎒 backpack (or cook on the fire)', null);
    document.getElementById('btnBag').classList.add('glowbtn');
    this.say('breakfast');
    if (!Object.entries(S.inv).some(([k, n]) => n > 0 && !FOOD[k].raw)) { S.inv.apple = (S.inv.apple || 0) + 1; S.inv.granola = (S.inv.granola || 0) + 1; this.ui.toast('🎒 You found an apple and a granola bar in your bag!'); }
    await this.until(() => f.breakfast);
    document.getElementById('btnBag').classList.remove('glowbtn');
    if (!f.fireOut) { await this.until(() => !this.locked); f.fireOut = true; this.world.fx.fire.target = 0; this.audio.sfx('hiss'); this.ui.toast('💧 You put out the fire safely.'); }
    S.step = 'litter';
    this.litter.forEach(it => { it.mesh.visible = true; it.dead = false; });
    this.setObj(() => `Leave no trace: pick up the rubbish (${5 - S.litter}/5)`, () => this.nearestIt(it => it.tag === 'litter'));
    this.audio.say('litter', 'step');
    await this.until(() => S.litter <= 0);
    f.litterDone = true; this.addStars(10);
    S.step = 'pack'; this.setObj('Pack up the tent', P.tent); this.audio.say('pack', 'step');
    await this.until(() => f.packed);
    this.setObj('Walk back to the trail sign', P.sign);
    this.say('pack_done');
    await this.until(() => Math.hypot(this.player.pos.x - P.sign.x, this.player.pos.z - P.sign.z) < 4);
    this.lock(true);
    this.player.faceTo(0, 2, 0, 2);
    await this.say('end');
    await wait(800);
    this.lock(false);
  }
  showHint() {
    const touch = this.input.isTouch || matchMedia('(pointer: coarse)').matches;
    const h = document.getElementById('hint');
    h.innerHTML = touch
      ? '<div>👈 <b>Slide</b> on the left to walk</div><div><b>Drag</b> on the right to look 👉</div><div>👆 <b>Tap</b> things to use them, or tap the ground to walk there</div>'
      : '<div>⌨️ <b>W A S D</b> / arrows to walk</div><div>🖱️ <b>Drag</b> to look around</div><div>👆 <b>Click</b> things to use them (or press <b>E</b>), click the ground to walk there</div>';
    h.classList.remove('hidden');
    setTimeout(() => h.classList.add('hidden'), 14000);
    h.onclick = () => h.classList.add('hidden');
  }
  taskList() {
    const S = this.S, f = S.flags;
    return [
      ['Choose a campsite', f.spot], ['Put up the tent', f.tentDone], ['Collect tinder and kindling', S.tinder >= 3 && S.kindling >= 5], ['Chop 3 logs', S.logs >= 3],
      ['Light the campfire', f.fireLit], ['Fill the kettle at the stream', f.kettleFull], ['Cook dinner', f.dinner], ['Toast marshmallows', f.marsh],
      ['Find the Plough in the stars', f.stars], ['Find the owl', f.owl], ['Put out the fire', f.fireOut], ['Sleep in the tent', f.slept],
      ['Eat breakfast', f.breakfast], ['Leave no trace', f.litterDone], ['Pack up the tent', f.packed],
      ['Extra: catch a fish', S.fishCaught > 0], ['Extra: spot 3 kinds of animal', ['deer', 'rabbit', 'squirrel', 'fox'].filter(k => S.found[k]).length >= 3],
      ['Extra: build 3 camp upgrades', S.upgrades.size >= 3],
      ['Extra: spot Bigfoot 👣', S.found.bigfoot], ['Extra: photograph 5 Bigfoot footprints', S.prints >= 5],
      ['Extra: find 3 rare treasures at the edge of the forest', S.rareFound >= 3], ['Extra: spot 3 poisonous plants', S.poisonSpotted >= 3],
    ].map(([text, done]) => ({ text, done: !!done }));
  }

  // ---------- per-frame ----------
  update(dt) {
    this.t += dt;
    const S = this.S, p = this.player.pos;
    for (const fn of [...this.tickers]) fn(dt, this.t);
    if (this.mode !== 'play') return;
    // clock
    if (this.anim) {
      const a = this.anim; a.t += dt;
      this.clock = lerp(a.from, a.to, smooth(0, 1, a.t / a.dur));
      if (a.t >= a.dur) { this.anim = null; this.clock = a.to; a.r(); }
    } else if (!this.paused && this.clock < this.cap) this.clock = Math.min(this.cap, this.clock + this.rate * dt * this.speed);
    this.ui.clock(this.clock);
    // waits
    if (this.waits.length) { const w = this.waits; this.waits = []; for (const x of w) { if (x.fn()) x.r(); else this.waits.push(x); } }
    // hunger
    if (!this.paused && S.chapter !== 'sleep') S.hunger = Math.max(0, S.hunger - dt * this.speed * (this.locked ? 0.025 : 0.05));
    this.ui.hunger(S.hunger);
    if (S.hunger <= 30 && !S.flags.h1) { if (!this.audio.busy()) { S.flags.h1 = true; this.audio.say('h1', 'minor'); this.audio.sfx('tummy'); } }
    if (S.hunger <= 12 && !S.flags.h2) { if (!this.audio.busy()) { S.flags.h2 = true; this.audio.say('h2', 'minor'); this.audio.sfx('yawn'); } }
    if (S.hunger > 45) S.flags.h1 = S.flags.h2 = false;
    if (S.sick > 0 && !this.paused) S.sick = Math.max(0, S.sick - dt);
    this.player.speedMul = (S.hunger > 30 ? 1 : S.hunger > 12 ? 0.72 : 0.5) * (S.sick > 0 ? 0.6 : 1);
    const tired = Math.min(1, (S.hunger > 30 ? 0 : (30 - S.hunger) / 30) + (S.sick > 0 ? 0.55 : 0));
    this.player.droop += ((tired > 0.4 ? (Math.sin(this.t * 0.5) * 0.5 + 0.5) * tired : 0) - this.player.droop) * dt;
    this.ui.vignette(0.25 + tired * 0.55);
    // boundary: turn the player back
    const r = Math.hypot(p.x, p.z);
    this.bCool -= dt;
    if (r > BOUND_SOFT) {
      const k = (r - BOUND_SOFT) * dt * 2.5; p.x -= (p.x / r) * k; p.z -= (p.z / r) * k;
      if (this.bCool < 0 && !this.locked) {
        this.bCool = 9;
        const id = 'b' + (1 + (this.bIdx++ % 4));
        if (!this.audio.busy()) this.audio.say(id, 'minor'); else this.ui.toast('🌲 ' + this.audio.lines[id].t);
        const k2 = (r - 9) / r;
        this.player.walkTo(p.x * k2, p.z * k2, 0.8);
      }
    }
    if (r > 44 && S.flags.tentDone && !S.flags.forestIntro && !this.audio.busy()) { S.flags.forestIntro = true; this.audio.say('forest_intro', 'minor'); }
    if (r > 60 && S.flags.forestIntro && !S.flags.rareHint && !this.locked && !this.audio.busy()) { S.flags.rareHint = true; this.audio.say('rare_hint', 'minor'); }
    if ((this.pTimer = (this.pTimer || 0) - dt) < 0) {
      this.pTimer = 0.5;
      if (!S.flags.pWarn && S.flags.tentDone && !this.locked && !this.audio.busy() && this.poisonIts.some(it => !it.dead && Math.hypot(p.x - it.x, p.z - it.z) < 7)) { S.flags.pWarn = true; this.audio.say('p_warn', 'minor'); }
    }
    // owl hoots at night once heard
    if (S.flags.owlHeard && !S.flags.owl && S.chapter === 'night') {
      if ((this.hootTimer -= dt) < 0) {
        this.hootTimer = rand(7, 12);
        const o = this.owl.group.position, ang = Math.atan2(o.x - p.x, o.z - p.z) - Math.atan2(-Math.sin(this.player.yaw), -Math.cos(this.player.yaw));
        this.audio.sfx('owl', { pan: clamp(Math.sin(ang), -0.9, 0.9) });
      }
    }
    // kettle steam
    if (S.flags.kettleHung && !S.flags.fireOut && Math.random() < dt * 1.2) this.world.fx.burst(P.fire.x + 0.3, CAMP_Y + 1.1, P.fire.z, '#cfd6de', 1, 0.2, 5, 1.4, 0.6);
    this.updateFauna(dt);
    this.updateBigfoot(dt);
    // interactables
    let best = null, bd = 1e9;
    for (const it of this.its) {
      const act = this.actOf(it);
      it._act = act;
      const on = !!act;
      if (it.glow !== undefined && on !== it._glowOn) { this.world.fx.setGlow(it.glow, on); it._glowOn = on; }
      if (!on || this.locked) continue;
      const d = Math.hypot(p.x - it.x, p.z - it.z);
      if (d < it.r && d < bd && it.r < 10) { best = it; bd = d; }
    }
    this.near = best;
    const act = best ? best._act : null;
    const key = act ? act.label + act.icon : '';
    if (key !== this._lastAct) { this._lastAct = key; this.ui.action(this.locked ? null : act); }
    // objective
    const txt = typeof this.objText === 'function' ? this.objText() : this.objText;
    if (txt !== this._lastObj) { this._lastObj = txt; this.ui.objective(txt); }
    let tg = typeof this.objTarget === 'function' ? this.objTarget() : this.objTarget;
    const B = this.world.beacon;
    if (tg && !this.locked) {
      B.group.visible = true; B.group.position.set(tg.x, groundY(tg.x, tg.z), tg.z);
      const v = this._v.set(tg.x, B.group.position.y + 1.6, tg.z).project(this.camera);
      const behind = v.z > 1;
      const off = behind || Math.abs(v.x) > 0.92 || Math.abs(v.y) > 0.88;
      const d = Math.hypot(p.x - tg.x, p.z - tg.z);
      if (off && d > 3) { let ax = v.x, ay = -v.y; if (behind) { ax = -ax; ay = -ay; } this.ui.arrow(true, Math.atan2(ay, ax)); }
      else this.ui.arrow(false);
    } else { B.group.visible = false; this.ui.arrow(false); }
    // gentle nudge if nothing has happened for a while
    if (this.t - this.lastProgress > 75 && !this.audio.busy() && !this.locked && !this.paused && tg) { this.lastProgress = this.t; this.audio.say('nudge', 'minor'); }
  }
}
