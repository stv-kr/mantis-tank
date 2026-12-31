// Shows the care simulation inside the tank: the animal's size and state, waste on the sand, water clarity, gear.
import * as THREE from '../lib/three.module.min.js';
import { BURROW, TANK, sandHeight, sandNormal } from './layout.js';
import { clamp, lerp, smoothstep, mulberry32 } from './util.js';
import { shardGeometry, SHELL_TINT } from './props.js';
import { SPECIES } from './game.js';

const GATE = 8.5, HOUR = 3600000, ROT_HOURS = 72;
const rgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const UP = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _c = new THREE.Color();

// A soft round blot, for stains on the sand and for cloudy water.
function blotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.62)'); r.addColorStop(0.7, 'rgba(255,255,255,0.16)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
// The white cottony growth that covers food left in the water: a thin uneven film and a nap of fine threads, on a unit ball.
function fuzzGeometries() {
  const rnd = mulberry32(4711);
  const patch = (v) => smoothstep(0.22, 0.72, 0.5 + 0.5 * Math.sin(v.x * 4.3 + 1.2 + v.z * 2.1) * Math.sin(v.y * 3.6 + v.z * 3.1 - 0.7) + 0.25 * Math.sin(v.x * 9 + v.y * 7));
  const film = new THREE.SphereGeometry(1, 24, 14), p = film.attributes.position, nrm = film.attributes.normal, v = new THREE.Vector3(), col = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const a = patch(v), k = 0.93 + 0.16 * a + 0.05 * Math.sin(v.x * 11 + v.y * 5) + 0.04 * Math.sin(v.z * 13 - v.x * 6);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k); nrm.setXYZ(i, v.x, v.y, v.z);
    col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = 1; col[i * 4 + 3] = 0.25 + 0.75 * a;
  }
  film.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const pos = [], nor = [], a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), tip = new THREE.Vector3();
  for (let i = 0, made = 0; made < 320 && i < 3000; i++) {
    const y = -0.2 + rnd() * 1.2, r = Math.sqrt(Math.max(0, 1 - Math.min(1, y) ** 2)), th = rnd() * Math.PI * 2;
    d.set(Math.cos(th) * r, Math.min(1, y), Math.sin(th) * r).normalize();
    if (rnd() > 0.12 + 0.88 * patch(d)) continue;              // the threads grow in tufts where the film is thick
    made++;
    a.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(d).normalize(); b.crossVectors(d, a);
    const w = 0.007 + rnd() * 0.008, len = 0.07 + rnd() * rnd() * 0.34;
    tip.copy(d).addScaledVector(a, (rnd() - 0.5) * 0.5).addScaledVector(b, (rnd() - 0.5) * 0.5).normalize().multiplyScalar(0.97 + len);
    const base = [0, 1, 2].map((k) => new THREE.Vector3().copy(d).multiplyScalar(0.95).addScaledVector(a, Math.cos(k * 2.094) * w).addScaledVector(b, Math.sin(k * 2.094) * w));
    for (let k = 0; k < 3; k++) { const q = base[k], q2 = base[(k + 1) % 3]; pos.push(q.x, q.y, q.z, q2.x, q2.y, q2.z, tip.x, tip.y, tip.z); for (let j = 0; j < 3; j++) nor.push(d.x, d.y, d.z); }
  }
  const hair = new THREE.BufferGeometry();
  hair.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hair.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return { film, hair };
}

// A see-through coat that is densest where it faces the eye and fades out at its edge, so layers of it read as fluff, not a bubble.
function softMaterial(color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: true, opacity: 0, depthWrite: false, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.a *= pow(clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 1.7);`);
  };
  m.customProgramCacheKey = () => 'soft-coat';
  return m;
}

export class World {
  constructor(scene, tank, mantis) {
    this.scene = scene; this.tank = tank; this.mantis = mantis; this.nav = tank.nav || null;
    this.group = new THREE.Group(); scene.add(this.group);
    this.items = new Map(); this.leaving = []; this.light = 1; this.now = 0;
    this.poopMat = new THREE.MeshStandardMaterial({ color: rgb(0.20, 0.15, 0.09), roughness: 0.9 });
    this.chipMats = {}; for (const k in SHELL_TINT) this.chipMats[k] = new THREE.MeshStandardMaterial({ color: rgb(...SHELL_TINT[k]), roughness: 0.5, side: THREE.DoubleSide });
    this.chipGeo = shardGeometry();
    this.blot = blotTexture();
    const fz = fuzzGeometries(); this.filmGeo = fz.film; this.hairGeo = fz.hair;
    this.stainGeo = new THREE.CircleGeometry(1, 24); this.stainGeo.rotateX(-Math.PI / 2);
    // the cleaning siphon: a clear tube that comes down from above and takes the rubbish away
    const tube = new THREE.Group(); tube.visible = false;
    const glass = new THREE.MeshPhysicalMaterial({ color: rgb(0.80, 0.92, 0.90), roughness: 0.12, metalness: 0, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false });
    glass.onBeforeCompile = (sh) => {            // clear in the middle, denser where the wall is seen edge on, as a real tube looks
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.a *= 0.16 + 0.84 * pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.2);`);
    };
    glass.customProgramCacheKey = () => 'siphon-tube';
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 50, 20, 1, true), glass); body.position.y = 25;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 6, 20), new THREE.MeshStandardMaterial({ color: rgb(0.55, 0.66, 0.66), roughness: 0.3 })); rim.rotation.x = Math.PI / 2;
    body.renderOrder = 5; tube.add(body, rim); scene.add(tube); this.tube = tube; this.job = null;
  }
  ground(x, z) { return sandHeight(x, z) + (this.nav ? this.nav.lift(x, z) : 0); }
  spot(rnd) {            // somewhere on open sand in front of the burrow, where the animal throws its rubbish
    for (let k = 0; k < 40; k++) {
      const a = (rnd() - 0.5) * 2.2, d = GATE - 2 + rnd() * 7, yaw = Math.atan2(BURROW.dx, BURROW.dz) + a;
      const x = BURROW.x + Math.sin(yaw) * d, z = BURROW.z + Math.cos(yaw) * d;
      if (this.nav && k < 30 && this.nav.height(x, z) > 0.15) continue;                 // not on top of a stone
      if (x > TANK.x0 + 4 && x < TANK.x1 - 4 && z > 5 && z < TANK.z1 - 3) return [x, z];
    }
    return [BURROW.x + BURROW.dx * GATE, BURROW.z + BURROW.dz * GATE];
  }
  make(w) {
    const rnd = mulberry32(w.id || 1);
    if (w.x === undefined) { const [x, z] = this.spot(rnd); w.x = +x.toFixed(1); w.z = +z.toFixed(1); }
    const g = new THREE.Group(), ry = rnd() * 6.3;
    g.userData.w = w;
    if (w.k === 'poop') {
      const pts = []; for (let i = 0; i < 6; i++) pts.push(new THREE.Vector3(i * 0.36 - 0.9, 0.07 + Math.sin(i * 1.7 + rnd() * 3) * 0.03, Math.sin(i * 1.1 + rnd() * 6) * 0.22));
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.075, 5), this.poopMat); m.castShadow = true; m.receiveShadow = true; g.add(m);
    } else if (w.k === 'shell') {
      const n = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) { const m = new THREE.Mesh(this.chipGeo, this.chipMats[w.kind] || this.chipMats.snail); m.position.set((rnd() - 0.5) * 1.8, 0.05, (rnd() - 0.5) * 1.8); m.rotation.set(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3); m.scale.setScalar(0.35 + rnd() * 0.5); m.castShadow = true; m.receiveShadow = true; g.add(m); }
    } else if (this.mantis.makeFood) {
      // uneaten food: it stays where it fell and goes off, hour by hour
      const hold = new THREE.Group(); g.add(hold);
      const m = this.mantis.makeFood(w.kind).clone(); m.visible = true; m.position.set(0, 0.3, 0); m.rotation.set(0, 0, 0); m.scale.setScalar(1);
      const mats = [];
      m.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.userData.c0 = o.material.color.clone(); mats.push(o); o.castShadow = true; } });
      hold.add(m); g.updateMatrixWorld(true);                 // still at the origin: measure it in its own frame
      const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), e = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const hairMat = new THREE.MeshStandardMaterial({ color: rgb(0.86, 0.88, 0.82), roughness: 1, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const hair = new THREE.Mesh(this.hairGeo, hairMat), films = [0, 1, 2].map(() => new THREE.Mesh(this.filmGeo, softMaterial(rgb(0.82, 0.85, 0.78))));
      const turn = rnd() * 6.3;
      films.forEach((f, i) => { f.rotation.y = turn + i * 2.1; f.renderOrder = 3; });
      hair.rotation.y = turn; hair.renderOrder = 3;
      for (const f of [...films, hair]) { f.position.copy(c); f.visible = false; f.userData.e = e; hold.add(f); }
      const stainMat = new THREE.MeshStandardMaterial({ color: rgb(0.13, 0.13, 0.08), roughness: 1, transparent: true, opacity: 0, map: this.blot, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      const stain = new THREE.Mesh(this.stainGeo, stainMat); stain.position.y = 0.05; stain.visible = false; stain.renderOrder = 1;
      sandNormal(w.x, w.z, _n); _n.applyAxisAngle(UP, -ry); stain.quaternion.setFromUnitVectors(UP, _n);
      stain.userData.r = Math.max(e.x, e.z) * 1.7 + 0.7; g.add(stain);
      const clouds = [];
      for (let i = 0; i < 3; i++) {
        const sm = new THREE.SpriteMaterial({ map: this.blot, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
        const s = new THREE.Sprite(sm); s.visible = false; s.renderOrder = 4;
        s.userData = { x: (rnd() - 0.5) * 1.6, y: 0.5 + rnd() * 1.1, z: (rnd() - 0.5) * 1.2, ph: rnd() * 6.3, k: 0.7 + rnd() * 0.6 };
        g.add(s); clouds.push(s);
      }
      g.userData.rot = { hold, mats, films, hair, stain, clouds, r: -1 };
    }
    g.position.set(w.x, this.ground(w.x, w.z), w.z); g.rotation.y = ry;
    this.group.add(g); return g;
  }
  // how far gone a leftover looks: 0 just dropped .. 1 about to fall apart into the water
  applyRot(g, r) {
    const R = g.userData.rot; if (!R || Math.abs(r - R.r) < 0.002) return; R.r = r;
    const pale = smoothstep(0, 0.09, r), dark = smoothstep(0.25, 1, r), fuzz = smoothstep(0.11, 0.45, r), slump = smoothstep(0.3, 1, r), cloud = smoothstep(0.04, 0.6, r);
    for (const o of R.mats) {      // washed out first, then grey-green and dark
      const c0 = o.userData.c0, l = (c0.r + c0.g + c0.b) / 3;
      _c.setRGB(lerp(c0.r, l * 0.95 + 0.10, pale * 0.75), lerp(c0.g, l * 0.97 + 0.10, pale * 0.75), lerp(c0.b, l * 0.86 + 0.07, pale * 0.75));
      _c.r *= 1 - 0.58 * dark; _c.g *= 1 - 0.50 * dark; _c.b *= 1 - 0.64 * dark;
      o.material.color.copy(_c); o.material.roughness = Math.max(o.material.roughness, 0.6 + 0.4 * pale);
    }
    R.hold.scale.set(1 + 0.14 * slump, 1 - 0.42 * slump, 1 + 0.14 * slump);
    const e = R.hair.userData.e, grow = 0.9 + 0.2 * fuzz;
    R.hair.visible = fuzz > 0.01;
    R.hair.scale.set((e.x + 0.04) * 1.05 * grow, (e.y + 0.04) * 1.06 * grow, (e.z + 0.04) * 1.05 * grow); R.hair.material.opacity = 0.34 * fuzz;
    R.films.forEach((f, i) => { f.visible = fuzz > 0.01; f.scale.copy(R.hair.scale).multiplyScalar(1 + 0.24 * i); f.material.opacity = [0.8, 0.5, 0.3][i] * fuzz; });
    R.stain.visible = r > 0.1; R.stain.scale.setScalar(R.stain.userData.r * (0.7 + 0.6 * dark)); R.stain.material.opacity = 0.42 * smoothstep(0.1, 0.7, r);
    R.cloud = cloud;
    for (const s of R.clouds) s.visible = cloud > 0.01;
  }
  sync(S, now = Date.now()) {
    const a = S.a, w = S.w, m = this.mantis;
    if (m.setLook) m.setLook(S.species);          // the body of the species kept in this tank
    const rig = m.rig;
    this.now = now;
    if (Math.abs((m.L || rig.L) - a.len) > 0.01) m.setLength(a.len);
    const away = !!a.care, sealed = a.stage === 'sealed' && !away;
    m.setMode(away ? 'away' : sealed ? 'sealed' : 'normal');
    this.sealed = sealed; this.shuts = !!(SPECIES[S.species] && SPECIES[S.species].shut) && !away; if (sealed || !this.shuts) this.door(sealed);
    rig.setSoft(a.stage === 'soft' ? 0.75 : a.stage === 'pre' ? 0.12 : 0);
    rig.setClaw(a.claw > 0 ? 1 : 0);
    m.cond.slow = Math.max(clamp((0.5 - a.health) / 0.5, 0, 1), w.temp < 23.5 ? 0.6 : 0, S.ev.poison ? 0.8 : 0);
    m.cond.shy = Math.max(clamp((a.stress - 0.3) / 0.6, 0, 1), a.stage === 'pre' ? 0.6 : 0);
    this.tank.setAlgae(clamp((w.algae - 0.12) / 0.88, 0, 1) * 0.9);
    let rot = 0;
    const seen = new Set();
    for (const x of S.waste) {
      seen.add(x.id); if (!this.items.has(x.id)) this.items.set(x.id, this.make(x));
      if (x.k === 'food') { const r = clamp((now - x.t) / (ROT_HOURS * HOUR), 0, 1); rot += 0.03 + 0.09 * r; this.applyRot(this.items.get(x.id), r); }
    }
    this.tank.setMurk(clamp(Math.max(w.nh3 / 0.5, w.no2 / 1.3) + rot + (S.ev.poison ? 0.15 : 0), 0, 1));
    this.tank.setGear(S.gear);
    // gone because the keeper has just cleaned: show the siphon taking it (food that rotted away simply is no more)
    const gone = []; for (const [id, g] of this.items) if (!seen.has(id)) { gone.push(g); this.items.delete(id); }
    const swept = gone.length > 0 && S.swept !== this.sweptSeen && !this.quiet;
    this.sweptSeen = S.swept;
    if (swept && this.onSound) this.onSound('siphon', { x: gone[0].position.x });
    if (swept) { gone.sort((p, q) => p.position.x - q.position.x); this.job = { list: gone.slice(0, 14), i: -1, t: 0, x: gone[0].position.x, z: gone[0].position.z, y: 46 }; for (const g of gone.slice(14)) this.group.remove(g); }
    else for (const g of gone) this.group.remove(g);
    this.quiet = false;
  }
  // forget what is shown without ceremony (a new game, a loaded save)
  clear() { for (const [, g] of this.items) this.group.remove(g); this.items.clear(); for (const l of this.leaving) this.group.remove(l.g); this.leaving.length = 0; this.job = null; this.tube.visible = false; this.quiet = true; }
  door(on) { if (on !== this.doorOn) { this.doorOn = on; this.tank.setDoor(on); } }
  update(dt, t, light = 1) {
    this.light = light;
    // some species wall up the doorway for the night: once the animal is well inside and nothing is waiting to be eaten, until the light is back
    if (this.shuts && !this.sealed) { const m = this.mantis; this.door(light < (this.doorOn ? 0.35 : 0.2) && m.state === 'peek' && m.s < -9 && !m.food && !(m.queue && m.queue.length)); }
    const lit = 0.05 + 0.95 * light;
    for (const [, g] of this.items) {
      const R = g.userData.rot; if (!R || !R.cloud) continue;
      for (const s of R.clouds) {
        const u = s.userData, k = u.k * (2.2 + 4.6 * R.cloud) * (1 + 0.07 * Math.sin(t * 0.5 + u.ph));
        s.position.set(u.x + Math.sin(t * 0.21 + u.ph) * 0.35, u.y * (0.7 + R.cloud) + Math.sin(t * 0.33 + u.ph * 2) * 0.2, u.z + Math.cos(t * 0.17 + u.ph) * 0.3);
        s.scale.set(k, k * 0.8, 1); s.material.opacity = 0.38 * R.cloud; s.material.color.setRGB(0.34 * lit, 0.40 * lit, 0.24 * lit);
      }
    }
    // the siphon: down to the first piece, along the row, and out again
    const J = this.job, tube = this.tube;
    if (J) {
      J.t += dt; tube.visible = true;
      const cur = J.list[Math.max(0, Math.min(J.i, J.list.length - 1))], tx = cur.position.x, tz = cur.position.z;
      const down = J.i < J.list.length, ty = down ? cur.position.y + 0.9 : 48;
      const k = 1 - Math.exp(-dt * 7);
      J.x += (tx - J.x) * k; J.z += (tz - J.z) * k; J.y += (ty - J.y) * (1 - Math.exp(-dt * (down ? 5 : 2.2)));
      tube.position.set(J.x, J.y, J.z);
      if (J.i < 0) { if (J.t > 0.25) { J.i = 0; J.t = 0; } }
      else if (down) {
        const near = Math.hypot(J.x - tx, J.z - tz) < 0.35 && Math.abs(J.y - ty) < 0.5;
        if (near || J.t > 1.6) { this.leaving.push({ g: cur, t: 0 }); J.i++; J.t = 0; }
      } else if (J.t > 1.5) { this.job = null; tube.visible = false; }
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const l = this.leaving[i]; l.t += dt / 0.4;
      const u = Math.min(1, l.t); l.g.position.y += dt * (2 + 26 * u); l.g.scale.setScalar(Math.max(0.05, 1 - 0.8 * u));
      if (l.t >= 1) { this.group.remove(l.g); this.leaving.splice(i, 1); }
    }
  }
}
