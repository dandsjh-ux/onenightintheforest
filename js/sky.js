// Sky dome, sun, moon, stars and the time-of-day colour keyframes.
// Game time is in hours on a continuous clock: 17.5 (5:30 pm) ... 24 (midnight) ... 31.5 (7:30 am).
import * as THREE from 'three';
import { clamp, lerp, rng } from './util.js';
import { glowSprite } from './models.js';

const K = [
  { h: 17.5, top: '#4f86d8', hor: '#ffd08e', fog: '#f0c48a', sun: '#ffcf8e', sunI: 3.1, hs: '#ffdcaa', hg: '#7a6438', hi: 1.15, sv: 1, stars: 0, ff: 0, motes: 1, amb: 1.0, night: 0 },
  { h: 18.4, top: '#4d78c4', hor: '#ffb86c', fog: '#eeac72', sun: '#ffb262', sunI: 2.9, hs: '#ffc896', hg: '#735834', hi: 1.0, sv: 1, stars: 0, ff: 0, motes: 1, amb: 1.0, night: 0 },
  { h: 19.0, top: '#4864aa', hor: '#ff9658', fog: '#e08f68', sun: '#ff8a48', sunI: 1.9, hs: '#a9a8d8', hg: '#5a4030', hi: 0.75, sv: 1, stars: 0, ff: 0.15, motes: 0.7, amb: 0.95, night: 0.05 },
  { h: 19.55, top: '#383e82', hor: '#e2748a', fog: '#9e667a', sun: '#ff7a5e', sunI: 0.8, hs: '#8a80b8', hg: '#3e3040', hi: 0.62, sv: 0.5, stars: 0.08, ff: 0.5, motes: 0.2, amb: 0.75, night: 0.3 },
  { h: 20.15, top: '#1c2452', hor: '#5e4a82', fog: '#3f3a5e', sun: '#8a90d6', sunI: 0.42, hs: '#5a64a2', hg: '#2a2433', hi: 0.52, sv: 0, stars: 0.5, ff: 0.9, motes: 0, amb: 0.45, night: 0.7 },
  { h: 20.9, top: '#0a1030', hor: '#1c2448', fog: '#121831', sun: '#9fb4ee', sunI: 0.45, hs: '#41528c', hg: '#1f2433', hi: 0.6, sv: 0, stars: 1, ff: 1, motes: 0, amb: 0.3, night: 1 },
  { h: 28.8, top: '#0a1030', hor: '#1c2448', fog: '#121831', sun: '#9fb4ee', sunI: 0.45, hs: '#41528c', hg: '#1f2433', hi: 0.6, sv: 0, stars: 1, ff: 0.6, motes: 0, amb: 0.3, night: 1 },
  { h: 29.4, top: '#25325f', hor: '#b2708a', fog: '#655876', sun: '#ff9a7a', sunI: 0.55, hs: '#8088c0', hg: '#30283a', hi: 0.58, sv: 0.4, stars: 0.3, ff: 0.1, motes: 0, amb: 0.85, night: 0.4 },
  { h: 30.0, top: '#5576b6', hor: '#ffb489', fog: '#dea88e', sun: '#ffb070', sunI: 1.9, hs: '#a9bde8', hg: '#5a4a3a', hi: 0.78, sv: 1, stars: 0, ff: 0, motes: 0.7, amb: 1.0, night: 0.05 },
  { h: 31.6, top: '#5c98e0', hor: '#e9eef0', fog: '#cfe0df', sun: '#fff0d6', sunI: 2.5, hs: '#d0e3ff', hg: '#6a6a4a', hi: 0.95, sv: 1, stars: 0, ff: 0, motes: 0.5, amb: 1.0, night: 0 },
];
const COLS = ['top', 'hor', 'fog', 'sun', 'hs', 'hg'];
const NUMS = ['sunI', 'hi', 'sv', 'stars', 'ff', 'motes', 'amb', 'night'];
for (const k of K) for (const c of COLS) k[c] = new THREE.Color(k[c]);

export const ENV = {};
for (const c of COLS) ENV[c] = new THREE.Color();
ENV.sunDir = new THREE.Vector3(); ENV.moonDir = new THREE.Vector3(); ENV.lightDir = new THREE.Vector3();

export function computeEnv(h) {
  let i = 0;
  while (i < K.length - 2 && h > K[i + 1].h) i++;
  const a = K[i], b = K[i + 1];
  const t = clamp((h - a.h) / (b.h - a.h), 0, 1);
  const s = t * t * (3 - 2 * t);
  for (const c of COLS) ENV[c].copy(a[c]).lerp(b[c], s);
  for (const n of NUMS) ENV[n] = lerp(a[n], b[n], s);
  // sun: sets in the west-south-west, rises in the east-south-east
  let e, x, z;
  if (h < 24) { e = 21 - 12 * (h - 17.5); x = -0.7; z = 0.71; } else { e = (h - 29.8) * 10; x = 0.85; z = 0.5; }
  const er = (e * Math.PI) / 180;
  ENV.sunDir.set(x * Math.cos(er), Math.sin(er), z * Math.cos(er)).normalize();
  const mt = clamp((h - 19) / 12, 0, 1);
  ENV.moonDir.set(Math.cos(Math.PI * mt), Math.sin(Math.PI * mt) * 1.2 + 0.05, Math.sin(Math.PI * mt) * 0.8).normalize();
  // the one directional light follows the sun by day and the moon by night
  ENV.lightDir.copy(ENV.sunDir).lerp(ENV.moonDir, clamp(ENV.night * 1.4, 0, 1));
  if (ENV.lightDir.y < 0.12) ENV.lightDir.y = 0.12;
  ENV.lightDir.normalize();
  ENV.moonVis = clamp((h - 19.6) / 0.8, 0, 1) * clamp((30.4 - h) / 0.8, 0, 1);
  ENV.h = h;
  return ENV;
}

// the Plough: tap order Alkaid -> Mizar -> Alioth -> Megrez -> Phecda -> Merak -> Dubhe (then closes to Megrez)
export const PLOUGH = [[0, 0], [1.0, 0.28], [1.95, 0.33], [2.85, 0.18], [2.95, -0.75], [4.2, -0.6], [4.15, 0.42]];

function moonTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(56, 56, 10, 64, 64, 60);
  g.addColorStop(0, '#fffdf2'); g.addColorStop(1, '#d9dccb');
  x.fillStyle = g; x.beginPath(); x.arc(64, 64, 58, 0, Math.PI * 2); x.fill();
  x.fillStyle = 'rgba(140,145,130,0.35)';
  [[44, 50, 12], [78, 40, 8], [70, 78, 14], [40, 82, 7], [90, 70, 6]].forEach(([a, b, r]) => { x.beginPath(); x.arc(a, b, r, 0, Math.PI * 2); x.fill(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createSky(scene, far) {
  const R = far * 0.92;
  const uni = {
    top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3() }, sunVis: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: uni, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top, hor, sunCol, sunDir; uniform float sunVis; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        float f = 1.0 - pow(1.0 - clamp(y, 0.0, 1.0), 3.0);
        vec3 c = mix(sqrt(hor), sqrt(top), f); c *= c;
        c = mix(c, hor * 0.55, clamp(-y * 5.0, 0.0, 1.0));
        float sd = max(dot(d, sunDir), 0.0);
        float az = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(sunDir.x, 0.0, sunDir.z) + 1e-4)), 0.0);
        c += sunCol * pow(az, 6.0) * (1.0 - smoothstep(0.0, 0.45, abs(y))) * 0.35 * sunVis;
        c += sunCol * (pow(sd, 10.0) * 0.45 + pow(sd, 90.0) * 0.8) * sunVis;
        c += sunCol * smoothstep(0.9992, 0.9996, sd) * 3.0 * sunVis;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 14), mat);
  dome.renderOrder = -10; dome.frustumCulled = false;
  scene.add(dome);

  // stars
  const N = 900, r = rng(42);
  const pos = [], size = [], tw = [];
  for (let i = 0; i < N; i++) {
    const y = 0.04 + r() * 0.96, a = r() * Math.PI * 2, rr = Math.sqrt(1 - y * y);
    pos.push(Math.cos(a) * rr * R * 0.9, y * R * 0.9, Math.sin(a) * rr * R * 0.9);
    size.push(r() < 0.06 ? 3.2 : 1.2 + r() * 1.4); tw.push(r() * 6.28);
  }
  // the Plough in the northern sky (north = -z), plus Polaris
  const ploughDirs = [];
  const center = new THREE.Vector3(0.0, Math.sin(0.72), -Math.cos(0.72));
  const right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3().crossVectors(right, center).multiplyScalar(-1).normalize();
  const S = 0.125;
  const dirOf = ([u, v]) => center.clone().addScaledVector(right, (u - 2.1) * S).addScaledVector(up, v * S).normalize();
  for (const p of PLOUGH) {
    const d = dirOf(p); ploughDirs.push(d);
    pos.push(d.x * R * 0.9, d.y * R * 0.9, d.z * R * 0.9); size.push(4.6); tw.push(r() * 6.28);
  }
  const polaris = dirOf([4.15 + (4.15 - 4.2) * 5, 0.42 + (0.42 + 0.6) * 4.6]);
  pos.push(polaris.x * R * 0.9, polaris.y * R * 0.9, polaris.z * R * 0.9); size.push(4.2); tw.push(1);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sg.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  sg.setAttribute('aTw', new THREE.Float32BufferAttribute(tw, 1));
  const starU = { uAlpha: { value: 0 }, uTime: { value: 0 }, uPx: { value: 1 } };
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
    uniforms: starU, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute float aSize; attribute float aTw; uniform float uTime, uPx; varying float vA;
      void main(){ vA = 0.65 + 0.35 * sin(uTime * 2.0 + aTw * 7.0); gl_PointSize = aSize * uPx; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uAlpha; varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * a * vA * uAlpha, 1.0); }`,
  }));
  stars.renderOrder = -9; stars.frustumCulled = false;
  const starGroup = new THREE.Group(); starGroup.add(stars); scene.add(starGroup);

  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(), transparent: true, depthWrite: false, depthTest: false, fog: false }));
  moon.scale.setScalar(R * 0.07); moon.renderOrder = -8;
  const moonGlow = glowSprite('#9fb2ff', R * 0.4, 0.35); moonGlow.material.depthTest = false; moonGlow.renderOrder = -8;
  scene.add(moon, moonGlow);

  return {
    starGroup, ploughDirs, polaris, R,
    update(env, camera, t, pxRatio) {
      dome.position.copy(camera.position);
      starGroup.position.copy(camera.position);
      uni.top.value.copy(env.top); uni.hor.value.copy(env.hor);
      uni.sunCol.value.copy(env.sun).multiplyScalar(1.1); uni.sunDir.value.copy(env.sunDir); uni.sunVis.value = env.sv;
      starU.uAlpha.value = env.stars; starU.uTime.value = t; starU.uPx.value = pxRatio;
      stars.visible = env.stars > 0.01;
      moon.visible = moonGlow.visible = env.moonVis > 0.01;
      moon.material.opacity = env.moonVis; moonGlow.material.opacity = 0.35 * env.moonVis;
      moon.position.copy(camera.position).addScaledVector(env.moonDir, R * 0.85);
      moonGlow.position.copy(moon.position);
    },
  };
}
