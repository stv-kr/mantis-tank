// Procedural textures for the animal, painted once at start-up on 2D canvases.
// Colours and markings are the species' own, handed in as a palette (mantis.js); the layout of each texture follows the body part.
import * as THREE from '../lib/three.module.min.js';
import { fbm, vnoise, mulberry32, clamp, smoothstep, lerp } from './util.js';

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const css = (c, a = 1) => `rgba(${Math.round(clamp(c[0], 0, 1) * 255)},${Math.round(clamp(c[1], 0, 1) * 255)},${Math.round(clamp(c[2], 0, 1) * 255)},${a})`;
const gauss = (d, w) => Math.exp(-(d * d) / (w * w));

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// fn(u, v) returns display-space [r,g,b] (optionally alpha) in 0..1
function fill(c, fn) {
  const ctx = c.getContext('2d'), w = c.width, h = c.height, img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = fn((x + 0.5) / w, (y + 0.5) / h), k = (y * w + x) * 4;
    d[k] = clamp(o[0], 0, 1) * 255; d[k + 1] = clamp(o[1], 0, 1) * 255; d[k + 2] = clamp(o[2], 0, 1) * 255; d[k + 3] = o.length > 3 ? clamp(o[3], 0, 1) * 255 : 255;
  }
  ctx.putImageData(img, 0, 0);
  return ctx;
}
function tex(c, { srgb = true, repeat = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.flipY = false;   // painted v runs the same way as mesh v
  return t;
}
function dots(ctx, rnd, n, w, h, rMin, rMax, color, aMin, aMax) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = css(color, aMin + rnd() * (aMax - aMin));
    ctx.beginPath(); ctx.arc(rnd() * w, rnd() * h, rMin + rnd() * (rMax - rMin), 0, 6.3); ctx.fill();
  }
}
// Worley cells: distance to the nearest and second nearest feature point, plus a random id for the cell.
function cells(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y); let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j;
    const px = cx + 0.15 + 0.7 * vnoise(cx, cy, seed), py = cy + 0.15 + 0.7 * vnoise(cx, cy, seed + 7);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; id = vnoise(cx, cy, seed + 13); } else if (d < f2) f2 = d;
  }
  return [f1, f2, id];
}
// shared fine cuticle relief: pits and faint wrinkles (grey = height)
function cuticleBump(w, h, seed, extra) {
  const c = canvas(w, h);
  const ctx = fill(c, (u, v) => {
    let g = 0.5 + (fbm(u * 90, v * 90 * h / w, 3, seed) - 0.5) * 0.3 + (fbm(u * 14, v * 14 * h / w, 2, seed + 5) - 0.5) * 0.25;
    if (extra) g += extra(u, v);
    return [g, g, g];
  });
  const rnd = mulberry32(seed + 99);
  dots(ctx, rnd, (w * h) / 700, w, h, 0.8, 2.2, [0.08, 0.08, 0.08], 0.25, 0.6);
  return { c, ctx };
}

// ---------- abdominal / thoracic tergite ----------
// u runs round the arch (0.5 = dorsal midline), v front -> back.
// rim: { color, from, to } a bright line along the hind edge; specks: how many of the pale and dark specks stay; net: a faint pale mesh over the back
export function tergiteTex(pal, seed = 1, { blue = 0, spot = 1, rim = null, specks = 1, net = 0 } = {}) {
  const W = 1024, H = 512;
  const c = canvas(W, H);
  const ctx = fill(c, (u, v) => {
    const side = Math.abs(u * 2 - 1);
    const n1 = fbm(u * 9 + seed, v * 5, 4, seed), n2 = fbm(u * 60, v * 30, 3, seed + 3), n3 = fbm(u * 3.1, v * 2.2 + seed * 3, 2, seed + 8), n4 = fbm(u * 22, v * 11, 3, seed + 21);
    let col = mix3(pal.body, pal.bodyLight, smoothstep(0.3, 0.75, n1));
    col = mix3(col, pal.bodyWarm, smoothstep(0.75, 0.05, side) * (0.25 + 0.45 * n3));          // browner along the back
    col = mix3(col, pal.bodyDark, smoothstep(0.5, 0.85, n4) * 0.35);
    // blue-green shade over the hind third, darkest just before the margin
    const post = smoothstep(0.5, 0.9, v + (n1 - 0.5) * 0.14);
    col = mix3(col, pal.flank, post * (0.55 + blue * 0.25));
    col = mix3(col, pal.band, smoothstep(0.80, 0.93, v + (n1 - 0.5) * 0.06) * 0.7);
    // paired dark spots
    const sp = Math.max(gauss(Math.hypot((side - 0.50) / 0.9, (v - 0.44) / 2.0), 0.050), 0.8 * gauss(Math.hypot((side - 0.22) / 0.9, (v - 0.52) / 2.0), 0.030));
    col = mix3(col, pal.spot, clamp(sp * 1.3, 0, 0.92) * spot);
    if (net > 0) { const [f1, f2] = cells(u * 15 + seed, v * 4.2 + seed * 0.7, seed + 33); col = mix3(col, pal.bodyLight, (1 - smoothstep(0.05, 0.22, f2 - f1)) * net * (0.5 + n3)); }
    const m = 0.80 + 0.40 * n2; col = mul3(col, m);
    // pale blue pleural flank with an orange lip
    col = mix3(col, pal.pleura, smoothstep(0.86, 0.97, side + (n1 - 0.5) * 0.05) * 0.6);
    col = mix3(col, pal.margin, smoothstep(0.965, 0.99, side) * 0.8);
    // thin hind margin
    const line = smoothstep(0.945, 0.956, v) * (1 - smoothstep(0.975, 0.988, v));
    col = mix3(col, pal.margin, line * 0.8);
    col = mix3(col, pal.edge, smoothstep(0.98, 0.996, v) * 0.7);
    if (rim) col = mix3(col, rim.color, smoothstep(rim.from ?? 0.915, (rim.from ?? 0.915) + 0.014, v) * (1 - smoothstep(rim.to ?? 0.975, (rim.to ?? 0.975) + 0.012, v)) * (0.86 + 0.28 * n2));
    col = mix3(col, pal.bodyDark, (1 - smoothstep(0.0, 0.10, v)) * 0.5);
    return col;
  });
  const rnd = mulberry32(seed * 7 + 1);
  dots(ctx, rnd, 420 * specks, W, H * 0.9, 1.2, 3.2, pal.bodyDark, 0.25, 0.55);
  dots(ctx, rnd, 320 * specks, W, H * 0.88, 1.0, 2.6, pal.speck, 0.3, 0.7);
  const b = cuticleBump(W, H, seed + 40, (u, v) => -0.35 * gauss(v - 0.925, 0.012) + 0.2 * smoothstep(0.94, 0.985, v));
  return { map: tex(c), bump: tex(b.c, { srgb: false }) };
}

// ---------- carapace: green back; leo: how much of the leopard net shows on the flanks (the peacock's mark) ----------
// lines: { color } thin bright lines along the two long grooves and round the front and hind edges
export function carapaceTex(pal, seed = 3, { leo = 1, lines = null, specks = 1 } = {}) {
  const W = 1024, H = 1024;
  const c = canvas(W, H);
  const groove = (u, v) => { const side = Math.abs(u * 2 - 1), gx = Math.abs(side - 0.25 - 0.03 * Math.sin(v * 5.0)); return gauss(gx, 0.012) * smoothstep(0.05, 0.14, v) * (1 - smoothstep(0.86, 0.96, v)); };
  fill(c, (u, v) => {
    const side = Math.abs(u * 2 - 1);
    const n1 = fbm(u * 8 + seed, v * 8, 4, seed), n2 = fbm(u * 55, v * 55, 3, seed + 3), n3 = fbm(u * 3, v * 3, 2, seed + 9);
    let col = mix3(pal.cara, pal.caraLight, smoothstep(0.3, 0.78, n1));
    col = mix3(col, pal.bodyDark, smoothstep(0.55, 0.9, n3) * 0.35);
    col = mix3(col, pal.flank, smoothstep(0.82, 1.0, v) * 0.5);
    // leopard field: big rounded brown cells in a pale net, over the flanks from the front to about three quarters back
    const zone = smoothstep(0.30, 0.44, side + (n1 - 0.5) * 0.10) * (1 - smoothstep(0.70, 0.86, v + (n1 - 0.5) * 0.12)) * (1 - smoothstep(0.93, 0.99, side));
    const [f1, f2, id] = cells(side * 4.3 + 3.1, v * 7.4 + (u < 0.5 ? 0 : 11.7), seed + 30);
    const inside = smoothstep(0.10, 0.20, f2 - f1) * smoothstep(0.55, 0.38, f1);
    const cellCol = mix3(pal.leoSpot, pal.leoSpot2, id), net = mix3(pal.leoGround, pal.leoNet, smoothstep(0.3, 0.9, v + side * 0.2));
    const cell = mix3(mul3(cellCol, 0.82), cellCol, smoothstep(0.0, 0.22, (f2 - f1) - 0.14));      // darker towards the rim of each cell
    col = mix3(col, mix3(net, cell, inside), zone * leo);
    col = mul3(col, 0.82 + 0.36 * n2);
    col = mix3(col, pal.bodyDark, groove(u, v) * 0.5);
    // pale blue lower edge, orange lip, dark hind margin
    col = mix3(col, pal.pleura, smoothstep(0.93, 0.975, side) * 0.8);
    col = mix3(col, pal.margin, Math.max(smoothstep(0.975, 0.993, side), 1 - smoothstep(0.006, 0.022, v)) * 0.85);
    col = mix3(col, pal.band, smoothstep(0.95, 0.985, v) * 0.7);
    if (lines) {
      const gl = gauss(side - 0.25 - 0.03 * Math.sin(v * 5.0), 0.0075) * smoothstep(0.0, 0.03, v) * (1 - smoothstep(0.93, 0.975, v));
      const hind = smoothstep(0.955, 0.967, v) * (1 - smoothstep(0.984, 0.995, v)), front = 1 - smoothstep(0.008, 0.02, v);
      col = mix3(col, lines.color, clamp(Math.max(gl, hind, front * 0.9), 0, 1) * (0.84 + 0.3 * n2));
    }
    return col;
  });
  const ctx = c.getContext('2d'), rnd = mulberry32(seed * 13 + 5);
  dots(ctx, rnd, 700 * specks, W, H, 0.9, 2.2, pal.bodyDark, 0.2, 0.5);
  dots(ctx, rnd, 400 * specks, W, H, 0.9, 2.0, pal.speck, 0.2, 0.55);
  const b = cuticleBump(W, H, seed + 50, (u, v) => -0.45 * groove(u, v));
  return { map: tex(c), bump: tex(b.c, { srgb: false }) };
}

// ---------- telson ----------
// base: [dark, light] ground colours when they differ from the body's; edge: [from, to] how wide the coloured margin is
export function telsonTex(pal, seed = 5, { base = null, edge = null, carinae = [0, 0.2, 0.42, 0.66, 0.86], conv = 0.25, ridge: rk = 1 } = {}) {
  const W = 1024, H = 1024;
  const c = canvas(W, H);
  const ridge = (u, v, wd) => {
    const side = Math.abs(u * 2 - 1); let r = 0;
    for (let i = 0; i < carinae.length; i++) {
      const cu = carinae[i] * (1 - conv * v * (i > 0 ? 1 : 0)), start = i === 0 ? 0.06 : 0.12 + i * 0.03;
      r = Math.max(r, gauss(side - cu, wd) * smoothstep(start, start + 0.08, v) * (1 - smoothstep(0.86, 0.97, v)));
    }
    return r;
  };
  const ctx = fill(c, (u, v) => {
    const side = Math.abs(u * 2 - 1);
    const n1 = fbm(u * 8 + seed, v * 8, 4, seed), n2 = fbm(u * 50, v * 50, 3, seed + 3);
    let col = base ? mix3(base[0], base[1], smoothstep(0.3, 0.8, n1)) : mix3(pal.body, pal.bodyLight, smoothstep(0.3, 0.8, n1));
    col = mix3(col, pal.flank, base ? 0.12 : 0.35 + 0.3 * v);
    col = mul3(col, 0.82 + 0.36 * n2);
    col = mix3(col, pal.band, ridge(u, v, 0.075) * 0.6 * rk);
    col = mix3(col, pal.keel, ridge(u, v, rk < 1 ? 0.045 : 0.016) * 0.5);
    col = mix3(col, pal.margin, smoothstep(edge ? edge[0] : 0.84, edge ? edge[1] : 0.98, Math.max(side * (0.72 + 0.28 * v), v)) * 0.9);
    return col;
  });
  const rnd = mulberry32(seed + 77);
  dots(ctx, rnd, 500, W, H, 0.8, 2.2, pal.bodyDark, 0.2, 0.5);
  const b = cuticleBump(W, H, seed + 60, (u, v) => 0.5 * ridge(u, v, 0.03));
  return { map: tex(c), bump: tex(b.c, { srgb: false }) };
}

// ---------- flat paddles ----------
// u edge to edge, v base -> tip. o: base, tip (gradient), rim (outline), optional line (thin bright line inside the rim),
// patch {color, from, to, skew} (dark field towards the tip), vein.
export function bladeTex(o, seed = 9) {
  const W = 256, H = 512;
  const c = canvas(W, H);
  fill(c, (u, v) => {
    const side = Math.abs(u * 2 - 1), n = fbm(u * 10, v * 18, 3, seed), n2 = fbm(u * 40, v * 70, 2, seed + 4);
    let col = mix3(o.base, o.tip || o.base, smoothstep(0.1, 0.85, v + (n - 0.5) * 0.3));
    if (o.patch) { const p = o.patch; col = mix3(col, p.color, smoothstep(p.from, p.to, v + (u - 0.5) * (p.skew || 0) + (n - 0.5) * 0.08) * (p.amount ?? 0.95) * (1 - smoothstep(0.62, 0.9, side))); }
    if (o.baseDark) col = mix3(col, o.baseDark, 1 - smoothstep(0.0, 0.16, v));
    col = mul3(col, 0.86 + 0.28 * n2);
    if (o.vein) col = mix3(col, o.rim, gauss(u - 0.5, 0.03) * (1 - v * 0.6) * 0.45);
    const edge = Math.max(side, smoothstep(0.90, 1.0, v));
    if (o.line) col = mix3(col, o.line, smoothstep(0.74, 0.82, edge) * (1 - smoothstep(0.88, 0.93, edge)));
    col = mix3(col, o.rim, smoothstep(o.line ? 0.88 : 0.6, o.line ? 0.95 : 1.0, edge) * 0.9);
    return col;
  });
  return tex(c);
}

// Setae fringe: fine hairs with alpha, tiling along u (v = 0 at the root of the hairs).
export function fringeTex(color, seed = 11, density = 46, tipColor = null) {
  const W = 256, H = 64;
  const c = canvas(W, H), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const rnd = mulberry32(seed);
  for (let i = 0; i < density; i++) {
    const x = (i + 0.5 + (rnd() - 0.5) * 0.5) * W / density, len = H * (0.72 + rnd() * 0.28), lean = (rnd() - 0.5) * 5;
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, css(color, 1)); g.addColorStop(0.7, css(tipColor || color, 0.9)); g.addColorStop(1, css(tipColor || color, 0));
    ctx.strokeStyle = g; ctx.lineWidth = 1.6 + rnd() * 1.4;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + lean * 0.5, len * 0.5, x + lean, len); ctx.stroke();
  }
  const t = tex(c, { repeat: true }); t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ---------- limbs ----------
// Marbled skin: two colours broken into blotches, plus round spots. Wraps round the limb.
// eye: one round mark with a ring, { u, v, ru, rv, color, ring } in texture units (u wraps round the limb), like a meral spot;
// eye.field: the colour of that whole face of the limb. lines: { color, at: [u, ...], w } thin lines along the limb.
export function marbleTex(colA, colB, seed = 13, { scale = 5, cut = 0.5, soft = 0.06, spots = null, band = null, eye = null, lines = null } = {}) {
  const W = 512, H = 512;
  const c = canvas(W, H);
  const ctx = fill(c, (u, v) => {
    const a = u * Math.PI * 2, n = fbm(Math.cos(a) * scale * 0.5 + 7, v * scale + Math.sin(a) * scale * 0.5, 4, seed), n2 = fbm(u * 40, v * 40, 2, seed + 2);
    let col = mix3(colA, colB, smoothstep(cut - soft, cut + soft, n));
    if (band) col = mix3(col, band.color, smoothstep(band.from, band.to, v) * (band.amount ?? 1));
    const round = (u0) => { const d = Math.abs(u - u0) % 1; return Math.min(d, 1 - d); };
    if (eye && eye.field) col = mix3(col, eye.field, (1 - smoothstep(0.13, 0.23, round(eye.u) + (n - 0.5) * 0.06)) * smoothstep(0.02, 0.14, v) * (1 - smoothstep(0.86, 0.98, v)));
    if (lines) for (const u0 of lines.at) col = mix3(col, lines.color, gauss(round(u0), lines.w || 0.012) * 0.9);
    return mul3(col, 0.86 + 0.28 * n2);
  });
  if (spots) { const rnd = mulberry32(seed + 5); dots(ctx, rnd, spots.n, W, H, spots.r0 || 3, spots.r1 || 10, spots.color, 0.6, 1); }
  if (eye) for (const du of [-1, 0, 1]) {
    const x = (eye.u + du) * W, y = eye.v * H, oval = (k, col, a = 1) => { ctx.fillStyle = css(col, a); ctx.beginPath(); ctx.ellipse(x, y, eye.ru * W * k, eye.rv * H * k, 0, 0, 6.3); ctx.fill(); };
    oval(1.12, eye.dark || [0, 0, 0], 0.35); oval(1, eye.ring); oval(0.74, eye.color); oval(0.42, mul3(eye.color, 0.78), 0.8);
  }
  return tex(c, { repeat: true });
}
// Banded limb: stops = [[v, colour], ...] along the limb, hard-ish rings like the candy-striped legs of the real animal.
export function bandedTex(stops, seed = 17, { soft = 0.02 } = {}) {
  const W = 128, H = 512;
  const c = canvas(W, H);
  fill(c, (u, v) => {
    const n2 = fbm(u * 20, v * 60, 2, seed);
    let col = stops[0][1];
    for (let i = 1; i < stops.length; i++) col = mix3(col, stops[i][1], smoothstep(stops[i][0] - soft, stops[i][0] + soft, v + (n2 - 0.5) * 0.015));
    return mul3(col, 0.88 + 0.24 * n2);
  });
  return tex(c, { repeat: true });
}
