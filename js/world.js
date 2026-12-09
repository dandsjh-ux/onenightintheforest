// Builds the forest: terrain, stream, instanced trees and plants (in chunks so
// off-screen ones are culled), lights, fire, fireflies and every camp prop.
import * as THREE from 'three';
import { height, streamX, streamW, streamS, pathDist, P, BRIDGE_Z, WATER_Y, CAMP_Y, inWater } from './terrain.js';
import * as M from './models.js';
import { rng, srgb, smooth, fbm, clamp, lerp, vnoise } from './util.js';
import { createSky, computeEnv } from './sky.js';

// ---------- collision grid ----------
export class Colliders {
  constructor(cell = 4) { this.cell = cell; this.map = new Map(); }
  key(i, j) { return i * 1000 + j; }
  add(x, z, r, tag) {
    const c = { x, z, r, tag, on: true };
    const s = this.cell;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
        const k = this.key(i, j); let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(c);
      }
    return c;
  }
  near(x, z) { return this.map.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))) || []; }
  blocked(x, z, rad) {
    for (const c of this.near(x, z)) if (c.on && Math.hypot(x - c.x, z - c.z) < c.r + rad) return true;
    return false;
  }
  // push a point out of any colliders it overlaps
  resolve(p, rad) {
    const s = this.cell, i0 = Math.floor(p.x / s), j0 = Math.floor(p.z / s);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
      const a = this.map.get(this.key(i, j)); if (!a) continue;
      for (const c of a) {
        if (!c.on) continue;
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = c.r + rad;
        if (d < min && d > 1e-4) { p.x = c.x + (dx / d) * min; p.z = c.z + (dz / d) * min; }
      }
    }
  }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);

function instancedChunks(scene, geo, mat, list, chunk = 40, opts = {}) {
  const groups = new Map();
  for (const t of list) {
    const k = Math.floor((t.x + 200) / chunk) * 100 + Math.floor((t.z + 200) / chunk);
    let a = groups.get(k); if (!a) groups.set(k, a = []); a.push(t);
  }
  const out = [];
  for (const arr of groups.values()) {
    const im = new THREE.InstancedMesh(geo, mat, arr.length);
    arr.forEach((t, i) => {
      _q.setFromAxisAngle(_Y, t.ry || 0);
      if (t.tilt) _q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(t.tilt, 0, t.tilt * 0.6)));
      _s.set(t.sx ?? t.s, t.sy ?? t.s, t.sz ?? t.s);
      _m.compose(_v.set(t.x, t.y, t.z), _q, _s);
      im.setMatrixAt(i, _m);
      if (t.c) im.setColorAt(i, t.c);
    });
    im.computeBoundingSphere();
    im.castShadow = !!opts.shadow; im.receiveShadow = false;
    scene.add(im); out.push(im);
  }
  return out;
}

export function buildWorld(scene, Q) {
  const W = {};
  const col = new Colliders(4);
  W.col = col;

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight('#c0d4ff', '#6d5a38', 0.9);
  const sun = new THREE.DirectionalLight('#ffd09a', 2.6);
  sun.position.set(-60, 30, 20);
  scene.add(hemi, sun, sun.target);
  if (Q.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const c = sun.shadow.camera; c.left = -30; c.right = 30; c.top = 30; c.bottom = -30; c.near = 1; c.far = 160;
    sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.04;
  }
  const fireLight = new THREE.PointLight('#ff8a3a', 0, 24, 1.5);
  fireLight.position.set(P.fire.x, CAMP_Y + 1.0, P.fire.z);
  scene.add(fireLight);
  W.hemi = hemi; W.sun = sun; W.fireLight = fireLight;

  // ---------- terrain ----------
  const SIZE = 300, seg = Q.terrainSeg;
  const tg = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg);
  tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position;
  const tc = new Float32Array(tp.count * 3);
  const cGrass1 = srgb(0.42, 0.53, 0.22), cGrass2 = srgb(0.53, 0.6, 0.27), cMoss = srgb(0.3, 0.38, 0.17), cLitter = srgb(0.48, 0.34, 0.17),
    cDirt = srgb(0.52, 0.41, 0.27), cMud = srgb(0.45, 0.39, 0.29), cPebble = srgb(0.42, 0.42, 0.38), cHill = srgb(0.24, 0.33, 0.18), cCampDirt = srgb(0.47, 0.38, 0.26);
  const c = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i);
    const y = height(x, z); tp.setY(i, y);
    const r = Math.hypot(x, z);
    const n1 = fbm(x * 0.09, z * 0.09, 2) * 0.5 + 0.5, n2 = fbm(x * 0.05 + 9, z * 0.05 - 3, 3) * 0.5 + 0.5;
    c.copy(cGrass1).lerp(cGrass2, n1);
    const forest = smooth(13, 26, r);
    const floor = new THREE.Color().copy(cMoss).lerp(cLitter, smooth(0.45, 0.7, n2));
    c.lerp(floor, forest * (0.75 + 0.25 * n1));
    c.lerp(cHill, smooth(110, 150, r));
    const pd = pathDist(x, z);
    c.lerp(cDirt, (1 - smooth(0.6, 1.9, pd)) * 0.85);
    const fd = Math.hypot(x - P.fire.x, z - P.fire.z);
    c.lerp(cCampDirt, (1 - smooth(1.5, 4.5, fd)) * 0.8);
    const s = streamS(x, z), w = streamW(z);
    c.lerp(cMud, 1 - smooth(w + 0.4, w + 2.4, s));
    c.lerp(cPebble, 1 - smooth(w - 0.5, w + 0.5, s));
    const k = 0.92 + 0.16 * vnoise(x * 0.8, z * 0.8);
    tc[i * 3] = c.r * k; tc[i * 3 + 1] = c.g * k; tc[i * 3 + 2] = c.b * k;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ vertexColors: true }));
  terrain.receiveShadow = !!Q.shadows;
  scene.add(terrain);
  W.terrain = terrain;

  // ---------- stream ----------
  const wp = [], we = [], wi = [];
  let row = 0;
  for (let z = -150; z <= 150; z += 1.5, row++) {
    const x0 = streamX(z), w = streamW(z) + 1.5;
    wp.push(x0 - w, WATER_Y, z, x0, WATER_Y, z, x0 + w, WATER_Y, z);
    we.push(1, 0, 1);
    if (row > 0) { const a = (row - 1) * 3, b = row * 3; wi.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  wg.setAttribute('aEdge', new THREE.Float32BufferAttribute(we, 1));
  wg.setIndex(wi);
  const waterU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uSky: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uDeep: { value: new THREE.Color('#2a5048') },
    uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() },
  }]);
  const water = new THREE.Mesh(wg, new THREE.ShaderMaterial({
    uniforms: waterU, fog: true,
    vertexShader: `attribute float aEdge; varying vec3 vWorld; varying float vEdge;
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vEdge = aEdge; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; uniform vec3 uSky, uHor, uDeep, uSunDir, uSunCol; varying vec3 vWorld; varying float vEdge;
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vWorld.xz; float t = uTime;
        vec3 n = normalize(vec3(sin(p.x * 2.1 + t * 1.3) * 0.09 + sin(p.y * 3.3 - t * 2.6) * 0.08 + sin((p.x + p.y) * 5.0 - t * 3.4) * 0.04, 1.0,
                                cos(p.y * 2.7 - t * 2.3) * 0.1 + cos((p.x - p.y) * 4.1 + t * 1.7) * 0.06));
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
        vec3 refl = mix(uSky, uHor, clamp(fres * 1.6, 0.0, 1.0));
        vec3 deep = uDeep * (0.3 + 0.7 * clamp(length(uSunCol) / 1.7, 0.0, 1.0));
        vec3 c = mix(deep, refl, 0.14 + 0.7 * fres);
        vec3 H = normalize(uSunDir + V);
        c += uSunCol * pow(max(dot(n, H), 0.0), 140.0) * 1.8;
        float foam = smoothstep(0.7, 1.0, vEdge) * (0.55 + 0.45 * sin(p.y * 5.0 - t * 4.0 + p.x * 3.0));
        c = mix(c, mix(uHor, vec3(1.0), 0.4) * 0.8, foam * 0.3);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }));
  scene.add(water);
  W.waterU = waterU;

  // log bridge
  const bx = streamX(BRIDGE_Z), bw = streamW(BRIDGE_Z) + 2.4;
  const bridgeParts = [];
  for (let i = -1; i <= 1; i++) bridgeParts.push(M.part(new THREE.CylinderGeometry(0.28, 0.3, bw * 2, 8), i ? '#6b4a2c' : '#77553a', { p: [bx, 0.0, BRIDGE_Z + i * 0.55], r: [0, 0, Math.PI / 2] }));
  bridgeParts.push(M.rod([bx - bw, 0.9, BRIDGE_Z + 1.0], [bx + bw, 0.9, BRIDGE_Z + 1.0], 0.05, '#7a5a3a'));
  for (let k = -1; k <= 1; k += 2) for (let s = -1; s <= 1; s += 2) bridgeParts.push(M.rod([bx + s * bw * 0.85, -0.6, BRIDGE_Z + 1.0], [bx + s * bw * 0.85, 0.95, BRIDGE_Z + 1.0], 0.06, '#6b4a2c'));
  scene.add(M.mesh(M.merge(bridgeParts)));

  // ---------- vegetation ----------
  const R = rng(1234);
  const pines = [], oaks = [], birches = [], bushes = [], ferns = [], grass = [], flowers = [], rocks = [];
  const pineTint = [srgb(0.2, 0.36, 0.2), srgb(0.24, 0.42, 0.22), srgb(0.17, 0.32, 0.2), srgb(0.27, 0.44, 0.24)];
  const oakTint = [srgb(0.36, 0.52, 0.2), srgb(0.43, 0.58, 0.22), srgb(0.3, 0.46, 0.18), srgb(0.78, 0.6, 0.2), srgb(0.84, 0.46, 0.16), srgb(0.62, 0.62, 0.22)];
  const birchTint = [srgb(0.62, 0.7, 0.28), srgb(0.84, 0.72, 0.26), srgb(0.55, 0.66, 0.25)];
  const avoid = [P.tent, P.fire, P.board, P.chop, P.woodpile, P.blanket, P.fishRock, P.waterPt, P.spotA, P.sign, P.start];
  const free = (x, z, rr) => {
    if (streamS(x, z) < streamW(z) + 1.6) return false;
    if (Math.abs(z - BRIDGE_Z) < 3 && streamS(x, z) < streamW(z) + 5) return false;
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < rr) return false;
    return true;
  };
  const STEP = 4.3 / Math.sqrt(Q.density);
  for (let gx = -150; gx < 150; gx += STEP) for (let gz = -150; gz < 150; gz += STEP) {
    const x = gx + R() * STEP, z = gz + R() * STEP;
    const r = Math.hypot(x, z);
    if (r > 175) continue;
    let p = 0.6 + 0.25 * fbm(x * 0.04, z * 0.04, 2);
    if (r < 15) p = 0; else if (r < 22) p *= 0.35;
    if (r > 96) p = 0.95;
    if (Math.hypot(x - P.glade.x, z - P.glade.z) < 9) p = 0;
    if (pathDist(x, z) < 3.1) p = 0;
    if (Math.hypot(x - P.start.x, z - P.start.z) < 7.5) p = 0;
    if (Math.hypot(x - P.spotB.x, z - P.spotB.z) < 4) p = 0;
    if (r > 130 && R() < 0.4) p = 0; // thin out far hills
    if (R() > p || !free(x, z, 3.5)) continue;
    const y = height(x, z) - 0.15;
    const t = R(), s = 0.75 + R() * 0.65 + (r > 96 ? 0.3 : 0);
    if (t < 0.55) { pines.push({ x, y, z, s: s * 1.1, ry: R() * 6.28, c: pineTint[Math.floor(R() * 4)] }); if (r < 100) col.add(x, z, 0.4 * s, 'tree'); }
    else if (t < 0.88) { oaks.push({ x, y, z, s, ry: R() * 6.28, c: oakTint[Math.floor(R() * (R() < 0.7 ? 3 : 6))] }); if (r < 100) col.add(x, z, 0.5 * s, 'tree'); }
    else { birches.push({ x, y, z, s, ry: R() * 6.28, c: birchTint[Math.floor(R() * 3)] }); if (r < 100) col.add(x, z, 0.32 * s, 'tree'); }
  }
  // a few birches close to camp (tinder story) and the big owl oak
  [[9.5, -10], [-9, 10.5], [14, 6.5], [-12.5, -7.5]].forEach(([x, z]) => { birches.push({ x, y: height(x, z) - 0.1, z, s: 1.05, ry: R() * 6, c: birchTint[0] }); col.add(x, z, 0.35, 'tree'); });
  oaks.push({ x: P.owlTree.x, y: height(P.owlTree.x, P.owlTree.z) - 0.1, z: P.owlTree.z, s: 1.55, ry: 0.3, c: oakTint[1] });
  col.add(P.owlTree.x, P.owlTree.z, 0.75, 'tree');

  // undergrowth
  const GN = Q.grass;
  for (let i = 0; i < GN; i++) {
    let x, z;
    const mode = R();
    if (mode < 0.55) { const a = R() * 6.28, d = 3 + Math.sqrt(R()) * 22; x = Math.cos(a) * d; z = Math.sin(a) * d; }
    else if (mode < 0.8) { const zz = (R() - 0.5) * 160; const side = R() < 0.5 ? -1 : 1; x = streamX(zz) + side * (streamW(zz) + 1.2 + R() * 4); z = zz; }
    else { x = (R() - 0.5) * 170; z = (R() - 0.5) * 170; }
    if (streamS(x, z) < streamW(z) + 0.9) continue;
    if (Math.hypot(x - P.fire.x, z - P.fire.z) < 3.2 || Math.hypot(x - P.tent.x, z - P.tent.z) < 3) continue;
    if ([P.blanket, P.board, P.chop, P.woodpile].some(a => Math.hypot(x - a.x, z - a.z) < 1.9)) continue;
    if (pathDist(x, z) < 0.8) continue;
    grass.push({ x, y: height(x, z) - 0.02, z, s: 0.8 + R() * 0.7, ry: R() * 6.28, c: srgb(0.5 + R() * 0.15, 0.62 + R() * 0.12, 0.26) });
  }
  for (let i = 0; i < Q.ferns; i++) {
    const a = R() * 6.28, d = 16 + R() * 80, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!free(x, z, 2) || pathDist(x, z) < 1.2) continue;
    ferns.push({ x, y: height(x, z) - 0.03, z, s: 0.8 + R() * 0.8, ry: R() * 6.28, c: R() < 0.25 ? srgb(0.72, 0.55, 0.22) : srgb(0.36 + R() * 0.1, 0.55, 0.22) });
  }
  for (let i = 0; i < Q.bushes; i++) {
    const a = R() * 6.28, d = 14 + R() * 82, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!free(x, z, 2.5) || pathDist(x, z) < 1.8) continue;
    bushes.push({ x, y: height(x, z) - 0.05, z, s: 0.8 + R() * 0.7, ry: R() * 6.28, c: R() < 0.2 ? srgb(0.6, 0.45, 0.2) : srgb(0.28 + R() * 0.1, 0.42 + R() * 0.1, 0.18) });
  }
  for (let i = 0; i < 260; i++) {
    const a = R() * 6.28, d = 4 + Math.sqrt(R()) * 18, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!free(x, z, 2.5) || pathDist(x, z) < 1) continue;
    const fc = [srgb(1, 1, 0.95), srgb(1, 0.85, 0.3), srgb(0.75, 0.55, 1), srgb(1, 0.6, 0.75)][Math.floor(R() * 4)];
    flowers.push({ x, y: height(x, z), z, s: 0.8 + R() * 0.5, ry: R() * 6.28, c: fc });
  }
  for (let i = 0; i < Q.rocks; i++) {
    let x, z;
    if (R() < 0.45) { const zz = (R() - 0.5) * 170; x = streamX(zz) + (R() < 0.5 ? -1 : 1) * (streamW(zz) + 0.4 + R() * 2.5); z = zz; }
    else { const a = R() * 6.28, d = 14 + R() * 82; x = Math.cos(a) * d; z = Math.sin(a) * d; }
    if (pathDist(x, z) < 1.5) continue;
    let ok = true; for (const a2 of avoid) if (Math.hypot(x - a2.x, z - a2.z) < 3) ok = false;
    if (!ok) continue;
    const s = 0.5 + R() * 1.3;
    rocks.push({ x, y: height(x, z) - 0.1 * s, z, s, ry: R() * 6.28 });
    if (s > 0.7 && Math.hypot(x, z) < 100) col.add(x, z, 0.55 * s, 'rock');
  }

  const sh = !!Q.shadows;
  instancedChunks(scene, M.pineGeo(), M.MAT.tree, pines, 40, { shadow: sh });
  instancedChunks(scene, M.oakGeo(), M.MAT.tree, oaks, 40, { shadow: sh });
  instancedChunks(scene, M.birchGeo(), M.MAT.tree, birches, 40, { shadow: sh });
  instancedChunks(scene, M.bushGeo(), M.MAT.tree, bushes, 40);
  instancedChunks(scene, M.fernGeo(), M.MAT.plant, ferns, 40);
  instancedChunks(scene, M.grassGeo(), M.MAT.plant, grass, 30);
  instancedChunks(scene, M.flowerGeo(), M.MAT.plant, flowers, 30);
  instancedChunks(scene, M.rockGeo(3), M.MAT.flat, rocks, 40);

  // fallen logs & stumps for character
  const deco = [];
  [[18, -22, 0.4], [-30, 18, 1.2], [36, 8, 2.1], [-8, -40, 0.2], [24, -36, 1.0]].forEach(([x, z, a]) => {
    deco.push(M.part(new THREE.CylinderGeometry(0.3, 0.34, 4, 8), '#5e432a', { p: [x, height(x, z) + 0.22, z], r: [0, a, Math.PI / 2] }));
    col.add(x, z, 1.2, 'log');
  });
  [[12, 16], [-14, -14], [20, -8], [6, -20]].forEach(([x, z]) => {
    deco.push(M.part(new THREE.CylinderGeometry(0.35, 0.42, 0.5, 8), '#6b4a2c', { p: [x, height(x, z) + 0.2, z] }));
    deco.push(M.part(new THREE.CylinderGeometry(0.33, 0.33, 0.02, 8), '#c49a6a', { p: [x, height(x, z) + 0.46, z] }));
    col.add(x, z, 0.45, 'stump');
  });
  scene.add(M.mesh(M.merge(deco)));

  // dead tree at spot B
  const dead = M.mesh(M.deadTreeGeo());
  dead.position.set(P.spotB.x + 0.8, height(P.spotB.x, P.spotB.z) - 0.1, P.spotB.z - 0.6);
  dead.castShadow = sh; scene.add(dead);
  col.add(dead.position.x, dead.position.z, 0.55, 'tree');

  // ---------- camp ----------
  const camp = {};
  const yaw = Math.atan2(P.fire.x - P.tent.x, P.fire.z - P.tent.z);
  camp.tentYaw = yaw;
  const t1 = M.tent1(); t1.group.position.set(P.tent.x, CAMP_Y, P.tent.z); t1.group.rotation.y = yaw; scene.add(t1.group);
  const t2 = M.tent2(); t2.group.position.copy(t1.group.position); t2.group.rotation.y = yaw; t2.group.visible = false; scene.add(t2.group);
  const t3 = M.tent3(); t3.group.position.copy(t1.group.position); t3.group.rotation.y = yaw; t3.group.visible = false; scene.add(t3.group);
  [t1.group, t2.group, t3.group].forEach(g => g.traverse(o => { if (o.isMesh) { o.castShadow = sh; } }));
  camp.t1 = t1; camp.t2 = t2; camp.t3 = t3;
  camp.tentCol = col.add(P.tent.x, P.tent.z, 1.3, 'tent'); camp.tentCol.on = false;

  const fp = M.firePit(); fp.group.position.set(P.fire.x, CAMP_Y, P.fire.z); scene.add(fp.group); camp.fire = fp;
  col.add(P.fire.x, P.fire.z, 1.0, 'fire');
  const cb = M.choppingBlock(); cb.group.position.set(P.chop.x, CAMP_Y, P.chop.z); cb.group.rotation.y = -0.8; scene.add(cb.group); camp.chop = cb;
  col.add(P.chop.x, P.chop.z, 0.5, 'chop');
  const pile = M.mesh(M.woodPile()); pile.position.set(P.woodpile.x, CAMP_Y, P.woodpile.z); pile.rotation.y = 0.5; pile.visible = false; scene.add(pile); camp.pile = pile;
  const bd = M.board(); bd.position.set(P.board.x, CAMP_Y, P.board.z); bd.rotation.y = Math.atan2(-P.board.x, -P.board.z); scene.add(bd); camp.board = bd;
  col.add(P.board.x, P.board.z, 0.6, 'board');
  const sign = M.trailSign(); sign.position.set(P.sign.x, height(P.sign.x, P.sign.z), P.sign.z); sign.rotation.y = -Math.PI / 2 - 0.25; scene.add(sign);
  col.add(P.sign.x, P.sign.z, 0.25, 'sign');
  const bl = M.blanket(); bl.position.set(P.blanket.x, CAMP_Y, P.blanket.z); bl.rotation.y = 0.4; bl.visible = false; scene.add(bl); camp.blanket = bl;
  // fishing rock and rod
  const fr = M.mesh(M.rockGeo(5)); fr.scale.set(1.5, 0.6, 1.5); fr.position.set(P.fishRock.x, height(P.fishRock.x, P.fishRock.z) - 0.05, P.fishRock.z); scene.add(fr);
  const rodProp = M.mesh(M.fishingRod()); rodProp.position.set(P.fishRock.x + 1.1, height(P.fishRock.x + 1.1, P.fishRock.z + 0.6), P.fishRock.z + 0.6); rodProp.rotation.set(0.15, 0, -0.42); scene.add(rodProp); camp.rodProp = rodProp;
  // bucket/kettle spot marker stones at the water point
  const ws = M.mesh(M.merge([0, 1, 2].map(i => { const r = M.rockGeo(30 + i); r.scale(0.5, 0.5, 0.5); r.translate(Math.cos(i * 2) * 0.6, 0, Math.sin(i * 2) * 0.6); return r; })));
  ws.position.set(P.waterPt.x + 0.5, height(P.waterPt.x + 0.5, P.waterPt.z), P.waterPt.z); scene.add(ws);

  // upgrades (hidden until built)
  const up = {};
  const lan = M.lanternPost(); lan.group.position.set(1.4, CAMP_Y, -1.6); lan.group.rotation.y = 2.2; up.lantern = lan.group; up.lanternGlow = lan.glow;
  const bench = M.mesh(M.logBench(2.2)); bench.position.set(P.fire.x + 0.2, CAMP_Y, P.fire.z + 2.4); up.bench = bench;
  const posts = M.mesh(M.merge([[-5, -7.5], [3.5, -8.8], [7.8, -2], [6.8, 6.2], [-5.6, -1.2]].map(([x, z]) => M.part(new THREE.CylinderGeometry(0.05, 0.06, 2.5, 5), '#5c3d22', { p: [x, 1.25, z] }))));
  posts.position.y = CAMP_Y; up.posts = posts;
  const bunt = M.mesh(M.bunting([[-5.6, 2.35, -1.2], [-5, 2.35, -7.5], [3.5, 2.35, -8.8]]), M.MAT.flatDS); bunt.position.y = CAMP_Y; up.bunting = bunt;
  const fl = M.stringLights([[3.5, 2.25, -8.8], [7.8, 2.25, -2], [6.8, 2.25, 6.2]], 0.4); fl.position.y = CAMP_Y; up.lights = fl;
  const chairs = new THREE.Group();
  const ch1 = M.mesh(M.chair('#2f6f9a')); ch1.position.set(P.fire.x - 2.1, 0, P.fire.z + 0.8); ch1.rotation.y = Math.atan2(2.1, -0.8);
  const ch2 = M.mesh(M.chair('#b0442e')); ch2.position.set(P.fire.x + 2.2, 0, P.fire.z + 0.6); ch2.rotation.y = Math.atan2(-2.2, -0.6);
  chairs.add(ch1, ch2, Object.assign(M.rug(), {})); chairs.children[2].position.set(P.tent.x + 0.9, 0.035, P.tent.z + 2.6);
  chairs.position.y = CAMP_Y; up.chairs = chairs;
  const ham = new THREE.Group();
  ham.add(M.mesh(M.merge([
    M.rod([-7.2, 0, -9.6], [-7.2, 1.9, -9.6], 0.07, '#6b4a2c'), M.rod([-9.8, 0, -6.6], [-9.8, 1.9, -6.6], 0.07, '#6b4a2c'),
    M.rod([-7.2, 0, -9.6], [-7.6, 1.6, -9.0], 0.05, '#6b4a2c'), M.rod([-9.8, 0, -6.6], [-9.3, 1.6, -7.2], 0.05, '#6b4a2c'),
  ])));
  ham.add(M.mesh(M.hammock([-7.2, 1.8, -9.6], [-9.8, 1.8, -6.6]), M.MAT.flatDS));
  ham.position.y = CAMP_Y; up.hammock = ham;
  for (const k of ['lantern', 'bench', 'posts', 'bunting', 'lights', 'chairs', 'hammock']) { up[k].visible = false; scene.add(up[k]); }
  camp.up = up;
  W.camp = camp;

  // ---------- particles: fire, embers, fireflies, golden motes ----------
  W.fx = makeFx(scene, Q);

  // ---------- objective beacon ----------
  const beamU = { uTime: { value: 0 }, uCol: { value: new THREE.Color('#ffd27a') }, uA: { value: 1 } };
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 9, 10, 1, true), new THREE.ShaderMaterial({
    uniforms: beamU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying float vY; void main(){ vY = position.y / 9.0 + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime, uA; uniform vec3 uCol; varying float vY; void main(){ float a = (1.0 - vY) * (0.55 + 0.25 * sin(uTime * 3.0 - vY * 8.0)) * uA; gl_FragColor = vec4(uCol * a, 1.0); }`,
  }));
  beam.renderOrder = 5;
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshBasicMaterial({ color: '#ffe08a', fog: false }));
  const dglow = M.glowSprite('#ffcf6a', 1.6, 0.9);
  const beacon = new THREE.Group(); beacon.add(beam, diamond, dglow); beam.position.y = 4.5; beacon.visible = false;
  scene.add(beacon);
  W.beacon = { group: beacon, beam, diamond, dglow, u: beamU };

  // ---------- sky ----------
  W.sky = createSky(scene, Q.far);

  W.update = (dt, t, h, camera, px) => {
    const env = computeEnv(h);
    scene.fog.color.copy(env.fog);
    scene.fog.near = lerp(Q.far * 0.22, Q.far * 0.12, env.night);
    scene.fog.far = lerp(Q.far * 0.86, Q.far * 0.62, env.night);
    hemi.color.copy(env.hs); hemi.groundColor.copy(env.hg); hemi.intensity = env.hi;
    sun.color.copy(env.sun); sun.intensity = env.sunI;
    sun.position.copy(camera.position).addScaledVector(env.lightDir, 80);
    sun.target.position.copy(camera.position);
    W.sky.update(env, camera, t, px);
    waterU.uTime.value = t; waterU.uSky.value.copy(env.top); waterU.uHor.value.copy(env.hor);
    waterU.uSunDir.value.copy(env.night > 0.5 ? env.moonDir : env.sunDir);
    waterU.uSunCol.value.copy(env.sun).multiplyScalar(env.night > 0.5 ? 0.5 : env.sv * 1.2);
    M.WIND.value = t;
    W.fx.update(dt, t, env, camera);
    beamU.uTime.value = t;
    if (beacon.visible) {
      diamond.position.y = 2.2 + Math.sin(t * 2.5) * 0.18; diamond.rotation.y = t * 1.5; dglow.position.y = diamond.position.y;
      const d = camera.position.distanceTo(beacon.position);
      beamU.uA.value = clamp((d - 3) / 9, 0.08, 1) * (0.55 + env.night * 0.45);
    }
    up.lanternGlow.material.opacity = 0.25 + env.night * 0.75;
    camp.t3.glow.material.opacity = env.night * 0.8;
    return env;
  };
  return W;
}

// ---------- particle systems ----------
function pointsMat(extraVert, opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uPx: { value: 1 }, uMax: { value: opts.max || 44 }, uTime: { value: 0 }, uA: { value: 1 }, uCol: { value: new THREE.Color(opts.color || '#ffffff') }, uCam: { value: new THREE.Vector3() } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute float aSize; attribute vec3 aColor; attribute float aSeed; uniform float uPx, uTime, uMax; uniform vec3 uCam; varying vec3 vC; varying float vK;
      void main(){ vec3 p = position; vC = aColor; vK = 1.0; ${extraVert}
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(aSize * uPx * (60.0 / -mv.z), uMax * uPx); vK *= smoothstep(0.25, 1.2, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uA; varying vec3 vC; varying float vK; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(vC * a * uA * vK, 1.0); }`,
  });
}
function makeFx(scene, Q) {
  const fx = {};
  // fire flames: CPU particles
  const FN = 46;
  const fg = new THREE.BufferGeometry();
  const fpos = new Float32Array(FN * 3), fsize = new Float32Array(FN), fcol = new Float32Array(FN * 3), fseed = new Float32Array(FN);
  fg.setAttribute('position', new THREE.BufferAttribute(fpos, 3)); fg.setAttribute('aSize', new THREE.BufferAttribute(fsize, 1));
  fg.setAttribute('aColor', new THREE.BufferAttribute(fcol, 3)); fg.setAttribute('aSeed', new THREE.BufferAttribute(fseed, 1));
  const fmat = pointsMat('', { max: 700 });
  const flames = new THREE.Points(fg, fmat); flames.frustumCulled = false; flames.renderOrder = 6;
  flames.position.set(P.fire.x, CAMP_Y + 0.12, P.fire.z);
  scene.add(flames);
  const parts = Array.from({ length: FN }, () => ({ life: Math.random(), x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ember: false }));
  fx.fire = { level: 0, target: 0, sparks: 0 }; // level 0..1 flame size
  const cA = new THREE.Color('#ffe28a'), cB = new THREE.Color('#ff7a2a'), cC = new THREE.Color('#9a1e10'), tmp = new THREE.Color();

  // fireflies
  const NF = Q.fireflies;
  const ffg = new THREE.BufferGeometry();
  const ffp = [], ffs = [], ffc = [], ffd = [];
  for (let i = 0; i < NF; i++) {
    const a = Math.random() * 6.28, d = 6 + Math.random() * 30;
    let x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (i % 3 === 0) { z = (Math.random() - 0.5) * 60; x = streamX(z) + (Math.random() - 0.5) * 10; }
    ffp.push(x, height(x, z) + 0.6 + Math.random() * 2, z); ffs.push(2.2 + Math.random() * 1.5); ffc.push(0.75, 1.0, 0.35); ffd.push(Math.random() * 100);
  }
  ffg.setAttribute('position', new THREE.Float32BufferAttribute(ffp, 3)); ffg.setAttribute('aSize', new THREE.Float32BufferAttribute(ffs, 1));
  ffg.setAttribute('aColor', new THREE.Float32BufferAttribute(ffc, 3)); ffg.setAttribute('aSeed', new THREE.Float32BufferAttribute(ffd, 1));
  const ffm = pointsMat(`p += vec3(sin(uTime * 0.6 + aSeed) * 0.9, sin(uTime * 0.9 + aSeed * 1.7) * 0.4, cos(uTime * 0.5 + aSeed * 0.7) * 0.9); vK = smoothstep(0.2, 1.0, sin(uTime * 1.7 + aSeed * 3.1) * 0.5 + 0.5);`);
  const flies = new THREE.Points(ffg, ffm); flies.frustumCulled = false; scene.add(flies);

  // golden dust motes that float around the camera
  const NM = Q.motes;
  const mg = new THREE.BufferGeometry();
  const mp = [], ms = [], mc = [], md = [];
  for (let i = 0; i < NM; i++) { mp.push(Math.random(), Math.random(), Math.random()); ms.push(0.5 + Math.random() * 0.7); mc.push(1, 0.85, 0.55); md.push(Math.random() * 100); }
  mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); mg.setAttribute('aSize', new THREE.Float32BufferAttribute(ms, 1));
  mg.setAttribute('aColor', new THREE.Float32BufferAttribute(mc, 3)); mg.setAttribute('aSeed', new THREE.Float32BufferAttribute(md, 1));
  const mm = pointsMat(`vec3 box = vec3(24.0, 7.0, 24.0); vec3 q = p + vec3(uTime * 0.01 + sin(aSeed + uTime * 0.2) * 0.02, uTime * 0.006, uTime * 0.008); p = uCam + (fract(q - uCam / box) - 0.5) * box; p.y = uCam.y - 1.0 + fract(q.y) * 5.0; vK = 0.5 + 0.5 * sin(uTime * 1.3 + aSeed * 5.0);`);
  const motes = new THREE.Points(mg, mm); motes.frustumCulled = false; scene.add(motes);

  // generic item glows (collectibles)
  const GL = 200;
  const gg = new THREE.BufferGeometry();
  const gp = new Float32Array(GL * 3), gs = new Float32Array(GL), gc = new Float32Array(GL * 3), gd = new Float32Array(GL);
  for (let i = 0; i < GL; i++) { gp[i * 3 + 1] = -999; gd[i] = Math.random() * 10; }
  gg.setAttribute('position', new THREE.BufferAttribute(gp, 3)); gg.setAttribute('aSize', new THREE.BufferAttribute(gs, 1));
  gg.setAttribute('aColor', new THREE.BufferAttribute(gc, 3)); gg.setAttribute('aSeed', new THREE.BufferAttribute(gd, 1));
  const gm = pointsMat(`vK = 0.6 + 0.4 * sin(uTime * 3.0 + aSeed);`);
  const glows = new THREE.Points(gg, gm); glows.frustumCulled = false; glows.renderOrder = 4; scene.add(glows);
  let gCount = 0;
  fx.addGlow = (x, y, z, color = '#ffe08a', size = 9) => {
    const i = gCount++; const c = new THREE.Color(color);
    gp[i * 3] = x; gp[i * 3 + 1] = y; gp[i * 3 + 2] = z; gs[i] = size; gc[i * 3] = c.r; gc[i * 3 + 1] = c.g; gc[i * 3 + 2] = c.b;
    gg.attributes.position.needsUpdate = gg.attributes.aSize.needsUpdate = gg.attributes.aColor.needsUpdate = true;
    return i;
  };
  fx.setGlow = (i, on) => { gs[i] = on ? Math.abs(gs[i]) || 9 : -Math.abs(gs[i]); gg.attributes.aSize.needsUpdate = true; };
  fx.moveGlow = (i, x, y, z) => { gp[i * 3] = x; gp[i * 3 + 1] = y; gp[i * 3 + 2] = z; gg.attributes.position.needsUpdate = true; };

  // puffs: steam / smoke / sparkles at a point (short bursts)
  const PN = 40;
  const pg = new THREE.BufferGeometry();
  const pp = new Float32Array(PN * 3), ps = new Float32Array(PN), pc = new Float32Array(PN * 3), pd = new Float32Array(PN);
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aSize', new THREE.BufferAttribute(ps, 1));
  pg.setAttribute('aColor', new THREE.BufferAttribute(pc, 3)); pg.setAttribute('aSeed', new THREE.BufferAttribute(pd, 1));
  const pmat = pointsMat(''); const puffs = new THREE.Points(pg, pmat); puffs.frustumCulled = false; puffs.renderOrder = 7; scene.add(puffs);
  const pl = Array.from({ length: PN }, () => ({ t: 0, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, c: new THREE.Color(), s: 1 }));
  let pi = 0;
  fx.burst = (x, y, z, color = '#ffd27a', n = 12, speed = 1.5, size = 5, life = 0.9, up = 1) => {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const p = pl[pi = (pi + 1) % PN];
      p.t = 0; p.life = life * (0.6 + Math.random() * 0.6); p.x = x; p.y = y; p.z = z;
      const a = Math.random() * 6.28, sp = speed * (0.4 + Math.random() * 0.8);
      p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = up * speed * (0.5 + Math.random()); p.c.copy(c); p.s = size * (0.6 + Math.random() * 0.7);
    }
  };

  fx.update = (dt, t, env, camera) => {
    const px = fmat.uniforms.uPx.value;
    for (const m of [ffm, mm, gm, pmat]) { m.uniforms.uTime.value = t; m.uniforms.uPx.value = px; }
    ffm.uniforms.uA.value = env.ff; flies.visible = env.ff > 0.02;
    mm.uniforms.uA.value = env.motes * 0.55; mm.uniforms.uCam.value.copy(camera.position); motes.visible = env.motes > 0.02;
    mm.uniforms.uCol.value.copy(env.sun);
    gm.uniforms.uA.value = 0.9;
    // fire
    const F = fx.fire;
    F.level += (F.target - F.level) * Math.min(1, dt * 0.8);
    flames.visible = F.level > 0.01 || F.sparks > 0;
    if (flames.visible) {
      for (let i = 0; i < FN; i++) {
        const p = parts[i];
        p.life += dt * (p.ember ? 0.5 : 1.6);
        if (p.life >= 1) {
          p.life = 0; p.ember = i % 6 === 0;
          const r = 0.25 * Math.sqrt(Math.random()) * (0.5 + F.level * 0.6), a = Math.random() * 6.28;
          p.x = Math.cos(a) * r; p.z = Math.sin(a) * r; p.y = 0.05;
          p.vx = (Math.random() - 0.5) * (p.ember ? 0.5 : 0.15); p.vz = (Math.random() - 0.5) * (p.ember ? 0.5 : 0.15);
          p.vy = p.ember ? 0.8 + Math.random() * 0.8 : 0.5 + Math.random() * 0.6;
        }
        p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt * (0.6 + F.level);
        p.x *= p.ember ? 1 : 1 - dt * 1.2; p.z *= p.ember ? 1 : 1 - dt * 1.2;
        fpos[i * 3] = p.x + (p.ember ? Math.sin(t * 3 + i) * 0.1 : 0); fpos[i * 3 + 1] = p.y; fpos[i * 3 + 2] = p.z;
        const L = p.life;
        if (p.ember) { fsize[i] = 1.2 * F.level; tmp.copy(cB); }
        else { fsize[i] = (1 - L) * 11 * (0.3 + F.level * 0.9); tmp.copy(cA).lerp(cB, Math.min(1, L * 1.6)); if (L > 0.6) tmp.lerp(cC, (L - 0.6) * 2.5); }
        const k = F.level < 0.05 ? 0 : 1;
        fcol[i * 3] = tmp.r * k; fcol[i * 3 + 1] = tmp.g * k; fcol[i * 3 + 2] = tmp.b * k;
      }
      fg.attributes.position.needsUpdate = fg.attributes.aSize.needsUpdate = fg.attributes.aColor.needsUpdate = true;
    }
    // puffs
    for (let i = 0; i < PN; i++) {
      const p = pl[i];
      if (p.t < p.life) {
        p.t += dt; const k = p.t / p.life;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= dt * 0.6 * (p.vy > 0 ? 0.3 : 1);
        pp[i * 3] = p.x; pp[i * 3 + 1] = p.y; pp[i * 3 + 2] = p.z; ps[i] = p.s * (1 - k * 0.5);
        const a = k < 1 ? 1 - k : 0; pc[i * 3] = p.c.r * a; pc[i * 3 + 1] = p.c.g * a; pc[i * 3 + 2] = p.c.b * a;
      } else ps[i] = 0;
    }
    pg.attributes.position.needsUpdate = pg.attributes.aSize.needsUpdate = pg.attributes.aColor.needsUpdate = true;
  };
  fx.setPx = px => { for (const m of [fmat, ffm, mm, gm, pmat]) m.uniforms.uPx.value = px; };
  return fx;
}
