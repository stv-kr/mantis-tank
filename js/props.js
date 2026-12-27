// Food models, built in centimetres around the origin so that each rests on the sand with its middle about 0.3 above it.
// One merged, vertex-coloured mesh per item where nothing moves; the crab keeps separate legs so that it can walk.
import * as THREE from '../lib/three.module.min.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const hash = (x, y = 0, z = 0) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise3(x, y, z) {            // smooth value noise, 0..1
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const h = (a, b, c) => hash(xi + a, yi + b, zi + c);
  return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
const _c = new THREE.Color(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();

// Collects primitives into one geometry. colorFn(x, y, z, nx, ny, nz) works in the primitive's own space and returns sRGB.
class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(geo, colorFn, matrix) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal; if (matrix) _m3.getNormalMatrix(matrix);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
      const rgb = colorFn(x, y, z, nx, ny, nz); _c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
      _v.set(x, y, z); _n.set(nx, ny, nz);
      if (matrix) { _v.applyMatrix4(matrix); _n.applyMatrix3(_m3).normalize(); }
      this.p.push(_v.x, _v.y, _v.z); this.n.push(_n.x, _n.y, _n.z); this.c.push(_c.r, _c.g, _c.b);
    }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}
const M = (px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
function lump(r, detail, sx, sy, sz, wob = 0.06, seed = 0) {
  const g = new THREE.SphereGeometry(r, 10 * detail, 7 * detail), p = g.attributes.position;        // indexed, so the surface shades smoothly
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (noise3(x * 3.1 / r + seed, y * 3.1 / r, z * 3.1 / r) - 0.5) * 2 * wob;
    p.setXYZ(i, x * k * sx, y * k * sy, z * k * sz);
  }
  g.computeVertexNormals(); return g;
}
// A tube along a curve: path(u) -> [x, y, z], radius(u, phi) -> r. Rings stay upright around the given up vector.
function tube(path, radius, nu, nv, up = [0, 0, 1], flat = 1) {
  const pos = [], idx = [], uvs = [], U = new THREE.Vector3(...up), T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), P0 = new THREE.Vector3(), P1 = new THREE.Vector3();
  for (let i = 0; i <= nu; i++) {
    const u = i / nu; P0.set(...path(Math.max(0, u - 0.002))); P1.set(...path(Math.min(1, u + 0.002))); T.subVectors(P1, P0).normalize();
    B.copy(U).addScaledVector(T, -U.dot(T)).normalize(); A.crossVectors(B, T).normalize();        // A: outward side, B: along up
    const c = path(u);
    for (let j = 0; j <= nv; j++) {
      const phi = (j / nv) * TAU, r = radius(u, phi);
      pos.push(c[0] + (A.x * Math.cos(phi) + B.x * Math.sin(phi) * flat) * r, c[1] + (A.y * Math.cos(phi) + B.y * Math.sin(phi) * flat) * r, c[2] + (A.z * Math.cos(phi) + B.z * Math.sin(phi) * flat) * r);
      uvs.push(u, j / nv);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const flesh = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, ...o });
function mesh(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m; }

// ---------- peeled shrimp: a curled, segmented tail with pink bands along the back ----------
function shrimp() {
  const s = new Soup(), SEG = 6, R = 0.34;
  const path = (u) => { const a = -0.9 + u * 3.7, r = R * (1 + 0.3 * u); return [Math.cos(a) * r - 0.05, Math.sin(a) * r, 0]; };
  const prof = (u) => lerp(0.235, 0.075, Math.pow(u, 1.15)) * sstep(0, 0.06, u) * (0.55 + 0.45 * sstep(1.0, 0.93, u));
  const g = tube(path, (u, phi) => prof(u) * (1 + 0.07 * Math.abs(Math.sin(u * SEG * Math.PI))) * (1 - 0.16 * Math.max(0, -Math.cos(phi))), 54, 16, [0, 0, 1], 0.86);
  // colour by the tube's own coordinates, read back from uv
  const uv = g.attributes.uv; let i = 0; const ng = g.toNonIndexed(), nuv = ng.attributes.uv;
  s.add(ng, () => {
    const u = nuv.getX(i), phi = nuv.getY(i) * TAU; i++;
    const back = Math.max(0, Math.cos(phi)), f = (u * SEG) % 1, band = sstep(0.0, 0.10, f) * (1 - sstep(0.22, 0.42, f));
    let c = mix3([0.97, 0.90, 0.86], [0.97, 0.76, 0.68], Math.pow(back, 0.7));
    c = mix3(c, [0.93, 0.40, 0.28], band * Math.pow(back, 0.55) * 0.9);
    c = mix3(c, [0.99, 0.96, 0.93], sstep(0.55, 1, -Math.cos(phi)) * 0.7);                         // pale underside
    const groove = 1 - 0.16 * sstep(0.10, 0.0, Math.abs(f - 0.02));                                 // seam between segments
    return [c[0] * groove, c[1] * groove, c[2] * groove];
  });
  // tail fan left on the end
  const e = path(1), e0 = path(0.97), ang = Math.atan2(e[1] - e0[1], e[0] - e0[0]);
  for (const k of [-1, 0, 1]) {
    const fan = new THREE.SphereGeometry(0.11, 10, 6); fan.scale(1.5, 0.16, 0.55);
    s.add(fan, (x) => mix3([0.95, 0.50, 0.34], [0.86, 0.26, 0.20], sstep(-0.05, 0.16, x)), M(e[0] + Math.cos(ang) * 0.11, e[1] + Math.sin(ang) * 0.11, k * 0.055, k * 0.5, -k * 0.55, ang));
  }
  return mesh(s.build(), flesh({ roughness: 0.42 }));
}

// ---------- clam meat: soft body, orange foot, frilled mantle edge, white adductor ----------
function clamMeat() {
  const s = new Soup();
  s.add(lump(0.4, 4, 1.15, 0.62, 0.95, 0.10, 3), (x, y, z) => {
    const n = noise3(x * 6, y * 6, z * 6); let c = mix3([0.94, 0.84, 0.64], [0.86, 0.68, 0.44], n * 0.8);
    c = mix3(c, [0.56, 0.46, 0.34], sstep(0.15, 0.3, -x) * 0.55 * sstep(0.3, 0.7, noise3(x * 9, y * 9, z * 9 + 4)));        // darker gut end
    return c;
  });
  s.add(lump(0.26, 3, 1.5, 0.5, 0.75, 0.05, 8), (x) => mix3([0.97, 0.70, 0.36], [0.93, 0.48, 0.22], sstep(-0.1, 0.35, x)), M(0.34, -0.05, 0.02, 0, 0.2, -0.15));
  // mantle frill: a ruffled band around the middle
  const frill = tube((u) => { const a = u * TAU; return [Math.cos(a) * 0.47, -0.02 + 0.035 * Math.sin(a * 9), Math.sin(a) * 0.39]; }, (u, phi) => 0.055 * (1 + 0.35 * Math.sin(u * TAU * 17)), 96, 8, [0, 1, 0], 0.45);
  s.add(frill, (x, y, z) => mix3([0.62, 0.46, 0.30], [0.36, 0.26, 0.18], hash(Math.round(x * 40), Math.round(z * 40)) * 0.7));
  const add = new THREE.SphereGeometry(0.1, 14, 8); add.scale(1, 0.45, 1);
  s.add(add, (x, y, z) => mix3([0.99, 0.96, 0.90], [0.90, 0.82, 0.70], sstep(0.06, 0.1, Math.hypot(x, z))), M(-0.10, 0.215, 0.10, 0.25, 0, 0.12));
  for (const k of [-1, 1]) { const si = new THREE.CylinderGeometry(0.035, 0.05, 0.16, 8); s.add(si, (x, y) => mix3([0.80, 0.66, 0.46], [0.30, 0.22, 0.18], sstep(0.02, 0.08, y)), M(-0.47, 0.03, k * 0.07, 0, 0, 1.4)); }
  return mesh(s.build(), flesh({ roughness: 0.4 }));
}

// ---------- squid arm: tapering, speckled skin outside, two rows of suckers inside ----------
function squidArm() {
  const s = new Soup(), L = 2.3;
  const path = (u) => [(u - 0.5) * L, 0.02 + 0.06 * Math.sin(u * 5.0), 0.22 * Math.sin(u * 4.2 + 0.6) * (0.3 + u)];
  const rad = (u) => lerp(0.185, 0.03, Math.pow(u, 0.85)) * sstep(0, 0.04, u);
  const g = tube(path, (u) => rad(u), 60, 12, [0, 1, 0], 0.9).toNonIndexed(), uv = g.attributes.uv; let i = 0;
  s.add(g, (x, y, z) => {
    const u = uv.getX(i), phi = uv.getY(i) * TAU; i++;
    const outer = sstep(-0.55, 0.25, Math.sin(phi));                                 // top and flanks carry the skin
    const sp = sstep(0.52, 0.66, noise3(x * 22, y * 22, z * 22)) * 0.85 + sstep(0.6, 0.8, noise3(x * 60, y * 60, z * 60)) * 0.5;
    let c = mix3([0.96, 0.94, 0.93], [0.86, 0.72, 0.76], outer * 0.75);
    c = mix3(c, [0.50, 0.27, 0.34], outer * Math.min(1, sp) * 0.85);
    return mix3(c, [0.98, 0.90, 0.88], sstep(0.0, 0.03, u) * 0 + (u < 0.03 ? 0.6 : 0));            // cut end
  });
  const cup = new THREE.TorusGeometry(1, 0.42, 6, 12); cup.rotateX(Math.PI / 2);
  for (let k = 0; k < 15; k++) for (const side of [-1, 1]) {
    const u = 0.06 + k * 0.058 + (side > 0 ? 0.028 : 0), c = path(u), r = rad(u), sr = r * 0.36;
    s.add(cup, (x, y, z) => mix3([0.99, 0.97, 0.94], [0.80, 0.72, 0.70], sstep(0.7, 1.0, Math.hypot(x, z)) * 0 + (Math.hypot(x, z) < 0.8 ? 0.5 : 0)), M(c[0], c[1] - r * 0.82, c[2] + side * r * 0.42, side * 0.45, 0, 0, sr, sr * 0.7, sr));
  }
  return mesh(s.build(), flesh({ roughness: 0.38 }));
}

// ---------- fish fillet: flaky white flesh with a dark strip, silver skin underneath ----------
function fishMeat() {
  const s = new Soup();
  const g = new THREE.BoxGeometry(1.5, 0.4, 0.78, 22, 6, 12), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = x / 0.75, ay = y / 0.2, az = z / 0.39, k = Math.pow(Math.pow(Math.abs(ax), 4) + Math.pow(Math.abs(ay), 4) + Math.pow(Math.abs(az), 4), 0.25) || 1;
    x /= lerp(1, k, 0.75); y /= lerp(1, k, 0.75); z /= lerp(1, k, 0.75);                    // rounded slab
    const thin = 1 - 0.45 * sstep(-0.1, 0.39, z); if (y > 0) y *= thin;                      // belly side is thinner
    y += 0.03 * Math.sin(x * 9 + z * 4) * (y > 0 ? 1 : 0);
    z += 0.05 * Math.sin(x * 3.3);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  s.add(g, (x, y, z, nx, ny) => {
    const skin = sstep(-0.3, -0.75, ny) * sstep(0.02, -0.06, y);
    const che = Math.abs((((x * 2.6 + Math.abs(z + 0.08) * 1.9) % 1) + 1) % 1 - 0.5), line = sstep(0.07, 0.0, che);      // myomere chevrons
    let c = mix3([0.95, 0.90, 0.86], [0.90, 0.80, 0.76], noise3(x * 5, y * 5, z * 5) * 0.7);
    c = mix3(c, [1.0, 0.98, 0.96], line * 0.75);
    c = mix3(c, [0.62, 0.34, 0.32], sstep(0.09, 0.02, Math.abs(z + 0.08)) * sstep(0.0, 0.1, y) * 0.8);                 // dark muscle along the lateral line
    const sk = mix3([0.66, 0.70, 0.74], [0.30, 0.34, 0.40], sstep(0.4, 0.7, noise3(x * 14, 3, z * 14)));
    return mix3(c, sk, skin);
  });
  return mesh(s.build(), flesh({ roughness: 0.45 }));
}

// ---------- shells ----------
// Coiled shell: a tube swept round an axis while it shrinks; apex up.
function coil({ turns = 3.7, shrink = 0.5, rc = 0.3, rt = 0.33, rise = 0.6, nu = 150, nv = 18 }) {
  const pos = [], idx = [], tv = [];
  const T = turns * TAU;
  for (let i = 0; i <= nu; i++) {
    const t = (i / nu) * T, sc = Math.pow(shrink, t / TAU), ct = Math.cos(t), st = Math.sin(t), y0 = rise * (1 - sc), close = i === nu ? 0.02 : 1;
    for (let j = 0; j <= nv; j++) {
      const phi = (j / nv) * TAU, r = rt * sc * close * (1 + 0.035 * Math.cos(phi * 6)), rr = rc * sc + r * Math.cos(phi);
      pos.push(rr * ct, y0 + r * Math.sin(phi) * 1.08, rr * st); tv.push(t / T, j / nv);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function snail() {
  const grp = new THREE.Group(), s = new Soup();
  const g = coil({}).toNonIndexed(), uv = g.attributes.uv; let i = 0;
  s.add(g, (x, y, z) => {
    const t = uv.getX(i), phi = uv.getY(i) * TAU; i++;
    const band = sstep(0.25, 0.4, Math.sin(phi * 2 + 0.9)) * 0.8, growth = 0.86 + 0.14 * Math.sin(t * 260 + Math.sin(phi * 3) * 2);
    const blot = sstep(0.45, 0.7, noise3(t * 60, phi * 1.4, 2));
    let c = mix3([0.80, 0.68, 0.50], [0.42, 0.27, 0.17], Math.min(1, band * (0.45 + 0.55 * blot)));
    c = mix3(c, [0.90, 0.86, 0.78], sstep(0.55, 0.95, t) * 0.75);                                // worn, chalky spire
    c = mix3(c, [0.36, 0.44, 0.30], sstep(0.62, 0.8, noise3(x * 7, y * 7, z * 7)) * 0.35);       // a little algae
    return [c[0] * growth, c[1] * growth, c[2] * growth];
  }, M(0, -0.02, 0, 0, 0, 0.32));
  // the animal: foot under the body whorl, head with two feelers at the opening
  const body = (x, y, z) => mix3([0.34, 0.30, 0.26], [0.12, 0.11, 0.10], sstep(0.4, 0.7, noise3(x * 16, y * 16, z * 16)));
  s.add(lump(0.3, 3, 1.45, 0.3, 1.0, 0.05, 5), (x, y, z) => mix3(body(x, y, z), [0.74, 0.66, 0.52], sstep(-0.01, -0.07, y)), M(0.30, -0.33, -0.16, 0, 0.5, 0));
  s.add(lump(0.13, 2, 1.1, 0.8, 1.0, 0.04, 6), body, M(0.62, -0.26, -0.36, 0, 0.5, 0));
  for (const k of [-1, 1]) { const f = new THREE.CylinderGeometry(0.012, 0.022, 0.17, 6); f.translate(0, 0.085, 0); s.add(f, (x, y) => mix3([0.42, 0.38, 0.32], [0.16, 0.14, 0.12], sstep(0.12, 0.17, y)), M(0.70, -0.24, -0.40 + k * 0.07, 0.4 * k, 0, -1.0)); }
  grp.add(mesh(s.build(), flesh({ roughness: 0.42 })));
  grp.scale.setScalar(0.92);
  return grp;
}

// Manila clam: two ribbed, zigzag-patterned valves, shut.
let clamTex = null;
function clamTexture() {
  if (clamTex) return clamTex;
  const W = 512, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#ddd0b2'; x.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y++) {                                   // growth rings: v runs from the hinge to the lip
    const n = noise3(0.5, y * 0.045, 1.7), d = noise3(3.2, y * 0.19, 0.4);
    x.fillStyle = `rgba(${90 + n * 60 | 0},${70 + n * 50 | 0},${48 + n * 36 | 0},${0.10 + 0.34 * sstep(0.5, 0.8, n) + 0.12 * d})`; x.fillRect(0, y, W, 1);
  }
  for (let k = 0; k < 4; k++) {                                   // broad darker rays
    const u = 60 + hash(k, 3) * 400, w = 20 + hash(k, 5) * 46, gr = x.createLinearGradient(u - w, 0, u + w, 0);
    gr.addColorStop(0, 'rgba(70,52,36,0)'); gr.addColorStop(0.5, 'rgba(70,52,36,0.42)'); gr.addColorStop(1, 'rgba(70,52,36,0)'); x.fillStyle = gr; x.fillRect(u - w, 0, 2 * w, H);
  }
  for (let k = 0; k < 26; k++) { const bx = hash(k, 21) * W, by = 90 + hash(k, 22) * 400, br = 10 + hash(k, 23) * 34; const gr = x.createRadialGradient(bx, by, 0, bx, by, br); gr.addColorStop(0, `rgba(58,42,30,${0.25 + 0.4 * hash(k, 24)})`); gr.addColorStop(1, 'rgba(58,42,30,0)'); x.fillStyle = gr; x.fillRect(bx - br, by - br, 2 * br, 2 * br); }
  x.lineJoin = 'miter';
  for (let k = 0; k < 16; k++) {                                  // tent and zigzag marks
    const y0 = 70 + hash(k, 9) * 420, amp = 7 + hash(k, 2) * 16, step = 9 + hash(k, 4) * 13, x0 = hash(k, 6) * 380, len = 60 + hash(k, 8) * 260;
    x.strokeStyle = `rgba(${40 + hash(k, 1) * 30 | 0},${28 + hash(k, 7) * 20 | 0},${20},${0.55 + 0.4 * hash(k, 11)})`; x.lineWidth = 2.5 + hash(k, 12) * 4.5;
    x.beginPath(); for (let q = 0; q * step < len; q++) { const px = x0 + q * step, py = y0 + (q % 2 ? amp : -amp) * (0.6 + 0.4 * hash(k, q)); q ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke();
  }
  const img = x.getImageData(0, 0, W, H), d = img.data;          // fine radial ribs crossing fine rings
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const o = (py * W + px) * 4, rib = 0.5 + 0.5 * Math.cos(px * TAU / 9.5), ring = 0.5 + 0.5 * Math.cos(py * TAU / 7 + Math.sin(px * 0.02) * 2), k = 0.80 + 0.14 * rib + 0.10 * ring * rib;
    d[o] *= k; d[o + 1] *= k; d[o + 2] *= k;
  }
  x.putImageData(img, 0, 0);
  clamTex = new THREE.CanvasTexture(c); clamTex.colorSpace = THREE.SRGBColorSpace; clamTex.wrapS = clamTex.wrapT = THREE.ClampToEdgeWrapping; clamTex.anisotropy = 8;
  return clamTex;
}
function bajirak() {
  const grp = new THREE.Group(), g = new THREE.SphereGeometry(1, 56, 36), p = g.attributes.position, uv = g.attributes.uv, HZ = -0.78;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.min(1, Math.hypot(x, z));
    const out = 1 + 0.10 * z - 0.06 * z * z;                                             // outline: a little longer toward the back, hinge at -z
    const X = x * 0.60 * (1 + 0.16 * sstep(-1, 1, z)) * out, Z = z * 0.47 + 0.02;
    const dome = Math.pow(Math.max(0, 1 - Math.pow(r, 2.3)), 0.72) * (1 + 0.42 * sstep(0.5, -0.9, z));       // fullest near the beak
    const Y = Math.sign(y) * 0.235 * dome * sstep(0, 0.12, Math.abs(y)) + Math.sign(y) * 0.004;
    p.setXYZ(i, X, Y, Z);
    uv.setXY(i, clamp(0.5 + Math.atan2(x, z - HZ) / 2.6, 0, 1), clamp(Math.hypot(x, z - HZ) / 1.8, 0, 1));
  }
  g.computeVertexNormals();
  const t = clamTexture(), m = mesh(g, new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 0.9, roughness: 0.5 }));
  grp.add(m); grp.rotation.set(0.12, 0, 0.06);
  return grp;
}

// ---------- small crab: mottled shell, two claws, eight legs that step when it walks ----------
function crab() {
  const grp = new THREE.Group(), s = new Soup(), mat = flesh({ roughness: 0.5 });
  const shellC = (x, y, z) => {
    const n = noise3(x * 9, y * 9, z * 9), sp = sstep(0.62, 0.72, noise3(x * 21, y * 21 + 3, z * 21));
    let c = mix3([0.46, 0.36, 0.22], [0.30, 0.25, 0.16], n); c = mix3(c, [0.16, 0.13, 0.09], sp * 0.8);
    c = mix3(c, [0.78, 0.66, 0.46], sstep(0.80, 1.0, Math.hypot(x / 0.56, z / 0.42)) * 0.6);     // pale rim
    return mix3(c, [0.84, 0.78, 0.64], sstep(-0.02, -0.09, y));                                  // pale underside
  };
  const car = lump(0.5, 4, 1.12, 0.36, 0.84, 0.035, 11), cp = car.attributes.position;
  for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i); cp.setXYZ(i, x * (1 + 0.22 * sstep(-0.3, 0.4, z)), y * (y > 0 ? 1 : 0.6) + 0.02 * Math.cos(x * 9) * (y > 0 ? 1 : 0), z); }
  car.computeVertexNormals(); s.add(car, shellC);
  for (const k of [-1, 1]) {
    const st = new THREE.CylinderGeometry(0.022, 0.026, 0.12, 6); s.add(st, () => [0.40, 0.32, 0.22], M(k * 0.2, 0.1, 0.4, 0.5, 0, -k * 0.15));
    s.add(new THREE.SphereGeometry(0.04, 8, 6), () => [0.04, 0.035, 0.03], M(k * 0.21, 0.16, 0.44));
  }
  grp.add(mesh(s.build(), mat));
  const limbC = (base, tip) => (x, y) => mix3(base, tip, sstep(0.2, 1, y));
  const seg = (r0, r1, len) => { const g = new THREE.CylinderGeometry(r1, r0, len, 7); g.translate(0, len / 2, 0); return g; };
  // walking leg, modelled pointing along +y, bent down at two joints
  const leg = new Soup();
  leg.add(seg(0.05, 0.042, 0.34), limbC([0.44, 0.34, 0.22], [0.52, 0.40, 0.26]), M(0, 0, 0, 0, 0, -1.05));
  leg.add(seg(0.04, 0.03, 0.34), limbC([0.52, 0.40, 0.26], [0.60, 0.44, 0.28]), M(0.295, 0.17, 0, 0, 0, -2.0));
  leg.add(seg(0.028, 0.006, 0.26), limbC([0.60, 0.44, 0.28], [0.20, 0.14, 0.10]), M(0.604, 0.026, 0, 0, 0, -2.75));
  const legG = leg.build(), legs = [];
  for (const k of [-1, 1]) for (let i = 0; i < 4; i++) {
    const m = mesh(legG, mat), yaw = (k > 0 ? 0 : Math.PI) + k * (0.55 - i * 0.42);
    m.position.set(k * (0.46 - Math.abs(i - 1.2) * 0.03), -0.02, 0.2 - i * 0.16); m.rotation.set(0, -yaw, 0); m.scale.setScalar(1 - Math.abs(i - 1.5) * 0.08);
    m.userData = { yaw: -yaw, ph: i * 1.7 + (k > 0 ? 0 : Math.PI), k }; grp.add(m); legs.push(m);
  }
  // claws: arm, palm and two fingers, built pointing forward and turned a little inward
  const claws = [];
  for (const k of [-1, 1]) {
    const c = new Soup(), big = k > 0 ? 1.18 : 0.9, B = M(k * 0.12, 0.05, 0.2, 0, -k * 0.75, 0), at = (m) => new THREE.Matrix4().multiplyMatrices(B, m);
    c.add(seg(0.06, 0.055, 0.24), limbC([0.46, 0.34, 0.22], [0.58, 0.38, 0.24]), M(0, 0, 0, 1.25, 0, -k * 0.35));
    const palm = (x, y, z) => { const c0 = mix3([0.70, 0.42, 0.24], [0.52, 0.30, 0.18], noise3(x * 30, y * 30, z * 30)); return mix3(c0, [0.90, 0.78, 0.60], sstep(-0.01, -0.07, y)); };
    c.add(lump(0.12, 3, 0.8, 0.7, 1.3, 0.03, 4), palm, at(M(0, 0, 0.1, 0, 0, 0, big)));
    const fin = new THREE.ConeGeometry(0.05, 0.22, 8); fin.translate(0, 0.11, 0);
    const tip = (x, y) => mix3([0.70, 0.44, 0.26], [0.96, 0.92, 0.84], sstep(0.07, 0.19, y));
    c.add(fin, tip, at(M(0, 0.03 * big, 0.2 * big, Math.PI / 2 + 0.16, 0, 0, big, big, big * 0.8)));          // fixed finger
    c.add(fin, tip, at(M(0, -0.035 * big, 0.19 * big, Math.PI / 2 - 0.26, 0, 0, big * 0.85, big * 0.95, big * 0.7)));   // thumb, slightly open
    const m = mesh(c.build(), mat); m.position.set(k * 0.34, -0.03, 0.3); grp.add(m); claws.push(m);
  }
  grp.userData.tick = (t, moving = 1) => {
    for (const m of legs) { const u = m.userData, w = Math.sin(t * 11 + u.ph); m.rotation.y = u.yaw + 0.2 * w * moving; m.rotation.z = Math.max(0, Math.cos(t * 11 + u.ph)) * 0.22 * moving * u.k; }
    claws[0].rotation.x = 0.06 * Math.sin(t * 2.1); claws[1].rotation.x = 0.06 * Math.sin(t * 1.7 + 1);
  };
  grp.userData.tick(0, 0);
  return grp;
}

export { noise3, Soup, M, lump, tube, coil };          // the same building blocks make the decorations (decor.js)
const MAKERS = { shrimp, clam: clamMeat, squid: squidArm, fish: fishMeat, snail, crab, bajirak };
const LIE = { shrimp: [Math.PI / 2, 0, 0] };          // the curled shrimp lies on its side
export function makeFoodModel(kind) {
  const g = new THREE.Group(), inner = (MAKERS[kind] || shrimp)();
  if (LIE[kind]) inner.rotation.set(...LIE[kind]);
  g.add(inner); g.updateMatrixWorld(true);
  inner.position.y = -0.3 - new THREE.Box3().setFromObject(g).min.y - 0.02;      // the brain rests food 0.3 above the sand: put the underside there
  if (inner.userData.tick) g.userData.tick = inner.userData.tick;
  return g;
}

// A curved shard of broken shell, for the litter left after a meal and for the burst when a shell gives way.
let shardG = null;
export function shardGeometry() {
  if (!shardG) { shardG = new THREE.SphereGeometry(0.42, 5, 3, 0, 1.5, 0.5, 0.75); shardG.translate(0, -0.3, 0); shardG.rotateX(-0.9); }
  return shardG;
}
export const SHELL_TINT = { snail: [0.66, 0.54, 0.40], crab: [0.52, 0.38, 0.24], bajirak: [0.84, 0.78, 0.66] };
