// Sound. The water, the blows and the care sounds are short recordings (assets/sounds.js); every one of them can also be made here,
// and is, when the recordings don't arrive. The panel's bells are always made here.
// Water is a sum of single bubbles. Each rings at a pitch set by its size and climbs a little as it nears the surface
// (after K. van den Doel, "Physically based models for liquid sounds", 2005). The blows are clicks with the short ring of what was hit.
// Browsers only let sound start from a touch or a key, so nothing plays before the first one.
const KEY = 'mantis-tank-sound', LEVELS = [0, 0.32, 0.62, 1], TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rng = (seed) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---------- making the samples (plain arrays; nothing here touches the browser's audio) ----------
/** one bubble of pitch f0 at t0 seconds. rise: how far the pitch climbs while it rings. wrap: carry on from the start past the end (loops) */
function bubble(L, R, sr, t0, f0, amp, rise, pan = 0, wrap = false) {
  const d = 0.043 * f0 + 0.0014 * Math.pow(f0, 1.5), n = Math.min(Math.ceil(sr * 6.2 / d), sr >> 1), len = L.length, mono = R === L;
  const k = Math.exp(-d / sr), gl = mono ? amp : amp * Math.cos((pan + 1) * Math.PI / 4) * 1.414, gr = amp * Math.sin((pan + 1) * Math.PI / 4) * 1.414;
  const att = Math.max(2, Math.min(n, Math.ceil(sr * 0.0007))), i0 = Math.floor(t0 * sr); let e = 1, ph = 0, w = TAU * f0 / sr; const dw = w * rise * d / sr;
  for (let i = 0; i < n; i++) {
    const v = Math.sin(ph) * e * (i < att ? i / att : 1); ph += w; w += dw; e *= k;
    let j = i0 + i; if (j >= len) { if (!wrap) break; j %= len; }
    L[j] += v * gl; if (!mono) R[j] += v * gr;
  }
}
/** a ringing tone that dies away: f Hz, decay d per second, from t0. glide: Hz per second up (or down) while it rings */
function ping(x, sr, t0, f, d, amp, glide = 0) {
  const n = Math.min(x.length - Math.floor(t0 * sr), Math.ceil(sr * 6.5 / d)), i0 = Math.floor(t0 * sr), k = Math.exp(-d / sr), att = Math.max(2, Math.ceil(sr * 0.0003));
  let e = amp, ph = 0, w = TAU * f / sr; const dw = TAU * glide / sr / sr, lo = TAU * 20 / sr;
  for (let i = 0; i < n; i++) { x[i0 + i] += Math.sin(ph) * e * (i < att ? i / att : 1); ph += w; w = Math.max(lo, w + dw); e *= k; }
}
/** a single smooth pulse, ms long: the click of a blow */
function click(x, sr, t0, ms, amp) { const n = Math.max(3, Math.round(sr * ms / 1000)), i0 = Math.floor(t0 * sr); for (let i = 0; i < n && i0 + i < x.length; i++) { const s = Math.sin(Math.PI * i / n); x[i0 + i] += amp * s * s * (i < n / 2 ? 1 : -0.6); } }
const white = (n, r) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r() * 2 - 1; return x; };
/** two-pole filter in place. type 'lp' | 'hp' | 'bp'. loop: run round once first, so that a loop joins without a click */
function filt(x, sr, type, f, q = 0.707, loop = false) {
  const w = TAU * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al, a1 = -2 * c / a0, a2 = (1 - al) / a0;
  let b0, b1, b2; if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; } else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; } else { b0 = al; b1 = 0; b2 = -al; }
  b0 /= a0; b1 /= a0; b2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  if (loop) for (let i = 0; i < x.length; i++) { const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; }
  for (let i = 0; i < x.length; i++) { const xi = x[i], y = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = xi; y2 = y1; y1 = y; x[i] = y; }
  return x;
}
const add = (x, y, g = 1, at = 0) => { for (let i = 0; i < y.length && at + i < x.length; i++) x[at + i] += y[i] * g; return x; };
const shape = (x, fn, sr) => { for (let i = 0; i < x.length; i++) x[i] *= fn(i / sr); return x; };
const peak = (x) => { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); return m; };
const level2 = (xs, to) => { const m = Math.max(...xs.map(peak)) || 1; for (const x of xs) for (let i = 0; i < x.length; i++) x[i] *= to / m; return xs; };
const rmsTo = (xs, to) => { let s = 0, n = 0; for (const x of xs) { for (let i = 0; i < x.length; i++) s += x[i] * x[i]; n += x.length; } const k = to / (Math.sqrt(s / n) || 1); for (const x of xs) for (let i = 0; i < x.length; i++) x[i] *= k; return xs; };
const fadeOut = (x, sr, ms) => { const n = Math.min(x.length, Math.round(sr * ms / 1000)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; };

// the filter's return falling into the tank: a steady patter of small bubbles that thickens and thins
function trickle(sr) {
  const T = 7.3, n = Math.round(sr * T), L = new Float32Array(n), R = new Float32Array(n), r = rng(11);
  for (let t = 0; t < T;) {
    const u = t / T, lump = 0.6 + 0.4 * Math.sin(TAU * u * 3 + 1) * Math.sin(TAU * u * 7 + 2);          // whole turns over the loop, so it joins
    t += -Math.log(1 - r() * 0.999) / (110 + 260 * lump);
    const f0 = 1500 * Math.pow(5.5, Math.pow(r(), 1.15));                                               // 1.5 to 8 kHz, more of the lower ones
    bubble(L, R, sr, t, f0, 0.05 * Math.pow(1500 / f0, 0.55) * (0.45 + 0.55 * r()), 0.05 + r() * 0.2, (r() - 0.5) * 1.1 - 0.15, true);
  }
  for (let t = 0.2; t < T; t += 0.22 + r() * 0.5) bubble(L, R, sr, t, 700 + r() * 700, 0.05 + r() * 0.06, 0.25 + r() * 0.3, -0.5 + r() * 0.6, true);       // a plink now and then
  const r2 = rng(12), hl = filt(white(n, r2), sr, 'bp', 3400, 0.7, true), hr = filt(white(n, r2), sr, 'bp', 3900, 0.7, true);
  add(L, hl, 0.02); add(R, hr, 0.02);
  for (const x of [L, R]) filt(x, sr, 'lp', 6500, 0.707, true);                                          // heard through glass, not at the water
  return rmsTo([L, R], 0.065);
}
// bigger bubbles that come in little runs, as from an intake or a pocket of air letting go
function blub(sr) {
  const T = 11.1, n = Math.round(sr * T), L = new Float32Array(n), R = new Float32Array(n), r = rng(23);
  for (let t = 0.4; t < T - 0.3; t += 1.1 + r() * 2.1) {
    const k = 2 + Math.floor(r() * 5), pan = -0.7 + r() * 0.9, base = 330 + r() * 300; let u = t;
    for (let i = 0; i < k; i++) { bubble(L, R, sr, u, base * (0.8 + r() * 0.7), (0.1 + r() * 0.12) * (1 - 0.1 * i), 0.3 + r() * 0.4, pan + (r() - 0.5) * 0.2, true); u += 0.05 + r() * 0.11; }
  }
  for (let t = 0; t < T; t += 0.35 + r() * 0.9) bubble(L, R, sr, t, 700 + r() * 900, 0.03 + r() * 0.04, 0.2 + r() * 0.3, (r() - 0.5) * 1.4, true);
  for (const x of [L, R]) filt(x, sr, 'lp', 4200, 0.707, true);
  return level2([L, R], 0.2);          // sparse and soft: set by its loudest bubble, not its average
}
// the room the tank stands in and the pump behind it: a low breath of noise, with the faintest mains hum under it
function hum(sr) {
  const T = 5.9, n = Math.round(sr * T), r = rng(31), x = white(n, r);
  filt(x, sr, 'lp', 260, 0.6, true); filt(x, sr, 'hp', 45, 0.7, true); rmsTo([x], 0.02);
  const f1 = Math.round(60 * T) / T, f2 = Math.round(120 * T) / T;
  for (let i = 0; i < n; i++) x[i] += 0.005 * Math.sin(TAU * f1 * i / sr) + 0.004 * Math.sin(TAU * f2 * i / sr + 1);
  return [x];
}
// the smasher landing on a shell: the blow, the bubble it tears in the water snapping shut half a millisecond later, the shell's short ring
function strike(sr, seed, hard = 1) {
  const n = Math.round(sr * 0.2), x = new Float32Array(n), r = rng(seed), v = () => 0.88 + r() * 0.24;
  click(x, sr, 0.001, 0.22, 0.9); click(x, sr, 0.00155 + r() * 0.0003, 0.18, 1.0);
  ping(x, sr, 0.001, 3300 * v(), 520, 0.5 * hard); ping(x, sr, 0.001, 5100 * v(), 760, 0.34 * hard); ping(x, sr, 0.001, 1850 * v(), 330, 0.42);
  ping(x, sr, 0.001, 640 * v(), 210, 0.3); ping(x, sr, 0.001, 290 * v(), 150, 0.16);                      // the water and the glass round it
  const nb = shape(filt(white(Math.round(sr * 0.02), r), sr, 'hp', 1800), (t) => Math.exp(-t * 700), sr); add(x, nb, 0.45, Math.round(sr * 0.001));
  for (let i = 0; i < 3; i++) bubble(x, x, sr, 0.006 + r() * 0.03, 1700 + r() * 2600, 0.05 + r() * 0.05, 0.1);
  filt(x, sr, 'lp', 7500);
  return fadeOut(level2([x], 0.92)[0], sr, 12);
}
// the last blow: the shell gives way in a run of small snaps
function crack(sr, seed) {
  const n = Math.round(sr * 0.42), x = new Float32Array(n), r = rng(seed);
  add(x, strike(sr, seed + 50), 1);
  for (let i = 0, t = 0.012; i < 13 && t < 0.3; i++) { const g = 0.6 * Math.exp(-t * 9) * (0.4 + r()); click(x, sr, t, 0.15, g); ping(x, sr, t, 2100 + r() * 4200, 900 + r() * 1300, g * 0.7); t += 0.006 + r() * r() * 0.07; }
  const cr = shape(filt(white(Math.round(sr * 0.28), r), sr, 'bp', 2600, 0.8), (t) => Math.min(1, t * 260) * Math.exp(-t * 16) * (0.6 + 0.4 * Math.sin(t * 190)), sr); add(x, cr, 0.5, Math.round(sr * 0.004));
  for (let i = 0; i < 4; i++) bubble(x, x, sr, 0.05 + r() * 0.2, 1300 + r() * 2000, 0.05 + r() * 0.04, 0.15);
  filt(x, sr, 'lp', 7500);
  return fadeOut(level2([x], 0.95)[0], sr, 20);
}
// a blow on the front pane: the pane rings
function glass(sr, seed) {
  const n = Math.round(sr * 0.4), x = new Float32Array(n), r = rng(seed), v = () => 0.97 + r() * 0.06;
  click(x, sr, 0.001, 0.25, 1); click(x, sr, 0.0016, 0.2, 0.8);
  [[1870, 95, 0.5], [2950, 130, 0.45], [4380, 170, 0.34], [5650, 230, 0.24], [7300, 300, 0.14], [930, 110, 0.3]].forEach(([f, d, a]) => ping(x, sr, 0.001, f * v(), d, a));
  ping(x, sr, 0.001, 165, 70, 0.45); ping(x, sr, 0.001, 330, 110, 0.25);
  const nb = shape(filt(white(Math.round(sr * 0.012), r), sr, 'hp', 2500), (t) => Math.exp(-t * 900), sr); add(x, nb, 0.4, Math.round(sr * 0.001));
  return fadeOut(level2([x], 0.95)[0], sr, 30);
}
// food dropped in: the water closes over it with one fat bubble, and a few small ones follow
function plop(sr, seed) {
  const n = Math.round(sr * 0.6), x = new Float32Array(n), r = rng(seed);
  ping(x, sr, 0.004, 300 + r() * 60, 30, 0.9, 3200 + r() * 800);
  const sp = shape(filt(white(Math.round(sr * 0.12), r), sr, 'bp', 2900, 0.7), (t) => Math.min(1, t * 300) * Math.exp(-t * 38), sr); add(x, sp, 0.3);
  for (let i = 0; i < 6; i++) bubble(x, x, sr, 0.07 + r() * 0.36, 650 + r() * 1700, 0.08 + r() * 0.14, 0.2 + r() * 0.4);
  filt(x, sr, 'lp', 6500);
  return fadeOut(level2([x], 0.9)[0], sr, 30);
}
// the cleaning siphon: a gurgle of water and air going up the tube
function siphon(sr) {
  const T = 2.7, n = Math.round(sr * T), x = new Float32Array(n), r = rng(61), env = (t) => Math.min(1, t / 0.25) * Math.min(1, (T - t) / 0.5);
  for (let t = 0.05; t < T - 0.2;) { t += -Math.log(1 - r() * 0.999) / 60; bubble(x, x, sr, t, 420 + 1300 * r() * r(), (0.05 + r() * 0.12) * env(t), 0.2 + r() * 0.5); }
  const s = white(n, r); filt(s, sr, 'bp', 700, 1.6); shape(s, (t) => env(t) * (0.6 + 0.4 * Math.sin(t * 61 + 3 * Math.sin(t * 9))), sr); add(x, s, 0.5);
  filt(x, sr, 'lp', 5000);
  return level2([x], 0.7)[0];
}
// new water poured in
function pour(sr) {
  const T = 3.4, n = Math.round(sr * T), x = new Float32Array(n), r = rng(71), env = (t) => Math.min(1, t / 0.35) * Math.min(1, (T - t) / 0.9);
  for (let t = 0.02; t < T - 0.15;) { t += -Math.log(1 - r() * 0.999) / 230; const f0 = 520 * Math.pow(9, r()); bubble(x, x, sr, t, f0, 0.06 * Math.pow(1200 / f0, 0.8) * (0.3 + r()) * env(t), 0.1 + r() * 0.4); }
  const s = white(n, r); filt(s, sr, 'hp', 1600); shape(s, env, sr); add(x, s, 0.02);
  filt(x, sr, 'lp', 6500);
  return level2([x], 0.75)[0];
}
// the glass wiped: three strokes of a pad that sticks and slips
function scrub(sr) {
  const T = 1.5, n = Math.round(sr * T), x = new Float32Array(n), r = rng(81);
  for (let k = 0; k < 3; k++) {
    const m = Math.round(sr * 0.36), s = white(m, r), lo = white(m, r); filt(s, sr, 'bp', 1500 + k * 260, 4.5); filt(lo, sr, 'bp', 330, 1.2);
    const env = (t) => Math.pow(Math.sin(Math.PI * t / 0.36), 2) * (0.55 + 0.45 * Math.sin(t * (88 + k * 9))); shape(s, env, sr); shape(lo, env, sr);
    add(x, s, 1, Math.round(sr * (0.03 + k * 0.47))); add(x, lo, 0.9, Math.round(sr * (0.03 + k * 0.47)));
  }
  return level2([x], 0.5)[0];
}
// a decoration set down: a dull knock and the hiss of sand
function thud(sr) {
  const n = Math.round(sr * 0.3), x = new Float32Array(n), r = rng(91);
  ping(x, sr, 0.002, 120, 36, 0.9, -350);
  const s = shape(filt(white(Math.round(sr * 0.2), r), sr, 'lp', 2600), (t) => Math.min(1, t * 200) * Math.exp(-t * 22), sr); add(x, s, 0.35);
  return fadeOut(level2([x], 0.7)[0], sr, 20);
}
// the panel's own small sounds: soft bells, nothing sharp
function bells(sr, notes, d, len) {
  const x = new Float32Array(Math.round(sr * len));
  for (const [t, f, a] of notes) { ping(x, sr, t, f, d, a); ping(x, sr, t, f * 2.01, d * 1.6, a * 0.22); ping(x, sr, t, f * 3.02, d * 2.4, a * 0.07); }
  return fadeOut(level2([x], 0.5)[0], sr, 40);
}

// the loops (each a list of channels) and the single sounds (each a list of takes, one picked at random when it plays)
const LOOPS = { trickle, blub, hum };
const SHOTS = {
  strike: (sr) => [101, 102, 103, 104].map((s) => strike(sr, s)), crack: (sr) => [201, 202, 203].map((s) => crack(sr, s)), glass: (sr) => [301, 302].map((s) => glass(sr, s)),
  plop: (sr) => [401, 402, 403].map((s) => plop(sr, s)), siphon: (sr) => [siphon(sr)], pour: (sr) => [pour(sr)], scrub: (sr) => [scrub(sr)], thud: (sr) => [thud(sr)],
  coin: (sr) => [bells(sr, [[0, 1568, 0.8], [0.09, 2093, 0.9]], 8, 0.8)], bonus: (sr) => [bells(sr, [[0, 1047, 0.7], [0.09, 1319, 0.7], [0.18, 1568, 0.75], [0.27, 2093, 0.9]], 6, 1.3)],
  right: (sr) => [bells(sr, [[0, 1319, 0.8]], 15, 0.35)], wrong: (sr) => [bells(sr, [[0, 233, 0.9], [0.13, 196, 0.9]], 13, 0.5)], buy: (sr) => [bells(sr, [[0, 1760, 0.8]], 16, 0.3)],
};
/** every sound as plain samples at sample rate sr, for checking them without a browser */
export function synth(sr) { const out = { loops: {}, shots: {} }; for (const k in LOOPS) out.loops[k] = LOOPS[k](sr); for (const k in SHOTS) out.shots[k] = SHOTS[k](sr); return out; }
// how loud each sits in the mix
const MIX = { strike: 0.8, crack: 0.9, glass: 1, plop: 0.75, siphon: 0.6, pour: 0.55, scrub: 0.5, thud: 0.55, coin: 0.5, bonus: 0.55, right: 0.4, wrong: 0.4, buy: 0.4 };
const BELLS = ['coin', 'bonus', 'right', 'wrong', 'buy'];          // the panel's own sounds are always made here
// a recorded crack or knock is the thing giving way; the blow itself is laid under it
const UNDER = { crack: ['strike', 0.9], glass: ['strike', 0.55] };

// ---------- the recorded sounds (assets/sounds.js), fetched once and used in place of the made ones when they arrive ----------
let pack = null, packWait = null;
function fetchPack() { if (!packWait) packWait = import('../assets/sounds.js').then((m) => (pack = m.default), () => null); return packWait; }

// ---------- playing ----------
let ac = null, master = null, built = false, building = false, level = 2, lastOn = 2, bufs = {}, rec = {}, beds = {}, scene = { flow: 1, air: false }, watchers = [];
try { const v = localStorage.getItem(KEY); if (v !== null && /^[0-3]$/.test(v)) level = +v; } catch (_) { /* private mode: the choice just isn't kept */ }
if (level) lastOn = level;

function context() {
  if (ac) return ac;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!AC) return null;
  try { ac = new AC({ latencyHint: 'interactive' }); } catch (_) { try { ac = new AC(); } catch (e) { return null; } }
  master = ac.createGain(); master.gain.value = 0;
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
  master.connect(comp); comp.connect(ac.destination);
  return ac;
}
function decode(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Promise((res, rej) => { const p = ac.decodeAudioData(u.buffer, res, rej); if (p && p.catch) p.catch(rej); });          // older Safari only knows the callbacks
}
// where a decoded sound really begins: MP3 decoders leave a short silence in front, which would make a blow land late
function lead(b) {
  const x = b.getChannelData(0); let pk = 0; for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i]));
  let i = 0; while (i < x.length && Math.abs(x[i]) < pk * 0.03) i++;
  return Math.max(0, i / b.sampleRate - 0.002);
}
async function build() {
  const sr = ac.sampleRate, turn = () => new Promise((r) => setTimeout(r, 0));          // one sound per turn of the event loop, so that the picture doesn't stall
  const keep = (chans) => { const b = ac.createBuffer(chans.length, chans[0].length, sr); chans.forEach((c, i) => b.getChannelData(i).set(c)); return { b, at: 0, loop: null }; };
  const make = async (k) => { try { bufs[k] = SHOTS[k](sr).map((x) => keep([x])); } catch (e) { console.error('sound', e); } await turn(); };
  for (const k of BELLS) await make(k);
  let got = null;
  try { got = await Promise.race([fetchPack(), new Promise((r) => setTimeout(() => r(null), 8000))]); } catch (_) { got = null; }
  if (got) for (const k in got) {
    try { const list = []; for (const it of got[k]) { const b = await decode(it.d); list.push({ b, at: it.loop ? 0 : lead(b), loop: it.loop || null }); } bufs[k] = list; rec[k] = true; } catch (_) { /* made below instead */ }
  }
  for (const k in SHOTS) if (!bufs[k]) await make(k);
  if (!(rec.water && rec.bubbles)) for (const k in LOOPS) { try { bufs[k] = [keep(LOOPS[k](sr))]; } catch (e) { console.error('sound', e); } await turn(); }
  built = true; building = false; startBeds();
}
function startBeds() {
  // flow: the filter's water. air: bubbles. hum: the room (only with the made set; a recording has its own)
  const set = rec.water && rec.bubbles ? [['flow', 'water', 1.1], ['air', 'bubbles', 0.6]] : [['flow', 'trickle', 0.9], ['air', 'blub', 0.75], ['hum', 'hum', 0.8]];
  for (const [role, name, gain] of set) {
    const it = bufs[name] && bufs[name][0]; if (!it) continue;
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = it.b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(master);
    // a recorded loop repeats only its middle; the file carries a little of the far end on each side, so the join holds wherever the decoder put the start
    if (it.loop) { s.loopStart = it.loop[0]; s.loopEnd = it.loop[1]; s.start(0, it.loop[0]); } else s.start();
    beds[role] = { g, gain };
  }
  setScene(scene, 0.01);
  master.gain.cancelScheduledValues(ac.currentTime); master.gain.setValueAtTime(0, ac.currentTime); master.gain.linearRampToValueAtTime(LEVELS[level], ac.currentTime + 1.6);          // the water comes up gently
}
/** flow: 1 while the pump runs, 0 in a power cut. air: the battery bubbler is fitted (it comes on when the power goes) */
function setScene(o, tc = 0.8) {
  scene = { ...scene, ...o }; if (!built) return;
  const t = ac.currentTime, f = scene.flow, to = (bed, k) => { if (bed) bed.g.gain.setTargetAtTime(bed.gain * k, t, tc); };
  to(beds.flow, f); to(beds.hum, 0.25 + 0.75 * f); to(beds.air, f ? 1 : scene.air ? 1.5 : 0);
}
/** call from any touch or key: starts the sound if it is wanted and not yet running */
function unlock() {
  if (!level) return;
  if (!context()) return;
  if (ac.state !== 'running' && !(typeof document !== 'undefined' && document.hidden)) { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); }
  if (!built && !building) { building = true; build(); }
}
/** name: one of MIX. o: { gain, pan (-1 left .. 1 right), rate, lp (Hz: muffle), delay (s) } */
function play(name, o = {}) {
  if (!level || !built || !ac || ac.state !== 'running') return;
  const list = bufs[name]; if (!list || !list.length) return;
  if (rec[name] && UNDER[name]) play(UNDER[name][0], { ...o, gain: (o.gain === undefined ? 1 : o.gain) * UNDER[name][1] });
  const it = list[Math.floor(Math.random() * list.length)], s = ac.createBufferSource(); s.buffer = it.b;
  s.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.vary === undefined ? 0.07 : o.vary));
  let node = s;
  if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; node.connect(f); node = f; }
  const g = ac.createGain(); g.gain.value = (MIX[name] || 0.5) * (o.gain === undefined ? 1 : o.gain); node.connect(g); node = g;
  if (o.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); node.connect(p); node = p; }
  node.connect(master); s.start(ac.currentTime + (o.delay || 0), it.at);
}
/** 0 off, 1 quiet, 2 normal, 3 loud. Call from a touch or a key when turning it on. */
function setLevel(n) {
  level = clamp(Math.round(n), 0, 3); if (level) lastOn = level;
  try { localStorage.setItem(KEY, String(level)); } catch (_) { /* not kept */ }
  if (level) { unlock(); if (ac && built) master.gain.setTargetAtTime(LEVELS[level], ac.currentTime, 0.08); }
  else if (ac) { master.gain.setTargetAtTime(0, ac.currentTime, 0.05); setTimeout(() => { if (!level && ac.state === 'running') ac.suspend(); }, 400); }
  for (const w of watchers) w(level);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (!ac) return;
  if (document.hidden) { if (ac.state === 'running') ac.suspend(); } else if (level) { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); }
});

export const audio = {
  unlock, play, setLevel, setScene,
  /** fetch the recorded sounds ahead of the first touch, when sound is wanted */
  preload() { if (level) fetchPack(); },
  get level() { return level; },
  toggle() { setLevel(level ? 0 : lastOn); return level; },
  watch(fn) { watchers.push(fn); },
  get state() { return { level, built, running: !!ac && ac.state === 'running', rate: ac ? ac.sampleRate : 0, flow: scene.flow, air: scene.air, recorded: Object.keys(rec) }; },
};
