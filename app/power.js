/* ---------------- The connected folder everywhere, the Docs power pack, and the Card library ----------------
   One connected folder (Settings → Cards, or Files → Folders) is read once into Podium's index and kept up to date as
   files change (server.js watches it). Every part of Podium searches that index instead of the folder:
   - Card search → My folder: cards only, with Send to doc and → Flow;
   - Docs: a card finder in the side pane (folder cards and your Quick Cards), inserted below the card you're in;
   - Flow: right-click → Insert a card as a tag (or ⌘K), which puts the card's tag and author in the box you're on.
   Docs power pack: Quick Cards (cards you keep on hand), card fixers (broken hyphens, doubled spaces, spaces before
   punctuation, empty lines), a breadcrumb bar (Pocket › Hat › Block › Tag where your cursor is) and a highlight map
   (where the highlighting is, down the side of the doc). Card library (experimental): every folder card sorted by side,
   kind, year, author and argument. No Claude anywhere here. Loaded after split.js. */
(function () {
'use strict';
const PW = window.PW = { q: '', res: [], lib: { f: {}, q: '', page: 0, data: null, open: {} } };
const quick = () => (S.quickCards = Array.isArray(S.quickCards) ? S.quickCards : []);
const folders = () => (S.settings && S.settings.searchFolders) || [];
const folderName = () => { const f = folders(); return f.length ? f[0].split(/[\\/]/).pop() + (f.length > 1 ? ` and ${f.length - 1} more` : '') : ''; };
// a card's author and year as a flow writes it ("Smith ’24"), from the search result or the cite's bold part
const shortCite = c => String(c.author || (c.citeRuns || []).filter(r => r[0] & 2).map(r => r[1]).join('') || '').replace(/\s+/g, ' ').trim().slice(0, 40);
const tagLine = c => [String(c.tag || '').replace(/\s+/g, ' ').trim(), shortCite(c)].filter(Boolean).join(' — ');
async function fullCard(x) { // a search result → the whole card (tag, cite, runs)
  if (x.quick) return x.card;
  return api('GET', './api/search/card?' + new URLSearchParams({ file: x.file, ci: x.ci }));
}
// The folder's cards (and Quick Cards whose name or tag matches) for a search.
async function findCards(q, n = 30) {
  q = String(q || '').trim(); const ql = q.toLowerCase();
  const qc = quick().filter(k => !ql || (k.name + ' ' + (k.card.tag || '')).toLowerCase().includes(ql)).slice(0, 8)
    .map(k => ({ quick: k.id, tag: k.card.tag, author: shortCite(k.card), name: k.name, card: k.card }));
  if (!q) return qc;
  let r = { results: [] }; try { r = await api('GET', './api/search?' + new URLSearchParams({ q, kind: 'cards' })); } catch { }
  return qc.concat((r.results || []).slice(0, n));
}
const folderHint = () => folders().length ? '' : `<p class="note">Connect your folder of files to find cards here. <button class="link" data-pwfolders>Connect a folder…</button></p>`;
const rowHTML = (x, i, act) => `<div class="pwrow" data-pwi="${i}"><div class="pwrt"><b>${x.quick ? '<span class="pwq" title="Quick Card">⚡</span>' : ''}${esc(String(x.tag || '(no tag)').slice(0, 140))}</b>
  <span class="lbl">${esc([x.author || shortCite(x), x.quick ? 'Quick Card' : String(x.name || '').replace(/\.\w+$/, ''), x.block].filter(Boolean).join(' · ').slice(0, 120))}</span></div>
  <span class="pwact">${act(x, i)}</span></div>`;

/* ---------- Card search → My folder ---------- */
window.pwFolderSearch = async function (q) {
  const r = await api('GET', './api/search?' + new URLSearchParams({ q, kind: 'cards' }));
  return { items: (r.results || []).map(x => ({ id: 'fo:' + x.file + '#' + x.ci, file: x.file, ci: x.ci, tag: x.tag, cite: x.cite, author: x.author, posLabel: typeof fposName === 'function' ? fposName(x.pos) : x.pos, headings: [String(x.name || '').replace(/\.\w+$/, ''), x.pocket, x.hat, x.block].filter((v, k, a) => v && v !== a[k - 1]).join(' › '), highlighted_text: x.read || '' })), total: r.total || 0 };
};
window.pwFolderCard = id => { const m = String(id).match(/^fo:(.*)#(\d+)$/); return api('GET', './api/search/card?' + new URLSearchParams({ file: m[1], ci: m[2] })); };
window.pwFolderBar = function () {
  if (!folders().length) return `Connect the folder you keep your files in (Dropbox, a team folder, backfiles). Podium reads it once and keeps it up to date, and Card search, Files, Docs and Flow all use it. <button class="lnk" type="button" data-pwfolders>Connect a folder…</button>`;
  const st = PW.stat;
  if (!st) pwStat();
  return `Searching ${st ? st.cards.toLocaleString() + ' cards in ' : ''}your folder “${esc(folderName())}”${st && st.scan && st.scan.running ? ', reading new files…' : st ? ', kept up to date' : ''}. Only cards show here: for whole files, use Files. <button class="lnk" type="button" data-pwfolders>Change folder</button>${pageOn('library') ? ` · <button class="lnk" type="button" data-pwlib>Browse the Card library</button>` : ''}`;
};
async function pwStat() { try { PW.stat = await api('GET', './api/search/status'); } catch { PW.stat = { cards: 0, files: 0, scan: {} }; } if (ui.view === 'cards' && typeof clBar === 'function') clBar(); }

/* ---------- Flow: a card as a tag ---------- */
window.pwFlowTag = function (card) {
  if (typeof curFlow !== 'function' || !curFlow()) return toast('Start a round on Flow first');
  const f = curFlow(), sh = curSheet(f); if (sheetLocked(f, sh)) return;
  if (ui.fedit) commitEdit();
  const s = fsel(), vis = visCols(f, sh), c = vis[s.ac]; if (c == null) return;
  pushUndo(sh);
  let r = s.ar;
  if (cellText(sh, r, c).trim()) { r++; if (vis.some(x => cellText(sh, r, x).trim())) insertRows(sh, r, 1); }
  sh.rows = Math.max(sheetRows(sh), r + 1);
  sh.cells[cellKey(r, c)] = tagLine(card);
  flowEdited();
  if (ui.view === 'flow' && $('#gridScroll')) { rerenderGrid(); select(r, s.ac); } else { s.ar = s.br = r; s.ac = s.bc = vis.indexOf(c); }
  toast(`Put the tag on “${sh.name}”${ui.view === 'flow' ? '' : ' in Flow'}`);
};
function flowPicker() {
  PW.fq = PW.fq || '';
  openDrawer(`<div class="lbl">Flow</div><h2>Insert a card as a tag</h2>
    <p class="note">From your folder and your Quick Cards. The card’s tag and author go in the box you’re on (or a new line under it).</p>
    <input id="pwFQ" class="fsq" type="search" placeholder="Search tags, authors and card text" value="${esc(PW.fq)}" autocomplete="off" spellcheck="false" aria-label="Search cards">
    ${folderHint()}<div id="pwFRes" class="pwres"></div>`, 'pwflow');
  setTimeout(() => { const i = $('#pwFQ'); if (i) { i.focus(); i.select(); } }, 30);
  paintFlowPicker();
}
async function paintFlowPicker() {
  const el = $('#pwFRes'); if (!el) return; const q = PW.fq, n = PW.fn = (PW.fn || 0) + 1;
  const list = await findCards(q); if (n !== PW.fn) return; PW.fres = list;
  el.innerHTML = list.length ? list.map((x, i) => rowHTML(x, i, () => `<button class="btn solid" data-pwftag="${i}">Put on Flow</button>`)).join('') : `<p class="note">${q ? 'No cards match.' : 'Type to search your cards.'}</p>`;
}
document.addEventListener('input', e => {
  if (e.target.id === 'pwFQ') { PW.fq = e.target.value; clearTimeout(PW.ft); PW.ft = setTimeout(paintFlowPicker, 180); }
  if (e.target.id === 'pwQ') { PW.q = e.target.value; clearTimeout(PW.t); PW.t = setTimeout(paintFinder, 180); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'pwFQ' && PW.fres && PW.fres[0]) { e.preventDefault(); pwFlowTag(PW.fres[0]); closeDrawer(); }
  if (e.target.id === 'pwQ' && PW.res && PW.res[0]) { e.preventDefault(); insertCard(PW.res[0]); }
});
if (typeof flowCtxMenu === 'function') {
  const fcm = flowCtxMenu;
  window.flowCtxMenu = flowCtxMenu = function (x, y, given, pick) {
    fcm.apply(this, arguments);
    const m = $('#fctx'); if (given || !m) return;
    m.insertAdjacentHTML('beforeend', `<hr><button role="menuitem" data-fx="pwcard"><span>Insert a card as a tag…</span><kbd></kbd></button>`);
    m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
  };
}
if (typeof runFlowKey === 'function') { const rfk = runFlowKey; window.runFlowKey = runFlowKey = function (id) { return id === 'pwcard' ? flowPicker() : rfk.apply(this, arguments); }; }
if (typeof cmdkItems === 'function') {
  const ck = cmdkItems;
  window.cmdkItems = cmdkItems = function () {
    const out = ck.apply(this, arguments);
    out.push({ kind: 'Do', name: 'Insert a card as a tag on Flow', sub: 'From your folder', run: () => { if (ui.view !== 'flow') go('flow'); flowPicker(); }, key: '', also: 'flow card folder quick' });
    if (pageOn('cut')) out.push({ kind: 'Do', name: 'Find a card for Docs', sub: 'From your folder and Quick Cards', run: () => { go('cut'); setTimeout(() => $('#pwQ')?.focus(), 60); }, key: '', also: 'insert card folder quick' });
    out.push({ kind: 'Do', name: 'Connect a folder', sub: 'Card search, Files, Docs and Flow use it', run: () => renderFolders(), key: '', also: 'files dropbox index' });
    return out;
  };
}

/* ---------- Docs: the card finder, Quick Cards, fixers, breadcrumbs, highlight map ---------- */
async function insertCard(x) {
  let card; try { card = await fullCard(x); } catch (e) { return toast(e.message); }
  if (!card || card.error) return toast((card && card.error) || 'Couldn’t load that card');
  if (!cxEd()) return cutAddCards([card]);
  const first = cxInsertAfterCard(cxCardHTML(card)); cxStore(); cxOutline(); cxStat();
  if (first) { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); const r = document.createRange(); r.selectNodeContents(first); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  toast('Card added to the doc');
}
async function paintFinder() {
  const el = $('#pwRes'); if (!el) return; const q = PW.q, n = PW.n = (PW.n || 0) + 1;
  const list = await findCards(q, 12); if (n !== PW.n) return; PW.res = list;
  el.innerHTML = list.length ? list.map((x, i) => rowHTML(x, i, x => `<button class="btn" data-pwins="${i}" title="Insert below the card you’re in">Insert</button><button class="btn" data-pwtag="${i}" title="Put its tag on Flow">→ Flow</button>${x.quick ? `<button class="iconbtn" data-pwqdel="${esc(x.quick)}" title="Delete this Quick Card" aria-label="Delete Quick Card">×</button>` : ''}`)).join('')
    : `<p class="note">${q ? 'No cards match.' : quick().length || S.settings.pwHintSeen ? '' : 'Type to find a card in your folder. Save cards you use a lot with Card → Save as a Quick Card.'}</p>`;
  if (!q && !list.length && !S.settings.pwHintSeen) { S.settings.pwHintSeen = true; save(); } // the how-to shows once
}
function saveQuick() {
  const c = cxNeedCard(); if (!c) return;
  const card = cxCardOf(c); if (!card.tag) return toast('Give the card a tag first');
  const had = quick().find(k => k.card.tag === card.tag);
  if (had) had.card = card; else quick().unshift({ id: uid(), name: card.tag.slice(0, 80), card, created: Date.now() });
  save(); toast(had ? 'Quick Card updated' : 'Saved as a Quick Card. Find it in the side pane’s card finder or on Flow.'); paintFinder();
}
// Card fixers: what PDFs and web pages leave in pasted text, fixed without touching the formatting.
function fixRuns(runs) {
  let text = '', fl = [];
  for (const [f, t] of runs) { text += t; for (let i = 0; i < t.length; i++) fl.push(f); }
  const drop = new Uint8Array(text.length), kill = (a, b) => { for (let i = a; i < b; i++) drop[i] = 1; };
  for (const m of text.matchAll(/([a-z])-\s+(?=[a-z])/g)) kill(m.index + 1, m.index + m[0].length); // "eco- nomic" → "economic"
  for (const m of text.matchAll(/[ \t ]{2,}/g)) kill(m.index + 1, m.index + m[0].length); // doubled spaces
  for (const m of text.matchAll(/\s+(?=[.,;:!?)\]])/g)) kill(m.index, m.index + m[0].length); // space before punctuation
  for (const m of text.matchAll(/^\s+|\s+$/g)) kill(m.index, m.index + m[0].length);
  const out = []; let n = 0;
  for (let i = 0; i < text.length; i++) { if (drop[i]) { n++; continue; } const l = out[out.length - 1]; if (l && l[0] === fl[i]) l[1] += text[i]; else out.push([fl[i], text[i]]); }
  return { runs: out, n };
}
function fixCards(all) {
  const ed = cxEd(); if (!ed) return;
  const cards = all ? [...ed.children].filter(b => b.tagName === 'H4' && !b.classList.contains('an')).map(t => cxCardAt(t)) : [cxNeedCard()];
  if (!cards[0]) return;
  let fixes = 0, gone = 0;
  cxDo(() => {
    for (const c of cards) for (const p of c.body) {
      if (!p.textContent.trim()) { p.remove(); gone++; continue; }
      const r = fixRuns(cxRuns(p)); if (r.n) { cxSetRuns(p, r.runs); fixes += r.n; }
    }
  });
  toast(fixes || gone ? `Fixed ${fixes} spot${fixes === 1 ? '' : 's'}${gone ? ` and removed ${gone} empty line${gone === 1 ? '' : 's'}` : ''} in ${cards.length === 1 ? 'the card' : cards.length + ' cards'}` : 'Nothing to fix');
}
// Pocket › Hat › Block › Tag above the block your cursor is in.
function crumbs() {
  const bar = $('#pwCrumb'), ed = cxEd(); if (!bar || !ed) return;
  const b = cxCaretBlock(); if (!b || !ed.contains(b)) return;
  const got = {}; let need = 4;
  for (let n = b; n && need; n = n.previousElementSibling) { const lv = CX_BLOCK[n.tagName]; if (lv && lv <= need && !(lv === 4 && n.classList.contains('an'))) { got[lv] = n; need = lv - 1; } }
  const items = [1, 2, 3, 4].filter(l => got[l]);
  PW.crumb = items.map(l => got[l]);
  bar.innerHTML = items.length ? items.map((l, i) => `<button class="pwcb l${l}" data-pwcb="${i}" title="Go to this ${CX_NAMES[l].toLowerCase()}">${esc(got[l].textContent.trim().slice(0, 60) || CX_NAMES[l])}</button>`).join('<span class="pwcsep">›</span>') : '<span class="lbl">Pocket › Hat › Block › Tag show here as you move through the doc</span>';
}
// Where the highlighting is: a strip down the right of the doc. Tags are thin lines; click to jump.
function hmap() {
  const m = $('#pwMap'), ed = cxEd(), cv = $('#cxCanvas'); if (!m || !ed || !cv) return;
  const er = ed.getBoundingClientRect(); if (!er.height) return;
  let h = '';
  for (const b of ed.children) {
    const r = b.getBoundingClientRect(), top = (r.top - er.top) / er.height * 100, ht = Math.max(0.25, r.height / er.height * 100);
    if (b.tagName === 'H4' && !b.classList.contains('an')) h += `<i class="pwmt" style="top:${top}%"></i>`;
    else if (CX_BLOCK[b.tagName] && CX_BLOCK[b.tagName] < 4) h += `<i class="pwmh" style="top:${top}%"></i>`;
    else if (b.querySelector('.hl')) h += `<i class="pwmhl" style="top:${top}%;height:${ht}%"></i>`;
  }
  m.innerHTML = h + '<b class="pwmv"></b>'; mapView();
}
function mapView() {
  const v = $('#pwMap .pwmv'), cv = $('#cxCanvas'); if (!v || !cv || !cv.scrollHeight) return;
  v.style.top = (cv.scrollTop / cv.scrollHeight * 100) + '%'; v.style.height = Math.min(100, cv.clientHeight / cv.scrollHeight * 100) + '%';
}
const crumbOn = () => S.settings.cutCrumbs !== false, mapOn = () => S.settings.cutHmap !== false;
function decorate() {
  const v = $('#v-cut'); if (!v || !cxEd()) return;
  // side pane: the card finder under the link box
  const fetch = $('.cxfetch', v);
  if (fetch && !$('#pwFind', v)) {
    fetch.insertAdjacentHTML('afterend', `<div class="pwfind" id="pwFind"><input id="pwQ" class="cxurl" type="search" placeholder="Find a card in your folder" value="${esc(PW.q)}" autocomplete="off" spellcheck="false" aria-label="Find a card in your folder or Quick Cards">${folders().length ? '' : `<button class="link pwconn" data-pwfolders>Connect a folder</button>`}<div id="pwRes" class="pwres"></div></div>`);
    paintFinder();
  }
  const cv = $('#cxCanvas', v);
  if (cv && crumbOn() && !$('#pwCrumb', v)) { cv.insertAdjacentHTML('afterbegin', `<nav id="pwCrumb" class="pwcrumb" aria-label="Where you are in the doc"></nav>`); crumbs(); }
  if (cv && mapOn() && !$('#pwMap', v)) { cv.insertAdjacentHTML('afterend', `<div id="pwMap" class="pwmap" title="Where the highlighting is. Click to go there." role="button" aria-label="Highlight map"></div>`); cv.addEventListener('scroll', mapView, { passive: true }); setTimeout(hmap, 50); }
  v.classList.toggle('pwcr', crumbOn() && !!$('#pwCrumb', v));
  // menus: Card gets Quick Cards, fixers and → Flow; Doc gets the two view toggles
  const menus = $$('.cxmenus .cxmenu', v), byName = n => menus.find(d => $('summary', d)?.textContent === n);
  const card = byName('Card'), doc = byName('Doc'), it = (a, l) => `<button role="menuitem" data-pw="${a}"><span>${l}</span></button>`;
  if (card && !$('[data-pw]', card)) $('.cxmenuin', card).insertAdjacentHTML('beforeend', '<hr>' + it('quick', 'Save as a Quick Card') + it('fix', 'Fix this card’s text: broken hyphens, spaces, empty lines') + it('fixall', 'Fix every card’s text in the doc') + it('flow', 'Put this card’s tag on Flow'));
  if (doc && !$('[data-pw]', doc)) ($('.cxm-file', doc) || $('.cxmenuin', doc)).insertAdjacentHTML('beforeend', it('import', 'Import Verbatim or CardMirror files…')), ($('.cxm-view', doc) || $('.cxmenuin', doc)).insertAdjacentHTML('beforeend', it('crumbs', (crumbOn() ? '✓ ' : '') + 'Breadcrumb bar: Pocket › Hat › Block › Tag') + it('hmap', (mapOn() ? '✓ ' : '') + 'Highlight map down the side'));
}
if (typeof renderCut === 'function') { const rc = renderCut; window.renderCut = renderCut = function () { const out = rc.apply(this, arguments); try { decorate(); } catch (e) { console.error(e); } return out; }; RENDERERS.cut = renderCut; }
if (typeof cxStat === 'function') { const cs = cxStat; window.cxStat = cxStat = function () { const out = cs.apply(this, arguments); clearTimeout(PW.mt); PW.mt = setTimeout(() => { if (mapOn()) hmap(); }, 300); return out; }; }
if (typeof cxBar === 'function') { const cb = cxBar; window.cxBar = cxBar = function () { const out = cb.apply(this, arguments); const bar = $('#cxBar'); if (bar && !S.settings.cutBarHide && cxCardHere() && !$('[data-pw="flow"]', bar)) $('[data-cx="note"]', bar)?.insertAdjacentHTML('beforebegin', `<button class="btn" data-pw="flow" title="Put this card’s tag in the box you’re on in Flow">→ Flow</button>`); return out; }; }
// Word files dropped on Docs (from Verbatim, CardMirror, Finder or Explorer) open as docs, formatting kept.
const fileDrag = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files') && ui.view === 'cut' && cxEd();
document.addEventListener('dragover', e => { if (fileDrag(e)) { e.preventDefault(); $('#v-cut')?.classList.add('pwdrop'); } });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('#v-cut')?.classList.remove('pwdrop'); });
document.addEventListener('drop', e => {
  $('#v-cut')?.classList.remove('pwdrop'); if (!fileDrag(e)) return;
  const files = [...e.dataTransfer.files].filter(f => /\.(docx|pdf|txt|md|html?)$/i.test(f.name)); if (!files.length) return;
  e.preventDefault(); files.slice(0, 40).forEach(cxOpenFile);
});
document.addEventListener('selectionchange', () => { if (crumbOn() && $('#pwCrumb')) { cancelAnimationFrame(PW.cr); PW.cr = requestAnimationFrame(crumbs); } });

/* ---------- clicks ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-pw],[data-pwins],[data-pwtag],[data-pwftag],[data-pwqdel],[data-pwcb],[data-pwfolders],[data-pwlib],#pwMap'); if (!t) return;
  const d = t.dataset;
  t.closest('details')?.removeAttribute('open');
  if (d.pwfolders !== undefined) return renderFolders();
  if (d.pwlib !== undefined) return go('library');
  if (d.pwins !== undefined) return insertCard(PW.res[+d.pwins]);
  if (d.pwtag !== undefined) return pwFlowTag(PW.res[+d.pwtag]);
  if (d.pwftag !== undefined) { pwFlowTag(PW.fres[+d.pwftag]); return closeDrawer(); }
  if (d.pwqdel !== undefined) { S.quickCards = quick().filter(k => k.id !== d.pwqdel); save(); toast('Quick Card deleted'); return paintFinder(); }
  if (d.pwcb !== undefined) { const b = PW.crumb && PW.crumb[+d.pwcb]; if (b && b.isConnected) { b.scrollIntoView({ block: 'start', behavior: 'smooth' }); const r = document.createRange(); r.selectNodeContents(b); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } return; }
  if (t.id === 'pwMap') { const cv = $('#cxCanvas'), r = t.getBoundingClientRect(); if (cv) cv.scrollTo({ top: (e.clientY - r.top) / r.height * cv.scrollHeight - cv.clientHeight / 2, behavior: 'smooth' }); return; }
  const a = d.pw;
  if (a === 'import') { const i = $('#cxFileIn'); if (i) { i.accept = '.docx'; i.click(); setTimeout(() => { i.accept = '.docx,.pdf,.txt,.md,.html,.htm'; }, 1000); } return; }
  if (a === 'quick') return saveQuick();
  if (a === 'fix') return fixCards(false);
  if (a === 'fixall') return fixCards(true);
  if (a === 'flow') { const c = cxNeedCard(); if (c) pwFlowTag(cxCardOf(c)); return; }
  if (a === 'crumbs' || a === 'hmap') { const k = a === 'crumbs' ? 'cutCrumbs' : 'cutHmap'; S.settings[k] = S.settings[k] === false; save(); $('#pwCrumb')?.remove(); $('#pwMap')?.remove(); $$('#v-cut [data-pw]').forEach(b => b.remove()); return decorate(); }
});

/* ---------- Card library (experimental): browse every folder card by side, kind, year, author and argument ---------- */
VIEWS.push('library');
const FACETS = [['side', 'Side', { aff: 'Aff', neg: 'Neg', unsure: 'Not sure' }], ['kind', 'Kind'], ['year', 'Year'], ['author', 'Author'], ['arg', 'Argument']];
function renderLibrary() {
  const v = $('#v-library'); if (!v) return; const L = PW.lib;
  v.innerHTML = `<header class="vh"><div><div class="lbl">Research · experimental</div><h1>Card library</h1></div></header>
    <p class="note pwlibnote">Every card in your folder, sorted by side, kind of argument, year, author and argument, worked out from its file name, headings and cite. It’s experimental: sorting is a best guess, so a card can land in the wrong pile.</p>
    <div class="fsbar"><input id="pwLQ" class="fsq" type="search" placeholder="Narrow by words in the tag, cite or argument" value="${esc(L.q)}" autocomplete="off" spellcheck="false" aria-label="Narrow the library"></div>
    <div class="pwlib"><aside class="pwfacets" id="pwFacets" aria-label="Sort by"></aside><div class="pwlist fsres" id="pwList"></div></div>`;
  libLoad();
}
async function libLoad() {
  const L = PW.lib, n = L.n = (L.n || 0) + 1;
  if (!folders().length) { $('#pwFacets').innerHTML = ''; $('#pwList').innerHTML = `<div class="fsempty"><span class="emptyic">${ic('book')}</span><b>Connect your folder</b><p>The library shows the cards in your connected folder.</p><div class="actions"><button class="btn solid" data-pwfolders>Connect a folder…</button></div></div>`; return; }
  let r; try { r = await api('GET', './api/search/library?' + new URLSearchParams({ ...L.f, q: L.q, page: L.page })); } catch (e) { $('#pwList').innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  if (n !== L.n || !$('#pwList')) return; L.data = r;
  const kindName = k => typeof fposName === 'function' ? fposName(k) : k;
  $('#pwFacets').innerHTML = FACETS.map(([k, name, names]) => {
    const list = (r.facets[k] || []); if (!list.length && !L.f[k]) return '';
    const lab = x => k === 'kind' ? kindName(x) : names && names[x] || x;
    return `<section><div class="lbl h">${name}${L.f[k] ? ` <button class="link" data-pwlf="${k}" data-v="">clear</button>` : ''}</div><div class="pwchips">${list.map(([x, c]) => `<button class="chip ${L.f[k] === x ? 'on' : ''}" data-pwlf="${k}" data-v="${esc(x)}">${esc(lab(x))} <span class="lbl">${c.toLocaleString()}</span></button>`).join('')}</div></section>`;
  }).join('');
  const pages = Math.ceil(r.total / 60);
  $('#pwList').innerHTML = `<div class="lbl rescount">${r.total.toLocaleString()} card${r.total === 1 ? '' : 's'}${pages > 1 ? ` · page ${r.page + 1} of ${pages}` : ''}</div>`
    + r.results.map((c, i) => libRow(c, i)).join('')
    + (pages > 1 ? `<div class="actions">${r.page ? '<button class="btn" data-pwlp="-1">Previous</button>' : ''}${r.page + 1 < pages ? '<button class="btn" data-pwlp="1">Next</button>' : ''}</div>` : '');
}
function libRow(c, i) {
  const key = c.file + '#' + c.ci, o = PW.lib.open[key];
  return `<div class="fsr card ${o ? 'open' : ''}"><div class="fshead" role="button" tabindex="0" data-pwlo="${i}" aria-expanded="${!!o}">
    <span class="tag pos ${c.side === 'aff' ? 'aff' : c.side === 'neg' ? 'neg' : ''}">${c.side === 'aff' ? 'Aff' : c.side === 'neg' ? 'Neg' : '—'}</span>
    <div class="fsmain"><div class="ctag">${esc(c.tag || '(no tag)')}</div><div class="ccite">${esc(String(c.cite || '').slice(0, 170))}</div>
    <div class="fscrumb">${esc([String(c.name).replace(/\.\w+$/, ''), c.block || c.hat, c.year].filter(Boolean).join(' · '))}</div></div></div>
    ${o ? `<div class="fsbody">${o === 1 ? 'Loading…' : o.error ? esc(o.error) : cardBox(o)}${o.runs ? `<div class="actions"><button class="btn solid" data-pwlc="${i}">Copy card</button>${pageOn('cut') ? `<button class="btn" data-pwld="${i}">Add to Docs</button>` : ''}<button class="btn" data-pwlt="${i}">→ Flow</button></div>` : ''}</div>`
      : `<div class="fsquick">${pageOn('cut') ? `<button class="btn solid" data-pwld="${i}">→ Send to doc</button>` : ''}<button class="btn" data-pwlt="${i}">→ Flow</button></div>`}</div>`;
}
document.addEventListener('input', e => { if (e.target.id === 'pwLQ') { PW.lib.q = e.target.value; PW.lib.page = 0; clearTimeout(PW.lt); PW.lt = setTimeout(libLoad, 220); } });
document.addEventListener('keydown', e => { const r = e.target.closest && e.target.closest('[data-pwlo]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); r.click(); } });
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-pwlf],[data-pwlp],[data-pwlo],[data-pwlc],[data-pwld],[data-pwlt]'); if (!t || !$('#v-library')?.contains(t)) return;
  const L = PW.lib, d = t.dataset, item = i => L.data && L.data.results[+i];
  const card = async c => { const k = c.file + '#' + c.ci; if (!L.open[k] || L.open[k] === 1 || L.open[k].error) L.open[k] = await fullCard(c).catch(err => ({ error: err.message })); return L.open[k]; };
  if (d.pwlf !== undefined) { L.f[d.pwlf] = L.f[d.pwlf] === d.v ? '' : d.v; L.page = 0; return libLoad(); }
  if (d.pwlp !== undefined) { L.page = Math.max(0, L.page + +d.pwlp); $('#v-library').scrollTop = 0; return libLoad(); }
  if (d.pwlo !== undefined) { const c = item(d.pwlo), k = c.file + '#' + c.ci; if (L.open[k]) { delete L.open[k]; return libLoad(); } L.open[k] = 1; libLoad(); await card(c); return libLoad(); }
  const c = item(d.pwlc ?? d.pwld ?? d.pwlt); if (!c) return;
  if (d.pwlt !== undefined) return pwFlowTag(c);
  const full = await card(c); if (!full || full.error) return toast((full && full.error) || 'Couldn’t load that card');
  if (d.pwld !== undefined) { const sd = typeof clSendDoc === 'function' ? clSendDoc() : null; return cutAddCards([full], sd && sd.id); }
  if (await copyCard(full)) toast('Card copied. Paste it into your speech doc.');
});
RENDERERS.library = renderLibrary;
// The library has no page key: it sits at the end of the key order, so the other pages keep theirs.
const lb = $('.nav .v[data-view="library"]'); if (lb) { lb.dataset.ord = 99; if (typeof applyPages === 'function') applyPages(); }
})();
