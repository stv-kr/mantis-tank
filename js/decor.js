// Things the keeper buys and sets on the sand: corals, seaweed, shells and loose rock. Sizes are in centimetres and
// every piece has its origin where it meets the sand. Corals and seaweed are built here; rocks and the conch are
// copies of the scanned models the tank already holds.
import * as THREE from '../lib/three.module.min.js';
import { noise3, Soup, M, lump, tube, coil } from './props.js';
import { DECOR, DECOR_MAX, DECOR_KINDS, footprint } from './game.js';
import { TANK, BURROW, sandHeight } from './layout.js';

const TAU = Math.PI * 2, V = THREE.Vector3;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rng = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

export { DECOR, DECOR_MAX, DECOR_KINDS, footprint };

export const decorTime = { value: 0 };    // seconds, for everything that sways
const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m; };
const solid = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, ...o });
// Sway: each vertex carries how far it moves (cm) and its phase. The shadow keeps the rest pose.
function swaying(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = decorTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSway; uniform float uT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.x += (sin(uT * 0.9 + aSway.y) * 0.65 + sin(uT * 1.7 + aSway.y * 1.7 + position.y * 0.45) * 0.35) * aSway.x;
        transformed.z += (cos(uT * 0.75 + aSway.y * 1.3) * 0.6 + sin(uT * 1.4 + aSway.y) * 0.4) * aSway.x * 0.7;`);
  };
  return mat;
}
const withSway = (geo, sw) => { geo.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 2)); return geo; };
// A strip along a curve: centre(t) and side(t) give [x, y, z], half(t) its half width. uv = (t, 0 | 0.5 | 1).
function ribbon(centre, side, half, n, crease = 0) {
  const pos = [], uv = [], idx = [], cols = crease ? 3 : 2;
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = centre(t), s = side(t), w = half(t);
    for (let k = 0; k < cols; k++) {
      const e = cols === 3 ? k - 1 : k * 2 - 1, mid = cols === 3 && k === 1 ? crease * w : 0;
      pos.push(c[0] + s[0] * w * e - s[2] * mid, c[1] + s[1] * w * e, c[2] + s[2] * w * e + s[0] * mid); uv.push(t, (e + 1) / 2);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < cols - 1; k++) { const a = i * cols + k, b = a + cols; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}
// Thin blades let the light through, so both faces take the light from above: the same strip twice, one wound each way,
// with normals leaning up.
const flipped = (g) => { const o = g.clone(); for (const k of ['position', 'normal', 'uv']) { const a = o.attributes[k], n = a.itemSize, arr = a.array; for (let i = 0; i < a.count; i += 3) for (let c = 0; c < n; c++) { const t = arr[(i + 1) * n + c]; arr[(i + 1) * n + c] = arr[(i + 2) * n + c]; arr[(i + 2) * n + c] = t; } } return o; };
const sunny = (g, k = 0.7) => { const N = g.attributes.normal; for (let j = 0; j < N.count; j++) { const x = N.getX(j) * (1 - k), y = N.getY(j) * (1 - k) + k, z = N.getZ(j) * (1 - k), l = Math.hypot(x, y, z) || 1; N.setXYZ(j, x / l, y / l, z / l); } return g; };
const bez = (p, m, q, u) => { const a = 1 - u; return [a * a * p.x + 2 * a * u * m.x + u * u * q.x, a * a * p.y + 2 * a * u * m.y + u * u * q.y, a * a * p.z + 2 * a * u * m.z + u * u * q.z]; };

// ---------- corals ----------
function acro() {
  const s = new Soup(), r = rng(11);
  s.add(lump(1.0, 2, 2.3, 0.75, 2.0, 0.14, 3), (x, y, z) => mix3([0.40, 0.35, 0.38], [0.56, 0.50, 0.48], noise3(x * 3, y * 3, z * 3)), M(0, 0.2, 0));
  const grow = (p, d, rad, len, depth) => {
    const bend = new V(r() - 0.5, 0.3, r() - 0.5).multiplyScalar(0.4 * len), q = p.clone().addScaledVector(d, len).add(bend), mid = p.clone().addScaledVector(d, len * 0.55);
    const end = depth === 0;
    const g = tube((u) => bez(p, mid, q, u), (u, phi) => rad * (1 - (end ? 0.8 : 0.28) * u) * (1 + 0.09 * Math.sin(phi * 3 + u * 9)), end ? 4 : 3, 6, [0.31, 0.12, 0.94]).toNonIndexed();
    const uv = g.attributes.uv; let i = 0;
    s.add(g, (x, y, z) => {
      const u = uv.getX(i++);
      let c = mix3([0.58, 0.45, 0.33], [0.78, 0.65, 0.47], noise3(x * 5, y * 5, z * 5));
      c = mix3(c, [0.38, 0.27, 0.19], sstep(0.66, 0.78, noise3(x * 19, y * 19, z * 19)) * 0.5);         // polyp pits
      return end ? mix3(c, [0.88, 0.85, 0.97], sstep(0.3, 0.95, u)) : c;                                // pale growing tips
    });
    if (end) return;
    const n = depth >= 3 ? 3 : 2 + (r() < 0.45 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const az = (k / n) * TAU + r() * 1.3, tilt = 0.42 + r() * 0.42, a = new V(Math.cos(az), 0, Math.sin(az));
      a.addScaledVector(d, -a.dot(d)).normalize();
      const nd = d.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(a, Math.sin(tilt)); nd.y = Math.max(nd.y, 0.18); nd.normalize();
      grow(q, nd, rad * 0.73, len * (0.70 + r() * 0.2), depth - 1);
    }
  };
  for (let k = 0; k < 3; k++) { const az = k * 2.1 + 0.4; grow(new V(Math.cos(az) * 0.8, 0.5, Math.sin(az) * 0.7), new V(Math.cos(az) * 0.42, 0.9, Math.sin(az) * 0.42).normalize(), 0.5, 2.2, 3); }
  return mesh(s.build(), solid());
}

let brainTex = null;
function brainTexture() {
  if (brainTex) return brainTex;
  const W = 512, c = document.createElement('canvas'); c.width = c.height = W;
  const x = c.getContext('2d'), img = x.createImageData(W, W), d = img.data;
  for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
    const u = px / W * 26, v = py / W * 26, n = noise3(u, v, 1.3) + 0.35 * noise3(u * 2.1, v * 2.1, 7.7);
    const ridge = sstep(0.30, 0.70, 0.5 + 0.5 * Math.sin(n * 34));              // lines of equal noise wander the way the valleys do; walls and valleys about as wide
    const fine = 0.86 + 0.14 * noise3(u * 9, v * 9, 3), o = (py * W + px) * 4;
    d[o] = 255 * lerp(0.19, 0.55, ridge) * fine; d[o + 1] = 255 * lerp(0.36, 0.46, ridge) * fine; d[o + 2] = 255 * lerp(0.24, 0.33, ridge) * fine; d[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  brainTex = new THREE.CanvasTexture(c); brainTex.colorSpace = THREE.SRGBColorSpace; brainTex.anisotropy = 4;
  return brainTex;
}
function brain() {
  const TH = 1.9, g = new THREE.SphereGeometry(1, 44, 22, 0, TAU, 0, TH), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (noise3(x * 1.7 + 5, y * 1.7, z * 1.7) - 0.5) * 0.22;
    const rho = Math.acos(clamp(y, -1, 1)) / TH, phi = Math.atan2(z, x);
    p.setXYZ(i, x * k * 4.3, y * k * 2.9 + 0.75, z * k * 4.0); uv.setXY(i, 0.5 + 0.5 * rho * Math.cos(phi), 0.5 + 0.5 * rho * Math.sin(phi));
  }
  g.computeVertexNormals();
  const t = brainTexture();
  return mesh(g, new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 1.4, roughness: 0.72 }));
}

function mush() {
  const s = new Soup(), r = rng(5), SX = 3.3, SY = 1.9, SZ = 2.8, WOB = 0.16, SEED = 9;
  const rockC = (x, y, z) => mix3(mix3([0.34, 0.33, 0.32], [0.52, 0.50, 0.47], noise3(x * 1.6, y * 1.6, z * 1.6)), [0.50, 0.33, 0.52], sstep(0.5, 0.7, noise3(x * 0.9 + 4, y * 0.9, z * 0.9)) * 0.6);
  s.add(lump(1, 3, SX, SY, SZ, WOB, SEED), rockC, M(0, 0.85, 0));
  const PAL = [[[0.38, 0.13, 0.14], [0.62, 0.30, 0.22]], [[0.15, 0.31, 0.25], [0.36, 0.54, 0.39]], [[0.27, 0.23, 0.42], [0.46, 0.44, 0.63]]];
  const up = new V(0, 1, 0), quat = new THREE.Quaternion(), mat = new THREE.Matrix4();
  for (let k = 0; k < 12; k++) {
    const az = k * 2.39996 + 0.3, el = 0.18 + 1.1 * Math.sqrt((k + 0.5) / 12), dx = Math.sin(el) * Math.cos(az), dy = Math.cos(el), dz = Math.sin(el) * Math.sin(az);
    const w = 1 + (noise3(dx * 3.1 + SEED, dy * 3.1, dz * 3.1) - 0.5) * 2 * WOB, P = new V(dx * w * SX, dy * w * SY + 0.85, dz * w * SZ);
    const n = new V(dx / SX, dy / SY, dz / SZ).normalize().lerp(up, 0.3).normalize(), R = 0.75 + r() * 0.65, pal = PAL[k % 5 === 4 ? 2 : k % 2], ph = r() * TAU;
    const NS = 14, RING = [0, 0.32, 0.62, 0.86, 1], pos = [], uv = [], idx = [];
    for (let j = 0; j < RING.length; j++) for (let i = 0; i <= NS; i++) {
      const rho = RING[j], phi = (i / NS) * TAU;
      pos.push(Math.cos(phi) * rho * R, R * (0.30 + 0.10 * (1 - rho * rho) + 0.13 * rho * rho * Math.sin(3 * phi + ph)) - (j === 0 ? 0.03 * R : 0), Math.sin(phi) * rho * R); uv.push(rho, i / NS);
    }
    for (let j = 0; j < RING.length - 1; j++) for (let i = 0; i < NS; i++) { const a = j * (NS + 1) + i, b = a + NS + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const g2 = g.toNonIndexed(), u2 = g2.attributes.uv; let i = 0;
    mat.compose(P, quat.setFromUnitVectors(up, n), new V(1, 1, 1));
    s.add(g2, (x, y, z) => {
      const rho = u2.getX(i), phi = u2.getY(i) * TAU; i++;
      let c = mix3(pal[0], pal[1], (0.5 + 0.5 * Math.sin(phi * 21 + rho * 3)) * sstep(0.25, 0.95, rho) * 0.5 + sstep(0.85, 1, rho) * 0.3 + (noise3(x * 5 + k, y * 5, z * 5) - 0.5) * 0.5);
      c = mix3(c, [0.80, 0.74, 0.58], sstep(0.24, 0.0, rho) * 0.7);                  // the mouth
      return c;
    }, mat);
    const stalk = new THREE.CylinderGeometry(R * 0.42, R * 0.34, R * 0.42, 8, 1, true); stalk.translate(0, R * 0.1, 0);
    s.add(stalk, () => mix3(pal[0], [0.3, 0.26, 0.24], 0.45), mat);
  }
  return mesh(s.build(), solid({ roughness: 0.6, side: THREE.DoubleSide }));
}

function leather() {
  const s = new Soup(), r = rng(17), sw = [], HT = 5.1, body = (y) => 0.10 * Math.pow(clamp(y / HT, 0, 1), 2);
  const skin = (x, y, z) => mix3([0.70, 0.56, 0.46], [0.82, 0.70, 0.58], noise3(x * 2.2, y * 2.2, z * 2.2));
  const stalk = tube((u) => [0.35 * u, 0.1 + 4.3 * u, 0.15 * u * u], (u) => lerp(1.5, 1.05, sstep(0, 0.5, u)) + 0.35 * sstep(0.8, 1, u), 8, 12, [0, 0, 1]);
  s.add(stalk, (x, y, z) => { sw.push(body(y), 0); return skin(x, y, z); });
  const R = 3.7, NS = 30, NR = 9, ruff = (rho, phi) => 0.85 * rho * rho * rho * Math.sin(3 * phi + 0.6) + 0.22 * rho * rho * Math.sin(5 * phi + 2);
  const top = (rho, phi) => 4.55 + 0.6 * (1 - rho * rho) + ruff(rho, phi), rad = (phi) => R * (1 + 0.07 * Math.sin(2 * phi + 1));
  for (const under of [0, 1]) {
    const pos = [], idx = [];
    for (let j = 0; j <= NR; j++) for (let i = 0; i <= NS; i++) {
      const rho = j / NR, phi = (i / NS) * TAU, y = top(rho, phi) - (under ? 0.08 + 0.55 * (1 - Math.pow(rho, 4)) : 0);
      pos.push(0.35 + Math.cos(phi) * rho * rad(phi), y, 0.15 + Math.sin(phi) * rho * rad(phi));
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NS; i++) { const a = j * (NS + 1) + i, b = a + NS + 1; under ? idx.push(a, a + 1, b, a + 1, b + 1, b) : idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    s.add(g, (x, y, z) => { sw.push(body(y), 0); const c = skin(x, y, z); return under ? mix3(c, [0.5, 0.4, 0.34], 0.4) : c; });
  }
  const cone = new THREE.ConeGeometry(0.05, 0.42, 3, 1, true); cone.translate(0, 0.21, 0);
  for (let k = 0; k < 640; k++) {
    const rho = Math.sqrt(r()) * 0.97, phi = r() * TAU, ph = r() * TAU, lean = rho * 0.55;
    s.add(cone, (x, y) => { sw.push(body(HT) + 0.12 * (y / 0.42), ph); return mix3([0.74, 0.64, 0.52], [0.92, 0.88, 0.72], y / 0.42); },
      M(0.35 + Math.cos(phi) * rho * rad(phi), top(rho, phi) - 0.03, 0.15 + Math.sin(phi) * rho * rad(phi), Math.sin(phi) * lean, 0, -Math.cos(phi) * lean));
  }
  return mesh(withSway(s.build(), sw), swaying(solid({ roughness: 0.7 })));
}

function fan() {
  const s = new Soup(), r = rng(23), sw = [], H = 12.5;
  const col = (x, y, z) => { sw.push(0.6 * Math.pow(clamp(y / H, 0, 1), 1.6), x * 0.2); return mix3([0.40, 0.15, 0.50], [0.64, 0.32, 0.72], noise3(x * 4, y * 4, z * 4)); };
  s.add(lump(0.9, 2, 1.3, 0.5, 1.0, 0.1, 2), (x, y, z) => { sw.push(0, 0); return mix3([0.36, 0.30, 0.33], [0.5, 0.44, 0.44], noise3(x * 3, y * 3, z * 3)); }, M(0, 0.15, 0));
  const grow = (px, py, pz, ang, len, rad, depth) => {
    ang = clamp(ang, -1.2, 1.2);
    const qx = px + Math.sin(ang) * len, qy = py + Math.cos(ang) * len, qz = pz + (r() - 0.5) * 0.35, bow = (r() - 0.5) * 0.25 * len;
    s.add(tube((u) => [lerp(px, qx, u) + Math.sin(u * Math.PI) * bow * Math.cos(ang), lerp(py, qy, u) - Math.sin(u * Math.PI) * bow * Math.sin(ang), lerp(pz, qz, u)], (u) => rad * (1 - 0.25 * u), 3, 4, [0, 0, 1]), col);
    if (depth === 0) return;
    const side = r() < 0.5 ? -1 : 1;
    grow(qx, qy, qz, ang + (r() - 0.5) * 0.4, len * 0.84, rad * 0.82, depth - 1);
    grow(qx, qy, qz, ang + side * (0.5 + r() * 0.4), len * 0.72, rad * 0.72, depth - 1);
    if (depth > 2 && r() < 0.65) grow(lerp(px, qx, 0.5), lerp(py, qy, 0.5), lerp(pz, qz, 0.5), ang - side * (0.6 + r() * 0.3), len * 0.62, rad * 0.62, depth - 2);
  };
  grow(0, 0.3, 0, 0.05, 2.5, 0.3, 6);
  return mesh(withSway(s.build(), sw), swaying(solid({ roughness: 0.75 })));
}

// ---------- seaweed ----------
// Caulerpa: oval blades of many lengths rising from a runner that creeps over the sand
function caulerpa() {
  const s = new Soup(), r = rng(31), sw = [];
  const run = (u) => [-3.4 + 6.8 * u, 0.12 + 0.07 * Math.sin(u * 9), 0.7 * Math.sin(u * 5.2)];
  s.add(tube(run, () => 0.10, 14, 4, [0, 1, 0]), () => { sw.push(0, 0); return [0.20, 0.36, 0.13]; });
  for (let k = 0; k < 26; k++) {
    const b = run(clamp((k + 0.2 + r() * 0.6) / 26, 0, 1)), L = 2.4 + Math.pow(r(), 1.4) * 5.2, W = 0.30 + r() * 0.24, az = r() * TAU, tw = (r() - 0.5) * 2.2;
    const lx = (r() - 0.5) * 0.9 * L * 0.35, lz = (r() - 0.5) * 0.9 * L * 0.35, bz = (r() - 0.5) * 1.5, ph = r() * TAU, tint = (r() - 0.5) * 0.3;
    const g = ribbon((t) => [b[0] + lx * Math.pow(t, 1.7) + 0.14 * Math.sin(t * 5 + ph), b[1] + L * (t - 0.10 * t * t), b[2] + bz + lz * Math.pow(t, 1.7)], (t) => [Math.cos(az + t * tw), 0, Math.sin(az + t * tw)],
      (t) => W * Math.pow(Math.sin(Math.PI * (0.03 + 0.95 * t)), 0.38) * sstep(0, 0.1, t) * (1 + 0.13 * Math.sin(t * 19 + ph)), 8, 0.14);
    for (const side of [sunny(g, 0.55), sunny(flipped(g), 0.55)]) {
      const uv = side.attributes.uv; let i = 0;
      s.add(side, (x, y, z) => {
        const t = uv.getX(i), e = uv.getY(i); i++; sw.push(0.85 * Math.pow(t, 1.7) * (L / 7), ph);
        let c = t < 0.5 ? mix3([0.13, 0.28, 0.12], [0.22, 0.42, 0.17], t * 2) : mix3([0.22, 0.42, 0.17], [0.38, 0.53, 0.24], t * 2 - 1);
        c = mix3(c, [0.10, 0.23, 0.10], e === 0.5 ? 0.35 : 0); const n = 0.86 + 0.28 * noise3(x * 2.5, y * 2.5, z * 2.5) + tint;
        return [c[0] * n, c[1] * n, c[2] * n];
      });
    }
  }
  return mesh(withSway(s.build(), sw), swaying(solid({ roughness: 0.6 })));
}

// A red bush of thin, forking branches
function redalg() {
  const s = new Soup(), r = rng(47), sw = [], H = 6.5;
  s.add(lump(0.8, 2, 1.5, 0.45, 1.3, 0.14, 6), (x, y, z) => { sw.push(0, 0); return mix3([0.38, 0.35, 0.34], [0.52, 0.48, 0.46], noise3(x * 3, y * 3, z * 3)); }, M(0, 0.1, 0));
  const grow = (p, d, len, rad, depth, ph) => {
    const q = p.clone().addScaledVector(d, len), mid = p.clone().addScaledVector(d, len * 0.5).add(new V(r() - 0.5, (r() - 0.3) * 0.6, r() - 0.5).multiplyScalar(0.45 * len));
    s.add(tube((u) => bez(p, mid, q, u), (u) => rad * (1 - 0.22 * u), 3, 3, [0.3, 0.1, 0.95]), (x, y, z) => {
      const t = clamp(y / H, 0, 1); sw.push(0.8 * Math.pow(t, 1.4), ph + x * 0.3);
      const n = 0.8 + 0.4 * noise3(x * 3, y * 3, z * 3), c = mix3([0.30, 0.03, 0.07], [0.66, 0.15, 0.11], t); return [c[0] * n, c[1] * n, c[2] * n];
    });
    if (depth === 0) return;
    for (const sgn of [-1, 1]) {
      const a = new V(r() - 0.5, 0, r() - 0.5); a.addScaledVector(d, -a.dot(d)).normalize();
      const tilt = sgn * (0.28 + r() * 0.35), nd = d.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(a, Math.sin(tilt)); nd.y = Math.max(nd.y, 0.05); nd.normalize();
      grow(q, nd, len * (0.72 + r() * 0.2), rad * 0.8, depth - 1, ph);
    }
  };
  for (let k = 0; k < 11; k++) { const az = k * 2.4 + r(), el = 0.5 + r() * 0.9; grow(new V((r() - 0.5) * 1.2, 0.2, (r() - 0.5) * 1.0), new V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), 1.5 + r() * 0.7, 0.085, 3, r() * TAU); }
  return mesh(withSway(s.build(), sw), swaying(solid({ roughness: 0.42, emissive: 0x240305, emissiveIntensity: 0.25 })));
}

// ---------- shells ----------
function scallop() {
  const s = new Soup(), R = 3.0, A = 1.02, NA = 28, NR = 10;
  for (const inner of [0, 1]) {
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) {
      const rho = j / NR, a = lerp(-A, A, i / NA), rr = rho * (1 - 0.07 * a * a), rib = Math.cos(a / A * Math.PI * 13);
      pos.push(Math.sin(a) * rr * R, R * (0.27 * Math.sin(Math.PI * Math.pow(rho, 0.72)) * (0.35 + 0.65 * (1 - rho * 0.5)) + 0.03 * rib * sstep(0.08, 0.5, rho)) - inner * 0.06, (Math.cos(a) * rr - 0.5) * R);
      uv.push(rho, i / NA);
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; inner ? idx.push(a, a + 1, b, a + 1, b + 1, b) : idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const g2 = g.toNonIndexed(), u2 = g2.attributes.uv; let i = 0;
    s.add(g2, (x, y, z) => {
      const rho = u2.getX(i), a = lerp(-A, A, u2.getY(i)); i++;
      if (inner) return mix3([0.94, 0.91, 0.87], [0.86, 0.66, 0.62], sstep(0.35, 0.0, rho) * 0.6);
      const band = 0.5 + 0.5 * Math.sin(rho * 34 + noise3(a * 2, rho * 3, 1) * 5), rib = Math.cos(a / A * Math.PI * 13);
      const c = mix3([0.80, 0.42, 0.30], [0.95, 0.80, 0.68], band * 0.7 + 0.15), k = 0.84 + 0.16 * rib;
      return [c[0] * k, c[1] * k, c[2] * k];
    });
  }
  const m = mesh(s.build(), solid({ roughness: 0.5 })); m.rotation.set(-0.16, 0, 0.1); m.position.y = 0.05;
  const g = new THREE.Group(); g.add(m); return g;
}
function turban() {
  const s = new Soup(), g = coil({ turns: 4.2, shrink: 0.58, rc: 0.30, rt: 0.36, rise: 0.85, nu: 92, nv: 14 }).toNonIndexed(), uv = g.attributes.uv; let i = 0;
  s.add(g, (x, y, z) => {
    const t = uv.getX(i), phi = uv.getY(i) * TAU; i++;
    let c = mix3([0.27, 0.20, 0.14], [0.84, 0.77, 0.61], sstep(-0.35, 0.35, Math.sin(phi * 3 + t * 34) + (noise3(t * 40, phi * 1.2, 5) - 0.5) * 1.3));
    c = mix3(c, [0.36, 0.44, 0.30], sstep(0.55, 0.75, noise3(t * 9, phi * 0.8, 2)) * 0.3);          // a green cast where algae has taken
    c = mix3(c, [0.88, 0.86, 0.82], sstep(0.55, 0.98, t) * 0.85);                  // the worn, pearly tip
    const k = 0.87 + 0.13 * Math.sin(t * 300); return [c[0] * k, c[1] * k, c[2] * k];
  });
  const m = mesh(s.build(), solid({ roughness: 0.45, side: THREE.DoubleSide })); m.scale.setScalar(3.3); m.rotation.set(0.35, 0.4, 0.95);          // leaning on its lip, the spire up and to one side, so that the whorls catch the light
  const grp = new THREE.Group(); grp.add(m); m.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m, true), mid = box.getCenter(new V()); m.position.set(-mid.x, -box.min.y - 0.2, -mid.z);
  return grp;
}

// a copy of one of the tank's scanned models, its longest side `size` cm, resting on the sand
function scanned(tank, name, size, rot, sink) {
  const g = tank.makeModel(name); g.traverse((o) => { o.userData.shared = true; }); g.scale.setScalar(size); g.rotation.set(rot[0], rot[1], rot[2]); g.updateMatrixWorld(true);
  g.position.y = -new THREE.Box3().setFromObject(g).min.y - sink;
  const grp = new THREE.Group(); grp.add(g); return grp;
}
const MAKERS = {
  acro, brain, mush, leather, fan, caulerpa, redalg, scallop, turban,
  conch: (tank) => scanned(tank, 'lambis_shell', 7.5, [0.05, 0.6, 0], 0.4),
  rockS: (tank) => scanned(tank, 'moon_rock_07', 7.5, [0, 0.4, 0], 0.7),
  rockL: (tank) => scanned(tank, 'moon_rock_04', 12.5, [0, 1.2, 0], 1.0),
};
/** a new piece, origin on the sand; null when the id is not known (a save from a newer version) */
export function makeDecor(id, tank) {
  if (!MAKERS[id]) return null;
  const g = new THREE.Group(); g.add(MAKERS[id](tank)); g.userData.decor = id;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// ---------- the pieces in the tank ----------
const GATE = 8.5;                          // keep in step with nav.js and brain.js
/** every circle the listed pieces cover, with their heights: [[x, z, r, h], ...] */
export function stamps(list, skip = -1) {
  const out = [];
  for (const p of list) if (p.n !== skip && DECOR[p.id]) for (const c of footprint(p.id, p.x, p.z, p.r)) out.push([c[0], c[1], c[2], DECOR[p.id].h]);
  return out;
}
/** why a piece cannot stand at (x, z), or '' when it can. list: the pieces already there; skip: the one being moved. */
export function whyNot(id, x, z, rot, { list, skip = -1, nav, mantis }) {
  const foot = footprint(id, x, z, rot), hgt = DECOR[id].h;
  for (const [cx, cz, r] of foot) {
    if (cx - r < TANK.x0 + 1.2 || cx + r > TANK.x1 - 1.2 || cz - r < TANK.z0 + 1.2 || cz + r > TANK.z1 - 1.6) return '유리에 너무 가까워요';
    const rx = cx - BURROW.x, rz = cz - BURROW.z, along = rx * BURROW.dx + rz * BURROW.dz, lat = rx * BURROW.dz - rz * BURROW.dx;
    if (along > -(BURROW.length + 3) - r && along < GATE + 3.5 + r && Math.abs(lat) < 3.4 + r) return '굴과 굴 앞길은 비워 둬야 해요';
    if (nav) for (let k = 0; k < 9; k++) { const a = k * 0.785, q = k === 8 ? 0 : 0.75 * r; if (nav.base(cx + Math.cos(a) * q, cz + Math.sin(a) * q) > 2.2) return '바위나 돌 위에는 놓을 수 없어요'; }
    if (mantis && mantis.visible && Math.hypot(mantis.pos.x - cx, mantis.pos.z - cz) < r + 0.55 * (mantis.L || 8)) return '갯가재가 있는 자리예요';
  }
  for (const o of stamps(list, skip)) for (const [cx, cz, r] of foot) if (Math.hypot(o[0] - cx, o[1] - cz) < (o[2] + r) * 0.9) return '다른 장식과 겹쳐요';
  if (nav) {
    const real = stamps(list), test = stamps(list, skip).concat(foot.map((c) => [c[0], c[1], c[2], hgt]));
    if (nav.roomIf(test, real) > nav.room0 + 140) return '갯가재가 다닐 길이 막혀요';          // it would wall off a stretch of open sand (35 cm² and more)
  }
  return '';
}
/** keeps the meshes in the tank in step with the saved list, and the animal's map with them */
export class DecorSet {
  constructor(tank) { this.tank = tank; this.items = new Map(); this.key = ''; }
  place(g, p) { g.position.set(p.x, sandHeight(p.x, p.z), p.z); g.rotation.y = p.r; }
  sync(list, onNav) {
    const want = new Map(list.filter((p) => DECOR[p.id]).map((p) => [p.n, p]));
    for (const [n, g] of this.items) if (!want.has(n) || want.get(n).id !== g.userData.decor) { this.tank.decorRoot.remove(g); dispose(g); this.items.delete(n); }
    for (const [n, p] of want) {
      let g = this.items.get(n);
      if (!g) { g = makeDecor(p.id, this.tank); if (!g) continue; this.items.set(n, g); this.tank.decorRoot.add(g); }
      this.place(g, p);
    }
    const key = JSON.stringify(list);
    if (key !== this.key) { this.key = key; if (this.tank.nav) this.tank.nav.setExtra(stamps(list)); if (onNav) onNav(); }
  }
}
export function disposeDecor(g) { dispose(g); }
function dispose(g) { g.traverse((o) => { if (o.isMesh && !o.userData.shared) { o.geometry.dispose(); } }); }
