// What this device is drawn with, the lighter tiers the page falls back to when drawing fails, and a readout the
// person can screenshot. A phone or tablet shares its memory between the page and the GPU: a large screen drawn at full
// density with HDR multisampled buffers can exceed it, and then the browser drops the drawing context and the canvas
// goes black while the rest of the page keeps running.
const KEY = 'mantis-tank-gfx-v1';
const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const ua = navigator.userAgent || '';

function read() { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (_) { return {}; } }
function write(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return (JSON.parse(localStorage.getItem(KEY)) || {}).at === o.at; } catch (_) { return false; } }

const saved = TEST ? {} : read();
let tier = Math.max(0, Math.min(2, saved.tier | 0)), why = saved.why || '';
// the last start never reached a steady picture: the system closed the page while it was loading
if (saved.boot && Date.now() - saved.boot < 10 * 60000 && tier < 2) { tier++; why = '불러오는 중에 페이지가 꺼졌어요'; }
if (params.has('gfx')) { tier = Math.max(0, Math.min(2, +params.get('gfx') | 0)); why = '시험'; }

export const TIER = tier;                 // 0 full, 1 light (smaller buffers and textures), 2 lightest (no multisampling)
export const WHY = why;
export const touchApple = /iP(hone|ad|od)/.test(ua) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || ua));
export const mobile = touchApple || /Android/.test(ua) || matchMedia('(pointer: coarse)').matches;
export const PROFILE = {
  tex: TIER >= 1 ? 0.5 : 1,               // model and sand texture scale
  shadow: TIER >= 1 ? 1024 : 2048,
  cube: TIER >= 1 ? 384 : 768,
  caustics: TIER >= 1 ? 512 : 1024,
};

const rec = { tier: TIER, why: WHY, at: Date.now() };
if (!TEST) write({ ...rec, boot: Date.now() });
let settledOnce = false;
let frozen = false;                       // a new tier was just written: leave it alone
function clearBoot() { if (!TEST && !frozen) write({ ...rec, at: Date.now() }); }
/** the picture has been up for a while: this start counts as good */
export function settled() { if (!settledOnce) { settledOnce = true; clearBoot(); } }
addEventListener('pagehide', clearBoot);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearBoot(); });

// Bytes of buffer per pixel the scene is drawn at: HDR colour (8) and depth (4) per sample, their resolved copies when
// multisampled, and the bloom chain (2.7). The canvas with its depth costs 8 for each of its own pixels. When the canvas
// is larger than the scene, the finished picture is first kept at scene size for the enlarging pass (4).
const scenePx = (msaa) => 12 * Math.max(msaa, 1) + (msaa > 0 ? 12 : 0) + 2.7;
export function rtBytes(px, msaa, outPx = px) { return px * scenePx(msaa) + (outPx > px * 1.08 ? px * 4 : 0) + Math.max(px, outPx) * 8; }
export const UPMAX = 1.6;                 // the most the picture is enlarged, per side: beyond it the result looks processed

/** the pixel density and sample count that fit this device's memory, given what the quality setting asks for */
export function fit(cssW, cssH, dpr, msaa, pref) {
  const css = Math.max(1, cssW * cssH);
  if (TIER === 0 && !mobile) return { dpr, out: dpr, msaa };
  // megabytes of render targets: phones keep what they had; a tablet's larger screen gets the same total, not 2.7 times it
  const cap = (TIER === 2 ? 34 : TIER === 1 ? 70 : pref === 'max' ? 260 : css > 0.8e6 ? 150 : 190) * 1e6;
  const tryMsaa = TIER === 2 ? [0] : TIER === 1 ? [Math.min(msaa, 2)] : [msaa, Math.min(msaa, 2)];
  for (const m of tryMsaa) if (rtBytes(css * dpr * dpr, m) <= cap) return { dpr, out: dpr, msaa: m };
  const m = tryMsaa[tryMsaa.length - 1];
  // The picture does not fit at this density. Keep the canvas at it and draw the scene with fewer pixels, enlarged in
  // the last pass, as long as that is a modest enlargement. Where it would not be (the lighter tiers), the canvas alone
  // would take most of the budget, and a smaller canvas drawn directly is the better use of it.
  const outPx = css * dpr * dpr, scene = (cap - outPx * 8) / (scenePx(m) + 4);
  if (TIER === 0 && scene > 0 && outPx / scene <= UPMAX * UPMAX) return { dpr: Math.sqrt(scene / css), out: dpr, msaa: m };
  const d = Math.max(Math.min(dpr, 0.75), Math.min(dpr, Math.sqrt(cap / rtBytes(css, m))));
  return { dpr: d, out: d, msaa: m };
}

// ---------- telling the person ----------
let box = null;
function show(text, button) {
  if (!box) {
    box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:20;display:grid;place-items:center;padding:20px;background:rgba(2,8,10,.82);overflow:auto;';
    document.body.append(box);
  }
  box.textContent = '';
  const card = document.createElement('div');
  card.style.cssText = 'max-width:560px;width:100%;padding:18px 18px 16px;border-radius:16px;background:#0b1a20;border:1px solid rgba(255,255,255,.14);color:#e8f1f2;font-size:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;-webkit-user-select:text;user-select:text;';
  card.textContent = text;
  if (button) {
    const b = document.createElement('button');
    b.textContent = button.text;
    b.style.cssText = 'display:block;margin:14px 0 0 auto;height:42px;padding:0 18px;border-radius:12px;border:1px solid rgba(111,208,216,.7);background:rgba(111,208,216,.2);color:inherit;font:inherit;font-weight:600;';
    b.addEventListener('click', button.run);
    card.append(b);
  }
  box.append(card);
}
function hide() { if (box) { box.remove(); box = null; } }

// ---------- watching the drawing ----------
let R = null, failing = false, lost = 0, lastErr = '', fbState = '', reloadOnShow = false, shownAt = Date.now();
let glInfo = null, buf = [0, 0];           // kept from while the context was alive, for a readout after it is gone
function readGl() {
  const gl = R.renderer.getContext();
  if (gl.isContextLost()) return;
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  if (gl.drawingBufferWidth > 300) buf = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  glInfo = { gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), tex: gl.getParameter(gl.MAX_TEXTURE_SIZE), samples: gl.getParameter(gl.MAX_SAMPLES),
    f: !!gl.getExtension('EXT_color_buffer_float'), hf: !!gl.getExtension('EXT_color_buffer_half_float') };
}
const GLERR = { 0x0500: 'INVALID_ENUM', 0x0501: 'INVALID_VALUE', 0x0502: 'INVALID_OPERATION', 0x0505: 'OUT_OF_MEMORY', 0x0506: 'INVALID_FRAMEBUFFER_OPERATION', 0x9242: 'CONTEXT_LOST' };

/** { renderer, post, canvas, state: () => ({ dpr, msaa, pref, level }) } */
export function attach(o) {
  R = o;
  try { readGl(); } catch (_) {}
  o.canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); lost++;
    // a tab left in the background loses its context for no fault of the page: just start again when it is back
    if (document.hidden || Date.now() - shownAt < 1500) reloadOnShow = true; else fail('그리기 장치가 꺼졌어요 (WebGL context lost)');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    shownAt = Date.now();
    if (reloadOnShow && !TEST) location.reload();
  });
  if (params.has('diag')) setTimeout(() => showDiag(), 3000);
}

/** drawing failed: remember a lighter tier and start again with it, or say plainly that it cannot be drawn here */
export function fail(reason) {
  if (failing || TEST) return;
  failing = true; frozen = true;
  const info = diag();
  const next = TIER + 1;
  const ok = write({ tier: Math.min(next, 2), why: reason, at: Date.now() });
  if (next <= 2 && ok && !params.has('gfx')) {
    show(`화면을 그리지 못해 더 가벼운 화질로 다시 엽니다.\n${reason}`);
    setTimeout(() => location.reload(), 1800);
  } else {
    show(`이 기기에서는 3D 화면을 그리지 못했어요.\n${reason}\n\n이 화면을 캡처해 보내 주시면 원인을 찾는 데 도움이 됩니다.\n\n${info}`, { text: '다시 시도', run: () => location.reload() });
  }
}

/** called on a few early frames, right after the picture was drawn: catches failures that raise no event */
export function probe(light) {
  if (!R || failing || TEST) return;
  const { renderer, post } = R, gl = renderer.getContext();
  if (gl.isContextLost()) return;                       // the event above deals with it
  try { readGl(); } catch (_) {}
  let e = gl.getError(), n = 0, bad = '';
  while (e && n++ < 8) { const name = GLERR[e] || '0x' + e.toString(16); lastErr = name; if (e === 0x0505 || e === 0x0506) bad = name; e = gl.getError(); }
  if (bad) return fail(`그래픽 메모리가 모자라요 (GL_${bad})`);
  try {
    const p = renderer.properties.get(post.sceneRT), st = [];
    for (const k of ['__webglMultisampledFramebuffer', '__webglFramebuffer']) {
      if (!p[k]) continue;
      renderer.state.bindFramebuffer(gl.FRAMEBUFFER, p[k]);
      const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      st.push(s === gl.FRAMEBUFFER_COMPLETE ? 'ok' : '0x' + s.toString(16));
    }
    renderer.setRenderTarget(null); renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null);
    fbState = st.join('/');
    if (st.some((s) => s !== 'ok')) return fail(`그리기 버퍼를 만들지 못했어요 (framebuffer ${fbState})`);
    // a lit tank is never black from corner to corner
    if (light > 0.6) {
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4); let top = 0;
      for (let j = 1; j <= 5; j++) for (let i = 1; i <= 5; i++) { gl.readPixels(Math.floor(w * i / 6), Math.floor(h * j / 6), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); top = Math.max(top, px[0], px[1], px[2]); }
      if (top < 8) return fail('화면이 검게만 그려져요 (black frame)');
    }
  } catch (err) { lastErr = String(err && err.message || err).slice(0, 80); }
}

/** what a bug report needs, as plain text */
export function diag() {
  const L = [];
  try {
    const s = R ? R.state() : {};
    L.push(`단계 ${TIER}${WHY ? ' (' + WHY + ')' : ''} · 화질 ${s.pref || '?'} · 낮춤 ${s.level || 0}`);
    L.push(`화면 ${innerWidth}×${innerHeight} · 기기 밀도 ${(devicePixelRatio || 1).toFixed(2)} · 그리는 밀도 ${(s.dpr || 0).toFixed(2)} · MSAA ${s.msaa}`);
    if (s.fps) L.push(`초당 그리기 약 ${Math.round(s.fps)}회 (목표 ${s.want})`);
    if (R) {
      const gl = R.renderer.getContext(), g = (readGl(), glInfo) || {};
      const sw = R.post.w || buf[0], sh = R.post.h || buf[1], grown = buf[0] > sw * 1.04;
      L.push(`그림 ${buf[0]}×${buf[1]}${grown ? ` (장면 ${sw}×${sh}을 키움)` : ''} · 버퍼 약 ${Math.round(rtBytes(sw * sh, s.msaa || 0, buf[0] * buf[1]) / 1e6)}MB · 텍스처 ${R.renderer.info.memory.textures}개`);
      L.push(`GPU ${g.gpu || '?'}`);
      L.push(`최대 텍스처 ${g.tex || '?'} · 최대 샘플 ${g.samples || '?'} · float ${g.f ? 'O' : 'X'} · half ${g.hf ? 'O' : 'X'}`);
      L.push(`꺼짐 ${lost}회${gl.isContextLost() ? ' (지금 꺼져 있음)' : ''} · 버퍼 상태 ${fbState || '-'} · 오류 ${lastErr || '없음'}`);
    }
  } catch (err) { L.push('진단 중 오류: ' + String(err && err.message || err).slice(0, 80)); }
  const v = /Version\/([\d.]+)/.exec(ua) || /(?:CriOS|Chrome|Firefox|FxiOS)\/([\d.]+)/.exec(ua);
  L.push(`${touchApple ? '애플 터치 기기' : mobile ? '터치 기기' : '컴퓨터'} · 브라우저 ${v ? v[0] : '?'} · 화면 ${screen.width}×${screen.height}`);
  return L.join('\n');
}
export function showDiag() { show(`진단 정보\n\n${diag()}`, { text: '닫기', run: hide }); }

/** the person asks for the full picture again after a fallback */
export function resetTier() { frozen = true; if (write({ tier: 0, why: '', at: Date.now() })) location.reload(); else frozen = false; }
