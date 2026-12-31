// Care panel, shop, times-table quiz, log, first-run dialog. Everything the keeper reads is set as text, never as markup.
import * as G from './game.js';

const $ = (id) => document.getElementById(id);
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const TABS = [['state', '상태'], ['food', '먹이'], ['care', '관리'], ['decor', '꾸미기'], ['shop', '상점'], ['quiz', '구구단'], ['log', '일지']];
const fmtTime = (t) => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const ago = (ms) => { const m = Math.round(ms / 60000); if (m < 1) return '방금'; if (m < 60) return `${m}분 전`; const hr = Math.round(m / 60); if (hr < 24) return `${hr}시간 전`; return `${Math.round(hr / 24)}일 전`; };

export function initUI(ctx) {
  // ctx: { get S, now(), changed(), feed(kind, vita), newGame(opts), reset(), lampToggle() }
  const panel = $('panel'), pane = $('pane'), tabsEl = $('tabs'), hud = $('hud'), toastEl = $('toast'), modal = $('modal');
  let tab = 'state', open = false, vita = false, quiz = null, askReset = false;

  // ---------- small pieces ----------
  const toasts = [];
  function toast(text, kind = '') {
    const el = h('div', { class: 'toast ' + kind, text, role: 'status' }); toastEl.append(el); toasts.push(el);
    while (toasts.length > 3) toasts.shift().remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); const i = toasts.indexOf(el); if (i >= 0) toasts.splice(i, 1); }, 500); }, 5200);
  }
  const bar = (label, v, low) => h('div', { class: 'meter' }, h('span', { text: label }), h('div', { class: 'track' + (v < low ? ' low' : '') }, h('i', { style: `width:${Math.round(Math.max(0.03, Math.min(1, v)) * 100)}%` })));
  const row = (title, desc, btnText, fn, { off = false, strong = false } = {}) => h('div', { class: 'row' },
    h('div', { class: 'what' }, h('b', { text: title }), desc ? h('small', { text: desc }) : null),
    btnText ? h('button', { class: 'act' + (strong ? ' strong' : ''), text: btnText, disabled: off, onclick: fn }) : null);
  const head = (text) => h('h3', { text });
  const done = (msg, kind, snd) => { if (msg) { toast(msg, kind); if (snd) ctx.sfx(snd); } ctx.changed(); render(); };

  // ---------- tabs ----------
  function stateTab(S, now) {
    const a = S.a, w = S.w, sp = G.SPECIES[S.species], days = Math.max(1, Math.ceil((now - S.born) / G.DAY));
    const box = h('div', {});
    box.append(h('h2', { text: S.name || '갯가재' }), h('p', { class: 'sub', text: `${sp.name} · 몸길이 ${a.len}cm · 함께한 지 ${days}일 · 탈피 ${a.molts}번` }));
    box.append(h('ul', { class: 'mood' }, G.mood(S, now).map((m) => h('li', { text: m }))));
    if (!a.care) box.append(bar('포만감', a.full, 0.25), bar('활력', a.health, 0.5));
    box.append(head('수조'));
    const lamp = G.lampOn(S, now);
    const tLine = w.temp > 29.5 ? ' (높아요)' : w.temp < 23 ? ' (낮아요)' : '';
    const sLine = w.sg > 1.029 ? ' (너무 짜요)' : w.sg > 1.0245 ? ' (조금 짜요)' : '';
    const facts = [['수온', `${w.temp.toFixed(1)}°C${tLine}`], ['염도(비중)', `${w.sg.toFixed(3)}${sLine}`], ['조명', lamp ? (S.gear.timer ? '켜짐 (타이머)' : '켜짐') : (S.gear.timer ? '꺼짐 (타이머)' : '꺼짐')]];
    facts.push(['수질 검사', w.test ? `${ago(now - w.test.t)}: 암모니아 ${w.test.nh3} · 아질산염 ${w.test.no2} · 질산염 ${w.test.no3}` : '아직 검사하지 않았어요']);
    box.append(h('dl', { class: 'facts' }, facts.map(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])));
    const next = Object.values(G.SPECIES).filter((x) => x.unlock > S.careDays).sort((x, y) => x.unlock - y.unlock)[0];
    box.append(h('p', { class: 'sub', text: `돌본 날 ${S.careDays}일` + (next ? ` · ${next.name}까지 ${next.unlock - S.careDays}일 (준비 중)` : '') }));
    box.append(h('p', { class: 'sub', text: `성장 속도 ${S.speed}배` }));
    const other = S.tanks && S.tanks.length ? G.tankList(S, now).find((x) => !x.on) : null;
    if (other) { box.append(head('다른 수조')); box.append(row(other.name || G.SPECIES[other.species].name, `${G.SPECIES[other.species].name} · 몸길이 ${other.len}cm` + (other.todo ? ` · 돌볼 일이 ${other.todo}가지 있어요.` : ' · 별일 없어요.'), '보러 가기', () => ctx.switchTank(other.id), { strong: other.todo > 0 })); }
    box.append(head('소리'));
    const sv = ctx.sound;
    box.append(h('div', { class: 'seg four' }, ['끄기', '작게', '보통', '크게'].map((name, i) => h('button', { 'aria-pressed': sv === i ? 'true' : 'false', text: name, onclick: () => { ctx.setSound(i); if (i) setTimeout(() => ctx.sfx('right'), 60); render(); } }))));
    box.append(h('p', { class: 'sub', text: sv ? '물소리와 기포 소리, 먹이를 내리치는 소리가 나요. 아이폰과 아이패드는 무음 모드에서는 소리가 나지 않아요.' : '소리를 껐어요.' }));
    box.append(head('화질'));
    const q = ctx.quality;
    box.append(h('div', { class: 'seg' }, [['save', '절약'], ['auto', '자동'], ['max', '최고']].map(([id, name]) => h('button', { 'aria-pressed': q === id ? 'true' : 'false', text: name, onclick: () => { ctx.setQuality(id); render(); } }))));
    box.append(h('p', { class: 'sub', text: q === 'max' ? '화면의 모든 픽셀을 항상 초당 60번 그려요. 기기가 뜨거워지면 자동으로 돌려 주세요.' : q === 'save' ? '해상도를 낮추고 초당 30번만 그려 배터리와 발열을 아껴요.' : '기기에 맞춰 선명하게 그려요. 평소에는 초당 30번, 화면을 움직이는 동안에는 60번 그려 발열을 줄여요.' }));
    const gx = ctx.gfx;
    if (gx) {
      if (gx.tier > 0) box.append(h('p', { class: 'sub warn', text: `이 기기에서 화면을 그리지 못한 적이 있어 가벼운 화질로 그리고 있어요.${gx.why ? ' (' + gx.why + ')' : ''}` }),
        h('button', { class: 'link', text: '원래 화질로 다시 시도', onclick: () => gx.reset() }));
      box.append(h('button', { class: 'link', text: '진단 정보 보기', onclick: () => gx.showDiag() }));
    }
    if (askReset) box.append(h('div', { class: 'confirm' }, h('span', { text: (S.tanks && S.tanks.length ? '두 수조의 갯가재와 코인이 모두 사라져요.' : '지금 키우는 갯가재와 코인이 모두 사라져요.') + ' 정말 새로 시작할까요?' }),
      h('button', { class: 'act', text: '취소', onclick: () => { askReset = false; render(); } }), h('button', { class: 'act danger', text: '새로 시작', onclick: () => { askReset = false; ctx.reset(); } })));
    else box.append(h('button', { class: 'link', text: '새로 시작하기', onclick: () => { askReset = true; render(); } }));
    return box;
  }

  function foodTab(S) {
    const a = S.a, box = h('div', {});
    const blocked = a.care ? '요양 수조에 있는 동안에는 먹이를 주지 않아요.' : a.stage === 'sealed' ? '굴을 막고 탈피하는 중이에요. 먹이를 주면 썩기만 하니 기다려 주세요.' : '';
    box.append(h('p', { class: 'sub', text: blocked || (a.stage === 'soft' ? '껍질이 무른 동안에는 부드러운 먹이만 먹어요.' : a.full > 0.8 ? '지금은 배가 불러 보여요.' : '먹이를 고르면 수조에 떨어뜨려요. 하루나 이틀에 한 번이면 충분해요.') }));
    if ((S.inv.vita || 0) > 0) box.append(h('button', { class: 'toggle', 'aria-pressed': vita ? 'true' : 'false', text: `영양제 묻히기 (${S.inv.vita}회 남음)`, onclick: () => { vita = !vita; render(); } }));
    const kinds = Object.keys(G.FOODS).sort((x, y) => ((S.inv[y] || 0) > 0) - ((S.inv[x] || 0) > 0));
    for (const k of kinds) {
      const f = G.FOODS[k], n = S.inv[k] || 0;
      if (!n) { box.append(row(f.name, '다 떨어졌어요.', '상점', () => show('shop'))); continue; }
      box.append(row(`${f.name} · ${n}회분`, f.note, '주기', () => {
        const useV = vita && (S.inv.vita || 0) > 0; if (!ctx.feed(k, useV)) return;
        if (useV) vita = false; if (matchMedia('(max-width: 640px)').matches) hide(); done(`${G.josa(f.name, '을', '를')} 넣었어요. 어떻게 하는지 지켜보세요.`);
      }, { off: !!blocked || !n, strong: true }));
    }
    return box;
  }

  function careTab(S, now) {
    const a = S.a, w = S.w, inv = S.inv, box = h('div', {});
    if (a.care) {
      const left = Math.max(0, a.care - now), hrs = Math.ceil(left / G.HOUR);
      box.append(h('p', { class: 'sub', text: `${G.josa(S.name || '갯가재', '은', '는')} 요양 수조에서 쉬고 있어요. 돌아오기까지 약 ${hrs >= 24 ? Math.round(hrs / 24) + '일' : hrs + '시간'} 남았어요.` }));
      box.append(row('약욕 시키기', '회복이 하루 빨라져요.', '2코인', () => done(G.speedCare(S, now) ? '약욕을 시켜 주었어요.' : ''), { off: S.coins < 2 }));
      return box;
    }
    const sealed = a.stage === 'sealed' || a.stage === 'pre';
    if (sealed) box.append(h('p', { class: 'sub warn', text: '탈피를 앞두고 예민해요. 물갈이나 유리 닦기는 탈피가 끝난 뒤로 미루는 편이 안전해요.' }));
    if (S.ev.heater) box.append(row('히터 교체', '수온이 떨어지고 있어요.', `${G.GEAR.heater2.price}코인`, () => done(G.fixHeater(S, now) ? '히터를 새것으로 바꿨어요.' : '', '', 'buy'), { off: S.coins < G.GEAR.heater2.price, strong: true }));
    const n = S.waste.length;
    const cnt = { food: 0, shell: 0, poop: 0 }; let oldest = -1;
    for (const x of S.waste) { cnt[x.k] = (cnt[x.k] || 0) + 1; if (x.k === 'food') oldest = Math.max(oldest, now - x.t); }
    const parts = [cnt.food && `남은 먹이 ${cnt.food}개`, cnt.shell && `껍데기 ${cnt.shell}개`, cnt.poop && `배설물 ${cnt.poop}개`].filter(Boolean).join(', ');
    const gone = oldest > 30 * G.HOUR ? ' 남은 먹이가 썩어 물을 흐리고 있어요.' : oldest > 9 * G.HOUR ? ' 남은 먹이에 곰팡이가 피었어요.' : cnt.food ? ' 남은 먹이는 하루 안에 치우는 게 좋아요.' : '';
    box.append(row('찌꺼기 치우기', n ? `${parts}가 바닥에 있어요.${gone}` : '바닥이 깨끗해요.', '치우기', () => { const c = G.clean(S, now); done(c ? `사이펀으로 찌꺼기 ${c}개를 빨아냈어요.` : ''); }, { off: !n, strong: n > 0 }));
    box.append(row('물 채우기', S.gear.ato ? '자동 보충기가 맡고 있어요.' : w.sg > 1.0245 ? '물이 증발해 수위가 내려갔어요. 염도가 올라가요.' : w.sg > 1.0225 ? '수위가 조금 내려갔어요.' : '수위가 알맞아요.', '채우기', () => { const ok = G.topOff(S, now); done(ok ? '민물을 채웠어요.' : '수위가 알맞아요.', '', ok ? 'pour' : ''); }, { off: !!S.gear.ato || w.sg <= 1.0225 }));
    box.append(row('유리 닦기', w.algae > 0.5 ? '이끼가 껴서 뿌옇게 보여요.' : w.algae > 0.2 ? '이끼가 조금 끼었어요.' : '유리가 깨끗해요.', '닦기', () => done(G.scrub(S, now) ? '유리를 닦았어요.' : '', '', 'scrub'), { off: w.algae <= 0.1 }));
    box.append(row('물갈이', `해수염 ${inv.salt || 0}회분. 두 주에 한 번이 알맞아요.`, '물 갈기', () => done(G.waterChange(S, now) ? '물을 절반쯤 갈았어요.' : '', '', 'pour'), { off: !(inv.salt > 0) }));
    box.append(row('여과기 헹구기', w.filter > 0.7 ? '많이 막혔어요.' : w.filter > 0.4 ? '조금 막혔어요.' : w.filter > 0.15 ? '때가 조금 끼었어요.' : '깨끗해요.', '헹구기', () => done(G.cleanFilter(S, now) ? '여과기를 헹궜어요.' : ''), { off: w.filter <= 0.15 }));
    box.append(row('수질 검사', `시약 ${inv.test || 0}회분.`, '검사', () => { const r = G.testWater(S, now); done(r ? `암모니아 ${r.nh3} · 아질산염 ${r.no2} · 질산염 ${r.no3}` : ''); }, { off: !(inv.test > 0) }));
    if ((inv.carbon || 0) > 0 || S.ev.poison) box.append(row('활성탄 넣기', `활성탄 ${inv.carbon || 0}개.`, '넣기', () => done(G.useCarbon(S, now) ? '활성탄을 넣었어요.' : ''), { off: !(inv.carbon > 0) }));
    const lamp = G.lampOn(S, now);
    box.append(row('조명', S.gear.timer ? '타이머가 아침 9시에 켜고 밤 9시에 꺼요.' : G.isNight(now) && lamp ? '밤이에요. 불을 꺼야 푹 쉬어요.' : lamp ? '켜져 있어요.' : '꺼져 있어요.', lamp ? '끄기' : '켜기', () => { ctx.lampToggle(); render(); }, { off: !!S.gear.timer }));
    if (w.test) {
      const t = w.test, tips = [];
      if (t.nh3 > 0.2 || t.no2 > 0.5) tips.push('암모니아나 아질산염이 높아요. 찌꺼기를 치우고 물을 갈아 주세요.');
      if (t.no3 > 40) tips.push('질산염이 쌓였어요. 물갈이가 필요해요.');
      if (!tips.length) tips.push('수질이 좋아요.');
      box.append(h('p', { class: 'sub', text: `마지막 검사(${ago(now - t.t)}): ${tips.join(' ')}` }));
    }
    return box;
  }

  function shopTab(S, now) {
    const box = h('div', {});
    box.append(h('p', { class: 'sub', text: `가진 코인 ${S.coins}개. 구구단을 풀면 하루에 3개까지 벌 수 있어요.` }));
    const sell = (id, item, have) => { const n = S.inv[id] || 0; return row(`${item.name}${item.qty > 1 ? ` · ${item.qty}회분` : ''}`, have ? '설치했어요. ' + item.note : item.note + (n ? ` 지금 ${n}회분 있어요.` : ''), have ? '' : `${item.price}코인`, () => done(G.buy(S, id, now) ? `${G.josa(item.name, '을', '를')} 샀어요.` : '', 'good', 'buy'), { off: S.coins < item.price }); };
    box.append(head('먹이')); for (const k in G.FOODS) box.append(sell(k, G.FOODS[k], false));
    box.append(head('소모품')); for (const k in G.SUPPLIES) box.append(sell(k, G.SUPPLIES[k], false));
    box.append(head('장비')); for (const k in G.GEAR) box.append(sell(k, G.GEAR[k], !!S.gear[k]));
    box.append(head('수조'));
    const why = G.tankWhyNot(S);
    if (why === 'full') box.append(h('p', { class: 'sub', text: '수조 두 개를 모두 쓰고 있어요.' }));
    else box.append(row('두 번째 수조', '지금 갯가재는 그대로 두고, 수조를 하나 더 놓아 어린 갯가재를 한 마리 더 키워요. 코인과 먹이, 구구단은 함께 써요.', `${G.TANK_COST}코인`, () => welcome(true), { off: why === 'coins' }));
    box.append(h('p', { class: 'sub', text: '큰 수조는 준비 중이에요.' }));
    const D = G.decorOf(S);
    for (const [kind, title] of G.DECOR_KINDS) {
      box.append(head(`꾸미기 · ${title}`));
      for (const k in G.DECOR) {
        const d = G.DECOR[k]; if (d.kind !== kind) continue;
        const n = D.own[k] || 0, m = D.put.filter((p) => p.id === k).length;
        box.append(row(d.name, d.note + (n || m ? ` 보관함 ${n}개, 수조 ${m}개.` : ''), `${d.price}코인`, () => done(G.buyDecor(S, k, now) ? `${G.josa(d.name, '을', '를')} 샀어요. 꾸미기에서 놓을 수 있어요.` : '', 'good', 'buy'), { off: S.coins < d.price }));
      }
    }
    return box;
  }

  function decorTab(S) {
    const box = h('div', {}), D = G.decorOf(S), full = D.put.length >= G.DECOR_MAX;
    box.append(h('p', { class: 'sub', text: `수조에 놓은 장식 ${D.put.length}/${G.DECOR_MAX}개. 놓기를 누른 뒤 화면을 끌어 자리를 정해요. 굴 앞길과 바위 위에는 놓을 수 없고, 갯가재는 장식을 피해 다녀요.` }));
    box.append(head('보관함'));
    const own = Object.keys(G.DECOR).filter((k) => D.own[k] > 0);
    if (!own.length) box.append(row('보관함이 비어 있어요', '상점에서 산호, 해초, 조개껍데기, 바위를 살 수 있어요.', '상점', () => show('shop')));
    for (const k of own) box.append(row(`${G.DECOR[k].name} · ${D.own[k]}개`, full ? '수조가 가득 찼어요. 먼저 하나를 꺼내 주세요.' : G.DECOR[k].note, '놓기', () => ctx.placeDecor(k), { off: full, strong: true }));
    box.append(head('수조에 놓은 장식'));
    if (!D.put.length) box.append(h('p', { class: 'sub', text: '아직 놓은 장식이 없어요.' }));
    for (const p of D.put) {
      const d = G.DECOR[p.id]; if (!d) continue;
      box.append(h('div', { class: 'row' }, h('div', { class: 'what' }, h('b', { text: d.name })),
        h('button', { class: 'act', text: '옮기기', onclick: () => ctx.moveDecor(p.n) }),
        h('button', { class: 'act', text: '꺼내기', onclick: () => { if (ctx.takeDecor(p.n)) toast(`${G.josa(d.name, '을', '를')} 보관함에 넣었어요.`); } })));
    }
    return box;
  }

  function streakLine(S, now) {
    const k = G.streakInfo(S, now), left = k.next - k.days;
    const head = k.days ? `${k.days}일 연속으로 풀었어요.` + (k.today ? '' : ' 오늘도 풀면 기록이 이어져요.') : '매일 풀면 연속 기록이 쌓여요.';
    return `${head} ${k.next}일째에 ${k.bonus}코인을 더 받아요` + (k.days ? ` (${left}일 남음).` : '.');
  }
  function quizTab(S, now) {
    const box = h('div', { class: 'quiz' });
    const left = G.quizLeft(S, now);
    if (!quiz) {
      box.append(h('p', { class: 'sub', text: '구구단 세 문제를 모두 맞히면 1코인을 받아요. 하루에 세 번까지 받을 수 있고, 틀려도 횟수는 줄지 않아요. 한 문제에 세 번까지 답할 수 있고, 세 번 틀리면 새 문제 셋으로 처음부터 다시 풀어요.' }));
      box.append(h('p', { class: 'big', text: left ? `오늘 ${left}번 남았어요` : '오늘은 다 풀었어요' }));
      box.append(h('p', { class: 'streak', text: streakLine(S, now) }));
      box.append(h('button', { class: 'act strong wide', text: left ? '시작' : '내일 다시 만나요', disabled: !left, onclick: () => newSet() }));
      return box;
    }
    if (quiz.result) {
      const r = quiz.result;
      if (r.win) {
        box.append(h('p', { class: 'big', text: '모두 맞혔어요. 1코인!' }));
        if (r.bonus) box.append(h('p', { class: 'bonus', text: `${r.streak}일 연속! ${r.bonus}코인을 더 받았어요.` }));
        box.append(h('ul', { class: 'review' }, quiz.qs.map((q) => h('li', { class: 'ok', text: `${q.a} × ${q.b} = ${q.a * q.b}` }))));
        box.append(h('p', { class: 'streak', text: streakLine(S, now) }));
        box.append(h('button', { class: 'act strong wide', text: left ? '한 번 더' : '닫기', onclick: () => { quiz = null; render(); } }));
      } else {
        const q = quiz.qs[quiz.i];
        box.append(h('p', { class: 'big', text: '세 번 틀렸어요' }));
        box.append(h('ul', { class: 'review' }, h('li', { class: 'no', text: `${q.a} × ${q.b} = ${q.a * q.b}` })));
        box.append(h('p', { class: 'sub', text: '횟수는 줄지 않았어요. 새 문제 셋으로 처음부터 다시 풀어요.' }));
        box.append(h('button', { class: 'act strong wide', text: '새 문제로 다시 풀기', onclick: () => newSet() }));
      }
      return box;
    }
    const q = quiz.qs[quiz.i];
    box.append(h('p', { class: 'sub', text: `${quiz.i + 1} / 3` }));
    box.append(h('p', { class: 'question', 'aria-live': 'polite' }, `${q.a} × ${q.b} = `, h('b', { class: quiz.show ? (quiz.show.ok ? 'ok' : 'no') : '', text: quiz.cur || '?' })));
    box.append(h('p', { class: 'feedback', text: quiz.show ? (quiz.show.ok ? '맞았어요!' : `아쉬워요. 다시 해 보세요. 기회가 ${3 - quiz.wrong}번 남았어요.`) : quiz.wrong ? `남은 기회 ${3 - quiz.wrong}번` : '\u00a0' }));
    const pad = h('div', { class: 'pad' });
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '지움', '0', '확인']) pad.append(h('button', { class: 'key' + (k === '확인' ? ' go' : ''), text: k, disabled: !!quiz.show, onclick: () => press(k) }));
    box.append(pad);
    return box;
  }
  function newSet() { const S = ctx.S, qs = S && G.startQuiz(S, ctx.now()); quiz = qs ? { qs, i: 0, cur: '', show: null, wrong: 0, result: null } : null; render(); }
  function press(k) {
    const S = ctx.S; if (!quiz || quiz.result || quiz.show) return;
    if (k === '지움') quiz.cur = quiz.cur.slice(0, -1);
    else if (k === '확인') {
      if (!quiz.cur) return;
      const q = quiz.qs[quiz.i], ok = parseInt(quiz.cur, 10) === q.a * q.b, set = quiz;
      G.quizAnswer(S, ctx.now(), q, ok, quiz.wrong === 0);
      if (!ok) quiz.wrong++;
      ctx.sfx(ok ? 'right' : 'wrong');
      if (!ok && quiz.wrong >= 3) { quiz.result = { win: false }; ctx.changed(); render(); return; }          // the answer is shown, then a fresh set
      quiz.show = { ok };
      setTimeout(() => {
        if (quiz !== set) return;
        quiz.show = null; quiz.cur = '';
        if (ok) {
          quiz.i++; quiz.wrong = 0;
          if (quiz.i >= 3) {
            quiz.i = 2; quiz.result = G.winQuiz(S, ctx.now()) || { win: true, bonus: 0, streak: 0 }; ctx.changed();
            toast(quiz.result.bonus ? `1코인과 연속 보상 ${quiz.result.bonus}코인을 받았어요.` : '1코인을 받았어요.', 'good'); ctx.sfx(quiz.result.bonus ? 'bonus' : 'coin');
          }
        }
        render();
      }, ok ? 700 : 1300);
      if (!ok) ctx.changed();
    } else if (quiz.cur.length < 2) quiz.cur += k;
    render();
  }
  addEventListener('keydown', (e) => {
    if (!open || tab !== 'quiz' || !quiz || quiz.result) return;
    if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('지움'); else if (e.key === 'Enter') press('확인'); else return;
    e.preventDefault();
  });

  function logTab(S) {
    const box = h('div', {});
    if (!S.log.length) box.append(h('p', { class: 'sub', text: '아직 기록이 없어요.' }));
    box.append(h('ul', { class: 'log' }, S.log.slice().reverse().slice(0, 80).map((l) => h('li', { class: l.k }, h('time', { text: fmtTime(l.t) }), h('span', { text: l.m })))));
    return box;
  }

  // ---------- frame ----------
  function hudDraw() {
    const S = ctx.S; hud.hidden = !S; $('btnCare').hidden = !S; $('btnFeed').hidden = !S; if (!S) return;
    const now = ctx.now();
    $('coinN').textContent = S.coins;
    const todo = G.todo(S, now), key = todo.slice(0, 2).map((t) => t.text).join('|'), chips = $('chips');
    if (chips.dataset.key !== key) {
      chips.dataset.key = key; chips.replaceChildren();
      const TAB_OF = { feed: 'food' };
      todo.slice(0, 2).forEach((t) => chips.append(h('button', { class: 'chip', text: t.text, onclick: () => show(TAB_OF[t.id] || 'care') })));
    }
    const other = S.tanks && S.tanks.length ? G.tankList(S, now).find((x) => !x.on) : null, sw = $('tankSw');
    sw.hidden = !other;
    if (other) { $('tankN').textContent = other.name || G.SPECIES[other.species].name; sw.classList.toggle('alert', other.todo > 0); sw.dataset.id = other.id; }
    hud.classList.toggle('todo', todo.length > 0 || !!(other && other.todo));
    $('btnCare').classList.toggle('alert', todo.length > 0);
    $('btnLight').setAttribute('aria-pressed', G.lampOn(S, now) ? 'true' : 'false');
  }
  function render() {
    hudDraw();
    const S = ctx.S; if (!S || !open) return;
    const now = ctx.now();
    tabsEl.replaceChildren(...TABS.map(([id, name]) => h('button', { role: 'tab', 'aria-selected': id === tab ? 'true' : 'false', text: name, onclick: () => show(id) })));
    const top = pane.scrollTop;
    const body = tab === 'state' ? stateTab(S, now) : tab === 'food' ? foodTab(S) : tab === 'care' ? careTab(S, now) : tab === 'decor' ? decorTab(S) : tab === 'shop' ? shopTab(S, now) : tab === 'quiz' ? quizTab(S, now) : logTab(S);
    pane.replaceChildren(body); pane.scrollTop = top;
  }
  // called on a timer: keep the open tab current without rebuilding the ones the keeper is tapping in
  function refresh() { if (open && (tab === 'state' || tab === 'care' || tab === 'log') && !askReset) render(); else hudDraw(); }
  refresh.hud = hudDraw;
  function show(id) { if (!ctx.S) return; if (id && id !== tab) { tab = id; pane.scrollTop = 0; } const was = open; open = true; panel.hidden = false; document.body.classList.add('panel-open'); if (!was) dispatchEvent(new Event('resize')); render(); }
  function hide() { if (!open) return; open = false; panel.hidden = true; document.body.classList.remove('panel-open'); dispatchEvent(new Event('resize')); }
  $('btnCare').addEventListener('click', () => (open ? hide() : show()));
  $('btnClose').addEventListener('click', hide);
  $('btnFeed').addEventListener('click', () => show('food'));
  $('tankSw').addEventListener('click', () => { const id = +$('tankSw').dataset.id; if (id) ctx.switchTank(id); });
  $('coin').addEventListener('click', () => show('quiz'));

  // ---------- dialogs ----------
  function closeModal() { modal.hidden = true; modal.replaceChildren(); }
  function welcome(second = false) {
    let species = 'peacock', speed = 2;
    const nameIn = h('input', { id: 'petName', type: 'text', maxlength: '8', placeholder: '이름 (없어도 돼요)', autocomplete: 'off' });
    const draw = () => {
      const card = h('div', { class: 'card' });
      card.append(h('h2', { text: second ? '두 번째 수조' : '갯가재 맞이하기' }), h('p', { class: 'sub', text: second ? `수조를 하나 더 놓고 어린 갯가재를 데려와요. ${G.TANK_COST}코인이 들어요. 지금 수조와 갯가재는 그대로 있어요.` : '어린 갯가재 한 마리를 데려와 돌봐요. 먹이와 장비는 구구단으로 번 코인으로 마련해요.' }));
      card.append(head('종류'));
      const all = Object.entries(G.SPECIES);
      card.append(h('div', { class: 'pick' }, all.filter(([, sp]) => !sp.soon).map(([id, sp]) => h('button', { class: 'opt', 'aria-pressed': id === species ? 'true' : 'false', onclick: () => { species = id; draw(); } },
        h('b', { text: sp.name }), h('small', { text: sp.note })))));
      const soon = all.filter(([, sp]) => sp.soon).map(([, sp]) => sp.name);
      if (soon.length) card.append(h('p', { class: 'sub', text: `${soon.join(', ')}는 준비 중이에요.` }));
      card.append(head('성장 속도'));
      card.append(h('div', { class: 'seg' }, [1, 2, 3].map((v) => h('button', { 'aria-pressed': v === speed ? 'true' : 'false', text: `${v}배`, onclick: () => { speed = v; draw(); } }))));
      card.append(h('p', { class: 'sub', text: speed === 1 ? '실제와 같아요. 첫 탈피까지 3주쯤 걸려요.' : speed === 2 ? '첫 탈피까지 열흘쯤 걸려요.' : '첫 탈피까지 일주일쯤 걸려요.' }));
      card.append(head('이름'), nameIn);
      if (ctx.fragile && !second) card.append(h('p', { class: 'sub warn', text: '이 링크로 열면 아이폰, 아이패드, 사파리에서는 브라우저를 완전히 닫을 때 저장이 사라질 수 있어요.' }));
      card.append(h('button', { class: 'act strong wide', text: second ? `${G.TANK_COST}코인으로 시작하기` : '시작하기', onclick: () => { const name = nameIn.value.trim().slice(0, 8); closeModal(); if (second) { hide(); ctx.addTank({ species, speed, name }); } else ctx.newGame({ species, speed, name }); } }));
      if (second) card.append(h('button', { class: 'act wide', text: '그만두기', onclick: closeModal }));
      modal.replaceChildren(card); modal.hidden = false;
    };
    draw();
  }
  function away(notes, ms) {
    const card = h('div', { class: 'card' });
    card.append(h('h2', { text: '자리를 비운 동안' }), h('p', { class: 'sub', text: `${ago(ms).replace(' 전', '')} 동안 있었던 일이에요.` }));
    card.append(h('ul', { class: 'log' }, notes.slice(-8).map((l) => h('li', { class: l.k }, h('time', { text: fmtTime(l.t) }), h('span', { text: (l.tank ? `${l.who}의 수조: ` : '') + l.m })))));
    card.append(h('button', { class: 'act strong wide', text: '수조 보기', onclick: closeModal }));
    modal.replaceChildren(card); modal.hidden = false;
  }

  // HUD fades with the other buttons when nothing is touched
  let hideT = 0;
  const wake = () => { hud.classList.remove('idle'); clearTimeout(hideT); hideT = setTimeout(() => hud.classList.add('idle'), 6000); };
  ['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach((ev) => addEventListener(ev, wake, { passive: true })); wake();

  return { render, refresh, toast, show, hide, welcome, away, get open() { return open; } };
}
