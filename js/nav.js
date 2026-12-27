// Where the animal can put its body: a map of everything solid that stands on the sand (rocks, the shell,
// every loose stone), measured from the real meshes, plus route finding round it.
import * as THREE from '../lib/three.module.min.js';
import { TANK, BURROW, sandHeight } from './layout.js';
import { clamp } from './util.js';

const CELL = 0.5;
const NX = Math.round(TANK.W / CELL), NZ = Math.round(TANK.D / CELL), N = NX * NZ;
const BAND = 4.0;                    // a thing blocks the way only if it reaches down to within this of the sand
const GATE = 8.5;                    // keep in step with brain.js: the animal walks the burrow axis out to here
const SQ2 = Math.SQRT2;
const ci = (x) => (x - TANK.x0) / CELL - 0.5, cj = (z) => (z - TANK.z0) / CELL - 0.5;   // cell centres sit on whole numbers
const cx = (i) => TANK.x0 + (i + 0.5) * CELL, cz = (j) => TANK.z0 + (j + 0.5) * CELL;

export function buildNav(solids) {
  const sand = new Float32Array(N), h = new Float32Array(N);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) sand[j * NX + i] = sandHeight(cx(i), cz(j));

  // ---- height of solid things above the sand, one mesh at a time ----
  const top = new Float32Array(N).fill(-1e9), low = new Float32Array(N).fill(1e9), touched = [];
  const put = (k, y) => { if (top[k] === -1e9) touched.push(k); if (y > top[k]) top[k] = y; if (y < low[k]) low[k] = y; };
  const flush = () => {
    for (const k of touched) { if (low[k] < sand[k] + BAND) h[k] = Math.max(h[k], top[k] - sand[k]); top[k] = -1e9; low[k] = 1e9; }
    touched.length = 0;
  };
  const v = new THREE.Vector3(), m4 = new THREE.Matrix4();
  const raster = (geo, mat) => {
    const pos = geo.attributes.position, idx = geo.index, n = pos.count, P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mat); P[i * 3] = ci(v.x); P[i * 3 + 1] = v.y; P[i * 3 + 2] = cj(v.z); }
    for (let i = 0; i < n; i++) {
      const a = Math.round(P[i * 3]), b = Math.round(P[i * 3 + 2]);
      if (a >= 0 && a < NX && b >= 0 && b < NZ) put(b * NX + a, P[i * 3 + 1]);
    }
    const nt = (idx ? idx.count : n) / 3;
    for (let t = 0; t < nt; t++) {
      const a = (idx ? idx.getX(t * 3) : t * 3) * 3, b = (idx ? idx.getX(t * 3 + 1) : t * 3 + 1) * 3, c = (idx ? idx.getX(t * 3 + 2) : t * 3 + 2) * 3;
      const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], qx = P[c], qy = P[c + 1], qz = P[c + 2];
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, qx))), i1 = Math.min(NX - 1, Math.floor(Math.max(ax, bx, qx)));
      const j0 = Math.max(0, Math.ceil(Math.min(az, bz, qz))), j1 = Math.min(NZ - 1, Math.floor(Math.max(az, bz, qz)));
      if (i0 > i1 || j0 > j1) continue;
      const d = (bz - qz) * (ax - qx) + (qx - bx) * (az - qz);
      if (Math.abs(d) < 1e-9) continue;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const w0 = ((bz - qz) * (i - qx) + (qx - bx) * (j - qz)) / d, w1 = ((qz - az) * (i - qx) + (ax - qx) * (j - qz)) / d, w2 = 1 - w0 - w1;
        if (w0 < -0.002 || w1 < -0.002 || w2 < -0.002) continue;
        put(j * NX + i, w0 * ay + w1 * by + w2 * qy);
      }
    }
  };
  for (const root of solids) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      if (o.isInstancedMesh) for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m4); m4.premultiply(o.matrixWorld); raster(o.geometry, m4); flush(); }
      else { raster(o.geometry, o.matrixWorld); flush(); }
    });
  }

  // ---- what that means for a body of a given length ----
  const sd = new Float32Array(N), walk = new Float32Array(N), ok = new Uint8Array(N), tmp = new Float32Array(N);
  const nav = { CELL, NX, NZ, h, sd, need: 1, step: 0.7, L: 0 };
  // ---- things the keeper sets on the sand afterwards: circles [x, z, r, height] laid over the measured map ----
  const h0 = Float32Array.from(h);
  const press = (list) => {
    h.set(h0);
    for (const [x, z, r, hh] of list) {
      const i0 = Math.max(0, Math.floor(ci(x - r))), i1 = Math.min(NX - 1, Math.ceil(ci(x + r))), j0 = Math.max(0, Math.floor(cj(z - r))), j1 = Math.min(NZ - 1, Math.ceil(cj(z + r)));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if ((cx(i) - x) ** 2 + (cz(j) - z) ** 2 <= r * r) { const k = j * NX + i; if (hh > h[k]) h[k] = hh; }
    }
  };
  const again = (L) => { nav.L = 0; nav.setSize(L); };
  nav.setExtra = (list) => { press(list); again(nav.L || 6); };
  // open floor a full-grown animal could NOT get to from its door with `test` in place, in cells; the map is left as `real` has it
  nav.roomIf = (test, real, L = 16) => { const keep = nav.L || 6; press(test); again(L); let n = 0; for (let k = 0; k < N; k++) if (sd[k] >= nav.need && !ok[k]) n++; press(real); again(keep); return n; };
  nav.base = (x, z) => bil(h0, x, z);
  const gateX = BURROW.x + BURROW.dx * GATE, gateZ = BURROW.z + BURROW.dz * GATE;
  const sweep = (d) => {            // two-pass chamfer distance, in cells
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i; let m = d[k]; if (m === 0) continue;
      if (i > 0) m = Math.min(m, d[k - 1] + 1); if (j > 0) { m = Math.min(m, d[k - NX] + 1); if (i > 0) m = Math.min(m, d[k - NX - 1] + SQ2); if (i < NX - 1) m = Math.min(m, d[k - NX + 1] + SQ2); }
      d[k] = m;
    }
    for (let j = NZ - 1; j >= 0; j--) for (let i = NX - 1; i >= 0; i--) {
      const k = j * NX + i; let m = d[k]; if (m === 0) continue;
      if (i < NX - 1) m = Math.min(m, d[k + 1] + 1); if (j < NZ - 1) { m = Math.min(m, d[k + NX] + 1); if (i < NX - 1) m = Math.min(m, d[k + NX + 1] + SQ2); if (i > 0) m = Math.min(m, d[k + NX - 1] + SQ2); }
      d[k] = m;
    }
  };
  nav.setSize = (L) => {
    if (Math.abs(L - nav.L) < 0.05) return;
    nav.L = L; nav.step = clamp(0.11 * L, 0.6, 1.3); nav.need = 0.10 * L + 0.35;
    const solid = new Uint8Array(N);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, x = cx(i), z = cz(j);
      const rx = x - BURROW.x, rz = z - BURROW.z, along = rx * BURROW.dx + rz * BURROW.dz, lat = rx * BURROW.dz - rz * BURROW.dx;
      const lane = along > -4 && along < GATE + 0.5 && Math.abs(lat) < 1.7;          // the doorway itself is always open
      solid[k] = (h[k] > nav.step && !lane) || i === 0 || j === 0 || i === NX - 1 || j === NZ - 1 ? 1 : 0;
      walk[k] = Math.min(h[k], nav.step);
    }
    for (let k = 0; k < N; k++) sd[k] = solid[k] ? 0 : 1e6; sweep(sd);
    for (let k = 0; k < N; k++) tmp[k] = solid[k] ? 1e6 : 0; sweep(tmp);
    for (let k = 0; k < N; k++) sd[k] = solid[k] ? -(tmp[k] - 0.5) * CELL : (sd[k] - 0.5) * CELL;
    // everything the body can get to from the doorway
    ok.fill(0);
    const gi = clamp(Math.round(ci(gateX)), 1, NX - 2), gj = clamp(Math.round(cj(gateZ)), 1, NZ - 2), stack = [gj * NX + gi];
    ok[stack[0]] = 1;
    while (stack.length) {
      const k = stack.pop(), i = k % NX, j = (k - i) / NX;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (!a && !b) continue; const i2 = i + a, j2 = j + b; if (i2 < 1 || j2 < 1 || i2 > NX - 2 || j2 > NZ - 2) continue;
        const k2 = j2 * NX + i2; if (ok[k2] || sd[k2] < nav.need) continue; ok[k2] = 1; stack.push(k2);
      }
    }
  };
  const bil = (A, x, z) => {
    const u = clamp(ci(x), 0, NX - 1.001), w = clamp(cj(z), 0, NZ - 1.001), i = Math.floor(u), j = Math.floor(w), fu = u - i, fw = w - j, k = j * NX + i;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fw) + (A[k + NX] * (1 - fu) + A[k + NX + 1] * fu) * fw;
  };
  // distance (cm) to the nearest thing too tall to step over; negative inside it
  nav.dist = (x, z) => bil(sd, x, z);
  nav.grad = (x, z, out) => {
    const gx = bil(sd, x + CELL, z) - bil(sd, x - CELL, z), gz = bil(sd, x, z + CELL) - bil(sd, x, z - CELL), l = Math.hypot(gx, gz);
    if (l < 1e-5) { out.x = 0; out.z = 0; } else { out.x = gx / l; out.z = gz / l; }
    return out;
  };
  // height above the sand of what the feet stand on here (pebbles), and of whatever is here at all
  nav.lift = (x, z) => bil(walk, x, z);
  nav.height = (x, z) => bil(h, x, z);
  nav.reach = (x, z) => { const i = clamp(Math.round(ci(x)), 0, NX - 1), j = clamp(Math.round(cj(z)), 0, NZ - 1); return ok[j * NX + i] === 1; };
  nav.free = (x, z, pad = 0) => nav.reach(x, z) && nav.dist(x, z) >= nav.need + pad;
  nav.los = (x0, z0, x1, z1, clear = nav.need) => {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / (CELL * 0.6)));
    for (let s = 0; s <= n; s++) { const t = s / n; if (bil(sd, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t) < clear) return false; }
    return true;
  };

  nav.room0 = nav.roomIf([], []);
  // ---- route finding (A* over the cells the body fits in) ----
  const gCost = new Float32Array(N), from = new Int32Array(N), stamp = new Uint32Array(N), closed = new Uint32Array(N);
  let tick = 0;
  const nearestOk = (x, z) => {
    const i0 = clamp(Math.round(ci(x)), 1, NX - 2), j0 = clamp(Math.round(cj(z)), 1, NZ - 2);
    if (ok[j0 * NX + i0]) return j0 * NX + i0;
    let best = -1, bd = 1e9;
    for (let r = 1; r <= 24 && best < 0; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
      const i = i0 + a, j = j0 + b; if (i < 1 || j < 1 || i > NX - 2 || j > NZ - 2 || !ok[j * NX + i]) continue;
      const d = a * a + b * b; if (d < bd) { bd = d; best = j * NX + i; }
    }
    return best;
  };
  nav.path = (x0, z0, x1, z1) => {
    const s = nearestOk(x0, z0), g = nearestOk(x1, z1);
    if (s < 0 || g < 0) return null;
    tick++;
    const gi = g % NX, gj = (g - gi) / NX, soft = nav.need + 1.6;
    const heap = [], hf = [];           // binary heap of cells keyed by f
    const push = (k, f) => { let i = heap.length; heap.push(k); hf.push(f); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = k; hf[i] = f; };
    const pop = () => {
      const out = heap[0], k = heap.pop(), f = hf.pop(), n = heap.length;
      if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; heap[i] = heap[c]; hf[i] = hf[c]; i = c; } heap[i] = k; hf[i] = f; }
      return out;
    };
    const est = (k) => { const i = k % NX, j = (k - i) / NX, a = Math.abs(i - gi), b = Math.abs(j - gj); return (Math.max(a, b) + (SQ2 - 1) * Math.min(a, b)) * CELL; };
    gCost[s] = 0; from[s] = -1; stamp[s] = tick; push(s, est(s));
    let found = false;
    while (heap.length) {
      const k = pop(); if (closed[k] === tick) continue; closed[k] = tick;
      if (k === g) { found = true; break; }
      const i = k % NX, j = (k - i) / NX;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (!a && !b) continue; const k2 = (j + b) * NX + i + a; if (!ok[k2] || closed[k2] === tick) continue;
        if (a && b && (!ok[k + a] || !ok[k + b * NX])) continue;                    // no cutting corners
        const tight = Math.max(0, soft - sd[k2]) / 1.6;
        const c = gCost[k] + (a && b ? SQ2 : 1) * CELL * (1 + 1.6 * tight);
        if (stamp[k2] === tick && gCost[k2] <= c) continue;
        gCost[k2] = c; from[k2] = k; stamp[k2] = tick; push(k2, c + est(k2));
      }
    }
    if (!found) return null;
    const raw = []; for (let k = g; k >= 0; k = from[k]) { const i = k % NX; raw.push({ x: cx(i), z: cz((k - i) / NX) }); }
    raw.reverse();
    if (nav.dist(x1, z1) >= nav.need * 0.6 && Math.hypot(x1 - raw[raw.length - 1].x, z1 - raw[raw.length - 1].z) < 3) raw.push({ x: x1, z: z1 });
    // pull the string tight
    const out = []; let ax = x0, az = z0, i = 0;
    const clear = nav.need + 0.15;
    while (i < raw.length) {
      let far = i;
      for (let k = Math.min(raw.length - 1, i + 80); k > i; k--) if (nav.los(ax, az, raw[k].x, raw[k].z, clear)) { far = k; break; }
      out.push(raw[far]); ax = raw[far].x; az = raw[far].z; i = far + 1;
    }
    return out;
  };
  // text picture for checking: # too tall, + stepped over, . open sand the body can reach, space = cannot be reached
  nav.dump = (stepX = 2) => {
    const rows = [];
    for (let j = 0; j < NZ; j += 2) { let r = ''; for (let i = 0; i < NX; i += stepX) { const k = j * NX + i; r += sd[k] < 0 ? '#' : !ok[k] ? ' ' : walk[k] > 0.15 ? '+' : '.'; } rows.push(r); }
    return rows.join('\n');
  };
  nav.setSize(6);
  return nav;
}
