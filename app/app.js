'use strict';
/* ================= utils ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtDate = s => parseYmd(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}${m ? ':' + pad(m) : ''}${h < 12 ? ' a.m.' : ' p.m.'}`; };
const fmtClock = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
const fmtHM = ms => { const m = Math.round(ms / 60000); const h = Math.floor(m / 60); return h ? `${h}h ${pad(m % 60)}m` : `${m}m`; };
const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const localISO = d => `${ymd(d)}T${hhmm(d)}:00`;

async function api(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { status: r.status, code: j.code });
  return j;
}

let toastT;
let toastUndo = null;
function toast(msg, ms, undo) {
  const t = $('#toast'); t.textContent = msg; toastUndo = undo || null;
  if (undo) { const b = document.createElement('button'); b.className = 'tundo'; b.textContent = 'Undo'; b.onclick = () => { const f = toastUndo; toastUndo = null; t.classList.remove('on'); if (f) f(); }; t.append(b); }
  t.classList.toggle('hasundo', !!undo); t.classList.add('on'); clearTimeout(toastT);
  toastT = setTimeout(() => { t.classList.remove('on'); toastUndo = null; }, ms || (undo ? 8000 : 2600));
}
// Deleting asks nothing: it happens, and the message has Undo for a few seconds (it puts back the parts of your data it touched).
function undoable(msg, keys, fn) {
  const snap = {}; for (const k of [...keys, 'teamDel']) snap[k] = S[k] === undefined ? undefined : JSON.stringify(S[k]);
  if (fn() === false) return; save();
  toast(msg, 8000, () => { for (const [k, v] of Object.entries(snap)) S[k] = v === undefined ? undefined : JSON.parse(v); save(); closeDrawer(); renderView(); toast('Put back'); });
}

// Podium's own question box (the desktop app has no browser prompt()). Answers true or false; with `fields`
// ([label, value, placeholder] each) it answers the typed values, or null if you cancel or leave one empty.
function pdAsk(title, { body = '', ok = 'OK', danger, fields } = {}) {
  return new Promise(res => {
    const box = document.createElement('dialog'); box.className = 'askbox'; box.setAttribute('aria-labelledby', 'askH');
    box.innerHTML = `<form method="dialog" autocomplete="off"><h2 id="askH">${esc(title)}</h2>${body ? `<p>${esc(body)}</p>` : ''}
      ${(fields || []).map(([l, v, ph]) => `<label><span class="lbl">${esc(l)}</span><input value="${esc(v || '')}" placeholder="${esc(ph || '')}" maxlength="80" spellcheck="false" required></label>`).join('')}
      <div class="actions"><button type="button" class="btn" data-no>Cancel</button><button class="btn ${danger ? 'danger' : 'solid'}" data-yes>${esc(ok)}</button></div></form>`;
    let ans = fields ? null : false;
    box.addEventListener('keydown', e => e.stopPropagation()); // page keys stay quiet while it's open
    box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-no]')) box.close(); });
    $('form', box).addEventListener('submit', e => {
      e.preventDefault(); e.stopPropagation();
      const v = $$('input', box).map(i => i.value.trim()), empty = v.indexOf(''); if (empty >= 0) return $$('input', box)[empty].focus();
      ans = fields ? v : true; box.close();
    });
    box.addEventListener('close', () => { box.remove(); res(ans); });
    document.body.append(box); box.showModal();
    const i = $('input', box); if (i) i.select(); else $(danger ? '[data-no]' : '[data-yes]', box).focus();
  });
}

function seg(name, opts, val) {
  return `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === val ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}
const segVal = el => ($('button.on', el) || {}).dataset?.v;
// generic segmented-control clicks
document.addEventListener('click', e => {
  const b = e.target.closest('.seg button'); if (!b) return;
  $$('button', b.parentElement).forEach(x => x.classList.toggle('on', x === b));
});

/* ================= state ================= */
const DEFAULT = () => ({
  version: 1, tasks: [], boards: [], nodes: [], edges: [], sessions: [], timer: null, deletedEvents: [],
  settings: { pushCalendar: 'primary', pushTasks: true, hiddenCals: [], weeklyGoal: 10, cats: [{ id: 'debate', name: 'Debate' }, { id: 'school', name: 'School' }, { id: 'work', name: 'Work' }, { id: 'other', name: 'Personal' }] },
});
let S = DEFAULT();
const G = { configured: false, connected: false, events: [], calendars: [], lastSync: null, syncing: false, error: null, range: null };
const ui = { cardQ: '', cardSide: '', cardRes: null, view: 'tasks', taskFilter: 'all', showDone: false, calMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1), boardId: null, sel: null, mapQuery: '', drawer: null };

let saveT, pending = false, saving = false;
// Which workspace is open: '' = your own; a team workspace's id otherwise (workspaces.js). Each window keeps its own.
const WS_KEY = 'podium-ws';
const wsCur = () => { try { return sessionStorage.getItem(WS_KEY) ?? localStorage.getItem(WS_KEY) ?? ''; } catch { return ''; } };
const wsQ = () => wsCur() ? '?ws=' + encodeURIComponent(wsCur()) : '';
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('debate-desk') : null;
function save() {
  pending = true; clearTimeout(saveT);
  saveT = setTimeout(flush, 250);
}
// Wait until every change is on disk (used before updating or quitting).
async function settle() { clearTimeout(saveT); for (let i = 0; i < 100 && (saving || pending); i++) { if (!saving && pending) await flush(); else await new Promise(r => setTimeout(r, 50)); } }
async function flush() {
  if (saving) { saveT = setTimeout(flush, 100); return; }
  saving = true; pending = false;
  try {
    const strs = stateStrs(S);
    const r = await fetch('./api/state' + wsQ(), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{' + Object.entries(strs).map(([k, v]) => JSON.stringify(k) + ':' + v).concat(Number.isFinite(S._rev) ? ['"_rev":' + S._rev] : []).join(',') + '}' });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409 && j.state) { mergeState(strs, j.state, j.rev); saving = false; return flush(); } // another window saved first
    if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { code: j.code });
    if (Number.isFinite(j.rev)) S._rev = j.rev;
    BASE = strs; bc && bc.postMessage('saved');
  }
  catch (e) { toast(saveErr(e), 6000); pending = true; }
  saving = false;
}
// Two windows (or a window and a team sync) can change the data at once. Each save says which version it started
// from; if another save came first, the changes are merged: what only one side changed is kept from that side, and
// lists of things (tasks, flows, notes…) are merged item by item.
let BASE = null; // the data as last loaded or saved, one JSON string per part
const stateStrs = o => { const m = {}; for (const k of Object.keys(o)) if (k !== '_rev' && o[k] !== undefined) m[k] = JSON.stringify(o[k]); return m; };
function mergeVal(mine, base, theirs) {
  const js = JSON.stringify;
  if (Array.isArray(mine) && Array.isArray(theirs) && mine.concat(theirs).every(x => x && typeof x === 'object' && x.id != null)) {
    const B = new Map((Array.isArray(base) ? base : []).filter(x => x && x.id != null).map(x => [x.id, js(x)])), M = new Map(mine.map(x => [x.id, x])), T = new Set(theirs.map(x => x.id)), out = [];
    for (const t of theirs) {
      const m = M.get(t.id), b = B.get(t.id); if (m === undefined) { if (b === undefined || js(t) !== b) out.push(t); continue; }
      const mj = js(m), tj = js(t);
      // both sides changed the same item: merge it field by field instead of keeping one whole copy
      out.push(mj === b || mj === tj ? t : tj === b ? m : mergeVal(m, b === undefined ? undefined : JSON.parse(b), t));
    }
    for (const m of mine) if (!T.has(m.id) && (!B.has(m.id) || js(m) !== B.get(m.id))) out.push(m);
    return out;
  }
  if (mine && theirs && typeof mine === 'object' && typeof theirs === 'object' && !Array.isArray(mine) && !Array.isArray(theirs)) {
    const out = {}, b = base && typeof base === 'object' ? base : {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) { const m = js(mine[k]), t = js(theirs[k]), o = js(b[k]); const v = m === o ? theirs[k] : t === o || m === t ? mine[k] : mergeVal(mine[k], b[k], theirs[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  return mine;
}
function mergeState(strs, theirs, rev) {
  const base = BASE || {};
  for (const k of new Set([...Object.keys(strs), ...Object.keys(theirs)])) {
    if (k === '_rev') continue;
    const mine = strs[k], o = base[k], t = theirs[k] === undefined ? undefined : JSON.stringify(theirs[k]);
    if (mine === o) { if (theirs[k] === undefined) delete S[k]; else S[k] = theirs[k]; }
    else if (t !== o && mine !== undefined && t !== undefined) S[k] = mergeVal(S[k], o === undefined ? undefined : JSON.parse(o), theirs[k]);
  }
  S._rev = rev; BASE = stateStrs(theirs); pending = true;
  try { if (!document.activeElement?.closest('input,textarea,select,[contenteditable]')) renderView(); } catch { }
}
// another window of the app saved: reload so the two never overwrite each other
bc && (bc.onmessage = async () => {
  if (pending || saving || drag) return;
  try { await load(); if (!document.activeElement?.closest('input,textarea,select,[contenteditable]')) renderView(); } catch { }
});
// A window closing with changes not yet saved sends only the parts it changed, so it can't put an old copy of
// everything over what another window saved meanwhile.
window.addEventListener('beforeunload', () => {
  if (!pending) return;
  const strs = stateStrs(S), b = BASE || {}, ch = Object.keys(strs).filter(k => strs[k] !== b[k]);
  if (ch.length) navigator.sendBeacon('./api/state' + (wsQ() ? wsQ() + '&' : '?') + 'patch=1', new Blob(['{' + ch.map(k => JSON.stringify(k) + ':' + strs[k]).join(',') + '}'], { type: 'application/json' }));
});

async function load() {
  const d = await api('GET', './api/state' + wsQ());
  S = Object.assign(DEFAULT(), d || {});
  S.settings = Object.assign(DEFAULT().settings, (d && d.settings) || {});
  BASE = stateStrs(S);
  if (!S.boards.length) seedBoard();
}

function seedBoard() {
  const b = { id: uid(), name: 'Topic research', view: { x: 80, y: 90, k: 1 } };
  S.boards.push(b);
  const n = (type, title, x, y, body = '') => { const o = { id: uid(), boardId: b.id, type, title, body, url: '', x, y }; S.nodes.push(o); return o; };
  const topic = n('topic', 'Resolved: (this year’s topic)', 380, 220, 'Click any box to edit it.');
  const aff = n('aff', '1AC — Advantage 1', 60, 60, 'Plan text, internal links, impact.');
  const neg = n('neg', 'Neg — Disad', 760, 60, 'Uniqueness · link · impact.');
  const card = n('card', 'Card: solvency advocate', 40, 360, 'Tag / cite / paste the card text here. Add the source link below.');
  const q = n('question', 'What’s their best answer?', 760, 380);
  n('note', 'Double-click empty space to add a box. Drag the ○ on a box to connect it.', 360, 470);
  const e = (from, to, kind = 'link', label = '') => S.edges.push({ id: uid(), boardId: b.id, from: from.id, to: to.id, kind, label });
  e(topic, aff); e(topic, neg); e(card, aff, 'link', 'supports'); e(q, neg, 'answer', 'answers');
  save();
}

/* ================= icons ================= */
const ICONS = {
  online: '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8M12 16v4"/>',
  inperson: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  hybrid: '<rect x="2" y="5" width="11" height="8" rx="1"/><path d="M5 17h5M7.5 13v4"/><path d="M17.5 20s-4-3.7-4-7a4 4 0 0 1 8 0c0 3.3-4 7-4 7z"/>',
  cut: '<path d="M5 2.5h9.5L19 7v14.5H5z"/><path d="M14.5 2.5V7H19"/><rect x="7.5" y="9.3" width="9" height="2.6" rx=".6" fill="currentColor" stroke="none"/><path d="M8 14.5h3.5M13.5 14.5H16M8 18h8"/>',
  trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v2a3 3 0 0 0 4 3M16 6h4v2a3 3 0 0 1-4 3M12 14v4M8 21h8M9 18h6"/>',
  files: '<path d="M3 6h7l2 2h9v12H3z"/><circle cx="12" cy="14" r="2.6"/><path d="M14 16l2.5 2.5"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  tasks: '<rect x="3" y="3" width="18" height="18"/><path d="M7.5 12.5l3 3 6-7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  map: '<circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M7.3 7.2l3.4 8.6M16.7 7.2l-3.4 8.6M7.5 6h9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  card: '<rect x="4" y="3" width="16" height="18"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.4.2 4 1.8 4.5 4.3"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  cloud: '<path d="M7 18h10.5a4 4 0 0 0 .4-8A6 6 0 0 0 6.3 9.2 4.5 4.5 0 0 0 7 18z"/>',
};
// nudges that put each drawing's middle on the middle of its 24 × 24 box (measured with getBBox), so every icon sits centered
const ICON_FIX = { hybrid: [.25, -.5], trophy: [0, -.5], files: [0, -1], search: [-.5, -.5], spark: [-1.35, .3], cloud: [-.36, .46], star: [0, .45], ext: [.5, 0], eraser: [-.75, -1.25], undo: [0, -.5], redo: [0, -.5], rowup: [0, .5], rowdown: [0, -.5], note: [-.5, 0], cmd: [-.5, -.5], chat: [0, 1], feedback: [0, -.5], scout: [0, .5] };
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON_FIX[n] ? `<g transform="translate(${ICON_FIX[n].join(' ')})">${ICONS[n] || ''}</g>` : ICONS[n] || ''}</svg>`;
function paintIcons(root = document) { $$('i[data-ic]', root).forEach(el => { el.outerHTML = ic(el.dataset.ic); }); }

/* ================= categories ================= */
const cats = () => S.settings.cats;
const catName = id => (cats().find(c => c.id === id) || { name: 'Other' }).name;
const catIdx = id => { const i = cats().findIndex(c => c.id === id); return i < 0 ? cats().length : i; };
const catSeg = val => seg('cat', cats().map(c => [c.id, esc(c.name)]), val || cats()[0].id);
function fillCatSegs() {
  $$('[data-catseg]').forEach(el => {
    const cur = segVal(el) || cats()[0].id;
    el.innerHTML = cats().map(c => `<button type="button" data-v="${c.id}" class="${c.id === cur ? 'on' : ''}">${esc(c.name)}</button>`).join('');
    if (!$('button.on', el)) el.firstElementChild?.classList.add('on');
  });
  if (ui.taskFilter !== 'all' && !cats().some(c => c.id === ui.taskFilter)) ui.taskFilter = 'all';
  $('#taskFilter').innerHTML = [['all', 'All'], ...cats().map(c => [c.id, esc(c.name)])].map(([v, l]) => `<button data-v="${v}" class="${v === ui.taskFilter ? 'on' : ''}">${l}</button>`).join('');
}
// black-and-white fills so each category reads differently in charts
const CAT_PATTERNS = ['solid', 'hatch', 'dots', 'cross', 'outline'];
const catColor = i => `var(--c${Math.min(i, 4)})`;
const catFill = i => { const p = CAT_PATTERNS[Math.min(i, CAT_PATTERNS.length - 1)]; return p === 'solid' ? `style="fill:${catColor(i)}"` : p === 'outline' ? `style="fill:var(--bg);stroke:${catColor(i)}"` : `fill="url(#p-${p})" style="stroke:${catColor(i)}"`; };
const PATTERN_DEFS = `<pattern id="p-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" style="fill:var(--bg)"/><line x1="0" y1="0" x2="0" y2="5" style="stroke:var(--c1)" stroke-width="1.4"/></pattern>
  <pattern id="p-dots" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" style="fill:var(--bg)"/><circle cx="2" cy="2" r="1" style="fill:var(--c2)"/></pattern>
  <pattern id="p-cross" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" style="fill:var(--bg)"/><path d="M0 0L6 6M6 0L0 6" style="stroke:var(--c3)" stroke-width="1"/></pattern>`;
const swatch = i => `<svg width="12" height="12" class="sw"><defs>${PATTERN_DEFS}</defs><rect x=".5" y=".5" width="11" height="11" ${catFill(i)}/></svg>`;

/* ================= theme ================= */
const themeMode = () => localStorage.getItem('dd-theme') || 'system';
const isDark = () => uiPack() === 'future' || themeMode() === 'dark' || (themeMode() === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  $('meta[name=theme-color]').content = uiPack() === 'future' ? '#071420' : isDark() ? '#18191c' : '#ffffff';
  $('#themeBtn').innerHTML = ic(isDark() ? 'sun' : 'moon');
}
// empty date and time boxes fade like placeholders until they have a value
const DT_SEL = 'input[type=date],input[type=time]';
function markDates() { for (const el of document.querySelectorAll(DT_SEL)) el.classList.toggle('noval', !el.value); }
for (const ev of ['input', 'change', 'focusout', 'reset']) document.addEventListener(ev, () => requestAnimationFrame(markDates), true);
new MutationObserver(() => { cancelAnimationFrame(markDates.raf); markDates.raf = requestAnimationFrame(markDates); }).observe(document.documentElement, { childList: true, subtree: true });
function setTheme(m) { localStorage.setItem('dd-theme', m); applyTheme(); }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

/* ================= navigation ================= */
const VIEWS = ['tasks', 'calendar', 'map', 'tracker', 'cards'];
// Page keys follow the sidebar from top to bottom along the number row: 1 is the first page under Home,
// 0 the tenth, then - = [ and ] for the eleventh to fourteenth. Every page also has a ⌘K entry.
// Pages turned off in Settings → Pages (Research map is off unless you turn it on) are hidden and skipped, so the keys move up.
const NAV_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '[', ']'];
// pinned pages move to the top of the sidebar but keep their keys: data-ord is each page's shipped place (polish.js)
const navPages = () => [...document.querySelectorAll('.nav .v[data-view]')].filter(b => b.dataset.view !== 'home' && !b.hidden).sort((a, b) => (+a.dataset.ord || 0) - (+b.dataset.ord || 0));
const navKeyView = k => { const i = NAV_KEYS.indexOf(k); return i < 0 ? undefined : navPages()[i]?.dataset.view; };
const navKeyFor = v => v === 'home' ? 'H' : NAV_KEYS[navPages().findIndex(b => b.dataset.view === v)] || '';
// the sidebar's key labels and tooltips come from the same list, so they can't drift from what the keys do
function labelNavKeys() {
  navPages().forEach((b, i) => { const k = NAV_KEYS[i] || '', kb = $('kbd', b), n = $('span', b)?.textContent || ''; if (kb) kb.textContent = k; b.title = k ? `${n} (${k})` : n; });
}
// Settings → Pages: Docs is on unless turned off; the Research map is off unless turned on.
const pageOn = v => v === 'map' ? !!(S.settings || {}).showMap : v === 'cut' ? (S.settings || {}).cutter !== false : true;
function applyPages() {
  for (const v of ['map', 'cut']) { const b = $(`.nav .v[data-view="${v}"]`); if (b) b.hidden = !pageOn(v); }
  labelNavKeys();
}
// On a short window (or with larger text) the sidebar scrolls: keep this button above its fixed bottom row.
function navShow(b) {
  const n = b && b.closest('.nav'); if (!n || b.closest('.navfoot') || document.documentElement.classList.contains('navtop')) return;
  const r = b.getBoundingClientRect(), top = n.getBoundingClientRect().top, end = $('.navfoot', n).getBoundingClientRect().top, z = uiZoom();
  if (r.bottom > end - 8) n.scrollTop += (r.bottom - end + 8) / z; else if (r.top < top) n.scrollTop -= (top - r.top + 60) / z;
}
// the sidebar button a page sits under, when it isn't its own: the Card library is a tab of Files
const navOf = v => v === 'library' ? 'files' : v;
// run after each page change, with the page left and its element
const AFTER_GO = [];
function go(v) {
  const from = ui.view, fromEl = $('.view.on');
  if (v === 'prep') v = pageOn('cut') ? 'cut' : 'home'; // the old Debate prep page is now Docs
  ui.view = v;
  $$('.nav .v').forEach(b => b.classList.toggle('on', b.dataset.view === navOf(v)));
  navShow($('.nav .v.on'));
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  pageColor(v);
  if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
  renderView();
  AFTER_GO.forEach(f => f(from, fromEl));
}
const RENDERERS = {};
// Page colors (Settings → Look): each page wears its sidebar group's color; the icon by its title comes from the sidebar.
function pageColor(v) {
  const h = document.documentElement, b = $(`.nav .v[data-view="${v === 'day' ? 'tourn' : navOf(v)}"]`), svg = b && $('svg', b);
  h.dataset.pg = b && b.dataset.g != null ? b.dataset.g : '-1';
  const ico = svg ? svg.innerHTML : '';
  h.style.setProperty('--pgicon', ico ? `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="square">${ico}</svg>`)}")` : 'none');
}
function renderView() {
  Object.assign(RENDERERS, { tasks: renderTasks, calendar: renderCalendar, map: renderMap, tracker: renderTracker, cards: renderCards }, RENDERERS);
  if (RENDERERS[ui.view]) RENDERERS[ui.view]();
  renderNav();
}

/* ================= drawer ================= */
const drawer = $('#drawer');
function dropEmptyNode() {
  const id = (ui.drawer || '').startsWith('node:') && ui.drawer.slice(5);
  const n = id && S.nodes.find(x => x.id === id);
  if (n && n.fresh && !n.title.trim() && !n.body.trim() && !n.url.trim() && !S.tasks.some(t => t.nodeId === id)) {
    S.nodes = S.nodes.filter(x => x !== n); S.edges = S.edges.filter(e => e.from !== id && e.to !== id); save(); return true;
  }
  return false;
}
let drawerReturn = null;
function openDrawer(html, kind) {
  if (!drawer.contains(document.activeElement) && document.activeElement !== document.body) drawerReturn = document.activeElement;
  if (ui.drawer !== kind && dropEmptyNode() && ui.view === 'map') setTimeout(renderMap);
  ui.drawer = kind || null;
  drawer.dataset.kind = kind || '';
  drawer.onclick = null;
  drawer.innerHTML = `<button class="x" data-close title="Close (Esc)" aria-label="Close panel">×</button>` + html;
  drawer.classList.add('on');
  drawer.scrollTop = 0;
}
function closeDrawer() {
  const dropped = dropEmptyNode();
  drawer.classList.remove('on'); ui.drawer = null;
  if ((drawer.contains(document.activeElement) || document.activeElement === document.body) && drawerReturn && drawerReturn.isConnected) drawerReturn.focus();
  drawerReturn = null;
  if (ui.sel || dropped) { ui.sel = null; if (ui.view === 'map') renderMap(); }
}
drawer.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeDrawer(); });

// bind [data-f] inputs in the drawer to an object
function bindFields(obj, onChange) {
  $$('[data-f]', drawer).forEach(el => {
    const f = el.dataset.f;
    el.addEventListener(el.tagName === 'SELECT' || el.type === 'date' || el.type === 'time' || el.type === 'checkbox' ? 'change' : 'input', () => {
      obj[f] = el.type === 'number' ? Number(el.value) || 0 : el.type === 'checkbox' ? el.checked : el.value;
      onChange(f);
    });
  });
  $$('[data-seg]', drawer).forEach(el => el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    obj[el.dataset.seg] = b.dataset.v; onChange(el.dataset.seg);
  }));
}

/* ================= tasks ================= */
const SYNC_FIELDS = ['title', 'date', 'time', 'dur', 'notes', 'done', 'cat'];
function addTask(t) {
  const task = Object.assign({ id: uid(), title: '', date: '', time: '', dur: 30, cat: 'debate', notes: '', done: false, nodeId: '', created: Date.now(), dirty: true }, t);
  S.tasks.push(task); save(); queueSync(); return task;
}
function deleteTask(id) {
  const t = S.tasks.find(x => x.id === id); if (!t) return;
  if (t.gcalId) S.deletedEvents.push({ calendarId: t.gcalCal || 'primary', eventId: t.gcalId });
  S.tasks = S.tasks.filter(x => x !== t);
  if (ui.drawer === 'task:' + id) closeDrawer();
  save(); queueSync(); renderView();
}
function toggleTask(id) {
  const t = S.tasks.find(x => x.id === id); if (!t) return;
  t.done = !t.done; t.doneAt = t.done ? Date.now() : null; t.dirty = true;
  save(); queueSync(); renderView();
  if (ui.drawer === 'task:' + id) openTask(id);
}
const taskSort = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99').localeCompare(b.time || '99') || a.created - b.created;

function taskRow(t) {
  const meta = [];
  if (t.date) meta.push(`<span>${t.date === today() ? 'Today' : fmtDate(t.date)}${t.time ? ' · ' + fmtTime(t.time) : ''}</span>`);
  meta.push(`<span class="tag ${catIdx(t.cat) === 0 ? 'd' : ''}" style="--tc:${catColor(catIdx(t.cat))}">${esc(catName(t.cat))}</span>`);
  if (t.nodeId) { const n = S.nodes.find(x => x.id === t.nodeId); if (n) meta.push('<span>◇ ' + esc(n.title.slice(0, 28)) + '</span>'); }
  if (t.gcalId) meta.push('<span>↻ Google</span>');
  if (typeof teamWho === 'function') { const w = teamWho(t); if (w) meta.push(w); }
  return `<div class="task ${t.done ? 'done' : ''}" data-id="${t.id}">
    <button class="check" data-act="toggle" title="Done" aria-label="${t.done ? 'Mark not done' : 'Mark done'}: ${esc(t.title)}" aria-pressed="${!!t.done}"></button>
    <div class="t-main" data-act="open" role="button" tabindex="0" aria-label="Open ${esc(t.title)}"><div class="t-title">${esc(t.title)}</div><div class="t-meta">${meta.join('')}</div></div>
    <button class="icon" data-act="track" title="Start timer on this" aria-label="Start timer on ${esc(t.title)}">▶</button>
    <button class="icon" data-act="del" title="Delete" aria-label="Delete ${esc(t.title)}">×</button></div>`;
}

function renderTasks() {
  $('#todayLbl').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const f = ui.taskFilter, td = today();
  const all = S.tasks.filter(t => f === 'all' || t.cat === f).sort(taskSort);
  const open = all.filter(t => !t.done);
  const groups = [
    ['Overdue', open.filter(t => t.date && t.date < td)],
    ['Today', open.filter(t => t.date === td)],
    ['Upcoming', open.filter(t => t.date && t.date > td)],
    ['Anytime', open.filter(t => !t.date)],
  ];
  const done = all.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  let html = groups.filter(([, l]) => l.length).map(([name, l]) =>
    `<div class="group"><div class="lbl"><span>${name}</span><span>${l.length}</span></div>${l.map(taskRow).join('')}</div>`).join('');
  if (!open.length) html = `<div class="emptyx"><b>${done.length ? 'All done.' : 'No tasks yet.'}</b><span>Type one in the box above and press Enter. Give it a date to see it on Calendar and Home.</span>${done.length ? '' : `<div class="actions"><button class="btn solid" type="button" onclick="document.getElementById('addTitle').focus()">${ic('plus')} Add your first task</button><button class="btn" type="button" onclick="document.getElementById('fcType')?.focus()">Start a file checklist</button></div>`}</div>`;
  if (done.length) html += `<div class="group"><div class="lbl"><span>Done · ${done.length}</span><button class="link" data-act="showdone">${ui.showDone ? 'Hide' : 'Show'}</button></div>${ui.showDone ? done.slice(0, 100).map(taskRow).join('') : ''}</div>`;
  $('#taskList').innerHTML = html;
  if (typeof renderFileCheck === 'function') renderFileCheck();
}

function onTaskListClick(e) {
  const a = e.target.closest('[data-act]'); if (!a) return;
  if (a.dataset.act === 'showdone') { ui.showDone = !ui.showDone; return renderTasks(); }
  const id = a.closest('[data-id]')?.dataset.id; if (!id) return;
  const t = S.tasks.find(x => x.id === id);
  ({
    toggle: () => toggleTask(id),
    open: () => openTask(id),
    del: () => undoable(`Deleted “${t.title}”`, ['tasks', 'deletedEvents'], () => deleteTask(id)),
    track: () => { startTimer(t.title, t.cat, t.id); toast('Timer started: ' + t.title); },
  })[a.dataset.act]?.();
}

function openTask(id) {
  const t = S.tasks.find(x => x.id === id); if (!t) return;
  const nodeOpts = S.nodes.map(n => `<option value="${n.id}" ${t.nodeId === n.id ? 'selected' : ''}>${esc(boardName(n.boardId))} / ${esc(n.title || 'Untitled')}</option>`).join('');
  const g = t.gcalId ? 'On Google Calendar' : (G.connected && S.settings.pushTasks ? (t.date ? 'Will sync to Google Calendar' : 'Add a date to put it on Google Calendar') : '');
  openDrawer(`
    <div class="lbl">Task</div>
    <textarea class="big" data-f="title" rows="2">${esc(t.title)}</textarea>
    <div class="row2"><label><span class="lbl">Date</span><input type="date" data-f="date" value="${t.date || ''}"></label>
      <label><span class="lbl">Time</span><input type="time" data-f="time" value="${t.time || ''}"></label></div>
    <div class="row2"><label><span class="lbl">Duration (min)</span><input type="number" min="5" step="5" data-f="dur" value="${t.dur || 30}"></label>
      </div>
    <label><span class="lbl">Category</span>${catSeg(t.cat)}</label>
    <label><span class="lbl">Notes</span><textarea data-f="notes" rows="7" placeholder="Links, card ideas, what to cut…">${esc(t.notes)}</textarea></label>
    <label><span class="lbl">Linked map box</span><select data-f="nodeId"><option value="">— none —</option>${nodeOpts}</select></label>
    ${g ? `<div class="note">${g}</div>` : ''}
    <div class="actions">
      <button class="btn solid" data-a="done">${t.done ? 'Mark not done' : 'Mark done'}</button>
      <button class="btn" data-a="track">▶ Track time</button>
      ${t.nodeId ? '<button class="btn" data-a="node">Open on map</button>' : ''}
      <button class="btn danger" data-a="del">Delete</button>
    </div>`, 'task:' + id);
  bindFields(t, f => {
    if (SYNC_FIELDS.includes(f)) { t.dirty = true; queueSync(); }
    save(); if (ui.view !== 'map') renderView();
  });
  drawer.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'done') toggleTask(id);
    if (a === 'del') deleteTask(id);
    if (a === 'track') { startTimer(t.title, t.cat, t.id); toast('Timer started'); }
    if (a === 'node') { const n = S.nodes.find(x => x.id === t.nodeId); if (n) { ui.boardId = n.boardId; go('map'); focusNode(n); openNode(n.id); } }
  };
}

/* ================= calendar ================= */
function calEvents() { return G.events.filter(e => !(e.taskId && S.tasks.some(t => t.id === e.taskId)) && !S.settings.hiddenCals.includes(e.calendarId)); }
function eventOnDay(e, day) { return e.allDay ? e.start <= day && day < e.end : ymd(new Date(e.start)) === day; }
function dayItems(day, evs) {
  const tasks = S.tasks.filter(t => t.date === day).sort(taskSort);
  const es = evs.filter(e => eventOnDay(e, day)).sort((a, b) => (b.allDay - a.allDay) || a.start.localeCompare(b.start));
  return { tasks, es };
}

const calWeekStart = d => { const x = parseYmd(d); x.setDate(x.getDate() - x.getDay()); return x; };
function moveWeek(n) {
  const x = parseYmd(ui.calDay || today()); x.setDate(x.getDate() + 7 * n); ui.calDay = ymd(x);
  ui.calMonth = new Date(x.getFullYear(), x.getMonth(), 1); moveMonth(0);
}
function renderCalendar() {
  const m = ui.calMonth, wk = !!S.settings.calWeek;
  if (wk && !ui.calDay) ui.calDay = today();
  $('#calTitle').textContent = wk ? 'Week of ' + calWeekStart(ui.calDay).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  $('#calMode').innerHTML = seg('calmode', [['month', 'Month'], ['week', 'Week']], wk ? 'week' : 'month');
  $('#calHint').innerHTML = !G.connected && !S.settings.calHintOff ? `<span>Google Calendar isn’t connected.</span><button class="link" data-calhint="google">Connect it</button>${S.settings.calTab ? '' : '<button class="link" data-calhint="tab">Show Tabroom tournaments</button>'}<span class="grow"></span><button class="link" data-calhint="off" aria-label="Hide this">×</button>` : '';
  $('#calSub').textContent = G.connected ? `Calendar · ${G.calendars.length} Google calendar${G.calendars.length === 1 ? '' : 's'}` : 'Calendar · Google not connected';
  const start = wk ? calWeekStart(ui.calDay) : new Date(m); if (!wk) start.setDate(1 - m.getDay());
  $('#calGrid').classList.toggle('week', wk);
  const evs = calEvents(), td = today(), st = S.settings;
  const mineOn = st.calMine !== false && typeof tourns === 'function', tabOn = !!st.calTab && typeof UP !== 'undefined';
  if (tabOn && (!UP.data || UP.key !== upKey())) upLoad();
  const steps = mineOn ? tourns().flatMap(t => tPrep(t).filter(p => !p.done && p.due && p.text).map(p => ({ t, p }))) : [];
  const mine = mineOn ? tourns().filter(t => t.date) : [];
  const theirs = tabOn && UP.data && UP.key === upKey() ? UP.data.list.filter(x => !upMine(x.id)) : [];
  const ahead = mineOn ? upAhead().slice(0, 4) : [];
  $('#calCount').innerHTML = ahead.map(t => `<button class="calcd ${upDays(t) <= 0 ? 'now' : ''}" data-tnid="${t.id}"><b>${upDays(t) > 0 ? upDays(t) : '●'}</b><span>${upDays(t) > 1 ? 'days to ' : upDays(t) === 1 ? 'day to ' : ''}${esc(t.name)}</span><span class="lbl">${esc(upDays(t) > 1 ? upFmt(t.date, t.end) : upCountText(t))}</span></button>`).join('');
  $('#calTogs').innerHTML = `<label class="caltog"><input type="checkbox" data-caltog="calMine" ${mineOn ? 'checked' : ''}> My tournaments</label><label class="caltog"><input type="checkbox" data-caltog="calTab" ${tabOn ? 'checked' : ''}> Tabroom tournaments${tabOn && st.upState ? ' (' + esc(st.upState) + ')' : ''}</label>`;
  let html = '';
  for (let i = 0; i < (wk ? 7 : 42); i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const day = ymd(d);
    const { tasks, es } = dayItems(day, evs);
    const tn = d => d.date <= day && day <= (d.end || d.date);
    const items = [
      ...mine.filter(tn).map(t => `<div class="it tnm" data-tnid="${t.id}" title="${esc(t.name)}">${esc(t.name)}</div>`),
      ...steps.filter(x => x.p.due === day).map(x => `<div class="it tnp ${day < td ? 'late' : ''}" data-tnid="${x.t.id}" title="${esc(x.p.text + ' · ' + x.t.name)}">${esc(x.p.text)}<span> · ${esc(x.t.name)}</span></div>`),
      ...theirs.filter(x => x.start <= day && day <= x.end).map(x => `<div class="it tnu" data-upinfo="${esc(x.id)}" title="${esc(x.name + ' · ' + [x.city, x.loc].filter(Boolean).join(', '))}">${esc(x.name)}</div>`),
      ...es.filter(e => e.allDay).map(e => `<div class="it ad" data-ev="${esc(e.calendarId)}|${esc(e.id)}">${esc(e.title)}</div>`),
      ...tasks.map(t => `<div class="it tk ${t.done ? 'done' : ''}" data-task="${t.id}" role="button" tabindex="0">${t.time ? `<b>${fmtTime(t.time)}</b>` : ''}${esc(t.title)}</div>`),
      ...es.filter(e => !e.allDay).map(e => `<div class="it" data-ev="${esc(e.calendarId)}|${esc(e.id)}"><b>${fmtTime(hhmm(new Date(e.start)))}</b>${esc(e.title)}</div>`),
    ];
    const max = wk ? 99 : 4;
    html += `<div class="cell ${!wk && d.getMonth() !== m.getMonth() ? 'out' : ''} ${day === td ? 'today' : ''}" data-day="${day}" role="button" tabindex="0" aria-label="${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}, ${items.length} item${items.length === 1 ? '' : 's'}">
      <div class="dn">${wk ? d.toLocaleDateString(undefined, { weekday: 'short' }) + ' ' : ''}${d.getDate()}</div><div class="items">${items.slice(0, max).join('')}${items.length > max ? `<div class="more">+${items.length - max} more</div>` : ''}</div></div>`;
  }
  $('#calGrid').innerHTML = html;
}

function findEvent(key) { const i = key.indexOf('|'); const c = key.slice(0, i), id = key.slice(i + 1); return G.events.find(e => e.calendarId === c && e.id === id); }
function eventHtml(e) {
  const s = new Date(e.start), en = new Date(e.end);
  const when = e.allDay ? 'All day' : `${fmtTime(hhmm(s))} – ${fmtTime(hhmm(en))}`;
  return `<div class="evt"><div class="lbl">${esc(e.calendar)} · ${when}</div><div><b>${esc(e.title)}</b></div>${e.location ? `<div>${esc(e.location)}</div>` : ''}${safeUrl(e.link) ? `<a href="${esc(e.link)}" target="_blank" rel="noopener">Open in Google Calendar ↗</a>` : ''}</div>`;
}

function openDay(day) {
  const { tasks, es } = dayItems(day, calEvents());
  openDrawer(`
    <div class="lbl">Day</div><h2>${parseYmd(day).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
    <form id="dayAdd" class="stack" autocomplete="off">
      <input name="title" placeholder="Add a task on this day — Enter">
      <input type="time" name="time" aria-label="Time (optional)">${catSeg()}
    </form>
    <div><div class="lbl h">Tasks · ${tasks.length}</div><div class="list" id="dayTasks">${tasks.map(taskRow).join('') || '<div class="empty" style="padding:8px 0">None</div>'}</div></div>
    <div><div class="lbl h">Google Calendar · ${es.length}</div>${es.map(eventHtml).join('') || `<div class="empty" style="padding:8px 0">${G.connected ? 'No events' : 'Not connected'}</div>`}</div>`, 'day:' + day);
  $('#dayAdd').addEventListener('submit', ev => {
    ev.preventDefault(); const f = ev.target; const title = f.title.value.trim(); if (!title) return;
    addTask({ title, date: day, time: f.time.value, cat: segVal($('[data-seg=cat]', f)) });
    renderView(); openDay(day); $('#dayAdd input').focus();
  });
  $('#dayTasks').addEventListener('click', e => { onTaskListClick(e); if (ui.drawer === 'day:' + day && !e.target.closest('[data-act=open]')) openDay(day); });
}

/* ================= map ================= */
const NODE_TYPES = [['topic', 'Topic'], ['aff', 'Aff'], ['neg', 'Neg'], ['card', 'Card'], ['question', 'Question'], ['note', 'Note']];
const boardName = id => (S.boards.find(b => b.id === id) || {}).name || '?';
function curBoard() { let b = S.boards.find(x => x.id === ui.boardId); if (!b) { if (!S.boards.length) { S.boards.push({ id: uid(), name: 'Board 1', view: { x: 80, y: 80, k: 1 } }); save(); } b = S.boards[0]; } ui.boardId = b.id; b.view = b.view || { x: 80, y: 80, k: 1 }; return b; }
const stage = $('#stage'), world = $('#world');

function nodeHtml(n) {
  const openTasks = S.tasks.filter(t => t.nodeId === n.id && !t.done).length;
  let host = ''; if (n.url) { try { host = new URL(n.url).hostname.replace(/^www\./, ''); } catch { host = n.url.slice(0, 30); } }
  const q = ui.mapQuery.toLowerCase();
  const dim = q && !(`${n.title} ${n.body} ${n.url}`.toLowerCase().includes(q));
  const sel = ui.sel && ui.sel.kind === 'node' && ui.sel.id === n.id;
  const label = (NODE_TYPES.find(x => x[0] === n.type) || ['', 'Note'])[1];
  const body = n.body ? n.body.slice(0, 120) + (n.body.length > 120 ? '…' : '') : '';
  return `<div class="node t-${n.type} ${sel ? 'sel' : ''} ${dim ? 'dim' : ''} ${q && !dim ? 'hit' : ''}" data-id="${n.id}" style="left:${n.x}px;top:${n.y}px" role="button" tabindex="0" aria-label="${esc(label)}: ${esc(n.title || 'Untitled')}">
    <div class="nt">${label}${openTasks ? ` · ${openTasks} task${openTasks > 1 ? 's' : ''}` : ''}</div>
    <div class="nh">${esc(n.title || 'Untitled')}</div>${body ? `<div class="nb">${esc(body)}</div>` : ''}${host ? `<div class="nu">${esc(host)}</div>` : ''}
    <span class="port" title="Drag to connect"></span></div>`;
}

const DEFS = `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker></defs>`;
function renderMap() {
  const b = curBoard();
  $('#boardSel').innerHTML = S.boards.map(x => `<option value="${x.id}" ${x.id === b.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  const ns = S.nodes.filter(n => n.boardId === b.id);
  world.innerHTML = `<svg class="edges" id="edges"></svg>` + ns.map(nodeHtml).join('');
  let me = $('#mapEmpty');
  if (!ns.length) {
    if (!me) { me = document.createElement('div'); me.id = 'mapEmpty'; me.className = 'emptyx mapempty'; $('#v-map').appendChild(me); me.addEventListener('click', e => { if (e.target.closest('[data-me=tpl]')) openTemplates(); if (e.target.closest('[data-me=add]')) $('#nodeAdd').click(); }); }
    me.innerHTML = `<b>This board is empty.</b><span>Double-click anywhere to add a box, or start from a template or a file.</span><div class="actions"><button class="btn solid" data-me="add">+ Box</button><button class="btn" data-me="tpl">Template or file</button></div>`;
  } else if (me) me.remove();
  applyView(); drawEdges();
}
function applyView() {
  const v = curBoard().view;
  world.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.k})`;
  stage.style.backgroundPosition = `${v.x}px ${v.y}px`;
  stage.style.backgroundSize = `${24 * v.k}px ${24 * v.k}px`;
}
function box(el) { const x = el.offsetLeft, y = el.offsetTop, w = el.offsetWidth, h = el.offsetHeight; return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 }; }
function clip(B, tx, ty, padd = 5) {
  const dx = tx - B.cx, dy = ty - B.cy; if (!dx && !dy) return { x: B.cx, y: B.cy };
  const s = Math.min(dx ? (B.w / 2 + padd) / Math.abs(dx) : Infinity, dy ? (B.h / 2 + padd) / Math.abs(dy) : Infinity);
  return { x: B.cx + dx * s, y: B.cy + dy * s };
}
function drawEdges(tmp) {
  const svg = $('#edges'); if (!svg) return;
  const els = {}; $$('.node', world).forEach(el => { els[el.dataset.id] = el; });
  let html = DEFS;
  for (const ed of S.edges.filter(x => x.boardId === ui.boardId)) {
    const a = els[ed.from], c = els[ed.to]; if (!a || !c) continue;
    const A = box(a), C = box(c), p1 = clip(A, C.cx, C.cy, 2), p2 = clip(C, A.cx, A.cy, 6);
    const sel = ui.sel && ui.sel.kind === 'edge' && ui.sel.id === ed.id;
    const xy = `x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}"`;
    html += `<g class="edge ${ed.kind || 'link'} ${sel ? 'sel' : ''}" data-edge="${ed.id}"><line class="hit" ${xy}/><line class="ln" ${xy} marker-end="url(#arr)"/>${ed.label ? `<text x="${(p1.x + p2.x) / 2}" y="${(p1.y + p2.y) / 2}">${esc(ed.label)}</text>` : ''}</g>`;
  }
  if (tmp) html += `<line class="tmp" x1="${tmp.x1}" y1="${tmp.y1}" x2="${tmp.x2}" y2="${tmp.y2}"/>`;
  svg.innerHTML = html;
}
// The page can be scaled (Settings → Text size): screen pixels ÷ stageScale() = page pixels.
const stageScale = () => (stage.getBoundingClientRect().width / stage.clientWidth) || 1;
const stageSize = () => ({ width: stage.clientWidth, height: stage.clientHeight });
function toWorld(e) { const r = stage.getBoundingClientRect(), s = stageScale(), v = curBoard().view; return { x: ((e.clientX - r.left) / s - v.x) / v.k, y: ((e.clientY - r.top) / s - v.y) / v.k }; }

function addNode(x, y, type = 'aff') {
  const n = { id: uid(), boardId: curBoard().id, type, title: '', body: '', url: '', x: Math.round(x), y: Math.round(y), fresh: true };
  S.nodes.push(n); save(); ui.sel = { kind: 'node', id: n.id }; renderMap(); openNode(n.id, true); return n;
}
function deleteNode(id) {
  S.nodes = S.nodes.filter(n => n.id !== id);
  S.edges = S.edges.filter(e => e.from !== id && e.to !== id);
  S.tasks.forEach(t => { if (t.nodeId === id) t.nodeId = ''; });
  ui.sel = null; save(); closeDrawer(); renderMap();
}
function deleteEdge(id) { S.edges = S.edges.filter(e => e.id !== id); ui.sel = null; save(); closeDrawer(); renderMap(); }
function focusNode(n) {
  const b = curBoard(); const r = stageSize();
  b.view.x = r.width / 2 - (n.x + 100) * b.view.k; b.view.y = r.height / 2 - (n.y + 30) * b.view.k; ui.sel = { kind: 'node', id: n.id }; renderMap();
}
function fitMap() {
  const els = $$('.node', world); if (!els.length) return;
  const bs = els.map(box); const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)), x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
  const r = stageSize(), v = curBoard().view;
  v.k = clamp(Math.min((r.width - 160) / (x1 - x0), (r.height - 200) / (y1 - y0)), 0.3, 1.4);
  v.x = (r.width - (x1 - x0) * v.k) / 2 - x0 * v.k; v.y = (r.height - (y1 - y0) * v.k) / 2 - y0 * v.k + 10;
  applyView(); save();
}

function openNode(id, focus) {
  const n = S.nodes.find(x => x.id === id); if (!n) return;
  const linked = S.tasks.filter(t => t.nodeId === id).sort(taskSort);
  openDrawer(`
    <div class="lbl">Map box · ${esc(boardName(n.boardId))}</div>
    <textarea class="big" data-f="title" rows="2" placeholder="Title / tag">${esc(n.title)}</textarea>
    <label><span class="lbl">Type</span>${seg('type', NODE_TYPES, n.type)}</label>
    <label><span class="lbl">Notes / card text</span><textarea data-f="body" rows="9" placeholder="Cite, card text, warrants, analytics…">${esc(n.body)}</textarea></label>
    <label><span class="lbl">Source link</span><input data-f="url" placeholder="https://…" value="${esc(n.url)}"></label>
    ${safeUrl(n.url) ? `<a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener" style="font:12px var(--mono)">Open source ↗</a>` : ''}
    <div><div class="lbl h">Tasks for this box · ${linked.length}</div><div class="list" id="nodeTasks">${linked.map(taskRow).join('')}</div>
      <form id="nodeTaskAdd" autocomplete="off" style="margin-top:10px"><input placeholder="+ Add a research task — Enter" style="width:100%"></form></div>
    <div class="actions"><button class="btn danger" data-a="del">Delete box</button></div>`, 'node:' + id);
  bindFields(n, () => { delete n.fresh; save(); const el = $(`.node[data-id="${id}"]`, world); if (el) { el.outerHTML = nodeHtml(n); drawEdges(); } });
  $('#nodeTaskAdd').addEventListener('submit', e => {
    e.preventDefault(); const inp = $('input', e.target); const title = inp.value.trim(); if (!title) return;
    addTask({ title, cat: 'debate', nodeId: id }); openNode(id); renderMap(); $('#nodeTaskAdd input').focus();
  });
  $('#nodeTasks').addEventListener('click', e => { onTaskListClick(e); if (!e.target.closest('[data-act=open]') && ui.drawer === 'node:' + id) { openNode(id); renderMap(); } });
  drawer.onclick = e => { if (e.target.closest('[data-a=del]')) undoable('Deleted the box', ['nodes', 'edges', 'tasks'], () => deleteNode(id)); };
  if (focus) $('textarea.big', drawer)?.focus({ preventScroll: true });
}
function openEdge(id) {
  const ed = S.edges.find(x => x.id === id); if (!ed) return;
  const t = x => (S.nodes.find(n => n.id === x) || {}).title || 'Untitled';
  openDrawer(`
    <div class="lbl">Connection</div><h2 style="font-size:16px">${esc(t(ed.from))} → ${esc(t(ed.to))}</h2>
    <label><span class="lbl">Style</span>${seg('kind', [['link', 'Supports — solid'], ['answer', 'Answers — dashed']], ed.kind || 'link')}</label>
    <label><span class="lbl">Label</span><input data-f="label" placeholder="e.g. turns, links, solves" value="${esc(ed.label || '')}"></label>
    <div class="actions"><button class="btn" data-a="rev">Reverse direction</button><button class="btn danger" data-a="del">Delete connection</button></div>`, 'edge:' + id);
  bindFields(ed, () => { save(); drawEdges(); });
  drawer.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'rev') { [ed.from, ed.to] = [ed.to, ed.from]; save(); drawEdges(); openEdge(id); }
    if (a === 'del') deleteEdge(id);
  };
}

let drag = null;
stage.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const port = e.target.closest('.port'), nodeEl = e.target.closest('.node'), edgeEl = e.target.closest('[data-edge]');
  const v = curBoard().view, p = toWorld(e);
  if (port && nodeEl) drag = { kind: 'link', from: nodeEl.dataset.id };
  else if (nodeEl) { const n = S.nodes.find(x => x.id === nodeEl.dataset.id); drag = { kind: 'node', n, el: nodeEl, dx: p.x - n.x, dy: p.y - n.y, sx: e.clientX, sy: e.clientY, moved: false }; }
  else if (edgeEl) { ui.sel = { kind: 'edge', id: edgeEl.dataset.edge }; drawEdges(); $$('.node.sel', world).forEach(x => x.classList.remove('sel')); openEdge(edgeEl.dataset.edge); return; }
  else { drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: v.x, oy: v.y, s: stageScale(), moved: false }; stage.classList.add('panning'); }
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', e => {
  if (!drag) return;
  const v = curBoard().view;
  if (drag.kind === 'pan') {
    if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 3) drag.moved = true;
    v.x = drag.ox + (e.clientX - drag.sx) / drag.s; v.y = drag.oy + (e.clientY - drag.sy) / drag.s; applyView();
  } else if (drag.kind === 'node') {
    if (!drag.moved && Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 4) return;
    drag.moved = true; const p = toWorld(e);
    drag.n.x = Math.round(p.x - drag.dx); drag.n.y = Math.round(p.y - drag.dy);
    drag.el.style.left = drag.n.x + 'px'; drag.el.style.top = drag.n.y + 'px'; drawEdges();
  } else if (drag.kind === 'link') {
    const el = $(`.node[data-id="${drag.from}"]`, world), A = box(el), p = toWorld(e), s = clip(A, p.x, p.y, 2);
    drawEdges({ x1: s.x, y1: s.y, x2: p.x, y2: p.y });
  }
});
stage.addEventListener('pointerup', e => {
  if (!drag) return; const d = drag; drag = null; stage.classList.remove('panning');
  if (d.kind === 'pan') { if (!d.moved && ui.sel) closeDrawer(); save(); }
  else if (d.kind === 'node') {
    if (d.moved) save();
    else { ui.sel = { kind: 'node', id: d.n.id }; $$('.node', world).forEach(x => x.classList.toggle('sel', x === d.el)); drawEdges(); openNode(d.n.id); }
  } else if (d.kind === 'link') {
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.node');
    const to = target && target.dataset.id;
    if (to && to !== d.from && !S.edges.some(x => x.from === d.from && x.to === to)) {
      S.edges.push({ id: uid(), boardId: ui.boardId, from: d.from, to, kind: 'link', label: '' }); save();
    } else if (!to) { // dropped on empty space: create a connected box there
      const p = toWorld(e), from = d.from, n = addNode(p.x - 60, p.y - 20, 'card');
      S.edges.push({ id: uid(), boardId: ui.boardId, from, to: n.id, kind: 'link', label: '' }); save(); renderMap(); return;
    }
    drawEdges();
  }
});
stage.addEventListener('dblclick', e => { if (e.target.closest('.node,[data-edge]')) return; const p = toWorld(e); addNode(p.x - 70, p.y - 20); });
stage.addEventListener('wheel', e => {
  e.preventDefault();
  const v = curBoard().view, r = stage.getBoundingClientRect();
  const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
  if (e.ctrlKey || e.metaKey) zoomAt((e.clientX - r.left) / stageScale(), (e.clientY - r.top) / stageScale(), Math.exp(-clamp(dy, -40, 40) * 0.01));
  else { v.x -= e.shiftKey && !dx ? dy : dx; v.y -= e.shiftKey && !dx ? 0 : dy; applyView(); } clearTimeout(stage._t); stage._t = setTimeout(save, 400);
}, { passive: false });

function zoomAt(mx, my, f) {
  const v = curBoard().view, k2 = clamp(v.k * f, 0.2, 2.5);
  v.x = mx - (mx - v.x) * (k2 / v.k); v.y = my - (my - v.y) * (k2 / v.k); v.k = k2;
  applyView(); clearTimeout(stage._t); stage._t = setTimeout(save, 400);
}
const zoomCenter = f => { const r = stageSize(); zoomAt(r.width / 2, r.height / 2, f); };

/* ================= tracker ================= */
function startTimer(label, cat, taskId) {
  if (S.timer) stopTimer(true);
  S.timer = { start: Date.now(), label: label || 'Untitled work', cat: cat || cats()[0].id, taskId: taskId || null };
  save(); renderView();
}
function stopTimer(silent) {
  const t = S.timer; if (!t) return;
  const end = Date.now();
  if (end - t.start >= 30000) S.sessions.push({ id: uid(), label: t.label, cat: t.cat, taskId: t.taskId, start: t.start, end });
  else if (!silent) toast('Under 30 seconds — not logged');
  S.timer = null; save(); if (!silent) renderView();
}
const sessDay = s => ymd(new Date(s.start));
const weekStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
function totals(filter) { return S.sessions.filter(filter).reduce((a, s) => a + (s.end - s.start), 0) + (S.timer && filter({ ...S.timer, end: Date.now() }) ? Date.now() - S.timer.start : 0); }

function renderTracker() {
  const t = S.timer;
  $('.timer').classList.toggle('run', !!t);
  $('#tBtn').textContent = t ? 'Stop' : 'Start';
  $('#tBtn').classList.toggle('solid', true);
  $('#tFocus').hidden = !t;
  if (t) { if (document.activeElement !== $('#tLabel')) $('#tLabel').value = t.label; $$('#tCat button').forEach(b => b.classList.toggle('on', b.dataset.v === t.cat)); }
  tick();
  const td = today(), ws = weekStart().getTime();
  const tToday = totals(s => sessDay(s) === td), tWeek = totals(s => s.start >= ws);
  const known = new Set(cats().map(c => c.id));
  const inCat = (s, i) => i < cats().length ? s.cat === cats()[i].id : !known.has(s.cat);
  const nC = cats().length + (S.sessions.some(s => !known.has(s.cat)) ? 1 : 0);
  const catLabel = i => i < cats().length ? cats()[i].name : 'Other';
  const dWeek = totals(s => s.start >= ws && s.cat === 'debate');
  const goal = S.settings.weeklyGoal || 0, pct = goal ? clamp(dWeek / (goal * 3600000), 0, 1) : 0;
  const split = [...Array(nC)].map((_, i) => [i, totals(s => s.start >= ws && inCat(s, i))]).filter(x => x[1] > 0);
  $('#stats').innerHTML = `
    <div class="stat"><div class="lbl">Today</div><div class="n">${fmtHM(tToday)}</div></div>
    <div class="stat"><div class="lbl">This week</div><div class="n">${fmtHM(tWeek)}</div></div>
    <div class="stat"><div class="lbl">Week by category</div><div class="split">${split.map(([i, v]) => `<span>${swatch(i)}${esc(catLabel(i))} <b>${fmtHM(v)}</b></span>`).join('') || '<span>—</span>'}</div></div>
    <div class="stat"><div class="lbl">Debate goal · ${goal}h</div><div class="n">${Math.round(pct * 100)}%</div><div class="bar"><i style="width:${pct * 100}%"></i></div></div>`;
  if (document.activeElement !== $('#goal')) $('#goal').value = goal;
  $('#manual').date.value ||= td;

  // 14-day chart
  const days = [...Array(14)].map((_, i) => addDays(td, i - 13));
  const data = days.map(d => ({ d, v: [...Array(nC)].map((_, i) => totals(s => sessDay(s) === d && inCat(s, i))) }));
  const maxH = Math.max(2, ...data.map(x => x.v.reduce((a, b) => a + b, 0) / 3600000));
  const W = innerWidth < 700 ? 420 : 840, H = 170, bw = W / 14, top = 18, base = H - 22, sc = (base - top) / maxH;
  let bars = '';
  data.forEach((x, i) => {
    const X = i * bw + bw * 0.22, w = bw * 0.56, dt = parseYmd(x.d);
    let y = base;
    x.v.forEach((ms, ci) => { const h = ms / 3600000 * sc; if (h < 0.5) return; y -= h; bars += `<rect x="${X + .5}" y="${y + .5}" width="${w - 1}" height="${Math.max(0, h - 1)}" ${catFill(ci)}/>`; });
    const tot = x.v.reduce((a, b) => a + b, 0);
    if (tot >= 180000) bars += `<text x="${X + w / 2}" y="${y - 5}" text-anchor="middle">${(tot / 3600000).toFixed(1)}</text>`;
    bars += `<text x="${X + w / 2}" y="${H - 6}" text-anchor="middle" ${x.d === td ? 'font-weight="700"' : 'opacity=".6"'}>${'SMTWTFS'[dt.getDay()]} ${dt.getDate()}</text>`;
  });
  // Settings: the chart as a circle (S.settings.trackChart = 'ring'): 14-day hours by category around a ring, total inside
  const ring = S.settings.trackChart === 'ring';
  let svg = `<svg viewBox="0 0 ${W} ${H}"><defs>${PATTERN_DEFS}</defs><line x1="0" x2="${W}" y1="${base + .5}" y2="${base + .5}" stroke="currentColor"/>${bars}</svg>`;
  if (ring) {
    const sums = [...Array(nC)].map((_, i) => data.reduce((a, x) => a + x.v[i], 0)), all = sums.reduce((a, b) => a + b, 0);
    const cx = W / 2, cy = H / 2, R = 78, r = 50, pt = (a, rad) => `${(cx + rad * Math.sin(a)).toFixed(2)} ${(cy - rad * Math.cos(a)).toFixed(2)}`;
    let a0 = 0, arcs = '';
    sums.forEach((ms, ci) => {
      if (!all || !ms) return;
      const a1 = a0 + ms / all * Math.PI * 2 - (ms === all ? 1e-4 : 0), big = a1 - a0 > Math.PI ? 1 : 0;
      arcs += `<path d="M${pt(a0, R)}A${R} ${R} 0 ${big} 1 ${pt(a1, R)}L${pt(a1, r)}A${r} ${r} 0 ${big} 0 ${pt(a0, r)}Z" ${catFill(ci)}><title>${esc(catLabel(ci))}: ${fmtHM(ms)}</title></path>`;
      a0 = a1;
    });
    svg = `<svg viewBox="0 0 ${W} ${H}" class="tring"><defs>${PATTERN_DEFS}</defs><circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="currentColor" stroke-opacity=".12" stroke-width="${R - r}"/>${arcs}
      <text x="${cx}" y="${cy + 2}" text-anchor="middle" style="font-size:20px;font-weight:700">${fmtHM(all)}</text><text x="${cx}" y="${cy + 18}" text-anchor="middle" opacity=".6">14 days</text></svg>`;
  }
  $('#chart').innerHTML = `<div class="lbl h" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span>Last 14 days · hours</span><span class="legend2">${[...Array(nC)].map((_, i) => `<span>${swatch(i)}${esc(catLabel(i))}</span>`).join('')}<span class="seg tchart" role="group" aria-label="Chart shape"><button type="button" data-tchart="bars" class="${ring ? '' : 'on'}">Bars</button><button type="button" data-tchart="ring" class="${ring ? 'on' : ''}">Circle</button></span></span></div>
    ${svg}${data.some(x => x.v.some(Boolean)) ? '' : '<div class="chartempty">No hours in the last 14 days.<br>Press Start above, or add time by hand below.</div>'}`;

  // log
  const byDay = {};
  [...S.sessions].sort((a, b) => b.start - a.start).slice(0, 120).forEach(s => { (byDay[sessDay(s)] ||= []).push(s); });
  $('#log').innerHTML = Object.entries(byDay).map(([d, l]) => `<div class="day"><div class="dh"><span>${d === td ? 'Today' : fmtDate(d)}</span><span>${fmtHM(l.reduce((a, s) => a + s.end - s.start, 0))}</span></div>
    ${l.map(s => `<div class="sess" data-id="${s.id}"><span class="tm">${fmtTime(hhmm(new Date(s.start)))}–${fmtTime(hhmm(new Date(s.end)))}</span><span class="lb" contenteditable="plaintext-only" spellcheck="false" data-lb title="Click to rename">${esc(s.label)}</span><span class="c" style="--tc:${catColor(catIdx(s.cat))}">${esc(catName(s.cat))}</span><span class="du">${fmtHM(s.end - s.start)}</span><button class="icon" data-del title="Delete">×</button></div>`).join('')}</div>`).join('')
    || `<div class="emptyx"><b>No time logged yet.</b><span>Type what you’re working on and press Start, or ▶ on any task. Forgot to time it? Add the minutes on the right.</span><div class="actions"><button class="btn solid" type="button" onclick="document.getElementById('tLabel').focus()">Start timing</button></div></div>`;
}
function tick() {
  const t = S.timer;
  if (ui.view === 'tracker') $('#clock').textContent = fmtClock(t ? Date.now() - t.start : 0);
  const nt = $('#navTimer');
  nt.hidden = !t;
  if (t) nt.innerHTML = `<b>${fmtClock(Date.now() - t.start)}</b><span>${esc(t.label)}</span>`;
  const f = $('#tkFocus');
  if (f) { if (!t) tkFocusClose(); else { const ms = Date.now() - t.start; f.querySelector('.tkfclock').textContent = fmtClock(ms); } }
}
// Focus mode: a full-screen animation and the running timer, nothing else
function tkFocus() {
  if (!S.timer || $('#tkFocus')) return;
  const f = document.createElement('div'); f.id = 'tkFocus'; f.className = 'tkfocus'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-label', 'Focus mode');
  f.innerHTML = `<div class="tkfbg" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="tkfring"><div class="tkfclock" role="timer"></div><input class="tkfname" aria-label="What you’re working on" spellcheck="false"></div>
    <button class="tkfx" type="button" aria-label="Leave focus mode" title="Leave focus mode (Esc)">×</button>`;
  document.body.append(f); tick();
  f.querySelector('.tkfx').onclick = tkFocusClose;
  const nm = f.querySelector('.tkfname'); nm.value = S.timer.label;
  nm.oninput = () => { if (!S.timer) return; S.timer.label = nm.value; save(); if (document.activeElement !== $('#tLabel')) $('#tLabel').value = nm.value; };
  nm.onkeydown = e => { if (e.key === 'Enter') nm.blur(); };
  let idle; f.onmousemove = () => { f.classList.add('moved'); clearTimeout(idle); idle = setTimeout(() => f.classList.remove('moved'), 1800); };
  f.querySelector('.tkfx').focus();
}
function tkFocusClose() { const f = $('#tkFocus'); if (f) { f.remove(); $('#tFocus')?.focus(); } }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#tkFocus')) { e.stopPropagation(); tkFocusClose(); } }, true);

/* ================= google sync ================= */
function eventFor(t) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const r = {
    summary: (t.done ? '✓ ' : '') + t.title,
    description: `${t.notes ? t.notes + '\n\n' : ''}[${catName(t.cat)}] — from Podium`,
    extendedProperties: { private: { ddTaskId: t.id } },
  };
  if (t.time) {
    const s = new Date(`${t.date}T${t.time}`), e = new Date(s.getTime() + (t.dur || 30) * 60000);
    r.start = { dateTime: localISO(s), timeZone: tz, date: null }; r.end = { dateTime: localISO(e), timeZone: tz, date: null };
  } else { r.start = { date: t.date, dateTime: null, timeZone: null }; r.end = { date: addDays(t.date, 1), dateTime: null, timeZone: null }; }
  return r;
}

let syncT;
function queueSync() { if (!G.connected) return; clearTimeout(syncT); syncT = setTimeout(() => sync(), 2500); }

async function gStatus() {
  try { const s = await api('GET', './api/google/status'); G.configured = s.configured; G.connected = s.connected; G.redirect = s.redirect; } catch { }
  renderNav();
}

async function sync() {
  if (!G.connected) return;
  if (G.syncing) { queueSync(); return; }
  G.syncing = true; G.error = null; renderNav();
  try {
    if (S.settings.pushTasks) {
      for (const t of [...S.tasks]) {
        if (t.date && t.title && (t.dirty || !t.gcalId)) {
          const sent = JSON.stringify(eventFor(t));
          const r = await api('POST', './api/google/upsert', { calendarId: t.gcalCal || S.settings.pushCalendar, eventId: t.gcalId, resource: JSON.parse(sent) });
          t.gcalId = r.id; t.gcalCal = r.calendarId; t.gUpdated = r.updated;
          t.dirty = JSON.stringify(eventFor(t)) !== sent || !t.date; // edited while we were sending
          if (!S.tasks.includes(t)) S.deletedEvents.push({ calendarId: r.calendarId, eventId: r.id });
        } else if (!t.date && t.gcalId) {
          S.deletedEvents.push({ calendarId: t.gcalCal || 'primary', eventId: t.gcalId }); t.gcalId = null; t.gUpdated = null;
        }
      }
    }
    while (S.deletedEvents.length) { await api('POST', './api/google/delete', S.deletedEvents[0]); S.deletedEvents.shift(); }
    save();
    await pull();
    G.lastSync = new Date();
  } catch (e) {
    G.error = e.message;
    if (e.status === 401) G.connected = false;
  }
  G.syncing = false;
  if (ui.view === 'map' || ui.view === 'flow') renderNav(); else renderView();
}

async function pull(around = ui.calMonth) {
  const min = new Date(around.getFullYear(), around.getMonth() - 1, 1), max = new Date(around.getFullYear(), around.getMonth() + 4, 1);
  const r = await api('GET', `./api/google/events?timeMin=${encodeURIComponent(min.toISOString())}&timeMax=${encodeURIComponent(max.toISOString())}`);
  G.events = r.events; G.calendars = r.calendars; G.range = [min, max];
  // two-way: if a task's event was edited in Google, bring the change back
  let changed = false;
  for (const ev of r.events) {
    if (!ev.taskId) continue;
    const t = S.tasks.find(x => x.id === ev.taskId);
    if (!t || t.dirty || !t.gUpdated || !(ev.updated > t.gUpdated)) continue;
    t.title = ev.title.replace(/^✓ /, ''); t.done = ev.title.startsWith('✓ ');
    if (ev.allDay) { t.date = ev.start; t.time = ''; }
    else { const s = new Date(ev.start); t.date = ymd(s); t.time = hhmm(s); t.dur = Math.max(5, Math.round((new Date(ev.end) - s) / 60000)); }
    t.gUpdated = ev.updated; t.gcalCal = ev.calendarId; changed = true;
  }
  if (changed) save();
}

// Chrome / Edge can install Podium as its own app: its own window and Dock icon, and opening it
// again brings that window back instead of opening another.
let pwaPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); pwaPrompt = e; if (typeof renderNav === 'function' && $('#upd')) renderNav(); });
addEventListener('appinstalled', async () => {
  pwaPrompt = null; toast('Installing Podium as an app…');
  try { const r = await api('POST', './api/mac-app/pwa'); if (G.update) G.update.pwa = !!r.shim; toast(r.dock ? 'Podium now has its own Dock icon. Open it from there.' : 'Podium is installed. Open it from Applications or Launchpad.'); } catch { }
  renderNav();
});
async function installPwa() {
  if (!pwaPrompt) return toast('In Chrome: ⋮ → Cast, save and share → Install page as app. In Edge: ⋯ → Apps → Install this site as an app.');
  const p = pwaPrompt; pwaPrompt = null; p.prompt(); try { await p.userChoice; } catch { } renderNav();
}
// Flow, Card search and Docs use the whole window: the sidebar fades away and comes back when you hover the left edge.
const AUTOHIDE = ['flow', 'cards', 'cut', 'practice', 'drills'];
function renderNav() {
  document.body.classList.toggle('autohide', !S.settings.navPin && (S.settings.navHideAll || AUTOHIDE.includes(ui.view))); // Settings → Look can keep it showing
  const vl = $('#verLbl'); if (vl) { vl.textContent = G.update && G.update.current ? 'Podium v' + G.update.current : ''; vl.title = 'What’s new'; vl.onclick = () => showChangelog(true); }
  updBanner();
  const up = $('#upd');
  if (G.updating) { up.hidden = false; up.innerHTML = `Updating to v${esc(G.update.latest)}…<br><span>The app reloads in a few seconds.</span>`; }
  else if (G.update && G.update.update && sessionStorage.getItem('dd-upd-later') === G.update.latest) { up.hidden = false; up.innerHTML = `Update available · v${esc(G.update.latest)}<br><button class="link" data-a="update">Update now</button>`; }
  else if (G.update && G.update.shell !== 'electron' && G.update.platform === 'darwin' && pwaPrompt && !G.update.pwa && !localStorage.getItem('dd-pwa-hide')) { up.hidden = false; up.innerHTML = `Give Podium its own Dock icon that shows when it’s open.<br><button class="link" data-a="pwa">Install as app</button> · <button class="link" data-a="pwa-hide">Not now</button>`; }
  else if (G.update && G.update.shell !== 'electron' && G.update.platform === 'darwin' && !G.update.macApp && !localStorage.getItem('dd-macapp-hide')) { up.hidden = false; up.innerHTML = `Open Podium like a normal app — no Terminal.<br><button class="link" data-a="macapp">Add to Applications</button> · <button class="link" data-a="macapp-hide">Not now</button>`; }
  else up.hidden = true;
  const g = $('#gbox');
  if (!G.configured) { g.innerHTML = `<div class="gs"><span class="dot"></span>Google Calendar</div><div class="glinks"><button class="link" data-g="setup">Set up sync</button></div>`; return; }
  if (!G.connected) {
    g.innerHTML = `<div class="gs"><span class="dot"></span>Google · not connected</div><div class="glinks"><a href="./auth/google">Connect</a></div>${G.error ? `<div class="err">${esc(G.error)}</div>` : ''}`; return;
  }
  const when = G.syncing ? 'syncing…' : G.lastSync ? 'synced ' + fmtTime(hhmm(G.lastSync)) : 'connected';
  g.innerHTML = `<div class="gs"><span class="dot ${G.syncing ? 'spin' : 'on'}"></span>Google · ${when}</div>
    <div class="glinks"><button class="link" data-g="sync">Sync now</button><button class="link" data-g="settings">Settings</button></div>${G.error ? `<div class="err">⚠ ${esc(G.error)}</div>` : ''}`;
}

function openGoogleSetup() {
  openDrawer(`
    <div class="lbl">Google Calendar</div><h2>Connect your calendars</h2>
    <p>Podium talks to Google directly from your computer. Google needs you to create a free “OAuth client” once (about 5 minutes):</p>
    <ol>
      <li>Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">console.cloud.google.com</a> and create a project (any name).</li>
      <li>Go to <b>APIs &amp; Services → Library</b>, search <b>Google Calendar API</b>, click <b>Enable</b>.</li>
      <li>Go to <b>Google Auth Platform → Branding / Audience</b> (the “OAuth consent screen”). Choose <b>External</b>, fill in an app name and your email, and add yourself under <b>Test users</b>.</li>
      <li>Go to <b>Clients → Create client</b>. Type: <b>Desktop app</b>. Click <b>Download JSON</b>.</li>
      <li>Choose that file here. Podium keeps a copy in its own data folder, so you can delete the download.</li>
    </ol>
    <label class="btn solid gcred">Choose the downloaded JSON file…<input type="file" id="gCredFile" accept=".json,application/json" hidden></label>
    <div class="note">Google shows an “unverified app” screen — that’s your own app; click Continue. In “Testing” mode Google makes you reconnect every 7 days; on the Audience page click “Publish app” to avoid that.</div>
    `, 'gsetup');
  $('#gCredFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; let json;
    try { json = JSON.parse(await f.text()); } catch { return toast('That file isn’t JSON. Download it again from Clients → Download JSON'); }
    const r = await fetch('./api/google/credentials', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ json }) }).catch(() => null);
    if (!r || !r.ok) { const m = r && (await r.json().catch(() => ({}))).error; return toast(m || 'Couldn’t save it'); }
    await gStatus(); closeDrawer(); toast('Saved. Click Connect to sign in with Google.');
  };
}

function openGoogleSettings() {
  const writable = G.calendars.filter(c => c.writable);
  openDrawer(`
    <div class="lbl">Google Calendar</div><h2>Sync settings</h2>
    <label class="chk"><input type="checkbox" id="gsPush" ${S.settings.pushTasks ? 'checked' : ''}>Put tasks that have a date on Google Calendar</label>
    <label><span class="lbl">Add tasks to calendar</span><select id="gsCal">${writable.map(c => `<option value="${esc(c.id)}" ${c.id === S.settings.pushCalendar || (S.settings.pushCalendar === 'primary' && c.primary) ? 'selected' : ''}>${esc(c.name)}${c.primary ? ' (main)' : ''}</option>`).join('')}</select></label>
    <div><div class="lbl h">Show these calendars</div>${G.calendars.map(c => `<label class="chk"><input type="checkbox" data-cal="${esc(c.id)}" ${S.settings.hiddenCals.includes(c.id) ? '' : 'checked'}>${esc(c.name)}</label>`).join('') || '<p>Sync first to load your calendars.</p>'}</div>
    <div class="note">Changes you make to a task’s event in Google (time, title, ✓) come back into Podium on the next sync. Syncs every 5 minutes and after each edit.</div>
    <div class="actions"><button class="btn" data-a="sync">Sync now</button><button class="btn ghost" data-a="disc">Disconnect</button></div>`, 'gsettings');
  $('#gsPush').onchange = e => { S.settings.pushTasks = e.target.checked; save(); queueSync(); };
  $('#gsCal').onchange = e => { const c = G.calendars.find(x => x.id === e.target.value); S.settings.pushCalendar = c && c.primary ? 'primary' : e.target.value; save(); };
  $$('[data-cal]', drawer).forEach(cb => cb.onchange = () => {
    const id = cb.dataset.cal; S.settings.hiddenCals = S.settings.hiddenCals.filter(x => x !== id); if (!cb.checked) S.settings.hiddenCals.push(id); save(); renderView();
  });
  drawer.onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'sync') sync();
    if (a === 'disc' && await pdAsk('Disconnect Google Calendar?', { body: 'Your tasks stay here.', ok: 'Disconnect' })) {
      await api('POST', './api/google/disconnect'); G.connected = false; G.events = []; closeDrawer(); renderView();
    }
  };
}

/* ================= map templates ================= */
function openTemplates() {
  openDrawer(`<div class="lbl">New board</div><h2>Start from a template</h2>
    <p>Each template lays out the parts of the position, with the usual answers in dashed boxes. Rename and fill in the boxes.</p>
    <div class="tpls">${Object.entries(TEMPLATES).map(([k, t]) => `<button class="tpl" data-tpl="${k}"><b>${esc(t.name)}</b><span>${t.nodes.length ? t.nodes.length + ' boxes' : 'empty'}</span></button>`).join('')}
    <button class="tpl" data-topicmap><b>Topic map · ${TOPIC.season}</b><span>affs + neg positions</span></button>
    <button class="tpl" data-fromfile><b>From a file</b><span>Word, PDF or text: boxes filled in</span></button></div>`, 'templates');
  drawer.onclick = e => { const t = e.target.closest('[data-tpl]'); if (t) newBoardFromTemplate(t.dataset.tpl); if (e.target.closest('[data-topicmap]')) newTopicBoard(); if (e.target.closest('[data-fromfile]')) openMapFromFile(); };
}
/* ================= a research map from a file ================= */
// Word and text files can be read right here: pockets, hats and blocks become boxes, and each tag becomes a card box
// with its cite. "Autofill with the Engine" has Claude read any file (PDFs and articles too) and fill in the arguments.
function openMapFromFile(file) {
  const st = ui.mff = ui.mff || { side: '', how: 'auto' };
  if (file !== undefined) st.file = file;
  const f = st.file, canLocal = f && /\.(docx|txt|md)$/i.test(f.name), claude = EG.status && EG.status.claude;
  openDrawer(`<div class="lbl">New board</div><h2>Map a file</h2>
    <p class="note">Pick a speech doc, a backfile, an article or notes. Podium lays out its arguments as boxes on a new board.</p>
    <label class="mffpick"><input type="file" id="mffIn" accept=".docx,.pdf,.txt,.md,.html,.htm"><span class="btn">${f ? 'Choose a different file' : 'Choose a file'}</span><span class="mffname">${f ? esc(f.name) : 'Word (.docx), PDF, text or Markdown'}</span></label>
    <div class="mffdrop" id="mffDrop">or drop a file here</div>
    <label><span class="lbl">This file is</span>${seg('mffside', [['', 'Either side'], ['aff', 'Aff'], ['neg', 'Neg']], st.side)}</label>
    <label><span class="lbl">How to fill it in</span>${seg('mffhow', [['auto', 'Autofill (Engine)'], ['local', 'Headings and tags']], st.how)}</label>
    <p class="note">${st.how === 'auto' ? `Claude reads the whole file and writes each argument’s claim and warrant, and the key line of each card. Works with PDFs and articles. Uses your Claude plan and takes about a minute.${claude === false ? ' <b>The Engine isn’t set up on this computer yet</b>: see the Engine tab.' : ''}` : 'Instant, and nothing leaves your computer. For Word and text files: pockets, hats and blocks become boxes, and each tag becomes a card box with its cite.'}</p>
    <div class="actions"><button class="btn solid" id="mffGo" ${f ? '' : 'disabled'}>Make the board</button></div>
    <p class="note" id="mffMsg" role="status"></p>`, 'mapfile');
  if (!EG.status && !st.checking) { st.checking = true; egCheck().then(() => { if (ui.drawer === 'mapfile') openMapFromFile(); }); }
  const pick = x => { if (x) openMapFromFile(x); };
  $('#mffIn').onchange = e => pick(e.target.files[0]);
  const dz = $('#mffDrop');
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('on'); }; dz.ondragleave = () => dz.classList.remove('on');
  dz.ondrop = e => { e.preventDefault(); pick(e.dataTransfer.files[0]); };
  $('[data-seg=mffside]', drawer).onclick = e => { const b = e.target.closest('button'); if (b) { st.side = b.dataset.v; openMapFromFile(); } };
  $('[data-seg=mffhow]', drawer).onclick = e => { const b = e.target.closest('button'); if (b) { st.how = b.dataset.v; openMapFromFile(); } };
  $('#mffGo').onclick = async () => {
    const msg = $('#mffMsg'), btn = $('#mffGo');
    if (st.how === 'local' && !canLocal) { msg.textContent = 'Only Word and text files can be read without the Engine. Choose Autofill with the Engine for this file.'; return; }
    btn.disabled = true;
    try {
      let map;
      if (st.how === 'local') map = mapFromParas(f.name, await docParagraphs(f), st.side);
      else {
        if (f.size > 18e6) throw new Error('That file is too big (18 MB at most)');
        msg.innerHTML = '<span class="egspin"></span> Uploading…';
        const data = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = () => no(new Error('Couldn’t read the file')); fr.readAsDataURL(f); });
        const up = await api('POST', './api/engine/upload', { name: f.name, data });
        msg.innerHTML = '<span class="egspin"></span> Claude is reading the file and mapping its arguments. This takes about a minute…';
        const r = await api('POST', './api/map/autofill', { rel: up.rel, side: st.side });
        if (r.error) throw new Error(r.error);
        map = { title: r.title || f.name.replace(/\.[^.]+$/, ''), nodes: r.nodes };
      }
      if (!map.nodes.length) throw new Error('Podium didn’t find any headings or tags in that file. Try Autofill with the Engine.');
      const n = buildMapBoard(map); ui.mff = null;
      closeDrawer(); go('map'); setTimeout(fitMap, 30); toast(`Board made with ${n} boxes`);
    } catch (e) { msg.textContent = e.message; btn.disabled = false; }
  };
}
// Headings and tags of a Word or text file, as a tree.
function mapFromParas(name, paras, side) {
  const items = docArgs(paras), title = name.replace(/\.[^.]+$/, ''), nodes = [{ id: 'root', parent: null, type: 'topic', title }];
  const stack = []; // open headings by level
  const headType = side === 'aff' ? 'aff' : side === 'neg' ? 'neg' : 'topic';
  let i = 0;
  for (const it of items) {
    const id = 'n' + (++i);
    if (it.head) {
      while (stack.length && stack[stack.length - 1].level >= it.head) stack.pop();
      nodes.push({ id, parent: stack.length ? stack[stack.length - 1].id : 'root', type: headType, title: it.text.slice(0, 120) });
      stack.push({ id, level: it.head });
    } else nodes.push({ id, parent: stack.length ? stack[stack.length - 1].id : 'root', type: it.analytic ? 'note' : 'card', title: it.text.slice(0, 160), body: it.cite || '' });
    if (nodes.length >= 200) break;
  }
  // a file with one top heading: that heading is the root
  const top = nodes.filter(n => n.parent === 'root');
  if (top.length === 1 && top[0].type !== 'card' && top[0].type !== 'note') { nodes.shift(); top[0].parent = null; top[0].type = 'topic'; }
  return { title, nodes };
}
// Puts the tree on a new board: left to right by depth, children stacked under each other, each parent beside the middle of its children.
function buildMapBoard(map) {
  const types = new Set(NODE_TYPES.map(t => t[0]));
  const list = map.nodes.filter(n => n && n.id != null).map(n => ({ ...n, id: String(n.id), parent: n.parent == null ? null : String(n.parent) }));
  const byId = new Map(list.map(n => [n.id, n])), kids = new Map();
  for (const n of list) { if (n.parent && !byId.has(n.parent)) n.parent = null; if (n.parent === n.id) n.parent = null; }
  // a cycle would never be placed: break it
  for (const n of list) { let p = n.parent, hops = 0; while (p && hops++ < 200) p = byId.get(p).parent; if (hops >= 200) n.parent = null; }
  for (const n of list) if (n.parent) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
  const roots = list.filter(n => !n.parent);
  const b = addBoard(map.title || 'Mapped file'), DX = 320;
  // about how tall a box is: boxes are at most 240px wide, so long titles and bodies wrap
  const tall = n => 46 + Math.ceil(String(n.title || '').length / 28) * 17 + (n.body ? Math.ceil(Math.min(String(n.body).length, 400) / 34) * 15 + 6 : 0);
  let cursor = 0;
  const place = (n, depth) => {
    const ch = kids.get(n.id) || [];
    if (!ch.length) { n.y = cursor; cursor += tall(n) + 26; } else { ch.forEach(c => place(c, depth + 1)); n.y = Math.max((ch[0].y + ch[ch.length - 1].y) / 2, ch[0].y); }
    n.x = depth * DX;
  };
  roots.forEach(r => { place(r, 0); cursor += 60; });
  for (const n of list) {
    n.nid = uid();
    S.nodes.push({ id: n.nid, boardId: b.id, type: types.has(n.type) ? n.type : 'note', title: String(n.title || '').slice(0, 200), body: String(n.body || '').slice(0, 2000), url: /^https?:\/\//.test(n.url || '') ? n.url : '', x: Math.round(n.x), y: Math.round(n.y) });
  }
  for (const n of list) if (n.parent) {
    const p = byId.get(n.parent), answer = (n.type === 'aff' && p.type === 'neg') || (n.type === 'neg' && p.type === 'aff');
    S.edges.push({ id: uid(), boardId: b.id, from: n.nid, to: p.nid, kind: answer ? 'answer' : 'link', label: '' });
  }
  save(); return list.length;
}
function addBoard(name) { const b = { id: uid(), name, view: { x: 120, y: 110, k: 1 } }; S.boards.push(b); ui.boardId = b.id; return b; }
async function newBoardFromTemplate(key) {
  const t = TEMPLATES[key], [name] = await pdAsk('Name this board', { ok: 'Create', fields: [['Name', t.name === 'Blank board' ? 'New board' : t.name]] }) || []; if (!name) return;
  const b = addBoard(name), ids = {};
  t.nodes.forEach(([k, type, title, x, y, body]) => { const id = uid(); ids[k] = id; S.nodes.push({ id, boardId: b.id, type, title, body: body || '', url: '', x, y }); });
  t.edges.forEach(([a, c, kind]) => S.edges.push({ id: uid(), boardId: b.id, from: ids[a], to: ids[c], kind: kind || 'link', label: '' }));
  save(); closeDrawer(); go('map'); if (t.nodes.length) setTimeout(fitMap, 30); toast('Board created');
}
function newTopicBoard() {
  const b = addBoard('Topic ' + TOPIC.season);
  const add = (type, title, x, y, body = '') => { const n = { id: uid(), boardId: b.id, type, title, body, url: '', x, y }; S.nodes.push(n); return n; };
  const center = add('topic', TOPIC.resolution.replace('Resolved: ', ''), 380, 300);
  TOPIC.affs.forEach(([t, d], i) => S.edges.push({ id: uid(), boardId: b.id, from: add('aff', t, -40, i * 110, d).id, to: center.id, kind: 'link', label: '' }));
  TOPIC.neg.forEach(([t, d], i) => S.edges.push({ id: uid(), boardId: b.id, from: add('neg', t, 820, i * 150, d).id, to: center.id, kind: 'answer', label: '' }));
  save(); closeDrawer(); go('map'); setTimeout(fitMap, 30); toast('Topic map created');
}

/* ================= card search (openCaselist) ================= */
// Two sources, and neither uses Claude. The archive: cards from the OpenCaselist dataset that you download once,
// by season, and search on this computer with no internet. Live: openCaselist's own search, signed in with Tabroom.
const CL = { arch: null, live: null, lists: null, poll: null };
// My folder (the connected folder's cards) is the default once a folder is connected, and the only source in the browser version
const clSrc = () => window.PODIUM_WEB ? 'folder' : ['live', 'logos', 'folder', 'archive', 'all'].includes(ui.cardSrc) ? ui.cardSrc : (S.settings.searchFolders || []).length ? 'folder' : 'archive';
const isLogos = id => !String(id).includes(':');
const isFolder = id => String(id).startsWith('fo:'); // Logos ids are hex; archive ids are list:piece:row
const fmtMB = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
async function clRefresh() {
  try { CL.arch = await api('GET', './api/caselist/archive'); } catch { }
  const j = CL.arch && CL.arch.job;
  clearTimeout(CL.poll); if (j && j.running) CL.poll = setTimeout(clRefresh, 1500);
  if (ui.view === 'cards') clBar();
  if (ui.drawer === 'clarch') clArchDrawer(true);
}
async function clLiveRefresh() {
  try { CL.live = await api('GET', './api/caselist/status'); } catch { CL.live = { signedIn: false }; }
  if (CL.live.signedIn && !CL.lists) { try { const r = await api('GET', './api/caselist/lists'); if (r.lists) CL.lists = r.lists; else if (r.signedOut) CL.live = { signedIn: false }; } catch { } }
  if (ui.view === 'cards') clBar();
}
function clJobLine(j) {
  if (!j) return '';
  const what = j.kind === 'catalog' ? 'Finding the seasons in the dataset' : 'Downloading cards';
  if (j.running) return `<div class="cljob"><span class="egspin"></span> ${what}: ${j.done} of ${j.total || '…'}${j.bytes ? ' · ' + fmtMB(j.bytes) + ' so far' : ''}. ${esc(j.msg || '')} <button class="btn" type="button" data-clstop>Stop</button></div>`;
  return j.error ? `<div class="cljob" role="alert">${esc(j.msg)}</div>` : '';
}
// The line under the search bar: what you're searching, and the way to set it up.
function clBar() {
  const el = $('#cardSrcBar'); if (!el) return;
  $$('#cardSrc button').forEach(b => b.classList.toggle('on', b.dataset.v === clSrc()));
  $('#v-cards').dataset.src = clSrc();
  if (clSrc() === 'folder') { el.innerHTML = pwFolderBar(); return; }
  if (clSrc() === 'all') { el.innerHTML = `Searching every source at once: your folder, your openCaselist archive, Logos${CL.live && CL.live.signedIn ? ' and openCaselist live' : ''}. A source that doesn’t answer is skipped. Haku has no search Podium can use: <a href="${esc('https://haku.cards/search?q=' + encodeURIComponent(ui.cardQ || '').replace(/%20/g, '+'))}" target="_blank" rel="noopener">search Haku ↗</a>`; return; }
  if (clSrc() === 'archive') {
    const a = CL.arch; if (!a) { el.innerHTML = 'Loading your archive…'; return; }
    const have = Object.values(a.have), rows = have.reduce((n, h) => n + h.rows, 0);
    el.innerHTML = (have.length
      ? `Searching ${rows.toLocaleString()} cards from ${have.length} caselist${have.length === 1 ? '' : 's'} on this computer, no internet needed. <button class="lnk" type="button" data-clmanage>Manage archive</button>`
      : `Your archive is empty. <button class="lnk" type="button" data-clmanage>Choose seasons to download</button> from the OpenCaselist dataset (2013 to 2024), then search them offline.`)
      + clJobLine(a.job);
    return;
  }
  if (clSrc() === 'logos') {
    const hq = 'https://haku.cards/search?q=' + encodeURIComponent(ui.cardQ || '').replace(/%20/g, '+');
    el.innerHTML = `Results from <a href="https://logos-debate.netlify.app" target="_blank" rel="noopener">Logos</a>, a free volunteer-run card database. Also try <a href="${esc(ui.cardQ ? hq : 'https://haku.cards')}" target="_blank" rel="noopener">Haku ↗</a>. Database cards are someone else's cut: keep their credit and check them against the source.`;
    return;
  }
  const s = CL.live;
  if (!s) { el.innerHTML = 'Checking openCaselist…'; return; }
  if (!s.signedIn) {
    if ($('#clSignin', el)) return; // already showing: don't wipe what's being typed
    el.innerHTML = `<form id="clSignin" class="clsign" autocomplete="on">
      <span>Sign in with your Tabroom account to search openCaselist live.</span>
      <input name="user" type="text" placeholder="Tabroom email" autocomplete="username" aria-label="Tabroom email" autocapitalize="off" spellcheck="false" required>
      <input name="pass" type="password" placeholder="Password" autocomplete="current-password" aria-label="Tabroom password" required>
      <button class="btn">Sign in</button>${window.podiumApp && window.podiumApp.caselist ? '<button class="btn" type="button" data-clweb>Sign in on the openCaselist website</button>' : ''}<span class="clmsg" role="alert"></span>
      <div class="note">Your password goes to openCaselist and nowhere else. Podium keeps only the sign-in it gets back, on this computer.</div></form>`;
    return;
  }
  ui.clShard = ui.clShard || (S.settings || {}).clList || '';
  const al = CL.alerts, nNew = al && al.items ? al.items.filter(x => x.isNew).length : 0;
  const opts = (CL.lists || []).map(c => `<option value="${esc(c.name)}" ${c.name === ui.clShard ? 'selected' : ''}>${esc(c.display)}</option>`).join('');
  el.innerHTML = `Live from <a href="https://opencaselist.com" target="_blank" rel="noopener">openCaselist</a> as ${esc(s.user || 'you')}. Caselist <select id="clShard" aria-label="Caselist">${opts || '<option value="">All</option>'}</select>
    · openCaselist allows 4 searches a minute. <button class="lnk" type="button" data-clalerts>Opponent disclosures${nNew ? ` (${nNew} new)` : ''}</button> · <button class="lnk" type="button" data-clsignout>Sign out</button>`;
  if (!ui.clShard && CL.lists && CL.lists[0]) ui.clShard = $('#clShard').value;
  if (ui.clShard && !S.settings.clList) { S.settings.clList = ui.clShard; save(); }
  if (!al || al.list !== ui.clShard) clAlertCheck();
}
/* Opponent disclosure alerts: new rounds on openCaselist from schools entered at your upcoming tournaments.
   One request per check (the caselist's recent changes), matched by school name here. No Claude. */
const clNorm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/\b(high school|senior high|school|hs|the)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
function clWatched() {
  const out = new Map();
  for (const t of (typeof upAhead === 'function' ? upAhead() : [])) for (const e of t.teams || []) {
    const sch = e.school || String(e.code || '').replace(/\s+\S+$/, ''); const k = clNorm(sch); if (!k || k.length < 3) continue;
    if (!out.has(k)) out.set(k, { school: sch, tourns: new Set() }); out.get(k).tourns.add(t.name + (t.date ? ' (' + t.date.slice(5).replace('-', '/') + ')' : ''));
  }
  return out;
}
async function clAlertCheck(quiet) {
  const list = ui.clShard || (S.settings || {}).clList; if (!list || clAlertCheck.busy) return;
  const w = clWatched(); clAlertCheck.busy = true;
  try {
    const r = await api('GET', './api/caselist/recent?list=' + encodeURIComponent(list));
    if (r.signedOut) { CL.live = { signedIn: false }; return; }
    if (r.error) { CL.alerts = { list, error: r.error, items: [] }; return; }
    const iso = v => String(v || '').replace(' ', 'T'), seen = iso(((S.settings || {}).clSeen || {})[list]) || new Date(Date.now() - 7 * 864e5).toISOString(); // first time: the last week counts as new
    const items = [];
    for (const x of r.recent) {
      const k1 = clNorm(x.schoolDisplay), k2 = clNorm(x.school);
      const hit = w.get(k1) || w.get(k2) || [...w.entries()].find(([k]) => k.length >= 5 && (k1.startsWith(k) || k.startsWith(k1)))?.[1];
      if (hit) items.push({ ...x, tourns: [...hit.tourns], isNew: iso(x.at) > seen });
    }
    CL.alerts = { list, items, watched: w.size, at: Date.now() };
    const n = items.filter(x => x.isNew).length;
    if (quiet && n) toast(`${n} new disclosure${n === 1 ? '' : 's'} on openCaselist from teams at your upcoming tournaments. See Card search › openCaselist.`, 7000);
  } catch { } finally { clAlertCheck.busy = false; if (ui.view === 'cards') clBar(); if (ui.drawer === 'clalerts') clAlertsDrawer(); }
}
function clAlertsDrawer() {
  const a = CL.alerts || { items: [] }, list = a.list || ui.clShard;
  const site = x => 'https://opencaselist.com/' + [list, x.school, x.team].map(encodeURIComponent).join('/');
  const rows = (a.items || []).slice().sort((p, q) => (q.at || '').localeCompare(p.at || '')).map(x => `<div class="clal ${x.isNew ? 'new' : ''}">
      <div><b>${esc(x.teamDisplay || x.schoolDisplay)}</b> ${x.isNew ? '<span class="tag pos">New</span>' : ''} <span class="lbl">${esc((x.at || '').slice(0, 10))}</span></div>
      <div class="lbl">${esc([x.side === 'A' ? 'Aff' : x.side === 'N' ? 'Neg' : x.side, x.tournament, x.round ? 'round ' + x.round : '', x.opponent ? 'vs ' + x.opponent : ''].filter(Boolean).join(' · '))}</div>
      <div class="note">At your ${esc(x.tourns.join(', '))}</div>
      <div class="actions"><a class="btn" href="${esc(site(x))}" target="_blank" rel="noopener">Open on openCaselist ↗</a>${x.file ? `<button class="btn" data-clfile="${esc(x.file)}">Download file</button>` : ''}</div></div>`).join('');
  openDrawer(`<div class="lbl">Card search</div><h2>Opponent disclosures</h2>
    <p class="note">New rounds disclosed on openCaselist (${esc(list || 'no caselist picked')}) by schools entered at your upcoming tournaments. Add entries to a tournament in Tournaments to watch its schools. Podium checks when you open Card search and every half hour while it's open.</p>
    ${a.error ? `<p role="alert">${esc(a.error)}</p>` : ''}
    ${!a.watched && !a.error ? '<p>No upcoming tournament has entries yet.</p>' : rows || `<p>Nothing recent from the ${a.watched} schools you'll face.</p>`}
    <div class="actions"><button class="btn solid" data-clseen>Mark all as seen</button><button class="btn" data-clrecheck>Check now</button></div>`, 'clalerts');
  drawer.onclick = async e => {
    if (e.target.closest('[data-clseen]')) { S.settings.clSeen = { ...(S.settings.clSeen || {}), [list]: new Date().toISOString() }; (a.items || []).forEach(x => x.isNew = false); save(); clAlertsDrawer(); clBar(); }
    if (e.target.closest('[data-clrecheck]')) clAlertCheck();
    const fl = e.target.closest('[data-clfile]'); if (fl) { toast('Downloading…'); try { const r = await api('POST', './api/caselist/file', { path: fl.dataset.clfile }); toast(r.error || (r.signedOut ? 'Sign in to openCaselist again' : 'Saved in Downloads › Podium caselist')); } catch (err) { toast(err.message); } }
  };
}
// in the background: a check soon after Podium opens and every half hour, only when signed in to openCaselist
setTimeout(async function clAlertTick() {
  setTimeout(clAlertTick, 30 * 60_000);
  if (!(S.settings || {}).clList) return;
  try { const st = await api('GET', './api/caselist/status'); if (st.signedIn) { CL.live = CL.live || st; clAlertCheck(true); } } catch { }
}, 20000);
function clArchDrawer(refresh) {
  const a = CL.arch || {}, cat = a.catalog, have = a.have || {}, j = a.job, busy = j && j.running;
  const keep = refresh && ui.drawer === 'clarch' ? new Set($$('[data-cl]:checked', drawer).map(x => x.value)) : null;
  let h = `<div class="lbl">Card search</div><h2>Your caselist archive</h2>
    <p class="note">Cards from the <a href="https://huggingface.co/datasets/Yusuf5/OpenCaselist" target="_blank" rel="noopener">OpenCaselist dataset</a> (MIT license): evidence debaters disclosed on openCaselist from 2013 to 2024. Download the seasons you want once; searching them works with no internet. The sizes are rough download sizes; what's kept on disk is smaller.</p>
    ${clJobLine(j)}`;
  if (!cat) {
    h += `<p>First Podium reads which seasons are in the dataset. That's a few MB and takes a minute or two.</p>
      <div class="actions"><button class="btn solid" data-clcat ${busy ? 'disabled' : ''}>Find seasons</button></div>`;
  } else {
    const rows = cat.lists.map(l => {
      const hv = have[l.name], on = keep ? keep.has(l.name) : false;
      return `<label class="clrow"><input type="checkbox" data-cl value="${esc(l.name)}" ${on ? 'checked' : ''}>
        <span class="clname">${esc(l.display)}</span><span class="lbl">${l.rows.toLocaleString()} cards · about ${fmtMB(l.bytes)}</span>
        <span class="lbl">${hv ? (hv.complete ? 'In archive · ' + fmtMB(hv.bytes) : 'Partly downloaded') : ''}</span></label>`;
    }).join('');
    h += `<div class="clrows">${rows}</div>
      <div class="actions"><button class="btn solid" data-cladd ${busy ? 'disabled' : ''}>Download selected</button><button class="btn" data-clrm ${busy ? 'disabled' : ''}>Remove selected</button><button class="btn" data-clcat ${busy ? 'disabled' : ''}>Check for new seasons</button></div>
      <p class="note">A stopped download picks up where it left off when you download again.</p>`;
  }
  if (refresh && ui.drawer === 'clarch') { const y = drawer.scrollTop; drawer.innerHTML = `<button class="x" data-close title="Close (Esc)" aria-label="Close panel">×</button>` + h; drawer.scrollTop = y; }
  else openDrawer(h, 'clarch');
  drawer.onclick = async e => {
    const sel = () => $$('[data-cl]:checked', drawer).map(x => x.value);
    try {
      if (e.target.closest('[data-clstop]')) { await api('POST', './api/caselist/stop'); return clRefresh(); }
      if (e.target.closest('[data-clcat]')) { const r = await api('POST', './api/caselist/catalog'); if (r.error) toast(r.error); return clRefresh(); }
      if (e.target.closest('[data-cladd]')) { const l = sel(); if (!l.length) return toast('Tick the seasons to download'); const r = await api('POST', './api/caselist/archive', { add: l }); if (r.error) toast(r.error); return clRefresh(); }
      if (e.target.closest('[data-clrm]')) { const l = sel().filter(k => have[k]); if (!l.length) return toast('Tick seasons that are in your archive'); const r = await api('POST', './api/caselist/archive', { remove: l }); if (r.error) toast(r.error); else toast('Removed from your archive'); ui.cardRes = null; return clRefresh(); }
    } catch (err) { toast(err.message); }
  };
}
function renderCards() {
  $$('#cardSide button').forEach(b => b.classList.toggle('on', b.dataset.v === ui.cardSide));
  clBar();
  if (!CL.arch) clRefresh();
  if (clSrc() === 'live' && !CL.live) clLiveRefresh();
  const r = ui.cardRes, el = $('#cardResults'); el.classList.add('fsres');
  if ((!r || r.src !== clSrc()) && clSrc() === 'all') { el.innerHTML = `<div class="emptyx"><span class="emptyic">${ic('search')}</span><b>Search everywhere</b><span>Your folder, your archive, Logos and openCaselist together. Sources that don’t load are skipped.</span></div>`; return; }
  if ((!r || r.src !== clSrc()) && clSrc() === 'folder') { el.innerHTML = `<div class="emptyx"><span class="emptyic">${ic('search')}</span><b>Search your folder</b><span>Search for a claim, an author or a topic word. "Quote" a phrase to match it exactly. Only cards show here.</span></div>`; return; }
  if (!r || r.src !== clSrc()) { el.innerHTML = `<div class="emptyx"><span class="emptyic">${ic('search')}</span><b>${clSrc() === 'live' ? 'Search openCaselist' : clSrc() === 'logos' ? 'Search Logos + Haku' : 'Search your card archive'}</b><span>${clSrc() === 'live' ? 'Look up a team, a school or words in their disclosed files.' : clSrc() === 'logos' ? 'Search for a claim, an author or a topic word.' : 'Search for a claim, an author or a topic word. "Quote" a phrase to match it exactly.'}</span></div>`; return; }
  if (r.loading && !r.items.length) { el.innerHTML = r.slow ? `<div class="empty" style="text-align:center">Still waiting on Logos. It’s a free volunteer server, so it’s slow right now.<div class="actions" style="justify-content:center;margin-top:10px"><button class="btn" data-insteadarch>Search my archive instead</button><button class="btn" data-insteadlive>Search openCaselist instead</button></div></div>` : '<div class="empty">Searching…</div>'; return; }
  if (r.error) { el.innerHTML = `<div class="empty">${esc(r.error)}</div>`; return; }
  if (r.src === 'all' && !r.loading && !r.items.length && !(r.live || []).length) { el.innerHTML = `<div class="empty">Nothing found${r.skipped && r.skipped.length ? ` (${esc(r.skipped.join(', '))} didn’t answer)` : ''}.</div>`; return; }
  if (r.src === 'live') {
    el.innerHTML = `<div class="lbl rescount">${r.items.length} result${r.items.length === 1 ? '' : 's'} on openCaselist</div>` + r.items.map(liveRow).join('');
    return;
  }
  const items = r.src === 'logos' || r.src === 'all' ? r.items.filter(c => !ui.cardSide || !c.side || c.side === ui.cardSide) : r.items, total = r.src === 'logos' || r.src === 'all' ? items.length : r.total;
  ui.cardOpen = ui.cardOpen || {};
  el.innerHTML = `<div class="lbl rescount">${total.toLocaleString()} card${total === 1 ? '' : 's'}${r.src === 'logos' ? ' from Logos' : r.src === 'folder' ? ' in your folder' + (total > items.length ? `, best ${items.length} shown` : '') : r.src === 'all' ? ` from ${esc(r.from.join(', '))}${r.loading ? ' (still searching…)' : ''}${r.skipped.length ? ` · skipped ${esc(r.skipped.join(', '))}` : ''}` : ''}${ui.cardSide ? ' (' + (ui.cardSide === 'A' ? 'aff' : 'neg') + ' only)' : ''}${r.total > 2000 ? ', best 2,000 shown' : ''}${clSendPick()}</div>` +
    items.map(clRow).join('') +
    (r.src === 'all' && (r.live || []).length ? `<div class="lbl rescount">openCaselist live: teams and files</div>` + r.live.map(liveRow).join('') : '') +
    (r.more ? `<div class="actions"><button class="btn" data-more>${r.loading ? 'Loading…' : 'More results'}</button></div>` : '');
  clFillPreviews();
}
// The search only returns the highlighted words as plain text; swap in the real card's highlighted runs (emphasis boxes and all).
let clPrevRun = 0;
async function clFillPreviews() {
  const run = ++clPrevRun;
  for (const el of $$('#cardResults .fsprev[data-prev]').slice(0, 30)) {
    let c; try { c = await clFetchCard(el.dataset.prev); } catch { continue; }
    if (run !== clPrevRun) return; // a newer search replaced these results
    el.removeAttribute('data-prev'); el.classList.add('cmro');
    el.innerHTML = '<span class="sr">Highlighted: </span>' + cardParas(clHouse(c).runs).map(p => `<p class="cm-body">${p.map(x => cardRun(x)).join('')}</p>`).join('');
  }
}
// openCaselist's snippets come with <b> around the words that matched; everything else is shown as text.
const clSnip = s => esc(s).replace(/&lt;(\/?)b&gt;/g, '<$1b>');
function liveRow(x) {
  const site = 'https://opencaselist.com/' + x.path.split('/').map(encodeURIComponent).join('/');
  const where = [x.caselist, x.school, x.team].filter(Boolean).map(esc).join(' · ');
  return `<div class="fsr card"><div class="fshead"><span class="tag pos">${x.type === 'team' ? 'Team' : x.type === 'cite' ? 'Cites' : 'File'}</span>
    <div class="fsmain"><div class="ctag">${esc(x.title || [x.school, x.team].filter(Boolean).join(' ') || x.path)}</div>
    <div class="fscrumb">${where}</div>${x.snippet ? `<div class="fssnip">${clSnip(x.snippet)}</div>` : ''}
    <div class="actions">${x.path ? `<a class="btn" href="${esc(site)}" target="_blank" rel="noopener">Open on openCaselist ↗</a>` : ''}${x.download ? `<button class="btn" data-clfile="${esc(x.download)}">Download file</button>` : ''}</div></div></div></div>`;
}
// A caselist card in the house format cards.js draws (the same white Calibri box as Files).
function clHouse(c) {
  if (Array.isArray(c.runs) && !c.body) return c; // a card from your folder is in the house format already
  const runs = [];
  cardRuns(c).forEach((para, pi) => {
    if (pi) runs.push([0, '\n']);
    para.forEach(([t, v]) => { let f = 0; if (v & 1) f |= 1; if (v & 4) f |= 3; if (v & 2) f |= 5; runs.push([f, t]); });
  });
  const cite = c.cite || '', citeRuns = [], fl = new Uint8Array(cite.length); let i = 0;
  (c.cite_emphasis || []).forEach(([a, b]) => { for (let k = Math.max(0, a); k < Math.min(b, cite.length); k++) fl[k] = 1; });
  while (i < cite.length) { let j = i; while (j < cite.length && fl[j] === fl[i]) j++; citeRuns.push([fl[i] ? 2 : 0, cite.slice(i, j)]); i = j; }
  return { tag: (c.tag || '').trim(), cite, citeRuns, runs };
}
const clCredit = c => [c.list, c.school, c.team, !c.list && c.year ? '’' + c.year : '', c.division, c.tournament, c.round ? 'round ' + c.round : ''].filter(Boolean).join(' · ');
// Card search → Docs: which doc "Send to doc" adds to (the open doc unless you pick another).
const clSendDoc = () => { const ds = typeof cutDocs === 'function' ? cutDocs() : []; return ds.find(d => d.id === S.settings.cardSendDoc) || (typeof cutCur === 'function' && ds.length ? cutCur() : null); };
function clSendPick() {
  if (!pageOn('cut') || typeof cutDocs !== 'function' || !cutDocs().length) return '';
  const cur = clSendDoc();
  return `<label class="clsendto">Send to <select id="clSendDoc" aria-label="Doc that Send to doc adds to">${cutDocs().map(d => `<option value="${d.id}" ${cur && cur.id === d.id ? 'selected' : ''}>${esc(d.name || 'Untitled')}</option>`).join('')}</select></label>`;
}
async function clFetchCard(id) {
  if (cardCache[id]) return cardCache[id];
  const c = isFolder(id) ? await pwFolderCard(id) : await api('GET', (isLogos(id) ? './api/cards/card?id=' : './api/caselist/card?id=') + encodeURIComponent(id));
  if (c && !c.error) cardCache[id] = c; else throw new Error((c && c.error) || 'Couldn’t load that card');
  return c;
}
function clRow(c) {
  const o = ui.cardOpen[c.id], side = c.side === 'A' ? 'Aff' : c.side === 'N' ? 'Neg' : c.posLabel || '—';
  const crumbs = [c.srcLabel, clCredit(c), c.headings, c.dup ? `read ${c.dup + 1} times` : ''].filter(Boolean).map(esc).join(' · ');
  const read = (c.highlighted_text || '').trim();
  let body = '';
  if (o === 1) body = 'Loading…';
  else if (o && o.error) body = `<span role="alert">${esc(o.error)}</span>`;
  else if (o) {
    const words = readWords(o), src = urlIn(o.cite);
    body = `<div class="cardbar">${seg('cview', [['full', 'Whole card'], ['read', 'Read mode']], ui.cardView || 'full')}<span class="lbl">${words} words highlighted${words ? ` · about ${Math.max(1, Math.round(words / 4.5))} sec at 270 wpm` : ''}</span></div>
      <div class="${ui.cardView === 'read' ? 'cmro' : ''}">${cardBox(clHouse(o))}</div>
      <div class="actions"><button class="btn solid" data-ccopy="${esc(c.id)}">Copy card</button>${pageOn('cut') ? `<button class="btn" data-ccut="${esc(c.id)}">${ic('cut')} Add to Docs</button>` : ''}<button class="btn" data-cdrill="${esc(c.id)}">Add to Drills</button><button class="btn" data-cflow="${esc(c.id)}" title="Put the tag in the box you’re on in Flow">→ Flow</button>${pageOn('map') ? `<button class="btn" data-cmap="${esc(c.id)}">${ic('map')} Add to map</button>` : ''}${safeUrl(src) ? `<a class="btn" href="${esc(src)}" target="_blank" rel="noopener">Source ↗</a>` : ''}</div>
      <p class="note">Recut it in your own style, keep the original cutter’s credit, and check it against the source.</p>`;
  }
  return `<div class="fsr card ${o ? 'open' : ''}">
    <div class="fshead" role="button" tabindex="0" data-card="${esc(c.id)}" aria-expanded="${!!o}">
      <span class="tag pos ${c.side === 'A' ? 'aff' : c.side === 'N' ? 'neg' : ''}">${side}</span>
      <div class="fsmain">${o ? `<div class="fscrumb open">${esc((c.tag || '').trim().slice(0, 120))} <span class="fsclose">· close</span></div>` : `<div class="ctag">${esc((c.tag || '').trim() || '(no tag)')}</div>
        <div class="ccite">${esc((c.cite || '').slice(0, 170))}${(c.cite || '').length > 170 ? '…' : ''}</div>
        <div class="fscrumb">${crumbs}</div>
        ${read ? `<div class="cmcard fsprev" data-prev="${esc(c.id)}"><span class="sr">Highlighted: </span><p class="cm-body"><span class="cm-u cm-hl">${esc(read.slice(0, 400))}</span>${read.length > 400 ? '…' : ''}</p></div>
        <div class="fsprevn">${readWords(c)} words highlighted · about ${Math.max(1, Math.round(readWords(c) / 4.5))} sec</div>` : ''}`}</div>
    </div>${o ? '' : `<div class="fsquick">${pageOn('cut') ? `<button class="btn solid" data-csend="${esc(c.id)}" title="Add this card to the end of the doc picked above">→ Send to doc</button>` : ''}<button class="btn" data-ccopy="${esc(c.id)}">Copy</button><button class="btn" data-cflow="${esc(c.id)}" title="Put the tag in the box you’re on in Flow">→ Flow</button></div>`}${o ? `<div class="fsbody">${body}</div>` : ''}</div>`;
}
async function toggleCard(id) {
  ui.cardOpen = ui.cardOpen || {};
  if (ui.cardOpen[id]) { delete ui.cardOpen[id]; return renderCards(); }
  ui.cardOpen[id] = cardCache[id] || 1; renderCards();
  if (cardCache[id]) return;
  try { const c = await clFetchCard(id); if (ui.cardOpen[id]) ui.cardOpen[id] = c; }
  catch (e) { if (ui.cardOpen[id]) ui.cardOpen[id] = { error: 'Couldn’t load this card (' + e.message + ').' }; }
  renderCards();
}
function cardToMap(c) {
  const b = curBoard(), r = stageSize(), v = b.view, src = urlIn(c.cite), credit = clCredit(c);
  const x = (r.width ? (r.width / 2 - v.x) / v.k : 300) - 100 + Math.random() * 80, y = (r.height ? (r.height / 2 - v.y) / v.k : 300) - 40 + Math.random() * 80;
  S.nodes.push({ id: uid(), boardId: b.id, type: 'card', title: (c.tag || '').trim().slice(0, 140), body: `${(c.cite || '').trim()}\n\nRead mode: ${(c.highlighted_text || '').trim()}${credit ? `\n\nFrom ${credit} (${isLogos(c.id) ? 'Logos' : 'openCaselist'})` : ''}`, url: safeUrl(src), x: Math.round(x), y: Math.round(y) });
  save(); toast('Added to “' + b.name + '”');
}
async function searchCards(more) {
  const q = more ? ui.cardQ : $('#cardQ').value.trim(); if (!q) return;
  ui.cardQ = q;
  const src = clSrc();
  if (src === 'live') {
    if (!CL.live || !CL.live.signedIn) return toast('Sign in with Tabroom first, or search your archive');
    ui.cardRes = { src, items: [], loading: true }; renderCards();
    try {
      const j = await api('GET', `./api/caselist/live?q=${encodeURIComponent(q)}&shard=${encodeURIComponent(ui.clShard || '')}`);
      if (j.signedOut) { CL.live = { signedIn: false }; ui.cardRes = { src, items: [], error: 'Your openCaselist sign-in ran out. Sign in again above.' }; }
      else ui.cardRes = j.error ? { src, items: [], error: j.error } : { src, items: j.results || [] };
    } catch (e) { ui.cardRes = { src, items: [], error: 'openCaselist didn’t answer (' + e.message + ').' }; }
    return renderCards();
  }
  if (src === 'all') return searchAll(q);
  if (src === 'folder') {
    if (!(S.settings.searchFolders || []).length) return renderFolders();
    ui.cardRes = { src, items: [], loading: true }; renderCards();
    try { const j = await pwFolderSearch(q); if (ui.cardQ !== q) return; ui.cardRes = { src, items: j.items, total: j.total, loading: false }; }
    catch (e) { ui.cardRes = { src, items: [], error: 'Searching your folder didn’t work (' + e.message + ').' }; }
    return renderCards();
  }
  if (src === 'logos') {
    const prev = more && ui.cardRes && ui.cardRes.src === src ? ui.cardRes : { src, items: [], cursor: 0 };
    ui.cardRes = { ...prev, loading: true, error: null, slow: false, q }; renderCards(); clBar();
    // Logos is a small volunteer server: after 5 seconds, say so and offer your own archive meanwhile
    const slowT = setTimeout(() => { if (ui.cardRes && ui.cardRes.loading && ui.cardRes.q === q && ui.cardRes.src === 'logos') { ui.cardRes.slow = true; renderCards(); } }, 5000);
    try {
      const j = await api('GET', `./api/cards/search?q=${encodeURIComponent(q)}&cursor=${prev.cursor}`);
      if (ui.cardQ !== q) return; // a newer search took over
      const items = prev.items.concat(j.results || []);
      ui.cardRes = { src, items, cursor: j.cursor || items.length, more: (j.results || []).length >= 100, loading: false };
      // fetch the next page now, so More results comes straight from Podium's cache
      if (ui.cardRes.more) api('GET', `./api/cards/search?q=${encodeURIComponent(q)}&cursor=${ui.cardRes.cursor}`).catch(() => { });
    } catch (e) { if (ui.cardQ !== q) return; ui.cardRes = { ...prev, loading: false, error: 'Logos is unavailable right now (' + e.message + '). It\'s a small volunteer server: try again in a minute, or use Haku.' }; }
    finally { clearTimeout(slowT); }
    return renderCards();
  }
  if (CL.arch && !Object.keys(CL.arch.have || {}).length) { ui.cardRes = { src, items: [], error: 'Your archive is empty. Use “Choose seasons to download” above, or switch to Live.' }; return renderCards(); }
  const prev = more && ui.cardRes && ui.cardRes.src === src ? ui.cardRes : { src, items: [], cursor: 0, total: 0 };
  ui.cardRes = { ...prev, loading: true, error: null }; renderCards();
  try {
    const j = await api('GET', `./api/caselist/search?q=${encodeURIComponent(q)}&side=${ui.cardSide || ''}&cursor=${prev.cursor}`);
    const items = prev.items.concat(j.results || []);
    ui.cardRes = { src, items, cursor: j.cursor, total: j.total, more: items.length < Math.min(j.total, 2000), loading: false };
  } catch (e) { ui.cardRes = { ...prev, loading: false, error: 'Card search didn’t work (' + e.message + ').' }; }
  renderCards();
}
// All sources at once: each one that answers adds its cards as it comes in; one that fails or takes over 15 s is skipped.
async function searchAll(q) {
  const res = ui.cardRes = { src: 'all', q, items: [], live: [], from: [], skipped: [], loading: true }; renderCards();
  const tag = (label, list) => list.map(c => ({ ...c, srcLabel: label }));
  const srcs = [];
  if ((S.settings.searchFolders || []).length) srcs.push(['your folder', async () => tag('Your folder', (await pwFolderSearch(q)).items)]);
  if (!CL.arch || Object.keys(CL.arch.have || {}).length) srcs.push(['your archive', async () => { const j = await api('GET', `./api/caselist/search?q=${encodeURIComponent(q)}&side=&cursor=0`); if (j.error) throw new Error(j.error); return tag('openCaselist archive', j.results || []); }]);
  if (!window.PODIUM_WEB) srcs.push(['Logos', async () => { const j = await api('GET', `./api/cards/search?q=${encodeURIComponent(q)}&cursor=0`); if (j.error) throw new Error(j.error); return tag('Logos', j.results || []); }]);
  if (CL.live && CL.live.signedIn) srcs.push(['openCaselist live', async () => { const j = await api('GET', `./api/caselist/live?q=${encodeURIComponent(q)}&shard=${encodeURIComponent(ui.clShard || '')}`); if (j.error || j.signedOut) throw new Error(j.error || 'signed out'); res.live = j.results || []; return []; }]);
  const lists = [];
  await Promise.all(srcs.map(async ([name, run]) => {
    try {
      const got = await Promise.race([run(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000))]);
      lists.push(got); res.from.push(name);
      // mix the sources: first card of each, then the second of each…
      res.items = []; for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) res.items.push(l[i]);
    } catch { res.skipped.push(name); }
    if (ui.cardRes === res) renderCards();
  }));
  res.loading = false; if (ui.cardRes === res) renderCards();
}
const cardCache = {};
const urlIn = s => ((s || '').match(/https?:\/\/[^\s\]\)"']+/) || [''])[0];
// Card text as runs: each paragraph is a list of [text, bits] (1 underline, 2 highlight, 4 emphasis).
// Spans are [paragraph, from, to]; p0 says which number the first body paragraph has.
function cardRuns(c) {
  const body = c.body || [];
  let off = c.p0;
  if (off == null) { // Logos counts paragraphs from 2 (the tag and cite come first) when the spans fit that way
    const ps = [...(c.underlines || []), ...(c.highlights || []), ...(c.emphasis || [])].map(x => x[0]);
    off = ps.length && Math.min(...ps) >= 2 && Math.max(...ps) - 2 < body.length ? 2 : 0;
  }
  return body.map((para, pi) => {
    const f = new Uint8Array(para.length);
    const mark = (arr, bit) => (arr || []).forEach(([p, a, b]) => { if (p - off === pi) for (let i = Math.max(0, a); i < Math.min(b, para.length); i++) f[i] |= bit; });
    mark(c.underlines, 1); mark(c.highlights, 2); mark(c.emphasis, 4);
    const runs = []; let i = 0;
    while (i < para.length) { let j = i; while (j < para.length && f[j] === f[i]) j++; runs.push([para.slice(i, j), f[i]]); i = j; }
    return runs;
  });
}
const readWords = c => ((c.highlighted_text || '').trim().match(/\S+/g) || []).length;
const HL_COLORS = { yellow: ['#ffff00', 'yellow', 'Yellow'], green: ['#00ff00', 'lime', 'Green'], cyan: ['#00ffff', 'aqua', 'Blue'], pink: ['#ff00ff', 'fuchsia', 'Pink'], gray: ['#c0c0c0', 'silver', 'Gray'], mono: ['', '', 'B&W'] };
const hlName = () => HL_COLORS[S.settings.hl] ? S.settings.hl : 'cyan'; // blue, as the team formatting guide wants
function applyHl() {
  const k = hlName(); document.documentElement.dataset.hl = k;
  if (HL_COLORS[k][0]) document.documentElement.style.setProperty('--hl', HL_COLORS[k][0]);
}
/* ================= updates ================= */
let lastInput = Date.now();
async function checkUpdate() { try { G.update = await api('GET', './api/update-check'); } catch { } renderNav(); if (!checkUpdate.shown) { checkUpdate.shown = true; showChangelog(); } }
// The "new version ready" banner across the top. Later hides it until the next version (or the next time Podium opens).
function updBanner() {
  const b = $('#updBanner'); if (!b) return;
  const u = G.update, later = sessionStorage.getItem('dd-upd-later');
  if (G.updating) { b.hidden = false; b.className = 'updbanner busy'; b.innerHTML = `<span><b>Updating to v${esc(u.latest)}…</b> Podium restarts by itself in a few seconds. Your work is saved.</span>`; return; }
  if (!u || !u.update || later === u.latest) { b.hidden = true; return; }
  b.hidden = false; b.className = 'updbanner';
  b.innerHTML = `<span><b>Podium ${esc(u.latest)} is ready.</b> Restart to update. It takes a few seconds and your work is saved.</span>
    <button class="link" data-ub="notes">What’s new</button><button class="btn solid" data-ub="go">Restart to update</button><button class="link" data-ub="later">Later</button>`;
  b.onclick = e => {
    const a = e.target.closest('[data-ub]'); if (!a) return;
    if (a.dataset.ub === 'go') doUpdate();
    if (a.dataset.ub === 'later') { sessionStorage.setItem('dd-upd-later', u.latest); renderNav(); toast('It installs by itself when Podium is idle, or the next time you open it.', 4000); }
    if (a.dataset.ub === 'notes') showUpcoming();
  };
}
// Release notes for the versions waiting to install, read from GitHub.
async function showUpcoming() {
  let r = { notes: [] }; try { r = await api('GET', './api/update-notes'); } catch { }
  const list = r.notes || [];
  const box = document.createElement('div');
  box.className = 'terms-gate whatsnew'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'upH');
  box.innerHTML = `<div class="terms-card">
    <div class="lbl">You have v${esc(G.update.current)}</div>
    <h2 id="upH">What’s new in v${esc(G.update.latest)}</h2>
    <div class="wnlist">${list.length ? list.map(e => `<section><h3>v${esc(e.v)} <span class="note">${esc(new Date(e.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }))}</span></h3><ul>${(e.items || []).map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('') : `<p class="note">${r.error ? 'Couldn’t load the release notes from GitHub.' : 'No notes for this version.'} <a href="https://github.com/parkerhuynh/Podium/releases" target="_blank" rel="noopener">See all releases</a></p>`}</div>
    <div class="actions"><button class="btn solid" id="upGo">Restart to update</button><button class="link" id="upLater">Later</button></div>
  </div>`;
  document.body.appendChild(box);
  const close = () => { box.remove(); document.removeEventListener('keydown', esc_); };
  const esc_ = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  $('#upGo', box).onclick = () => { close(); doUpdate(); };
  $('#upLater', box).onclick = close;
  $('#upGo', box).focus();
}
async function doUpdate() {
  if (G.updating) return;
  G.updating = true; renderNav();
  await settle();
  let r; try { r = await api('POST', './api/update'); } catch (e) { r = { ok: false, error: e.message }; }
  if (!r.ok) { G.updating = false; renderNav(); toast(r.code && ERRS[r.code] ? perr(r.code, r.error) : 'Update didn’t install: ' + r.error, 7000); return; }
  const until = Date.now() + 30000;
  const poll = async () => {
    try { const u = await api('GET', './api/update-check'); if (u.current === r.version) { sessionStorage.setItem('dd-updated', r.version); return location.reload(); } } catch { }
    if (Date.now() < until) setTimeout(poll, 700); else { G.updating = false; renderNav(); toast('Updated — reopen Podium to finish'); }
  };
  setTimeout(poll, 800);
}

/* ================= app settings ================= */
/* ================= look: font, accent color, background ================= */
const FONTS = { system: ['System'], serif: ['Serif'], rounded: ['Rounded'], readable: ['Readable'], mono: ['Mono'] };
const ACCENTS = { blue: ['Blue', '#1a73e8'], purple: ['Purple', '#7c3aed'], green: ['Green', '#188038'], orange: ['Orange', '#e8710a'], pink: ['Pink', '#d01884'], red: ['Red', '#d93025'], black: ['Black', '#111'] };
const BGS = { plain: ['White / black', '#ffffff', '#18191c'], paper: ['Paper', '#f7f3ea', '#1c1915'], gray: ['Gray', '#f1f1ef', '#1b1b1d'], sky: ['Sky', '#eef3fa', '#0e1525'], sage: ['Sage', '#eff4ee', '#111a14'] };
/* ================= logo (Settings > Look > Logo) ================= */
// Black (today's) or blue: the sidebar, start screen, tab icon and, in the desktop app, the Dock or taskbar icon.
// Also kept in localStorage so index.html can show the right one before the app loads.
const logoKey = () => S.settings.logo === 'blue' ? 'blue' : 'classic';
const logoUrl = () => logoKey() === 'blue' ? './icon-blue.svg' : './icon.svg';
let logoShown = null;
function applyLogo() {
  const k = logoKey(), h = document.documentElement;
  if (k === 'blue') h.dataset.logo = 'blue'; else delete h.dataset.logo;
  try { localStorage.setItem('dd-logo', k); } catch { }
  const l = document.querySelector('link[rel=icon]'); if (l) l.href = logoUrl();
  if (logoShown === k) return;
  // The desktop app's own icon: only ask once the choice changes, or on start if it isn't the default.
  if ((logoShown !== null || k !== 'classic') && window.podiumApp && window.podiumApp.icon) window.podiumApp.icon.set(k).catch(() => { });
  logoShown = k;
}
/* ================= accessibility ================= */
// The whole app's look (Settings → Look → Style). The Flow follows it unless you picked a Flow style of your own.
// Modern is the default; Classic is Podium's original black-and-white look.
const UI_PACKS = [['modern', 'Modern'], ['classic', 'Classic'], ['soft', 'Soft'], ['paper', 'Paper'], ['terminal', 'Terminal'], ['bold', 'Bold'], ['future', 'Futuristic']];
const uiPack = () => { const p = S.settings.uiPack; return p === 'podium' ? 'classic' : UI_PACKS.some(x => x[0] === p) ? p : 'modern'; };
// Text size is a zoom on the whole page: pointer and getBoundingClientRect positions come back zoomed, style lengths don't.
const uiZoom = () => document.documentElement.currentCSSZoom || 1;
// Put a fixed popup at a point on screen (as clientX/clientY or getBoundingClientRect give it), kept inside the window.
function placeFixed(m, x, y) {
  const z = uiZoom(), at = (v, size, room) => Math.max(8, Math.min(v, room - size * z - 8)) / z + 'px';
  m.style.left = at(x, m.offsetWidth, innerWidth); m.style.top = at(y, m.offsetHeight, innerHeight);
}
function applyA11y() {
  const h = document.documentElement, st = S.settings;
  h.style.zoom = st.textSize && st.textSize !== 1 ? st.textSize : '';
  h.style.setProperty('--z', st.textSize || 1); // vh and vw grow with the zoom: CSS divides them by this
  h.classList.toggle('hc', !!st.contrast);
  h.classList.toggle('calm', !!st.calm);
  h.classList.toggle('compact', !!st.compact);
  h.classList.toggle('slimnav', !!st.slimNav);
  h.classList.toggle('navtop', !!st.navTop);
  const pack = uiPack(), fut = pack === 'future'; if (fut) h.dataset.ui = 'modern'; else if (pack !== 'classic') h.dataset.ui = pack; else delete h.dataset.ui;
  h.classList.toggle('future', fut); applyTheme(); // Futuristic is Modern plus future.css, and always dark
  try { fut ? localStorage.setItem('dd-ui', 'future') : localStorage.removeItem('dd-ui'); } catch { } // so index.html starts dark
  if (typeof applyFlowLook === 'function') applyFlowLook();
  h.classList.toggle('tint', st.tint !== false);
  h.classList.toggle('nopodi', st.podi === false); h.classList.toggle('pgcolor', st.tint !== false && st.pageColor !== false); h.classList.toggle('pgbtn', st.pageBtn === true); h.classList.toggle('pgwash', st.pageWash === true); // page colors need a little color on // a little color: each sidebar group's icons, solid buttons, picked options
  { let g = -1; const nav = $('.nav'); if (nav) for (const el of nav.children) { if (el.classList.contains('navgrp')) g++; else if (el.classList.contains('v')) el.dataset.g = g; } }
  document.body.classList.toggle('full', !!st.full);
  applyPages(); applyLogo(); h.dataset.font = st.font || 'system'; if (typeof applyCardFont === 'function') applyCardFont(); h.dataset.accent = st.accent || 'blue'; h.dataset.bgc = st.bgc || 'plain';
  const fb = $('#fullBtn'); if (fb) { fb.textContent = st.full ? '⤡ Exit full view' : '⤢ Full view'; fb.setAttribute('aria-pressed', !!st.full); }
}
// Full view hides the sidebar so Flow, Card search and every other page use the whole window. Key: F.
function toggleFull(on) { S.settings.full = on ?? !S.settings.full; save(); applyA11y(); if (ui.view === 'map' || ui.view === 'flow') renderView(); }

/* ================= settings file: export and import ================= */
// Only preferences travel. These stay on this computer: who you are, what you agreed to, sign-ins and codes,
// local folders and calendars, and what this install has already shown you.
const SET_PRIVATE = ['userName', 'avatar', 'nameAsked', 'termsAccepted', 'tourDone', 'seenVersion', 'booted', 'betaSeen', 'teamCode', 'shareName', 'docDrop', 'myTeam',
  'hiddenCals', 'pushCalendar', 'searchFolders', 'flowFolder', 'clSeen', 'account', 'lastAccount', 'workspaces', 'memberId'];
function exportSettings() {
  const out = {};
  for (const [k, v] of Object.entries(S.settings || {})) if (!SET_PRIVATE.includes(k)) out[k] = v;
  const file = { podium: 'settings', version: (G.update && G.update.current) || '', exported: new Date().toISOString(), theme: themeMode(), settings: out };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
  a.download = `Podium settings ${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Settings exported');
}
async function importSettings(f) {
  if (!f) return;
  let d; try { d = JSON.parse(await f.text()); } catch { return toast('That isn’t a Podium settings file'); }
  if (!d || d.podium !== 'settings' || !d.settings || typeof d.settings !== 'object' || Array.isArray(d.settings)) return toast('That isn’t a Podium settings file');
  const keys = Object.keys(d.settings).filter(k => !SET_PRIVATE.includes(k) && Object.prototype.hasOwnProperty.call(d.settings, k) && !/^(__proto__|constructor|prototype)$/.test(k));
  if (!keys.length) return toast('That file has no settings in it');
  const oldTheme = themeMode();
  undoable(`Imported ${keys.length} settings`, ['settings'], () => { for (const k of keys) S.settings[k] = d.settings[k]; });
  if (['light', 'dark', 'system'].includes(d.theme) && d.theme !== oldTheme) { localStorage.setItem('dd-theme', d.theme); }
  applyTheme(); applyHl(); applyA11y(); fillCatSegs(); renderView(); openAppSettings();
}
function openAppSettings() {
  const used = id => S.tasks.some(t => t.cat === id) || S.sessions.some(s => s.cat === id);
  openDrawer(`<div class="lbl">Settings</div><h2>Podium</h2>
    <div class="settabs">${seg('settab', [['look', 'Look'], ['pages', 'Pages'], ['cards', 'Cards'], ['tasks', 'Tasks'], ['flow', 'Flow'], ['updates', 'Updates'], ['about', 'About']], ui.setTab || 'look')}</div>
    <div data-st="look"><div class="lbl h">You</div>
      <label><span class="lbl">Your name</span><small class="sethint">Home greets you by it.</small><input id="setName" value="${esc(S.settings.userName || '')}" placeholder="Your first name" maxlength="40"></label>
      ${typeof pxAvatarHTML === 'function' ? `<div><span class="lbl">Profile picture</span><small class="sethint">Shows on your tile in practice round calls.</small>${pxAvatarHTML()}</div>` : ''}
    </div>
    <div data-st="look"><div class="lbl h">Theme</div>
      <label><span class="lbl">Appearance</span>${seg('theme', [['light', 'Light'], ['dark', 'Dark'], ['system', 'Match computer']], themeMode())}<small class="sethint futonly">The Futuristic style is always dark.</small></label>
      <div><span class="lbl">Style</span><div class="uipacks" data-seg="uipack">${UI_PACKS.map(([k, n]) => `<button type="button" class="uipack ${uiPack() === k ? 'on' : ''}" data-v="${k}"><span class="uiprev uip-${k}"><i></i><b></b></span>${esc(n)}</button>`).join('')}</div></div>
      <label><span class="lbl">Accent color</span><div class="swatches" data-seg="accent">${Object.entries(ACCENTS).map(([k, v]) => `<button type="button" class="acsw ${(S.settings.accent || 'blue') === k ? 'on' : ''}" data-v="${k}" style="--sw:${v[1]}" title="${v[0]}" aria-label="${v[0]}"></button>`).join('')}</div></label>
      <label><span class="lbl">Background</span><div class="swatches" data-seg="bgc">${Object.entries(BGS).map(([k, v]) => `<button type="button" class="acsw bgsw ${(S.settings.bgc || 'plain') === k ? 'on' : ''}" data-v="${k}" style="--sw:${isDark() ? v[2] : v[1]}" title="${v[0]}" aria-label="${v[0]}"></button>`).join('')}</div></label>
      <label><span class="lbl">Font</span>${seg('font', Object.entries(FONTS).map(([k, v]) => [k, v[0]]), S.settings.font || 'system')}</label>
      <label><span class="lbl">Color</span>${seg('tint', [['on', 'A little color'], ['off', 'Black and white']], S.settings.tint === false ? 'off' : 'on')}</label>
      <label><span class="lbl">Logo${window.podiumApp && window.podiumApp.icon ? ' (also the Dock or taskbar icon)' : ''}</span>${seg('logo', [['classic', 'Black'], ['blue', 'Blue']], logoKey())}</label>
      <label><span class="lbl">Podi, the mascot</span><small class="sethint">Empty pages, error messages and your drill goal. Click him for a trick.</small>${seg('podi', [['on', 'On'], ['quiet', 'No sounds'], ['off', 'Off']], S.settings.podi === false ? 'off' : S.settings.podi === 'quiet' ? 'quiet' : 'on')}</label>
    </div>
    ${window.podiumApp && window.podiumApp.mac ? macBarSettingsHTML() : ''}
    <div data-st="look"><div class="lbl h">Page colors</div>
      <label><span class="lbl">Page colors</span><small class="sethint">Each page uses its color from the sidebar.</small>${seg('pgcolor', [['on', 'On'], ['off', 'Off']], S.settings.pageColor === false ? 'off' : 'on')}</label>
      <label><span class="lbl">Page wash</span><small class="sethint">A soft fade of the page’s color at the top.</small>${seg('pgwash', [['on', 'On'], ['off', 'Off']], S.settings.pageWash ? 'on' : 'off')}</label>
      <label><span class="lbl">Button color</span>${seg('pgbtn', [['blue', 'Blue'], ['page', 'Page color']], S.settings.pageBtn ? 'page' : 'blue')}</label>
    </div>
    <div data-st="look"><div class="lbl h">Sidebar and layout</div>
      <label><span class="lbl">Sidebar width</span>${seg('slimnav', [['off', 'Full: icons and names'], ['on', 'Slim: icons only']], S.settings.slimNav ? 'on' : 'off')}</label>
      <label><span class="lbl">Auto-hide the sidebar</span><small class="sethint">It slides out when you point at the left edge.</small>${seg('navpin', [['off', 'On Flow, Card search, Docs, Practice rounds and Drills'], ['all', 'On every page'], ['on', 'Never (always show it)']], S.settings.navPin ? 'on' : S.settings.navHideAll ? 'all' : 'off')}</label>
      <label><span class="lbl">Sidebar position</span>${seg('navtop', [['off', 'Left side'], ['on', 'Across the top']], S.settings.navTop ? 'on' : 'off')}</label>
      <label><span class="lbl">Full view</span><small class="sethint">Hide the sidebar on every page. F turns it on and off.</small>${seg('full', [['on', 'On'], ['off', 'Off']], S.settings.full ? 'on' : 'off')}</label>
      <label><span class="lbl">Compact spacing</span><small class="sethint">Tighter layout for small screens.</small>${seg('compact', [['on', 'On'], ['off', 'Off']], S.settings.compact ? 'on' : 'off')}</label>
    </div>
    <div data-st="look"><div class="lbl h">Accessibility</div>
      <label><span class="lbl">Text size</span>${seg('tsize', [['1', 'Normal'], ['1.15', 'Large'], ['1.3', 'Larger'], ['1.5', 'Largest']], String(S.settings.textSize || 1))}</label>
      <label><span class="lbl">High contrast</span><small class="sethint">No faded text, thicker lines.</small>${seg('hc', [['on', 'On'], ['off', 'Off']], S.settings.contrast ? 'on' : 'off')}</label>
      <label><span class="lbl">Reduce motion</span><small class="sethint">Fewer animations and no timer flashing.</small>${seg('calm', [['on', 'On'], ['off', 'Off']], S.settings.calm ? 'on' : 'off')}</label>
      <p class="note" style="margin-top:10px">Everything works from the keyboard: Tab moves between controls, Enter or Space opens things, Esc closes this panel, 1–9 and 0 switch pages, H goes Home, ⌘K (Ctrl+K) finds anything.</p></div>
    <div data-st="pages"><div class="lbl h">Pages</div><p class="note">Turn pages on or off. A page that’s off leaves the sidebar, and the page keys under it move up one.</p>
      <label><span class="lbl">Docs</span><small class="sethint">Cut cards with Verbatim’s keys and send them to your speech doc, Flow, Notes and Word.</small>${seg('pgcut', [['on', 'On'], ['off', 'Off']], pageOn('cut') ? 'on' : 'off')}</label>
      <label><span class="lbl">Research map</span><small class="sethint">A whiteboard for arguments, with templates.</small>${seg('pgmap', [['on', 'On'], ['off', 'Off']], pageOn('map') ? 'on' : 'off')}</label></div>
    <div data-st="cards"><div class="lbl h">Card folder</div>
      <label><span class="lbl">Connected folder</span><small class="sethint">Card search, Files, Docs and Flow all search it. Podium keeps it up to date.</small><span>${esc((S.settings.searchFolders || []).join(', ') || 'None yet')} <button class="btn" type="button" data-pwfolders>${(S.settings.searchFolders || []).length ? 'Change…' : 'Connect a folder…'}</button></span></label></div>
    <div data-st="cards"><div class="lbl h">Docs</div>
      <label><span class="lbl">Your initials</span><small class="sethint">Added to the end of cites you write in Docs.</small><input id="setInit" value="${esc(S.settings.cutInitials || '')}" maxlength="12" placeholder="e.g. AB"></label>
      <label><span class="lbl">Mark old paragraph breaks with ¶</span><small class="sethint">When F3 condenses a card.</small>${seg('pgpil', [['on', 'On'], ['off', 'Off']], S.settings.cutPilcrows ? 'on' : 'off')}</label></div>
    <div data-st="cards"><div class="lbl h">How cards look</div>
      <label><span class="lbl">Card font</span><small class="sethint">How cards look and copy.</small>${seg('cfont', Object.entries(CARD_FONTS).map(([k, v]) => [k, v[0]]), cardFontKey())}</label>
      <label><span class="lbl">Card highlight color</span>${seg('hl', Object.entries(HL_COLORS).map(([k, v]) => [k, v[2]]), hlName())}</label></div>
    <div data-st="about"><div class="lbl h">Account</div><p class="note">${S.settings.account ? `Signed in as <b>${esc(S.settings.account.email || S.settings.account.name || 'your account')}</b>. Your Podium syncs to every device you sign in on.` : 'Not signed in. Sign in or make an account to use Podium on more than one device.'}</p><div class="actions">${S.settings.account ? '<button class="btn" data-wsa="signout">Sign out</button>' : '<button class="btn solid" data-wsa="signin">Sign in or make an account</button>'}</div>
      <div class="lbl h" style="margin-top:16px">Introduction</div><div class="actions"><button class="btn" data-a="tour">Take the tour</button><button class="btn" data-a="replayintro">Replay first-launch intro</button><button class="btn" data-a="keys">Keyboard shortcuts <kbd>?</kbd></button></div>
      <label style="margin-top:12px"><span class="lbl">Play the first-launch intro every time Podium opens</span>${seg('introalways', [['on', 'On'], ['off', 'Off']], S.settings.introAlways ? 'on' : 'off')}</label></div>
    <div data-st="about"><div class="lbl h">Settings file</div><p class="note">Move your look and preferences to another computer or a teammate: export a file here, import it there. Your name, sign-ins, team code, folders and work are never in it.</p>
      <div class="actions"><button class="btn" data-a="setexport">Export settings</button><label class="btn">Import settings<input type="file" id="setImport" accept=".json,application/json" hidden></label></div></div>
    ${flowSetHTML()}
    <div data-st="tasks"><div class="lbl h">Categories</div><div id="catList" class="catlist">${cats().map((c, i) => `<div class="catrow" data-id="${c.id}">${swatch(i)}<input value="${esc(c.name)}" data-cat="${c.id}">${cats().length > 1 ? `<button class="icon" data-delcat="${c.id}" title="Remove">×</button>` : ''}</div>`).join('')}</div>
      <form id="catAdd" class="row2" style="margin-top:10px" autocomplete="off"><input placeholder="+ Add a category — Enter"></form>
      <p class="note" style="margin-top:12px">The first category is the one the weekly goal and the solid black tag use. Removing a category moves its tasks to the first one.</p></div>
    <div data-st="about"><div class="lbl h">Terms and privacy</div>
      <p class="note">You agreed on ${esc(S.settings.termsAccepted || '—')}. <a href="./legal.html" target="_blank" rel="noopener">Read the terms, privacy policy, cookies and disclaimers</a>. Questions: <a href="https://github.com/parkerhuynh/Podium/issues" target="_blank" rel="noopener">GitHub Issues</a></p>
      <div class="lbl h" style="margin-top:14px">Feedback</div><p class="note">Found a problem or have an idea? Tell us, no account needed.</p><div class="actions" style="margin-top:6px"><button class="btn" data-feedback>Send feedback</button><button class="btn" data-report>Send a problem report</button></div></div>
    <div data-st="updates"><div class="lbl h">Updates</div>
      <label><span class="lbl">Install new versions from GitHub automatically</span>${seg('auto', [['on', 'On'], ['off', 'Off']], S.settings.autoUpdate === false ? 'off' : 'on')}</label>
      <div class="actions" style="margin-top:10px"><button class="btn" data-a="check">Check now</button><button class="btn" data-a="whatsnew">What’s new</button><span class="lbl" id="updMsg" style="align-self:center;margin-left:6px">Version ${esc((G.update && G.update.current) || '')}${G.update && G.update.update ? ' · v' + esc(G.update.latest) + ' is ready' : ''}</span></div>
      <p class="note" style="margin-top:10px">Updates install when you open the app, or when it has been idle for a few minutes. Each one is tried before it replaces anything, and your tasks, maps and Google connection are never touched.</p>
      ${G.update && G.update.previous ? `<p class="note" style="margin-top:10px">Something wrong since the last update? Go back to v${esc(G.update.previous)}. Your work stays as it is.</p><div class="actions" style="margin-top:6px"><button class="btn" data-a="rollback">Go back to v${esc(G.update.previous)}</button></div>` : ''}</div>
    ${G.update && G.update.shell !== 'electron' && G.update.platform === 'darwin' ? `<div data-st="updates"><div class="lbl h">Mac app</div>
      <p class="note">${G.update.macApp ? 'Podium is in your Applications folder. Open it from there, Launchpad or the Dock — no Terminal needed.' : 'Put Podium in your Applications folder and Dock so it opens like any other app, with no Terminal window.'}</p>
      <div class="actions" style="margin-top:10px"><button class="btn ${G.update.macApp ? '' : 'solid'}" data-a="macapp">${G.update.macApp ? 'Rebuild the app' : 'Add to Applications'}</button></div>
      <p class="note" style="margin-top:14px">${G.update.pwa ? 'Podium is installed as its own app: its window has a Podium Dock icon that shows when it’s open, and opening Podium again brings that window back. It starts quietly when you log in.' : 'Install Podium as its own app so its window gets a Podium Dock icon (with the dot that shows it’s open) instead of Chrome’s, and opening it again brings the same window back.'}</p>
      ${G.update.pwa ? '' : '<div class="actions" style="margin-top:10px"><button class="btn" data-a="pwa">Install as app</button></div>'}</div>` : ''}
    ${G.update && G.update.shell === 'electron' ? '' : `<div data-st="updates"><div class="lbl h">Running</div><p class="note">Podium keeps running quietly after you close its window, so it opens instantly. Quit it here.</p>
      <div class="actions" style="margin-top:10px"><button class="btn" data-a="quit">Quit Podium</button></div></div>`}`, 'settings');
  $('[data-seg=auto]', drawer).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.settings.autoUpdate = b.dataset.v === 'on'; if (G.update) G.update.auto = S.settings.autoUpdate; save(); });
  $('[data-seg=theme]', drawer).addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTheme(b.dataset.v); });
  const segSet = (name, fn) => $(`[data-seg=${name}]`, drawer).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; fn(b.dataset.v); save(); applyA11y(); applyHl(); });
  bindFlowSet();
  segSet('logo', v => { S.settings.logo = v === 'blue' ? 'blue' : 'classic'; });
  segSet('tsize', v => { S.settings.textSize = Number(v); });
  segSet('hc', v => { S.settings.contrast = v === 'on'; });
  segSet('calm', v => { S.settings.calm = v === 'on'; });
  segSet('hl', v => { S.settings.hl = v; });
  segSet('font', v => { S.settings.font = v; });
  segSet('compact', v => { S.settings.compact = v === 'on'; });
  segSet('slimnav', v => { S.settings.slimNav = v === 'on'; });
  segSet('navtop', v => { S.settings.navTop = v === 'on'; });
  segSet('pgcut', v => { S.settings.cutter = v === 'on'; if (ui.view === 'cut') renderView(); });
  segSet('pgmap', v => { S.settings.showMap = v === 'on'; if (ui.view === 'map' && v !== 'on') go('home'); });
  segSet('pgpil', v => { S.settings.cutPilcrows = v === 'on'; });
  $('#setInit').addEventListener('input', e => { S.settings.cutInitials = e.target.value.trim().slice(0, 12); save(); });
  $('[data-seg=uipack]', drawer).addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; S.settings.uiPack = b.dataset.v; $$('[data-seg=uipack] .uipack', drawer).forEach(x => x.classList.toggle('on', x === b)); save(); applyA11y(); });
  segSet('tint', v => { S.settings.tint = v === 'on'; });
  segSet('podi', v => { S.settings.podi = v === 'quiet' ? 'quiet' : v === 'on'; });
  if (window.podiumApp && window.podiumApp.mac) macBarSettingsWire(segSet);
  segSet('pgcolor', v => { S.settings.pageColor = v === 'on'; });
  segSet('pgbtn', v => { S.settings.pageBtn = v === 'page'; });
  segSet('pgwash', v => { S.settings.pageWash = v === 'on'; });
  segSet('navpin', v => { S.settings.navPin = v === 'on'; S.settings.navHideAll = v === 'all'; renderNav(); });
  segSet('introalways', v => { S.settings.introAlways = v === 'on'; try { S.settings.introAlways ? localStorage.setItem('pd-boot-always', '1') : localStorage.removeItem('pd-boot-always'); } catch { } });
  $('#setName').addEventListener('input', e => { S.settings.userName = e.target.value.trim().slice(0, 40); S.settings.nameAsked = true; save(); if (ui.view === 'home') renderHome(); });
  const showTab = k => { ui.setTab = k; $$('[data-st]', drawer).forEach(el => { el.hidden = el.dataset.st !== k; }); };
  $('[data-seg=settab]', drawer).addEventListener('click', e => { const b = e.target.closest('button'); if (b) showTab(b.dataset.v); });
  showTab(ui.setTab || 'look');
  segSet('cfont', v => { S.settings.cardFont = v; applyCardFont(); });
  const pickSwatch = (name, key) => $(`[data-seg=${name}]`, drawer).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.settings[key] = b.dataset.v; $$(`[data-seg=${name}] button`, drawer).forEach(x => x.classList.toggle('on', x === b)); save(); applyA11y(); });
  pickSwatch('accent', 'accent'); pickSwatch('bgc', 'bgc');
  $('#setImport', drawer)?.addEventListener('change', e => { importSettings(e.target.files[0]); e.target.value = ''; });
  segSet('full', v => { S.settings.full = v === 'on'; if (ui.view === 'map' || ui.view === 'flow') renderView(); });
  $$('[data-cat]', drawer).forEach(inp => inp.addEventListener('input', () => { const c = cats().find(x => x.id === inp.dataset.cat); c.name = inp.value.trim() || c.name; save(); fillCatSegs(); renderView(); }));
  $('#catAdd').addEventListener('submit', e => { e.preventDefault(); const v = $('input', e.target).value.trim(); if (!v) return; cats().push({ id: uid(), name: v }); save(); fillCatSegs(); renderView(); openAppSettings(); });
  drawer.onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'whatsnew') return showChangelog(true);
    if (a === 'check') { $('#updMsg').textContent = 'Checking…'; await checkUpdate(); $('#updMsg').textContent = G.update?.error ? 'Couldn’t reach GitHub' : G.update?.update ? `v${G.update.latest} is ready — installing…` : `Up to date (v${G.update?.current || ''})`; if (G.update?.update) doUpdate(); return; }
    if (a === 'pwa') { closeDrawer(); return installPwa(); }
    if (a === 'tour') { closeDrawer(); return startTour(); }
    if (a === 'replayintro') { closeDrawer(); return typeof pdBootReplay === 'function' && pdBootReplay(); }
    if (a === 'keys') return openKeys();
    if (a === 'setexport') return exportSettings();
    if (a === 'macapp') { try { const r = await api('POST', './api/mac-app'); G.update.macApp = true; toast(r && r.dock ? 'Podium is in Applications and your Dock' : 'Added to Applications — drag it to your Dock'); openAppSettings(); } catch (err) { toast('Couldn’t make the app: ' + err.message); } return; }
    if (a === 'rollback') {
      if (!await pdAsk(`Go back to Podium v${G.update?.previous}?`, { body: 'Podium restarts. Turn off automatic updates too if you want to stay there.', ok: 'Go back' })) return;
      await settle(); const r = await api('POST', './api/rollback').catch(e => ({ ok: false, error: e.message }));
      if (!r.ok) return toast(r.error || 'Couldn’t go back');
      toast(`Going back to v${r.version}…`);
      for (let i = 0; i < 40; i++) { await new Promise(ok => setTimeout(ok, 500)); try { const u = await api('GET', './api/update-check?local=1'); if (u.current === r.version) return location.reload(); } catch { } }
      return;
    }
    if (a === 'quit') { await settle(); api('POST', './api/quit').catch(() => { }); closeDrawer(); document.body.insertAdjacentHTML('beforeend', '<div class="closed"><div><b>Podium is closed.</b><br>You can close this window. Open Podium again to start it.</div></div>'); return; }
    const d = e.target.closest('[data-delcat]'); if (!d) return; const id = d.dataset.delcat;
    if (used(id) && !await pdAsk(`Remove “${catName(id)}”?`, { body: `Everything in it moves to “${cats().find(c => c.id !== id).name}”.`, ok: 'Remove', danger: true })) return;
    S.settings.cats = cats().filter(c => c.id !== id); const to = cats()[0].id;
    S.tasks.forEach(t => { if (t.cat === id) { t.cat = to; t.dirty = true; } }); S.sessions.forEach(s => { if (s.cat === id) s.cat = to; });
    if (S.timer && S.timer.cat === id) S.timer.cat = to;
    save(); queueSync(); fillCatSegs(); renderView(); openAppSettings();
  };
}

/* ================= wiring ================= */
function bindStatic() {
  $$('.nav .v').forEach(b => b.onclick = () => go(b.dataset.view));
  labelNavKeys();
  $('#fullBtn').onclick = () => toggleFull();
  $('#fullNav').onclick = () => toggleFull(true);
  $('#taskFilter').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { ui.taskFilter = b.dataset.v; renderTasks(); } });
  $('#taskList').addEventListener('click', onTaskListClick);
  $('#addTask').addEventListener('submit', e => {
    e.preventDefault(); const f = e.target; const title = f.title.value.trim(); if (!title) return;
    addTask({ title, date: f.date.value || (f.time.value ? today() : ''), time: f.time.value, cat: segVal($('[data-seg=cat]', f)) });
    f.title.value = ''; f.time.value = ''; f.date.value = ''; renderTasks();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.isComposing) return;
    const f = e.target.form; if (!f || f.id === 'manual') return;
    e.preventDefault(); f.requestSubmit();
  });

  $('#calPrev').onclick = () => S.settings.calWeek ? moveWeek(-1) : moveMonth(-1);
  $('#calNext').onclick = () => S.settings.calWeek ? moveWeek(1) : moveMonth(1);
  $('#calToday').onclick = () => { const n = new Date(); ui.calDay = today(); ui.calMonth = new Date(n.getFullYear(), n.getMonth(), 1); moveMonth(0); };
  $('#calMode').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.settings.calWeek = b.dataset.v === 'week'; if (S.settings.calWeek) { const t = today(); ui.calDay = ymd(ui.calMonth) <= t && t < ymd(new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() + 1, 1)) ? t : ymd(ui.calMonth); } save(); renderCalendar(); });
  $('#calHint').addEventListener('click', e => {
    const a = e.target.closest('[data-calhint]')?.dataset.calhint; if (!a) return;
    if (a === 'google') return openGoogleSetup();
    if (a === 'tab') { S.settings.calTab = true; save(); return renderCalendar(); }
    if (a === 'off') { S.settings.calHintOff = true; save(); renderCalendar(); }
  });
  $('#calGrid').addEventListener('click', e => {
    const tk = e.target.closest('[data-task]'); if (tk) return openTask(tk.dataset.task);
    const tm = e.target.closest('[data-tnid]'); if (tm) { tu.id = tm.dataset.tnid; return go('tourn'); }
    const tx = e.target.closest('[data-upinfo]'); if (tx) { const x = upFind(tx.dataset.upinfo); if (x) upInfo(x); return; }
    const ev = e.target.closest('[data-ev]'); if (ev) { const x = findEvent(ev.dataset.ev); if (x) return openDrawer(`<div class="lbl">Google Calendar event</div>${eventHtml(x)}`, 'event'); }
    const c = e.target.closest('[data-day]'); if (c) openDay(c.dataset.day);
  });

  $('#calCount').addEventListener('click', e => { const tm = e.target.closest('[data-tnid]'); if (tm) { tu.id = tm.dataset.tnid; go('tourn'); } });
  $('#calTogs').addEventListener('change', e => {
    const k = e.target.dataset.caltog; if (!k) return; S.settings[k] = e.target.checked; save();
    if (k === 'calTab' && e.target.checked && !S.settings.upState && !S.settings.upCircuit) toast('Showing every state. Pick a state or circuit under Tournaments → Upcoming to see fewer.', 6000);
    renderCalendar();
  });
  $('#boardSel').onchange = e => { ui.boardId = e.target.value; ui.sel = null; closeDrawer(); renderMap(); };
  $('#boardNew').onclick = openTemplates;
  $('#boardRen').onclick = async () => { const b = curBoard(), [name] = await pdAsk('Rename board', { ok: 'Rename', fields: [['Name', b.name]] }) || []; if (name) { b.name = name; save(); renderMap(); } };
  $('#boardDel').onclick = () => {
    const b = curBoard();
    undoable(`Deleted the board ${b.name}`, ['nodes', 'edges', 'tasks', 'boards'], () => {
    const ids = new Set(S.nodes.filter(n => n.boardId === b.id).map(n => n.id));
    S.nodes = S.nodes.filter(n => !ids.has(n.id)); S.edges = S.edges.filter(e => e.boardId !== b.id);
    S.tasks.forEach(t => { if (ids.has(t.nodeId)) t.nodeId = ''; });
    S.boards = S.boards.filter(x => x !== b); ui.boardId = null; closeDrawer(); save(); renderMap(); });
  };
  $('#nodeAdd').onclick = () => { const r = stageSize(), v = curBoard().view; addNode((r.width / 2 - v.x) / v.k - 70, (r.height / 2 - v.y) / v.k - 20); };
  $('#mapFit').onclick = fitMap;
  $('#zoomIn').onclick = () => zoomCenter(1.25);
  $('#zoomOut').onclick = () => zoomCenter(0.8);
  $('#cardForm').addEventListener('submit', e => { e.preventDefault(); searchCards(false); });
  $('#cardSide').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { ui.cardSide = b.dataset.v; if (ui.cardRes && ui.cardRes.src === 'archive' && ui.cardQ) searchCards(false); else renderCards(); } });
  $('#cardSrc').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { ui.cardSrc = b.dataset.v; renderCards(); } });
  $('#cardSrcBar').addEventListener('click', async e => {
    if (e.target.closest('[data-clmanage]')) return clArchDrawer();
    if (e.target.closest('[data-clweb]')) {
      const msg = $('#clSignin .clmsg'); if (msg) msg.textContent = 'Sign in in the window that opened…';
      let tok = null; try { tok = await window.podiumApp.caselist.signIn(); } catch { }
      if (!tok) { if (msg) msg.textContent = 'The sign-in window closed before signing in.'; return; }
      try { const r = await api('POST', './api/caselist/token', { token: tok }); if (r.error) { if (msg) msg.textContent = r.error; return; } CL.lists = null; await clLiveRefresh(); toast('Signed in to openCaselist'); } catch (err) { if (msg) msg.textContent = err.message; }
      return;
    }
    if (e.target.closest('[data-clalerts]')) { clAlertsDrawer(); return clAlertCheck(); }
    if (e.target.closest('[data-clstop]')) { await api('POST', './api/caselist/stop').catch(() => { }); return clRefresh(); }
    if (e.target.closest('[data-clsignout]')) { await api('POST', './api/caselist/signout').catch(() => { }); CL.lists = null; CL.live = { signedIn: false }; return renderCards(); }
  });
  $('#cardSrcBar').addEventListener('change', e => { if (e.target.id === 'clShard') { ui.clShard = S.settings.clList = e.target.value; save(); clAlertCheck(); } });
  $('#cardSrcBar').addEventListener('submit', async e => {
    if (e.target.id !== 'clSignin') return; e.preventDefault();
    const f = e.target, msg = $('.clmsg', f); msg.textContent = 'Signing in…';
    try { const r = await api('POST', './api/caselist/signin', { user: f.user.value, pass: f.pass.value }); if (r.error) { msg.textContent = r.error; return; } CL.lists = null; await clLiveRefresh(); toast('Signed in to openCaselist'); }
    catch (err) { msg.textContent = err.message; }
  });
  $('#cardResults').addEventListener('change', e => { if (e.target.id === 'clSendDoc') { S.settings.cardSendDoc = e.target.value; save(); } });
  $('#cardResults').addEventListener('click', async e => {
    if (e.target.closest('[data-more]')) return searchCards(true);
    const inst = e.target.closest('[data-insteadarch],[data-insteadlive]');
    if (inst) { const q = ui.cardQ; ui.cardSrc = inst.hasAttribute('data-insteadlive') ? 'live' : 'archive'; ui.cardQ = ''; $('#cardQ').value = q; renderCards(); return searchCards(); }
    const cv = e.target.closest('[data-seg=cview] button'); if (cv) { ui.cardView = cv.dataset.v; return renderCards(); }
    const cf = e.target.closest('[data-cflow]'); if (cf) { const c = (ui.cardRes && ui.cardRes.items || []).find(x => x.id === cf.dataset.cflow) || cardCache[cf.dataset.cflow]; if (c) pwFlowTag({ tag: c.tag, author: c.author || (c.cite || '').split(/\s\[/)[0].slice(0, 30) }); return; }
    const cu = e.target.closest('[data-ccut]'); if (cu) { const c = cardCache[cu.dataset.ccut]; if (c) cutAddCards([clHouse(c)]); return; }
    const sd = e.target.closest('[data-csend]'); if (sd) { try { const c = await clFetchCard(sd.dataset.csend), d = clSendDoc(); cutAddCards([clHouse(c)], d && d.id); } catch (err) { toast(err.message); } return; }
    const cp = e.target.closest('[data-ccopy]'); if (cp) { let c = cardCache[cp.dataset.ccopy]; if (!c) try { c = await clFetchCard(cp.dataset.ccopy); } catch (err) { return toast(err.message); } copyCard(clHouse(c)).then(ok => ok && toast('Copied — paste into Word to keep the highlighting')); return; }
    const mp = e.target.closest('[data-cmap]'); if (mp) { const c = cardCache[mp.dataset.cmap]; if (c) cardToMap(c); return; }
    const fl = e.target.closest('[data-clfile]'); if (fl) { toast('Downloading…'); try { const r = await api('POST', './api/caselist/file', { path: fl.dataset.clfile }); toast(r.error || (r.signedOut ? 'Sign in to openCaselist again' : 'Saved in Downloads › Podium caselist')); } catch (err) { toast(err.message); } return; }
    const r = e.target.closest('[data-card]'); if (r) toggleCard(r.dataset.card);
  });
  $('#cardResults').addEventListener('keydown', e => { const r = e.target.closest('[data-card]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleCard(r.dataset.card); } });
  $('#themeBtn').onclick = () => setTheme(isDark() ? 'light' : 'dark');
  $('#appSettings').onclick = openAppSettings;
  $('#mapSearch').oninput = e => { ui.mapQuery = e.target.value.trim(); renderMap(); };

  $('#tFocus').onclick = tkFocus;
  $('#tBtn').onclick = () => { if (S.timer) stopTimer(); else startTimer($('#tLabel').value.trim(), segVal($('#tCat'))); if (!S.timer) $('#tLabel').value = ''; };
  $('#tLabel').addEventListener('keydown', e => { if (e.key === 'Enter') $('#tBtn').click(); });
  $('#tLabel').addEventListener('input', e => { if (S.timer) { S.timer.label = e.target.value; save(); } });
  $('#tCat').addEventListener('click', () => { if (S.timer) { S.timer.cat = segVal($('#tCat')); save(); } });
  $('#navTimer').onclick = () => go('tracker');
  $('#chart').addEventListener('click', e => { const b = e.target.closest('[data-tchart]'); if (!b) return; S.settings.trackChart = b.dataset.tchart; save(); renderTracker(); });
  $('#goal').oninput = e => { S.settings.weeklyGoal = Number(e.target.value) || 0; save(); renderTracker(); };
  $('#manual').addEventListener('submit', e => {
    e.preventDefault(); const f = e.target; const d = parseYmd(f.date.value); d.setHours(12);
    S.sessions.push({ id: uid(), label: f.label.value.trim(), cat: segVal($('[data-seg=cat]', f)), start: d.getTime(), end: d.getTime() + Number(f.min.value) * 60000 });
    f.label.value = ''; f.min.value = ''; save(); renderTracker(); toast('Added');
  });
  // rename a logged session in place
  $('#log').addEventListener('input', e => { const l = e.target.closest('[data-lb]'); if (!l) return; const s = S.sessions.find(x => x.id === l.closest('[data-id]').dataset.id); if (s) { s.label = l.innerText.trim() || 'Untitled work'; save(); } });
  $('#log').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('[data-lb]')) { e.preventDefault(); e.target.blur(); } });
  $('#log').addEventListener('click', e => { if (!e.target.closest('[data-del]')) return; const id = e.target.closest('[data-id]').dataset.id; S.sessions = S.sessions.filter(s => s.id !== id); save(); renderTracker(); });

  $('#gbox').addEventListener('click', e => {
    const a = e.target.closest('[data-g]')?.dataset.g;
    if (a === 'setup') openGoogleSetup(); if (a === 'sync') sync(); if (a === 'settings') openGoogleSettings();
  });

  // Enter / Space work on everything that acts like a button
  document.addEventListener('keydown', e => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.target.tagName === 'BUTTON' || e.target.getAttribute('role') !== 'button') return;
    e.preventDefault();
    if (e.target.classList.contains('node')) { ui.sel = { kind: 'node', id: e.target.dataset.id }; openNode(e.target.dataset.id); }
    else e.target.click();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (drawer.classList.contains('on')) closeDrawer(); return; }
    if (e.target.closest('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
    // - = [ and ] by where they sit on the keyboard, so other layouts reach the last pages too
    const nk = e.shiftKey ? e.key : ({ Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']' })[e.code] || e.key;
    if (navKeyView(nk)) { e.preventDefault(); go(navKeyView(nk)); }
    else if (e.key === '?') { e.preventDefault(); openKeys(); }
    else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleFull(); }
    else if (e.key === 'n') { e.preventDefault(); go('tasks'); $('#addTitle').focus(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && ui.view === 'map' && ui.sel) {
      e.preventDefault();
      if (ui.sel.kind === 'node') { const id = ui.sel.id; undoable('Deleted the box', ['nodes', 'edges', 'tasks'], () => deleteNode(id)); }
      else if (ui.sel.kind === 'edge') deleteEdge(ui.sel.id);
    }
  });
  window.addEventListener('resize', () => ui.view === 'map' && applyView());
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (VIEWS.includes(h) && h !== ui.view) go(h); });
}

function moveMonth(n) {
  ui.calMonth = new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() + n, 1);
  renderCalendar();
  if (G.connected && G.range && (ui.calMonth < G.range[0] || new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() + 1, 1) > G.range[1])) pull().then(renderCalendar).catch(e => toast(e.message));
}

/* ================= beta warning (shown once, before the terms) ================= */
// opened from a practice round share link or the judges' link (the browser version, no download): straight to the page, no intro screens
window.PX_GUEST = (() => { try { const g = /^#(practice=[A-Za-z0-9-]+&as=[WJP]|judging&guest)$/.test(location.hash); if (g) sessionStorage.setItem('px-guest', '1'); return g || !!sessionStorage.getItem('px-guest'); } catch { return false; } })();
if (window.PX_GUEST) { document.getElementById('intro')?.remove(); document.body.classList.remove('intro', 'boothold'); document.body.classList.add('pxguest'); if (location.hash === '#judging&guest') history.replaceState(null, '', '#judging'); }
function askBeta() {
  if (S.settings.betaSeen || window.PX_GUEST) return askTerms();
  const box = document.createElement('div');
  box.className = 'terms-gate'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'betaH');
  box.innerHTML = `<div class="terms-card">
    <img src="${logoUrl()}" alt="" width="56" height="56">
    <div class="lbl">Beta</div>
    <h2 id="betaH">Podium is in beta</h2>
    <p>Podium is still being built, so some things may not work right, change between updates, or break. Keep your own copies of anything important, like speech docs and backfiles, and don't count on Podium alone in a round.</p>
    <p>Updates come often and install themselves, so most problems get fixed quickly.</p>
    <div class="actions"><button class="btn solid" id="betaGo">I understand</button></div>
  </div>`;
  document.body.appendChild(box);
  $('#betaGo', box).onclick = () => { S.settings.betaSeen = true; save(); box.remove(); askTerms(); };
  box.addEventListener('keydown', e => { if (e.key === 'Escape') e.stopPropagation(); }, true);
  setTimeout(() => $('#betaGo', box).focus(), 50);
}

/* ================= terms and privacy (first run) ================= */
const TERMS_VERSION = '2026-12-16';
function askTerms() {
  if (S.settings.termsAccepted === TERMS_VERSION || window.PX_GUEST) return; // guests agree on the join card
  const again = !!S.settings.termsAccepted;
  const box = document.createElement('div');
  box.className = 'terms-gate'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'termsH');
  box.innerHTML = `<div class="terms-card">
    <img src="${logoUrl()}" alt="" width="56" height="56">
    <div class="lbl">${again ? 'Updated terms' : 'Welcome'}</div>
    <h2 id="termsH">${again ? 'The terms have changed' : 'Before you start'}</h2>
    ${window.PODIUM_WEB ? `<p>This is Podium in your browser. Podium needs a free account (email and password, or Google). Your Podium is kept in this browser and synced through Podium Cloud to the devices you sign in on. Clearing this site’s data in your browser erases them, so turn on Team sync to keep a copy on another device. If you use them: partner sharing and team sync send your shared items, encrypted, through a public relay, and Google Sheets imports read the sheet you link. Card search, Tabroom, Google Calendar and Engine are in the desktop app.</p>` : `<p>Podium runs on your computer and keeps your work in its <code>data</code> folder. It needs a free account (email and password, or Google), and your Podium syncs through Podium Cloud to the devices you sign in on. Card search downloads the caselist seasons you pick from Hugging Face and searches them on your computer; live caselist search sends your search words to openCaselist, and Logos search sends them to Logos. Tournaments reads Tabroom, and updates come from GitHub. Recordings stay on your computer unless you share one to a team folder. If you use them: partner sharing and team sync send your shared items, encrypted, through a public relay, and the Engine sends your chats to Anthropic under your own Claude account.</p>`}
    <p>Check every card against its source before you read it in a round.</p>
    <label class="chk"><input type="checkbox" id="termsOk"><span>I agree to the <a href="./legal.html#terms" target="_blank" rel="noopener">Terms of Service</a> and the <a href="./legal.html#privacy" target="_blank" rel="noopener">Privacy Policy</a>, and I've read the <a href="./legal.html#disclaimer" target="_blank" rel="noopener">disclaimers</a>.</span></label>
    <div class="actions"><button class="btn solid" id="termsGo" disabled>Agree and continue</button></div>
  </div>`;
  document.body.appendChild(box);
  const ok = $('#termsOk', box), go_ = $('#termsGo', box);
  ok.onchange = () => { go_.disabled = !ok.checked; };
  go_.onclick = () => { if (!ok.checked) return; S.settings.termsAccepted = TERMS_VERSION; save(); box.remove(); if (!again) setTimeout(() => typeof onboardNext === 'function' ? onboardNext() : (!S.settings.tourDone && typeof startTour === 'function' && startTour()), 300); };
  box.addEventListener('keydown', e => { if (e.key === 'Escape') e.stopPropagation(); }, true);
  setTimeout(() => ok.focus(), 50);
}

/* ================= what's new (after each update) ================= */
const vGt = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const HAD_TERMS = () => !!(S.settings && S.settings.termsAccepted);
let wasUser = null;
const WN4 = [
  ['workspaces', 'Team workspaces', 'Share tournaments, docs and flows with your team, with a squad dashboard for coaches. Switch from the top of the sidebar.'],
  ['sources', 'All sources', 'Card search looks through your own folder, openCaselist and Logos at once.'],
  ['docs', 'Docs power pack', 'Find cards from your folder while you write, card stats, Read mode and more keys (hold ⌘ to see them).'],
  ['phone', 'Phone tournament mode', 'Your rounds, judges and timer on your phone at tournaments.'],
];
async function showChangelog(all) {
  const cur = G.update && G.update.current; if (!cur) return;
  const seen = S.settings.seenVersion;
  if (!all) {
    if (window.PX_GUEST) return; // a practice round guest: straight to the round
    if (seen && !vGt(cur, seen)) return;
    if (!seen && !wasUser) { S.settings.seenVersion = cur; save(); return; } // brand-new: nothing to catch up on
    if ($('.terms-gate')) return setTimeout(() => showChangelog(), 800); // after the terms
  }
  let log = []; try { log = await (await fetch('./changelog.json', { cache: 'no-store' })).json(); } catch { }
  const list = all ? log : log.filter(e => !vGt(e.v, cur) && (seen ? vGt(e.v, seen) : e.v === log[0].v));
  S.settings.seenVersion = cur; save();
  if (!list.length) return;
  const big4 = !all && (!seen || !vGt(seen, '3.99.99')) && !vGt('4.0.0', cur); // first launch on 4.x
  const box = document.createElement('div');
  box.className = 'terms-gate whatsnew' + (big4 ? ' big4' : ''); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'wnH');
  box.innerHTML = `<div class="terms-card">
    <div class="lbl">${all ? 'Changelog' : 'Updated to v' + esc(cur)}</div>
    <h2 id="wnH">${big4 ? 'What’s new in 4.0' : 'What’s new'}</h2>
    ${big4 ? `<div class="wn4">${WN4.map(t => `<figure><img src="/whatsnew/${t[0]}.webp" alt="" loading="lazy"><figcaption><b>${t[1]}</b>${t[2]}</figcaption></figure>`).join('')}</div>` : ''}
    <div class="wnlist">${list.map(e => `<section><h3>v${esc(e.v)} <span class="note">${esc(new Date(e.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }))}</span></h3><ul>${e.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('')}</div>
    <div class="actions"><button class="btn solid" id="wnGo">Got it</button>${all ? '' : '<button class="link" id="wnAll">All changes</button>'}</div>
  </div>`;
  document.body.appendChild(box);
  const close = () => box.remove();
  $('#wnGo', box).onclick = close;
  const allB = $('#wnAll', box); if (allB) allB.onclick = () => { close(); showChangelog(true); };
  box.addEventListener('click', e => { if (e.target === box) close(); });
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }, true);
  setTimeout(() => $('#wnGo', box).focus({ preventScroll: true }), 50);
}

(async function init() {
  try { await load(); } catch (e) { toast('Could not load data: ' + e.message); }
  // The page's later scripts (drills, Home and others) add their own icons and pages; wait for all of them
  // so a fast data load can't paint the sidebar before they exist.
  if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
  paintIcons(); applyTheme(); applyHl(); applyA11y(); fillCatSegs();
  bindStatic();
  const h = location.hash.slice(1);
  go(VIEWS.includes(h) ? h : 'home');
  wasUser = HAD_TERMS();
  (typeof pdBootGate === 'function' ? pdBootGate(wasUser) : Promise.resolve()).then(askBeta);
  const qs = new URLSearchParams(location.search);
  if (qs.has('connected')) toast('Google Calendar connected');
  const upd = sessionStorage.getItem('dd-updated'); if (upd) { sessionStorage.removeItem('dd-updated'); toast('Updated to v' + upd); }
  if (qs.has('gerror')) toast('Google sign-in cancelled: ' + qs.get('gerror'));
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  await gStatus();
  checkUpdate();
  setInterval(checkUpdate, 30 * 60 * 1000); // a new version shows its banner within half an hour
  ['pointerdown', 'keydown', 'wheel'].forEach(ev => addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (G.update?.update && G.update.auto && !G.updating && !S.timer && Date.now() - lastInput > 5 * 60 * 1000) doUpdate(); }, 60 * 1000);
  $('#upd').addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'update') doUpdate();
    if (a === 'macapp-hide') { localStorage.setItem('dd-macapp-hide', '1'); renderNav(); }
    if (a === 'pwa') installPwa();
    if (a === 'pwa-hide') { localStorage.setItem('dd-pwa-hide', '1'); renderNav(); }
    if (a === 'macapp') { try { const r = await api('POST', './api/mac-app'); G.update.macApp = true; renderNav(); toast(r && r.dock ? 'Podium is in Applications and your Dock' : 'Added to Applications — drag it to your Dock'); } catch (err) { toast('Couldn’t make the app: ' + err.message); } }
  });
  if (G.connected) sync();
  setInterval(() => sync(), 5 * 60 * 1000);
  setInterval(tick, 1000);
  setInterval(() => { if (ui.view === 'tracker' && S.timer && !document.activeElement?.closest('#log, #manual')) renderTracker(); }, 30000);
})();

/* If Podium's background part stops answering, say so (the app restarts it by itself), and reload once it's back. */
(function watchServer() {
  if (window.PODIUM_WEB) return;
  let misses = 0, shown = false;
  const bar = () => { let b = document.getElementById('srvDown'); if (!b) { b = document.createElement('div'); b.id = 'srvDown'; b.className = 'srvdown'; b.setAttribute('role', 'alert'); document.body.appendChild(b); } return b; };
  setInterval(async () => {
    if (document.hidden) return;
    let ok = false;
    try { const r = await fetch('./api/update-check?local=1', { signal: AbortSignal.timeout(8000) }); ok = r.ok; } catch { }
    if (ok) { misses = 0; if (shown) { shown = false; bar().remove(); if (typeof flush === 'function' && pending) flush(); toast('Podium is answering again'); reportSoon(4000); } return; }
    if (++misses >= 2 && !shown) {
      shown = true;
      bar().innerHTML = `<b>${esc(perr('APP-1'))}</b> Your work on this page is kept. The app restarts its background part by itself in about a minute; if this stays, quit Podium (${/Mac/.test(navigator.platform) ? '⌘Q' : 'Alt+F4'}) and open it again.`;
    }
  }, 15000);
})();
