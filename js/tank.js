// The aquarium: glass box, sand bed, rockwork, burrow, equipment, water surface, light and caustics.
import * as THREE from '../lib/three.module.min.js';
import { GLTFLoader } from '../lib/loaders/GLTFLoader.js';
import { PROFILE } from './gfx.js';
import { TANK, BURROW, sandHeight } from './layout.js';
import { mulberry32, fbm, GLSL_NOISE } from './util.js';
import { buildNav } from './nav.js';

const WATER_Y = TANK.H;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const SUN = 3.1;
const SAND_TILE = 13;

// Fog measures only the part of the view ray that runs through water, and absorbs red first.
export function patchFog() {
  THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  {
    float fd = length(mvPosition.xyz);
    float wz = dot(viewMatrix[2].xyz, mvPosition.xyz - viewMatrix[3].xyz);
    float fr = clamp((${TANK.z1.toFixed(1)} - wz) / max(cameraPosition.z - wz, 0.001), 0.0, 1.0);
    vFogDepth = fd * fr;
  }
#endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  vec3 fogAbsorb = exp(-vFogDepth * vec3(0.0046, 0.0013, 0.0009));
  gl_FragColor.rgb = mix(gl_FragColor.rgb * fogAbsorb, fogColor, fogFactor);
#endif`;
}

// ---------- caustics: animated light pattern projected by the lamp ----------
class Caustics {
  constructor(size = 1024) {
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, type: THREE.HalfFloatType });
    this.rt.texture.wrapS = this.rt.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.rt.texture.generateMipmaps = false;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uStrength: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        precision highp float; uniform float uTime, uStrength; varying vec2 vUv;
        // Light refracted through a rippling surface: brightness = 1 / |det(I + k * Hessian(h))|.
        const int NW = 10;
        void waves(vec2 p, float t, out vec2 grad, out vec3 hess){
          grad = vec2(0.0); hess = vec3(0.0);
          float ang = 0.4, lam = 5.6;
          for (int i = 0; i < NW; i++) {
            vec2 d = vec2(cos(ang), sin(ang));
            float kk = 6.28318 / lam;
            float w = 0.75 + 0.5 * sin(float(i) * 1.7);
            float amp = 0.30 * w / (kk * kk);
            float ph = dot(p, d) * kk + t * (0.55 + 0.9 * sqrt(kk)) + float(i) * 2.4;
            float s = sin(ph), c = cos(ph);
            grad += d * (amp * kk * c);
            float a2 = -amp * kk * kk * s;
            hess += vec3(d.x * d.x, d.y * d.y, d.x * d.y) * a2;
            ang += 2.39996; lam *= 0.80;
          }
        }
        void main(){
          vec2 p = vUv * 40.0; float t = uTime * 0.6;
          p += 0.7 * vec2(sin(p.y * 0.37 + t * 0.23), cos(p.x * 0.31 - t * 0.19));
          vec2 g; vec3 h;
          waves(p, t, g, h);
          waves(p - g * 0.9, t, g, h);
          vec3 k = vec3(0.94, 1.0, 1.07) * uStrength;
          vec3 det = (1.0 + k * h.x) * (1.0 + k * h.y) - (k * h.z) * (k * h.z);
          vec3 I = 1.0 / sqrt(det * det + 0.006);
          I = min(I, vec3(7.0));
          gl_FragColor = vec4(0.34 + 0.66 * I, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  render(renderer, t) {
    this.mat.uniforms.uTime.value = t;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(prev);
  }
}


const GLSL_BOXREFL = /* glsl */`
uniform samplerCube uEnv; uniform vec3 uCubePos;
vec3 boxDir(vec3 pos, vec3 R){
  vec3 bmin = vec3(${TANK.x0.toFixed(1)}, 0.0, ${TANK.z0.toFixed(1)}), bmax = vec3(${TANK.x1.toFixed(1)}, ${WATER_Y.toFixed(1)}, ${TANK.z1.toFixed(1)});
  vec3 t1 = (bmax - pos) / R, t2 = (bmin - pos) / R; vec3 tm = max(t1, t2);
  float t = min(tm.x, min(tm.y, tm.z));
  return pos + R * t - uCubePos;
}`;

// ---------- material patches ----------
const GLSL_BUMP = /* glsl */`
vec3 bumpNormal(vec3 N, vec3 vpos, float h){
  vec3 dpdx = dFdx(vpos), dpdy = dFdy(vpos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - g);
}
float detailFade(vec3 q){ vec3 w = fwidth(q); return 1.0 - smoothstep(0.3, 1.0, max(w.x, max(w.y, w.z))); }
// same, with the height differences to the neighbouring pixels given directly
vec3 bumpNormalD(vec3 N, vec3 vpos, float dhx, float dhy){
  vec3 dpdx = dFdx(vpos), dpdy = dFdy(vpos);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * N - g);
}
// pores and pits of live rock
float rockH(vec3 p, float fa, float fb){
  float pitA = smoothstep(0.60, 0.84, vn3(p * 2.6)) * fa;
  float pitB = smoothstep(0.60, 0.85, vn3(p * 7.0 + 5.0)) * fb;
  return pitA * 0.12 + pitB * 0.05 - 0.035 * vn3(p * 4.3 + 9.0) * fa - 0.012 * vn3(p * 17.0) * fb;
}
`;
function addWorldPos(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
    .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vWPos = (modelMatrix * wp).xyz;
        vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wn = mat3(instanceMatrix) * wn;
        #endif
        vWNrm = normalize(mat3(modelMatrix) * wn); }`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\n' + GLSL_NOISE + GLSL_BUMP);
}

// Turn dry scanned rock into aquarium live rock: pale limestone crusted with coralline algae.
function reefify(mat, opts = {}) {
  const amount = (opts.amount ?? 1).toFixed(2);
  const gain = (opts.gain ?? 1).toFixed(2);
  mat.onBeforeCompile = (shader) => {
    addWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      #include <map_fragment>
      float rkPits = 0.0;
      {
        vec3 p = vWPos;
        vec3 base = diffuseColor.rgb;
        float lum = dot(base, vec3(0.3, 0.55, 0.15));
        float shade = clamp(pow(lum * 3.0 * ${gain}, 1.3), 0.2, 1.4);         // keep the scan's own light and dark
        vec3 col = mix(vec3(0.60, 0.56, 0.48), base * 2.6 * ${gain}, 0.35) * shade;
        float fadeA = detailFade(p * 2.6), fadeB = detailFade(p * 7.0);
        float pitA = smoothstep(0.62, 0.84, vn3(p * 2.6)) * fadeA;
        float pitB = smoothstep(0.62, 0.85, vn3(p * 7.0 + 5.0)) * fadeB;
        float nC = fbm3(p * 1.9 + 3.1), nE = vn3(p * 6.0);
        float fine = (nC - 0.5) * 0.34 + (nE - 0.5) * 0.10 * fadeB;
        float nA = fbm3(p * 0.13), nB = fbm3(p * 0.36 + 7.3), nD = fbm3(p * 0.27 + 21.0);
        float grow = smoothstep(0.22, 0.75, shade) * ${amount} * (1.0 - pitA * 0.7);   // coralline avoids pores and crevices
        float purple = smoothstep(0.43, 0.49, nA + fine) * grow;
        col = mix(col, vec3(0.33, 0.19, 0.40) * (0.45 + shade * 0.75), purple * 0.86);
        float mauve = smoothstep(0.50, 0.55, nB + fine) * grow;
        col = mix(col, vec3(0.52, 0.27, 0.41) * (0.45 + shade * 0.75), mauve * 0.8);
        float maroon = smoothstep(0.58, 0.62, nD + fine) * grow;
        col = mix(col, vec3(0.33, 0.12, 0.17) * (0.5 + shade * 0.7), maroon * 0.75);
        float up = smoothstep(0.30, 0.9, vWNrm.y);
        float green = smoothstep(0.58, 0.67, fbm3(p * 0.55 + 40.0) + fine) * up;
        col = mix(col, vec3(0.15, 0.22, 0.09) * (0.5 + shade * 0.7), green * 0.45);
        vec3 sc = floor(p * 4.0), sf = fract(p * 4.0) - 0.5;
        float spots = step(0.955, h31(sc)) * smoothstep(0.34, 0.20, length(sf)) * step(0.45, nE) * grow * fadeB;   // tube-worm specks
        col = mix(col, vec3(0.75, 0.72, 0.66), spots * 0.55);
        float dust = up * smoothstep(0.45, 0.8, nC);
        col = mix(col, vec3(0.55, 0.52, 0.45) * shade, dust * 0.3);
        col *= 1.0 - 0.42 * pitA - 0.25 * pitB;                              // pores are dark
        col *= 0.9 + 0.2 * vn3(p * 11.0) * fadeB;
        diffuseColor.rgb = col;
      }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 rp = vWPos, rdx = dFdx(vWPos), rdy = dFdy(vWPos);
        float fa = detailFade(rp * 2.6), fb = detailFade(rp * 7.0);
        float h0 = rockH(rp, fa, fb);
        normal = bumpNormalD(normal, -vViewPosition, -(rockH(rp + rdx, fa, fb) - h0), -(rockH(rp + rdy, fa, fb) - h0)); }`);
  };
  mat.customProgramCacheKey = () => 'reef' + amount + gain;
  mat.roughness = 1.0; mat.metalness = 0.0;
  if (mat.normalScale) mat.normalScale.set(1.6, 1.6);
  return mat;
}

function sandify(mat) {
  mat.onBeforeCompile = (shader) => {
    addWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      #ifdef USE_MAP
      {
        vec2 uvB = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.37 + vec2(0.31, 0.17);
        vec4 sA = texture2D(map, vMapUv);
        vec4 sB = texture2D(map, uvB);
        float m = smoothstep(0.35, 0.65, fbm3(vec3(vWPos.xz * 0.11, 3.0)));
        vec3 c = mix(sA.rgb, sB.rgb, m * 0.6);
        c = pow(c * 1.9, vec3(1.25));                      // more contrast between grains
        float patchy = fbm3(vec3(vWPos.xz * 0.07, 9.0));
        float film = smoothstep(0.52, 0.75, fbm3(vec3(vWPos.xz * 0.16 + 5.0, 1.0)));
        c *= 0.84 + 0.30 * patchy;
        c = mix(c, c * vec3(0.78, 0.68, 0.50), film * 0.4);
        // individual grains: fade out once a grain is smaller than a pixel
        vec2 gp = vWPos.xz * 11.0 + vWPos.y * 3.0;
        float fw = max(fwidth(gp.x), fwidth(gp.y));
        float vis = 1.0 - smoothstep(0.35, 1.1, fw);
        vec2 gi = floor(gp); float gh = h31(vec3(gi, 2.0)); float gh2 = h31(vec3(gi, 7.0));
        vec3 grain = mix(vec3(0.70, 0.66, 0.60), vec3(1.25, 1.22, 1.16), gh);
        grain = mix(grain, vec3(1.15, 0.86, 0.74), step(0.90, gh2));     // pink shell bits
        grain = mix(grain, vec3(0.38, 0.36, 0.34), step(0.955, gh));     // dark grains
        c *= mix(vec3(1.0), grain, vis * 0.75);
        diffuseColor *= vec4(c, 1.0);
      }
      #endif`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 gq = vWPos.xz * 11.0; float gf = 1.0 - smoothstep(0.35, 1.1, max(fwidth(gq.x), fwidth(gq.y)));
        float hS = 0.035 * vn3(vec3(gq, 0.0)) * gf + 0.10 * vn3(vec3(vWPos.xz * 1.6, 1.0)) + 0.05 * vn3(vec3(vWPos.xz * 4.1, 2.0)) * gf;
        normal = bumpNormal(normal, -vViewPosition, hS); }`);
  };
  mat.customProgramCacheKey = () => 'sand';
  return mat;
}

// ---------- geometry helpers ----------
function buildSand(texDiff, texNor, texRough, texAO) {
  const nx = 200, nz = 110;
  const g = new THREE.PlaneGeometry(TANK.W, TANK.D, nx, nz);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, sandHeight(x, z));
    uv.setXY(i, x / SAND_TILE, z / SAND_TILE);
  }
  g.computeVertexNormals();
  for (const t of [texDiff, texNor, texRough, texAO]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  texDiff.colorSpace = THREE.SRGBColorSpace;
  const mat = sandify(new THREE.MeshStandardMaterial({
    map: texDiff, normalMap: texNor, roughnessMap: texRough, aoMap: texAO, aoMapIntensity: 0.8,
    roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.5, 1.5),
  }));
  mat.color.setRGB(1.0, 0.97, 0.90);
  const sand = new THREE.Mesh(g, mat);
  sand.receiveShadow = true;

  // Cross-section of the sand bed seen through the front and side glass.
  const skirt = new THREE.Group();
  const mkSkirt = (ax, fixed, from, to, n, flip) => {
    const sg = new THREE.BufferGeometry();
    const p = [], u = [], nrm = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const s = from + (to - from) * i / n;
      const x = ax === 'x' ? s : fixed, z = ax === 'x' ? fixed : s;
      const h = sandHeight(x, z);
      p.push(x, 0, z, x, h, z);
      u.push(s / SAND_TILE, 0, s / SAND_TILE, h / SAND_TILE);
      const nv = ax === 'x' ? [0, 0.8, 0.6 * flip] : [0.6 * flip, 0.8, 0];
      nrm.push(...nv, ...nv);
      if (i < n) { const a = i * 2; if ((ax === 'x') === (flip > 0)) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    sg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    sg.setIndex(idx);
    const m = new THREE.Mesh(sg, mat); m.receiveShadow = true; skirt.add(m);
  };
  mkSkirt('x', TANK.z1 - 0.02, TANK.x0, TANK.x1, 160, 1);
  mkSkirt('z', TANK.x0 + 0.02, TANK.z0, TANK.z1, 80, 1);
  mkSkirt('z', TANK.x1 - 0.02, TANK.z0, TANK.z1, 80, -1);
  return { sand, skirt, mat };
}

function normalizedClone(src) {
  // Returns a group whose content is centred on the origin with its largest side = 1.
  const o = src.clone(true);
  const box = new THREE.Box3().setFromObject(o);
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const k = 1 / Math.max(s.x, s.y, s.z);
  o.position.sub(c);
  const inner = new THREE.Group(); inner.add(o); inner.scale.setScalar(k);
  const g = new THREE.Group(); g.add(inner);
  return g;
}

const _ray = new THREE.Raycaster();
function supportHeight(parent, x, z, spread) {
  // Highest point of the scenery under a small footprint: lets a rock settle on the ones below it.
  let best = sandHeight(x, z);
  const offs = [[0, 0], [spread, 0], [-spread, 0], [0, spread], [0, -spread]];
  const hits = [];
  for (const [ox, oz] of offs) {
    _ray.set(new THREE.Vector3(x + ox, 70, z + oz), new THREE.Vector3(0, -1, 0));
    const h = _ray.intersectObjects(parent.children, true)[0];
    hits.push(h ? h.point.y : sandHeight(x + ox, z + oz));
  }
  hits.sort((p, q) => q - p);
  return Math.max(best, (hits[1] + hits[2]) / 2);
}
// Models ship as script modules holding base64 (see tools/pack.py), so they load wherever scripts load.
async function loadModel(loader, name) {
  const mod = await import(`../assets/${name}.glb.js`);
  const bin = atob(mod.default), n = bin.length, bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
  const g = await loader.parseAsync(bytes.buffer, '');
  const users = new Map();                 // picture -> the textures that show it
  g.scene.traverse((o) => {
    for (const m of [].concat(o.material || [])) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
      const t = m[k]; if (t) { if (!users.has(t.source)) users.set(t.source, new Set()); users.get(t.source).add(t); }
    }
  });
  // a picture shown by one texture is sent to the GPU exactly once, so its copy on the page can go afterwards
  for (const set of users.values()) lighten([...set][0], set.size === 1);
  return g;
}
// A decoded picture is four bytes a pixel on the page's side as well as on the GPU's. Once the GPU has it the page's
// copy is let go, and on a device that fell back to a lighter tier the picture is halved first.
function lighten(tex, release = true) {
  const img = tex.image;
  if (!img || !img.width) return;
  if (PROFILE.tex < 1) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * PROFILE.tex)); c.height = Math.max(1, Math.round(img.height * PROFILE.tex));
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    if (img.close) img.close();
    tex.image = c; tex.needsUpdate = true;
  }
  if (release) tex.onUpdate = () => {
    tex.onUpdate = null;
    const i = tex.image;
    if (i && i.close) i.close(); else if (i && i.getContext) { i.width = i.height = 1; }
  };
}
function placeRock(parent, src, spec, obstacles) {
  const g = normalizedClone(src);
  g.scale.setScalar(spec.size);
  g.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
  g.position.set(spec.pos[0], 0, spec.pos[1]);
  g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g);
  const ground = sandHeight(spec.pos[0], spec.pos[1]);
  let y = ground - (spec.sink ?? 0.8);
  if (spec.yAbove !== undefined) y = ground + spec.yAbove;
  if (spec.onTop) { parent.updateMatrixWorld(true); y = supportHeight(parent, spec.pos[0], spec.pos[1], spec.size * 0.22) - (spec.sink ?? 0.9); }
  g.position.y += y - box.min.y;
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  parent.add(g);
  g.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(g);
  if (spec.solid !== false && b2.min.y < ground + 3.5) {
    obstacles.push({ x: (b2.min.x + b2.max.x) / 2, z: (b2.min.z + b2.max.z) / 2, rx: (b2.max.x - b2.min.x) / 2, rz: (b2.max.z - b2.min.z) / 2 });
  }
  return g;
}

// Rockwork. pos = [x, z]; rocks rest on the sand unless y (their lowest point) is given.
const BYAW = Math.atan2(BURROW.dx, BURROW.dz);
const bSide = (along, across) => [BURROW.x + BURROW.dx * along + BURROW.dz * across, BURROW.z + BURROW.dz * along - BURROW.dx * across];
const ROCKS = [
  // main island, left
  { n: 'namaqualand_boulder_02', size: 33, pos: [-21, -9], rot: [0, 0.25, 0], sink: 1.6 },
  { n: 'boulder_01', size: 17, pos: [-30, -15], rot: [0, 1.1, 0], sink: 1.5 },
  { n: 'stone_01', size: 16, pos: [-19, -9.5], rot: [0.1, 2.2, 0.05], onTop: true, sink: 1.6, solid: false },
  { n: 'rock_07', size: 12, pos: [-33.5, -4], rot: [0.3, 0.6, 0.2], sink: 1.6 },
  // cave porch around the burrow mouth: two flanks, a lintel slab, a cap stone
  { n: 'moon_rock_06', size: 9.5, pos: bSide(-1.5, -7.3), rot: [0.2, 0.4, 0.1], sink: 1.4 },
  { n: 'moon_rock_07', size: 10.5, pos: bSide(-2.5, 7.2), rot: [0, 2.0, 0.3], sink: 1.2 },
  { n: 'rock_09', size: 15, pos: bSide(-2.2, 0), rot: [0.0, BYAW + Math.PI / 2, 0.06], yAbove: 5.0, solid: false },
  { n: 'moon_rock_04', size: 9, pos: bSide(-4.5, -9.5), rot: [0.5, 1.0, 0.2], sink: 1.0 },
  // secondary island, right
  { n: 'namaqualand_boulder_05', size: 23, pos: [22, -10], rot: [0, -0.35, 0], sink: 1.6 },
  { n: 'boulder_01', size: 11.5, pos: [25, -11.5], rot: [0.2, 3.4, 0], onTop: true, sink: 1.5, solid: false },
  { n: 'stone_01', size: 11, pos: [12.5, -14], rot: [0, 4.0, 0], sink: 1.0 },
  { n: 'moon_rock_03', size: 7, pos: [31, -4.5], rot: [0, 1.0, 0], sink: 0.9 },
];

export async function buildTank(scene, renderer, onProgress = () => {}) {
  const loader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  const names = [...new Set(ROCKS.map((r) => r.n)), 'namaqualand_stones_01', 'rock_moss_set_01', 'lambis_shell'];
  const texNames = ['shell_floor_01_diff', 'shell_floor_01_nor', 'shell_floor_01_rough', 'shell_floor_01_ao'];
  let done = 0; const total = names.length + texNames.length;
  const tick = () => onProgress(++done / total);
  const [models, texs] = await Promise.all([
    Promise.all(names.map((n) => loadModel(loader, n).then((g) => { tick(); return [n, g.scene]; }))),
    Promise.all(texNames.map((n) => texLoader.loadAsync(`assets/${n}.webp`).then((t) => { tick(); if (PROFILE.tex < 1) lighten(t); return t; }))),
  ]);
  const M = Object.fromEntries(models);

  const root = new THREE.Group(); scene.add(root);
  const env = new THREE.Group(); root.add(env);   // static scenery

  // ---- light ----
  const caustics = new Caustics(PROFILE.caustics);
  const sun = new THREE.SpotLight(0xe4f3ff, SUN, 0, 0.47, 0.35, 0);
  sun.position.set(6, 118, 16);
  sun.target.position.set(0, 0, -1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(PROFILE.shadow, PROFILE.shadow);
  sun.shadow.camera.near = 50; sun.shadow.camera.far = 150;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.5;
  sun.map = caustics.rt.texture;
  root.add(sun, sun.target);
  const fill = new THREE.HemisphereLight(0x8fc9e6, 0x6a5f48, 0.55);
  root.add(fill);
  const moon = new THREE.DirectionalLight(0x3b62b8, 0.0);
  moon.position.set(-20, 80, 30); root.add(moon);

  // ---- sand ----
  const { sand, skirt } = buildSand(texs[0], texs[1], texs[2], texs[3]);
  env.add(sand, skirt);

  // ---- rocks ----
  const obstacles = [];
  const rocksGroup = new THREE.Group(); env.add(rocksGroup);
  const rockMats = new Map();
  const prep = (src, amount, gain) => src.traverse((m) => {
    if (!m.isMesh) return;
    const key = m.material.uuid + ':' + amount;
    if (!rockMats.has(key)) rockMats.set(key, reefify(m.material.clone(), { amount, gain }));
    m.material = rockMats.get(key);
  });
  for (const n of names) if (n !== 'lambis_shell') { const rub = n.includes('stones') || n.includes('moss'); prep(M[n], rub ? 0.45 : 1, rub ? 2.2 : 1); }
  for (const spec of ROCKS) {
    placeRock(rocksGroup, M[spec.n], spec, obstacles);
  }

  // ---- burrow tunnel ----
  const by = sandHeight(BURROW.x, BURROW.z) + BURROW.radius * 0.5;
  const yaw = Math.atan2(BURROW.dx, BURROW.dz);
  const tunnel = new THREE.Group();
  tunnel.position.set(BURROW.x, by, BURROW.z); tunnel.rotation.y = yaw;   // local +z points out of the burrow
  const tubeGeo = new THREE.CylinderGeometry(BURROW.radius * 1.85, BURROW.radius * 1.1, BURROW.length, 28, 6, true);
  tubeGeo.rotateX(Math.PI / 2); tubeGeo.translate(0, 0, -BURROW.length / 2 - 2.6);
  { const tp = tubeGeo.attributes.position, col = new Float32Array(tp.count * 3);
    for (let i = 0; i < tp.count; i++) { const k = Math.pow(clamp01(1 + (tp.getZ(i) + 2.6) / 5.0), 2.4) * 0.35; col[i * 3] = k; col[i * 3 + 1] = k * 0.95; col[i * 3 + 2] = k * 0.88; }
    tubeGeo.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: 1, side: THREE.BackSide, vertexColors: true });
  const tube = new THREE.Mesh(tubeGeo, tubeMat); tube.receiveShadow = true;
  const dark = new THREE.Mesh(new THREE.CircleGeometry(BURROW.radius * 1.6, 28), new THREE.MeshBasicMaterial({ color: 0x010101, fog: false }));
  dark.position.z = -8.0;
  tunnel.add(tube, dark);
  env.add(tunnel);

  // ---- rubble ----
  const rnd = mulberry32(77);
  const stoneGeos = [];
  for (const n of ['namaqualand_stones_01', 'rock_moss_set_01']) {
    M[n].updateMatrixWorld(true);
    M[n].traverse((m) => {
      if (!m.isMesh) return;
      const g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld); g.computeBoundingBox();
      const c = g.boundingBox.getCenter(new THREE.Vector3()), s = g.boundingBox.getSize(new THREE.Vector3());
      g.translate(-c.x, -c.y, -c.z); const k = 1 / Math.max(s.x, s.y, s.z); g.scale(k, k, k);
      stoneGeos.push({ g, mat: m.material });
    });
  }
  const spots = [];
  const blocked = (x, z, pad) => obstacles.some((o) => Math.abs(x - o.x) < o.rx * 0.8 + pad && Math.abs(z - o.z) < o.rz * 0.8 + pad);
  for (let i = 0; i < 150; i++) {
    let x, z, s;
    const r = rnd();
    if (r < 0.34) {           // spoil around the burrow mouth
      const a = (rnd() - 0.5) * 3.4, d = 3.5 + rnd() * 8;
      const ca = Math.cos(yaw + a), sa = Math.sin(yaw + a);
      x = BURROW.x + sa * d; z = BURROW.z + ca * d; s = 0.6 + rnd() * rnd() * 2.6;
      if (Math.abs(a) < 0.62) continue;            // two heaps flanking the doorway, a clear lane straight out
    } else if (r < 0.75) {    // skirts of the rock piles
      const o = obstacles[Math.floor(rnd() * obstacles.length)];
      const a = rnd() * Math.PI * 2;
      x = o.x + Math.cos(a) * (o.rx + 0.5 + rnd() * 3); z = o.z + Math.sin(a) * (o.rz + 0.5 + rnd() * 3); s = 0.7 + rnd() * rnd() * 3.2;
    } else {
      x = TANK.x0 + 2 + rnd() * (TANK.W - 4); z = TANK.z0 + 2 + rnd() * (TANK.D - 4); s = 0.4 + rnd() * rnd() * 1.6;
    }
    if (x < TANK.x0 + 1.5 || x > TANK.x1 - 1.5 || z < TANK.z0 + 1.5 || z > TANK.z1 - 1.5) continue;
    { const rx = x - BURROW.x, rz = z - BURROW.z, along = rx * BURROW.dx + rz * BURROW.dz, lat = rx * BURROW.dz - rz * BURROW.dx;
      if (along > -1 && along < 15 && Math.abs(lat) < 2.4 + s * 0.5 + along * 0.12) continue;         // nothing in the way out of the burrow
      const spot = { x, z, s, k: Math.floor(rnd() * stoneGeos.length), rx: rnd() * 6.3, ry: rnd() * 6.3, rz: rnd() * 6.3 };
      // nor under the porch and down the tunnel, where the animal comes and goes. Decided after the stone was drawn
      // from the sequence, so that every other stone stays where it was.
      if (along > -(BURROW.length + 3) && along <= -1 && Math.abs(lat) < 4.2 + s * 0.5) continue;
      // and a wider apron in front of the door, where it turns round to back in and its legs and feelers sweep wide
      if (along > -1 && along < 12 && Math.abs(lat) < 3.4 + s * 0.5 + along * 0.15) continue;
      spots.push(spot); }
  }
  const dummy = new THREE.Object3D();
  const rubble = new THREE.Group(); env.add(rubble);
  stoneGeos.forEach((sg, k) => {
    const mine = spots.filter((p) => p.k === k);
    if (!mine.length) return;
    const im = new THREE.InstancedMesh(sg.g, sg.mat, mine.length);
    mine.forEach((p, i) => {
      dummy.position.set(p.x, sandHeight(p.x, p.z) + p.s * 0.18, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz); dummy.scale.setScalar(p.s); dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
    im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true;
    rubble.add(im);
  });

  // ---- stones the animal piles into its doorway before a moult ----
  const door = new THREE.Group(); door.visible = false; tunnel.add(door);
  { const dr = mulberry32(31), rows = [[-1.5, 5, 2.0], [0.2, 4, 1.9], [1.7, 3, 1.7], [2.9, 2, 1.4]];
    for (const [y, n, sc] of rows) for (let i = 0; i < n; i++) {
      const sg = stoneGeos[Math.floor(dr() * stoneGeos.length)], m = new THREE.Mesh(sg.g, sg.mat);
      m.position.set((i - (n - 1) / 2) * (5.6 / Math.max(n, 3)) + (dr() - 0.5) * 0.5, y + (dr() - 0.5) * 0.4, 0.6 + (dr() - 0.5) * 1.2);
      m.rotation.set(dr() * 6.3, dr() * 6.3, dr() * 6.3); m.scale.setScalar(sc * (0.85 + dr() * 0.4)); m.castShadow = true; m.receiveShadow = true; door.add(m);
    } }

  // ---- shell ----
  const shell = placeRock(env, M.lambis_shell, { size: 9.5, pos: [17, 9], rot: [0.05, 2.3, 0.0], sink: 0.5, solid: true }, obstacles);

  // ---- where the animal can walk: measured from the rocks, the shell and every loose stone ----
  const nav = buildNav([rocksGroup, shell, rubble]);

  // ---- glass, trims, room ----
  const cubeRT = new THREE.WebGLCubeRenderTarget(PROFILE.cube, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cubeCam = new THREE.CubeCamera(1, 300, cubeRT); cubeCam.position.set(0, 22, 0);
  // back pane: dark blue painted glass with a lamp-lit haze, algae film, coralline spots and a faint reflection of the tank
  const backMat = new THREE.ShaderMaterial({
    uniforms: { uEnv: { value: cubeRT.texture }, uCubePos: { value: cubeCam.position }, uLevel: { value: 1 }, uRefl: { value: 1 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`precision highp float; varying vec3 vW; uniform float uLevel, uRefl; ${GLSL_BOXREFL} ${GLSL_NOISE}
      void main(){
        float y = clamp(vW.y / ${WATER_Y.toFixed(1)}, 0.0, 1.0), ex = abs(vW.x) / ${TANK.x1.toFixed(1)};
        vec3 col = mix(vec3(0.003, 0.008, 0.021), vec3(0.008, 0.038, 0.082), smoothstep(0.05, 1.0, y));
        col += vec3(0.006, 0.030, 0.052) * exp(-ex * ex * 2.2) * smoothstep(0.25, 1.0, y);        // light spilling down from the lamp
        float film = fbm3(vec3(vW.xy * 0.10, 3.0)), streak = fbm3(vec3(vW.x * 0.55, vW.y * 0.06, 9.0));
        col *= 0.70 + 0.55 * film;
        col += vec3(0.006, 0.016, 0.009) * smoothstep(0.50, 0.78, streak) * (0.4 + 0.6 * y);       // green film where the scraper misses
        // coralline algae: small pink discs, thicker low down and towards the corners
        vec2 g = vW.xy / 1.25; vec2 ci = floor(g), f = fract(g);
        float h1 = h31(vec3(ci, 1.0)), h2 = h31(vec3(ci, 2.0)), h3 = h31(vec3(ci, 3.0));
        float dens = 0.02 + 0.26 * smoothstep(0.40, 0.0, y) + 0.20 * smoothstep(0.75, 1.0, ex) + 0.30 * smoothstep(0.60, 0.85, fbm3(vec3(vW.xy * 0.05, 21.0)));
        float wob = (vn3(vec3(vW.xy * 6.0, 4.0)) - 0.5) * 0.10;
        float disc = smoothstep(0.0, -0.05, length(f - vec2(0.25 + 0.5 * h1, 0.25 + 0.5 * h2)) + wob - (0.03 + 0.17 * h3 * h3 * h3)) * step(1.0 - dens, h3 * 0.55 + h1 * 0.45);
        col = mix(col, mix(vec3(0.050, 0.018, 0.045), vec3(0.075, 0.030, 0.050), h2) * (0.5 + 0.7 * y), disc * 0.6);
        col *= uLevel;
        vec3 V = normalize(vW - cameraPosition); vec3 R = reflect(V, vec3(0.0, 0.0, 1.0));
        vec3 refl = textureCube(uEnv, boxDir(vW + vec3(0.0, 0.0, 0.05), R)).rgb;
        float fres = 0.035 + 0.55 * pow(1.0 - abs(V.z), 4.0);
        col += refl * fres * uRefl * vec3(0.55, 0.75, 0.9);
        gl_FragColor = vec4(col, 1.0); }`,
  });
  const glassBack = new THREE.Mesh(new THREE.PlaneGeometry(TANK.W, 50), backMat);
  glassBack.position.set(0, 23, TANK.z0); env.add(glassBack);
  const mkSide = (nx) => new THREE.ShaderMaterial({
    uniforms: { uEnv: { value: cubeRT.texture }, uCubePos: { value: cubeCam.position }, uN: { value: new THREE.Vector3(nx, 0, 0) }, uLevel: { value: 1 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `precision highp float; varying vec3 vW; uniform vec3 uN; uniform float uLevel; ${GLSL_BOXREFL}
      void main(){ vec3 V = normalize(vW - cameraPosition); vec3 R = reflect(V, uN);
        vec3 c = textureCube(uEnv, boxDir(vW + uN * 0.05, R)).rgb;
        gl_FragColor = vec4(c * vec3(0.74, 0.82, 0.86) * uLevel, 1.0); }`,          // the picture in the glass was taken with the lamp on
  });
  const sideL = new THREE.Mesh(new THREE.PlaneGeometry(TANK.D, 50), mkSide(1)); sideL.rotation.y = Math.PI / 2; sideL.position.set(TANK.x0, 23, 0);
  const sideR = new THREE.Mesh(new THREE.PlaneGeometry(TANK.D, 50), mkSide(-1)); sideR.rotation.y = -Math.PI / 2; sideR.position.set(TANK.x1, 23, 0);
  root.add(sideL, sideR);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(TANK.W, TANK.D), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.01; env.add(floor);

  const room = new THREE.Group(); root.add(room);
  const blk = new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.5, fog: false });
  const box = (w, h, d, x, y, z, m = blk) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); room.add(b); return b; };
  box(TANK.W + 2.4, 2.6, TANK.D + 2.4, 0, -1.3, 0);            // bottom trim
  // top trim as a frame so the lamp still shines in
  box(TANK.W + 2.4, 2.6, 1.6, 0, 45.2, TANK.z1 + 0.4); box(TANK.W + 2.4, 2.6, 1.6, 0, 45.2, TANK.z0 - 0.4);
  box(1.6, 2.6, TANK.D + 2.4, TANK.x0 - 0.4, 45.2, 0); box(1.6, 2.6, TANK.D + 2.4, TANK.x1 + 0.4, 45.2, 0);
  box(1.0, 46.5, 1.0, TANK.x0 - 0.3, 22, TANK.z1 + 0.3); box(1.0, 46.5, 1.0, TANK.x1 + 0.3, 22, TANK.z1 + 0.3);   // silicone corners
  const wood = new THREE.MeshStandardMaterial({ color: 0x1c1510, roughness: 0.7, fog: false });
  box(TANK.W + 8, 90, TANK.D + 8, 0, -47.7, 0, wood);            // cabinet
  const lamp = box(58, 2.4, 14, 0, 61, 0); lamp.castShadow = false;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(54, 10), new THREE.MeshBasicMaterial({ color: 0xcfeaff, fog: false }));
  glow.rotation.x = Math.PI / 2; glow.position.set(0, 59.75, 0); room.add(glow);
  // wall behind with soft light spill
  const wc = document.createElement('canvas'); wc.width = 256; wc.height = 256;
  const wx = wc.getContext('2d');
  wx.fillStyle = '#0b0a09'; wx.fillRect(0, 0, 256, 256);
  const gr = wx.createRadialGradient(128, 118, 10, 128, 118, 128);
  gr.addColorStop(0, 'rgba(70,96,110,0.55)'); gr.addColorStop(0.5, 'rgba(34,44,52,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  wx.fillStyle = gr; wx.fillRect(0, 0, 256, 256);
  const wallTex = new THREE.CanvasTexture(wc); wallTex.colorSpace = THREE.SRGBColorSpace;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.MeshBasicMaterial({ map: wallTex, fog: false }));
  wall.position.set(0, 24, TANK.z0 - 14); room.add(wall);
  room.traverse((m) => { if (m.isMesh && m !== lamp) { m.castShadow = false; m.receiveShadow = false; } });

  // ---- equipment ----
  const eq = new THREE.Group(); env.add(eq);
  const eqBlack = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.4 });
  const eqGrey = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.6 });
  { // heater: glass tube, ceramic core wound with wire, black cap with a pilot light, two suction cups
    const hx = TANK.x0 + 3.4, hz = TANK.z0 + 1.9, h = new THREE.Group(); h.position.set(hx, 0, hz); h.rotation.z = 0.05; eq.add(h);
    const cc = document.createElement('canvas'); cc.width = 16; cc.height = 256; const cx = cc.getContext('2d');
    cx.fillStyle = '#8f897c'; cx.fillRect(0, 0, 16, 256); cx.fillStyle = '#3b3028';
    for (let i = 0; i < 46; i++) cx.fillRect(0, 6 + i * 5.3, 16, 1.7);
    const coilTex = new THREE.CanvasTexture(cc); coilTex.colorSpace = THREE.SRGBColorSpace;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 15.5, 14), new THREE.MeshStandardMaterial({ map: coilTex, roughness: 0.8 })); core.position.y = 23.5;
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 18.5, 20), new THREE.MeshPhysicalMaterial({ color: 0x6f8890, roughness: 0.04, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false })); glass.position.y = 24;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(1.1, 18, 10), eqBlack); tip.position.y = 14.6; tip.scale.y = 0.8;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.2, 3.6, 18), eqBlack); cap.position.y = 35;
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.9, 16), eqGrey); dial.position.y = 37.2;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff7a22 })); led.position.set(0.3, 31.9, 0.55);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 12, 6), eqBlack); cable.position.y = 43.5;
    h.add(core, glass, tip, cap, dial, led, cable);
    for (const y of [18.5, 31]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.6, 0.5, 18), eqGrey); cup.rotation.x = Math.PI / 2; cup.position.set(0, y, -1.6);
      const arm = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.2, 6, 18), eqBlack); arm.rotation.x = Math.PI / 2; arm.position.y = y;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.2, 8), eqBlack); neck.rotation.x = Math.PI / 2; neck.position.set(0, y, -1.0);
      h.add(cup, arm, neck);
    }
    glass.renderOrder = 2;
  }
  { // wavemaker high on the back pane, right side
    const w = new THREE.Group(); w.position.set(TANK.x1 - 9, 33.5, TANK.z0 + 0.2); w.rotation.y = -0.25; w.visible = false; eq.add(w); eq.userData.pump = w;
    const mag = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 1.3, 24), eqBlack); mag.rotation.x = Math.PI / 2; mag.position.z = 0.7;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.3, 3.6, 24), eqBlack); body.rotation.x = Math.PI / 2; body.position.z = 3.0;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.22, 8, 28), eqGrey); rim.position.z = 4.8;
    w.add(mag, body, rim);
    for (let i = 0; i < 7; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(3.8 * Math.sqrt(1 - Math.pow((i - 3) / 3.6, 2)), 0.16, 0.2), eqGrey); bar.position.set(0, (i - 3) * 0.56, 4.85); w.add(bar); }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 8), eqGrey); hub.position.z = 4.3; w.add(hub);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 14, 6), eqBlack); cable.position.set(0, 8.5, 0.5); w.add(cable);
  }
  eq.traverse((m) => { if (m.isMesh) { m.castShadow = !m.material.transparent; m.receiveShadow = true; } });

  // ---- water surface seen from below ----
  const surfMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uEnv: { value: cubeRT.texture }, uCubePos: { value: cubeCam.position }, uLight: { value: new THREE.Color(0xe6f6ff) }, uLevel: { value: 1 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`
      precision highp float; uniform float uTime, uLevel; uniform vec3 uLight; varying vec3 vW;
      ${GLSL_BOXREFL}
      vec2 wave(vec2 p, vec2 d, float f, float s, float a){ float ph = dot(p, d) * f + uTime * s; return d * (cos(ph) * a * f); }
      void main(){
        vec2 p = vW.xz; vec2 g = vec2(0.0);
        g += wave(p, normalize(vec2(1.0, 0.3)), 0.42, 1.2, 0.22);
        g += wave(p, normalize(vec2(-0.4, 1.0)), 0.7, 1.6, 0.12);
        g += wave(p, normalize(vec2(0.7, -0.7)), 1.3, 2.3, 0.05);
        g += wave(p, normalize(vec2(-0.9, -0.2)), 2.3, 3.1, 0.02);
        vec3 N = normalize(vec3(g.x, -1.0, g.y));
        vec3 V = normalize(cameraPosition - vW);
        vec3 R = reflect(-V, N); R.y = -abs(R.y) - 0.02;
        vec3 refl = textureCube(uEnv, boxDir(vW - vec3(0.0, 0.05, 0.0), normalize(R))).rgb;
        float c = clamp(dot(V, N), 0.0, 1.0);
        float win = smoothstep(0.60, 0.74, c);
        float spark = pow(max(0.0, 1.0 - length(g) * 2.2), 3.0);
        vec3 above = uLight * (0.9 + 2.2 * spark) * uLevel;
        vec3 col = mix(refl * 0.92 + vec3(0.004, 0.010, 0.014), above, win);
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.DoubleSide,
  });
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(TANK.W, TANK.D, 1, 1), surfMat);
  surface.rotation.x = Math.PI / 2; surface.position.y = WATER_Y; root.add(surface);

  // ---- front glass: waterline, dust, algae film ----
  const glassMat = new THREE.ShaderMaterial({
    uniforms: { uAlgae: { value: 0.0 }, uLevel: { value: 1 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */`
      precision highp float; uniform float uAlgae, uLevel, uTime; varying vec2 vP;
      ${GLSL_NOISE}
      void main(){
        float y = vP.y; vec3 col = vec3(0.0); float a = 0.0;
        float wl = ${WATER_Y.toFixed(1)} + 0.05 * sin(vP.x * 0.9 + uTime * 1.7) + 0.03 * sin(vP.x * 2.3 - uTime * 2.4);
        float line = exp(-pow((y - wl) / 0.10, 2.0));
        col += vec3(0.75, 0.9, 1.0) * line * uLevel; a = max(a, line * 0.85);
        float salt = smoothstep(0.62, 0.8, vn3(vec3(vP.x * 2.0, y * 7.0, 1.0))) * smoothstep(1.6, 0.2, abs(y - wl - 0.7));
        col = mix(col, vec3(0.8, 0.82, 0.8) * (0.25 + 0.5 * uLevel), salt * 0.5 * step(wl, y)); a = max(a, salt * 0.35 * step(wl, y));
        float dust = smoothstep(0.86, 0.95, vn3(vec3(vP * 9.0, 4.0))) * 0.05;
        col += vec3(0.8) * dust * uLevel; a = max(a, dust);
        float alg = uAlgae * smoothstep(0.35, 0.75, fbm3(vec3(vP * 0.35, 7.0)) + uAlgae * 0.3) * step(y, wl);
        col = mix(col, vec3(0.10, 0.20, 0.05) * uLevel, alg * 0.8); a = max(a, alg * 0.55);
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true, depthWrite: false,
  });
  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(TANK.W, 46), glassMat);
  frontGlass.position.set(0, 23, TANK.z1 + 0.05); frontGlass.renderOrder = 10; root.add(frontGlass);

  // ---- drifting particles ----
  const NP = 130;
  const pg = new THREE.BufferGeometry();
  const pp = new Float32Array(NP * 3), ps = new Float32Array(NP * 4);
  const pr = mulberry32(5);
  for (let i = 0; i < NP; i++) {
    pp[i * 3] = TANK.x0 + 2 + pr() * (TANK.W - 4); pp[i * 3 + 1] = 6 + pr() * 34; pp[i * 3 + 2] = TANK.z0 + 2 + pr() * (TANK.D - 4);
    ps[i * 4] = pr() * 6.28; ps[i * 4 + 1] = pr() * 6.28; ps[i * 4 + 2] = 0.5 + pr(); ps[i * 4 + 3] = pr();
  }
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  pg.setAttribute('aSeed', new THREE.BufferAttribute(ps, 4));
  const partMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 600 }, uLevel: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uTime, uScale; attribute vec4 aSeed; varying float vA;
      void main(){
        vec3 p = position; float t = uTime * aSeed.z;
        p.x += 5.0 * sin(t * 0.06 + aSeed.x) + 1.2 * sin(t * 0.27 + aSeed.y);
        p.y += 3.0 * sin(t * 0.05 + aSeed.y) + 0.8 * sin(t * 0.33 + aSeed.x * 2.0);
        p.z += 3.0 * cos(t * 0.045 + aSeed.x * 1.7);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float sz = 0.05 + 0.10 * aSeed.w * aSeed.w;
        gl_PointSize = max(1.0, sz * uScale / -mv.z);
        vA = 0.35 + 0.65 * aSeed.w;
      }`,
    fragmentShader: /* glsl */`
      precision highp float; uniform float uLevel; varying float vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; float a = smoothstep(1.0, 0.1, r);
        gl_FragColor = vec4(vec3(0.85, 0.95, 1.0) * a * a * vA * 0.22 * uLevel, 1.0); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const particles = new THREE.Points(pg, partMat); particles.frustumCulled = false; root.add(particles);

  // ---- environment (image-based ambient) ----
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */`
      precision highp float; varying vec3 vD;
      void main(){ vec3 d = normalize(vD);
        vec3 side = vec3(0.035, 0.085, 0.12);
        vec3 down = vec3(0.30, 0.27, 0.21);
        vec3 col = mix(side, down, smoothstep(-0.1, -0.9, d.y));
        float lampA = smoothstep(0.80, 0.97, d.y);
        col = mix(col, vec3(2.6, 3.1, 3.4), lampA);
        col += vec3(0.10, 0.20, 0.26) * smoothstep(0.0, 0.8, d.y);
        gl_FragColor = vec4(col, 1.0); }`,
  })));
  const envTex = pm.fromScene(envScene, 0.02).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;
  pm.dispose();

  const fogColor = new THREE.Color(0x0a2a36);
  scene.fog = new THREE.FogExp2(fogColor.clone(), 0.0052);
  scene.background = new THREE.Color(0x030303);

  let level = 1, murk = 0;
  const murkColor = new THREE.Color(0x1c2a1c), _fc = new THREE.Color();
  function refreshCube() {
    surface.visible = false; sideL.visible = false; sideR.visible = false; frontGlass.visible = false; particles.visible = false;
    backMat.uniforms.uRefl.value = 0;
    cubeCam.update(renderer, scene);
    backMat.uniforms.uRefl.value = 1;
    surface.visible = true; sideL.visible = true; sideR.visible = true; frontGlass.visible = true; particles.visible = true;
  }

  const decorRoot = new THREE.Group(); env.add(decorRoot);          // what the keeper has set on the sand (decor.js)
  return {
    root, env, sun, obstacles, nav, caustics, shell, decorRoot,
    /** a copy of a loaded model, centred, its longest side 1 */
    makeModel(name) { return normalizedClone(M[name]); },
    refreshCube,
    setAlgae(v) { glassMat.uniforms.uAlgae.value = v; },
    // 0 = clear water, 1 = cloudy and greenish
    setMurk(v) { murk = v; },
    setDoor(on) { door.visible = !!on; },
    setGear(g) { eq.userData.pump.visible = !!g.pump; },
    setParticleScale(h) { partMat.uniforms.uScale.value = h; },
    // level: 1 = lamp on, 0 = night
    setLight(l) {
      level = l;
      sun.intensity = SUN * l;
      fill.intensity = 0.10 + 0.45 * l;
      moon.intensity = 0.5 * (1 - l);
      scene.environmentIntensity = 0.06 + 0.5 * l;
      scene.fog.color.copy(_fc.copy(fogColor).lerp(murkColor, murk * 0.6)).multiplyScalar(0.12 + 0.88 * l);
      scene.fog.density = 0.0052 * (1 + 2.4 * murk);
      glow.material.color.setRGB(0.81 * l + 0.01, 0.92 * l + 0.012, l + 0.02);
      surfMat.uniforms.uLevel.value = l; glassMat.uniforms.uLevel.value = 0.15 + 0.85 * l; partMat.uniforms.uLevel.value = 0.1 + 0.9 * l;
      wall.material.color.setScalar(0.25 + 0.75 * l);
      backMat.uniforms.uLevel.value = 0.05 + 0.95 * l;
      sideL.material.uniforms.uLevel.value = sideR.material.uniforms.uLevel.value = 0.05 + 0.95 * l;
    },
    update(t) {
      caustics.render(renderer, t);
      surfMat.uniforms.uTime.value = t; glassMat.uniforms.uTime.value = t; partMat.uniforms.uTime.value = t;
    },
  };
}
