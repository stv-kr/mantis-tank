// The mantis shrimp: procedural anatomy, materials and the animation rig.
// Model space: total length = 1, +Z forward, +Y up, origin at the thorax/abdomen joint.
import * as THREE from '../lib/three.module.min.js';
import { P, spow, surface, tube, leaf } from './geo.js';
import * as paint from './paint.js';
import { clamp, lerp, damp, smoothstep, mulberry32 } from './util.js';
import { sandHeight } from './layout.js';

const D2R = Math.PI / 180, ZAX = new THREE.Vector3(0, 0, 1);
const fnum = (v) => (typeof v === 'function' ? v : () => v);
function G(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); return g; }
// Point a part: yaw to the side, tilt up, roll about its own axis (degrees).
function aim(g, yaw = 0, up = 0, roll = 0) { g.rotation.set(-up * D2R, yaw * D2R, roll * D2R, 'YXZ'); return g; }
function segGeo(len, r0, r1, { flat = 1, bulge = 0, nu = 10, nv = 8, e = 1, belly = 1 } = {}) {
  const cap = P([[0, 0], [0.05, 0.62], [0.13, 0.95], [0.22, 1], [0.8, 1], [0.9, 0.93], [0.96, 0.62], [1, 0]]);
  const rr = (t) => lerp(r0, r1, t) * (1 + bulge * Math.sin(Math.PI * t)) * cap(t);
  return tube(len, { rx: (t) => rr(t) * flat, ry: rr, ryB: (t) => rr(t) * belly, e: () => e }, { nu, nv });
}

// Peacock mantis shrimp (Odontodactylus scyllarus) colours, as display RGB.
export const PEACOCK = {
  body: [0.17, 0.20, 0.09], bodyLight: [0.30, 0.31, 0.12], bodyDark: [0.05, 0.08, 0.05], bodyWarm: [0.34, 0.23, 0.09],
  flank: [0.06, 0.22, 0.26], band: [0.03, 0.07, 0.09], spot: [0.02, 0.04, 0.05], pleura: [0.36, 0.56, 0.60],
  margin: [0.36, 0.18, 0.07], edge: [0.50, 0.50, 0.30], speck: [0.50, 0.56, 0.32],
  cara: [0.16, 0.27, 0.10], caraLight: [0.32, 0.38, 0.13],
  leoGround: [0.90, 0.93, 0.86], leoNet: [0.62, 0.84, 0.80], leoSpot: [0.36, 0.30, 0.10], leoSpot2: [0.26, 0.20, 0.08],
  keel: [0.70, 0.78, 0.36], belly: [0.62, 0.50, 0.46],
  eyeA: [0.26, 0.20, 0.34], eyeB: [0.60, 0.44, 0.58], eyeBand: [0.10, 0.07, 0.12], stalk: [0.07, 0.34, 0.62], stalkB: [0.04, 0.16, 0.38],
  scale: [0.16, 0.36, 0.08], scaleTip: [0.34, 0.54, 0.10], scalePatch: [0.02, 0.04, 0.02], scaleLine: [0.90, 0.74, 0.22], scaleRim: [0.62, 0.10, 0.05],
  seta: [0.92, 0.26, 0.10], setaTip: [0.98, 0.50, 0.30],
  red: [0.76, 0.09, 0.06], redDark: [0.42, 0.03, 0.05], orange: [0.94, 0.44, 0.10], cream: [0.96, 0.92, 0.82], teal: [0.10, 0.46, 0.52], blue: [0.08, 0.30, 0.70], yellow: [0.90, 0.72, 0.20],
  heel: [0.88, 0.12, 0.06],
  uroBlue: [0.05, 0.16, 0.55], uroTip: [0.12, 0.40, 0.85], uroDark: [0.01, 0.02, 0.10],
  pleo: [0.70, 0.07, 0.10], pleoTip: [0.92, 0.28, 0.22], pleoPatch: [0.04, 0.03, 0.16],
};

// Purple-spotted mantis shrimp (Gonodactylus smithii), after photographs of living animals (iNaturalist observations from Hainan,
// Guam, Queensland, Sabah and the Andamans): a glossy bottle-green body, almost black in the shade, with a thin red-orange line along
// the hind edge of every segment and along the grooves and edges of the carapace; long olive-bronze eyes on short green stalks;
// small bright yellow antennal scales in a broad white fringe; green legs with red-orange joints; a yellow and green tail fan in a
// lilac-white fringe; an olive telson with six long sharp teeth; and on the pale inner face of each raptorial merus the maroon-purple
// spot in its white ring. The propodus is teal going deep blue at its far end, beside the pink-red heel of the dactyl.
// form: where its build and markings part from the peacock's.
const S_GREEN = [0.10, 0.34, 0.14], S_LIME = [0.30, 0.48, 0.16], S_ORANGE = [0.88, 0.29, 0.07], S_YELLOW = [0.88, 0.80, 0.28], S_PALE = [0.55, 0.70, 0.50], S_CREAM = [0.90, 0.90, 0.74];
export const SMITHII = {
  body: [0.050, 0.125, 0.068], bodyLight: [0.105, 0.235, 0.115], bodyDark: [0.012, 0.036, 0.024], bodyWarm: [0.080, 0.125, 0.050],
  flank: [0.035, 0.130, 0.085], band: [0.012, 0.040, 0.028], spot: [0.010, 0.030, 0.020], pleura: [0.11, 0.27, 0.15],
  margin: [0.88, 0.25, 0.07], edge: [0.66, 0.17, 0.05], speck: [0.70, 0.85, 0.80],
  cara: [0.062, 0.160, 0.074], caraLight: [0.135, 0.285, 0.125],
  leoGround: [0.56, 0.66, 0.38], leoNet: [0.46, 0.56, 0.30], leoSpot: [0.11, 0.25, 0.11], leoSpot2: [0.08, 0.18, 0.08],
  keel: [0.46, 0.44, 0.14], belly: [0.17, 0.26, 0.17],
  eyeA: [0.68, 0.66, 0.44], eyeB: [0.52, 0.41, 0.17], eyeBand: [0.10, 0.07, 0.03], stalk: [0.16, 0.34, 0.15], stalkB: [0.06, 0.18, 0.08],
  scale: [0.86, 0.78, 0.16], scaleTip: [0.96, 0.90, 0.30], scalePatch: [0.84, 0.74, 0.14], scaleLine: [0.98, 0.95, 0.55], scaleRim: [0.88, 0.84, 0.40],
  seta: [0.93, 0.95, 0.97], setaTip: [0.86, 0.90, 1.00],
  red: [0.82, 0.16, 0.08], redDark: [0.44, 0.05, 0.06], orange: S_ORANGE, cream: S_CREAM, teal: [0.10, 0.40, 0.30], blue: [0.10, 0.36, 0.46], yellow: S_YELLOW,
  heel: [0.96, 0.42, 0.40],
  uroBlue: [0.12, 0.38, 0.14], uroTip: [0.84, 0.80, 0.22], uroDark: [0.10, 0.30, 0.12],
  pleo: [0.08, 0.36, 0.36], pleoTip: [0.40, 0.72, 0.68], pleoPatch: [0.04, 0.16, 0.20],
  form: { leo: 0, spot: 0, specks: 0.22, net: 0.22, gloss: 1, rim: { color: [0.92, 0.27, 0.07], from: 0.922, to: 0.972 }, lines: { color: [0.88, 0.24, 0.07] },
    dim: { wide: 0.87, caraLen: 0.245, abdLen: [0.068, 0.070, 0.072, 0.072, 0.070], telLen: 0.150 },
    eye: [0.92, 0.96, 2.00], stalk: [0.038, 0.0095, 0.0150], rostral: 1, scale: [0.74, 0.46], fringe: 0.029,
    keel: 1.3, keels: [[0, 0.017, 0.60], [0.19, 0.010], [0.60, 0.007], [0.92, 0.003]], keelW: 0.085, telLine: [[0, 0.74], [0.19, 1.06], [0.40, 0.66], [0.60, 0.84], [0.78, 0.50], [0.90, 0.61], [1, 0.45]], telW: 0.092,
    telson: { base: [[0.21, 0.22, 0.07], [0.39, 0.41, 0.14]], edge: [0.94, 0.995], carinae: [0, 0.19, 0.60, 0.92], conv: 0, ridge: 0.45 }, dense: 1, eyeAim: [24, 34], scaleRoll: -22,
    spr: [60, 4, 34], merus: [[0.05, 0.20, 0.14], [0.09, 0.30, 0.18]], meral: { color: [0.40, 0.09, 0.27], ring: [0.97, 0.97, 0.95], field: [0.90, 0.88, 0.70], ru: 0.150, rv: 0.105 },
    prop: [[0.07, 0.30, 0.24], [0.04, 0.19, 0.16]], propBand: { color: [0.05, 0.10, 0.55], from: 0.54, to: 0.78 }, edges: { color: [0.86, 0.22, 0.08], at: [0.25, 0.75], w: 0.014 },
    knob: [0.80, 0.16, 0.06],
    skin: {
      face: [[0.30, 0.46, 0.26], [0.14, 0.28, 0.14]], dact: [[0, [0.96, 0.42, 0.40]], [0.40, [0.96, 0.42, 0.40]], [0.62, [0.97, 0.74, 0.66]]],
      leg: [[0, S_GREEN], [0.78, S_GREEN], [0.84, S_ORANGE], [0.93, S_ORANGE], [0.97, S_GREEN]],
      legLow: [[0, S_ORANGE], [0.08, S_GREEN], [0.55, S_LIME], [0.80, [0.62, 0.60, 0.22]], [0.93, [0.80, 0.30, 0.12]]],
      maxi: [[0, S_PALE], [0.75, S_PALE], [0.88, S_CREAM]], maxiB: [[0, S_CREAM], [0.30, S_PALE], [0.85, [0.60, 0.78, 0.62]]],
      antA: [[0, [0.25, 0.42, 0.16]], [0.5, [0.62, 0.62, 0.20]], [0.9, S_YELLOW]], antB: [[0, S_YELLOW], [0.9, [0.92, 0.86, 0.40]]], antP: [[0, [0.16, 0.36, 0.14]], [0.6, [0.50, 0.56, 0.18]], [0.9, S_YELLOW]],
      flag: [0.86, 0.78, 0.34], flagB: [0.90, 0.84, 0.44],
      uroRim: [0.70, 0.74, 0.24], uroBase: [[0.10, 0.36, 0.22], [0.05, 0.20, 0.16]], spine: [0.40, 0.12, 0.06], setaU: [[0.80, 0.82, 0.96], [0.70, 0.74, 0.98]],
    } },
};
export const LOOKS = { peacock: PEACOCK, smithii: SMITHII };

// Body plan in units of total length.
const DIM = {
  wide: 1,
  abdLen: [0.074, 0.076, 0.078, 0.078, 0.076], a6Len: 0.05, telLen: 0.135,
  abdHW: [0.091, 0.097, 0.102, 0.105, 0.103, 0.092],
  thLen: [0.040, 0.038, 0.036, 0.030],            // T8, T7, T6, T5 going forward from the origin
  thHW: [0.087, 0.082, 0.075, 0.059],
  caraLen: 0.215, ht: 0.066, hb: 0.050, ground: -0.090,
};

// Dorsal plate: an arch that wraps down the flanks, tucks under the plate in front and ends in a raised hind rim.
function shell({ len, hw, ht, hb, wrap = 0.5, px = 0.75, py = 0.72, tuck = 0.22, nu = 44, nv = 16, corner = 0, yc = 0, lip = 0.012, drop = 0, flare = 0.05, sweep = 0 }) {
  const fhw = fnum(hw), fht = fnum(ht), fhb = fnum(hb);
  const A = Math.PI / 2 + wrap;
  const tOf = P([[0, -tuck], [0.12, 0], [0.25, 0.15], [0.80, 0.9], [0.92, 1.0], [0.96, 1.0], [1.0, 0.94]]);
  const sOf = P([[0, 0.94], [0.12, 0.972], [0.25, 1.0], [0.80, 1.0], [0.92, 1.0 + lip], [0.96, 0.985], [1.0, 0.965]]);
  return surface(nu, nv, (u, v, o) => {
    const t = tOf(v), s = sOf(v), tc = clamp(t, 0, 1);
    let ext = 1;
    if (corner > 0) {
      const e0 = clamp(tc / corner, 0, 1), e1 = clamp((1 - tc) / corner, 0, 1);
      ext = 1 - 0.40 * (1 - Math.sqrt(1 - (1 - e0) ** 2)) - 0.30 * (1 - Math.sqrt(1 - (1 - e1) ** 2));
    }
    const phi = (u * 2 - 1) * A * ext, sp = Math.sin(phi), cp = Math.cos(phi);
    let x, y, zs = 0;
    if (drop > 0) {            // arch over the back, then a side plate that hangs down and flares a little at its rim
      const q = Math.abs(u * 2 - 1) * ext, k = 0.62, sg = Math.sign(u * 2 - 1);
      if (q <= k) { const a = q / k * Math.PI / 2; x = fhw(tc) * Math.pow(Math.sin(a), px) * sg; y = fht(tc) * Math.pow(Math.cos(a), py); }
      else { const e = (q - k) / (1 - k); x = fhw(tc) * (1 + flare * e * e) * sg; y = -drop * e * (1 - 0.25 * sweep * (1 - tc)); zs = sweep * e * e; }
    } else {
      x = fhw(tc) * spow(sp, px);
      y = cp >= 0 ? fht(tc) * spow(cp, py) : fhb(tc) * spow(cp, py);
    }
    o[0] = x * s; o[1] = yc + y * s; o[2] = -len * (t + zs * 0.12);
  }, { uv: (u, v, o) => { o[0] = u; o[1] = clamp(tOf(v), 0, 1); } });
}
// Soft body inside a plate, so joints never show daylight.
function core(len, hw0, hw1, ht, hb) {
  const rx = P([[0, 0.0], [0.08, hw0 * 0.86], [0.5, (hw0 + hw1) * 0.43], [0.92, hw1 * 0.86], [1, 0.0]]);
  const g = tube(len * 1.5, { rx, ry: (t) => rx(t) / Math.max(hw0, hw1) * ht * 0.95, ryB: (t) => rx(t) / Math.max(hw0, hw1) * hb * 0.62, e: () => 0.8 }, { nu: 16, nv: 8 });
  g.rotateY(Math.PI); g.translate(0, 0, len * 0.28);
  return g;
}

function eyeMaterial(pal) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, clearcoat: 0.45, clearcoatRoughness: 0.2 });
  const U = { uA: { value: new THREE.Color().setRGB(...pal.eyeA, THREE.SRGBColorSpace) }, uB: { value: new THREE.Color().setRGB(...pal.eyeB, THREE.SRGBColorSpace) },
    uBand: { value: new THREE.Color().setRGB(...pal.eyeBand, THREE.SRGBColorSpace) }, uStalk: { value: new THREE.Color().setRGB(...pal.stalk, THREE.SRGBColorSpace) } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEN; varying vec3 vEV;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vEN = normalize(normal);
        vEV = normalize((inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEN; varying vec3 vEV; uniform vec3 uA; uniform vec3 uB; uniform vec3 uBand; uniform vec3 uStalk;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 n = normalize(vEN), v = normalize(vEV);
          float lat = n.y, l = abs(lat);                             // the two hemispheres are +-y, the midband lies on y = 0
          float mid = 1.0 - smoothstep(0.06, 0.085, l);
          float lines = 1.0 - smoothstep(0.010, 0.028, abs(l - 0.078));      // the thin dark lines that bound the midband
          vec3 ax = normalize(n - vec3(0.0, sign(lat) * 0.36 * (1.0 - mid), 0.0));   // ommatidia of each half lean towards the midband
          float pp = smoothstep(0.95, 0.992, dot(ax, v));            // pseudopupil: facets that look straight at the viewer
          float face = clamp(dot(n, v), 0.0, 1.0);
          vec3 col = mix(uA, uB, smoothstep(0.1, 0.9, face));
          col *= 0.90 + 0.10 * sin(atan(n.x, n.z) * 150.0) * sin(lat * 150.0);
          col *= 0.86 + 0.14 * sin(n.x * 23.0 + sin(n.y * 17.0) * 2.0) * sin(n.z * 19.0 + n.y * 11.0);      // blotchy tint, as on the living eye
          col = mix(col, col * 0.84, mid);
          col = mix(col, uBand, lines * 0.8);
          col *= 1.0 - 0.74 * pp;
          diffuseColor.rgb = mix(uStalk, col, smoothstep(-0.80, -0.55, n.z)); }`);
  };
  m.customProgramCacheKey = () => 'mantis-eye';
  return m;
}

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Mantis {
  constructor(pal = PEACOCK, lengthCm = 13.5, seed = 7) {
    this.pal = pal; this.L = lengthCm; this.rnd = mulberry32(seed);
    this.form = { leo: 1, spot: 1, eye: [1, 1, 1], scale: [1, 1], keel: 1, spr: [42, 30, 20], merus: null, meral: null, prop: null, knob: null, skin: {}, ...(pal.form || {}) };
    const d = { ...DIM, ...(this.form.dim || {}) }, wd = d.wide;            // this species' body plan: its own lengths, and how wide it is built
    this.D = wd === 1 ? d : { ...d, abdHW: d.abdHW.map((x) => x * wd), thHW: d.thHW.map((x) => x * wd) };
    this.root = new THREE.Group(); this.root.scale.setScalar(lengthCm); this.root.rotation.order = 'YXZ';
    this.body = G(this.root);
    this.mats = {}; this.tex = {};
    this.p = {            // pose inputs, written by the behaviour code
      rear: 5, curl: 0, bend: 0, headPitch: 0, headYaw: 0, spread: 0, uro: 0, pleoAmp: 0.2, pleoRate: 1.3, maxi: 0.25,
      mode: 'walk', vx: 0, vz: 0, look: null, alert: 0, tuck: 0,
    };
    this.pleoPhase = 0; this.strikeT = -1; this.clock = 0;
    this.buildMaterials(); this.buildTrunk(); this.buildHead(); this.buildRaptorials(); this.buildLegs(); this.buildTail();
    this.headWorld = new THREE.Vector3();
    this.pose(0, 0);
  }

  // ---------- materials ----------
  buildMaterials() {
    const pal = this.pal, T = this.tex, M = this.mats, F = this.form, K = F.skin;
    const wet = F.gloss ? { roughness: 0.36, clearcoat: 0.7, clearcoatRoughness: 0.2, specularIntensity: 0.55 } : {};          // a smooth, glossy cuticle
    const plate = (t, o = {}) => new THREE.MeshPhysicalMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 0.5, roughness: 0.5, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.3, specularIntensity: 0.4, side: THREE.DoubleSide, ...wet, ...o });
    const limb = (map, o = {}) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.4, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.25, specularIntensity: 0.5, ...o });
    const flat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...c, THREE.SRGBColorSpace), roughness: 0.5, ...o });
    const tg = { spot: F.spot, rim: F.rim || null, specks: F.specks ?? 1, net: F.net || 0 };
    T.terg = paint.tergiteTex(pal, 1, tg); T.tergB = paint.tergiteTex(pal, 6, { blue: 0.45, ...tg }); T.tergC = paint.tergiteTex(pal, 7, { blue: 0.9, ...tg }); T.thor = paint.tergiteTex(pal, 2, { blue: 0.25, ...tg });
    T.cara = paint.carapaceTex(pal, 3, { leo: F.leo, lines: F.lines || null, specks: F.specks ?? 1 }); T.tel = paint.telsonTex(pal, 5, F.telson || {});
    M.terg = plate(T.terg); M.tergB = plate(T.tergB); M.tergC = plate(T.tergC); M.thor = plate(T.thor); M.cara = plate(T.cara); M.tel = plate(T.tel);
    M.core = flat(pal.belly, { roughness: 0.7 });
    M.face = limb(K.face ? paint.marbleTex(K.face[0], K.face[1], 20, { scale: 5, cut: 0.5, soft: 0.12 }) : paint.marbleTex(pal.teal, pal.stalkB, 20, { scale: 5, cut: 0.5, soft: 0.12, spots: { n: 40, color: pal.cream, r0: 2, r1: 6 } }), { clearcoat: 0.2, roughness: 0.6 });
    M.stalk = limb(paint.marbleTex(pal.stalk, pal.stalkB, 21, { scale: 4 }));
    M.eye = eyeMaterial(pal);
    // the merus: the peacock's is red with pale spots; a species with a meral spot carries it on the inner face, which is +x on the
    // left limb and -x on the right (u = 0 and u = 0.5 round the limb), so each side has its own skin
    if (F.meral) { const eye = (u) => ({ u, v: 0.60, ru: 0.105, rv: 0.090, ...F.meral }), [a, b] = F.merus || [pal.red, pal.redDark], o = { scale: 4, soft: 0.2, lines: F.edges || null };
      M.merusL = limb(paint.marbleTex(a, b, 22, { ...o, eye: eye(0) })); M.merus = limb(paint.marbleTex(a, b, 22, { ...o, eye: eye(0.5) })); }
    else M.merusL = M.merus = limb(paint.marbleTex(pal.red, pal.redDark, 22, { scale: 4, spots: { n: 80, color: pal.cream, r0: 3, r1: 9 } }));
    M.prop = F.prop ? limb(paint.marbleTex(F.prop[0], F.prop[1], 23, { scale: 3, cut: 0.5, soft: 0.3, band: F.propBand || null, lines: F.edges || null })) : limb(paint.marbleTex(pal.cream, [0.95, 0.60, 0.46], 23, { scale: 3, cut: 0.5, soft: 0.3, spots: { n: 34, color: pal.red, r0: 4, r1: 13 } }));
    M.carp = F.propBand ? limb(paint.marbleTex(F.prop[0], F.prop[1], 19, { scale: 3, cut: 0.5, soft: 0.3 })) : M.prop;          // the wrist, without the band the propodus carries at its far end
    M.dact = limb(paint.bandedTex(K.dact || [[0, pal.heel], [0.46, pal.heel], [0.62, pal.cream]], 24, { soft: 0.07 }), { roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.1 });
    M.leg = limb(paint.bandedTex(K.leg || [[0, pal.teal], [0.10, pal.orange], [0.5, pal.red], [0.80, pal.cream], [0.88, pal.teal], [0.95, pal.cream]], 25));
    M.legLow = limb(paint.bandedTex(K.legLow || [[0, pal.cream], [0.06, pal.orange], [0.3, pal.red], [0.78, pal.redDark]], 26));
    M.maxi = limb(paint.bandedTex(K.maxi || [[0, pal.cream], [0.24, pal.orange], [0.31, pal.cream], [0.56, pal.orange], [0.62, pal.cream], [0.86, pal.teal], [0.92, pal.cream]], 27));
    M.maxiB = limb(paint.bandedTex(K.maxiB || [[0, pal.cream], [0.40, pal.orange], [0.48, pal.cream], [0.80, pal.red], [0.87, pal.cream]], 28));
    M.pad = flat(pal.cream, { roughness: 0.8 });
    M.antA = limb(paint.bandedTex(K.antA || [[0, pal.blue], [0.6, pal.teal], [0.86, pal.cream]], 29));
    M.antB = limb(paint.bandedTex(K.antB || [[0, pal.yellow], [0.5, pal.orange], [0.86, pal.red], [0.94, pal.cream]], 30, { soft: 0.12 }));
    M.antP = limb(paint.bandedTex(K.antP || [[0, pal.blue], [0.42, pal.cream], [0.55, pal.blue], [0.88, pal.cream]], 31));
    M.flag = flat(K.flag || pal.red); M.flagB = flat(K.flagB || pal.seta);
    const std = (map, o = {}) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, ...o });
    M.scale = std(paint.bladeTex({ base: pal.scale, tip: pal.scaleTip, rim: pal.scaleRim, line: pal.scaleLine, baseDark: pal.scalePatch, patch: { color: pal.scalePatch, from: 0.50, to: 0.74, skew: 0.5 } }, 32));
    const uRim = K.uroRim || pal.red;
    M.uroEx = std(paint.bladeTex({ base: pal.uroBlue, tip: pal.uroTip, rim: uRim, vein: !!K.uroRim, patch: K.uroRim ? null : { color: pal.uroDark, from: 0.32, to: 0.58 } }, 33));
    M.uroEn = std(paint.bladeTex(K.uroRim ? { base: pal.uroBlue, tip: pal.uroTip, rim: uRim } : { base: pal.uroTip, tip: pal.uroBlue, rim: uRim, patch: { color: pal.uroDark, from: 0.42, to: 0.7 } }, 34));
    M.uroBase = limb(K.uroBase ? paint.marbleTex(K.uroBase[0], K.uroBase[1], 35, { scale: 5 }) : paint.marbleTex(pal.teal, pal.body, 35, { scale: 5, spots: { n: 14, color: pal.orange } }));
    M.knob = F.knob ? flat(F.knob, { roughness: 0.35 }) : null;
    M.spine = flat(K.spine || pal.red, { roughness: 0.3 });
    M.pleo = std(paint.bladeTex({ base: pal.pleo, tip: pal.pleoTip, rim: pal.pleoTip, patch: { color: pal.pleoPatch, from: 0.28, to: 0.52, amount: 0.9 } }, 36), { roughness: 0.55 });
    M.rostral = std(paint.bladeTex({ base: pal.cara, tip: pal.caraLight, rim: pal.margin }, 37), F.rostral ? { roughness: 0.62, clearcoat: 0.12 } : {});
    const fr = (c, seed, dens, tip) => new THREE.MeshStandardMaterial({ map: paint.fringeTex(c, seed, dens, tip), alphaTest: 0.28, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.7 });
    M.seta = fr(pal.seta, 41, F.dense ? 96 : 62, pal.setaTip); M.setaPale = fr(pal.pleoTip, 42, 44, pal.setaTip);
    M.setaU = K.setaU ? fr(K.setaU[0], 43, F.dense ? 96 : 62, K.setaU[1]) : M.seta;          // the fringe of the tail fan
  }
  mesh(geo, mat, parent, shadow = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; if (parent) parent.add(m); return m; }
  blade(parent, mat, fmat, len, hw, opts) {
    const g = leaf(len, hw, opts); const grp = G(parent);
    this.mesh(g.blade, mat, grp);
    if (g.fringe && fmat) this.mesh(g.fringe, fmat, grp, false);
    return grp;
  }
  // chain of thin rigid links that reads as a flexible whip
  whip(parent, mat, len, r0, r1, n = 5) {
    const links = []; let par = parent;
    for (let i = 0; i < n; i++) {
      const g = G(par, 0, 0, i === 0 ? 0 : len / n);
      this.mesh(segGeo(len / n * 1.06, lerp(r0, r1, i / n), lerp(r0, r1, (i + 1) / n), { nu: 5, nv: 3 }), mat, g, false);
      links.push(g); par = g;
    }
    return links;
  }

  // ---------- trunk: thorax, carapace, abdomen, telson ----------
  buildTrunk() {
    const M = this.mats, D = this.D, wd = D.wide;
    this.thorax = G(this.body);
    let z = 0; this.thz = [];
    for (let i = 0; i < 4; i++) {
      const len = D.thLen[i], hwB = D.thHW[i], hwF = i < 3 ? D.thHW[i + 1] : 0.05 * wd;
      const seg = G(this.thorax, 0, 0, z + len);
      this.mesh(shell({ len, hw: P([[0, (hwF + hwB) / 2], [1, hwB]]), ht: D.ht * (0.93 - i * 0.03), hb: D.hb * 0.72, drop: 0.026 - i * 0.002, flare: 0.05, px: 0.74, py: 0.8, nv: 12, nu: 40, tuck: 0.4 }), M.thor, seg);
      this.mesh(core(len, hwB, hwB, D.ht * 0.85, D.hb), M.core, seg, false);
      this.thz.push(z + len * 0.5); z += len;
    }
    this.head = G(this.body, 0, 0, z - 0.012);
    const cl = D.caraLen;
    const cg = shell({ len: cl, hw: P([[0, 0.058 * wd], [0.12, 0.067 * wd], [0.5, 0.078 * wd], [0.85, 0.086 * wd], [1, 0.085 * wd]]), ht: P([[0, 0.046], [0.4, 0.056], [1, 0.061]]), hb: 0.038, wrap: 0.26, px: 0.78, py: 0.62, tuck: 0.0, corner: 0.16, nu: 56, nv: 28, lip: 0.006, yc: -0.004 });
    this.mesh(cg, M.cara, this.head).position.z = cl;
    this.mesh(core(cl * 0.92, 0.05 * wd, 0.07 * wd, 0.045, 0.045), M.face, this.head, false).position.z = cl * 0.95;
    this.abd = []; let parent = this.body, off = 0;
    for (let i = 0; i < 6; i++) {
      const len = i < 5 ? D.abdLen[i] : D.a6Len;
      const hwF = i === 0 ? D.thHW[0] + 0.002 : D.abdHW[i - 1], hwB = D.abdHW[i];
      const seg = G(parent, 0, 0, off);
      this.mesh(shell({ len, hw: (t) => lerp(hwF, hwB, t) * (1 + 0.03 * Math.sin(Math.PI * t)), ht: D.ht * (i === 5 ? 0.9 : 1), hb: D.hb, drop: i === 5 ? 0.020 : 0.034, flare: 0.06, sweep: i === 5 ? 0 : 1, px: 0.74, py: 0.8, tuck: i === 0 ? 0.3 : 0.24, nu: 52 }), i < 2 ? M.terg : i < 4 ? M.tergB : M.tergC, seg);
      this.mesh(core(len, hwF, hwB, D.ht * 0.9, D.hb), M.core, seg, false);
      seg.userData.len = len; this.abd.push(seg); parent = seg; off = -len;
    }
    this.telson = G(parent, 0, 0, off);
    const tl = D.telLen, tw = (this.form.telW || 0.078) * wd;
    const teeth = (side) => { const tri = (c, w, h) => Math.max(0, 1 - Math.abs(side - c) / w) * h; return tri(0.13, 0.10, 0.10) + tri(0.52, 0.12, 0.085) + tri(0.86, 0.10, 0.06); };
    // telLine: the hind edge drawn point by point from the middle out, [where across the half, how far back], for long sharp teeth
    const TL = this.form.telLine;
    const outline = TL ? (side) => { let i = 0; while (i < TL.length - 2 && side > TL[i + 1][0]) i++; const [a, b] = [TL[i], TL[i + 1]]; return lerp(a[1], b[1], clamp((side - a[0]) / (b[0] - a[0]), 0, 1)); }
      : (side) => Math.sqrt(Math.max(0, 1 - Math.pow(side, 2.6) * 0.62)) * 0.9 + teeth(side);
    // the ridges of the upper side: [where across the half, height, how far back it runs]; the peacock's draw together towards the hind edge
    const KE = this.form.keels || [[0, 0.012], [0.2, 0.006], [0.42, 0.007], [0.66, 0.006]], conv = this.form.keels ? 0 : 0.25, kw = this.form.keelW || 0.05;
    const tg = surface(TL ? 120 : 56, 30, (u, v, o) => {
      const s = u * 2 - 1, side = Math.abs(s), reach = outline(side);
      const w = tw * (1 + 0.05 * Math.sin(Math.min(1, v * 1.6) * Math.PI)) * (1 - 0.10 * v);
      const dome = 0.044 * Math.pow(1 - Math.pow(side, 2.2), 0.8) * (1 - 0.72 * v * v);
      let keel = 0;
      for (const [c, h, v1 = 0.98] of KE) keel += h * this.form.keel * Math.exp(-Math.pow((side - c * (1 - conv * v)) / kw, 2)) * smoothstep(0.08, 0.22, v) * (1 - smoothstep(v1 - 0.16, v1, v));
      o[0] = s * w; o[1] = dome + keel - 0.012 * v - 0.016 * side * side; o[2] = -tl * v * reach;
    }, {});
    this.mesh(tg, M.tel, this.telson);
    const tb = surface(TL ? 120 : 24, 12, (u, v, o) => { const s = u * 2 - 1, side = Math.abs(s); o[0] = s * tw * (1 - 0.10 * v); o[1] = -0.012 * v - 0.016 * side * side - 0.004 * (1 - side * side); o[2] = -tl * v * outline(side); }, { flip: true });
    this.mesh(tb, M.core, this.telson, false);
  }

  // ---------- head: rostral plate, eyes, antennules, antennae with their scales, mouth limbs ----------
  buildHead() {
    const M = this.mats, H = this.head, cl = this.D.caraLen, wd = this.D.wide, zf = cl - DIM.caraLen;
    // rostral plate and the little block that carries eyes and antennules
    // rostral plate: a rounded tongue, or (rostral) a broad plate drawn out into a sharp point in the middle
    const rp = this.form.rostral ? this.blade(H, M.rostral, null, 0.042, P([[0, 0.016], [0.36, 0.0175], [0.50, 0.0060], [0.72, 0.0028], [1, 0]]), { thick: 0.003, nu: 6, nv: 14 })
      : this.blade(H, M.rostral, null, 0.034, P([[0, 0.013], [0.35, 0.017], [0.75, 0.011], [1, 0]]), { thick: 0.003, nu: 6, nv: 8 });
    rp.position.set(0, 0.038, cl - 0.004); aim(rp, 0, -14);
    const face = this.mesh(tube(0.086, { rx: P([[0, 0.0], [0.12, 0.046 * wd], [0.45, 0.034 * wd], [0.7, 0.019], [0.92, 0.010], [1, 0]]), ry: P([[0, 0.0], [0.12, 0.032], [0.45, 0.024], [0.7, 0.014], [0.92, 0.008], [1, 0]]), ryB: P([[0, 0.0], [0.12, 0.034], [0.45, 0.026], [0.7, 0.014], [0.92, 0.008], [1, 0]]) }, { nu: 20, nv: 14 }), M.face, H);
    face.position.set(0, 0.000, cl - 0.066); face.receiveShadow = false;
    // eyes: a bean-shaped cornea on a blue stalk; the midband runs along the long axis of the bean
    this.eyes = [-1, 1].map((s) => {
      const ea = this.form.eyeAim || [26, 50];          // how the stalks are carried: out to the side and up, in degrees
      const base = G(H, s * 0.013, 0.024, cl + 0.020); aim(base, s * ea[0], ea[1]);
      const piv = G(base);
      const st = this.form.stalk || [0.052, 0.0062, 0.0128];          // the stalk: length, and how thick at the root and under the cornea
      this.mesh(segGeo(st[0], st[1], st[2], { nu: 12, nv: 8 }), M.stalk, piv);
      const [ex, ey, ez] = this.form.eye, rx = 0.0190 * ex, ry = 0.0155 * ey, rz = 0.0170 * ez, zc = this.form.stalk ? st[0] + rz * 0.62 : 0.058 + 0.0170 * (ez - 1) * 0.7;
      const eg = surface(32, 22, (u, v, o) => { const th = u * Math.PI * 2, ph = v * Math.PI, sp = Math.sin(ph); o[0] = rx * sp * Math.cos(th); o[1] = ry * sp * Math.sin(th); o[2] = zc - rz * Math.cos(ph); }, { wrapU: true });
      this.mesh(eg, M.eye, piv);
      return { s, base, piv, yaw: 0, pitch: 0, roll: 0, ty: 0, tp: 0, tr: 0, next: 0, speed: 8 };
    });
    // antennules: blue base, then yellow to red, ending in three red whips
    this.antennules = [-1, 1].map((s) => {
      const s1 = G(H, s * 0.010, 0.002, cl + 0.03); aim(s1, s * 9, 24);
      this.mesh(segGeo(0.048, 0.0046, 0.0038, { nu: 8, nv: 5 }), M.antA, s1);
      const s2 = G(s1, 0, 0, 0.046); aim(s2, s * 5, -14); this.mesh(segGeo(0.058, 0.0037, 0.0032, { nu: 8, nv: 5 }), M.antB, s2);
      const s3 = G(s2, 0, 0, 0.056); aim(s3, s * 4, 12); this.mesh(segGeo(0.046, 0.0032, 0.0027, { nu: 8, nv: 5 }), M.antB, s3);
      const flags = [[-s * 6, 26, 0.17], [s * 10, 6, 0.14], [s * 24, -14, 0.10]].map(([yaw, up, len], k) => {
        const b = G(s3, 0, 0, 0.044); aim(b, yaw, up);
        return { b, yaw, up, links: this.whip(b, k === 1 ? M.flagB : M.flag, len, 0.0019, 0.0005, 7) };
      });
      return { s, s1, s2, s3, flags, flick: 0, next: 1 + this.rnd() * 2 };
    });
    // antennae: stout banded base, the big green-and-black scale with its red fringe, and a red whip
    this.antennae = [-1, 1].map((s) => {
      const base = G(H, s * 0.040 * wd, -0.010, cl - 0.022); aim(base, s * 24, 2);
      this.mesh(segGeo(0.042, 0.014, 0.011, { nu: 9, nv: 5 }), M.antP, base);
      const sp = G(base, s * 0.004, 0.0, 0.034);
      const [sl, sw] = this.form.scale, hw = P([[0, 0.010 * sw], [0.14, 0.025 * sw], [0.45, 0.036 * sw], [0.78, 0.033 * sw], [0.94, 0.019 * sw], [1, 0.0]]);
      const bl = this.blade(sp, M.scale, M.seta, 0.148 * sl, hw, { thick: 0.0030, fringe: this.form.fringe || 0.022, cup: 0.20, skew: (v) => s * 0.008 * Math.sin(Math.PI * v), nu: 9, nv: 20, fringeFrom: 0.10 });
      const fb = G(base, -s * 0.006, 0.008, 0.036); aim(fb, s * 6, 10);
      this.mesh(segGeo(0.034, 0.0048, 0.004, { nu: 7, nv: 4 }), M.antP, fb);
      const f2 = G(fb, 0, 0, 0.032); aim(f2, s * 8, -4); this.mesh(segGeo(0.03, 0.004, 0.0032, { nu: 7, nv: 4 }), M.antB, f2);
      const f3 = G(f2, 0, 0, 0.028);
      return { s, base, sp, bl, fb, f3, links: this.whip(f3, M.flag, 0.22, 0.0021, 0.0005, 8) };
    });
    // maxillipeds: candy-striped grooming limbs under the head, never quite still
    this.maxis = [];
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
      const b = G(H, s * (0.020 + i * 0.003), -0.040, 0.112 + zf + i * 0.03);
      const a = G(b); this.mesh(segGeo(0.05, 0.0062, 0.0050, { nu: 8, nv: 5 }), i === 1 ? M.maxiB : M.maxi, a);
      const c = G(a, 0, 0, 0.048); this.mesh(segGeo(0.044, 0.0050, 0.0042, { nu: 8, nv: 5 }), i === 1 ? M.maxi : M.maxiB, c);
      const pad = this.mesh(segGeo(0.022, 0.0066, 0.005, { nu: 9, nv: 7, flat: 0.6, bulge: 0.35 }), M.pad, c); pad.position.z = 0.038;
      const hair = leaf(0.022, (v) => 0.004 * Math.sin(Math.PI * Math.min(1, v + 0.15)), { thick: 0.0005, nu: 2, nv: 6, fringe: 0.008 });
      this.mesh(hair.fringe, M.setaPale, pad, false);
      this.maxis.push({ s, i, a, c });
    }
  }

  // ---------- raptorial appendages: merus, carpus, propodus, dactyl with its club heel ----------
  buildRaptorials() {
    const M = this.mats, H = this.head, wd = this.D.wide, zf = this.D.caraLen - DIM.caraLen;
    this.raps = [-1, 1].map((s) => {
      const base = G(H, s * 0.043 * wd, -0.036, 0.055 + zf);
      const merus = G(base);
      const mry = P([[0, 0], [0.05, 0.013], [0.3, 0.023], [0.66, 0.0275], [0.9, 0.023], [1, 0.0]]);
      this.mesh(tube(0.172, { rx: (t) => mry(t) * 0.70, ry: mry, ryB: (t) => mry(t) * 0.62 }, { nu: 22, nv: 20 }), s < 0 ? M.merusL : M.merus, merus);
      const carpus = G(merus, 0, -0.006, 0.166);
      const cm = this.mesh(segGeo(0.034, 0.013, 0.012, { nu: 10, nv: 6, bulge: 0.15 }), M.carp, carpus); cm.position.set(0, -0.002, -0.014);
      const prop = G(carpus, 0, -0.010, 0.010);
      const pry = P([[0, 0], [0.05, 0.011], [0.2, 0.016], [0.8, 0.0145], [0.95, 0.012], [1, 0]]);
      this.mesh(tube(0.150, { rx: (t) => pry(t) * 0.72, ry: pry }, { nu: 18, nv: 14 }), M.prop, prop);
      const dact = G(prop, 0, 0.014, 0.142);
      const dry = P([[0, 0.0], [0.05, 0.012], [0.14, 0.017], [0.26, 0.0155], [0.4, 0.0105], [0.7, 0.007], [1, 0.002]]);
      const heel = (t) => -0.006 * Math.exp(-Math.pow((t - 0.14) / 0.12, 2));
      const dm = this.mesh(tube(0.112, { rx: (t) => dry(t) * 0.85, ry: dry, oy: heel }, { nu: 18, nv: 18 }), M.dact, dact); dm.position.z = -0.016;
      return { s, base, merus, carpus, prop, dact };
    });
  }

  // ---------- walking legs (IK) and swimmerets ----------
  buildLegs() {
    const M = this.mats, wd = this.D.wide, wl = 0.5 + 0.5 * wd;
    this.legs = [];
    const hz = [0.100, 0.064, 0.024], fz = [0.040, 0.004, -0.036], fx = [0.100, 0.110, 0.104];
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
      const upper = G(this.body), lower = G(this.body);
      const l1 = 0.064, l2 = 0.084;
      this.mesh(segGeo(l1 * 1.06, 0.0098, 0.0070, { nu: 12, nv: 6, flat: 0.8 }), M.leg, upper);
      this.mesh(segGeo(l2, 0.0064, 0.0020, { nu: 12, nv: 7, bulge: 0.12 }), M.legLow, lower);
      const brush = leaf(l2 * 0.92, (v) => 0.0012 * (1 - v), { thick: 0.0005, nu: 2, nv: 10, fringe: 0.011, fringeFrom: 0.3 });
      const bm = this.mesh(brush.fringe, M.setaPale, lower, false); bm.rotation.z = Math.PI / 2;
      this.legs.push({ s, i, upper, lower, l1, l2, hip: new THREE.Vector3(s * 0.052 * wd, -0.036, hz[i]), rest: new THREE.Vector3(s * (fx[i] + 0.010) * wl, this.D.ground, hz[i] + fz[i]),
        foot: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), stepping: false, k: 0, dur: 0.2, init: false, group: (i + (s > 0 ? 1 : 0)) % 2 });
    }
    this.pleos = [];
    for (let i = 0; i < 5; i++) {
      const seg = this.abd[i], len = seg.userData.len;
      for (const s of [-1, 1]) {
        const h = G(seg, s * 0.040 * wd, -0.022, -len * 0.40);
        const hw = P([[0, 0.014], [0.3, 0.036], [0.7, 0.038], [0.93, 0.020], [1, 0]]);
        const bl = this.blade(h, M.pleo, M.setaPale, 0.072, hw, { thick: 0.005, fringe: 0.016, nu: 7, nv: 10, fringeFrom: 0.2 });
        bl.rotation.z = s * 0.2;
        this.pleos.push({ s, i, h });
      }
    }
  }

  // ---------- tail fan ----------
  buildTail() {
    const M = this.mats, a6 = this.abd[5];
    this.uros = [-1, 1].map((s) => {
      const piv = G(a6, s * 0.070 * this.D.wide, -0.010, -0.030);
      const u = G(piv);                         // local +Z runs down the uropod; local x * s points inward
      this.mesh(segGeo(0.050, 0.014, 0.013, { nu: 9, nv: 5, flat: 1.4 }), M.uroBase, u);
      if (M.knob) { const k = this.mesh(new THREE.SphereGeometry(0.0085, 10, 8), M.knob, u, false); k.position.set(0, 0.0125, 0.014); k.scale.set(1.15, 0.75, 1.3); }
      const proc = this.blade(u, M.uroBase, null, 0.085, P([[0, 0.008], [0.5, 0.0075], [0.8, 0.005], [1, 0]]), { thick: 0.004, nu: 5, nv: 8 });
      proc.position.set(s * 0.008, -0.010, 0.016); proc.rotation.y = s * 16 * D2R;
      const ex = G(u, -s * 0.008, 0.001, 0.042); ex.rotation.y = -s * 12 * D2R;
      this.mesh(segGeo(0.056, 0.0105, 0.010, { nu: 9, nv: 5, flat: 1.5 }), M.uroBase, ex);
      for (let k = 0; k < 9; k++) {             // movable spines along the outer margin
        const c = new THREE.ConeGeometry(0.0022, 0.012 + k * 0.0012, 5); c.rotateX(Math.PI / 2); c.translate(0, 0, 0.006);
        const sp = this.mesh(c, M.spine, ex, false); sp.position.set(-s * 0.013, 0, 0.010 + k * 0.0052); sp.rotation.y = -s * (62 - k * 3) * D2R;
      }
      const pad = this.blade(ex, M.uroEx, M.setaU, 0.074, P([[0, 0.010], [0.3, 0.024], [0.65, 0.027], [0.9, 0.016], [1, 0]]), { thick: 0.0028, fringe: 0.021, nu: 6, nv: 12, fringeFrom: 0.1 });
      pad.position.set(0, 0, 0.050);
      const en = this.blade(u, M.uroEn, M.setaU, 0.092, P([[0, 0.009], [0.3, 0.020], [0.65, 0.023], [0.9, 0.013], [1, 0]]), { thick: 0.0028, fringe: 0.019, nu: 6, nv: 12, fringeFrom: 0.15 });
      en.position.set(s * 0.011, -0.004, 0.040); en.rotation.y = s * 14 * D2R;
      return { s, piv, u };
    });
  }

  strike() { if (this.strikeT < 0) this.strikeT = 0; }
  /** give back what the body holds on the graphics card (when another species takes its place) */
  dispose() {
    const seen = new Set();
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m && !seen.has(m)) { seen.add(m); for (const k of ['map', 'bumpMap', 'alphaMap']) if (m[k]) m[k].dispose(); m.dispose(); } });
    if (this.root.parent) this.root.parent.remove(this.root);
  }
  // grow (or shrink) to a new total length in centimetres
  setLength(cm) { this.L = cm; this.root.scale.setScalar(cm); for (const leg of this.legs) leg.init = false; }
  // k = 1: freshly moulted, pale and soft; 0: normal colours
  setSoft(k) {
    if (this.soft === k) return; this.soft = k;
    const M = this.mats, c = 1 + 0.9 * k, b = 1 + 1.2 * k;
    for (const m of [M.terg, M.tergB, M.tergC, M.thor, M.cara, M.tel, M.merus, M.scale, M.uroEx, M.uroEn, M.pleo, M.leg, M.legLow]) m.color.setRGB(c, c, b);
  }
  // side: 0 = both hammers, -1 / 1 = that one is missing until it regrows
  setClaw(side) { for (const r of this.raps) r.base.visible = r.s !== side; }

  // ---------- pose ----------
  pose(dt, t) {
    const p = this.p, rnd = this.rnd;
    this.clock += dt;
    // spine: gentle droop towards the tail, optional curl and sideways bend
    const droop = [-1, -2, -2.5, -2.5, -2.5, -2];
    this.body.rotation.x = -p.rear * D2R;
    for (let i = 0; i < 6; i++) {
      const g = this.abd[i];
      g.rotation.x = (droop[i] + (i === 0 ? p.rear * 0.8 : 0) - p.curl * 16 + Math.sin(t * 1.1 - i * 0.6) * 0.5 * (1 + p.pleoAmp)) * D2R;
      g.rotation.y = p.bend * (i < 1 ? 5 : 9) * D2R;
    }
    this.telson.rotation.x = (3 - p.curl * 10 + p.uro * 5) * D2R;
    this.thorax.rotation.y = 0;
    this.head.rotation.set((-2 + p.headPitch - p.spread * 14) * D2R, (p.headYaw - p.bend * 6) * D2R, 0, 'YXZ');
    // eyes: independent saccades, or both tracking a point
    for (const e of this.eyes) {
      e.next -= dt;
      if (p.look) {
        e.base.updateWorldMatrix(true, false); _v.copy(p.look); e.base.worldToLocal(_v).normalize();
        e.ty = clamp(Math.atan2(_v.x, _v.z), -1.0, 1.0); e.tp = clamp(-Math.asin(clamp(_v.y, -1, 1)), -0.9, 0.9);
        if (e.next <= 0) { e.tr = (rnd() - 0.5) * 0.6; e.next = 0.4 + rnd() * 1.2; }
        e.speed = 12;
      } else if (e.next <= 0) {
        const big = rnd() < 0.35;
        e.ty = clamp((big ? 0 : e.ty) + (rnd() - 0.5) * (big ? 1.5 : 0.5), -0.85, 0.85);
        e.tp = clamp((big ? 0 : e.tp) + (rnd() - 0.5) * (big ? 1.1 : 0.4), -0.6, 0.7);
        e.tr = (rnd() - 0.5) * 1.1; e.next = 0.25 + rnd() * rnd() * 3.2; e.speed = 6 + rnd() * 10;
      }
      const k = 1 - Math.exp(-e.speed * dt);
      e.yaw += (e.ty - e.yaw) * k; e.pitch += (e.tp - e.pitch) * k; e.roll += (e.tr - e.roll) * k * 0.6;
      e.piv.rotation.set(e.pitch, e.yaw, e.roll, 'YXZ');
    }
    // antennules: slow sway with sudden flicks
    for (const a of this.antennules) {
      a.next -= dt; if (a.next <= 0) { a.flick = 1; a.next = 0.5 + rnd() * rnd() * 4 / (1 + p.alert * 2); }
      a.flick = Math.max(0, a.flick - dt * 7);
      const f = Math.sin(a.flick * Math.PI), sw = Math.sin(t * 0.9 + a.s * 1.3), sw2 = Math.sin(t * 1.7 + a.s * 0.4);
      aim(a.s1, a.s * (9 + sw * 5 + p.spread * 14), 24 + sw2 * 4 - f * 16 + p.spread * 10);
      aim(a.s2, a.s * 5, -14 - f * 10); aim(a.s3, a.s * 4, 12 + f * 8);
      a.flags.forEach((fl, k) => {
        aim(fl.b, fl.yaw + sw2 * 4 * a.s, fl.up - f * 14 * (1 - k * 0.3));
        fl.links.forEach((l, j) => { if (j > 0) l.rotation.set((0.05 + 0.03 * Math.sin(t * 2.3 + j * 0.9 + k * 2 + a.s) + (k === 0 ? -0.05 : 0.03) + f * 0.12) * (j * 0.5), 0.04 * Math.sin(t * 1.9 + j + k) * a.s, 0); });
      });
    }
    const sr = this.form.scaleRoll ?? -56;          // how steeply the antennal scales are held when at ease (they lie flat in the spread)
    for (const a of this.antennae) {
      const sw = Math.sin(t * 0.7 + a.s * 2.1);
      aim(a.sp, a.s * (24 + sw * 3 + p.spread * 44 + p.alert * 10), -14 + p.spread * 16 + p.alert * 4, a.s * (sr + p.spread * (70 - sr) + p.alert * 12) + sw * 2);
      aim(a.fb, a.s * (6 + 6 * Math.sin(t * 0.8 + a.s)), 10 + 5 * Math.sin(t * 1.3 + a.s * 2));
      a.links.forEach((l, j) => { if (j > 0) l.rotation.set(0.05 + 0.03 * Math.sin(t * 1.6 + j * 0.8 + a.s), a.s * (0.07 + 0.04 * Math.sin(t * 1.2 + j * 0.7)), 0); });
    }
    for (const m of this.maxis) {
      const w = Math.sin(t * (5.5 + m.i) + m.i * 2.1 + m.s) * p.maxi, w2 = Math.sin(t * 3.1 + m.i * 1.3 + m.s * 0.5) * p.maxi;
      aim(m.a, m.s * (10 + m.i * 5) + w2 * 8, -40 + m.i * 5 + w * 10);
      aim(m.c, -m.s * 6, 78 + w * 22);
    }
    // raptorials: folded like a jack-knife, thrown open for a strike
    let open = 0, reach = 0;
    if (this.strikeT >= 0) {
      this.strikeT += dt; const st = this.strikeT;
      if (st < 0.05) { open = st / 0.05; reach = open; } else if (st < 0.14) { open = 1; reach = 1; } else if (st < 0.5) { open = 1 - smoothstep(0.14, 0.5, st); reach = open; } else this.strikeT = -1;
    }
    for (const r of this.raps) {
      const sy = this.form.spr;          // how the merus swings out in the spread: yaw, lift and roll in degrees
      aim(r.merus, r.s * (5 + p.spread * sy[0] - reach * 3), 4 + p.spread * sy[1] - reach * 20 + Math.sin(t * 1.3 + r.s) * 0.8, -r.s * p.spread * sy[2]);
      r.prop.rotation.x = (179 - open * 128 - p.spread * 6) * D2R;
      r.dact.rotation.x = (-178 + p.spread * 8) * D2R;
    }
    // swimmerets: metachronal wave from the back forwards
    this.pleoPhase += dt * p.pleoRate * Math.PI * 2;
    for (const pl of this.pleos) {
      const th = 142 + 36 * p.pleoAmp * Math.sin(this.pleoPhase + pl.i * 0.95) - 22 * p.pleoAmp + p.tuck * 18;
      pl.h.rotation.x = th * D2R;
    }
    for (const u of this.uros) aim(u.u, u.s * (143 - p.uro * 24 + Math.sin(t * 0.6 + u.s) * 1.5), 7 + p.uro * 6, u.s * (12 + p.uro * 8));
  }

  // ---------- legs ----------
  solveLeg(leg, T) {
    const H = leg.hip, a = leg.l1, b = leg.l2;
    _a.subVectors(T, H); let d = _a.length();
    const dMax = (a + b) * 0.985, dMin = Math.abs(a - b) + 0.004;
    d = clamp(d, dMin, dMax); _a.normalize();
    const A = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
    _b.set(leg.s * 0.55, 1, 0.05).addScaledVector(_a, -_b.dot(_a)).normalize();        // knee points up and out
    _c.copy(_a).multiplyScalar(Math.cos(A)).addScaledVector(_b, Math.sin(A));            // hip -> knee
    leg.upper.position.copy(H); leg.upper.quaternion.setFromUnitVectors(ZAX, _c);
    _b.copy(H).addScaledVector(_c, a);                                                  // knee
    leg.lower.position.copy(_b);
    _c.copy(H).addScaledVector(_a, d).sub(_b).normalize();
    leg.lower.quaternion.setFromUnitVectors(ZAX, _c);
  }
  updateLegs(dt) {
    const p = this.p, L = this.L;
    this.body.updateWorldMatrix(true, false);
    const speed = Math.hypot(p.vx, p.vz);
    const air = [false, false];
    for (const l of this.legs) if (l.stepping) air[l.group] = true;
    let worst = null, worstD = 0;
    for (const leg of this.legs) {
      if (p.mode !== 'walk') {                 // tucked against the body while swimming or resting inside
        _v.set(leg.s * 0.072 * this.D.wide, -0.074, leg.hip.z - 0.03 + 0.006 * Math.sin(this.clock * 3 + leg.i * 1.4 + leg.s));
        this.solveLeg(leg, _v); leg.init = false; leg.stepping = false; continue;
      }
      _v.copy(leg.rest); this.body.localToWorld(_v);
      const lead = leg.stepping ? leg.dur * 0.5 : 0.10;
      _v.x += p.vx * lead; _v.z += p.vz * lead; _v.y = sandHeight(_v.x, _v.z);
      if (!leg.init) { leg.foot.copy(_v); leg.init = true; }
      if (leg.stepping) {
        leg.k += dt / leg.dur;
        const k = Math.min(1, leg.k), e = k * k * (3 - 2 * k);
        leg.to.lerp(_v, 0.5);
        leg.foot.lerpVectors(leg.from, leg.to, e); leg.foot.y += Math.sin(Math.PI * k) * 0.035 * L;
        if (k >= 1) { leg.stepping = false; leg.foot.copy(leg.to); }
      } else {
        const d = Math.hypot(leg.foot.x - _v.x, leg.foot.z - _v.z);
        if (d > worstD && !air[1 - leg.group]) { worstD = d; worst = leg; }
        if (d > 0.14 * L) { leg.foot.copy(_v); }     // never let a planted foot be dragged absurdly far
        leg.home = d;
      }
    }
    if (p.mode === 'walk') {
      const thresh = 0.045 * L;
      if (worst && worstD > thresh) {
        for (const leg of this.legs) {
          if (leg.group !== worst.group || leg.stepping || (leg.home || 0) < thresh * 0.55) continue;
          _v.copy(leg.rest); this.body.localToWorld(_v);
          leg.dur = clamp(0.055 * L / Math.max(speed, 0.4), 0.09, 0.26);
          _v.x += p.vx * leg.dur * 1.4; _v.z += p.vz * leg.dur * 1.4; _v.y = sandHeight(_v.x, _v.z);
          leg.from.copy(leg.foot); leg.to.copy(_v); leg.k = 0; leg.stepping = true;
        }
      }
      for (const leg of this.legs) { _v.copy(leg.foot); this.body.worldToLocal(_v); this.solveLeg(leg, _v); }
    }
  }

  update(dt, t) {
    this.pose(dt, t);
    this.updateLegs(dt);
    this.head.updateWorldMatrix(true, false);
    this.headWorld.set(0, 0.01, this.D.caraLen).applyMatrix4(this.head.matrixWorld);
  }
}

export async function createMantis(scene, tank, lengthCm = 13.5, look = 'peacock') {
  const params = new URLSearchParams(location.search);
  if (LOOKS[params.get('look')]) look = params.get('look');          // for looking at a species on the test pages
  const m = new Mantis(LOOKS[look] || PEACOCK, lengthCm);
  m.look = LOOKS[look] ? look : 'peacock';
  scene.add(m.root);
  if (params.has('static')) {
    m.root.position.set(1, sandHeight(1, 9) - DIM.ground * m.L, 9); m.root.rotation.y = Math.PI / 2 - 0.35;
    const o = { pos: m.root.position, visible: true, focusPoint: m.headWorld, rig: m, cond: {}, onTap() {}, dropFood() {}, setLength(cm) { m.setLength(cm); m.root.position.y = sandHeight(1, 9) - DIM.ground * cm; }, setMode() {}, update(dt, t) { m.update(dt, t); } };
    o.update(0.016, 0); return o;
  }
  const { Brain } = await import('./brain.js');
  const brain = new Brain(m, tank, scene);
  /** another species in the tank: the same place and behaviour, a new body */
  brain.setLook = (name) => {
    const old = brain.rig; if (!LOOKS[name] || old.look === name) return;
    const rig = new Mantis(LOOKS[name], brain.L); rig.look = name;
    rig.root.position.copy(old.root.position); rig.root.rotation.copy(old.root.rotation); rig.root.visible = old.root.visible;
    scene.add(rig.root); old.dispose();
    brain.rig = rig; brain.pos = rig.root.position; brain.focusPoint = rig.headWorld;
    rig.update(0.016, 0);
  };
  return brain;
}
