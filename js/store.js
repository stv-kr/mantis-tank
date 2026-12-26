// Saving: this browser's localStorage first, with the account's private artifact storage as a backup when it is offered.
import { CLOUD } from './config.js';
const KEY = 'mantis-tank-save-v1';
let cloudDoc = null, cloudReady = false, cloudBusy = false, cloudNext = null;

export function loadLocal() { try { const s = localStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch (_) { return null; } }
let asked = false;
export function saveLocal(S) {
  // ask the browser once to keep this site's data rather than clear it when space runs short
  if (!asked) { asked = true; try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (_) {} }
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (_) { return false; }
}
// small per-device settings (picture quality), kept apart from the game itself
export function getPref(k) { try { return localStorage.getItem('mantis-tank-' + k); } catch (_) { return null; } }
export function setPref(k, v) { try { localStorage.setItem('mantis-tank-' + k, v); } catch (_) {} }
export function clearLocal() { try { localStorage.removeItem(KEY); } catch (_) {} }

// State handed over by the host when the page is republished while open.
export function hotData() {
  return new Promise((res) => {
    const h = window.claude && window.claude.hot;
    if (!h || !h.ready) return res(h && h.data && h.data.v ? h.data : null);
    let done = false; const fin = (d) => { if (!done) { done = true; res(d && d.v ? d : null); } };
    try { h.ready(fin); } catch (_) { fin(null); }
    setTimeout(() => fin(null), 1200);
  });
}
export function hotWatch(get) { try { const h = window.claude && window.claude.hot; if (h && h.snapshot) h.snapshot(() => get()); } catch (_) {} }

// Resolves with the saved game from the account store, or null. Writes are only allowed after a definite answer.
export async function loadCloud() {
  try {
    if (!CLOUD || !window.claude || !window.claude.use) return null;
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    if (!db || !user) return null;
    const id = await user.id(); if (!id) return null;
    cloudDoc = db.doc('data/users/' + id + '/save');
    const snap = await cloudDoc.get();
    if (snap && snap.metadata && snap.metadata.fromCache) return snap.exists ? snap.data() : null;   // unsure: do not write yet
    cloudReady = true;
    return snap && snap.exists ? JSON.parse(JSON.stringify(snap.data())) : null;
  } catch (_) { return null; }
}
export function saveCloud(S) {
  if (!cloudDoc || !cloudReady) return;
  if (cloudBusy) { cloudNext = S; return; }
  cloudBusy = true;
  const data = JSON.parse(JSON.stringify(S));
  Promise.resolve().then(() => cloudDoc.set(data)).catch(() => {}).then(() => { cloudBusy = false; if (cloudNext) { const n = cloudNext; cloudNext = null; saveCloud(n); } });
}

// True where a save made here may not outlast the browser: Safari and every iPhone or iPad browser keep the storage of a page
// shown inside another site's page only until the browser is closed.
export function saveIsFragile() {
  let framed = false; try { framed = window.top !== window.self; } catch (_) { framed = true; }
  if (CLOUD || !framed) return false;
  const ua = navigator.userAgent || '';
  const appleTouch = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const safari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|OPR\/|Android/.test(ua);
  return appleTouch || safari;
}
export const cloudOn = CLOUD;
