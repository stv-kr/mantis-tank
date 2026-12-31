// Behaviour: where the animal goes and what it does. Drives the rig in mantis.js.
import * as THREE from '../lib/three.module.min.js';
import { makeFoodModel, shardGeometry, SHELL_TINT } from './props.js';
import { TANK, BURROW, sandHeight } from './layout.js';
import { clamp, lerp, damp, smoothstep, angDiff, mulberry32 } from './util.js';

const CLEAR = 0.090;                 // ground clearance of the body axis, in body lengths
const DEEP = -19, GATE = 8.5, HIDE_OUT = -15;   // positions along the burrow axis (cm, + = outside)
let PEEK = -5.0;                     // where the animal sits to look out: head tip at the doorway
// what each food looks like and how it is handled
const FOOD_LOOK = {
  shrimp: { c: [0.93, 0.62, 0.55], s: [1.25, 0.7, 0.9], r: 0.5 }, clam: { c: [0.93, 0.80, 0.56], s: [1.1, 0.6, 1.0], r: 0.5 }, squid: { c: [0.90, 0.86, 0.90], s: [1.9, 0.55, 0.6], r: 0.42 },
  fish: { c: [0.86, 0.84, 0.80], s: [1.5, 0.6, 0.9], r: 0.48 }, snail: { c: [0.52, 0.40, 0.28], s: [1, 1, 1], r: 0.62, hits: 4, shell: 1 }, crab: { c: [0.42, 0.30, 0.22], s: [1.35, 0.5, 1.0], r: 0.6, hits: 3, crab: 1 },
  bajirak: { c: [0.72, 0.68, 0.60], s: [1.3, 0.62, 1.05], r: 0.62, hits: 7, shell: 2 },
};
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _g = { x: 0, z: 0 };

export class Brain {
  constructor(rig, tank, scene) {
    this.rig = rig; this.tank = tank; this.scene = scene; this.L = rig.L;
    const seed = new URLSearchParams(location.search).get('seed');
    this.rnd = mulberry32(seed ? +seed : (Date.now() & 0xfffff) + 77);
    this.pos = rig.root.position; this.focusPoint = rig.headWorld; this.visible = true;
    this.head = 0.37 * this.L;                                   // root to the tip of the head
    this.nav = tank.nav || null; this.route = null; this.lift = 0; this.stuck = 0; this.hop = 0;
    this.out = Math.atan2(BURROW.dx, BURROW.dz);
    this.th = this.out; this.s = PEEK; this.lat = 0; this.inTunnel = true;
    this.x = BURROW.x + BURROW.dx * this.s; this.z = BURROW.z + BURROW.dz * this.s;
    this.vx = 0; this.vz = 0; this.speed = 0; this.turn = 0; this.alt = 0; this.altT = 0; this.pitch = 0; this.roll = 0;
    this.state = 'peek'; this.stateT = 0; this.timer = 5 + this.rnd() * 6; this.withdraw = 0;
    this.plan = []; this.idle = 'look'; this.hurry = false;
    this.food = null; this.queue = []; this.carry = false; this.notice = 0; this.struck = false;
    this.react = null; this.taps = []; this.look = new THREE.Vector3(); this.cam = null; this.view = null;
    this.yawBias = 0; this.meals = 0;
    this.mode = 'normal'; this.cond = { slow: 0, shy: 0 };          // set by the care simulation
    this.judge = null; this.onAte = null; this.onRefused = null; this.onStartle = null; this.onSound = null;
    this.foodMeshes = {}; this.chips = []; this.chipMats = {}; this.foodMesh = this.makeFood('shrimp'); this.flash = this.makeFlash();
    this.setLength(rig.L);
    this.place(0, 0); rig.update(0.016, 0);
  }

  // ---------- little props ----------
  makeFood(kind) {
    if (this.foodMeshes[kind]) return this.foodMeshes[kind];
    const grp = makeFoodModel(FOOD_LOOK[kind] ? kind : 'shrimp'); grp.visible = false; grp.userData.kind = kind; this.scene.add(grp);
    return (this.foodMeshes[kind] = grp);
  }
  // bits of shell thrown out when a blow lands on hard prey
  burst(x, y, z, kind, n) {
    const tint = SHELL_TINT[kind]; if (!tint) return;
    const mat = this.chipMats[kind] || (this.chipMats[kind] = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...tint, THREE.SRGBColorSpace), roughness: 0.5, side: THREE.DoubleSide }));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(shardGeometry(), mat), r = this.rnd; m.scale.setScalar(0.22 + r() * 0.3); m.position.set(x, y, z); m.rotation.set(r() * 6, r() * 6, r() * 6); m.castShadow = true; this.scene.add(m);
      this.chips.push({ m, vx: (r() - 0.5) * 16, vy: 3 + r() * 8, vz: (r() - 0.5) * 16, rest: 0, sx: (r() - 0.5) * 14, sz: (r() - 0.5) * 14 });
    }
  }
  updateChips(dt) {
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i], p = c.m.position, g = this.ground(p.x, p.z) + 0.06;
      if (c.rest > 0) { if ((c.rest += dt) > 5) { this.scene.remove(c.m); this.chips.splice(i, 1); } else if (c.rest > 4) c.m.scale.multiplyScalar(Math.max(0, 1 - dt * 3)); continue; }
      const k = Math.exp(-3.2 * dt); c.vx *= k; c.vz *= k; c.vy = c.vy * k - 14 * dt;            // water slows them quickly
      p.x = clamp(p.x + c.vx * dt, TANK.x0 + 1, TANK.x1 - 1); p.y += c.vy * dt; p.z = clamp(p.z + c.vz * dt, TANK.z0 + 1, TANK.z1 - 1);
      c.m.rotation.x += c.sx * dt; c.m.rotation.z += c.sz * dt;
      if (p.y <= g && c.vy < 0) { p.y = g; c.rest = 0.001; }
    }
  }
  makeFlash() {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; this.scene.add(m); m.userData.t = 1;
    return m;
  }

  // ---------- public ----------
  setLength(cm) {
    this.L = cm; this.rig.setLength(cm); this.head = 0.37 * cm; PEEK = -0.37 * cm; if (this.nav) { this.nav.setSize(cm); this.route = null; }
    this.pace = lerp(0.55, 1, clamp((cm - 5) / 8.5, 0, 1));          // small animals cover less ground per second
  }
  // 'normal', 'sealed' (walled in to moult) or 'away' (in the recovery tank)
  setMode(mode) {
    if (mode === this.mode) return; this.mode = mode;
    if (mode !== 'normal') { this.plan = []; this.react = null; this.inTunnel = true; this.s = DEEP; this.lat = 0; this.th = this.out; this.visible = false; this.speed = 0; this.alt = this.altT = 0; this.go('inside'); this.timer = 1e9; }
    else { this.timer = 2; this.go('inside'); }
  }
  /** another tank is on show now: the animal waits inside its burrow, and nothing is falling or lying about to be eaten */
  rehome() {
    this.food = null; this.queue.length = 0; this.carry = false; this.scene.add(this.foodMesh); this.foodMesh.visible = false;
    const mode = this.mode; this.mode = ''; this.setMode('moved'); this.setMode(mode);
  }
  dropFood(kind = 'shrimp') {
    if (this.food) { if (this.queue.length < 3) this.queue.push(kind); return; }
    let x = 0, z = 10;
    for (let k = 0; k < 40; k++) {
      const cx = this.view ? this.view.cx : 0;
      x = clamp(cx + (this.rnd() - 0.5) * (k < 20 ? 16 : 60), -26, 30); z = 7.5 + this.rnd() * 7;
      if (!this.blocked(x, z, 1.6) && (!this.nav || this.nav.height(x, z) < 0.2) && Math.hypot(x - this.x, z - this.z) > 7) break;
    }
    const K = FOOD_LOOK[kind] || FOOD_LOOK.shrimp;
    this.food = { kind, x, y: TANK.H - 0.4, z, landed: false, held: false, t: 0, spin: this.rnd() * 6, hits: K.hits || 1, crab: !!K.crab, j: null, wait: 0 };
    this.foodMesh = this.makeFood(kind);
    this.foodMesh.visible = true; if (this.foodMesh.parent !== this.scene) this.scene.add(this.foodMesh);
    this.foodMesh.scale.setScalar(1); this.notice = 0.5 + this.rnd() * 1.2;
    if (this.onSound) this.onSound('plop', { x });
  }
  // the animal will not take it: leave it where it lies and tell the keeper
  refuse(why) {
    const f = this.food; if (!f) return;
    this.foodMesh.visible = false; this.food = null; this.carry = false;
    if (this.onRefused) this.onRefused(f.kind, why, f.x, f.z);
  }
  onTap(wx, wy) {
    if (!this.cam || (!this.visible && this.mode !== 'sealed')) return;
    const o = this.cam.position; _v.set(wx - o.x, wy - o.y, -o.z).normalize();
    _w.copy(this.focusPoint).sub(o); const along = _w.dot(_v); const miss = _w.addScaledVector(_v, -along).length();
    const k = (TANK.z1 - o.z) / _v.z; const gx = o.x + _v.x * k, gy = o.y + _v.y * k;       // where the finger touches the glass
    const now = this.clock || 0; this.taps = this.taps.filter((t) => now - t < 6); this.taps.push(now);
    if (this.onStartle && (miss < 5.5 || this.mode === 'sealed')) this.onStartle(miss < 5.5 ? 1 : 0.5);
    if (this.mode !== 'normal') return;
    if (miss < 5.5) this.react = { type: 'startle', t: 0, pt: new THREE.Vector3(gx, gy, TANK.z1), strike: this.taps.length >= 3, done: false };
    else if (miss < 45 && this.state !== 'strike') this.react = { type: 'watch', t: 0, dur: 2.5 + this.rnd() * 1.5, pt: new THREE.Vector3(gx, gy, TANK.z1) };
  }

  // ---------- helpers ----------
  blocked(x, z, pad = 0) {
    if (x < TANK.x0 + 5 || x > TANK.x1 - 5 || z < TANK.z0 + 4 || z > TANK.z1 - 3.5) return true;
    return this.nav ? !this.nav.free(x, z, pad) : false;
  }
  // top of whatever lies on the sand here that can be stood on
  ground(x, z) { return sandHeight(x, z) + (this.nav ? this.nav.lift(x, z) : 0); }
  go(state) { this.state = state; this.stateT = 0; this.route = null; }
  planTrip() {
    const n = 2 + Math.floor(this.rnd() * 3); this.plan = [];
    let px = BURROW.x + BURROW.dx * GATE, pz = BURROW.z + BURROW.dz * GATE;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 40; k++) {
        const x = lerp(-29, 31, this.rnd()), z = lerp(4.5, 15.5, this.rnd()), d = Math.hypot(x - px, z - pz);
        if (this.blocked(x, z, 2.2) || d < 9) continue;
        this.plan.push({ x, z, swim: d > 18 && this.rnd() < 0.6, alt: 1.8 + this.rnd() * 2.4 }); px = x; pz = z; break;
      }
    }
  }
  // the way round the stones to a point, worked out afresh when the point moves or every few seconds
  routeTo(tx, tz) {
    const R = this.route;
    if (R && R.age < 2.5 && Math.hypot(R.tx - tx, R.tz - tz) < 0.8) return R;
    const pts = this.nav.path(this.x, this.z, tx, tz);
    return (this.route = { tx, tz, pts: pts && pts.length ? pts : [{ x: tx, z: tz }], i: 0, age: 0, lost: !pts });
  }
  // steer towards a point; returns the remaining distance
  steer(dt, tx, tz, vmax, { stop = 0.8, wmax = this.hurry ? 2.6 : 1.9 } = {}) {
    const dist = Math.hypot(tx - this.x, tz - this.z) || 1e-6, nav = this.nav;
    let gx = tx, gz = tz;
    if (nav) {
      const R = this.routeTo(tx, tz); R.age += dt;
      while (R.i < R.pts.length - 1 && (Math.hypot(R.pts[R.i].x - this.x, R.pts[R.i].z - this.z) < 1.0 || nav.los(this.x, this.z, R.pts[R.i + 1].x, R.pts[R.i + 1].z, nav.need + 0.1))) R.i++;
      gx = R.pts[R.i].x; gz = R.pts[R.i].z;
      if (R.i === R.pts.length - 1) { gx = tx; gz = tz; }
    }
    const dx = gx - this.x, dz = gz - this.z, leg = Math.hypot(dx, dz) || 1e-6;
    let ax = dx / leg, az = dz / leg;
    if (nav && dist > 2) {                                  // and never brush a stone on the way
      const s = nav.dist(this.x, this.z), infl = nav.need + 1.4;
      if (s < infl) {
        const n = nav.grad(this.x, this.z, _g), w = clamp((infl - s) / 1.4, 0, 1.6) * 1.3;
        const side = (-n.z * ax + n.x * az) >= 0 ? 1 : -1;          // slide round it on the side we are already heading
        ax += n.x * w * 0.8 - n.z * side * w * 0.6; az += n.z * w * 0.8 + n.x * side * w * 0.6;
      }
    }
    if (this.x < TANK.x0 + 6) ax += (TANK.x0 + 6 - this.x) * 0.5; if (this.x > TANK.x1 - 6) ax -= (this.x - TANK.x1 + 6) * 0.5;
    if (this.z > TANK.z1 - 3.5) az -= (this.z - TANK.z1 + 3.5) * 0.8; if (this.z < TANK.z0 + 5) az += (TANK.z0 + 5 - this.z) * 0.5;
    const want = Math.atan2(ax, az), d = angDiff(this.th, want);
    this.turn = damp(this.turn, clamp(d * 4.5, -wmax, wmax), 9, dt);
    this.th += this.turn * dt;
    const aligned = clamp(1 - Math.abs(d) / 1.5, 0.16, 1);          // keeps walking through a turn, so it goes round in an arc
    const target = dist < stop ? 0 : vmax * aligned * clamp((dist - stop * 0.5) / 4, 0.25, 1);
    this.speed = damp(this.speed, target, target > this.speed ? 3.5 : 7, dt);
    const px = this.x, pz = this.z;
    this.advance(dt, this.speed);
    // held up by something for a while: lift off and swim over it, as they do
    if (target > 0.8 && Math.hypot(this.x - px, this.z - pz) < target * dt * 0.25) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 1.6) { this.stuck = 0; this.hop = 2.2; this.route = null; }
    return dist;
  }
  advance(dt, v) {
    const fx = Math.sin(this.th), fz = Math.cos(this.th);
    this.vx = fx * v; this.vz = fz * v; this.x += this.vx * dt; this.z += this.vz * dt;
    const nav = this.nav; if (!nav || this.inTunnel) return;
    // the body never ends up inside a rock or a stone: the middle, the head and the tail are each kept clear
    const L = this.L, hopping = this.alt > 3.2;
    for (let it = 0; it < 6; it++) {
      const k = it % 3, off = k === 1 ? 0.30 * L : k === 2 ? -0.36 * L : 0, need = k === 0 ? nav.need : 0.05 * L + 0.25;
      const px = this.x + fx * off, pz = this.z + fz * off, s = nav.dist(px, pz);
      if (s >= need || (hopping && s > -1.5)) continue;
      const n = nav.grad(px, pz, _g), push = Math.min(need - s, 1.2);
      this.x += n.x * push; this.z += n.z * push;
    }
  }
  face(dt, tx, tz, wmax = 3) {
    const d = angDiff(this.th, Math.atan2(tx - this.x, tz - this.z));
    this.turn = damp(this.turn, clamp(d * 5, -wmax, wmax), 9, dt); this.th += this.turn * dt;
    this.speed = damp(this.speed, 0, 8, dt); this.advance(dt, this.speed);
    return Math.abs(d);
  }
  moveTunnel(dt, target, v) {
    const d = target - this.s, step = clamp(d, -v * dt, v * dt);
    this.s += step; this.lat = damp(this.lat, 0, 4, dt);
    const nx = BURROW.x + BURROW.dx * this.s + BURROW.dz * this.lat, nz = BURROW.z + BURROW.dz * this.s - BURROW.dx * this.lat;
    if (dt > 0) { this.vx = (nx - this.x) / dt; this.vz = (nz - this.z) / dt; }
    this.x = nx; this.z = nz; this.speed = Math.abs(step) / Math.max(dt, 1e-4); this.turn = damp(this.turn, 0, 8, dt);
    return Math.abs(d) < 0.05;
  }

  // ---------- food ----------
  updateFood(dt, t) {
    const f = this.food, m = this.foodMesh;
    if (this.flash.userData.t < 1) {
      const u = (this.flash.userData.t += dt / 0.16);
      this.flash.scale.setScalar(0.25 + u * 0.9); this.flash.material.opacity = 0.85 * (1 - u) * (1 - u); this.flash.visible = u < 1;
    }
    if (this.chips.length) this.updateChips(dt);
    if (!f) { if (this.queue.length && (this.state === 'peek' || this.mode !== 'normal')) this.dropFood(this.queue.shift()); return; }
    if (f.held) return;
    f.t += dt;
    if (!f.landed) {
      f.y -= dt * 5.2 * (1 - Math.exp(-f.t * 3)); f.x += Math.sin(t * 2.1 + f.spin) * 0.4 * dt; f.z += Math.cos(t * 1.7 + f.spin) * 0.25 * dt;
      const g = this.ground(f.x, f.z) + 0.3;
      m.rotation.set(Math.sin(f.t * 1.3 + f.spin) * 0.7, f.t * 0.9 + f.spin, Math.sin(f.t * 0.8) * 0.5);
      if (f.y <= g) { f.y = g; f.landed = true; m.rotation.set(0, f.spin, 0); }
    }
    else if (f.crab && !f.kick) { f.x = clamp(f.x + Math.sin(f.t * 0.7 + f.spin) * 0.5 * dt, -30, 32); f.z = clamp(f.z + Math.cos(f.t * 0.45 + f.spin) * 0.3 * dt, 6, 16); f.y = this.ground(f.x, f.z) + 0.3; m.rotation.set(0, Math.sin(f.t * 0.7 + f.spin) * 0.6, 0); if (m.userData.tick) m.userData.tick(f.t, 1); }
    if (f.landed && this.mode !== 'normal' && (f.wait += dt) > 9) { this.refuse(this.mode === 'sealed' ? 'molt' : 'away'); return; }
    if (f.kick) { f.kick = Math.max(0, f.kick - dt * 6); f.x += f.kx * f.kick * dt * 14; f.z += f.kz * f.kick * dt * 14; f.y = this.ground(f.x, f.z) + 0.3 + Math.sin(f.kick * Math.PI) * 0.5; }
    m.position.set(f.x, f.y, f.z);
  }

  // ---------- decisions ----------
  think(dt, t, night) {
    const r = this.rig, p = r.p, rnd = this.rnd, f = this.food;
    this.timer -= dt; this.stateT += dt;
    const T = { spread: 0, maxi: 0.25, uro: 0, headYaw: 0, headPitch: 0, alert: 0, curl: 0, tuck: 0 };
    p.look = null; this.altT = 0;
    const outside = !this.inTunnel;
    const wantsFood = f && !f.held && (f.landed || f.y < 26) && !(f.j && !f.j.ok && !f.j.near);
    const pace = this.pace * (1 - 0.5 * this.cond.slow);

    // reactions to a tap on the glass take over for a moment
    if (this.react) {
      const R = this.react; R.t += dt; T.alert = 1;
      if (R.type === 'watch') {
        p.look = R.pt;
        if (outside && (this.state === 'pause' || this.state === 'roam')) { this.face(dt, R.pt.x, R.pt.z, 1.6); T.headPitch = -6; }
        if (R.t > R.dur) this.react = null;
        if (outside && (this.state === 'pause' || this.state === 'roam')) return T;
      } else {
        p.look = R.pt;
        if (!outside) { if (this.state === 'peek' || this.state === 'toPeek') { this.withdraw = 2.2 + rnd() * 1.5; this.go('peek'); } this.react = null; }
        else {
          T.spread = R.t < 1.5 ? 1 : 0; T.uro = 1; T.headPitch = -8;
          const d = angDiff(this.th, Math.atan2(R.pt.x - this.x, R.pt.z - this.z));
          this.turn = damp(this.turn, clamp(d * 6, -4, 4), 10, dt); this.th += this.turn * dt;
          this.speed = damp(this.speed, R.t < 0.28 ? -13 : 0, 14, dt); this.advance(dt, this.speed);
          if (R.strike && R.t > 0.7 && !R.done) { r.strike(); R.done = true; if (this.onSound) this.onSound('glass', { x: this.x }); }
          if (R.t > 2.1) { this.react = null; if (this.state === 'roam' || this.state === 'pause') { this.plan = []; this.hurry = true; this.go('goHome'); } }
          return T;
        }
      }
    }

    switch (this.state) {
      case 'peek': {
        this.th = this.out; this.withdraw -= dt;
        const want = night ? -12 : this.withdraw > 0 ? -11 : PEEK + Math.sin(t * 0.21) * 0.5 + Math.max(0, Math.sin(t * 0.083 + 1)) * 1.8;
        this.moveTunnel(dt, want, this.withdraw > 0 ? 10 : 2.2);
        T.headYaw = Math.sin(t * 0.33) * 10 + Math.sin(t * 0.13 + 2) * 8; T.headPitch = -4 + Math.sin(t * 0.27) * 3;
        if (f && !f.held && f.j && !f.j.ok && !f.j.near) {             // seen, not wanted: watch it for a moment, then ignore it
          p.look = _v.set(f.x, f.y, f.z).clone(); if ((f.wait += dt) > 3.5) this.refuse(f.j.why);
        } else if (wantsFood) {
          p.look = _v.set(f.x, f.y, f.z).clone(); T.alert = 1;
          if ((this.notice -= dt) <= 0) { if (!f.j) f.j = this.judge ? this.judge(f.kind) : { ok: true }; if (f.j.ok || f.j.near) { this.hurry = f.j.ok; this.go('emerge'); } }
        }
        else if (!night && this.timer <= 0 && this.withdraw <= 0) { if (rnd() < this.cond.shy * 0.7) this.timer = 15 + rnd() * 20; else { this.planTrip(); this.hurry = false; this.go('emerge'); } }
        else if (this.withdraw <= 0 && rnd() < dt * (0.05 + 0.2 * this.cond.shy)) this.withdraw = 0.8 + rnd() * (2 + 6 * this.cond.shy);
        break;
      }
      case 'emerge': {
        this.th = this.out;
        if (this.moveTunnel(dt, GATE, (this.hurry ? 8 : 3.2) * pace)) { this.inTunnel = false; this.go(wantsFood ? 'toFood' : 'roam'); }
        break;
      }
      case 'roam': {
        if (wantsFood) { if (!f.j) f.j = this.judge ? this.judge(f.kind) : { ok: true }; if (f.j.ok || f.j.near) { this.go('toFood'); break; } }
        if (night) { this.plan = []; this.go('goHome'); break; }
        const wp = this.plan[0];
        if (!wp) { this.go('goHome'); break; }
        const d = this.steer(dt, wp.x, wp.z, (wp.swim ? 7.5 : 2.8) * pace);
        this.altT = wp.swim && d > 7 ? wp.alt : 0;
        if (d < 1.2 || this.stateT > 40) { this.plan.shift(); this.go('pause'); this.timer = 4 + rnd() * 9; this.idle = ['look', 'groom', 'look', 'fan'][Math.floor(rnd() * 4)]; this.yawBias = (rnd() - 0.5) * 50; }
        break;
      }
      case 'pause': {
        this.speed = damp(this.speed, 0, 8, dt); this.advance(dt, this.speed); this.turn = damp(this.turn, 0, 8, dt);
        if (this.idle === 'look') { T.headYaw = this.yawBias * Math.sin(this.stateT * 0.9); T.headPitch = -7; }
        else if (this.idle === 'groom') { T.maxi = 1; T.headPitch = 4; }
        else { T.uro = 0.8; T.headPitch = -3; }
        if (wantsFood && !f.j) f.j = this.judge ? this.judge(f.kind) : { ok: true };
        if (wantsFood && (f.j.ok || f.j.near)) this.go('toFood');
        else if (f && f.j && !f.j.ok && !f.j.near && (f.wait += dt) > 3.5) this.refuse(f.j.why);
        else if (this.timer <= 0) this.go(this.plan.length && !night ? 'roam' : 'goHome');
        break;
      }
      case 'toFood': {
        if (!f || f.held) { this.go('pause'); this.timer = 1; break; }
        if (!f.j) f.j = this.judge ? this.judge(f.kind) : { ok: true };
        if (!f.j.ok && !f.j.near) { this.go('pause'); this.timer = 4; break; }
        p.look = _v.set(f.x, f.y, f.z).clone(); T.alert = 1;
        const d = Math.hypot(f.x - this.x, f.z - this.z), reach = this.head + 1.3;
        if (!f.landed && d < 14) { this.face(dt, f.x, f.z); T.headPitch = -10; break; }    // wait for it to settle
        if (d > reach) { const far = d > 16, keen = f.j && !f.j.ok ? 0.55 : 1; this.steer(dt, f.x, f.z, (far ? 10 : 5.5) * pace * keen, { stop: reach }); this.altT = far && keen === 1 ? 2.2 : 0; }
        else if (this.face(dt, f.x, f.z) < 0.12 && f.landed && this.alt < 0.3) {
          if (f.j && !f.j.ok) {                 // feel it over with the antennules, then turn away
            T.headPitch = 8; T.maxi = 0.6;
            if ((f.wait += dt) > 2.6) { this.refuse(f.j.why); this.hurry = false; this.plan = []; this.go('goHome'); }
          } else { this.struck = false; f.done = f.done || 0; this.go('strike'); }      // blows already landed on a hard shell still count
        }
        break;
      }
      case 'strike': {
        if (!f) { this.go('pause'); break; }
        p.look = _v.set(f.x, f.y, f.z).clone(); T.alert = 1; this.face(dt, f.x, f.z);
        const windup = this.stateT < 0.45;
        T.headPitch = windup ? -9 : 6; T.spread = windup ? 0.22 : 0;
        if (this.stateT > 0.5 && !this.struck) {
          this.struck = true; r.strike(); f.done++;
          const fx = Math.sin(this.th), fz = Math.cos(this.th), last = f.done >= f.hits; f.kick = last ? 1 : 0.35; f.kx = fx; f.kz = fz;
          this.flash.position.set(f.x, f.y + 0.2, f.z); this.flash.userData.t = 0; this.burst(f.x, f.y + 0.15, f.z, f.kind, last ? 7 : 2);
          if (this.onSound) this.onSound('strike', { x: f.x, hard: f.hits > 1, last });
        }
        if (this.struck && f.done < f.hits && this.stateT > 0.95) {           // hard shells take several blows
          if (Math.hypot(f.x - this.x, f.z - this.z) > this.head + 1.3) { this.go('toFood'); break; }
          this.struck = false; this.stateT = 0.2; break;
        }
        if (this.stateT > 1.0) { this.steer(dt, f.x, f.z, 3, { stop: this.head - 0.4 }); T.maxi = 1; }
        if (this.stateT > 1.7) {
          f.held = true; this.carry = true; r.head.add(this.foodMesh); this.foodMesh.position.set(0, -0.052, 0.2); this.foodMesh.rotation.set(0, 0, 0); this.foodMesh.scale.setScalar(Math.min(1, this.L / 9) / this.L);
          this.hurry = true; this.plan = []; this.go('goHome');
        }
        break;
      }
      case 'goHome': {
        if (wantsFood && !this.carry) { this.go('toFood'); break; }
        const gx = BURROW.x + BURROW.dx * GATE, gz = BURROW.z + BURROW.dz * GATE;
        const d = this.steer(dt, gx, gz, (this.hurry ? 6.5 : 3.3) * pace, { stop: 0.5 });
        if (this.carry) T.maxi = 0.8;
        if (d < 1.0 || this.stateT > 45) this.go('align');
        break;
      }
      case 'align': {
        const ix = this.x - BURROW.dx * 10, iz = this.z - BURROW.dz * 10;
        if (this.carry) T.maxi = 0.8;
        if (this.face(dt, ix, iz) < 0.1 || this.stateT > 4) {
          const rx = this.x - BURROW.x, rz = this.z - BURROW.z;
          this.s = rx * BURROW.dx + rz * BURROW.dz; this.lat = rx * BURROW.dz - rz * BURROW.dx; this.inTunnel = true; this.th = this.out + Math.PI; this.go('enter');
        }
        break;
      }
      case 'enter': {
        this.th = this.out + Math.PI; if (this.carry) T.maxi = 0.8;
        if (this.moveTunnel(dt, DEEP, this.hurry ? 6.5 : 4.2)) {
          this.visible = false; this.go('inside');
          if (this.carry) { const kind = f ? f.kind : 'shrimp'; this.carry = false; this.food = null; this.foodMesh.visible = false; this.scene.add(this.foodMesh); this.meals++; this.timer = 12 + rnd() * 8; if (this.onAte) this.onAte(kind); }
          else this.timer = 3 + rnd() * 5;
        }
        break;
      }
      case 'inside': {
        if (this.timer <= 0 && this.mode === 'normal') { this.th = this.out; this.s = HIDE_OUT; this.moveTunnel(0, HIDE_OUT, 1); this.visible = true; this.go('toPeek'); }
        break;
      }
      case 'toPeek': {
        this.th = this.out;
        if (this.moveTunnel(dt, PEEK, 2.4)) { this.go('peek'); this.timer = (night ? 30 : 10) + rnd() * 18; }
        break;
      }
    }
    return T;
  }

  // ---------- body placement ----------
  place(dt, t) {
    const L = this.L, fx = Math.sin(this.th), fz = Math.cos(this.th);
    // lift off and settle with a little ease rather than a jerk
    this.altV = damp(this.altV || 0, clamp((this.altT - this.alt) * (this.altT > this.alt ? 2.2 : 3.0), -4.5, 3.6), 6, dt);
    this.alt = Math.max(0, this.alt + this.altV * dt); if (this.alt === 0 && this.altV < 0) this.altV = 0;
    const hF = sandHeight(this.x + fx * 0.3 * L, this.z + fz * 0.3 * L), hB = sandHeight(this.x - fx * 0.42 * L, this.z - fz * 0.42 * L), hM = sandHeight(this.x, this.z);
    // step up over pebbles rather than wade through them
    let over = 0;
    if (this.nav && !this.inTunnel) for (const o of [0.3, 0.14, -0.04, -0.22, -0.4]) over = Math.max(over, this.nav.lift(this.x + fx * o * L, this.z + fz * o * L));
    this.lift = damp(this.lift, over, over > this.lift ? 9 : 5, dt);
    const base = Math.max(hM, (hF + hB) / 2) + this.lift;
    const swim = smoothstep(0.2, 1.2, this.alt);
    const slope = Math.atan2(hF - hB, 0.72 * L) * (1 - swim) + swim * 0.07;
    this.pitch = damp(this.pitch, slope, 6, dt); this.roll = damp(this.roll, -this.turn * 0.09 * swim, 5, dt);
    const bob = swim * Math.sin(t * 2.3) * 0.25 + (1 - swim) * Math.sin(t * 9) * 0.02 * clamp(Math.abs(this.speed), 0, 3);
    this.rig.root.position.set(this.x, base + CLEAR * L + this.alt + bob, this.z);
    this.rig.root.rotation.set(-this.pitch, this.th, this.roll, 'YXZ');
    this.rig.root.visible = this.visible;
  }

  update(dt, t, ctx = {}) {
    const p = this.rig.p;
    this.clock = t; this.cam = ctx.camera || this.cam; this.view = ctx.view || this.view;
    const night = ctx.light !== undefined && ctx.light < 0.35;
    this.updateFood(dt, t);
    const T = this.think(dt, t, night) || {};
    if (this.hop > 0) { this.hop -= dt; if (!this.inTunnel) this.altT = Math.max(this.altT, 3.8); }
    const swim = smoothstep(0.2, 1.2, this.alt), sp = Math.abs(this.speed);
    p.mode = swim > 0.3 ? 'swim' : 'walk'; p.vx = this.vx; p.vz = this.vz;
    p.spread = damp(p.spread, T.spread || 0, 12, dt); p.maxi = damp(p.maxi, T.maxi ?? 0.25, 5, dt);
    p.uro = damp(p.uro, Math.max(T.uro || 0, swim * 0.7), 5, dt); p.headYaw = damp(p.headYaw, T.headYaw || 0, 3, dt); p.headPitch = damp(p.headPitch, T.headPitch || 0, 4, dt);
    p.alert = damp(p.alert, T.alert || 0, 3, dt); p.curl = damp(p.curl, T.curl || 0, 4, dt);
    p.bend = damp(p.bend, clamp(-this.turn * 0.55, -1, 1), 8, dt);
    p.pleoAmp = damp(p.pleoAmp, lerp(0.2 + clamp(sp * 0.05, 0, 0.25), 1, swim), 5, dt);
    p.pleoRate = damp(p.pleoRate, lerp(1.2 + sp * 0.15, 4.6, swim), 4, dt);
    p.tuck = damp(p.tuck, this.inTunnel ? 0.5 : 0, 4, dt);
    this.place(dt, t);
    if (this.visible) this.rig.update(dt, t);
  }
}
