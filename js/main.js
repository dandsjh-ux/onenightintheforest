// Boot: renderer, quality presets, title screen and the main loop.
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { UI } from './ui.js';
import { Game } from './game.js';
import { P, CAMP_Y, streamX, streamW } from './terrain.js';
import { smooth } from './util.js';

const params = new URLSearchParams(location.search);
const PRESETS = {
  low: { name: 'low', px: 0.8, minPx: 0.5, aa: false, shadows: false, density: 0.7, grass: 1800, ferns: 260, bushes: 150, rocks: 110, fireflies: 50, motes: 60, terrainSeg: 110, far: 110 },
  medium: { name: 'medium', px: 1.0, minPx: 0.55, aa: false, shadows: false, density: 1.0, grass: 4200, ferns: 520, bushes: 260, rocks: 170, fireflies: 90, motes: 110, terrainSeg: 140, far: 130 },
  high: { name: 'high', px: 1.5, minPx: 0.7, aa: true, shadows: true, density: 1.15, grass: 7500, ferns: 820, bushes: 380, rocks: 230, fireflies: 120, motes: 160, terrainSeg: 170, far: 150 },
};
const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || matchMedia('(pointer: coarse)').matches;
function autoQuality() {
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  if (mobile) return cores <= 4 || mem <= 3 ? PRESETS.low : PRESETS.medium;
  return cores <= 4 ? PRESETS.medium : PRESETS.high;
}
const Q = PRESETS[params.get('q')] || PRESETS[localStorage.getItem('onitf-q')] || autoQuality();

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance' });
const maxPx = () => Math.min(devicePixelRatio || 1, Q.px);
let px = maxPx();
renderer.setPixelRatio(px);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = Q.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#f1c690', 25, Q.far * 0.86);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.08, Q.far);
scene.add(camera);
const torch = new THREE.SpotLight('#fff0d0', 0, 30, 0.6, 0.8, 1.1);
torch.position.set(0.15, -0.05, 0); torch.target.position.set(0, -0.8, -6);
camera.add(torch, torch.target);

const world = buildWorld(scene, Q);
const audio = new GameAudio();
const input = new Input(canvas, document.getElementById('joy'), document.getElementById('knob'));
const player = new Player(camera, world, audio);
const data = await (await fetch('data/lines.json')).json();
const G = new Game({ scene, camera, world, audio, input, player, Q, params, data, torch });
const ui = new UI(G); G.ui = ui;

// title screen: show off a finished, cosy camp at golden hour
const C = world.camp;
function dressTitle(on) {
  C.t1.group.visible = !on; C.t3.group.visible = on;
  for (const k of ['lantern', 'posts', 'bunting', 'lights', 'chairs', 'bench']) C.up[k].visible = on;
  C.blanket.visible = on; C.fire.tinder.visible = C.fire.kindling.visible = C.fire.logs.visible = on;
  world.fx.fire.target = world.fx.fire.level = on ? 0.8 : 0;
}
dressTitle(true);
G.clock = 18.55;

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 82 : 70;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const title = document.getElementById('title');
title.classList.add('ready');
const want = params.get('level');
if (want) title.querySelector(`[data-level="${want}"]`)?.classList.add('suggest');
title.querySelectorAll('[data-level]').forEach(b => b.addEventListener('click', () => {
  audio.init();
  if (mobile) G.fullscreen();
  title.classList.add('hidden');
  dressTitle(false);
  G.start(b.dataset.level);
}));
if (params.get('mute')) audio.setMuted(true);
// stay quiet (and save battery) while the tab or app is in the background
document.addEventListener('visibilitychange', () => {
  if (!audio.ctx) return;
  if (document.hidden) audio.ctx.suspend(); else audio.ctx.resume();
});

// fps readout for testing
const fpsEl = params.get('fps') ? document.getElementById('fps') : null;
if (fpsEl) fpsEl.classList.remove('hidden');

let last = performance.now(), t = 0, fT = 0, fN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  step(Math.min(0.05, raw), true);
  // keep the frame rate up on weak phones by trading resolution
  fT += Math.min(raw, 0.5); fN++;
  if (fT > 2) {
    const fps = fN / fT; fT = 0; fN = 0;
    if (fpsEl) fpsEl.textContent = `${fps.toFixed(0)} fps · ${px.toFixed(2)}x · ${Q.name}`;
    if (!document.hidden) {
      if (fps < 40 && px > Q.minPx) { px = Math.max(Q.minPx, px - 0.1); renderer.setPixelRatio(px); }
      else if (fps > 57 && px < maxPx()) { px = Math.min(maxPx(), px + 0.05); renderer.setPixelRatio(px); }
    }
  }
}
function step(dt, draw) {
  t += dt;
  if (G.mode === 'title') {
    const a = t * 0.035 + 0.6;
    camera.position.set(Math.cos(a) * 15 + 1, CAMP_Y + 3.6 + Math.sin(t * 0.2) * 0.4, Math.sin(a) * 15 + 1);
    camera.lookAt(-1, 1.4, -2);
    G.t += dt;
    for (const fn of G.tickers) fn(dt, G.t);
  } else {
    for (const tap of input.taps.splice(0)) G.handleTap(tap.x, tap.y);
    if (input.useKey) { input.useKey = false; G.useNearest(); }
    if (input.pauseKey) { input.pauseKey = false; if (!ui.modalOpen && G.mode === 'play' && !G.locked) ui.pause(); }
    G.update(dt);
    player.update(dt, input, G.mode === 'play' && !G.paused);
  }
  const env = world.update(dt, t, G.clock, camera, px);
  const F = world.fx.fire;
  world.fireLight.intensity = F.level * (11 + Math.sin(t * 13) * 1.2 + Math.sin(t * 7.3) * 1.5 + Math.random() * 1) * (0.55 + env.night * 0.6);
  torch.intensity = G.S.flags.torch ? smooth(0.25, 0.75, env.night) * 11 : 0;
  const cp = camera.position;
  audio.mix(env, F.level, Math.hypot(cp.x - P.fire.x, cp.z - P.fire.z), Math.max(0, Math.abs(cp.x - streamX(cp.z)) - streamW(cp.z)), dt);
  if (draw) renderer.render(scene, camera);
}
requestAnimationFrame(frame);
// testing hooks: step the game without animation frames (e.g. in a background tab)
window.__G = G;
window.__step = (secs, fps = 20) => { for (let i = 0; i < secs * fps; i++) step(1 / fps, false); renderer.render(scene, camera); };
