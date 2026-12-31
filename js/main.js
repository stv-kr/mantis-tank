import * as THREE from '../lib/three.module.min.js';
import { TANK, BURROW, sandHeight } from './layout.js';
import { clamp, lerp, damp, smoothstep } from './util.js';
import { buildTank, patchFog } from './tank.js';
import { Post } from './post.js';
import * as G from './game.js';
import * as store from './store.js';
import { World } from './world.js';
import { initUI } from './ui.js';
import * as gfx from './gfx.js';
import { DecorSet, makeDecor, disposeDecor, whyNot, footprint as decorFoot, decorTime } from './decor.js';
import { audio } from './audio.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const GAME = !TEST || params.has('game');          // look-dev tools run without the care game
const canvas = document.getElementById('view');
const loadEl = document.getElementById('loading'), barEl = document.getElementById('bar');

patchFog();
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false }); }
catch (e) { loadEl.querySelector('p').textContent = '이 브라우저에서는 3D 화면(WebGL2)을 켤 수 없어요.\n' + (e && e.message || ''); throw e; }
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = TEST;       // the game redraws the shadow map only as often as its casters move (see frame)
renderer.shadowMap.needsUpdate = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

// ---------- picture quality ----------
// The scene is drawn at the screen's real pixel density where the device keeps up. 'auto' steps down when frames get
// slow and climbs back when there is room; 'max' always draws every pixel; 'save' draws one per CSS pixel.
const coarse = matchMedia('(pointer: coarse)').matches;
const small = Math.min(screen.width, screen.height) < 600;
const DPR = devicePixelRatio || 1;
const Q = { pref: TEST ? 'test' : (store.getPref('quality') || 'auto'), top: 1, dpr: 1, out: 1, msaa: 4, rad: 1.5, taps: coarse ? 30 : 44, level: 0, dofK: 1 };
function qualityTop(pref, w, h) {
  if (pref === 'test') return +params.get('dpr') || 1;
  let d = pref === 'max' ? Math.min(Math.max(DPR, 1.5), 3) : pref === 'save' ? Math.min(DPR, 1) : Math.min(DPR, small ? 2.5 : 2);
  const budget = pref === 'max' ? 10e6 : 6.5e6;           // pixels; very large screens stay within what a GPU can fill
  return Math.max(Math.min(1, d), Math.min(d, Math.sqrt(budget / Math.max(1, w * h))));
}
const SHARP = TEST && params.has('sharp') ? +params.get('sharp') : 0.55;         // how firmly an enlarged picture is sharpened (0 to 1): above this, rock and sand start to look processed
const LENS = TEST && params.has('lens') ? +params.get('lens') : 0.55;            // how strongly a close view blurs what is out of focus (1: a macro lens wide open)
// steps taken, in order, when the device cannot keep up
// (k: share of the density the scene is drawn at. The canvas keeps its size and the picture is enlarged onto it, except
// on the last step, which gives that up too.)
const LADDER = [{ k: 1, taps: 1, msaa: 4 }, { k: 1, taps: 0.6, msaa: 4 }, { k: 0.85, taps: 0.6, msaa: 4 }, { k: 0.72, taps: 0.6, msaa: 4 }, { k: 0.72, taps: 0.5, msaa: 2 }, { k: 0.6, taps: 0.5, msaa: 2, grow: false }];
function applyQuality() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  const L = LADDER[Q.pref === 'auto' ? Q.level : 0];
  const f = gfx.fit(w, h, qualityTop(Q.pref, w, h), L.msaa, Q.pref);          // what this device's memory allows
  Q.top = f.dpr;
  Q.dpr = Math.max(Math.min(1, Q.top), Q.top * L.k); Q.dofK = L.taps; Q.msaa = f.msaa;
  // the canvas: as dense as the screen asks, when the scene can be enlarged onto it
  if (Q.pref === 'test' && params.has('msaa')) Q.msaa = +params.get('msaa');
  Q.out = Q.pref === 'test' ? Math.max(Q.dpr, +params.get('out') || 0) : L.grow === false || Q.pref === 'save' ? Q.dpr : Math.max(Q.dpr, Math.min(f.out, Q.dpr * gfx.UPMAX));
}
function setQuality(pref) { Q.pref = pref; Q.level = 0; store.setPref('quality', pref); resize(); }

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 8, 700);
const post = new Post(renderer, { msaa: 4 });
const pace = { ms: 33, want: 30 };       // measured time between drawn frames, and the rate asked for
gfx.attach({ renderer, post, canvas, state: () => ({ dpr: Q.dpr, msaa: Q.msaa, pref: Q.pref, level: Q.level, fps: 1000 / pace.ms, want: pace.want }) });
let frameNo = 0, probeAt = 3;             // frames drawn, and the frame on which the drawing is next checked
// ---------- how often to draw ----------
// Left running, the tank is drawn 30 times a second: half the work, and the heat, of drawing at every screen refresh.
// While the person moves the view it is drawn 60 times a second so that the motion follows the finger.
let touchedAt = -1e9, stirAt = -1e9, shadowN = 0, mspeed = 0;
const mlast = new THREE.Vector3();
const touched = () => { touchedAt = performance.now(); };
['pointerdown', 'wheel', 'keydown'].forEach((ev) => addEventListener(ev, touched, { passive: true, capture: true }));
addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') touched(); }, { passive: true, capture: true });
function fpsWant(now) {
  if (Q.pref === 'max') return 60;
  const easing = (view.lift > 0 && view.lift < 0.998) || !!placing || Math.abs(view.th - view.h) > view.h * 0.004 || (!view.follow && Math.abs(view.tcx - view.cx) + Math.abs(view.tcy - view.cy) > view.h * 0.004);
  if (Q.pref !== 'save' && (now - touchedAt < 2500 || easing)) return 60;
  if (lightLevel < 0.15 && lightTarget < 0.5 && mantis && !mantis.visible) return 15;          // lights out and the animal asleep in its burrow
  return 30;
}

// ---------- view state ----------
let decorSet = null, placing = null;          // the decorations in the tank, and the one being set down
const view = { cx: 0, cy: 21, h: 44, tcx: 0, tcy: 21, th: 44, parX: 0, parY: 0, follow: false, focus: 120, W: 1, H: 1, aspect: 1, hCover: 44, hMax: 60, lift: 0, pitch: 0.15 };
const H_MIN = 5.5;
function camDist(h) { const s = clamp(Math.log(h / H_MIN) / Math.log(110 / H_MIN), 0, 1); return lerp(34, 165, s); }
function limits() {
  view.hCover = Math.min(45.5, (TANK.W + 1) / view.aspect);
  view.hMax = clamp(Math.max(view.hCover, Math.min(112, 86 / view.aspect), 54), H_MIN, 112);
}
function clampView() {
  view.th = clamp(view.th, H_MIN, view.hMax);
  const hw = view.th * view.aspect / 2, hh = view.th / 2, m = 3;
  const x0 = TANK.x0 - m + hw, x1 = TANK.x1 + m - hw;
  view.tcx = x0 > x1 ? 0 : clamp(view.tcx, x0, x1);
  const y0 = (placing ? Math.min(-m + hh, 4) : -m + hh), y1 = 46 + m - hh;          // while a piece is being set down the view looks at the floor
  view.tcy = y0 > y1 ? 22 : clamp(view.tcy, y0, y1);
}
function resize() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  view.W = w; view.H = h; view.aspect = w / h;
  applyQuality();
  renderer.setPixelRatio(Q.out); renderer.setSize(w, h, false);
  post.msaa = Q.msaa; post.setSize(w * Q.dpr, h * Q.dpr, w * Q.out, h * Q.out);
  probeAt = Math.min(probeAt, frameNo + 3);
  camera.aspect = view.aspect;
  const first = view.hMax === 60 && !view._init;
  limits();
  if (first) {            // open on the lower part of the tank, where the animal lives
    view.th = view.h = Math.min(view.hCover, Math.max(26, 44 / view.aspect));
    view.tcy = view.cy = view.th / 2 - 1.5; view.tcx = view.cx = -3; view._init = true;
  }
  clampView();
}

function applyCamera(dt, t) {
  view.h = damp(view.h, view.th, 9, dt); view.cx = damp(view.cx, view.tcx, 9, dt); view.cy = damp(view.cy, view.tcy, 9, dt);
  const d = camDist(view.h);
  camera.fov = 2 * Math.atan(view.h / 2 / d) * 180 / Math.PI;
  const sway = 0.12 * (d / 100);
  const px = view.parX * d * 0.05 + Math.sin(t * 0.21) * sway, py = view.parY * d * 0.035 + Math.sin(t * 0.17 + 1.3) * sway * 0.6;
  const zs = clamp(Math.log(view.h / H_MIN) / Math.log(110 / H_MIN), 0, 1);
  // setting a decoration down: the camera rises so that the whole floor lies open, front to back
  view.lift = damp(view.lift, placing ? 1 : 0, 7, dt); if (view.lift < 0.002) view.lift = 0;
  const pitch = lerp(lerp(0.21, 0.11, zs) * (1 - smoothstep(16, 36, view.cy)), 0.5, view.lift);
  view.pitch = pitch; camera.position.set(view.cx + px, view.cy + py + d * pitch, d);
  camera.lookAt(view.cx, view.cy, 0);
  camera.updateProjectionMatrix();
}

let tank = null, mantis = null, lightLevel = 1, lightTarget = 1;
let simTime = 0, forceFocus = false;
const proj = new THREE.Vector3();

function frame(dt) {
  simTime += dt; decorTime.value = simTime;
  lightLevel = damp(lightLevel, lightTarget, 1.2, dt);
  tank.setLight(lightLevel);
  if (mantis) mantis.update(dt, simTime, { camera, view, light: lightLevel });
  if (world) world.update(dt, simTime, lightLevel);
  if (view.follow && mantis) { view.tcx = mantis.pos.x; view.tcy = mantis.pos.y + Math.min(1, 0.045 * view.th) - view.pitch * mantis.pos.z; clampView(); }          // an animal nearer the glass than the middle shows lower
  if (placing) placeTick(dt);
  applyCamera(dt, simTime);
  tank.update(simTime);
  tank.setParticleScale(view.H * Q.dpr / (2 * Math.tan(camera.fov * Math.PI / 360)));
  if (!renderer.shadowMap.autoUpdate) {
    // the shadow map is half of all the triangles drawn, and most of what casts into it never moves
    if (mantis && dt > 0) { mspeed = lerp(mspeed, mantis.pos.distanceTo(mlast) / dt, 0.3); mlast.copy(mantis.pos); }
    const out = mantis && mantis.visible;
    // every frame when the animal is quick or filling the view, where a late shadow would show; every other frame
    // when it ambles; a few times a second when only slow things are left
    const every = out ? (mspeed > 5 || view.h < 14 ? 1 : 2) : performance.now() - stirAt < 12000 ? 2 : 8;
    if (++shadowN >= every) { shadowN = 0; renderer.shadowMap.needsUpdate = true; }
  }
  // focus on the animal when it is in frame, otherwise on whatever sits mid-screen
  let hint = -1, fu = 0.5, fv = 0.5;
  if (placing) hint = camera.position.distanceTo(placing.g.position);
  else if (mantis && mantis.visible) {
    proj.copy(mantis.focusPoint).project(camera);
    if (Math.abs(proj.x) < 1.0 && Math.abs(proj.y) < 1.0) { hint = camera.position.distanceTo(mantis.focusPoint); fu = proj.x * 0.5 + 0.5; fv = proj.y * 0.5 + 0.5; }
  }
  const resH = view.H * Q.dpr;
  // a whole-tank view is sharp front to back; the blur grows as the view closes in, the way a macro lens behaves
  const wide = 1 - 0.7 * smoothstep(16, 38, view.h);
  const maxBlur = resH * clamp(0.10 / view.h, 0.0, 0.013) * wide * LENS;
  post.render(scene, camera, {
    focusHint: hint, focusU: fu, focusV: fv, focusK: forceFocus ? 1 : 1 - Math.exp(-5 * dt), aperture: resH * clamp(0.24 / view.h, 0.003, 0.04) * wide * LENS, maxBlur,
    rad: Math.max(Q.rad, maxBlur * maxBlur / (2 * Q.taps * Q.dofK)),          // keeps the number of blur samples bounded at any resolution
    time: simTime, exposure: 1.0, bloom: 0.5, bloomThreshold: 1.1, sharp: SHARP,
  });
}

// ---------- input ----------
function worldAt(px, py, h = view.h, cx = view.cx, cy = view.cy) {
  const nx = (px / view.W) * 2 - 1, ny = 1 - (py / view.H) * 2;
  return { x: cx + nx * h * view.aspect / 2, y: cy + ny * h / 2, nx, ny };
}
function zoomAt(px, py, factor) {
  const w = worldAt(px, py, view.th, view.tcx, view.tcy);
  view.th = clamp(view.th * factor, H_MIN, view.hMax);
  view.tcx = w.x - w.nx * view.th * view.aspect / 2; view.tcy = w.y - w.ny * view.th / 2;
  clampView();
}
const pointers = new Map(); let pinch = null, moved = 0, lastTap = 0;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; pinch = null; if (placing && pointers.size === 1) placeDrag(e); });
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) { if (e.pointerType === 'mouse') { view.parX = (e.clientX / view.W) * 2 - 1; view.parY = 1 - (e.clientY / view.H) * 2; } return; }
  const p = pointers.get(e.pointerId); const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1 && placing) { moved += Math.abs(dx) + Math.abs(dy); placeDrag(e); }
  else if (pointers.size === 1) {
    moved += Math.abs(dx) + Math.abs(dy);
    const k = view.th / view.H; view.tcx -= dx * k; view.tcy += dy * k; if (moved > 6) view.follow = false, syncUI(); clampView();
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (pinch) { zoomAt(mx, my, pinch.d / d); const k = view.th / view.H; view.tcx -= (mx - pinch.mx) * k; view.tcy += (my - pinch.my) * k; clampView(); }
    pinch = { d, mx, my }; moved = 99; view.follow = false; syncUI();
  }
});
const up = (e) => {
  if (pointers.size === 1 && moved < 6 && !placing) {
    const now = performance.now();
    if (now - lastTap < 320) { if (view.th > view.hCover * 0.55) zoomAt(e.clientX, e.clientY, 14 / view.th); else { view.th = view.hCover; clampView(); } lastTap = 0; }
    else { lastTap = now; const w = worldAt(e.clientX, e.clientY); if (mantis) mantis.onTap(w.x, w.y); }
  }
  pointers.delete(e.pointerId); pinch = null;
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0016))); }, { passive: false });
addEventListener('resize', resize);

// ---------- setting a decoration on the sand ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
/** where the line of sight through a point of the screen meets the sand */
function sandAt(px, py) {
  ndc.set((px / view.W) * 2 - 1, 1 - (py / view.H) * 2); ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction, under = (t) => o.y + d.y * t < sandHeight(o.x + d.x * t, o.z + d.z * t);
  let t1 = 0;
  for (let t = 4; t < 400; t += 2) if (under(t)) { t1 = t; break; }
  if (!t1) return null;
  let t0 = t1 - 2;
  for (let i = 0; i < 12; i++) { const m = (t0 + t1) / 2; if (under(m)) t1 = m; else t0 = m; }
  return { x: o.x + d.x * t1, z: o.z + d.z * t1 };
}
const placeBar = () => document.getElementById('placebar');
// the strip in front of the burrow that has to stay clear, drawn on the sand while a piece is being set down
let laneMark = null;
function showLane(on) {
  if (!laneMark && on) {
    const A0 = -3, A1 = 8.5 + 3.5, HALF = 3.4, g = new THREE.PlaneGeometry(HALF * 2, A1 - A0, 6, 12), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const lat = p.getX(i), along = p.getY(i) + (A0 + A1) / 2, x = BURROW.x + BURROW.dx * along + BURROW.dz * lat, z = BURROW.z + BURROW.dz * along - BURROW.dx * lat;
      p.setXYZ(i, x, sandHeight(x, z) + 0.25, z);
    }
    laneMark = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff7a5c, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    tank.decorRoot.add(laneMark);
  }
  if (laneMark) laneMark.visible = on;
}
/** id: what to set down. n: the piece already in the tank that is being moved, 0 for one from the box. */
function placeStart(id, n = 0) {
  if (!S || !decorSet || !G.DECOR[id]) return;
  placeEnd(false); ui.hide();          // the panel first: closing it gives the view its full size back
  const cur = n ? G.decorOf(S).put.find((p) => p.n === n) : null, g = cur ? decorSet.items.get(n) : makeDecor(id, tank);
  if (!g) return;
  if (!cur) tank.decorRoot.add(g);
  const back = { th: view.th, tcx: view.tcx, tcy: view.tcy };
  placing = { id, n, g, x: 0, z: 0, r: cur ? cur.r : 0, why: '', disc: [], back, px: -1, py: 0, touch: false };
  // wide enough to show the floor from glass to glass where the screen allows, never so wide that the floor is a thin strip
  view.th = Math.max(view.hCover, Math.min(78 / view.aspect, view.hMax, 0.09 * view.H)); view.tcy = 4 + 0.09 * view.th; clampView();
  const at = cur || freeSpot(id, clamp(view.tcx, TANK.x0 + 12, TANK.x1 - 12), 7);
  for (const c of decorFoot(id, 0, 0, 0)) {          // the ground it will take, green where it may stand
    const m = new THREE.Mesh(new THREE.CircleGeometry(c[2], 28), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; tank.decorRoot.add(m); placing.disc.push(m);
  }
  placeBar().hidden = false; document.body.classList.add('placing'); view.follow = false; syncUI(); showLane(true);
  placeMove(at.x, at.z);
}
function placeMove(x, z) {
  const P = placing; if (!P) return;
  P.x = clamp(x, TANK.x0 + 2, TANK.x1 - 2); P.z = clamp(z, TANK.z0 + 2, TANK.z1 - 2);
  P.why = whyNot(P.id, P.x, P.z, P.r, { list: G.decorOf(S).put, skip: P.n || -1, nav: tank.nav, mantis });
  P.g.position.set(P.x, sandHeight(P.x, P.z), P.z); P.g.rotation.y = P.r;
  decorFoot(P.id, P.x, P.z, P.r).forEach((c, i) => { const m = P.disc[i]; m.position.set(c[0], sandHeight(c[0], c[1]) + 0.3, c[1]); m.material.color.set(P.why ? 0xff5a48 : 0x58e08a); });
  placeBar().querySelector('span').textContent = P.why || `${G.DECOR[P.id].name}: 화면을 끌어 자리를 정하세요`;
  document.getElementById('placeOk').disabled = !!P.why;
  stirAt = touchedAt = performance.now();
}
/** the nearest spot to (x0, z0) where the piece may stand, so that it starts out green */
function freeSpot(id, x0, z0) {
  const o = { list: G.decorOf(S).put, nav: tank.nav, mantis };
  for (let r = 0; r <= 36; r += 3) for (let k = 0; k < (r ? 12 : 1); k++) {
    const a = k * Math.PI / 6 + r, x = clamp(x0 + Math.cos(a) * r, TANK.x0 + 3, TANK.x1 - 3), z = clamp(z0 + Math.sin(a) * r * 0.6, TANK.z0 + 3, TANK.z1 - 3);
    if (!whyNot(id, x, z, 0, o)) return { x, z };
  }
  return { x: x0, z: z0 };
}
// a finger would cover the piece: it rides a little above the touch
function placeDrag(e) { const P = placing; P.px = e.clientX; P.py = e.clientY; P.touch = e.pointerType === 'touch'; const p = sandAt(P.px, P.py - (P.touch ? 44 : 0)); if (p) placeMove(p.x, p.z); }
/** holding the piece at the side of the screen slides the view that way */
function placeTick(dt) {
  const P = placing; if (pointers.size !== 1 || P.px < 0) return;
  const e = 0.13 * view.W, v = P.px < e ? -(1 - P.px / e) : P.px > view.W - e ? 1 - (view.W - P.px) / e : 0;
  if (!v) return;
  const was = view.tcx; view.tcx += v * view.th * view.aspect * 0.7 * dt; clampView();
  if (view.tcx !== was) { const p = sandAt(P.px, P.py - (P.touch ? 44 : 0)); if (p) placeMove(p.x, p.z); }
}
function placeEnd(ok) {
  const P = placing; if (!P) return;
  placing = null; placeBar().hidden = true; document.body.classList.remove('placing'); showLane(false);
  view.th = P.back.th; view.tcx = P.back.tcx; view.tcy = P.back.tcy; clampView();
  for (const m of P.disc) { tank.decorRoot.remove(m); m.geometry.dispose(); m.material.dispose(); }
  if (!P.n) { tank.decorRoot.remove(P.g); disposeDecor(P.g); }
  if (ok && !P.why && S) {
    if (P.n) G.moveDecor(S, P.n, P.x, P.z, P.r); else G.putDecor(S, P.id, P.x, P.z, P.r, gnow());
    view.tcx = P.x; clampView();          // back in the usual view, with the piece in sight
    changed(); sfx('thud', { x: P.x }); ui.toast(P.n ? '장식을 옮겼어요.' : `${G.josa(G.DECOR[P.id].name, '을', '를')} 놓았어요.`, 'good');
  } else { applyState(); if (S) ui.show('decor'); }          // a piece that was being moved goes back to where it stood
  ui.render();
}

function syncUI() { const f = document.getElementById('btnFollow'); if (f) f.setAttribute('aria-pressed', view.follow ? 'true' : 'false'); }
function bindUI() {
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
  on('btnFollow', () => { view.follow = !view.follow; if (view.follow && view.th > 30) view.th = 24; syncUI(); });
  on('btnIn', () => zoomAt(view.W / 2, view.H / 2, 0.7));
  on('placeTurn', () => { if (placing) { placing.r = (placing.r + Math.PI / 6) % (Math.PI * 2); placeMove(placing.x, placing.z); } });
  on('placeOk', () => placeEnd(true));
  on('placeNo', () => placeEnd(false));
  on('btnOut', () => zoomAt(view.W / 2, view.H / 2, 1 / 0.7));
  on('btnLight', () => { if (S) return lampToggle(); lightTarget = lightTarget > 0.5 ? 0 : 1; document.getElementById('btnLight').setAttribute('aria-pressed', lightTarget > 0.5 ? 'true' : 'false'); });
  const snd = document.getElementById('btnSound'), sndShow = (lv) => { if (snd) { snd.setAttribute('aria-pressed', lv ? 'true' : 'false'); snd.classList.toggle('off', !lv); } };
  on('btnSound', () => audio.toggle()); audio.watch(sndShow); sndShow(audio.level);
  // browsers only start sound from a touch, a click or a key
  ['pointerup', 'touchend', 'click', 'keydown'].forEach((ev) => addEventListener(ev, audio.unlock, { capture: true, passive: true }));
  on('btnFull', () => { const el = document.documentElement; try { (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen()).catch(() => {}); } catch (_) {} });
  let hideT = 0; const ui = document.getElementById('ui');
  const wake = () => { ui.classList.remove('idle'); clearTimeout(hideT); hideT = setTimeout(() => ui.classList.add('idle'), 6000); };
  ['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach((ev) => addEventListener(ev, wake, { passive: true })); wake();
}

// ---------- care game: state, saving, and its links to the animal and the tank ----------
let S = null, world = null, ui = null, clockSkew = 0, lastTick = 0, lastLocal = 0, lastCloud = 0, cloudDue = Infinity, lastPane = 0, loadedStamp = 0, wasReset = false;
const gnow = () => Date.now() + clockSkew;
// sound: where a thing is across the picture sets which side it is heard from, and a closer view brings it nearer
function sfx(name, o = {}) {
  const p = { ...o }; if (o.x !== undefined) { p.pan = clamp((o.x - view.cx) / (view.h * view.aspect * 0.5), -1, 1) * 0.6; p.gain = (o.gain === undefined ? 1 : o.gain) * clamp(Math.sqrt(44 / view.h), 0.75, 1.25); }
  audio.play(name, p);
}
function applyState() { if (!S) return; audio.setScene({ flow: S.ev && S.ev.power ? 0 : 1, air: !!(S.gear && S.gear.air) }); if (world) world.sync(S, gnow()); if (decorSet) decorSet.sync(G.decorOf(S).put, () => { if (mantis) mantis.route = null; }); lightTarget = G.lampOn(S, gnow()) ? 1 : 0; }
function saveNow(cloud) {
  if (!S || TEST) return;
  S.saved = gnow(); store.saveLocal(S); lastLocal = performance.now();
  if (cloud) { store.saveCloud(S); lastCloud = performance.now(); cloudDue = Infinity; }
}
function changed() { stirAt = performance.now(); applyState(); saveNow(false); cloudDue = Math.min(cloudDue, performance.now() + 4000); }
function lampToggle() {
  if (!S) return;
  if (S.gear.timer) { ui.toast('조명은 타이머가 맡고 있어요.'); return; }
  G.setLamp(S, !S.w.lamp); changed(); ui.render();
}
function takePend(kind) { const a = S.pend || []; const i = a.findIndex((p) => p.kind === kind); return i >= 0 ? a.splice(i, 1)[0] : null; }
function sayNew(n0, last0) {            // show a note the simulation has just written
  const l = S.log[S.log.length - 1]; if (l && (S.log.length !== n0 || l !== last0)) ui.toast(l.m, l.k === 'bad' || l.k === 'warn' ? l.k : '');
}
function feed(kind, vita) {
  if (!S || !mantis) return false;
  if (mantis.food && mantis.queue && mantis.queue.length >= 2) { ui.toast('먼저 넣은 먹이부터 지켜봐 주세요.'); return false; }
  if (!G.useFood(S, kind)) return false;
  if (vita) S.inv.vita--;
  (S.pend || (S.pend = [])).push({ kind, vita: !!vita });
  stirAt = performance.now(); mantis.dropFood(kind); if (view.th < 20) { view.th = Math.min(view.hCover, 30); clampView(); }
  return true;
}
function hookMantis() {
  if (!mantis) return;
  mantis.judge = (kind) => (S ? G.judgeFood(S, kind) : { ok: true });
  mantis.onAte = (kind) => { if (!S) return; const n0 = S.log.length, l0 = S.log[n0 - 1], p = takePend(kind); G.ate(S, kind, gnow(), { vita: !!(p && p.vita) }); sayNew(n0, l0); changed(); ui.render(); };
  mantis.onRefused = (kind, why, x, z) => {
    if (!S) return; const n0 = S.log.length, l0 = S.log[n0 - 1]; takePend(kind); G.refused(S, kind, why, gnow());
    const w = S.waste[S.waste.length - 1]; if (w && w.k === 'food') { w.x = +x.toFixed(1); w.z = +z.toFixed(1); }
    sayNew(n0, l0); changed(); ui.render();
  };
  mantis.onStartle = (k) => { if (S) G.disturb(S, k); };
  // soft food gives under the blow; a shell answers with a crack, loudest when it breaks
  mantis.onSound = (name, o) => { if (name !== 'strike') sfx(name, o); else if (!o.hard) sfx('strike', { x: o.x, gain: 0.4, lp: 1700 }); else sfx(o.last ? 'crack' : 'strike', { x: o.x }); };
}
function adopt(s) {
  S = s; if (!S.pend) S.pend = [];
  for (const p of S.pend) { S.inv[p.kind] = (S.inv[p.kind] || 0) + 1; if (p.vita) S.inv.vita = (S.inv.vita || 0) + 1; }      // food that was still sinking when the page closed
  S.pend = [];
  const t = gnow(), gap = t - S.t, notes = G.advance(S, t), mend = G.mendStreak(S, t);
  if (world) world.clear();
  applyState(); ui.render();
  // days that the count of days in a row had left out were put back: say so (on the card too, which stays until it is closed),
  // and keep it: the save is not written until something changes
  if (mend) notes.push(...mend.notes);
  if (gap > 30 * 60000 && notes.length) ui.away(notes, gap);
  if (mend) { ui.toast(`구구단 연속 기록을 바로잡았어요. 지금 ${mend.days}일 연속이에요.` + (mend.coins ? ` 못 받은 보상 ${mend.coins}코인도 드렸어요.` : ''), 'good'); saveNow(false); }
}
// The keeper goes over to another tank, or sets a new one up: what was still sinking goes back in the box, the picture dips to dark,
// and the animal, the floor and the water of the other tank are laid out.
function retank(change, say) {
  if (!S) return;
  const go = () => {
    placeEnd(false);
    for (const p of S.pend || []) { S.inv[p.kind] = (S.inv[p.kind] || 0) + 1; if (p.vita) S.inv.vita = (S.inv.vita || 0) + 1; }
    S.pend = [];
    if (change()) { if (mantis && mantis.rehome) mantis.rehome(); if (world) world.clear(); applyState(); saveNow(true); if (say) ui.toast(say(), 'good'); }
    ui.render(); document.body.classList.remove('swap');
  };
  if (TEST) { go(); return; }
  document.body.classList.add('swap'); setTimeout(go, 300);
}
function gameTick() {
  if (!S) return;
  const t = gnow(), gap = t - S.t, notes = G.advance(S, t);
  applyState();
  if (notes.length) { if (gap > 30 * 60000) ui.away(notes, gap); else notes.slice(-2).forEach((l) => ui.toast((l.tank ? `${l.who}의 수조: ` : '') + l.m, l.k === 'bad' || l.k === 'warn' || l.k === 'good' ? l.k : '')); ui.render(); lastPane = performance.now(); }
  else if (performance.now() - lastPane > 20000) { ui.refresh(); lastPane = performance.now(); }
  else ui.refresh.hud();
  const p = performance.now();
  if (p - lastLocal > 15000) saveNow(false);
  if (p > cloudDue || p - lastCloud > 300000) saveNow(true);
}
const ctx = {
  get S() { return S; }, now: gnow, changed, feed, lampToggle,
  get quality() { return Q.pref; }, setQuality, fragile: store.saveIsFragile(),
  sfx, get sound() { return audio.level; }, setSound(n) { audio.setLevel(n); },
  gfx: { tier: gfx.TIER, why: gfx.WHY, showDiag: gfx.showDiag, reset: gfx.resetTier },
  placeDecor(id) { placeStart(id, 0); },
  moveDecor(n) { const p = S && G.decorOf(S).put.find((q) => q.n === n); if (p) placeStart(p.id, n); },
  takeDecor(n) { if (S && G.takeDecor(S, n, gnow())) { changed(); ui.render(); return true; } return false; },
  addTank(o) { retank(() => G.addTank(S, gnow(), o), () => `${G.josa(S.name || '갯가재', '이', '가')} 새 수조에 들어왔어요. 왼쪽 위 버튼으로 두 수조를 오갈 수 있어요.`); },
  switchTank(id) { retank(() => G.switchTank(S, id), () => `${S.name || G.SPECIES[S.species].name}의 수조예요.`); },
  newGame(o) { S = G.newGame({ now: gnow(), ...o }); S.pend = []; if (mantis && mantis.rehome) mantis.rehome(); if (world) world.clear(); applyState(); saveNow(true); ui.render(); ui.toast(`${G.josa(S.name || '갯가재', '이', '가')} 수조에 들어왔어요. 굴에서 나올 때까지 기다려 보세요.`, 'good'); },
  reset() { placeEnd(false); if (decorSet) decorSet.sync([]); wasReset = true; S = null; store.clearLocal(); ui.hide(); ui.render(); if (mantis) mantis.setMode('normal'); tank.setDoor(false); ui.welcome(); },
};
async function startGame() {
  ui = initUI(ctx);
  if (mantis) { world = new World(scene, tank, mantis); world.onSound = (name, o) => sfx(name, { ...o, delay: 0.5 }); hookMantis(); }
  decorSet = new DecorSet(tank);
  if (TEST) { adopt(G.newGame({ now: gnow(), speed: 2, name: '테스트' })); return; }
  store.hotWatch(() => S);
  addEventListener('visibilitychange', () => { if (document.hidden) saveNow(true); });
  addEventListener('pagehide', () => saveNow(true));
  const ok = (d) => d && d.v === 1 && d.a && d.w;
  const first = (await store.hotData()) || store.loadLocal();
  const cloud = store.loadCloud().then((c) => (ok(c) ? c : null), () => null);
  if (ok(first)) { loadedStamp = first.saved || 0; adopt(first); }
  // the account copy may answer late; take it when it is the newer one, or when nothing was found on this device
  cloud.then((c) => { if (!c || wasReset) return; if (!S || !loadedStamp || (c.saved || 0) > loadedStamp + 1000) { document.getElementById('modal').hidden = true; loadedStamp = c.saved || 1; adopt(c); ui.toast('저장해 둔 수조를 불러왔어요.'); } });
  if (!S) { if (store.cloudOn) await Promise.race([cloud, new Promise((r) => setTimeout(r, 6000))]); if (!S) ui.welcome(); }
}

// ---------- boot ----------
async function boot() {
  resize();
  tank = await buildTank(scene, renderer, (f) => { barEl.style.width = Math.round(f * 100) + '%'; });
  if (!params.has('nomantis')) {
    try {
      const { createMantis } = await import('./mantis.js');
      mantis = await createMantis(scene, tank, GAME ? 6 : 13.5);
    } catch (err) { console.error('mantis failed', err); }
  }
  tank.setLight(1); tank.update(0);
  renderer.render(scene, camera);     // warm up shadow map before the reflection capture
  tank.refreshCube();
  bindUI();
  loadEl.classList.add('gone');
  if (TEST) {
    loadEl.remove(); if (!params.has('ui')) { document.getElementById('ui').style.display = 'none'; document.getElementById('hud').style.display = 'none'; }
    if (GAME) { await startGame(); audio.preload(); window.__game = { G, audio, get S() { return S; }, set S(v) { adopt(v); }, get ui() { return ui; }, get world() { return world; }, tick: gameTick, skip(ms) { clockSkew += ms; gameTick(); }, changed, ctx, get decorSet() { return decorSet; }, place: { start: placeStart, move: placeMove, end: placeEnd, sandAt, whyNot, get now() { return placing; } } }; }
    window.__api = { view, camera, scene, tank, renderer, THREE, get mantis() { return mantis; }, clampView,
      step(dt, n = 1) { for (let i = 0; i < n; i++) { simTime += dt; if (mantis) mantis.update(dt, simTime, { camera, view, light: lightLevel }); } },
      draw(dt = 0.016) { view.h = view.th; view.cx = view.tcx; view.cy = view.tcy; frame(dt); },
      light(l) { lightLevel = lightTarget = l; },
      settle() { view.h = view.th; view.cx = view.tcx; view.cy = view.tcy; forceFocus = true; frame(0); frame(0); frame(0); forceFocus = false; },
      raw(pos, tgt, fov = 30) { camera.position.set(...pos); camera.up.set(0, 1, 0); if (Math.abs(pos[0] - tgt[0]) + Math.abs(pos[2] - tgt[2]) < 0.01) camera.up.set(0, 0, -1); camera.lookAt(...tgt); camera.fov = fov; camera.updateProjectionMatrix();
        const d = scene.fog.density; scene.fog.density = 0; tank.update(simTime);
        post.render(scene, camera, { focusHint: 100, focusU: 0.5, focusV: 0.5, focusK: 1, aperture: 0, maxBlur: 0, rad: 2, time: simTime, exposure: 1, bloom: 0.3, bloomThreshold: 1.1 });
        scene.fog.density = d; camera.up.set(0, 1, 0); } };
    frame(0.016);
    window.__ready = true;
    return;
  }
  startGame().then(() => { audio.preload(); if (gfx.TIER > 0 && ui) ui.toast('이 기기에 맞춰 가벼운 화질로 그리고 있어요.'); }).catch((e) => console.error('game failed', e));
  const probes = [45, 150, 600];
  let last = performance.now(), ft = 16, slowT = 0, fastT = 0, lastUp = -1e9, holdUntil = 0, hold = 60000; const t0 = last;
  let wantWas = 30;
  const loop = (now) => {
    if (now - lastTick > 2000) { lastTick = now; try { gameTick(); } catch (e) { console.error(e); } }
    const want = fpsWant(now);
    if (now - last < 1000 / want - 4) { requestAnimationFrame(loop); return; }          // not this refresh: at 30 a second, every other one
    const raw = (now - last) / 1000, dt = Math.min(0.07, raw); last = now;
    if (want !== wantWas) { wantWas = want; ft = 1000 / want; slowT = 0; fastT = 0; }
    pace.want = want; if (raw < 1) pace.ms = lerp(pace.ms, raw * 1000, 0.1);
    // 'auto' picture quality: step down when frames stay slow, try a step back up after a calm spell. Judged at the
    // resting rate only, so that a burst of finger movement does not change the sharpness.
    if (raw < 2 && Q.pref === 'auto' && want === 30 && now - t0 > 4000) {          // not while the scene is still warming up, nor after the tab was away
      ft = lerp(ft, Math.min(raw * 1000, 200), 0.06); slowT = ft > 46 ? slowT + Math.min(raw, 0.25) : 0; fastT = ft < 37.5 ? fastT + raw : 0;
      if (slowT > 2.5 && Q.level < LADDER.length - 1) {
        if (now - lastUp < 20000) { holdUntil = now + hold; hold = Math.min(hold * 2, 600000); }     // the step up did not hold: wait longer before the next try
        Q.level++; slowT = 0; fastT = 0; ft = 36; resize();
      } else if (fastT > 10 && Q.level > 0 && now > holdUntil) { Q.level--; fastT = 0; slowT = 0; lastUp = now; resize(); }
    }
    frame(dt);
    if (++frameNo >= probeAt) { probeAt = probes.find((n) => n > frameNo) || Infinity; gfx.probe(lightLevel); }
    if (now - t0 > 8000) gfx.settled();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
boot().catch((e) => { console.error(e); loadEl.querySelector('p').textContent = '불러오지 못했습니다. 새로 고침해 주세요.\n' + String(e && e.message || e).slice(0, 200); });
