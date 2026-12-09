// Procedural low-poly models. Every model is merged into as few meshes as possible
// (vertex colours + one shared material) to keep draw calls low on weak phones.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { col, rng, vnoise } from './util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
export const WIND = { value: 0 };

// ---------- materials ----------
function patch(mat, wind, key) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = WIND;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTint;\nuniform float uTime;')
      .replace('#include <color_vertex>', `
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
  vColor = vec3(1.0);
#endif
#ifdef USE_COLOR
  vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.xyz *= mix(vec3(1.0), instanceColor.xyz, aTint);
#endif`);
    if (wind > 0) {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#else
  vec3 ip = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
#endif
  float wph = ip.x * 0.21 + ip.z * 0.17;
  float wk = ${wind.toFixed(3)} * aTint * max(position.y, 0.0);
  transformed.x += sin(uTime * 1.4 + wph) * wk;
  transformed.z += cos(uTime * 1.1 + wph * 1.3) * wk * 0.7;`);
    }
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
export const MAT = {
  flat: patch(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 0, 'flat'),
  flatDS: patch(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), 0, 'flatDS'),
  tree: patch(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 0.035, 'tree'),
  plant: patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.35, 'plant'),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
};

// ---------- geometry helpers ----------
export function part(g, color, o = {}) {
  if (g.index) g = g.toNonIndexed();
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.uv1) g.deleteAttribute('uv1');
  const n = g.attributes.position.count;
  const c = color instanceof THREE.Color ? color : col(color);
  const ca = new Float32Array(n * 3);
  g.computeBoundingBox();
  const bb = g.boundingBox, span = (bb.max.y - bb.min.y) || 1;
  for (let i = 0; i < n; i++) {
    let k = 1;
    if (o.shade) k = o.shade[0] + (o.shade[1] - o.shade[0]) * ((g.attributes.position.getY(i) - bb.min.y) / span);
    ca[i * 3] = c.r * k; ca[i * 3 + 1] = c.g * k; ca[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
  g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(o.tint ?? 0), 1));
  if (o.s !== undefined || o.r || o.p) {
    _e.set(...(o.r || [0, 0, 0])); _q.setFromEuler(_e);
    const s = o.s ?? 1; _s.set(...(Array.isArray(s) ? s : [s, s, s]));
    _p.set(...(o.p || [0, 0, 0]));
    _m.compose(_p, _q, _s); g.applyMatrix4(_m);
  }
  return g;
}
export function merge(parts) { const g = mergeGeometries(parts); g.computeBoundingSphere(); return g; }
export function mesh(geo, mat = MAT.flat) { const m = new THREE.Mesh(geo, mat); return m; }

// a thin cylinder between two points
export function rod(a, b, r, color, o = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = part(new THREE.CylinderGeometry(o.r2 ?? r, r, len, o.seg ?? 5), color, { tint: o.tint }); // r at a, r2 at b
  const mid = A.clone().add(B).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  return g;
}

// raw triangles -> coloured geometry (pts are [x,y,z] triplets, 3 per triangle)
export function tris(pts, color) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flat()), 3));
  g.computeVertexNormals();
  return part(g, color);
}
function quad(a, b, c, d) { return [a, b, c, a, c, d]; }

// ---------- trees & plants ----------
export function pineGeo() {
  return merge([
    part(new THREE.CylinderGeometry(0.13, 0.24, 2.4, 6), '#5b3a22', { p: [0, 1.2, 0] }),
    part(new THREE.ConeGeometry(2.0, 2.6, 7), '#ffffff', { p: [0, 2.9, 0], shade: [0.62, 1.0], tint: 1 }),
    part(new THREE.ConeGeometry(1.55, 2.3, 7), '#ffffff', { p: [0, 4.0, 0], r: [0, 0.4, 0], shade: [0.66, 1.05], tint: 1 }),
    part(new THREE.ConeGeometry(1.05, 2.0, 7), '#ffffff', { p: [0, 5.0, 0], r: [0, 0.9, 0], shade: [0.7, 1.12], tint: 1 }),
  ]);
}
export function oakGeo() {
  return merge([
    part(new THREE.CylinderGeometry(0.22, 0.36, 3.0, 6), '#5a3d26', { p: [0, 1.5, 0] }),
    part(new THREE.CylinderGeometry(0.08, 0.14, 1.6, 5), '#5a3d26', { p: [0.5, 2.9, 0.1], r: [0, 0, -0.7] }),
    part(new THREE.IcosahedronGeometry(1.9, 0), '#ffffff', { p: [0, 4.1, 0], shade: [0.62, 1.0], tint: 1 }),
    part(new THREE.IcosahedronGeometry(1.45, 0), '#ffffff', { p: [1.2, 3.6, 0.5], shade: [0.62, 1.0], tint: 1 }),
    part(new THREE.IcosahedronGeometry(1.35, 0), '#ffffff', { p: [-1.1, 3.7, -0.4], shade: [0.62, 1.0], tint: 1 }),
    part(new THREE.IcosahedronGeometry(1.2, 0), '#ffffff', { p: [0.2, 5.1, -0.3], shade: [0.7, 1.08], tint: 1 }),
  ]);
}
export function birchGeo() {
  const trunk = part(new THREE.CylinderGeometry(0.11, 0.17, 4.4, 6, 6), '#e9e4d8', { p: [0, 2.2, 0] });
  const c = trunk.attributes.color, p = trunk.attributes.position;
  for (let i = 0; i < c.count; i++) {
    const k = vnoise(p.getY(i) * 3.1 + p.getX(i) * 9, p.getZ(i) * 9);
    if (k > 0.35) c.setXYZ(i, 0.13, 0.12, 0.11);
  }
  return merge([trunk,
    part(new THREE.IcosahedronGeometry(1.2, 0), '#ffffff', { p: [0, 4.5, 0], s: [1, 1.3, 1], shade: [0.66, 1], tint: 1 }),
    part(new THREE.IcosahedronGeometry(0.9, 0), '#ffffff', { p: [0.5, 3.7, 0.3], shade: [0.66, 1], tint: 1 }),
    part(new THREE.IcosahedronGeometry(0.8, 0), '#ffffff', { p: [-0.4, 5.3, -0.2], shade: [0.66, 1], tint: 1 }),
  ]);
}
export function deadTreeGeo() {
  const c = '#6f675e';
  return merge([
    part(new THREE.CylinderGeometry(0.28, 0.52, 7, 7), c, { p: [0, 3.5, 0] }),
    rod([0, 5, 0], [1.9, 6.4, 0.2], 0.15, c, { r2: 0.08 }),
    rod([0, 4.2, 0], [-1.8, 5.2, 0.5], 0.14, c, { r2: 0.07 }),
    rod([0, 6.2, 0], [0.4, 7.6, -1.3], 0.12, c, { r2: 0.06 }),
    rod([1.2, 5.9, 0.1], [1.5, 4.6, 0.3], 0.05, c),           // dangling broken branch
    rod([-1.1, 4.8, 0.3], [-1.7, 6.0, -0.2], 0.05, c),
  ]);
}
export function bushGeo() {
  return merge([
    part(new THREE.IcosahedronGeometry(0.75, 0), '#ffffff', { p: [0, 0.42, 0], s: [1, 0.75, 1], shade: [0.55, 1], tint: 1 }),
    part(new THREE.IcosahedronGeometry(0.55, 0), '#ffffff', { p: [0.55, 0.33, 0.2], shade: [0.55, 1], tint: 1 }),
    part(new THREE.IcosahedronGeometry(0.5, 0), '#ffffff', { p: [-0.45, 0.3, -0.25], shade: [0.55, 1], tint: 1 }),
  ]);
}
export function rockGeo(seed = 1) {
  const g = new THREE.DodecahedronGeometry(0.7, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.28 * vnoise(x * 2.3 + seed * 7.1, z * 2.3 + y * 1.7);
    p.setXYZ(i, x * k, y * k * 0.62, z * k);
  }
  g.computeVertexNormals();
  const r = part(g, '#8a8780', { shade: [0.75, 1.1] });
  const c = r.attributes.color;
  for (let i = 0; i < c.count; i++) if (p.getY(i) > 0.18) c.setXYZ(i, 0.33, 0.42, 0.2); // moss on top
  return r;
}
export function grassGeo(seed = 7) {
  const pos = [], cl = [], nm = [];
  const r = rng(seed);
  for (let b = 0; b < 6; b++) {
    const a = r() * Math.PI * 2, d = r() * 0.14, h = 0.26 + r() * 0.32, w = 0.045;
    const bx = Math.cos(a) * d, bz = Math.sin(a) * d, lean = 0.1 + r() * 0.12;
    const tx = bx + Math.cos(a) * lean, tz = bz + Math.sin(a) * lean;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, h, tz);
    cl.push(0.42, 0.5, 0.4, 0.42, 0.5, 0.4, 1.2, 1.15, 0.9);
    nm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(1), 1));
  g.computeBoundingSphere();
  return g;
}
export function fernGeo() {
  const pos = [], cl = [], nm = [];
  const N = 7, SEG = 4;
  for (let f = 0; f < N; f++) {
    const a = (f / N) * Math.PI * 2 + 0.3 * Math.sin(f * 5.3);
    const L = 0.75 + 0.2 * Math.sin(f * 2.1);
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const P = t => { const w = 0.13 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.01; return [dx * L * t, 0.55 * Math.sin(t * 2.2) * (1 - t * 0.3), dz * L * t, w]; };
    for (let s = 0; s < SEG; s++) {
      const [x0, y0, z0, w0] = P(s / SEG), [x1, y1, z1, w1] = P((s + 1) / SEG);
      const A = [x0 - px * w0, y0, z0 - pz * w0], B = [x0 + px * w0, y0, z0 + pz * w0], C = [x1 + px * w1, y1, z1 + pz * w1], D = [x1 - px * w1, y1, z1 - pz * w1];
      const k0 = 0.55 + 0.5 * s / SEG, k1 = 0.55 + 0.5 * (s + 1) / SEG;
      pos.push(...A, ...B, ...C, ...A, ...C, ...D);
      cl.push(k0, k0, k0, k0, k0, k0, k1, k1, k1, k0, k0, k0, k1, k1, k1, k1, k1, k1);
      for (let i = 0; i < 6; i++) nm.push(0, 1, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(1), 1));
  g.computeBoundingSphere();
  return g;
}
export function flowerGeo() {
  const parts = [];
  const r = rng(3);
  for (let i = 0; i < 5; i++) {
    const x = (r() - 0.5) * 0.4, z = (r() - 0.5) * 0.4, h = 0.18 + r() * 0.2;
    parts.push(rod([x, 0, z], [x, h, z], 0.008, '#4e7a2c'));
    parts.push(part(new THREE.IcosahedronGeometry(0.045, 0), '#ffffff', { p: [x, h, z], tint: 1 }));
  }
  return merge(parts);
}

// ---------- canvas textures ----------
export function signTexture(lines, w = 512, h = 256, opt = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9a6a3c'); g.addColorStop(1, '#7a5030');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.strokeStyle = 'rgba(60,35,15,0.35)'; x.lineWidth = 3;
  for (let i = 1; i < 6; i++) { x.beginPath(); x.moveTo(0, (h / 6) * i + Math.sin(i) * 4); x.bezierCurveTo(w / 3, (h / 6) * i + 8, (2 * w) / 3, (h / 6) * i - 8, w, (h / 6) * i); x.stroke(); }
  x.strokeStyle = '#4b2e16'; x.lineWidth = 14; x.strokeRect(7, 7, w - 14, h - 14);
  x.fillStyle = '#fff4dc'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const fs = opt.size || 64;
  lines.forEach((t, i) => { x.font = `bold ${i === 0 ? fs : fs * 0.6}px "Baloo 2", "Trebuchet MS", sans-serif`; x.fillText(t, w / 2, h / 2 + (i - (lines.length - 1) / 2) * fs * 0.95); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  return t;
}
export function plaidTexture(a = '#b8322a', b = '#2f4f7a') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = a; x.fillRect(0, 0, 128, 128);
  x.fillStyle = b; x.globalAlpha = 0.55;
  for (let i = 0; i < 128; i += 32) { x.fillRect(i, 0, 12, 128); x.fillRect(0, i, 128, 12); }
  x.globalAlpha = 0.35; x.fillStyle = '#f3e3b0';
  for (let i = 16; i < 128; i += 32) { x.fillRect(i, 0, 3, 128); x.fillRect(0, i, 128, 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
let _glowTex;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}
export function glowSprite(color = '#ffcc77', size = 1, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  s.scale.setScalar(size);
  return s;
}

// ---------- tents ----------
export function tent1() {
  const g = new THREE.Group();
  const F = [0, 1.3, 1.15], B = [0, 1.3, -1.15];
  const LF = [-1.05, 0.03, 1.2], RF = [1.05, 0.03, 1.2], LB = [-1.05, 0.03, -1.2], RB = [1.05, 0.03, -1.2];
  const sheet = mesh(part(new THREE.BoxGeometry(2.4, 0.03, 2.7), '#3f4b3b', { p: [0, 0.02, 0] }));
  const poles = mesh(merge([
    rod([0, 0, 1.17], F, 0.025, '#a9afb5'), rod([0, 0, -1.17], B, 0.025, '#a9afb5'), rod(F, B, 0.02, '#a9afb5'),
  ]));
  const fabric = mesh(merge([
    tris([...quad(LF, F, B, LB), ...quad(RF, RB, B, F), LB, B, RB], '#4f8a3c'),
    tris([LF, [-0.28, 0.03, 1.27], F, RF, F, [0.28, 0.03, 1.27]], '#d9a441'),
    tris([[-0.27, 0.04, 1.2], [0.27, 0.04, 1.2], [0, 1.25, 1.14]], '#1c1a16'),
  ]), MAT.flatDS);
  const pegs = [[-1.1, 1.25], [1.1, 1.25], [-1.1, -1.25], [1.1, -1.25]].map(([x, z]) => {
    const m = mesh(merge([part(new THREE.CylinderGeometry(0.03, 0.008, 0.34, 4), '#c7ccd1', { p: [0, 0.17, 0] }),
      part(new THREE.BoxGeometry(0.08, 0.03, 0.03), '#c7ccd1', { p: [0, 0.34, 0] })]));
    m.position.set(x, 0.25, z); return m;
  });
  const ropes = [1, -1].map(s => mesh(merge([
    rod(s > 0 ? F : B, [0, 0.03, 2.4 * s], 0.012, '#efe3c4'),
    rod([0, 0, 2.4 * s], [0, 0.18, 2.4 * s], 0.025, '#c7ccd1'),
  ])));
  const inside = mesh(merge([
    part(new THREE.BoxGeometry(0.7, 0.05, 1.9), '#3b6fb6', { p: [0, 0.06, -0.1] }),
    part(new THREE.CapsuleGeometry(0.26, 1.2, 3, 8), '#c0442e', { p: [0, 0.3, -0.2], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.75] }),
    part(new THREE.BoxGeometry(0.42, 0.14, 0.28), '#e8e2cf', { p: [0, 0.18, -0.92] }),
  ]));
  [sheet, poles, fabric, ...pegs, ...ropes, inside].forEach(m => g.add(m));
  return { group: g, sheet, poles, fabric, pegs, ropes, inside };
}

export function tent2() {
  const g = new THREE.Group();
  const dome = new THREE.SphereGeometry(1.75, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
  dome.scale(1.05, 0.78, 1.15);
  const d = part(dome, '#ffffff');
  const p = d.attributes.position, c = d.attributes.color;
  const A = col('#e2782c'), Bc = col('#2f8f8c'), T = col('#f0d39a');
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const seg = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 10);
    const k = cy > 1.15 ? T : seg % 2 ? A : Bc;
    for (let j = 0; j < 3; j++) c.setXYZ(i + j, k.r, k.g, k.b);
  }
  const ap = [0, 1.1, 1.75], L = [-0.95, 0.03, 1.55], R = [0.95, 0.03, 1.55], Fr = [0, 0.03, 2.75];
  const body = mesh(merge([
    d,
    tris([L, ap, Fr, R, Fr, ap], '#2f8f8c'),
    tris([[-0.25, 0.05, 2.5], [0.25, 0.05, 2.5], [0, 0.85, 2.05]], '#1c1a16'),
    part(new THREE.BoxGeometry(3.6, 0.03, 3.9), '#3f4b3b', { p: [0, 0.015, 0.3] }),
    part(new THREE.TorusGeometry(1.78, 0.03, 4, 18, Math.PI), '#d8dde2', { r: [0, Math.PI / 4, 0], s: [1.05, 0.79, 1] }),
    part(new THREE.TorusGeometry(1.78, 0.03, 4, 18, Math.PI), '#d8dde2', { r: [0, -Math.PI / 4, 0], s: [1.05, 0.79, 1] }),
    ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => rod([sx * 1.2, 0.9, sz * 1.1], [sx * 2.6, 0.03, sz * 2.4], 0.012, '#efe3c4')),
    part(new THREE.BoxGeometry(0.7, 0.05, 1.9), '#3b6fb6', { p: [0.3, 0.06, -0.2] }),
    part(new THREE.CapsuleGeometry(0.26, 1.2, 3, 8), '#7a3db0', { p: [0.3, 0.3, -0.3], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.75] }),
    part(new THREE.BoxGeometry(0.3, 0.32, 0.2), '#5a4632', { p: [-0.5, 0.18, 2.2] }), // boots in the porch
  ]), MAT.flatDS);
  g.add(body);
  return { group: g };
}

export function tent3() {
  const g = new THREE.Group();
  const body = mesh(merge([
    part(new THREE.CylinderGeometry(2.45, 2.45, 1.05, 16, 1, true), '#efe6d2', { p: [0, 0.52, 0] }),
    part(new THREE.ConeGeometry(2.7, 2.1, 16, 1, true), '#f4ecdb', { p: [0, 2.08, 0], shade: [0.85, 1.05] }),
    part(new THREE.CircleGeometry(2.45, 16), '#6b5a44', { p: [0, 0.03, 0], r: [-Math.PI / 2, 0, 0] }),
    part(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 5), '#7a5a3a', { p: [0, 3.25, 0] }),
    part(new THREE.PlaneGeometry(1.05, 1.7), '#1c1a16', { p: [0, 0.85, 2.47] }),
    part(new THREE.CylinderGeometry(0.11, 0.11, 1.5, 6), '#e6dcc4', { p: [-0.62, 0.8, 2.47] }),
    part(new THREE.CylinderGeometry(0.11, 0.11, 1.5, 6), '#e6dcc4', { p: [0.62, 0.8, 2.47] }),
    part(new THREE.CircleGeometry(1.4, 12), '#a8443a', { p: [0, 0.05, 0.4], r: [-Math.PI / 2, 0, 0] }),
    ...Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      return rod([Math.cos(a) * 2.6, 1.05, Math.sin(a) * 2.6], [Math.cos(a) * 4.0, 0.03, Math.sin(a) * 4.0], 0.012, '#efe3c4');
    }),
  ]), MAT.flatDS);
  g.add(body);
  // fairy lights around the eaves
  const bulbs = [], pal = ['#ffd36b', '#ff9e5e', '#ff7fb0', '#8fe3ff', '#b9ff8a'];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2, sag = 0.08 * Math.abs(Math.sin(a * 4));
    bulbs.push(part(new THREE.IcosahedronGeometry(0.06, 0), pal[i % 5], { p: [Math.cos(a) * 2.72, 1.0 - sag, Math.sin(a) * 2.72] }));
  }
  g.add(new THREE.Mesh(merge(bulbs), MAT.glow));
  // bunting over the door
  const flags = [];
  for (let i = 0; i < 7; i++) {
    const x = -1.1 + i * 0.37, y = 1.55 - 0.12 * Math.sin((i / 6) * Math.PI);
    flags.push(tris([[x - 0.14, y, 2.62], [x + 0.14, y, 2.62], [x, y - 0.3, 2.64]], pal[i % 5]));
  }
  flags.push(rod([-1.3, 1.58, 2.6], [1.3, 1.58, 2.6], 0.008, '#efe3c4'));
  g.add(mesh(merge(flags), MAT.flatDS));
  const glow = glowSprite('#ffc37a', 3.2, 0.0); glow.position.set(0, 0.9, 2.3); g.add(glow);
  return { group: g, glow };
}

// ---------- camp props ----------
export function firePit() {
  const g = new THREE.Group();
  const stones = [];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const r = rockGeo(i + 20); r.scale(0.42, 0.55, 0.42); r.rotateY(a * 3);
    r.translate(Math.cos(a) * 0.78, 0.08, Math.sin(a) * 0.78);
    stones.push(r);
  }
  stones.push(part(new THREE.CircleGeometry(0.72, 12), '#2e2925', { p: [0, 0.03, 0], r: [-Math.PI / 2, 0, 0] }));
  g.add(mesh(merge(stones)));
  const tinder = mesh(merge([
    ...Array.from({ length: 9 }, (_, i) => { const a = i * 0.7; return rod([0, 0.04, 0], [Math.cos(a) * 0.18, 0.2, Math.sin(a) * 0.18], 0.01, '#d9c27a'); }),
    part(new THREE.IcosahedronGeometry(0.13, 0), '#cdb46a', { p: [0, 0.1, 0], s: [1, 0.6, 1] }),
  ]));
  const kindling = mesh(merge(Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2; return rod([Math.cos(a) * 0.36, 0.03, Math.sin(a) * 0.36], [Math.cos(a) * 0.04, 0.55, Math.sin(a) * 0.04], 0.022, i % 2 ? '#8a6a45' : '#7a5a3a');
  })));
  const logs = mesh(merge(Array.from({ length: 4 }, (_, i) => {
    const a = (i / 4) * Math.PI * 2 + 0.4; return rod([Math.cos(a) * 0.62, 0.05, Math.sin(a) * 0.62], [Math.cos(a) * 0.1, 0.7, Math.sin(a) * 0.1], 0.07, '#6b4a2c', { seg: 6 });
  })));
  const tripod = mesh(merge([
    rod([0.8, 0, 0.5], [0, 1.65, 0], 0.03, '#5d4430'), rod([-0.8, 0, 0.5], [0, 1.65, 0], 0.03, '#5d4430'), rod([0, 0, -0.95], [0, 1.65, 0], 0.03, '#5d4430'),
    rod([0, 1.65, 0], [0, 1.15, 0], 0.006, '#333'),
  ]));
  const kettle = mesh(merge([
    part(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 10), '#3c4d5c', { p: [0, 1.0, 0] }),
    part(new THREE.CylinderGeometry(0.1, 0.16, 0.06, 10), '#4a5e70', { p: [0, 1.14, 0] }),
    rod([0.17, 0.95, 0], [0.3, 1.07, 0], 0.025, '#3c4d5c'),
    part(new THREE.TorusGeometry(0.15, 0.01, 4, 10, Math.PI), '#222', { p: [0, 1.12, 0] }),
  ]));
  tinder.visible = kindling.visible = logs.visible = tripod.visible = kettle.visible = false;
  g.add(tinder, kindling, logs, tripod, kettle);
  return { group: g, tinder, kindling, logs, tripod, kettle };
}

export function choppingBlock() {
  const g = new THREE.Group();
  g.add(mesh(merge([
    part(new THREE.CylinderGeometry(0.38, 0.44, 0.55, 9), '#6e4b2d', { p: [0, 0.27, 0] }),
    part(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 9), '#c9a374', { p: [0, 0.555, 0] }),
  ])));
  const axe = mesh(merge([
    rod([0, 0, 0], [0, 0.75, 0], 0.025, '#8a5d34'),
    part(new THREE.BoxGeometry(0.05, 0.14, 0.22), '#8d969e', { p: [0, 0.72, 0.08] }),
    part(new THREE.BoxGeometry(0.052, 0.14, 0.05), '#d8dde2', { p: [0, 0.72, 0.2] }),
  ]));
  axe.position.set(0.12, 0.55, 0.0); axe.rotation.set(0.0, 0.4, 0.55);
  g.add(axe);
  const log = mesh(merge([
    part(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 8), '#7a5634', { p: [0, 0.77, 0] }),
    part(new THREE.CylinderGeometry(0.15, 0.15, 0.425, 8), '#d4b07e', { p: [0, 0.77, 0] }),
  ]));
  log.visible = false; g.add(log);
  return { group: g, axe, log };
}

export function woodPile() {
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = i < 4 ? i : i < 7 ? i - 4 : i - 7;
    parts.push(part(new THREE.CylinderGeometry(0.11, 0.11, 0.7, 7), i % 2 ? '#7a5634' : '#6b4a2c', { p: [(k - (row === 0 ? 1.5 : row === 1 ? 1 : 0.5)) * 0.23, 0.11 + row * 0.2, 0], r: [Math.PI / 2, 0, 0] }));
  }
  return merge(parts);
}

export function board() {
  const g = new THREE.Group();
  g.add(mesh(merge([
    part(new THREE.BoxGeometry(0.1, 1.9, 0.1), '#5c3d22', { p: [-0.75, 0.95, 0] }),
    part(new THREE.BoxGeometry(0.1, 1.9, 0.1), '#5c3d22', { p: [0.75, 0.95, 0] }),
    part(new THREE.BoxGeometry(1.8, 0.08, 0.4), '#4a3019', { p: [0, 1.93, 0.05], r: [0.25, 0, 0] }),
    part(new THREE.BoxGeometry(1.5, 1.0, 0.06), '#6e4a2a', { p: [0, 1.25, 0] }),
  ])));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.92), new THREE.MeshLambertMaterial({ map: signTexture(['CAMP BOARD', '⭐ upgrades & quiz ⭐'], 512, 330, { size: 70 }) }));
  face.position.set(0, 1.25, 0.035); g.add(face);
  return g;
}

export function trailSign() {
  const g = new THREE.Group();
  g.add(mesh(part(new THREE.BoxGeometry(0.14, 2.0, 0.14), '#5c3d22', { p: [0, 1.0, 0] })));
  const t = signTexture(['TRAIL', '→ car park'], 512, 220, { size: 76 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.07), [null, null, null, null, new THREE.MeshLambertMaterial({ map: t }), new THREE.MeshLambertMaterial({ map: t })].map(m => m || new THREE.MeshLambertMaterial({ color: '#6e4a2a' })));
  a.position.set(0, 1.6, 0); g.add(a);
  return g;
}

export function blanket() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.2), new THREE.MeshLambertMaterial({ map: plaidTexture('#a63a2e', '#2f4f7a') }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.04;
  const g = new THREE.Group(); g.add(m);
  g.add(mesh(part(new THREE.BoxGeometry(0.5, 0.14, 0.3), '#e8dcbf', { p: [0, 0.1, -0.85] })));
  return g;
}

export function fishingRod() {
  return merge([
    rod([0, 0, 0], [0, 2.4, 0], 0.018, '#3a2a1c', { r2: 0.008 }),
    part(new THREE.CylinderGeometry(0.035, 0.035, 0.07, 8), '#c9ccd0', { p: [0.04, 0.35, 0], r: [0, 0, Math.PI / 2] }),
    part(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), '#7a1f1f', { p: [0, 0.15, 0] }),
  ]);
}
export function floatGeo() {
  return merge([
    part(new THREE.SphereGeometry(0.06, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#e63b2e', {}),
    part(new THREE.SphereGeometry(0.06, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#ffffff', {}),
    part(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 4), '#222', { p: [0, 0.08, 0] }),
  ]);
}
export function fishGeo(color = '#8aa1a8', spots = '#5d3a2a', size = 1) {
  return merge([
    part(new THREE.SphereGeometry(0.16 * size, 8, 6), color, { s: [0.45, 0.8, 1.9], shade: [0.6, 1.2] }),
    tris([[0, 0, -0.28 * size], [0, 0.12 * size, -0.48 * size], [0, -0.12 * size, -0.48 * size]], color),
    part(new THREE.IcosahedronGeometry(0.02 * size, 0), spots, { p: [0.07 * size, 0.03 * size, 0.06 * size] }),
    part(new THREE.IcosahedronGeometry(0.02 * size, 0), spots, { p: [-0.07 * size, 0.03 * size, 0.06 * size] }),
  ]);
}
export function skewer(foodColor, kind) {
  const parts = [rod([0, 0, 0], [0, 0, 1.0], 0.008, '#8a6a45')];
  if (kind === 'marshmallow') {
    parts.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 8), foodColor, { p: [0, 0, 0.92], r: [Math.PI / 2, 0, 0] }));
    parts.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 8), foodColor, { p: [0, 0, 0.8], r: [Math.PI / 2, 0, 0] }));
  } else if (kind === 'fish' || kind === 'trout') {
    const f = fishGeo(foodColor, '#3a2a1a', kind === 'trout' ? 1.25 : 0.9); f.translate(0, 0, 0.82); parts.push(f);
  } else if (kind === 'mushroom') {
    for (let i = 0; i < 3; i++) parts.push(part(new THREE.ConeGeometry(0.06, 0.06, 7), foodColor, { p: [0, 0, 0.95 - i * 0.1], r: [Math.PI, 0, 0] }));
  } else {
    parts.push(part(new THREE.CapsuleGeometry(0.035, 0.2, 2, 6), foodColor, { p: [0, 0, 0.85], r: [Math.PI / 2, 0, 0] }));
  }
  return merge(parts);
}

// ---------- upgrades ----------
export function lanternPost() {
  const g = new THREE.Group();
  g.add(mesh(merge([
    part(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 6), '#3b2a1c', { p: [0, 0.95, 0] }),
    rod([0, 1.88, 0], [0.4, 1.95, 0], 0.03, '#3b2a1c'),
    rod([0.4, 1.95, 0], [0.42, 1.75, 0], 0.006, '#222'),
    part(new THREE.BoxGeometry(0.2, 0.04, 0.2), '#222', { p: [0.42, 1.74, 0] }),
    part(new THREE.BoxGeometry(0.2, 0.04, 0.2), '#222', { p: [0.42, 1.44, 0] }),
    part(new THREE.ConeGeometry(0.16, 0.1, 4), '#222', { p: [0.42, 1.79, 0], r: [0, Math.PI / 4, 0] }),
  ])));
  const glass = new THREE.Mesh(part(new THREE.BoxGeometry(0.16, 0.26, 0.16), '#ffd37a', { p: [0.42, 1.59, 0] }), MAT.glow);
  g.add(glass);
  const glow = glowSprite('#ffbf66', 1.6, 0.0); glow.position.set(0.42, 1.59, 0); g.add(glow);
  return { group: g, glow };
}
export function logBench(len = 2.0) {
  return merge([
    part(new THREE.CylinderGeometry(0.2, 0.22, len, 8), '#6b4a2c', { p: [0, 0.42, 0], r: [0, 0, Math.PI / 2] }),
    part(new THREE.BoxGeometry(len * 0.95, 0.03, 0.3), '#b88e5e', { p: [0, 0.6, 0] }),
    part(new THREE.CylinderGeometry(0.17, 0.19, 0.35, 7), '#5e4127', { p: [-len * 0.38, 0.17, 0] }),
    part(new THREE.CylinderGeometry(0.17, 0.19, 0.35, 7), '#5e4127', { p: [len * 0.38, 0.17, 0] }),
  ]);
}
export function chair(color = '#2f6f9a') {
  return merge([
    rod([-0.25, 0, -0.25], [0.25, 0.45, 0.25], 0.015, '#333'), rod([0.25, 0, -0.25], [-0.25, 0.45, 0.25], 0.015, '#333'),
    rod([-0.25, 0, 0.25], [0.25, 0.45, -0.25], 0.015, '#333'), rod([0.25, 0, 0.25], [-0.25, 0.45, -0.25], 0.015, '#333'),
    part(new THREE.BoxGeometry(0.52, 0.04, 0.5), color, { p: [0, 0.42, 0], r: [-0.12, 0, 0] }),
    part(new THREE.BoxGeometry(0.52, 0.5, 0.04), color, { p: [0, 0.68, -0.27], r: [-0.25, 0, 0] }),
    part(new THREE.BoxGeometry(0.06, 0.04, 0.45), '#333', { p: [-0.28, 0.58, 0] }),
    part(new THREE.BoxGeometry(0.06, 0.04, 0.45), '#333', { p: [0.28, 0.58, 0] }),
    part(new THREE.CylinderGeometry(0.04, 0.035, 0.1, 8), '#c84b3a', { p: [0.3, 0.64, 0.12] }), // mug in the cup holder
  ]);
}
export function hammock(a, b) {
  // a, b: [x,y,z] attach points; striped cloth hanging between them
  const parts = [];
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const N = 12, W = 0.5;
  const dir = B.clone().sub(A); const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(W);
  const P = t => { const p = A.clone().lerp(B, 0.15 + 0.7 * t); p.y -= Math.sin(t * Math.PI) * 0.65; return p; };
  const stripes = ['#e2782c', '#f0d39a', '#2f8f8c', '#c0442e'];
  for (let i = 0; i < N; i++) {
    const p0 = P(i / N), p1 = P((i + 1) / N);
    const s0 = side.clone().multiplyScalar(0.6 + 0.4 * Math.sin((i / N) * Math.PI)), s1 = side.clone().multiplyScalar(0.6 + 0.4 * Math.sin(((i + 1) / N) * Math.PI));
    parts.push(tris(quad(p0.clone().sub(s0).toArray(), p0.clone().add(s0).toArray(), p1.clone().add(s1).toArray(), p1.clone().sub(s1).toArray()), stripes[i % 4]));
  }
  parts.push(rod(a, P(0).toArray(), 0.012, '#efe3c4'), rod(b, P(1).toArray(), 0.012, '#efe3c4'));
  return merge(parts);
}
export function stringLights(points, sag = 0.35) {
  const bulbs = [], wire = [];
  const pal = ['#ffd36b', '#ff9e5e', '#ff7fb0', '#8fe3ff', '#b9ff8a'];
  let n = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const A = new THREE.Vector3(...points[i]), B = new THREE.Vector3(...points[i + 1]);
    const L = A.distanceTo(B), cnt = Math.max(4, Math.round(L / 0.45));
    let prev = A.clone();
    for (let k = 1; k <= cnt; k++) {
      const t = k / cnt; const p = A.clone().lerp(B, t); p.y -= Math.sin(t * Math.PI) * sag;
      wire.push(rod(prev.toArray(), p.toArray(), 0.006, '#222'));
      if (k < cnt) bulbs.push(part(new THREE.IcosahedronGeometry(0.04, 0), pal[n++ % 5], { p: [p.x, p.y - 0.04, p.z] }));
      prev = p;
    }
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(merge(bulbs), MAT.glow));
  g.add(mesh(merge(wire)));
  return g;
}
export function bunting(points) {
  const flags = [], pal = ['#e2782c', '#f0d39a', '#2f8f8c', '#c0442e', '#7a3db0', '#5aa64a'];
  let n = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const A = new THREE.Vector3(...points[i]), B = new THREE.Vector3(...points[i + 1]);
    const L = A.distanceTo(B), cnt = Math.max(3, Math.round(L / 0.35));
    let prev = A.clone();
    for (let k = 1; k <= cnt; k++) {
      const t = k / cnt; const p = A.clone().lerp(B, t); p.y -= Math.sin(t * Math.PI) * 0.3;
      flags.push(rod(prev.toArray(), p.toArray(), 0.006, '#efe3c4'));
      const d = p.clone().sub(prev).normalize().multiplyScalar(0.13);
      flags.push(tris([prev.clone().add(d.clone().multiplyScalar(0.2)).toArray(), p.clone().sub(d.clone().multiplyScalar(0.2)).toArray(), prev.clone().lerp(p, 0.5).add(new THREE.Vector3(0, -0.26, 0)).toArray()], pal[n++ % 6]));
      prev = p;
    }
  }
  return merge(flags);
}
export function rug() {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1.3, 20), new THREE.MeshLambertMaterial({ map: plaidTexture('#d98b2b', '#6b3a2a') }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.035;
  return m;
}

// ---------- small items ----------
export const ITEM = {
  blackberry() {
    const p = [part(new THREE.IcosahedronGeometry(0.28, 0), '#3d6b2a', { s: [1, 0.7, 1], p: [0, 0.15, 0] })];
    for (let i = 0; i < 7; i++) p.push(part(new THREE.IcosahedronGeometry(0.06, 0), '#2a1030', { p: [Math.cos(i) * 0.22, 0.2 + (i % 3) * 0.06, Math.sin(i) * 0.22] }));
    return merge(p);
  },
  blueberry() {
    const p = [part(new THREE.IcosahedronGeometry(0.22, 0), '#4f7a33', { s: [1.3, 0.6, 1.3], p: [0, 0.1, 0] })];
    for (let i = 0; i < 8; i++) p.push(part(new THREE.IcosahedronGeometry(0.045, 0), '#3b4fa8', { p: [Math.cos(i * 0.8) * 0.24, 0.15 + (i % 2) * 0.04, Math.sin(i * 0.8) * 0.24] }));
    return merge(p);
  },
  hazelnut() {
    return merge([
      part(new THREE.SphereGeometry(0.06, 6, 5), '#8a5a2c', { p: [0, 0.06, 0] }),
      part(new THREE.SphereGeometry(0.06, 6, 5), '#93622f', { p: [0.1, 0.06, 0.04] }),
      part(new THREE.SphereGeometry(0.06, 6, 5), '#7f5229', { p: [0.04, 0.06, -0.1] }),
      tris([[-0.15, 0.02, 0], [0.05, 0.02, 0.18], [0.1, 0.02, -0.12]], '#6a8a32'),
    ]);
  },
  mushroom() {
    const p = [];
    for (let i = 0; i < 3; i++) {
      const x = Math.cos(i * 2.1) * 0.1, z = Math.sin(i * 2.1) * 0.1, s = 1 - i * 0.2;
      p.push(part(new THREE.CylinderGeometry(0.02 * s, 0.03 * s, 0.12 * s, 6), '#e6b648', { p: [x, 0.06 * s, z] }));
      p.push(part(new THREE.ConeGeometry(0.09 * s, 0.08 * s, 8), '#f0b53c', { p: [x, 0.14 * s, z], r: [Math.PI, 0, 0] }));
    }
    return merge(p);
  },
  toadstool() {
    const p = [];
    for (let i = 0; i < 2; i++) {
      const x = i * 0.18, s = 1 - i * 0.3;
      p.push(part(new THREE.CylinderGeometry(0.035 * s, 0.05 * s, 0.24 * s, 7), '#f4f0e6', { p: [x, 0.12 * s, 0] }));
      p.push(part(new THREE.SphereGeometry(0.14 * s, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#d62a1e', { p: [x, 0.22 * s, 0], s: [1, 0.7, 1] }));
      for (let k = 0; k < 6; k++) { const a = k * 1.1; p.push(part(new THREE.IcosahedronGeometry(0.018 * s, 0), '#ffffff', { p: [x + Math.cos(a) * 0.08 * s, 0.29 * s, Math.sin(a) * 0.08 * s] })); }
    }
    return merge(p);
  },
  pinecone() {
    return merge([part(new THREE.ConeGeometry(0.08, 0.2, 7, 3), '#7a4f2a', { p: [0, 0.08, 0], r: [Math.PI / 2 + 0.2, 0, 0.3], shade: [0.7, 1.1] }),
      part(new THREE.ConeGeometry(0.07, 0.17, 7, 3), '#6d4524', { p: [0.15, 0.07, 0.08], r: [Math.PI / 2 - 0.3, 0.8, 0] })]);
  },
  acorn() {
    return merge([
      part(new THREE.SphereGeometry(0.05, 7, 5), '#a37a3a', { p: [0, 0.06, 0], s: [1, 1.35, 1] }),
      part(new THREE.SphereGeometry(0.055, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#6a4a2a', { p: [0, 0.1, 0] }),
      part(new THREE.SphereGeometry(0.05, 7, 5), '#b08542', { p: [0.12, 0.05, 0.05], s: [1, 1.35, 1], r: [0, 0, 1.3] }),
      tris([[-0.12, 0.01, -0.05], [0.0, 0.01, -0.2], [0.12, 0.01, -0.06]], '#c07a2a'),
    ]);
  },
  feather() {
    return merge([
      tris([[0, 0.02, -0.22], [0.06, 0.03, 0], [0, 0.02, 0.2], [0, 0.02, -0.22], [0, 0.02, 0.2], [-0.05, 0.03, 0]], '#9aa7b8'),
      tris([[0.055, 0.035, -0.02], [0.03, 0.035, 0.06], [-0.04, 0.035, -0.02], [-0.04, 0.035, -0.02], [0.03, 0.035, 0.06], [-0.035, 0.035, 0.06]], '#2a6fd0'),
      rod([0, 0.04, -0.25], [0, 0.04, 0.22], 0.004, '#f2efe6'),
    ]);
  },
  tinder() {
    const p = [];
    for (let i = 0; i < 12; i++) { const a = i * 0.53; p.push(rod([0, 0.02, 0], [Math.cos(a) * 0.2, 0.12 + (i % 3) * 0.05, Math.sin(a) * 0.2], 0.01, i % 2 ? '#d9c27a' : '#c9ae62')); }
    p.push(part(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 6, 1, true), '#efe8da', { p: [0.15, 0.06, 0.1], r: [0, 0, Math.PI / 2] }));
    return merge(p);
  },
  kindling() {
    const p = [];
    for (let i = 0; i < 6; i++) p.push(rod([-0.3, 0.04 + (i % 2) * 0.03, -0.1 + i * 0.04], [0.3, 0.04 + (i % 3) * 0.02, -0.06 + i * 0.035], 0.018, i % 2 ? '#8a6a45' : '#76583a'));
    p.push(rod([-0.05, 0.08, -0.12], [-0.02, 0.09, 0.15], 0.01, '#c9b58a'));
    return merge(p);
  },
  stone() { const r = rockGeo(9); r.scale(0.28, 0.3, 0.28); r.translate(0, 0.06, 0); return r; },
  twig() { return merge([rod([-0.3, 0.03, 0], [0.3, 0.03, 0.05], 0.02, '#6e5236'), rod([0.05, 0.03, 0.01], [0.2, 0.04, 0.15], 0.012, '#6e5236')]); },
  can() { return merge([part(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8), '#c62f2f', { p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0.4] }), part(new THREE.CylinderGeometry(0.051, 0.051, 0.03, 8), '#d6d9dc', { p: [0.03, 0.05, 0.07], r: [Math.PI / 2, 0, 0.4] })]); },
  wrapper() { return merge([part(new THREE.BoxGeometry(0.22, 0.015, 0.12), '#2f8fe0', { p: [0, 0.01, 0], r: [0, 0.5, 0.05] }), part(new THREE.BoxGeometry(0.1, 0.017, 0.124), '#f3d23a', { p: [0, 0.012, 0], r: [0, 0.5, 0.05] })]); },
  bottle() { return merge([part(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 8), '#5bb56a', { p: [0, 0.055, 0], r: [Math.PI / 2, 0, -0.6] }), part(new THREE.CylinderGeometry(0.02, 0.03, 0.07, 6), '#5bb56a', { p: [0.1, 0.055, 0.13], r: [Math.PI / 2, 0, -0.6] })]); },
  paper() { return part(new THREE.BoxGeometry(0.2, 0.01, 0.26), '#f2f0ea', { p: [0, 0.01, 0], r: [0.04, 0.9, 0] }); },
};

// ---------- animals ----------
function legs(list, color) { return list.map(([x, z, h]) => part(new THREE.CylinderGeometry(0.03, 0.025, h, 5), color, { p: [x, h / 2, z] })); }
export function deer() {
  const g = new THREE.Group();
  const c = '#8a5a34';
  g.add(mesh(merge([
    part(new THREE.CapsuleGeometry(0.28, 0.75, 3, 8), c, { p: [0, 1.0, 0], r: [Math.PI / 2, 0, 0], shade: [0.75, 1.1] }),
    part(new THREE.SphereGeometry(0.2, 6, 5), '#f2eee6', { p: [0, 1.02, -0.52] }),
    ...legs([[-0.15, 0.32, 0.82], [0.15, 0.32, 0.82], [-0.15, -0.38, 0.82], [0.15, -0.38, 0.82]], '#6b4428'),
  ])));
  const head = new THREE.Group(); head.position.set(0, 1.2, 0.45);
  head.add(mesh(merge([
    rod([0, 0, 0], [0, 0.45, 0.18], 0.1, c),
    part(new THREE.ConeGeometry(0.12, 0.38, 6), c, { p: [0, 0.5, 0.32], r: [Math.PI / 2 + 0.3, 0, 0] }),
    part(new THREE.SphereGeometry(0.035, 5, 4), '#111', { p: [0, 0.42, 0.52] }),
    part(new THREE.ConeGeometry(0.06, 0.18, 4), c, { p: [0.12, 0.66, 0.2], r: [0, 0, -0.5] }),
    part(new THREE.ConeGeometry(0.06, 0.18, 4), c, { p: [-0.12, 0.66, 0.2], r: [0, 0, 0.5] }),
    rod([0.05, 0.62, 0.25], [0.18, 0.95, 0.2], 0.015, '#d8c8a8'), rod([-0.05, 0.62, 0.25], [-0.18, 0.95, 0.2], 0.015, '#d8c8a8'),
  ])));
  g.add(head);
  return { group: g, head };
}
export function rabbit() {
  const g = new THREE.Group();
  g.add(mesh(merge([
    part(new THREE.SphereGeometry(0.16, 7, 6), '#8f7a66', { p: [0, 0.16, 0], s: [0.9, 0.95, 1.2], shade: [0.7, 1.1] }),
    part(new THREE.SphereGeometry(0.06, 5, 4), '#f4f1ea', { p: [0, 0.2, -0.19] }),
    part(new THREE.SphereGeometry(0.1, 7, 6), '#8f7a66', { p: [0, 0.3, 0.16] }),
    part(new THREE.CapsuleGeometry(0.03, 0.16, 2, 5), '#8f7a66', { p: [0.04, 0.46, 0.12], r: [-0.3, 0, -0.15] }),
    part(new THREE.CapsuleGeometry(0.03, 0.16, 2, 5), '#8f7a66', { p: [-0.04, 0.46, 0.12], r: [-0.3, 0, 0.15] }),
    part(new THREE.SphereGeometry(0.02, 4, 3), '#111', { p: [0.06, 0.33, 0.23] }),
    part(new THREE.SphereGeometry(0.02, 4, 3), '#111', { p: [-0.06, 0.33, 0.23] }),
  ])));
  return { group: g };
}
export function squirrel() {
  const g = new THREE.Group();
  const c = '#b0532a';
  g.add(mesh(merge([
    part(new THREE.SphereGeometry(0.1, 7, 6), c, { p: [0, 0.14, 0], s: [0.8, 1.2, 0.9] }),
    part(new THREE.SphereGeometry(0.07, 7, 6), c, { p: [0, 0.27, 0.06] }),
    part(new THREE.SphereGeometry(0.04, 5, 4), '#f0e2c8', { p: [0, 0.14, 0.07] }),
    part(new THREE.ConeGeometry(0.025, 0.07, 4), c, { p: [0.04, 0.35, 0.05] }),
    part(new THREE.ConeGeometry(0.025, 0.07, 4), c, { p: [-0.04, 0.35, 0.05] }),
    part(new THREE.SphereGeometry(0.1, 7, 6), '#c2622f', { p: [0, 0.22, -0.14], s: [0.7, 1.6, 0.8] }),
    part(new THREE.SphereGeometry(0.08, 7, 6), '#c2622f', { p: [0, 0.38, -0.1], s: [0.7, 1.0, 0.8] }),
    part(new THREE.SphereGeometry(0.015, 4, 3), '#111', { p: [0.04, 0.29, 0.12] }),
    part(new THREE.SphereGeometry(0.015, 4, 3), '#111', { p: [-0.04, 0.29, 0.12] }),
  ])));
  return { group: g };
}
export function fox() {
  const g = new THREE.Group();
  const c = '#d0602a';
  g.add(mesh(merge([
    part(new THREE.CapsuleGeometry(0.15, 0.45, 3, 7), c, { p: [0, 0.42, 0], r: [Math.PI / 2, 0, 0], shade: [0.8, 1.1] }),
    part(new THREE.SphereGeometry(0.12, 6, 5), '#f2ece2', { p: [0, 0.38, 0.28] }),
    ...legs([[-0.08, 0.2, 0.36], [0.08, 0.2, 0.36], [-0.08, -0.2, 0.36], [0.08, -0.2, 0.36]], '#2a1c16'),
    part(new THREE.SphereGeometry(0.12, 6, 5), c, { p: [0, 0.58, 0.38] }),
    part(new THREE.ConeGeometry(0.07, 0.2, 6), c, { p: [0, 0.54, 0.55], r: [Math.PI / 2, 0, 0] }),
    part(new THREE.SphereGeometry(0.025, 4, 3), '#111', { p: [0, 0.54, 0.65] }),
    part(new THREE.ConeGeometry(0.05, 0.12, 4), '#2a1c16', { p: [0.07, 0.72, 0.36] }),
    part(new THREE.ConeGeometry(0.05, 0.12, 4), '#2a1c16', { p: [-0.07, 0.72, 0.36] }),
    part(new THREE.CapsuleGeometry(0.08, 0.35, 3, 6), c, { p: [0, 0.4, -0.5], r: [-Math.PI / 2 + 0.5, 0, 0] }),
    part(new THREE.SphereGeometry(0.07, 6, 5), '#f6f2ea', { p: [0, 0.28, -0.72] }),
  ])));
  return { group: g };
}
export function owl() {
  const g = new THREE.Group();
  const c = '#7a5a3c';
  g.add(mesh(merge([
    part(new THREE.SphereGeometry(0.2, 8, 6), c, { p: [0, 0.22, 0], s: [1, 1.35, 0.9], shade: [0.7, 1.1] }),
    part(new THREE.SphereGeometry(0.16, 8, 6), '#8a6a48', { p: [0, 0.5, 0.02] }),
    part(new THREE.SphereGeometry(0.12, 8, 6), '#c9a878', { p: [0, 0.48, 0.1], s: [1.1, 0.9, 0.5] }),
    part(new THREE.ConeGeometry(0.04, 0.12, 4), c, { p: [0.1, 0.66, 0], r: [0, 0, -0.3] }),
    part(new THREE.ConeGeometry(0.04, 0.12, 4), c, { p: [-0.1, 0.66, 0], r: [0, 0, 0.3] }),
    part(new THREE.ConeGeometry(0.025, 0.06, 4), '#e0b23a', { p: [0, 0.45, 0.18], r: [Math.PI / 2 + 0.6, 0, 0] }),
    part(new THREE.SphereGeometry(0.15, 6, 5), '#6a4a30', { p: [0.16, 0.22, -0.02], s: [0.4, 1.2, 0.8] }),
    part(new THREE.SphereGeometry(0.15, 6, 5), '#6a4a30', { p: [-0.16, 0.22, -0.02], s: [0.4, 1.2, 0.8] }),
  ])));
  const eyes = new THREE.Mesh(merge([
    part(new THREE.SphereGeometry(0.04, 6, 5), '#ffcf3a', { p: [0.055, 0.52, 0.15] }),
    part(new THREE.SphereGeometry(0.04, 6, 5), '#ffcf3a', { p: [-0.055, 0.52, 0.15] }),
  ]), MAT.glow);
  g.add(eyes);
  const glow = glowSprite('#ffd75a', 0.7, 0); glow.position.set(0, 0.52, 0.2); g.add(glow);
  return { group: g, glow };
}

// ---------- Bigfoot, footprints, poisonous plants and rare treasures ----------
// Bigfoot faces +z; origin at its feet. Arms and legs are separate groups so it can walk.
export function bigfoot() {
  const g = new THREE.Group();
  const fur = '#6a4a32', dark = '#40291b', face = '#8a6a52';
  g.add(mesh(merge([
    part(new THREE.SphereGeometry(0.42, 8, 6), fur, { p: [0, 1.08, 0], s: [1.15, 0.9, 0.85], shade: [0.6, 1.0] }),
    part(new THREE.CapsuleGeometry(0.44, 0.62, 3, 8), fur, { p: [0, 1.55, 0], s: [1.15, 1, 0.82], shade: [0.65, 1.1] }),
    part(new THREE.SphereGeometry(0.36, 8, 6), fur, { p: [0, 1.98, -0.04], s: [1.6, 0.7, 1.0] }),            // hunched shoulders
    part(new THREE.SphereGeometry(0.27, 8, 7), fur, { p: [0, 2.22, 0.1], s: [1, 1.1, 1] }),                   // head
    part(new THREE.ConeGeometry(0.16, 0.22, 6), dark, { p: [0, 2.44, 0.02] }),                                // pointed crown
    part(new THREE.SphereGeometry(0.17, 7, 6), face, { p: [0, 2.17, 0.27], s: [1, 0.95, 0.55] }),            // face
    part(new THREE.SphereGeometry(0.07, 5, 4), dark, { p: [0, 2.28, 0.33], s: [2.2, 0.6, 0.8] }),            // brow
    part(new THREE.SphereGeometry(0.05, 5, 4), dark, { p: [0, 2.14, 0.38] }),                                 // nose
  ])));
  const eyes = new THREE.Mesh(merge([
    part(new THREE.SphereGeometry(0.04, 6, 5), '#ffd27a', { p: [0.075, 2.22, 0.37] }),
    part(new THREE.SphereGeometry(0.04, 6, 5), '#ffd27a', { p: [-0.075, 2.22, 0.37] }),
  ]), MAT.glow);
  g.add(eyes);
  const limb = (px, py, len, r, foot) => {
    const L = new THREE.Group(); L.position.set(px, py, 0);
    const parts = [part(new THREE.CapsuleGeometry(r, len, 3, 7), fur, { p: [0, -len / 2 - r * 0.4, 0], shade: [0.55, 1] })];
    if (foot) parts.push(part(new THREE.BoxGeometry(0.24, 0.1, 0.42), dark, { p: [0, -len - r - 0.02, 0.1] }));
    else parts.push(part(new THREE.SphereGeometry(r * 1.25, 6, 5), dark, { p: [0, -len - r * 0.9, 0.04] }));
    L.add(mesh(merge(parts)));
    g.add(L);
    return L;
  };
  const legL = limb(0.24, 0.98, 0.62, 0.17, true), legR = limb(-0.24, 0.98, 0.62, 0.17, true);
  const armL = limb(0.62, 1.95, 0.95, 0.13, false), armR = limb(-0.62, 1.95, 0.95, 0.13, false);
  armL.rotation.z = 0.12; armR.rotation.z = -0.12;
  g.scale.setScalar(1.12);
  return { group: g, legL, legR, armL, armR, eyes };
}
// a big flat footprint lying in the XZ plane, toes towards +z (mirror x for the other foot)
export function footprint() {
  const c = '#24180f', F = (r, sx, sz, x, z) => part(new THREE.CircleGeometry(r, 10), c, { r: [-Math.PI / 2, 0, 0], s: [sx, sz, 1], p: [x, 0, z] });
  const p = [F(0.13, 1, 1.25, 0.01, -0.18), F(0.12, 1.05, 2.0, -0.01, 0.02), F(0.15, 1.05, 1.0, -0.03, 0.16)];
  [[-0.12, 0.34, 0.05], [-0.04, 0.37, 0.042], [0.035, 0.355, 0.038], [0.095, 0.32, 0.034], [0.14, 0.27, 0.03]].forEach(([x, z, r]) => p.push(F(r, 1, 1.2, x, z)));
  return merge(p);
}
Object.assign(ITEM, {
  deathcap() {
    const p = [];
    for (let i = 0; i < 2; i++) {
      const x = i * 0.2 - 0.05, z = i * 0.06, s = 1 - i * 0.28;
      p.push(part(new THREE.CylinderGeometry(0.03 * s, 0.05 * s, 0.26 * s, 7), '#efeedd', { p: [x, 0.13 * s, z] }));
      p.push(part(new THREE.CylinderGeometry(0.06 * s, 0.05 * s, 0.03 * s, 7), '#e4e3cf', { p: [x, 0.18 * s, z] }));   // skirt
      p.push(part(new THREE.SphereGeometry(0.15 * s, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#c4cc96', { p: [x, 0.25 * s, z], s: [1, 0.55, 1] }));
      p.push(part(new THREE.SphereGeometry(0.06 * s, 6, 4), '#f2f0e4', { p: [x, 0.02, z], s: [1, 0.5, 1] }));         // cup at the base
    }
    return merge(p);
  },
  nightshade() {
    const p = [part(new THREE.IcosahedronGeometry(0.26, 0), '#355e2a', { s: [1.1, 0.8, 1.1], p: [0, 0.2, 0] })];
    for (let i = 0; i < 6; i++) { const a = i * 1.05; p.push(part(new THREE.SphereGeometry(0.055, 6, 5), '#0e0a12', { p: [Math.cos(a) * 0.24, 0.24 + (i % 2) * 0.07, Math.sin(a) * 0.24] })); }
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.5; p.push(part(new THREE.ConeGeometry(0.05, 0.09, 5), '#7a4a8a', { p: [Math.cos(a) * 0.16, 0.4, Math.sin(a) * 0.16], r: [Math.PI, 0, 0] })); }
    return merge(p);
  },
  yew() {
    const p = [part(new THREE.CylinderGeometry(0.04, 0.06, 0.3, 5), '#5a3a26', { p: [0, 0.15, 0] }),
      part(new THREE.ConeGeometry(0.32, 0.55, 7), '#1f3d26', { p: [0, 0.5, 0], shade: [0.7, 1.1] }),
      part(new THREE.ConeGeometry(0.24, 0.4, 7), '#24452b', { p: [0, 0.78, 0] })];
    for (let i = 0; i < 9; i++) { const a = i * 0.7, r = 0.2 + (i % 3) * 0.05; p.push(part(new THREE.SphereGeometry(0.035, 5, 4), '#e0202a', { p: [Math.cos(a) * r, 0.36 + (i % 4) * 0.1, Math.sin(a) * r] })); }
    return merge(p);
  },
  foxglove() {
    const p = [part(new THREE.IcosahedronGeometry(0.2, 0), '#4f7d34', { s: [1.4, 0.4, 1.4], p: [0, 0.06, 0] }),
      part(new THREE.CylinderGeometry(0.015, 0.022, 0.9, 5), '#4a7a30', { p: [0, 0.45, 0] })];
    for (let i = 0; i < 8; i++) {
      const y = 0.38 + i * 0.065, a = i * 2.4, s = 1 - i * 0.07;
      p.push(part(new THREE.ConeGeometry(0.045 * s, 0.1 * s, 6, 1, true), i % 2 ? '#c056b8' : '#a8449e', { p: [Math.cos(a) * 0.05, y, Math.sin(a) * 0.05], r: [Math.PI + 0.5, a, 0] }));
    }
    return merge(p);
  },
  antler() {
    return merge([
      rod([-0.3, 0.03, 0], [0.3, 0.06, 0.05], 0.03, '#d9c9a6', { r2: 0.02 }),
      rod([-0.05, 0.04, 0.02], [0.05, 0.22, 0.12], 0.02, '#d9c9a6', { r2: 0.012 }),
      rod([0.15, 0.05, 0.03], [0.25, 0.2, -0.05], 0.018, '#d9c9a6', { r2: 0.01 }),
      rod([0.3, 0.06, 0.05], [0.42, 0.18, 0.12], 0.016, '#e8dcc0', { r2: 0.008 }),
      part(new THREE.SphereGeometry(0.05, 6, 5), '#b8a682', { p: [-0.31, 0.03, 0] }),
    ]);
  },
  fossil() {
    const p = [part(new THREE.IcosahedronGeometry(0.26, 0), '#8e8a80', { s: [1, 0.35, 0.85], p: [0, 0.06, 0] })];
    for (let i = 0; i < 14; i++) { const a = i * 0.55, r = 0.03 + i * 0.011; p.push(part(new THREE.SphereGeometry(0.018 + i * 0.0018, 5, 4), '#d7cdb6', { p: [Math.cos(a) * r, 0.13, Math.sin(a) * r] })); }
    return merge(p);
  },
  arrowhead() {
    return merge([
      part(new THREE.IcosahedronGeometry(0.2, 0), '#6f7a52', { s: [1.2, 0.3, 1], p: [0, 0.03, 0] }),
      tris([[0, 0.1, 0.2], [-0.07, 0.1, -0.05], [0.07, 0.1, -0.05], [0, 0.1, 0.2], [0.07, 0.1, -0.05], [-0.07, 0.1, -0.05]], '#3c3f4a'),
      part(new THREE.BoxGeometry(0.05, 0.02, 0.05), '#2e3038', { p: [0, 0.1, -0.08] }),
    ]);
  },
  crystal() {
    const p = [part(new THREE.IcosahedronGeometry(0.16, 0), '#7a7268', { s: [1.4, 0.5, 1.2], p: [0, 0.04, 0] })];
    [[0, 0, 0.28, 0, 0], [0.08, 0.04, 0.2, 0.4, 0.3], [-0.07, -0.03, 0.22, -0.4, -0.2], [0.02, -0.09, 0.16, 0.1, -0.5]].forEach(([x, z, h, rx, rz]) => {
      p.push(part(new THREE.CylinderGeometry(0.035, 0.04, h, 6), '#d8c8ff', { p: [x, 0.06 + h / 2, z], r: [rx * 0.5, 0, rz * 0.5] }));
      p.push(part(new THREE.ConeGeometry(0.035, 0.07, 6), '#f2eaff', { p: [x + rz * -0.1 * h, 0.06 + h + 0.03, z + rx * 0.1 * h], r: [rx * 0.5, 0, rz * 0.5] }));
    });
    return merge(p);
  },
  clover() {
    const p = [part(new THREE.IcosahedronGeometry(0.2, 0), '#4c8a34', { s: [1.4, 0.25, 1.4], p: [0, 0.03, 0] }),
      part(new THREE.CylinderGeometry(0.008, 0.01, 0.16, 4), '#3f7a2a', { p: [0, 0.1, 0] })];
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.3; p.push(part(new THREE.CircleGeometry(0.055, 8), '#56b44a', { r: [-Math.PI / 2 + 0.25, 0, 0], p: [Math.cos(a) * 0.055, 0.18, Math.sin(a) * 0.055] })); }
    return merge(p);
  },
  nest() {
    return merge([
      part(new THREE.TorusGeometry(0.15, 0.065, 5, 12), '#7a5836', { r: [Math.PI / 2, 0, 0], p: [0, 0.07, 0], shade: [0.7, 1.1] }),
      part(new THREE.CylinderGeometry(0.13, 0.1, 0.05, 10), '#5a3f26', { p: [0, 0.03, 0] }),
      rod([-0.2, 0.08, 0.05], [0.22, 0.12, -0.04], 0.008, '#8e6c44'), rod([-0.1, 0.12, -0.18], [0.12, 0.09, 0.2], 0.008, '#8e6c44'),
      part(new THREE.SphereGeometry(0.035, 6, 5), '#cfe0e6', { p: [0.03, 0.07, 0.02], s: [1, 1.3, 1] }),
    ]);
  },
  snakeskin() {
    const p = [];
    for (let i = 0; i < 12; i++) {
      const t = i / 11, x = -0.35 + t * 0.7, z = Math.sin(t * Math.PI * 2.4) * 0.1;
      p.push(part(new THREE.SphereGeometry(0.035 - t * 0.015, 5, 4), i % 2 ? '#d9ceb0' : '#c4b896', { p: [x, 0.025, z], s: [1.6, 0.5, 1] }));
    }
    return merge(p);
  },
});
