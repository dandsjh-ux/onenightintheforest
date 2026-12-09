// Minigames: chopping logs, fishing, lighting the fire, cooking, stargazing.
// Each one locks the player, shows its own controls in #mg and resolves when finished.
import * as THREE from 'three';
import * as M from './models.js';
import { P, CAMP_Y, WATER_Y, streamX, streamW, height } from './terrain.js';
import { clamp, lerp, rand, shuffle, pick } from './util.js';
import { PLOUGH } from './sky.js';

const $ = id => document.getElementById(id);
function open(html) { const el = $('mg'); el.innerHTML = html; el.classList.remove('hidden'); return el; }
function close() { const el = $('mg'); el.classList.add('hidden'); el.innerHTML = ''; }
function hold(btn, onDown, onUp) {
  btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture?.(e.pointerId); onDown(); });
  btn.addEventListener('pointerup', onUp); btn.addEventListener('pointercancel', onUp); btn.addEventListener('lostpointercapture', onUp);
}
function keyTap(fn) { const h = e => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); fn(); } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }

let tools;
function getTools(G) {
  if (tools) return tools;
  const axe = new THREE.Group();
  const a = M.mesh(M.merge([
    M.rod([0, -0.35, 0], [0, 0.35, 0], 0.022, '#8a5d34'),
    M.part(new THREE.BoxGeometry(0.045, 0.13, 0.2), '#8d969e', { p: [0, 0.33, 0.08] }),
    M.part(new THREE.BoxGeometry(0.047, 0.13, 0.04), '#e1e5ea', { p: [0, 0.33, 0.19] }),
  ]));
  a.rotation.y = Math.PI / 2; axe.add(a);
  axe.position.set(0.32, -0.42, -0.62); axe.visible = false;
  const rod = new THREE.Group();
  const r = M.mesh(M.fishingRod()); r.rotation.x = -1.05; rod.add(r);
  const tip = new THREE.Object3D(); tip.position.set(0, 2.4, 0); r.add(tip);
  rod.position.set(0.28, -0.42, -0.45); rod.visible = false;
  G.camera.add(axe, rod);
  axe.traverse(o => { if (o.material) o.renderOrder = 10; });
  const float = M.mesh(M.floatGeo()); float.visible = false; G.scene.add(float);
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#f4f0e6', transparent: true, opacity: 0.8 }));
  line.frustumCulled = false; line.visible = false; G.scene.add(line);
  const fishM = M.mesh(M.fishGeo()); fishM.visible = false; G.scene.add(fishM);
  const ember = M.glowSprite('#ff8a3a', 0.6, 0); ember.position.set(P.fire.x, CAMP_Y + 0.25, P.fire.z); G.scene.add(ember);
  tools = { axe, rod, tip, float, line, lineGeo, fishM, ember };
  return tools;
}

// ---------------------------------------------------------------- chopping
export async function chop(G, need) {
  const T = getTools(G), cb = G.world.camp.chop, easy = G.level === 'y3';
  if (!G.S.flags.chopIntro) { G.S.flags.chopIntro = true; G.audio.say('chop_intro', 'soon'); }
  G.lock(true);
  G.player.faceTo(P.chop.x, CAMP_Y + 0.75, P.chop.z, 5);
  cb.axe.visible = false; cb.log.visible = true; T.axe.visible = true;
  const el = open(`<div class="mgbox bottom">
    <div class="mgtitle">🪓 Chop the logs <span class="mgcount">0/${need}</span></div>
    <div class="meter"><div class="zone"></div><div class="needle"></div></div>
    <div class="mgrow"><button class="mgbtn big">CHOP!</button></div>
    <button class="mgx">✕</button></div>`);
  const zone = el.querySelector('.zone'), needle = el.querySelector('.needle'), cnt = el.querySelector('.mgcount');
  const width = easy ? 0.26 : 0.16, speed = easy ? 2.0 : 2.9;
  let zc = rand(0.25, 0.75), hits = 0, logs = 0, t = 0, swing = 1, busy = false;
  const setZone = () => { zone.style.left = (zc - width / 2) * 100 + '%'; zone.style.width = width * 100 + '%'; };
  setZone();
  return new Promise(res => {
    const stopKey = keyTap(() => doChop());
    const off = G.addTicker(dt => {
      t += dt;
      const m = 0.5 + 0.5 * Math.sin(t * speed);
      needle.style.left = m * 100 + '%';
      needle.dataset.m = m;
      swing = Math.min(1, swing + dt * 3.5);
      const s = swing < 0.25 ? swing / 0.25 : 1 - (swing - 0.25) / 0.75 * 0.0;
      T.axe.rotation.x = swing < 0.25 ? lerp(-1.1, 0.7, s) : lerp(0.7, -0.2, Math.min(1, (swing - 0.25) * 2));
    });
    function finish(ok) { off(); stopKey(); close(); T.axe.visible = false; cb.axe.visible = true; cb.log.visible = false; G.lock(false); res(logs); }
    function doChop() {
      if (busy) return;
      swing = 0;
      const m = +needle.dataset.m;
      const wp = new THREE.Vector3(P.chop.x, CAMP_Y + 0.8, P.chop.z);
      if (Math.abs(m - zc) < width / 2) {
        G.audio.sfx('chop'); hits++;
        G.world.fx.burst(wp.x, wp.y, wp.z, '#e8c58a', 8, 1.6, 4, 0.7);
        if (hits >= 2) {
          busy = true; logs++; hits = 0; cnt.textContent = `${logs}/${need}`;
          setTimeout(() => G.audio.sfx('split'), 120);
          cb.log.visible = false; G.onLogChopped();
          G.ui.toast('🪵 Log split! +3 ⭐'); G.addStars(3);
          if (logs >= need) setTimeout(() => finish(true), 900);
          else setTimeout(() => { cb.log.visible = true; zc = rand(0.25, 0.75); setZone(); busy = false; }, 800);
        }
      } else { G.audio.sfx('clunk'); el.querySelector('.meter').classList.add('shake'); setTimeout(() => el.querySelector('.meter')?.classList.remove('shake'), 300); }
    }
    el.querySelector('.mgbtn').onclick = doChop;
    el.querySelector('.mgx').onclick = () => finish(false);
  });
}

// ---------------------------------------------------------------- fishing
export async function fish(G) {
  const T = getTools(G), easy = G.level === 'y3', S = G.S;
  if (!S.flags.fishIntro) { S.flags.fishIntro = true; G.audio.say('fish_intro', 'soon'); }
  G.lock(true);
  const z0 = clamp(G.player.pos.z, -9, -1) + rand(-1.2, 1.2);
  const land = new THREE.Vector3(streamX(z0) + 0.5, WATER_Y + 0.03, z0);
  G.player.faceTo(land.x, land.y + 0.3, land.z, 4);
  T.rod.visible = true;
  const el = open(`<div class="mgbox bottom">
    <div class="mgtitle">🎣 Fishing <span class="mgstatus">Tap Cast!</span></div>
    <div class="bars hidden"><div class="barlbl">Line</div><div class="bar tension"><div class="fill"></div><div class="danger"></div></div>
      <div class="barlbl">Reel</div><div class="bar prog"><div class="fill"></div></div></div>
    <div class="mgrow"><button class="mgbtn big">🎣 Cast</button></div>
    <button class="mgx">✕</button></div>`);
  const btn = el.querySelector('.mgbtn'), status = el.querySelector('.mgstatus'), bars = el.querySelector('.bars');
  const tf = el.querySelector('.tension .fill'), pf = el.querySelector('.prog .fill');
  let state = 'ready', t = 0, timer = 0, holding = false, tension = 0, prog = 0, surge = 0, nib = 0;
  const tipW = new THREE.Vector3(), from = new THREE.Vector3();
  const setBtn = (txt, cls = '') => { btn.textContent = txt; btn.className = 'mgbtn big ' + cls; };
  return new Promise(res => {
    const off = G.addTicker(dt => {
      t += dt; timer -= dt;
      T.tip.getWorldPosition(tipW);
      const bob = Math.sin(t * 3) * 0.012;
      if (state === 'cast') {
        const k = clamp(1 - timer / 0.6, 0, 1);
        T.float.position.lerpVectors(from, land, k); T.float.position.y += Math.sin(k * Math.PI) * 1.4;
        if (k >= 1) { state = 'wait'; timer = rand(2.5, 6); G.audio.sfx('plop'); G.world.fx.burst(land.x, land.y, land.z, '#cfe6ff', 6, 0.6, 3, 0.5); status.textContent = 'Wait for a bite…'; setBtn('…', 'dim'); }
      } else if (state === 'wait') {
        T.float.position.set(land.x, land.y + bob, land.z);
        if (!easy && (nib -= dt) < 0) { nib = rand(1, 2.5); T.float.position.y -= 0.02; G.audio.sfx('plop'); }
        if (timer <= 0) { state = 'bite'; timer = easy ? 1.7 : 1.05; G.audio.sfx('bite'); G.world.fx.burst(land.x, land.y, land.z, '#ffffff', 10, 1.0, 4, 0.6); status.textContent = 'A bite! TAP NOW!'; setBtn('❗ Tap!', 'flash'); }
      } else if (state === 'bite') {
        T.float.position.set(land.x, land.y - 0.07 + Math.sin(t * 30) * 0.02, land.z);
        if (timer <= 0) { state = 'ready'; T.float.visible = false; status.textContent = 'Too slow! It swam away.'; setBtn('🎣 Cast'); }
      } else if (state === 'reel') {
        if (holding) { prog += dt * (easy ? 0.2 : 0.15); tension += dt * (easy ? 0.42 : 0.55); if ((nib -= dt) < 0) { nib = 0.09; G.audio.sfx('reel'); } }
        else tension -= dt * 0.75;
        if ((surge -= dt) < 0) { surge = rand(0.8, 2.0); tension += easy ? 0.17 : 0.3; G.audio.sfx('plop'); }
        tension = clamp(tension, 0, 1.2);
        tf.style.width = clamp(tension, 0, 1) * 100 + '%'; tf.style.background = tension > 0.8 ? '#e0553a' : tension > 0.55 ? '#e8a838' : '#6fbf4a';
        pf.style.width = prog * 100 + '%';
        const shore = new THREE.Vector3(G.player.pos.x, WATER_Y + 0.03, G.player.pos.z);
        T.float.position.lerpVectors(land, shore, prog * 0.75); T.float.position.y = WATER_Y - 0.05 + Math.sin(t * 12) * 0.03;
        T.rod.rotation.x = -tension * 0.25;
        if (tension >= (easy ? 1.15 : 1.0)) { lost(); }
        else if (prog >= 1) caught();
      } else if (state === 'show') {
        T.fishM.position.copy(tipW).add(new THREE.Vector3(0, -0.35, 0)); T.fishM.rotation.y += dt * 2; T.fishM.rotation.z = Math.sin(t * 9) * 0.4;
      }
      T.line.visible = T.float.visible;
      if (T.line.visible) { T.lineGeo.attributes.position.setXYZ(0, tipW.x, tipW.y, tipW.z); const fp = state === 'show' ? T.fishM.position : T.float.position; T.lineGeo.attributes.position.setXYZ(1, fp.x, fp.y + 0.05, fp.z); T.lineGeo.attributes.position.needsUpdate = true; }
    });
    function lost() {
      state = 'ready'; T.float.visible = false; T.rod.rotation.x = 0; bars.classList.add('hidden');
      G.audio.sfx('snap'); G.audio.say('fish_lost', 'react');
      status.textContent = 'The line snapped! Try again.'; setBtn('🎣 Cast');
    }
    function caught() {
      state = 'show'; T.float.visible = false; T.rod.rotation.x = 0; bars.classList.add('hidden');
      const big = Math.random() < 0.3;
      T.fishM.visible = true; T.fishM.scale.setScalar(big ? 1.5 : 1);
      G.audio.sfx('splash'); G.audio.sfx('good');
      G.audio.say(big ? 'fish_big' : 'fish_small', 'react');
      S.inv[big ? 'trout' : 'fish'] = (S.inv[big ? 'trout' : 'fish'] || 0) + 1; S.fishCaught++;
      G.addStars(big ? 25 : 15); G.ui.toast(big ? '🐟 A big trout! +25 ⭐' : '🐟 A fish! +15 ⭐');
      G.found(big ? 'trout' : 'fish');
      status.textContent = big ? 'A big trout!' : 'You caught a fish!';
      setTimeout(() => { T.fishM.visible = false; state = 'ready'; setBtn('🎣 Cast again'); status.textContent = 'Cast again, or tap ✕ to stop.'; }, 2200);
    }
    function press() {
      if (state === 'ready') {
        state = 'cast'; timer = 0.6; from.copy(tipW); T.float.visible = true; G.audio.sfx('whoosh');
        status.textContent = '…'; setBtn('…', 'dim');
      } else if (state === 'bite') {
        state = 'reel'; tension = 0.2; prog = 0; surge = 1; bars.classList.remove('hidden');
        status.textContent = 'Hold to reel. Don\'t let the line get too tight!'; setBtn('⟳ Hold to reel', 'hold');
      }
    }
    hold(btn, () => { if (state === 'reel') holding = true; else press(); }, () => { holding = false; });
    const stopKey = keyTap(press);
    el.querySelector('.mgx').onclick = () => {
      off(); stopKey(); close();
      T.rod.visible = false; T.float.visible = false; T.line.visible = false; T.fishM.visible = false; T.rod.rotation.x = 0;
      G.lock(false); res();
    };
  });
}

// ---------------------------------------------------------------- campfire
export async function lightFire(G) {
  const T = getTools(G), fp = G.world.camp.fire, easy = G.level === 'y3';
  G.lock(true);
  G.player.faceTo(P.fire.x, CAMP_Y + 0.2, P.fire.z, 4);
  G.audio.say('fire_build', 'soon');
  const cards = shuffle([{ k: 'tinder', e: '🌾', n: 'Tinder' }, { k: 'kindling', e: '🥢', n: 'Kindling' }, { k: 'logs', e: '🪵', n: 'Logs' }]);
  const order = ['tinder', 'kindling', 'logs'];
  const el = open(`<div class="mgbox bottom">
    <div class="mgtitle">🔥 Build the fire <span class="mgstatus">Tap in the right order</span></div>
    <div class="mgrow cards">${cards.map(c => `<button class="mgcard" data-k="${c.k}"><span class="big">${c.e}</span>${c.n}</button>`).join('')}</div>
    <div class="bars hidden"><div class="bar heat"><div class="fill"></div></div></div>
    <div class="mgrow act hidden"><button class="mgbtn big"></button></div>
    <button class="mgx">✕</button></div>`);
  const status = el.querySelector('.mgstatus'), bars = el.querySelector('.bars'), fill = el.querySelector('.heat .fill'), act = el.querySelector('.act'), btn = act.querySelector('.mgbtn');
  let step = 0, stage = 'order', meter = 0, holding = false;
  return new Promise(res => {
    const done = ok => { off(); stopKey(); close(); G.audio.blowing(false); T.ember.material.opacity = 0; G.lock(false); res(ok); };
    el.querySelector('.mgx').onclick = () => done(false);
    el.querySelectorAll('.mgcard').forEach(b => b.onclick = () => {
      if (stage !== 'order' || b.disabled) return;
      if (b.dataset.k === order[step]) {
        b.disabled = true; b.classList.add('right'); G.audio.sfx('pickup');
        fp[order[step]].visible = true; step++;
        if (step === 3) { G.addStars(10); G.ui.toast('🔥 Perfect fire! +10 ⭐'); setTimeout(startSpark, 600); }
      } else { b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 350); G.audio.sfx('bad'); G.audio.say('fire_wrong', 'react'); }
    });
    function startSpark() {
      stage = 'spark'; el.querySelector('.cards').classList.add('hidden'); bars.classList.remove('hidden'); act.classList.remove('hidden');
      status.textContent = 'Strike the fire steel fast!'; btn.textContent = '✨ Strike!';
      G.audio.say('fire_spark', 'react');
    }
    function strike() {
      if (stage !== 'spark') return;
      meter += easy ? 0.11 : 0.085; G.audio.sfx('strike');
      G.world.fx.burst(P.fire.x, CAMP_Y + 0.2, P.fire.z, '#ffd27a', 7, 1.4, 3, 0.4);
      if (meter >= 1) {
        stage = 'blow'; meter = 0.15; status.textContent = 'Hold the button to blow gently'; btn.textContent = '🌬️ Hold to blow'; btn.classList.add('hold');
        G.audio.say('fire_blow', 'react');
      }
    }
    hold(btn, () => { if (stage === 'spark') strike(); else if (stage === 'blow') { holding = true; G.audio.blowing(true); } }, () => { holding = false; G.audio.blowing(false); });
    const stopKey = keyTap(strike);
    const off = G.addTicker(dt => {
      if (stage === 'spark') meter = Math.max(0, meter - dt * (easy ? 0.1 : 0.16));
      if (stage === 'blow') {
        meter = clamp(meter + (holding ? dt * (easy ? 0.32 : 0.26) : -dt * 0.06), 0, 1);
        T.ember.material.opacity = 0.3 + meter * 0.7; T.ember.scale.setScalar(0.4 + meter * 1.2);
        G.world.fx.fire.target = meter > 0.5 ? (meter - 0.5) * 0.6 : 0;
        if (meter >= 1) {
          stage = 'lit'; G.audio.blowing(false); G.audio.sfx('whoomp'); G.world.fx.fire.target = 1;
          status.textContent = 'The fire is burning!'; act.classList.add('hidden');
          setTimeout(() => done(true), 1400);
        }
      }
      fill.style.width = meter * 100 + '%';
    });
  });
}

// ---------------------------------------------------------------- cooking
const COOK_COLORS = { sausage: '#e59a8a', fish: '#b8c4c8', trout: '#c9b8a8', mushroom: '#f0c070', marshmallow: '#fbf8f2' };
export async function cook(G, kind) {
  const easy = G.level === 'y3';
  G.lock(true);
  const fire = new THREE.Vector3(P.fire.x, CAMP_Y + 0.5, P.fire.z);
  const toP = new THREE.Vector3(G.player.pos.x - P.fire.x, 0, G.player.pos.z - P.fire.z).normalize();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const sk = new THREE.Mesh(M.skewer(COOK_COLORS[kind] || '#e59a8a', kind), mat);
  sk.position.copy(fire).addScaledVector(toP, 1.05); sk.position.y = CAMP_Y + 0.62;
  sk.lookAt(fire.x, CAMP_Y + 0.55, fire.z);
  G.scene.add(sk);
  G.player.faceTo(fire.x, CAMP_Y + 0.55, fire.z, 4);
  const [a, b] = easy ? [0.55, 0.8] : [0.6, 0.76];
  const el = open(`<div class="mgbox bottom">
    <div class="mgtitle">${kind === 'marshmallow' ? '🍡 Toast the marshmallows' : '🍳 Cook it'} <span class="mgstatus">Wait until it's golden…</span></div>
    <div class="meter cookm"><div class="zr"></div><div class="zg" style="left:${a * 100}%;width:${(b - a) * 100}%"></div><div class="zb" style="left:${b * 100}%"></div><div class="needle"></div></div>
    <div class="mglabels"><span>raw</span><span>golden</span><span>burnt</span></div>
    <div class="mgrow"><button class="mgbtn big">✋ Take it off!</button></div></div>`);
  const needle = el.querySelector('.needle'), status = el.querySelector('.mgstatus');
  const cRaw = new THREE.Color('#ffffff'), cGold = new THREE.Color('#d6923e'), cBurnt = new THREE.Color('#2a201a');
  let d = 0, t = 0, over = false;
  return new Promise(res => {
    const finish = r => { over = true; setTimeout(() => { off(); stopKey(); close(); G.scene.remove(sk); mat.dispose(); G.lock(false); res(r); }, 1300); };
    const off = G.addTicker(dt => {
      if (over) return;
      t += dt; d += dt * (easy ? 0.085 : 0.11);
      needle.style.left = Math.min(d, 1) * 100 + '%';
      mat.color.copy(cRaw).lerp(cGold, clamp(d / ((a + b) / 2), 0, 1));
      if (d > b) mat.color.lerp(cBurnt, clamp((d - b) / (1 - b), 0, 1));
      sk.position.y = CAMP_Y + 0.62 + Math.sin(t * 2) * 0.02;
      if (Math.random() < dt * 4) G.world.fx.burst(sk.position.x, sk.position.y + 0.1, sk.position.z, '#ffcc66', 1, 0.3, 2, 0.6);
      if (d >= 1) { G.audio.say('cook_burnt', 'react'); status.textContent = 'Oh no, burnt!'; finish('burnt'); }
    });
    const take = () => {
      if (over) return;
      if (d < a) { G.audio.sfx('bad'); G.audio.say('cook_raw', 'react'); status.textContent = 'Still raw! Keep cooking.'; }
      else if (d <= b) { G.audio.sfx('good'); G.audio.say('cook_good', 'react'); status.textContent = 'Perfect!'; finish('good'); }
      else { G.audio.sfx('bad'); G.audio.say('cook_burnt', 'react'); status.textContent = 'Oh no, burnt!'; finish('burnt'); }
    };
    el.querySelector('.mgbtn').onclick = take;
    const stopKey = keyTap(take);
  });
}

// ---------------------------------------------------------------- stargazing
export async function stargaze(G) {
  const sky = G.world.sky;
  G.lock(true);
  const cam = G.camera;
  const dirs = sky.ploughDirs.map(d => d.clone().applyQuaternion(sky.starGroup.quaternion));
  const mid = dirs.reduce((s, d) => s.add(d), new THREE.Vector3()).normalize();
  G.player.faceTo(cam.position.x + mid.x * 50, cam.position.y + mid.y * 50, cam.position.z + mid.z * 50, 3);
  G.audio.say('stars_intro', 'soon');
  const faint = G.level === 'y7';
  const el = open(`<svg class="starlines"></svg>${dirs.map((_, i) => `<button class="star ${i === 0 ? 'next' : ''}" data-i="${i}"><span class="${faint ? 'faint' : ''}">${i + 1}</span></button>`).join('')}
    <div class="mgbox top"><div class="mgtitle">✨ Join the stars: 1 → 7</div><button class="mgx">✕</button></div>`);
  el.classList.add('sky');
  const svg = el.querySelector('svg'), btns = [...el.querySelectorAll('.star')];
  let next = 0, over = false;
  const pts = [];
  const v = new THREE.Vector3();
  const proj = d => { v.copy(cam.position).addScaledVector(d, 50).project(cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, v.z < 1]; };
  return new Promise(res => {
    const finish = ok => { off(); close(); G.lock(false); res(ok); };
    const off = G.addTicker(() => {
      const P2 = dirs.map(proj);
      P2.forEach(([x, y, ok], i) => { btns[i].style.transform = `translate(${x - 26}px, ${y - 26}px)`; btns[i].style.display = ok ? '' : 'none'; });
      let s = '';
      for (let i = 1; i < pts.length; i++) s += `<line x1="${P2[pts[i - 1]][0]}" y1="${P2[pts[i - 1]][1]}" x2="${P2[pts[i]][0]}" y2="${P2[pts[i]][1]}"/>`;
      if (over) {
        s += `<line x1="${P2[6][0]}" y1="${P2[6][1]}" x2="${P2[3][0]}" y2="${P2[3][1]}"/>`;
        if (faint) { const [px, py] = proj(sky.polaris.clone().applyQuaternion(sky.starGroup.quaternion)); s += `<line class="dash" x1="${P2[5][0]}" y1="${P2[5][1]}" x2="${px}" y2="${py}"/><text x="${px + 14}" y="${py + 6}">Polaris ★ North</text>`; }
        const cx = P2.reduce((a, p) => a + p[0], 0) / 7, cy = Math.max(...P2.map(p => p[1])) + 44;
        s += `<text class="big" x="${cx}" y="${cy}" text-anchor="middle">The Plough · Big Dipper</text>`;
      }
      svg.innerHTML = s;
    });
    btns.forEach(b => b.onclick = () => {
      if (over) return;
      const i = +b.dataset.i;
      if (i === next) {
        G.audio.sfx('stars'); b.classList.add('lit'); b.classList.remove('next'); pts.push(i); next++;
        if (btns[next]) btns[next].classList.add('next');
        if (next === 7) { over = true; G.audio.sfx('good'); G.audio.say('stars_done', 'react'); G.addStars(15); G.ui.toast('✨ The Plough! +15 ⭐'); setTimeout(() => finish(true), faint ? 9000 : 6000); }
      } else { b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 350); G.audio.sfx('bad'); }
    });
    el.querySelector('.mgx').onclick = () => finish(false);
  });
}
