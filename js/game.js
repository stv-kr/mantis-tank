// The care simulation: hunger, water chemistry, moulting, events, coins. No DOM and no three.js, so it can be
// fast-forwarded in a test. Times are real milliseconds; rates are per real hour unless noted.
export const HOUR = 3600000, DAY = 24 * HOUR;

export const FOODS = {
  shrimp: { name: '냉동 새우살', price: 1, qty: 6, fill: 0.42, frozen: true, mess: 1.0, note: '기본 먹이예요. 탈피 직후에도 먹어요.' },
  clam: { name: '조갯살', price: 1, qty: 6, fill: 0.40, frozen: true, smell: 0.25, mess: 1.8, note: '냄새가 강해 입맛 없을 때 좋지만 물이 빨리 탁해져요.' },
  squid: { name: '오징어 다리', price: 1, qty: 6, fill: 0.42, frozen: true, mess: 1.0, note: '쫄깃한 먹이예요. 작살형이 특히 좋아해요.' },
  fish: { name: '생선살', price: 1, qty: 6, fill: 0.40, frozen: true, poor: true, mess: 1.3, note: '많이 주면 영양이 한쪽으로 치우쳐요.' },
  snail: { name: '산 달팽이', price: 1, qty: 4, fill: 0.45, hard: true, hits: 4, fun: 0.45, mess: 0.3, note: '망치로 껍데기를 깨서 먹어요. 껍데기가 남아요.' },
  crab: { name: '작은 게', price: 2, qty: 4, fill: 0.60, hard: true, hits: 3, fun: 0.6, risk: 0.04, mess: 0.4, note: '가장 좋아해요. 드물게 반격으로 다쳐요.' },
  bajirak: { name: '바지락', price: 1, qty: 4, fill: 0.45, hard: true, hits: 7, fun: 0.7, mess: 0.3, note: '깨는 데 오래 걸려서 심심함을 풀어 줘요.' },
};
export const SUPPLIES = {
  vita: { name: '영양제', price: 2, qty: 10, note: '먹이에 묻혀 줘요. 껍질병 예방과 탈피에 도움이 돼요.' },
  salt: { name: '해수염', price: 1, qty: 2, note: '물갈이 2회분이에요.' },
  test: { name: '수질 검사 시약', price: 1, qty: 5, note: '5회분이에요.' },
  carbon: { name: '활성탄', price: 1, qty: 1, note: '물에 섞인 독성과 냄새를 없애요.' },
};
export const GEAR = {
  tube: { name: '추가 은신관', price: 2, note: '어두운 굴이 하나 더 생겨 마음이 편해지고 탈피가 안정돼요.' },
  lid: { name: '유리 뚜껑', price: 2, note: '물이 절반만 증발해요.' },
  red: { name: '붉은 관찰등', price: 3, note: '밤에 불을 켜도 갯가재가 쉬는 데 방해되지 않아요.' },
  air: { name: '건전지 기포기', price: 3, note: '정전이 되면 저절로 켜져요.' },
  fan: { name: '냉각팬', price: 4, note: '더운 날에도 수온을 지켜 줘요.' },
  heater2: { name: '예비 히터', price: 4, note: '히터가 고장 나면 바로 바꿔요.' },
  timer: { name: '조명 타이머', price: 5, note: '아침 9시에 불을 켜고 밤 9시에 꺼요.' },
  pump: { name: '수류 펌프', price: 6, note: '물이 잘 돌아 껍질병이 줄어요.' },
  shield: { name: '아크릴 보호판', price: 8, note: '유리를 쳐도 깨지지 않아요.' },
  ato: { name: '자동 물 보충기', price: 10, note: '증발한 만큼 물을 채워 염도가 유지돼요.' },
  skimmer: { name: '단백질 스키머', price: 12, note: '물이 더 천천히 더러워져요.' },
  uv: { name: 'UV 살균기', price: 15, note: '병에 덜 걸려요.' },
};
// ---------- decorations (their models are in decor.js) ----------
export const DECOR_MAX = 8;               // pieces in the tank at once: each adds to what is drawn every frame
// r: radius of the ground it takes (cm). h: how tall it stands, for the animal's route finding. foot: circles
// [x, z, r] in the piece's own frame when one circle is a poor fit.
export const DECOR = {
  acro: { name: '가지산호', kind: 'coral', price: 4, r: 4.6, h: 8, note: '끝이 연보랏빛인 나뭇가지 모양 산호예요.' },
  brain: { name: '뇌산호', kind: 'coral', price: 3, r: 4.4, h: 4, note: '골짜기가 초록빛으로 빛나는 둥근 산호예요.' },
  mush: { name: '버섯산호 바위', kind: 'coral', price: 3, r: 3.8, h: 4, note: '붉고 푸른 버섯산호가 붙은 돌이에요. 튼튼해서 갯가재 수조에 잘 맞아요.' },
  leather: { name: '가죽산호', kind: 'coral', price: 4, r: 3.9, h: 6, note: '버섯 모양 갓에 가는 촉수가 물결에 흔들려요.' },
  fan: { name: '부채산호', kind: 'coral', price: 5, r: 2.2, h: 12, foot: [[-3.2, 0, 2.0], [0, 0, 2.2], [3.2, 0, 2.0]], note: '물결에 천천히 흔들리는 보랏빛 부채예요.' },
  caulerpa: { name: '초록 해초', kind: 'algae', price: 2, r: 2.0, h: 7, foot: [[-2.3, 0, 1.9], [0, 0, 2.0], [2.3, 0, 1.9]], algae: 1, note: '잎이 넓은 해초예요. 물속 질산염을 조금씩 빨아들여요.' },
  redalg: { name: '붉은 해초', kind: 'algae', price: 2, r: 3.2, h: 6, algae: 1, note: '덤불처럼 자라는 붉은 해초예요. 질산염을 조금씩 빨아들여요.' },
  conch: { name: '소라 껍데기', kind: 'shell', price: 2, r: 3.9, h: 3, note: '뿔이 달린 큰 소라 껍데기예요.' },
  scallop: { name: '가리비 껍데기', kind: 'shell', price: 1, r: 2.4, h: 1.1, note: '부챗살 무늬 껍데기예요. 다 큰 갯가재는 밟고 넘어가요.' },
  turban: { name: '고둥 껍데기', kind: 'shell', price: 1, r: 2.8, h: 4, note: '끝이 닳아 하얗게 된 소용돌이 껍데기예요.' },
  rockS: { name: '작은 바위', kind: 'rock', price: 2, r: 4.1, h: 5, note: '석회조류가 덮인 작은 바위예요.' },
  rockL: { name: '큰 바위', kind: 'rock', price: 4, r: 6.6, h: 8, note: '자리를 넓게 차지하는 큰 바위예요.' },
};
export const DECOR_KINDS = [['coral', '산호'], ['algae', '해초'], ['shell', '조개껍데기'], ['rock', '바위']];

/** the circles a piece covers on the sand at (x, z), turned by rot: [[x, z, r], ...] */
export function footprint(id, x, z, rot) {
  const d = DECOR[id], c = Math.cos(rot), s = Math.sin(rot);
  return (d.foot || [[0, 0, d.r]]).map(([fx, fz, r]) => [x + fx * c + fz * s, z - fx * s + fz * c, r]);
}

export const SPECIES = {
  // start, max: body length in cm when it arrives and when full grown. span: the cm over which the moults slow from a juvenile's to a grown one's (10 unless given). pace: how long a grown one's moult takes beside the peacock's. shut: it walls up its doorway for the night.
  peacock: { name: '공작갯가재', latin: 'Odontodactylus scyllarus', start: 6, max: 18, unlock: 0, note: '망치형. 낮에 활발하고 색이 화려해요.' },
  wennerae: { name: '웬네라이', latin: 'Neogonodactylus wennerae', max: 8, unlock: 0, soon: true, note: '망치형. 바위 구멍을 집으로 써요.' },
  smithii: { name: '보라점갯가재', latin: 'Gonodactylus smithii', start: 4, max: 9, span: 5, pace: 0.6, unlock: 0, shut: true, note: '망치형. 짙은 초록 몸에 마디마다 붉은 줄, 앞다리 안쪽에 보라색 점이 있어요. 해가 지면 굴 입구를 막아요.' },
  ciliata: { name: '무지개갯가재', latin: 'Pseudosquilla ciliata', max: 10, unlock: 7, soon: true, note: '작살형. 탈피 뒤 색이 바뀌기도 해요.' },
  maculata: { name: '얼룩말갯가재', latin: 'Lysiosquillina maculata', max: 40, unlock: 20, soon: true, note: '작살형. 깊은 모래굴에서 매복해요.' },
  oratoria: { name: '우리 바다 갯가재', latin: 'Oratosquilla oratoria', max: 15, unlock: 40, soon: true, note: '작살형. 수조 적응이 어려워요.' },
};

// Korean particles that depend on whether the word ends in a consonant: josa('게', '을', '를') -> '게를'
export function josa(word, withFinal, without) {
  const c = String(word).charCodeAt(String(word).length - 1);
  const fin = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : /[0-9a-zA-Z]$/.test(word) ? /[013678lmnLMN]$/.test(word) : false;
  return word + (fin ? withFinal : without);
}
const ga = (w) => josa(w, '이', '가'), neun = (w) => josa(w, '은', '는'), reul = (w) => josa(w, '을', '를');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// how far along its growth the animal is (0 as it arrives, 1 once it has put on the species' span in cm), and how long the grown animal's moult takes beside the peacock's
const sizeK = (S) => { const sp = SPECIES[S.species] || SPECIES.peacock, lo = sp.start || 6; return clamp((S.a.len - lo) / (sp.span || 10), 0, 1); };
const pace = (S) => (SPECIES[S.species] || SPECIES.peacock).pace || 1;
// real hours between moults at growth speed 1 (three weeks for a juvenile, about three and a half months when grown)
export const moltInterval = (S) => lerp(21, 21 + 84 * pace(S), sizeK(S)) * 24;
const preDur = (S) => lerp(2, 2 + 2 * pace(S), sizeK(S)) * 24, sealDur = (S) => lerp(3, 3 + 11 * pace(S), sizeK(S)) * 24, softDur = (S) => lerp(3, 3 + 3 * pace(S), sizeK(S)) * 24;

export function newGame({ now = Date.now(), speed = 2, name = '', species = 'peacock', rnd = Math.random } = {}) {
  const tastes = {}; for (const k in FOODS) tastes[k] = +(0.45 + 0.55 * rnd()).toFixed(2);
  tastes.crab = Math.max(tastes.crab, 0.85);
  const S = {
    v: 1, born: now, t: now, seen: now, saved: now, speed, name, species,
    coins: 5, inv: { shrimp: 6, snail: 2, salt: 2 }, gear: {},
    quiz: { day: '', wins: 0, miss: {}, streak: 0, last: '', mend: 1 }, careDays: 0, careDay: '',
    a: { len: SPECIES[species].start || 6, full: 0.55, health: 1, stress: 0.15, fun: 0.6, nutri: 0.6, molt: 0, stage: 'none', stageT: 0, risk: 0, molts: 0, claw: 0, disease: 0, starve: 0, vita: 0,
      tastes, bored: {}, known: {}, meals: [], digest: [], care: 0, flags: {} },
    w: { nh3: 0.01, no2: 0.02, no3: 4, sg: 1.022, temp: 26, algae: 0.04, filter: 0.08, lamp: true, test: null },
    waste: [], ev: { heater: 0, heat: 0, power: 0, poison: 0, knock: 0, next: now + (1.5 + rnd() * 2) * DAY }, log: [],
  };
  note(S, now, 'life', `${ga(S.name || '갯가재')} 새 수조에 들어왔어요. 몸길이 약 ${S.a.len}cm의 어린 ${SPECIES[species].name}예요.`);
  return S;
}

export function note(S, t, k, m) { S.log.push({ t, k, m }); if (S.log.length > 150) S.log.splice(0, S.log.length - 150); }
const who = (S) => S.name || '갯가재';
function care(S, t) { const d = dayKey(t); if (S.careDay !== d) { S.careDay = d; S.careDays++; } }
export const lampOn = (S, t) => { if (S.gear.timer) { const h = new Date(t).getHours(); return h >= 9 && h < 21; } return !!S.w.lamp; };
export const isNight = (t) => { const h = new Date(t).getHours(); return h >= 21 || h < 7; };

// ---------- time ----------
// Simulate from S.t up to now. Returns the notes written, so the caller can show them.
// Every tank runs on, the one on show and the ones waiting: the notes of a waiting tank come back marked with whose tank it is.
export function advance(S, now, rnd = Math.random) {
  const notes = advanceOne(S, now, rnd);
  for (const P of S.tanks || []) for (const l of inTank(S, P, () => advanceOne(S, now, rnd))) notes.push({ ...l, tank: P.id, who: P.name || SPECIES[P.species].name });
  return notes;
}
function advanceOne(S, now, rnd) {
  const last = S.log[S.log.length - 1]; let gap = now - S.t;
  if (!(gap > 0)) return [];
  gap = Math.min(gap, 30 * DAY);
  const step = gap > 2 * HOUR ? 10 * 60000 : gap > 5 * 60000 ? 60000 : gap;
  let t = now - gap;
  while (t < now - 0.5) { const dt = Math.min(step, now - t); t += dt; stepSim(S, t, dt / HOUR, rnd); }
  S.t = now;
  return S.log.slice(S.log.lastIndexOf(last) + 1);          // the journal keeps its newest 150 lines, so count from the last line that was there
}

// ---------- more than one tank ----------
// The tank on show keeps its values at the top of the save, where they have always been; each other tank waits in S.tanks as a bundle
// of the same values. Coins, the food box, the quiz and the days of care belong to the keeper and are shared.
const TANK_KEYS = ['id', 'born', 't', 'speed', 'name', 'species', 'gear', 'a', 'w', 'waste', 'ev', 'log', 'decor', 'swept'];
export const TANK_MAX = 2, TANK_COST = 15;
const park = (S, P = {}) => { for (const k of TANK_KEYS) { if (S[k] !== undefined) P[k] = S[k]; else delete P[k]; } return P; };
const unpark = (S, P) => { for (const k of TANK_KEYS) { if (P[k] !== undefined) S[k] = P[k]; else delete S[k]; } };
/** run fn with the waiting tank P in place of the tank on show, then put both back */
export function inTank(S, P, fn) { const mine = park(S); unpark(S, P); try { return fn(); } finally { park(S, P); unpark(S, mine); } }
export const tankId = (S) => S.id || 1;
/** the tanks in the order they were set up; todo: how many things the tank is waiting for */
export function tankList(S, t) {
  const row = (o, on, n) => ({ id: o.id || 1, name: o.name || '', species: o.species, len: o.a.len, on, todo: n });
  return [row(S, true, todo(S, t).length), ...(S.tanks || []).map((P) => row(P, false, inTank(S, P, () => todo(S, t).length + (S.a.care ? 1 : 0))))].sort((a, b) => a.id - b.id);
}
export const tankWhyNot = (S) => (1 + (S.tanks || []).length >= TANK_MAX ? 'full' : S.coins < TANK_COST ? 'coins' : null);
/** a tank more, bought with coins: the one on show goes to wait and the new one, with its young animal, takes its place */
export function addTank(S, t, { species = 'peacock', name = '', speed = 2, rnd = Math.random } = {}) {
  if (tankWhyNot(S) || !SPECIES[species] || SPECIES[species].soon) return false;
  S.coins -= TANK_COST; if (!S.id) S.id = 1;
  const N = newGame({ now: t, species, name, speed, rnd }), id = Math.max(S.id, ...(S.tanks || []).map((P) => P.id || 1)) + 1;
  (S.tanks || (S.tanks = [])).push(park(S));
  N.id = id; unpark(S, N);
  note(S, t, 'coin', `${TANK_COST}코인으로 수조를 하나 더 마련했어요.`);
  return true;
}
/** bring another tank on show */
export function switchTank(S, id) {
  const i = (S.tanks || []).findIndex((P) => (P.id || 1) === id); if (i < 0) return false;
  const P = S.tanks[i]; if (!S.id) S.id = 1; S.tanks[i] = park(S); unpark(S, P); return true;
}

function stepSim(S, t, h, rnd) {
  const a = S.a, w = S.w, g = S.gear, ev = S.ev, n = who(S);
  const lamp = lampOn(S, t), night = isNight(t);
  if (a.care) { if (t >= a.care) endCare(S, t); return; }

  // --- things that happen to the tank
  if (ev.heat && t > ev.heat) { ev.heat = 0; note(S, t, 'event', '더위가 한풀 꺾였어요.'); }
  if (ev.power && t > ev.power) { ev.power = 0; note(S, t, 'event', '전기가 다시 들어왔어요.'); }
  if (ev.poison && t > ev.poison) ev.poison = 0;
  if (t >= ev.next) { ev.next = t + (3 + rnd() * 4) * DAY; randomEvent(S, t, rnd); }

  // --- waste, filter, water
  let src = 0.015;
  for (let i = S.waste.length - 1; i >= 0; i--) {
    const x = S.waste[i];
    src += x.k === 'food' ? 0.07 * (x.m || 1) : x.k === 'poop' ? 0.012 : 0.004;
    if (x.k !== 'food') continue;
    // left in the water it goes off: washed out, then furred over with white growth, then falling apart
    const age = t - x.t, nm = FOODS[x.kind] ? FOODS[x.kind].name : '먹이';
    if (age > 3 * DAY) { S.waste.splice(i, 1); w.nh3 += 0.12; note(S, t, 'bad', `남은 ${ga(nm)} 다 썩어 물에 녹아 버렸어요. 물이 많이 나빠졌어요.`); }
    else if (age > 30 * HOUR && (x.f || 0) < 2) { x.f = 2; note(S, t, 'warn', `남은 ${ga(nm)} 썩으면서 주변 물이 뿌옇게 흐려지고 있어요.`); }
    else if (age > 9 * HOUR && !x.f) { x.f = 1; note(S, t, 'warn', `남은 ${nm}에 하얀 곰팡이가 피기 시작했어요. 치워 주세요.`); }
  }
  if (g.skimmer) src *= 0.65;
  const cap = (1 - 0.6 * w.filter) * (ev.power ? 0.15 : 1);
  const d1 = Math.min(w.nh3, 1.5 * cap * w.nh3 * h), d2 = Math.min(w.no2 + d1 * 2.7, 1.2 * cap * w.no2 * h);
  w.nh3 += src * h - d1; w.no2 += d1 * 2.7 - d2; w.no3 += d2 * 1.35 * (1 - 0.1 * Math.min(3, decorCount(S, 'algae')));          // seaweed takes up some of the nitrate
  if (!g.ato) w.sg += (g.lid ? 0.0004 : 0.0008) * (h / 24) * (ev.heat ? 1.6 : 1);
  w.algae = Math.min(1, w.algae + (lamp ? 1 : 0.15) * h / (24 * 9) * (w.no3 > 40 ? 1.5 : 1));
  w.filter = Math.min(1, w.filter + h / (24 * 21));
  const target = 26 + (lamp ? 0.3 : 0) + (ev.heat && !g.fan ? (lamp ? 4.6 : 3.2) : 0) - (ev.heater ? 3.2 : 0);
  w.temp += (target - w.temp) * (1 - Math.exp(-h / 3));

  // --- the animal
  a.full = Math.max(0, a.full - h / 60 * (w.temp < 23 ? 0.6 : 1));
  a.starve = a.full <= 0 ? a.starve + h : Math.max(0, a.starve - h * 2);
  a.fun = Math.max(0, a.fun - h / (96 * (1 + 0.05 * Math.min(8, decorCount(S)))));          // a furnished tank stays interesting longer
  a.nutri += ((a.full > 0.2 ? 0.75 : 0.1) - a.nutri) * (1 - Math.exp(-h / 96));
  for (const k in a.bored) a.bored[k] = Math.max(0, a.bored[k] - 0.2 * h / 24);
  a.stress = Math.max(0, a.stress - 0.02 * h * (g.tube ? 1.4 : 1));
  if (night && lamp && !g.red) a.stress = Math.min(1, a.stress + 0.03 * h);
  while (a.digest.length && a.digest[0] <= t) { a.digest.shift(); S.waste.push({ k: 'poop', t, id: Math.floor(rnd() * 1e9) }); }

  let hurt = 0;
  if (w.nh3 > 0.2) hurt += 0.009 * Math.min(4, w.nh3 / 0.2);
  if (w.no2 > 0.5) hurt += 0.006 * Math.min(4, w.no2 / 0.5);
  if (w.no3 > 80) hurt += 0.004 * Math.min(3, w.no3 / 80);
  if (w.sg > 1.029) hurt += 0.006 * Math.min(3, 1 + (w.sg - 1.029) / 0.003);
  if (w.temp > 30.5 || w.temp < 22) hurt += 0.012;
  if (a.starve > 24) hurt += 0.0035;
  if (a.disease) hurt += 0.0025;
  if (ev.poison) hurt += 0.006;
  if (ev.power && !g.air) hurt += 0.02;
  if (hurt > 0 && (w.nh3 > 0.2 || w.no2 > 0.5 || w.temp > 30.5 || w.temp < 22)) a.stress = Math.min(1, a.stress + 0.03 * h);
  const before = a.health;
  a.health = clamp(a.health + (hurt > 0 ? -hurt : 0.012) * h, 0, 1);
  if (before >= 0.5 && a.health < 0.5) note(S, t, 'warn', `${n}의 움직임이 눈에 띄게 줄었어요. 어딘가 불편한 것 같아요.`);
  if (before >= 0.25 && a.health < 0.25) note(S, t, 'warn', `${ga(n)} 굴 입구에 축 늘어져 있어요. 위독해 보여요. 물과 먹이를 바로 살펴 주세요.`);
  if (a.health <= 0.08) { startCare(S, t); return; }

  // shell disease creeps in with stale water, stress and poor food; a moult clears it
  if (!a.disease && a.stage === 'none') {
    let p = (w.no3 > 40 ? 0.004 : 0) + (a.stress > 0.6 ? 0.002 : 0) + (a.nutri < 0.3 ? 0.002 : 0);
    p *= (g.uv ? 0.4 : 1) * (g.pump ? 0.6 : 1) * (t - a.vita < 5 * DAY ? 0.5 : 1);
    if (p > 0 && rnd() < p * h) { a.disease = 1; note(S, t, 'warn', `${n}의 배마디에 녹슨 갈색 얼룩이 보여요. 껍질병일 수 있어요.`); }
  }

  // --- moulting
  const I = moltInterval(S) / S.speed, sp = S.speed;
  if (a.stage === 'none') {
    a.molt += h * (0.4 + 0.6 * a.nutri) * (a.health > 0.5 ? 1 : 0.4) * (w.temp < 24 ? 0.3 : 1);
    if (a.molt >= I - preDur(S) / sp) { a.stage = 'pre'; a.stageT = 0; a.risk = 0; note(S, t, 'molt', `${n}의 배마디가 뿌옇게 비치고 집을 자꾸 손봐요. 먹이에도 시큰둥해요.`); }
  } else if (a.stage === 'pre') {
    a.stageT += h;
    if (a.stageT >= preDur(S) / sp) { a.stage = 'sealed'; a.stageT = 0; note(S, t, 'molt', `${ga(n)} 굴 입구를 돌로 막았어요. 며칠 동안 보이지 않을 거예요.`); }
  } else if (a.stage === 'sealed') {
    a.stageT += h;
    if (a.stageT >= sealDur(S) / sp) molt(S, t, rnd);
  } else if (a.stage === 'soft') {
    a.stageT += h;
    if (a.stageT >= softDur(S) / sp) { a.stage = 'none'; a.stageT = 0; a.molt = 0; note(S, t, 'molt', `${n}의 껍질이 다시 단단해졌어요. 이제 딱딱한 먹이도 깰 수 있어요.`); }
  }
}

function molt(S, t, rnd) {
  const a = S.a, n = who(S), max = SPECIES[S.species].max;
  const bad = clamp(a.risk + (a.nutri < 0.35 ? 0.15 : 0) + (S.w.no3 > 80 ? 0.1 : 0) - (S.gear.tube ? 0.08 : 0) - (t - a.vita < 7 * DAY ? 0.08 : 0), 0.02, 0.8);
  const old = a.len;
  a.len = +Math.min(max, a.len * (1.07 + 0.05 * a.nutri)).toFixed(1);
  a.molts++; a.stage = 'soft'; a.stageT = 0; a.disease = 0; a.risk = 0; a.full = Math.min(a.full + 0.2, 0.6);
  if (a.claw > 0) { a.claw--; if (a.claw === 0) note(S, t, 'molt', `${n}의 잃었던 망치가 다 자랐어요.`); }
  if (rnd() < bad) {
    if (rnd() < 0.5 && a.claw === 0) { a.claw = 3; note(S, t, 'warn', `탈피가 순탄하지 않았어요. ${ga(n)} 한쪽 망치를 잃었어요. 탈피를 세 번 하면 다시 자라요.`); }
    else { a.health = Math.max(0.2, a.health - 0.3); note(S, t, 'warn', `탈피가 힘들었나 봐요. ${ga(n)} 많이 지쳐 있어요.`); }
  }
  note(S, t, 'molt', `${ga(n)} 탈피했어요. ${old}cm에서 ${a.len}cm로 자랐어요. 며칠은 몸이 물러서 부드러운 먹이만 먹어요.`);
}

function randomEvent(S, t, rnd) {
  const a = S.a, g = S.gear, ev = S.ev, n = who(S), m = new Date(t).getMonth(), r = rnd();
  if (a.stage === 'sealed') return;
  if (a.fun < 0.25 && r < 0.35) {
    ev.knock++;
    note(S, t, 'event', g.shield ? `딱! ${ga(n)} 유리를 쳤어요. 보호판 덕분에 괜찮아요. 심심한가 봐요.` : `딱! ${ga(n)} 유리를 쳐서 흰 자국이 남았어요. 심심한가 봐요. 깨 먹을 먹이를 주면 좋아요.`);
    if (!g.shield && ev.knock >= 4) { ev.knock = 0; const fee = Math.min(S.coins, 2); S.coins -= fee; note(S, t, 'warn', `유리에 금이 가서 급히 덧댔어요. 수리에 ${fee}코인이 들었어요.`); }
  } else if (m >= 5 && m <= 8 && r < 0.35) {
    ev.heat = t + (20 + rnd() * 20) * HOUR;
    note(S, t, 'event', g.fan ? '무더운 날이에요. 냉각팬이 돌면서 수온을 지키고 있어요.' : `무더운 날이에요. ${n}의 숨이 빨라지고 입구에 나와 있어요. 조명을 끄면 조금 나아요.`);
  } else if (r < 0.47) {
    if (g.heater2) { delete g.heater2; note(S, t, 'event', '히터가 고장 났지만 예비 히터로 바로 바꿨어요.'); }
    else if (!ev.heater) { ev.heater = t; note(S, t, 'event', `${n}의 움직임이 평소보다 느려요. 온도계를 확인해 보세요.`); }
  } else if (r < 0.59) {
    ev.power = t + (3 + rnd() * 4) * HOUR;
    note(S, t, 'event', g.air ? '정전이에요. 건전지 기포기가 켜졌어요.' : '정전이에요. 물 흐름이 멈췄어요.');
  } else if (r < 0.80) {
    a.full = Math.min(1, a.full + 0.25); a.fun = Math.min(1, a.fun + 0.4);
    note(S, t, 'event', `바위틈에 숨어 있던 작은 게를 ${ga(n)} 찾아내 사냥했어요.`);
  } else if (r < 0.84) {
    ev.poison = t + 36 * HOUR;
    note(S, t, 'event', `${ga(n)} 갑자기 비틀거려요. 수조 근처에서 방향제나 살충제를 쓰지 않았나요? 물갈이나 활성탄이 필요해요.`);
  }
}

function startCare(S, t) {
  const a = S.a;
  a.care = t + 3 * DAY; a.stage = 'none'; a.stageT = 0;
  note(S, t, 'warn', `${ga(who(S))} 너무 약해져서 요양 수조로 옮겼어요. 사흘쯤 쉬면 돌아와요.`);
}
function endCare(S, t) {
  const a = S.a, w = S.w;
  a.care = 0; a.health = 0.6; a.full = 0.6; a.stress = 0.3; a.starve = 0; a.disease = 0; a.digest = [];
  Object.assign(w, { nh3: 0.01, no2: 0.02, no3: 8, sg: 1.022, temp: 26, algae: 0.05, filter: 0.1 });
  S.waste = []; S.ev.heater = 0; S.ev.poison = 0;
  note(S, t, 'life', `${ga(who(S))} 기운을 차리고 깨끗이 정리한 수조로 돌아왔어요.`);
}

// ---------- feeding ----------
// Would the animal take this food right now? ok, or why not; near = it comes out to inspect before turning away.
export function judgeFood(S, kind, rnd = Math.random) {
  const a = S.a, w = S.w, f = FOODS[kind];
  const no = (why, near = false) => ({ ok: false, why, near });
  if (a.care) return no('away');
  if (a.stage === 'sealed') return no('molt');
  if (a.stage === 'pre' && rnd() < 0.85) return no('molt');
  if (a.stage === 'soft' && f.hard) return no('soft', true);
  if (a.claw > 0 && f.hard && rnd() < 0.7) return no('claw', true);
  if (a.full > 0.8) return no('full');
  if ((w.nh3 > 0.25 || w.no2 > 0.6 || w.temp > 30.5 || w.temp < 22 || S.ev.poison) && rnd() < 0.75) return no('water');
  if (a.stress > 0.7 && rnd() < 0.5) return no('stress');
  if ((a.bored[kind] || 0) >= 1 && rnd() < 0.75) return no('bored', true);
  if (f.frozen && (a.known[kind] || 0) < 1) { a.known[kind] = (a.known[kind] || 0) + 0.5; if (rnd() < 0.55) return no('strange', true); }
  const p = 0.62 + 0.38 * a.tastes[kind] + (f.smell || 0) + (a.full < 0.25 ? 0.3 : 0);
  if (rnd() > p) return no('taste', true);
  return { ok: true };
}
const WHY = {
  full: '배가 부른지 먹이를 쳐다보기만 해요.', bored: '냄새만 맡고 돌아섰어요. 같은 먹이에 싫증이 났나 봐요.', strange: '낯선 먹이를 더듬이로 건드려 보고는 물러났어요. 한 번 더 주면 먹을지도 몰라요.',
  water: '먹이에 관심이 없어요. 물 상태가 마음에 걸려요.', molt: '먹이를 주었지만 굴에서 나오지 않아요. 탈피가 가까운 것 같아요.', soft: '껍질이 아직 물러서 딱딱한 먹이는 깨지 못해요.',
  stress: '잔뜩 움츠러들어 먹이에 다가오지 않아요.', taste: '건드려 보고는 그냥 두었어요. 입맛에 안 맞는 것 같아요.', claw: '망치가 한쪽뿐이라 딱딱한 먹이를 깨기 어려워해요.', away: '',
};
export function useFood(S, kind) { if (!(S.inv[kind] > 0)) return false; S.inv[kind]--; return true; }
export function ate(S, kind, t, { vita = false, rnd = Math.random } = {}) {
  const a = S.a, f = FOODS[kind], n = who(S);
  a.full = Math.min(1, a.full + f.fill); a.starve = 0; a.known[kind] = 1;
  for (const k in a.bored) a.bored[k] = Math.max(0, a.bored[k] - 0.25);
  a.bored[kind] = (a.bored[kind] || 0) + 0.4;
  a.meals.push(kind); if (a.meals.length > 6) a.meals.shift();
  const kinds = new Set(a.meals.slice(-5)).size;
  a.nutri = clamp(a.nutri + (kinds >= 3 ? 0.06 : 0.02) - (f.poor && kinds < 2 ? 0.05 : 0) + (vita ? 0.1 : 0), 0, 1);
  if (vita) a.vita = t;
  a.fun = Math.min(1, a.fun + (f.fun || 0.05));
  a.digest.push(t + (4 + 4 * rnd()) * HOUR);
  if (f.hard) S.waste.push({ k: 'shell', kind, t, id: Math.floor(rnd() * 1e9) });
  let m = f.hard ? `${ga(n)} ${reul(f.name)} 망치로 깨서 굴로 가져갔어요.` : `${ga(n)} ${reul(f.name)} 낚아채 굴로 가져갔어요.`;
  if (vita) m += ' 영양제도 함께 먹었어요.';
  if (f.risk && rnd() < f.risk) { a.health = Math.max(0.1, a.health - 0.1); m += ' 게의 반격에 살짝 다쳤어요.'; }
  note(S, t, 'food', m); care(S, t);
}
export function refused(S, kind, why, t, rnd = Math.random) {
  const f = FOODS[kind];
  if (f.hard && why !== 'away') {          // live prey is fished out again instead of being left to die
    S.inv[kind] = (S.inv[kind] || 0) + 1;
    if (WHY[why]) note(S, t, 'food', `${f.name}: ${WHY[why]} 살아 있는 먹이라 다시 건져 두었어요.`);
  } else {
    S.waste.push({ k: 'food', kind, t, m: f.mess, id: Math.floor(rnd() * 1e9) });
    if (WHY[why]) note(S, t, 'food', `${f.name}: ${WHY[why]} 남은 먹이는 썩기 전에 치워 주세요.`);
  }
  care(S, t);
}

// ---------- chores ----------
export function clean(S, t) {
  const n = S.waste.length; if (!n) return 0;
  S.waste = []; S.swept = t; note(S, t, 'care', `사이펀으로 찌꺼기 ${n}개를 빨아냈어요.`); care(S, t); return n;
}
export function topOff(S, t) { const up = S.w.sg > 1.0225; S.w.sg = 1.022; if (up) note(S, t, 'care', '증발한 만큼 민물을 채웠어요.'); care(S, t); return up; }
export function scrub(S, t) { const d = S.w.algae > 0.1; S.w.algae = 0.01; if (d) note(S, t, 'care', '유리의 이끼를 닦았어요.'); care(S, t); disturb(S, 0.5); return d; }
export function cleanFilter(S, t) { const d = S.w.filter > 0.15; S.w.filter = 0.02; if (d) note(S, t, 'care', '여과기를 헹궜어요.'); care(S, t); return d; }
export function waterChange(S, t) {
  if (!(S.inv.salt > 0)) return false;
  const w = S.w; S.inv.salt--;
  w.nh3 *= 0.5; w.no2 *= 0.5; w.no3 *= 0.5; w.sg = 1.022 + (w.sg - 1.022) * 0.5; S.ev.poison = 0;
  note(S, t, 'care', '물을 절반쯤 갈았어요.'); care(S, t); disturb(S, 2);
  return true;
}
export function testWater(S, t) {
  if (!(S.inv.test > 0)) return null;
  S.inv.test--; const w = S.w;
  w.test = { t, nh3: +w.nh3.toFixed(2), no2: +w.no2.toFixed(2), no3: Math.round(w.no3) };
  note(S, t, 'care', `수질 검사: 암모니아 ${w.test.nh3}, 아질산염 ${w.test.no2}, 질산염 ${w.test.no3}ppm.`); care(S, t);
  return w.test;
}
export function useCarbon(S, t) {
  if (!(S.inv.carbon > 0)) return false;
  S.inv.carbon--; S.ev.poison = 0; note(S, t, 'care', '활성탄을 넣었어요.'); care(S, t); return true;
}
export function fixHeater(S, t) {
  if (!S.ev.heater || S.coins < GEAR.heater2.price) return false;
  S.coins -= GEAR.heater2.price; S.ev.heater = 0; note(S, t, 'care', '고장 난 히터를 새것으로 바꿨어요.'); care(S, t); return true;
}
export function setLamp(S, on) { S.w.lamp = !!on; }
// tapping the glass, cleaning and water changes upset an animal that is about to moult
export function disturb(S, k = 1) {
  const a = S.a; a.stress = Math.min(1, a.stress + 0.03 * k);
  if (a.stage === 'sealed' || a.stage === 'pre') a.risk = Math.min(0.8, a.risk + 0.05 * k);
}
export function speedCare(S, t) {
  const a = S.a; if (!a.care || S.coins < 2) return false;
  S.coins -= 2; a.care = Math.max(t, a.care - DAY); note(S, t, 'care', '약욕을 시켜 주었어요. 회복이 하루 빨라져요.'); return true;
}

// ---------- shop ----------
export function buy(S, id, t) {
  const item = FOODS[id] || SUPPLIES[id] || GEAR[id]; if (!item || S.coins < item.price) return false;
  if (GEAR[id]) { if (S.gear[id]) return false; S.gear[id] = 1; }
  else S.inv[id] = (S.inv[id] || 0) + item.qty;
  S.coins -= item.price; note(S, t, 'shop', `${reul(item.name)} 샀어요.`);
  return true;
}

// ---------- decorations: bought into a store box, then set on the sand ----------
export function decorOf(S) { if (!S.decor) S.decor = { own: {}, put: [], seq: 0 }; return S.decor; }
export function buyDecor(S, id, t) {
  const d = DECOR[id]; if (!d || S.coins < d.price) return false;
  const D = decorOf(S); D.own[id] = (D.own[id] || 0) + 1; S.coins -= d.price; note(S, t, 'shop', `${reul(d.name)} 샀어요.`);
  return true;
}
export function putDecor(S, id, x, z, rot, t) {
  const D = decorOf(S); if (!DECOR[id] || !(D.own[id] > 0) || D.put.length >= DECOR_MAX) return null;
  D.own[id]--; D.seq = (D.seq || 0) + 1;
  const p = { n: D.seq, id, x: +x.toFixed(2), z: +z.toFixed(2), r: +rot.toFixed(3) }; D.put.push(p);
  note(S, t, 'care', `${reul(DECOR[id].name)} 수조에 놓았어요.`); care(S, t); disturb(S, 0.3);
  return p;
}
export function moveDecor(S, n, x, z, rot) {
  const p = decorOf(S).put.find((q) => q.n === n); if (!p) return null;
  p.x = +x.toFixed(2); p.z = +z.toFixed(2); p.r = +rot.toFixed(3); disturb(S, 0.3);
  return p;
}
export function takeDecor(S, n, t) {
  const D = decorOf(S), i = D.put.findIndex((q) => q.n === n); if (i < 0) return false;
  const [p] = D.put.splice(i, 1); D.own[p.id] = (D.own[p.id] || 0) + 1; if (DECOR[p.id]) note(S, t, 'care', `${reul(DECOR[p.id].name)} 수조에서 꺼냈어요.`); disturb(S, 0.3);
  return true;
}
const decorCount = (S, key) => { let n = 0; for (const p of (S.decor && S.decor.put) || []) if (DECOR[p.id] && (!key || DECOR[p.id][key])) n++; return n; };

// ---------- times-table quiz: three questions, all right = one coin, three coins a day ----------
// A wrong answer costs nothing: only a finished set uses one of the day's three. Each question takes three answers at most;
// a third wrong one sends the keeper back to a fresh set (the panel does that). Days in a row with a finished set earn extra.
const dayBefore = (t) => { const d = new Date(t); d.setDate(d.getDate() - 1); return dayKey(d.getTime()); };
function quizOf(S, t) {
  const q = S.quiz;
  if (q.wins === undefined) { q.wins = 0; delete q.tries; }          // a save from before the rule changed: tries that failed had been counted, so the day starts over once
  if (q.streak === undefined) { q.streak = 0; q.last = ''; }
  if (q.day !== dayKey(t)) { q.day = dayKey(t); q.wins = 0; }
  return q;
}
export function quizLeft(S, t) { const q = S.quiz; return q.day === dayKey(t) && q.wins !== undefined ? Math.max(0, 3 - q.wins) : 3; }
/** extra coins on the n-th day in a row: 3 on the 5th, 5 on the 10th, 3 on the 15th, 5 on the 20th, and so on */
export const streakBonus = (n) => (n > 0 && n % 5 === 0 ? (n % 10 === 0 ? 5 : 3) : 0);
/** days: days in a row as it stands now (0 once a day was missed); today: a set was finished today; next/bonus: the coming reward day */
export function streakInfo(S, t) {
  const q = S.quiz, d = dayKey(t), days = q.streak && (q.last === d || q.last === dayBefore(t)) ? q.streak : 0, next = (Math.floor(days / 5) + 1) * 5;
  return { days, today: q.last === d, next, bonus: streakBonus(next) };
}
export function startQuiz(S, t, rnd = Math.random) {
  if (quizLeft(S, t) <= 0) return null;
  const qs = [];
  while (qs.length < 3) {
    // tables that went wrong before come up a little more often
    let a = 2 + Math.floor(rnd() * 8); const weak = Object.keys(S.quiz.miss).filter((k) => S.quiz.miss[k] > 0);
    if (weak.length && rnd() < 0.35) a = +weak[Math.floor(rnd() * weak.length)];
    const b = 2 + Math.floor(rnd() * 8);
    if (!qs.some((q) => q.a === a && q.b === b)) qs.push({ a, b });
  }
  return qs;
}
/** one answer to one question. first: it was the first answer given to it */
export function quizAnswer(S, t, q, ok, first) {
  if (!ok) S.quiz.miss[q.a] = Math.min(4, (S.quiz.miss[q.a] || 0) + 1); else if (first && S.quiz.miss[q.a] > 0) S.quiz.miss[q.a]--;
  care(S, t);
}
/** all three were answered: the coin, the day's count, and the days in a row */
export function winQuiz(S, t) {
  const q = quizOf(S, t); if (q.wins >= 3) return null;
  q.wins++; S.coins++; note(S, t, 'coin', '구구단 세 문제를 모두 맞혀 1코인을 받았어요.');
  let bonus = 0; const d = dayKey(t);
  if (q.last !== d) {
    q.streak = q.last === dayBefore(t) ? q.streak + 1 : 1; q.last = d;
    bonus = streakBonus(q.streak);
    if (bonus) { S.coins += bonus; note(S, t, 'coin', `${q.streak}일 연속으로 구구단을 풀어 ${bonus}코인을 더 받았어요.`); }
  }
  care(S, t);
  return { win: true, bonus, streak: q.streak };
}

// Days in a row have been counted since the afternoon of 27 December 2026. A set finished before that was left out of the count,
// so the count began a day or two late and the reward day came late with it. This puts those days back, once for each save:
// the days just before the count began on which the journal shows a finished set; and where the journal has nothing to show
// (it keeps only its newest lines), the one case that can be told without it: a count that began on the 28th in a tank that was
// already being kept on the 27th. A reward day that the count passes on the way is paid, once.
const dayShift = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n, 12).getTime()); };
export function mendStreak(S, t) {
  const q = S.quiz; if (!q || q.mend) return null;
  q.mend = 1; if (!(q.streak > 0) || !q.last) return null;
  const first = dayShift(q.last, 1 - q.streak), won = new Set();
  for (const l of S.log) if (l.k === 'coin' && l.m.indexOf('구구단 세 문제') === 0) won.add(dayKey(l.t));
  let add = 0; for (let d = dayShift(first, -1); won.has(d) && add < 31; d = dayShift(d, -1)) add++;
  if (!add && first === '2026-12-28' && dayKey(S.born) <= '2026-12-27') add = 1;
  if (!add) return null;
  let coins = 0; const was = q.streak, n0 = S.log.length; q.streak += add;
  note(S, t, 'coin', `연속 기록에서 빠졌던 ${add}일을 되살렸어요. 이제 ${q.streak}일 연속이에요.`);
  for (let n = was + 1; n <= q.streak; n++) { const b = streakBonus(n); if (b) { coins += b; S.coins += b; note(S, t, 'coin', `${n}일 연속으로 구구단을 풀어 ${b}코인을 더 받았어요.`); } }
  return { add, days: q.streak, coins, notes: S.log.slice(n0) };
}

// ---------- what the keeper can see without instruments ----------
export function mood(S, t) {
  const a = S.a, w = S.w, n = who(S), out = [];
  if (a.care) return [`${neun(n)} 요양 수조에서 쉬고 있어요.`];
  if (a.stage === 'sealed') out.push('굴 입구가 돌로 막혀 있어요. 탈피 중이니 그대로 두세요.');
  else if (a.stage === 'pre') out.push('배마디가 뿌옇고 예민해요. 탈피가 가까워요.');
  else if (a.stage === 'soft') out.push('색이 옅고 몸이 물러요. 부드러운 먹이만 주세요.');
  if (a.health < 0.25) out.push('축 늘어져 거의 움직이지 않아요.'); else if (a.health < 0.5) out.push('움직임이 줄고 기운이 없어 보여요.');
  if (a.full < 0.15) out.push('먹이를 찾아 자꾸 밖을 살펴요. 배가 많이 고파요.'); else if (a.full < 0.4) out.push('슬슬 배가 고파 보여요.'); else if (a.full > 0.8) out.push('배가 불러 느긋해요.');
  if (a.disease) out.push('배마디에 녹슨 갈색 얼룩이 있어요.');
  if (a.claw > 0) out.push('한쪽 망치가 없어요.');
  if (a.stress > 0.6) out.push('잔뜩 경계하며 굴 깊이 들어가 있어요.');
  if (a.fun < 0.25 && a.stage === 'none') out.push('심심한지 유리 쪽을 자꾸 건드려요.');
  if (S.ev.poison) out.push('몸을 가누지 못하고 비틀거려요.');
  if (S.ev.power) out.push('물 흐름이 멈춰 있어요.');
  if (w.temp > 29.5) out.push('숨이 빨라요.'); if (w.temp < 23) out.push('움직임이 느려요.');
  { const old = S.waste.reduce((m, x) => (x.k === 'food' ? Math.max(m, t - x.t) : m), -1);
    if (old > 30 * HOUR) out.push('남은 먹이가 썩어서 주변 물이 뿌옇게 흐려요.');
    else if (old > 9 * HOUR) out.push('남은 먹이에 하얀 곰팡이가 피었어요.');
    else if (old >= 0) out.push('먹지 않은 먹이가 바닥에 남아 있어요.'); }
  if (S.waste.length >= 3) out.push('바닥에 찌꺼기가 쌓였어요.');
  if (w.nh3 > 0.2 || w.no2 > 0.5) out.push('물이 뿌옇게 보여요.');
  if (w.algae > 0.5) out.push('유리에 이끼가 끼었어요.');
  if (!out.length) out.push('눈을 굴리며 주변을 살피고 있어요. 편안해 보여요.');
  return out;
}
// what needs doing, most urgent first: [{id, text}]
export function todo(S, t) {
  const a = S.a, w = S.w, out = [];
  if (a.care) return out;
  if (S.ev.heater) out.push({ id: 'heater', text: '히터가 고장 났어요' });
  if (S.ev.poison) out.push({ id: 'poison', text: '물에 독성이 섞였어요' });
  if (a.full < 0.25 && a.stage !== 'sealed' && a.stage !== 'pre') out.push({ id: 'feed', text: '배가 고파요' });
  if (S.waste.length) out.push({ id: 'clean', text: `찌꺼기 ${S.waste.length}개` });
  if (w.sg > 1.0245 && !S.gear.ato) out.push({ id: 'top', text: '물이 줄었어요' });
  if (w.algae > 0.5) out.push({ id: 'scrub', text: '유리에 이끼가 끼었어요' });
  if (w.filter > 0.7) out.push({ id: 'filter', text: '여과기가 막혀 가요' });
  return out;
}
