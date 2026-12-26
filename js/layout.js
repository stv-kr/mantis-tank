// Tank dimensions (cm) and the sand heightfield, shared by rendering and behaviour.
import { fbm, smoothstep } from './util.js';

export const TANK = { W: 76, D: 40, H: 42, x0: -38, x1: 38, z0: -20, z1: 20 };

// Burrow: entrance point on the sand and the outward-facing direction (unit, xz).
export const BURROW = { x: -5.5, z: 4.5, dx: 0.42, dz: 0.9075, radius: 3.1, length: 17 };

const MOUNDS = [
  { x: -19, z: -7, rx: 19, rz: 11, a: 1.6 },   // under the main rock pile
  { x: 23, z: -10, rx: 13, rz: 9, a: 1.2 },    // right rock group
  { x: BURROW.x + BURROW.dx * 2.5, z: BURROW.z + BURROW.dz * 2.5, rx: 4.2, rz: 4.2, a: -0.9 }, // scooped entrance
  { x: BURROW.x + 7.5, z: BURROW.z + 5.0, rx: 4.5, rz: 3.5, a: 0.7 },  // spoil heap
  { x: BURROW.x - 4.5, z: BURROW.z + 7.5, rx: 4.0, rz: 3.0, a: 0.55 },
];

export function sandHeight(x, z) {
  const back = smoothstep(16, -18, z);
  let h = 3.4 + 2.4 * back;
  h += (fbm(x * 0.05 + 3.1, z * 0.05 + 1.7, 3, 11) - 0.5) * 2.4;
  h += (fbm(x * 0.19, z * 0.19, 2, 23) - 0.5) * 0.45;
  for (const m of MOUNDS) {
    const dx = (x - m.x) / m.rx, dz = (z - m.z) / m.rz;
    h += m.a * Math.exp(-(dx * dx + dz * dz));
  }
  return h;
}
export function sandNormal(x, z, out) {
  const e = 0.6;
  const hx = sandHeight(x + e, z) - sandHeight(x - e, z);
  const hz = sandHeight(x, z + e) - sandHeight(x, z - e);
  const l = Math.hypot(hx, 2 * e, hz);
  out.x = -hx / l; out.y = 2 * e / l; out.z = -hz / l;
  return out;
}
