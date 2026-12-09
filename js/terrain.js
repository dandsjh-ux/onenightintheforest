// Terrain height, the stream, paths and the key places of the map.
import { fbm, smooth, lerp, distToPolyline } from './util.js';

export const WATER_Y = -0.55;
export const BRIDGE_Z = -46;
export const CAMP_Y = 0.25;
export const BOUND_SOFT = 86;   // narration + turn back
export const BOUND_HARD = 92;   // never past this

export function streamX(z) { return -24 + 5 * Math.sin(z * 0.035) + 3 * Math.sin(z * 0.011 + 1.3); }
export function streamW(z) { return 2.3 + 0.6 * Math.sin(z * 0.05 + 0.7); }
export function streamS(x, z) { return Math.abs(x - streamX(z)); }

const bx = streamX(BRIDGE_Z);
export const PATHS = [
  // trail from the car park sign to camp
  [[34, 12], [26, 10], [16, 6], [7, 2]],
  // forest loop
  [[-2, -9], [-6, -24], [-1, -38], [12, -50], [30, -54], [45, -43], [54, -24], [52, -2], [42, 17], [26, 30], [12, 27], [5, 12]],
  // to the fishing rock
  [[-5, -1], [-12, -3], [-17, -5]],
  // to the log bridge and the west woods
  [[-6, -24], [-13, -36], [bx + 5, BRIDGE_Z], [bx - 5, BRIDGE_Z], [-44, -54], [-55, -38], [-58, -16], [-50, 4]],
];

// key places
export const P = {
  start: { x: 29, z: 10.5 },
  sign: { x: 31.5, z: 12.2 },
  tent: { x: -1, z: -4 },
  fire: { x: 1.6, z: 2.6 },
  board: { x: 5.2, z: -5.2 },
  chop: { x: 7.2, z: 3.2 },
  woodpile: { x: 8.4, z: 5.0 },
  blanket: { x: -5.5, z: 3.5 },
  fishRock: { x: -18.6, z: -5 },
  waterPt: { x: -16.6, z: 5.2 },
  spotA: { x: -14.8, z: 12.5 },
  spotB: { x: 11.5, z: -13.5 },
  owlTree: { x: -9.5, z: -16.5 },
  glade: { x: 42, z: -38 },
};

export function pathDist(x, z) {
  let d = 1e9;
  for (const p of PATHS) d = Math.min(d, distToPolyline(x, z, p));
  return d;
}

export function height(x, z) {
  let h = 0.9 + fbm(x * 0.018 + 3.1, z * 0.018 - 1.7, 4) * 3.0 + fbm(x * 0.07, z * 0.07, 2) * 0.35;
  const r = Math.hypot(x, z);
  // hills ringing the forest, hidden mostly in haze
  h += smooth(95, 170, r) * (9 + 9 * fbm(x * 0.012 + 7, z * 0.012, 3));
  // flat camp clearing
  h = lerp(h, CAMP_Y, 1 - smooth(11, 23, r));
  // gentle trail flattening
  const pd = distToPolyline(x, z, PATHS[0]);
  h = lerp(h, h * 0.5 + 0.35, (1 - smooth(1.5, 6, pd)) * 0.6);
  // stream valley and channel
  const s = streamS(x, z), w = streamW(z);
  h = lerp(h, -0.15, 1 - smooth(w, w + 10, s));
  h = lerp(h, -1.35, 1 - smooth(w - 0.7, w + 1.3, s));
  return h;
}

// what the player stands on (includes the log bridge)
export function groundY(x, z) {
  const h = height(x, z);
  if (Math.abs(z - BRIDGE_Z) < 1.1 && streamS(x, z) < streamW(z) + 2.2) return Math.max(h, 0.12);
  return h;
}

export function inWater(x, z) {
  if (Math.abs(z - BRIDGE_Z) < 1.0) return false;
  return streamS(x, z) < streamW(z) + 0.15;
}
