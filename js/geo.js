// Procedural geometry builders used for the animal: profiles, lofted shells, tubes, leaf-shaped paddles.
import * as THREE from '../lib/three.module.min.js';

// Monotone cubic (PCHIP) through [[t, v], ...]; returns f(t). No overshoot, so profiles stay well behaved.
export function P(pts) {
  const n = pts.length, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]);
  return (t) => {
    if (t <= xs[0]) return ys[0]; if (t >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (t > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], s = (t - xs[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * ys[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * ys[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}
export const spow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

// Parametric surface: fn(u, v, out[3]). Normals come from numeric derivatives, so seams and poles shade smoothly.
export function surface(nu, nv, fn, { flip = false, wrapU = false, uv = null } = {}) {
  const cols = nu + 1, rows = nv + 1;
  const pos = new Float32Array(cols * rows * 3), nor = new Float32Array(cols * rows * 3), uvs = new Float32Array(cols * rows * 2);
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], d = [0, 0, 0], p = [0, 0, 0];
  const eu = 0.5 / nu, ev = 0.5 / nv;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const u = i / nu, v = j / nv, k = j * cols + i;
    fn(u, v, p); pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2];
    let u0 = u - eu, u1 = u + eu;
    if (wrapU) { u0 = (u0 + 1) % 1; u1 = u1 % 1; } else { u0 = Math.max(0, u0); u1 = Math.min(1, u1); }
    fn(u0, v, a); fn(u1, v, b); fn(u, Math.max(0, v - ev), c); fn(u, Math.min(1, v + ev), d);
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) {            // pole: look slightly inward along v
      const vv = v < 0.5 ? v + ev * 2 : v - ev * 2;
      fn(u0, vv, a); fn(u1, vv, b);
      ux = b[0] - a[0]; uy = b[1] - a[1]; uz = b[2] - a[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx; l = Math.hypot(nx, ny, nz) || 1;
    }
    const s = (flip ? -1 : 1) / l;
    nor[k * 3] = nx * s; nor[k * 3 + 1] = ny * s; nor[k * 3 + 2] = nz * s;
    if (uv) { uv(u, v, p); uvs[k * 2] = p[0]; uvs[k * 2 + 1] = p[1]; } else { uvs[k * 2] = u; uvs[k * 2 + 1] = v; }
  }
  const idx = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * cols + i;
    if (flip) idx.push(k, k + cols, k + 1, k + 1, k + cols, k + cols + 1);
    else idx.push(k, k + 1, k + cols, k + 1, k + cols + 1, k + cols);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

// Closed tube along +Z from z=0 to z=len. Profiles are functions of t in [0,1]:
// rx, ry (half-widths), optional ryB (belly half-height), ox, oy (centre offsets), e (superellipse exponent).
export function tube(len, prof, { nu = 14, nv = 14, flip = false } = {}) {
  const { rx, ry, ryB = null, ox = () => 0, oy = () => 0, e = () => 1 } = prof;
  return surface(nu, nv, (u, v, o) => {
    const a = u * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), ex = e(v);
    const ryy = sa >= 0 || !ryB ? ry(v) : ryB(v);
    o[0] = ox(v) + rx(v) * spow(ca, ex); o[1] = oy(v) + ryy * spow(sa, ex); o[2] = v * len;
  }, { wrapU: true, flip });
}

// Flat leaf-like paddle in the XZ plane, growing along +Z from the origin. hw(t) = half-width profile,
// thick = lens thickness, bend(t) = vertical offset. Returns the blade and a fringe strip for setae.
export function leaf(len, hw, { thick = 0.004, nu = 10, nv = 18, bend = () => 0, cup = 0, fringe = 0, skew = () => 0, fringeFrom = 0.0 } = {}) {
  const blade = surface(nu * 2, nv, (u, v, o) => {
    // u wraps around the lens: top side 0..0.5 goes -1..1 across, bottom side returns
    const side = u < 0.5 ? 1 : -1; const s = u < 0.5 ? u * 4 - 1 : 3 - u * 4;
    const w = hw(v);
    o[0] = s * w + skew(v); o[2] = v * len;
    o[1] = bend(v) + side * thick * Math.sqrt(Math.max(0, 1 - s * s)) * Math.min(1, w * 40) + cup * (s * s) * w;
  }, { wrapU: true, flip: true, uv: (u, v, o) => { o[0] = u < 0.5 ? u * 2 : 2 - u * 2; o[1] = v; } });
  let fr = null;
  if (fringe > 0) {
    // outline: left edge tip-ward, then right edge back; strip pushed outward along the outline normal
    const N = nv * 2 + 1, pts = [];
    for (let i = 0; i <= nv; i++) { const v = fringeFrom + (1 - fringeFrom) * i / nv; pts.push([-hw(v) + skew(v), bend(v), v * len]); }
    for (let i = nv - 1; i >= 0; i--) { const v = fringeFrom + (1 - fringeFrom) * i / nv; pts.push([hw(v) + skew(v), bend(v), v * len]); }
    const pos = [], uvs = [], nor = [], idx = [];
    let acc = 0;
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)], p = pts[i];
      let tx = p1[0] - p0[0], tz = p1[2] - p0[2]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      // outward normal in the plane: the outline runs counter-clockwise seen from above (left edge going +z)
      const nx = -tz, nz = tx;
      if (i > 0) acc += Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]);
      pos.push(p[0] - nx * fringe * 0.08, p[1], p[2] - nz * fringe * 0.08, p[0] + nx * fringe, p[1] - fringe * 0.06, p[2] + nz * fringe + fringe * 0.35);
      uvs.push(acc / fringe * 0.5, 0, acc / fringe * 0.5, 1);
      nor.push(0, 1, 0, 0, 1, 0);
      if (i < pts.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    fr = new THREE.BufferGeometry();
    fr.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fr.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    fr.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    fr.setIndex(idx);
  }
  return { blade, fringe: fr };
}
