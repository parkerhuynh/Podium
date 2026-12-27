/* ---------------- Docs: a Verbatim-style evidence editor, with no AI ---------------- */
// Its own page (sidebar → Round → Docs; Settings → Pages turns it off). Each cut file is a document of
// Pockets, Hats, Blocks and cards (a tag, its cite, the card text), edited in place with the keys debaters already
// know (the team formatting guide's keys, below).
// It works with the rest of Podium: Card search and Files add cards to it, Flow's ~ can send to its speech doc,
// "Flow it" puts the doc's tags on the flow, cards go to Notes, Word files and CardMirror, and the whole doc downloads
// as a Word file. Plain code on this computer: it uses none of your Claude plan.
VIEWS.push('cut');
const cx = ui.cx = ui.cx || { undo: [], redo: [], lastSnap: 0, plain: false, busy: false, files: null, docId: '', outlineT: 0 };
const cutOn = () => (S.settings || {}).cutter !== false;
const cutDocs = () => (S.cutDocs = Array.isArray(S.cutDocs) ? S.cutDocs : []);
// The doc can also sit beside the Flow (split.js): then it's "live" while Flow is the page, and its keys work
// while the cursor is in it. cxShown: the editor on screen holds the doc; cutHere: the keys belong to it.
const cxSide = () => ui.view === 'flow' && !!$('#v-cut.side') && $('#v-cut').offsetWidth > 0;
const cxLive = () => ui.view === 'cut' || cxSide();
const cxShown = () => cxLive() && !!$('#cxEd');
const cutHere = () => !!$('#cxEd') && (ui.view === 'cut' || (cxSide() && $('#v-cut').contains(document.activeElement)));
const CX_BLOCK = { H1: 1, H2: 2, H3: 3, H4: 4, H5: 5 };
const CX_NAMES = { 1: 'Pocket', 2: 'Hat', 3: 'Block', 4: 'Tag', 5: 'Undertag' };
// The keys follow the team formatting guide: F1 cite, F2 paste, F3 condense, F4 Block, F5 Hat, F6 Pocket, F7 Tag,
// F8 highlight, F9 underline, F10 emphasis, F12 clear; ⌘/Ctrl+F8 undertag, +] analytic, +/ shrink, +\ create reference.
const CX_MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const cxKeyLabel = k => (CX_MAC ? '⌘' : 'Ctrl+') + k;
// The guide's text macros are on Ctrl (on a Mac too, so ⌘ keeps its usual jobs). On Windows, Ctrl+R reloads and
// Ctrl+A selects all, so those two add Shift there.
const cxMacroKey = L => 'Ctrl+' + (!CX_MAC && (L === 'R' || L === 'A') ? '⇧' : '') + L;
// inline flags, as on cards elsewhere in Podium: 1 underline, 2 bold (with underline: emphasis), 4 highlight; and here 8 cite, 16 shrunk, 32 old read (gray, after a rehighlight)
// 64 strikethrough, 128 superscript, 256 subscript, 4096 commented text; bits 512–2048 hold a font color (1–7 in CX_FC)
const CX_CLS = [[1, 'u'], [2, 'b'], [4, 'hl'], [8, 'ct'], [16, 'sm'], [32, 'og'], [64, 'xst'], [128, 'xsp'], [256, 'xsb'], [4096, 'cmk']];
const CX_FC = [null, ['Red', 'C00000'], ['Blue', '0070C0'], ['Green', '00B050'], ['Orange', 'ED7D31'], ['Purple', '7030A0'], ['Gray', '7F7F7F'], ['Teal', '008080']];
const CX_FCM = 7 << 9; // the font color bits
const cxCls = f => CX_CLS.filter(([b]) => f & b).map(([, c]) => c).concat((f & CX_FCM) ? ['fc' + ((f >> 9) & 7)] : []).join(' ');

/* --- the doc --- */
function cutCur() {
  let d = cutDocs().find(x => x.id === S.cutDocId);
  if (!d) {
    d = cutDocs()[0];
    if (!d) { d = { id: uid(), name: 'My cards', html: cutMigrate(), created: Date.now(), updated: Date.now() }; cutDocs().push(d); save(); }
    S.cutDocId = d.id;
  }
  return d;
}
// The card someone was cutting on the old one-card cutter comes along as the first card of their first doc.
function cutMigrate() {
  const o = S.cut; if (!o || !Array.isArray(o.paras) || !o.paras.length) return '';
  const runs = [];
  o.paras.forEach((p, i) => { if (i) runs.push([0, '\n']); let k = 0; while (k < p.t.length) { let j = k; while (j < p.t.length && p.f[j] === p.f[k]) j++; runs.push([+p.f[k], p.t.slice(k, j)]); k = j; } });
  const c = o.cite || {};
  delete S.cut;
  return cxCardHTML({ tag: o.tag || '', citeRuns: [[2, c.bold || ''], [0, c.rest || '']].filter(r => r[1]), runs });
}
const cxEd = () => $('#cxEd');
const cxCite = () => (S.settings || {}).cutInitials || '';
function cxStore() {
  const ed = cxEd(), d = cutCur(); if (!ed || cx.docId !== d.id) return;
  d.html = ed.innerHTML.replace(/<span class="rdmark"[^>]*><\/span>/g, ''); d.updated = Date.now(); save();
  const sv = $('#cxSaved'); if (sv) { sv.textContent = 'Saving…'; clearTimeout(cx.savedT); cx.savedT = setTimeout(() => { if ($('#cxSaved')) $('#cxSaved').textContent = 'Saved on this computer'; }, 700); }
  clearTimeout(cx.outlineT); cx.outlineT = setTimeout(cxOutline, 300);
}

/* --- runs: a paragraph as [[flags, text]] and back --- */
function cxNodeFlags(node, block) {
  let f = 0;
  for (let el = node.parentElement; el && el !== block; el = el.parentElement) {
    if (el.dataset && el.dataset.set != null) return +el.dataset.set | f;
    const cl = el.classList;
    if (cl) { for (const [b, c] of CX_CLS) if (cl.contains(c)) f |= b; for (let k = 1; k < 8; k++) if (cl.contains('fc' + k) && !(f & CX_FCM)) f |= k << 9; }
    const t = el.tagName, st = el.getAttribute && el.getAttribute('style') || '';
    if (t === 'S' || t === 'STRIKE' || t === 'DEL' || /line-through/i.test(st)) f |= 64;
    if (t === 'SUP' || /vertical-align\s*:\s*super/i.test(st)) f |= 128;
    if (t === 'SUB' || /vertical-align\s*:\s*sub/i.test(st)) f |= 256;
    if (t === 'B' || t === 'STRONG' || /font-weight\s*:\s*(bold|[6-9]00)/i.test(st)) f |= 2;
    if (t === 'U' || t === 'INS' || /text-decoration[^;]*underline/i.test(st)) f |= 1;
    if (t === 'MARK' || /background(-color)?\s*:\s*(?!transparent|none|initial|inherit|#fff\b|#ffffff|white|rgba?\(\s*255\s*,\s*255\s*,\s*255)/i.test(st)) f |= 4;
  }
  return f;
}
function cxRuns(block) {
  const runs = [], heading = !!CX_BLOCK[block.tagName];
  const tw = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let n; while ((n = tw.nextNode())) {
    const t = n.nodeValue.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f​]/g, ''); if (!t) continue;
    const f = heading ? 0 : cxNodeFlags(n, block), last = runs[runs.length - 1];
    if (last && last[0] === f) last[1] += t; else runs.push([f, t]);
  }
  return runs;
}
const cxRunsHTML = runs => runs.map(([f, t]) => f ? `<span class="${cxCls(f)}">${esc(t)}</span>` : esc(t)).join('') || '<br>';
function cxSetRuns(block, runs) {
  const m = []; for (const r of runs) { if (!r[1]) continue; const l = m[m.length - 1]; if (l && l[0] === r[0]) l[1] += r[1]; else m.push([r[0], r[1]]); }
  block.innerHTML = cxRunsHTML(m);
}
function cxNorm(block) { cxSetRuns(block, cxRuns(block)); }
// Every top-level child a heading or a paragraph, and each one's formatting in Podium's own classes.
function cxNormAll() {
  const ed = cxEd(); if (!ed) return;
  for (const n of [...ed.childNodes]) {
    if (n.nodeType === 3) { if (n.nodeValue.trim()) { const p = document.createElement('p'); n.replaceWith(p); p.appendChild(n); } else n.remove(); continue; }
    if (n.nodeType !== 1) { n.remove(); continue; }
    if (cxKeep(n)) continue;
    if (!CX_BLOCK[n.tagName] && n.tagName !== 'P') {
      if (n.tagName === 'BR') { n.remove(); continue; }
      const p = document.createElement(n.tagName === 'H6' ? 'h5' : 'p'); p.innerHTML = n.innerHTML; n.replaceWith(p);
    }
  }
  for (const b of ed.children) { if (cxKeep(b)) continue; if (b.querySelector('p,div,h1,h2,h3,h4,h5,h6,li')) { b.innerHTML = esc(b.textContent); } cxNorm(b); }
  if (!ed.children.length) ed.innerHTML = '<p><br></p>';
}

// a table or a picture: kept whole, not turned into a paragraph
function cxKeep(n) { return n.tagName === 'TABLE' || (n.tagName === 'DIV' && n.classList.contains('cximg')); }

/* --- where the selection is, as [block, character] so it survives rebuilding the HTML --- */
const cxBlockOf = node => { const ed = cxEd(); let el = node && (node.nodeType === 3 ? node.parentElement : node); while (el && el.parentElement !== ed) el = el.parentElement; return el && el.parentElement === ed ? el : null; };
function cxOff(node, off) {
  const b = cxBlockOf(node); if (!b) return null;
  const r = document.createRange(); r.setStart(b, 0);
  try { r.setEnd(node, off); } catch { return [[...cxEd().children].indexOf(b), 0]; }
  return [[...cxEd().children].indexOf(b), r.toString().length];
}
function cxPoint(bi, ci) {
  const b = cxEd().children[Math.max(0, Math.min(bi, cxEd().children.length - 1))]; if (!b) return null;
  const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n, last = null;
  while ((n = tw.nextNode())) { if (ci <= n.nodeValue.length) return [n, ci]; ci -= n.nodeValue.length; last = n; }
  return last ? [last, last.nodeValue.length] : [b, 0];
}
function cxGetSel() {
  const s = getSelection(), ed = cxEd(); if (!ed || !s.rangeCount) return null;
  const r = s.getRangeAt(0); if (!ed.contains(r.startContainer) || !ed.contains(r.endContainer)) return null;
  const a = cxOff(r.startContainer, r.startOffset), b = cxOff(r.endContainer, r.endOffset);
  return a && b ? { a, b } : null;
}
function cxSetSel(sel) {
  if (!sel) return;
  const a = cxPoint(...sel.a), b = cxPoint(...sel.b); if (!a || !b) return;
  const r = document.createRange(); r.setStart(...a); r.setEnd(...b);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}

/* --- undo: snapshots of the doc, since the keys below rebuild its HTML --- */
function cxSnap(force) {
  const ed = cxEd(); if (!ed) return;
  const now = Date.now(); if (!force && now - cx.lastSnap < 900) return;
  cx.lastSnap = now; cx.undo.push({ html: ed.innerHTML, sel: cxGetSel() }); if (cx.undo.length > 120) cx.undo.shift(); cx.redo = [];
}
function cxUndo(redo) {
  const ed = cxEd(), from = redo ? cx.redo : cx.undo, to = redo ? cx.undo : cx.redo; if (!ed || !from.length) return;
  to.push({ html: ed.innerHTML, sel: cxGetSel() });
  const s = from.pop(); ed.innerHTML = s.html; cx.lastSnap = 0; cxSetSel(s.sel); cxStore();
}
// do something that rebuilds the HTML: snapshot first, keep the selection, save after
function cxDo(fn) {
  const ed = cxEd(); if (!ed) return;
  cxSnap(true); const sel = cxGetSel(); const out = fn(sel); cx.lastSnap = 0;
  if (out !== false) cxSetSel(out && out.a ? out : sel);
  cxStore(); cxStat(); cxOutline();
}

/* --- formatting the selection: F8–F12 and shrink --- */
function cxWordSel(sel) { // nothing selected: the word at the cursor
  const b = cxEd().children[sel.a[0]], t = b ? b.textContent : ''; let s = sel.a[1], e = sel.a[1];
  while (s > 0 && /\S/.test(t[s - 1])) s--; while (e < t.length && /\S/.test(t[e])) e++;
  return s < e ? { a: [sel.a[0], s], b: [sel.a[0], e] } : null;
}
// The highlighter, on or off (like Word's): with nothing selected, the highlight button turns it on, and then every bit of text
// you select gets highlighted until you click the button again or press Esc.
function cxPen(on) {
  cx.pen = !!on; $('#v-cut .cxhlbtn')?.classList.toggle('on', cx.pen); $('#v-cut .cxhlbtn')?.setAttribute('aria-pressed', String(cx.pen));
  cxEd()?.classList.toggle('pen', cx.pen);
  toast(cx.pen ? 'Highlighter on: select text to highlight it. Click the highlight button again (or Esc) to stop.' : 'Highlighter off', cx.pen ? 4000 : 1500);
}
document.addEventListener('mouseup', () => { if (!cx.pen || ui.view !== 'cut') return; setTimeout(() => { const s = getSelection(); if (s && !s.isCollapsed && cxEd()?.contains(s.anchorNode)) cxMark('h'); }); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && cx.pen && ui.view === 'cut') cxPen(false); });
function cxMark(op) {
  cxDo(sel => {
    if (!sel) { if (op === 'h') cxPen(!cx.pen); else toast('Click in the doc first'); return false; }
    const collapsed = sel.a[0] === sel.b[0] && sel.a[1] === sel.b[1];
    if (collapsed && op === 'c') { // the guide's cite: author and year, up to the bracket
      const blk = cxEd().children[sel.a[0]], tx = blk ? blk.textContent : '';
      const m = blk && blk.tagName === 'P' && tx.match(/^\s*([^\[\n]*?[’'‘]\s?(\d{2}|ND)\b|[^\[\n]+?)\s*(\[|$)/);
      if (m && m[1].trim()) { const st = tx.indexOf(m[1]); sel = { a: [sel.a[0], st], b: [sel.a[0], st + m[1].length] }; }
      else { sel = cxWordSel(sel); if (!sel) return false; }
    } else if (collapsed && op === 'uncm') { const blk = cxEd().children[sel.a[0]]; sel = { a: [sel.a[0], 0], b: [sel.a[0], blk ? blk.textContent.length : 0] }; }
    else if (collapsed) { if (op === 'h') { cxPen(!cx.pen); return false; } sel = cxWordSel(sel); if (!sel) return false; }
    const blocks = [...cxEd().children], spans = [];
    for (let i = sel.a[0]; i <= sel.b[0]; i++) if (blocks[i] && blocks[i].tagName === 'P') spans.push([i, i === sel.a[0] ? sel.a[1] : 0, i === sel.b[0] ? sel.b[1] : Infinity]);
    if (!spans.length) { toast('That works on card text, not headings'); return false; }
    // look at what's there now, to toggle
    const fl = [];
    for (const [i, s, e] of spans) { let k = 0; for (const [f, t] of cxRuns(blocks[i])) { for (const ch of t) { if (k >= s && k < e && /\S/.test(ch)) fl.push(f); k++; } } }
    const all = test => fl.length && fl.every(test);
    const fc = /^fc\d$/.test(op) ? +op[2] : -1;
    const fn = op === 'x' ? (all(f => !(f & ~4096 & ~4)) ? f => f & 4096 : f => f & (4 | 4096))
      : op === 'st' ? (all(f => f & 64) ? f => f & ~64 : f => f | 64)
      : op === 'sp' ? (all(f => f & 128) ? f => f & ~128 : f => (f | 128) & ~256)
      : op === 'sb' ? (all(f => f & 256) ? f => f & ~256 : f => (f | 256) & ~128)
      : op === 'cm' ? f => f | 4096
      : op === 'uncm' ? f => f & ~4096
      : fc >= 0 ? f => (f & ~CX_FCM) | (fc << 9)
      : op === 'u' ? (all(f => f & 1 && !(f & 2)) ? f => f & ~1 : f => (f | 1) & ~2 & ~16)
      : op === 'e' ? (all(f => (f & 3) === 3) ? f => f & ~2 : f => (f | 3) & ~16)
      : op === 'b' ? (all(f => f & 2) ? f => f & ~2 : f => f | 2)
      : op === 'c' ? (all(f => f & 8) ? f => f & ~8 : f => (f | 8) & ~16)
      : (all(f => f & 4) ? f => f & ~4 : f => f | 4);
    for (const [i, s, e] of spans) {
      const out = []; let k = 0;
      for (const [f, t] of cxRuns(blocks[i])) for (const ch of t) { out.push([k >= s && k < e ? fn(f) : f, ch]); k++; }
      cxSetRuns(blocks[i], out);
    }
    return sel;
  });
}
// Lists: a paragraph's class (lo 1. 2. 3., la a) b) c), lu •); the numbers come from CSS counters and are written into Word
function cxList(kind) {
  cxDo(sel => {
    if (!sel) { toast('Click in the doc first'); return false; }
    const blocks = [...cxEd().children].slice(sel.a[0], sel.b[0] + 1).filter(b => b.tagName === 'P');
    if (!blocks.length) { toast('Lists work on paragraphs, not headings'); return false; }
    const on = blocks.every(b => b.classList.contains(kind));
    for (const b of blocks) { b.classList.remove('lo', 'la', 'lu'); if (!on) b.classList.add(kind); }
    return sel;
  });
}
// Tables: a block of their own, after the paragraph the cursor is in
function cxTable(r, c) {
  const b = cxCaretBlock() || cxEd().lastElementChild; if (!b) return;
  cxSnap(true);
  const t = document.createElement('table'); t.className = 'cxtbl';
  t.innerHTML = '<tbody>' + Array.from({ length: r }, () => '<tr>' + '<td><br></td>'.repeat(c) + '</tr>').join('') + '</tbody>';
  b.after(t); if (!t.nextElementSibling) t.after(Object.assign(document.createElement('p'), { innerHTML: '<br>' }));
  const td = t.querySelector('td'), rg = document.createRange(); rg.setStart(td, 0); rg.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
  cxStore(); cxStat();
}
function cxTableEdit(op) {
  const s = getSelection(), n = s.rangeCount && s.getRangeAt(0).startContainer, td = n && (n.nodeType === 3 ? n.parentElement : n).closest('td'), t = td && td.closest('table.cxtbl');
  if (!t) return toast('Click in a table first');
  cxSnap(true);
  const tr = td.parentElement, ci = td.cellIndex;
  if (op === 'del') t.remove();
  else if (op === 'row') tr.after(Object.assign(tr.cloneNode(false), { innerHTML: '<td><br></td>'.repeat(tr.cells.length) }));
  else if (op === 'col') for (const r of t.rows) r.cells[Math.min(ci, r.cells.length - 1)].after(Object.assign(document.createElement('td'), { innerHTML: '<br>' }));
  else if (op === 'delrow') { tr.remove(); if (!t.rows.length) t.remove(); }
  else if (op === 'delcol') { for (const r of t.rows) r.cells[ci]?.remove(); if (!t.rows[0] || !t.rows[0].cells.length) t.remove(); }
  cxStore(); cxStat();
}
// Pictures: shrunk to at most 1000 px wide so the doc stays small, kept as a data URL
function cxPicture(file) {
  if (!file || !/^image\//.test(file.type)) return;
  if (file.size > 15e6) return toast('That picture is too big (15 MB at most)');
  const at = cxCaretBlock() || cxEd().lastElementChild, fr = new FileReader();
  fr.onload = () => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1000 / im.width), w = Math.round(im.width * k), h = Math.round(im.height * k), cv = document.createElement('canvas');
      cv.width = w; cv.height = h; const g = cv.getContext('2d');
      const png = file.type === 'image/png' || file.type === 'image/gif';
      if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
      g.drawImage(im, 0, 0, w, h);
      const url = cv.toDataURL(png ? 'image/png' : 'image/jpeg', 0.85);
      cxSnap(true);
      const box = document.createElement('div'); box.className = 'cximg'; box.contentEditable = 'false';
      box.innerHTML = `<img src="${url}" alt="${esc(file.name)}" data-w="${w}" data-h="${h}">`;
      (at || cxEd()).after(box); if (!box.nextElementSibling) box.after(Object.assign(document.createElement('p'), { innerHTML: '<br>' }));
      cxStore(); cxStat(); toast('Picture added');
    };
    im.onerror = () => toast('Couldn’t read that picture');
    im.src = fr.result;
  };
  fr.readAsDataURL(file);
}
// Comments: the words you select get a dotted mark, and the paragraph keeps the note (data-cm), shown under it and saved as a Word comment
function cxComment() {
  const sel = cxGetSel(); if (!sel) return toast('Click in the doc first');
  const b = cxEd().children[sel.a[0]]; if (!b || cxKeep(b)) return toast('Click in a paragraph or heading first');
  const collapsed = sel.a[0] === sel.b[0] && sel.a[1] === sel.b[1], old = b.dataset.cm || '';
  openDrawer(`<div class="lbl">Docs</div><h2>${old ? 'Comment' : 'Add a comment'}</h2>
    <label><span class="lbl">On: ${esc((collapsed ? b.textContent : getSelection().toString()).trim().slice(0, 80) || 'this paragraph')}</span><textarea id="cxCmT" rows="5" placeholder="Your comment">${esc(old)}</textarea></label>
    <div class="actions">${old ? '<button class="btn danger" id="cxCmDel">Delete comment</button>' : ''}<button class="btn solid" id="cxCmOk">Save</button></div>`, 'cxcomment');
  const ta = $('#cxCmT'); ta.focus(); ta.selectionStart = ta.value.length;
  $('#cxCmOk').onclick = () => {
    const v = ta.value.trim(); closeDrawer(); cxSetSel(sel);
    if (!v) return;
    cxDo(() => { b.dataset.cm = v; return sel; });
    if (b.tagName === 'P' && !collapsed) cxMark('cm');
  };
  if (old) $('#cxCmDel').onclick = () => { closeDrawer(); cxSetSel({ a: [sel.a[0], 0], b: [sel.a[0], 0] }); cxDo(() => { delete b.dataset.cm; return sel; }); if (b.tagName === 'P') { cxSetSel({ a: [sel.a[0], 0], b: [sel.a[0], 0] }); cxMark('uncm'); } };
}
// The blocks a heading heads: itself and everything after it up to the next heading at its level or above
function cxSection(i) {
  const kids = [...cxEd().children], h = kids[i], lv = h && CX_BLOCK[h.tagName]; if (!lv) return [];
  const out = [h]; for (let k = i + 1; k < kids.length; k++) { const l = CX_BLOCK[kids[k].tagName]; if (l && l <= Math.min(lv, 4)) break; out.push(kids[k]); }
  return out;
}
document.addEventListener('dragstart', e => {
  const r = e.target.closest && e.target.closest('.cxolrow[data-cxsec]'); if (!r || !cxEd()) return;
  cx.drag = +r.dataset.cxsec; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.textContent);
});
document.addEventListener('dragover', e => {
  if (cx.drag == null) return; const r = e.target.closest && e.target.closest('.cxolrow[data-cxsec], #cxOl'); if (!r) return;
  e.preventDefault(); $$('.cxolrow.dropb').forEach(x => x.classList.remove('dropb')); if (r.classList.contains('cxolrow')) r.classList.add('dropb');
});
document.addEventListener('dragend', () => { cx.drag = null; $$('.cxolrow.dropb').forEach(x => x.classList.remove('dropb')); });
document.addEventListener('drop', e => {
  if (cx.drag == null) return; const r = e.target.closest && e.target.closest('.cxolrow[data-cxsec], #cxOl'); if (!r) return;
  e.preventDefault(); const from = cx.drag; cx.drag = null; $$('.cxolrow.dropb').forEach(x => x.classList.remove('dropb'));
  const sec = cxSection(from), kids = [...cxEd().children], to = r.dataset.cxsec != null ? kids[+r.dataset.cxsec] : null;
  if (!sec.length || (to && sec.includes(to))) return;
  cxDo(() => { if (to) for (const b of sec) to.before(b); else for (const b of sec) cxEd().appendChild(b); return false; });
  toast('Moved “' + sec[0].textContent.trim().slice(0, 40) + '”');
});
// Headings: copy, cut, paste or delete a whole section (right-click a row, or ⌘C / ⌘X / ⌘V on a picked row).
// The copy also goes on the clipboard as formatted text, so it pastes into Word or another doc too.
function cxSecOp(op, i) {
  const ed = cxEd(); if (!ed) return; const sec = cxSection(i), name = sec[0] ? sec[0].textContent.trim().slice(0, 40) : '';
  if (op === 'copy' || op === 'cut') {
    if (!sec.length) return; const html = sec.map(b => b.outerHTML).join(''), text = sec.map(b => b.textContent).join('\n');
    cx.secClip = html;
    try { navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]).catch(() => { }); } catch { }
    if (op === 'copy') return toast('Copied “' + name + '”');
  }
  if (op === 'cut' || op === 'del') { if (!sec.length) return; cxDo(() => { sec.forEach(b => b.remove()); return false; }); cx.olSel = null; ed.focus({ preventScroll: true }); return toast((op === 'cut' ? 'Cut “' : 'Deleted “') + name + '”'); }
  if (op === 'paste') {
    if (!cx.secClip) return toast('Copy or cut a heading or tag first');
    const box = document.createElement('div'); box.innerHTML = cx.secClip; const last = sec[sec.length - 1];
    cxDo(() => { const add = [...box.children]; if (last) last.after(...add); else ed.append(...add); return false; });
    ed.focus({ preventScroll: true }); return toast('Pasted');
  }
}
document.addEventListener('contextmenu', e => {
  const r = e.target.closest && e.target.closest('.cxolrow[data-cxsec]'); if (!r || !cxEd()) return;
  e.preventDefault(); $('#cxOlMenu')?.remove(); const i = r.dataset.cxsec, m = document.createElement('div');
  m.id = 'cxOlMenu'; m.className = 'cxmenuin cxolmenu';
  m.innerHTML = [['copy', 'Copy', 'C'], ['cut', 'Cut', 'X'], ['paste', 'Paste below', 'V'], ['del', 'Delete', '⌫']].map(([k, n, key]) => `<button data-cxsecop="${k}:${i}"${k === 'paste' && !cx.secClip ? ' disabled' : ''}><span>${n}</span><kbd>${k === 'del' ? key : cxKeyLabel(key)}</kbd></button>`).join('');
  document.body.appendChild(m); placeFixed(m, e.clientX, e.clientY);
});
document.addEventListener('mousedown', e => { const m = $('#cxOlMenu'); if (m && !m.contains(e.target)) m.remove(); }, true);
document.addEventListener('keydown', e => {
  const o = document.activeElement; if (!o || !o.matches || !o.matches('.cxoli[data-cxgo]') || cx.olSel == null) return;
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), op = mod && !e.altKey && !e.shiftKey ? { c: 'copy', x: 'cut', v: 'paste' }[k] : (e.key === 'Delete' || e.key === 'Backspace') && !mod ? 'del' : null;
  if (e.key === 'Enter') { const b = cxEd()?.children[cx.olSel]; if (!b) return; e.preventDefault(); const r = document.createRange(); r.selectNodeContents(b); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return cxEd().focus({ preventScroll: true }); }
  if (op) { e.preventDefault(); e.stopImmediatePropagation(); cxSecOp(op, cx.olSel); }
}, true);
// Read time for what you've selected: the highlighted words in it (or every word, if none are), at your speaking speed
document.addEventListener('selectionchange', () => {
  const el = $('#cxStat'), ed = cxEd(); if (!el || !ed) return;
  const s = getSelection(), r = s.rangeCount && s.getRangeAt(0);
  if (!r || r.collapsed || !ed.contains(r.commonAncestorContainer)) { if (cx.selStat) { cx.selStat = false; cxStat(); } return; }
  const box = document.createElement('div'); box.appendChild(r.cloneContents());
  const words = x => (x.match(/\S+/g) || []).length, all = words(box.textContent);
  let read = 0; box.querySelectorAll('.hl').forEach(x => read += words(x.textContent)); box.querySelectorAll('h4').forEach(x => read += words(x.textContent));
  if (!box.querySelector('.hl')) read = all;
  const secs = Math.round(60 * read / (S.settings.cutWpm || 270));
  cx.selStat = true; el.textContent = `Selection: ${all.toLocaleString()} words · ${read.toLocaleString()} read · about ${secs < 60 ? secs + ' s' : Math.floor(secs / 60) + ' min ' + (secs % 60) + ' s'}`;
});
// Read mode marker: click where you are; Space or Enter moves it to the next thing you'll read, Shift goes back
function cxReadMark(step, at) {
  const ed = cxEd(); if (!ed) return;
  const stops = [...ed.children].filter(b => /^H[1-4]$/.test(b.tagName) || (b.tagName === 'P' && b.querySelector('.hl')) || (b.tagName === 'P' && b.previousElementSibling && b.previousElementSibling.tagName === 'H4'));
  const cur = ed.querySelector('.rdmk'); let k = at ? stops.indexOf(at) : stops.indexOf(cur) + (cur ? step : 0);
  if (at && k < 0) k = stops.findIndex(b => b.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_PRECEDING) - 1;
  k = Math.max(0, Math.min(stops.length - 1, k)); if (!stops[k]) return;
  cur?.classList.remove('rdmk'); stops[k].classList.add('rdmk'); stops[k].scrollIntoView({ block: 'center', behavior: 'smooth' });
}
document.addEventListener('click', e => {
  if (!cx.view || !cx.view.read) return; const ed = cxEd(); if (!ed || !ed.contains(e.target)) return;
  let b = e.target; while (b && b.parentElement !== ed) b = b.parentElement; if (b) cxReadMark(0, b);
  const r = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY); if (r && ed.contains(r.startContainer)) cx.readPt = r;
});
// Read mode: Tab drops a "Marked" sign where you stopped reading (the spot you last clicked, moved to the end of that word).
// Only while reading: it's never saved, so leaving Read mode clears every one.
function cxDropMark() {
  const r = cx.readPt, ed = cxEd(); if (!r || !ed || !ed.contains(r.startContainer)) return toast('Click where you stopped reading, then press Tab');
  let n = r.startContainer, o = r.startOffset;
  if (n.nodeType === 3) { const t = n.data; while (o < t.length && /\S/.test(t[o])) o++; n.splitText(o); }
  const m = document.createElement('span'); m.className = 'rdmark'; m.contentEditable = 'false';
  if (n.nodeType === 3) n.after(m); else n.insertBefore(m, n.childNodes[o] || null);
  cx.readPt = null; toast('Marked. They go away when you leave Read mode');
}
// The card the cursor is in: its tag and every paragraph under it, up to the next heading.
function cxCardAt(block, root) {
  const ed = root || cxEd(); if (!ed || !block) return null;
  let t = block; while (t && (t.tagName === 'P' || t.tagName === 'H5')) t = t.previousElementSibling;
  if (!t || t.tagName !== 'H4') return null;
  const all = [t]; for (let n = t.nextElementSibling; n && (n.tagName === 'P' || n.tagName === 'H5'); n = n.nextElementSibling) all.push(n);
  const ps = all.filter(n => n.tagName === 'P');
  return { tag: t, cite: ps[0] || null, body: ps.slice(1), all };
}
const cxCaretBlock = () => { const s = getSelection(); return s.rangeCount ? cxBlockOf(s.getRangeAt(0).startContainer) : null; };
function cxShrink() {
  cxDo(sel => {
    const c = cxCardAt(cxCaretBlock()); if (!c || !c.body.length) { toast('Put the cursor in a card first'); return false; }
    const small = f => !(f & 1) && !(f & 8);
    const any = c.body.some(p => cxRuns(p).some(([f, t]) => small(f) && /\S/.test(t) && !(f & 16)));
    for (const p of c.body) cxSetRuns(p, cxRuns(p).map(([f, t]) => [small(f) ? (any ? f | 16 : f & ~16) : f, t]));
    toast(any ? 'Shrank what isn’t underlined' : 'Back to full size');
  });
}
// F4–F7 (and ⌘/Ctrl+F7 for an analytic): the paragraphs the selection touches become that heading; again goes back.
function cxHeading(level, analytic) {
  cxDo(sel => {
    if (!sel) return false;
    const blocks = [...cxEd().children].slice(sel.a[0], sel.b[0] + 1);
    const tag = 'H' + level, back = blocks.every(b => b.tagName === tag && b.classList.contains('an') === !!analytic);
    for (const b of blocks) {
      const n = document.createElement(back ? 'p' : tag); if (!back && analytic) n.className = 'an'; if (b.dataset.p) n.dataset.p = b.dataset.p;
      n.textContent = b.textContent.replace(/\s+/g, ' ').trim(); if (!n.textContent) n.innerHTML = '<br>';
      b.replaceWith(n);
    }
    return { a: [sel.a[0], 0], b: [sel.b[0], cxEd().children[sel.b[0]].textContent.length] };
  });
}
// F3: the selected paragraphs (or the card text under the cursor) become one paragraph.
function cxCondense(pilcrows) {
  cxDo(sel => {
    if (!sel) return false;
    let ps = [...cxEd().children].slice(sel.a[0], sel.b[0] + 1).filter(b => b.tagName === 'P');
    if (ps.length < 2) { const c = cxCardAt(cxCaretBlock()); ps = c ? c.body : []; }
    if (ps.length < 2) { toast('Nothing to condense: select two or more paragraphs, or click in a card'); return false; }
    const runs = [];
    ps.forEach((p, i) => { if (i) runs.push(pilcrows ? [16, ' ¶ '] : [0, ' ']); for (const [f, t] of cxRuns(p)) runs.push([f, t.replace(/\s+/g, ' ')]); });
    const lead = runs[0]; if (lead) lead[1] = lead[1].replace(/^\s+/, '');
    cxSetRuns(ps[0], runs.map(([f, t], i) => [f, i && /\s$/.test(runs[i - 1][1]) ? t.replace(/^\s+/, '') : t]));
    ps.slice(1).forEach(p => p.remove());
    const i = [...cxEd().children].indexOf(ps[0]);
    return { a: [i, 0], b: [i, 0] };
  });
}
// Shift+F3: lower case, UPPER CASE, Title Case, around again.
function cxCase() {
  cxDo(sel => {
    if (!sel || (sel.a[0] === sel.b[0] && sel.a[1] === sel.b[1])) { toast('Select the words first'); return false; }
    const blocks = [...cxEd().children]; let txt = '';
    for (let i = sel.a[0]; i <= sel.b[0]; i++) txt += blocks[i].textContent.slice(i === sel.a[0] ? sel.a[1] : 0, i === sel.b[0] ? sel.b[1] : undefined);
    const to = txt === txt.toLowerCase() ? s => s.toUpperCase() : txt === txt.toUpperCase() ? s => s.toLowerCase().replace(/(^|[\s(“"'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : s => s.toLowerCase();
    for (let i = sel.a[0]; i <= sel.b[0]; i++) {
      const b = blocks[i], s = i === sel.a[0] ? sel.a[1] : 0, e = i === sel.b[0] ? sel.b[1] : Infinity;
      const out = []; let k = 0;
      for (const [f, t] of CX_BLOCK[b.tagName] ? [[0, b.textContent]] : cxRuns(b)) for (const ch of t) { out.push([f, k >= s && k < e ? to(ch) : ch]); k++; }
      if (CX_BLOCK[b.tagName]) b.textContent = out.map(x => x[1]).join(''); else cxSetRuns(b, out);
    }
    return sel;
  });
}

/* --- cards in and out --- */
// A card from Card search, Files or an article, as doc HTML. Card text that isn't underlined comes in shrunk, as cards show.
function cxCardHTML(card) {
  const cite = (card.citeRuns && card.citeRuns.length ? card.citeRuns : typeof citeRunsOf === 'function' ? citeRunsOf(card) : [[0, card.cite || '']]).map(([f, t]) => [f & 2 ? 8 : 0, t]);
  const body = (typeof cardParas === 'function' ? cardParas(card.runs && card.runs.length ? card.runs : runsFromMarked(card.text)) : []).map(p => p.map(([f, t]) => [(f & 7) | (f & 1 ? 0 : 16), t]));
  return `<h4>${esc(card.tag || '') || '<br>'}</h4><p>${cxRunsHTML(cite)}</p>` + body.map(p => `<p>${cxRunsHTML(p)}</p>`).join('');
}
// The card under the cursor in the house card format the rest of Podium uses.
function cxCardOf(c) {
  if (!c) return null;
  const runs = [];
  c.body.forEach((p, i) => { if (i) runs.push([0, '\n']); for (const [f, t] of cxRuns(p)) runs.push([f & 7, t]); });
  const citeRuns = c.cite ? cxRuns(c.cite).map(([f, t]) => [f & 8 || f & 2 ? 2 : 0, t]) : [];
  return { tag: c.tag.textContent.trim(), cite: citeRuns.map(r => r[1]).join(''), citeRuns, runs };
}
const cxCardHere = () => { const c = cxCardAt(cxCaretBlock()) || cx.lastCard; return c && c.tag.isConnected ? c : null; };
function cxNeedCard() { const c = cxCardHere(); if (!c) toast('Click in a card first (its tag or text)'); return c; }
// Adds cards to the end of a doc (the open one unless another is named) and says where they went.
function cutAddCards(cards, docId) {
  if (!cutOn()) return toast('Turn on Docs in Settings → Pages first');
  const d = docId ? cutDocs().find(x => x.id === docId) : cutCur(); if (!d) return;
  const html = cards.map(cxCardHTML).join('');
  if (cxShown() && cx.docId === d.id) { cxSnap(true); cxEd().insertAdjacentHTML('beforeend', html); cxStore(); }
  else { d.html = (d.html || '').replace(/^<p><br><\/p>$/, '') + html; d.updated = Date.now(); save(); }
  toast(`Added ${cards.length === 1 ? 'the card' : cards.length + ' cards'} to “${d.name}” in Docs`);
}
function cxInsertAfterCard(html) {
  const ed = cxEd(), c = cxCardHere(); cxSnap(true);
  const at = c ? c.all[c.all.length - 1] : null;
  if (at) at.insertAdjacentHTML('afterend', html); else ed.insertAdjacentHTML('beforeend', html);
  const first = at ? at.nextElementSibling : ed.lastElementChild;
  return first;
}

/* --- the page --- */
function renderCut() {
  const v = $('#v-cut'); if (!v) return;
  if (!cutOn()) { v.innerHTML = `<header class="vh"><div><div class="lbl">Cut cards and build speech docs, with Word export</div><h1>Docs</h1></div></header><div class="empty">Docs is off. <button class="link" onclick="ui.setTab='pages';openAppSettings()">Turn it on in Settings → Pages</button></div>`; return; }
  const d = cutCur();
  const fresh = !cxEd() || cx.docId !== d.id;
  if (!fresh && v.contains(document.activeElement) && document.activeElement !== v) { cxBar(); cxOutline(); cxStat(); return; }
  const keep = cxEd() && cx.docId === d.id ? cxGetSel() : null;
  const K = cxKeyLabel, item = (a, label, key, attr = 'data-cx') => `<button role="menuitem" ${attr}="${a}"><span>${label}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
  const menu = (name, items) => `<details class="cxmenu"><summary>${name}</summary><div class="cxmenuin" role="menu">${items.join('')}</div></details>`;
  const sv = (S.settings || {}).cutView || {}, view = cx.view = cx.view || { outline: sv.outline !== false, page: !!sv.page, read: false, zoom: sv.zoom || 1 };
  const st = (k, n, key) => `<button class="cxsty cxsty-${k}" data-cxk="${k}" title="${n} (${key})">${n}</button>`;
  const sk = (a, label, tip, attr = 'data-cx') => `<button class="cxsk" ${attr}="${a}" title="${tip}">${label}</button>`;
  v.innerHTML = `<div class="cxapp ${view.outline ? '' : 'nool'}">
    <div class="cxribbon" role="toolbar" aria-label="Docs ribbon">
      <div class="cxstack">${sk('undo', '↶', 'Undo (' + K('Z') + ')')}${sk('redo', '↷', 'Redo (' + K('⇧Z') + ')')}</div>
      <div class="cxstack c2">${sk('open', 'Open', 'Open a Word, PDF or text file (' + K('O') + ')')}${sk('new', 'New', 'New doc (' + K('N') + ')')}${sk('docx', 'Save', 'Save as Word (' + K('S') + ')')}${sk('saveas', 'Save as', 'Save as… (' + K('⇧S') + ')')}</div>
      <div class="cxstack c2 cxspst">${sk('speech', d.id === S.cutSpeech ? '★ Speech' : '☆ Speech', d.id === S.cutSpeech ? 'This is the speech doc. Click to stop using it as one' : 'Make this the speech doc')}${sk('cm', 'To CardMirror', 'Send the card under your cursor to CardMirror')}${sk('tospeech', 'Send ⤓', 'Send the card to the speech doc at its cursor (`)')}${sk('tospeechend', 'Send ⇥', 'Send the card to the end of the speech doc (' + K('\'') + ')')}</div>
      <div class="cxgrid g3" role="group" aria-label="Paragraph styles">${st('h1', 'Pocket', 'F6')}${st('h2', 'Hat', 'F5')}${st('an', 'Analytic', K(']'))}${st('h4', 'Tag', 'F7')}${st('h3', 'Block', 'F4')}${st('h5', 'Undertag', K('F8'))}</div>
      <div class="cxgrid g2" role="group" aria-label="Text styles">
        <button class="cxsty cxsty-c" data-cxk="c" title="Cite (F1)">Cite</button><button class="cxsty cxsty-e" data-cxk="e" title="Emphasis (F10)">Emphasis</button>
        <button class="cxsty cxsty-u" data-cxk="u" title="Underline (F9)">Underline</button><button class="cxsty cxsty-x" data-cxk="x" title="Clear (F12)">Clear</button></div>
      <button class="cxhlbtn ${cx.pen ? 'on' : ''}" data-cxk="h" aria-pressed="${!!cx.pen}" title="Highlight (F8). With nothing selected, turns the highlighter on or off"><span class="cxhlA">ab</span><span class="cxhlbar"></span></button>
      <details class="cxmenu cxhlpick"><summary title="Highlight color" aria-label="Highlight color"></summary><div class="cxmenuin" role="menu">${Object.entries(HL_COLORS).filter(([, v]) => v[0]).map(([k, v]) => `<button class="cxmi" role="menuitem" data-cxhl="${k}"><span><span class="cxhlsw" style="background:${v[0]}"></span>${hlName() === k ? '✓ ' : ''}${v[2]}</span></button>`).join('')}</div></details>
      <select class="cxfontsel" data-cxfont aria-label="Doc font" title="Doc font">${CX_FONTS.map(([k, n]) => `<option value="${k}" ${k === cxDocSet().font ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <div class="cxstack">${sk('fbig', 'A▲', 'Bigger card text')}${sk('fsmall', 'A▼', 'Smaller card text')}</div>
      <details class="cxmenu cxfcpick"><summary title="Font color" aria-label="Font color"><span class="cxfcA">A</span><span class="cxfcbar"></span></summary><div class="cxmenuin" role="menu">${CX_FC.map((c, k) => `<button role="menuitem" data-cxk="fc${k}"><span><span class="cxhlsw" style="background:${c ? '#' + c[1] : 'transparent'}"></span>${c ? c[0] : 'Automatic (no color)'}</span></button>`).join('')}</div></details>
      <div class="cxgrid g3 cxfmt" role="group" aria-label="More text styles">${sk('st', '<s>S</s>', 'Strikethrough', 'data-cxk')}${sk('sp', 'x²', 'Superscript', 'data-cxk')}${sk('sb', 'x₂', 'Subscript', 'data-cxk')}${sk('lo', '1.', 'Numbered list', 'data-cxl')}${sk('la', 'a)', 'Lettered list', 'data-cxl')}${sk('lu', '•', 'Bulleted list', 'data-cxl')}</div>
      <div class="cxstack">${menu('Table', [item('tbl2x2', 'Insert a 2 × 2 table', ''), item('tbl3x3', 'Insert a 3 × 3 table', ''), item('tbl4x4', 'Insert a 4 × 4 table', ''), item('tbl2x5', 'Insert a 2 × 5 table', ''), '<hr>', item('tblrow', 'Add a row (table at the cursor)', ''), item('tblcol', 'Add a column', ''), item('tbldelrow', 'Delete this row', ''), item('tbldelcol', 'Delete this column', ''), item('tbldel', 'Delete the table', '')])}<div class="cxrow2">${sk('img', '<svg class="cxic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-9 9"/></svg>', 'Insert a picture')}${sk('comment', '<svg class="cxic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 15a2 2 0 0 1-2 2H8l-4 3V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/></svg>', 'Comment on the selection (' + K('⇧M') + ')')}<button class="cxsk cxmarks ${S.settings.cutMarks ? 'on' : ''}" data-cx="marks" title="Show paragraph marks (¶)" aria-pressed="${!!S.settings.cutMarks}">¶</button></div></div>
      <input id="cxImgIn" type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
      <button class="cxreadbtn ${view.read ? 'on' : ''}" data-cx="read" title="Read mode: only tags, cites and highlighted words (${CX_MAC ? '⌥' : 'Alt+'}R; Esc to edit again)" aria-pressed="${!!view.read}"><span class="cxreadic">◉</span>${view.read ? 'Exit' : 'Read'}</button>
      <div class="cxstack c2">${sk('plain', 'Paste', 'Paste plain text (F2)', 'data-cxk')}${sk('cond', 'Condense', 'Condense (F3)', 'data-cxk')}${sk('shrink', 'Shrink', 'Shrink what isn’t underlined (' + K('/') + ')', 'data-cxk')}${sk('find', 'Find', 'Find (' + K('F') + ')')}</div>
      <nav class="cxmenus" aria-label="Doc menus">
        <details class="cxmenu cxmega"><summary>Doc</summary><div class="cxmenuin" role="menu">
          <div class="cxmcol cxm-file"><div class="cxmh">File</div>${[item('new', 'New doc', K('N')), item('open', 'Open a Word, PDF or text file…', K('O')), item('docx', 'Save as Word', K('S')), item('saveas', 'Save as…', K('⇧S')), item('savespeech', 'Save speech doc as Word', K('⌥S')), item('savesend', 'Save a send doc (no analytics or comments)', ''), item('copyall', 'Copy the whole doc', ''), item('history', 'Version history…', ''), item('del', 'Delete this doc', '')].join('')}</div>
          <div class="cxmcol cxm-round"><div class="cxmh">Round</div>${[item('speech', d.id === S.cutSpeech ? 'Stop using as speech doc' : 'Make this the speech doc', ''), item('link', 'Cut an article from a link…', ''), item('flow', 'Flow it: tags into the round on Flow', ''), item('drop', 'Doc drop: share docs with the round…', ''), item('live', 'Live link for judges and spectators…', ''), item('popout', 'Pop out into its own window', ''), item('fullscreen', 'Full screen', '')].join('')}</div>
          <div class="cxmcol cxm-view"><div class="cxmh">View</div>${[item('outline', (view.outline ? '✓ ' : '') + 'Navigation pane', ''), item('page', (view.page ? '✓ ' : '') + 'Page view', ''), item('cardbar', (S.settings.cutBarHide ? '' : '✓ ') + 'Card bar under the doc', ''), item('read', (view.read ? '✓ ' : '') + 'Read mode', (CX_MAC ? '⌥' : 'Alt+') + 'R'), item('comments', (cx.hideCm ? '' : '✓ ') + 'Show comments', ''), item('zout', 'Zoom out', (CX_MAC ? '⌥' : 'Alt+') + '−'), item('zin', 'Zoom in', (CX_MAC ? '⌥' : 'Alt+') + '+'), item('docset', 'Doc settings: font, size, colors…', ''), item('keys', 'Keyboard shortcuts…', '')].join('')}</div></div></details>
        ${menu('Card', [item('m-ext', 'Extend 1NC [x]:', cxMacroKey('L'), 'data-cxk'), item('m-2ac', '2AC [x]:', cxMacroKey('T'), 'data-cxk'), item('m-q', '‘xxxx’', cxMacroKey('R'), 'data-cxk'), item('m-br', '[xxxx]', cxMacroKey('E'), 'data-cxk'), item('m-at', '[AT: ]', cxMacroKey('A'), 'data-cxk'), '<hr>', item('case', 'Change case', '⇧F3', 'data-cxk'), item('prevcite', 'Cite from the card above', 'Alt+F1'), item('details', 'Write the cite from its parts…', ''), item('ref', 'Create reference (copies it)', K('\\'), 'data-cxk'), item('extract', 'New card from the selection', 'Alt+⇧F1', 'data-cxk'), item('paste', 'An article from pasted text…', ''), '<hr>', item('rehl', 'Rehighlight: old read turns gray', '')])}
        ${menu('Check', [item('check', 'Check this doc…', ''), item('compare', 'Compare with another doc…', '')])}
      </nav>
      <input id="cxFileIn" type="file" accept=".docx,.pdf,.txt,.md,.html,.htm" multiple hidden>
    </div>
    <div class="cxdocs" role="tablist" aria-label="Docs"><button class="cxoltog ${view.outline ? 'on' : ''}" data-cx="outline" title="${view.outline ? 'Hide' : 'Show'} Headings (Doc → Navigation pane)" aria-pressed="${!!view.outline}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M5.5 8h1.5M5.5 11h1.5M5.5 14h1.5"/></svg></button>${cutDocs().map(x => `<div class="cxdocrow ${x.id === d.id ? 'on' : ''}"><button class="cxdoc ${x.id === d.id ? 'on' : ''}" role="tab" aria-selected="${x.id === d.id}" data-cxdoc="${esc(x.id)}" title="${esc(x.name)}">${x.id === S.cutSpeech ? '<span class="cxstar" title="Speech doc">★</span>' : ''}<span>${esc(x.name)}</span></button><button class="cxdocx" data-cxdel="${esc(x.id)}" title="Delete this doc" aria-label="Delete ${esc(x.name)}">×</button></div>`).join('')}
      <button class="cxdoc cxnew" data-cx="new" title="New doc">+ New doc</button></div>
    <div class="cxbody">
      <aside class="cxside" aria-label="Docs and outline" style="width:${Math.min(520, Math.max(160, +(S.settings || {}).cutSideW || 240))}px">
        <input id="cxName" class="cxname" value="${esc(d.name)}" aria-label="Doc name" spellcheck="false">
      <div class="cxfetch"><input id="cxUrl" class="cxurl" type="url" placeholder="Paste a link to cut an article" autocomplete="off" spellcheck="false" aria-label="Link to an article">
      <button class="btn solid cxget" data-cx="fetch" ${cx.busy ? 'disabled' : ''}>${cx.busy ? 'Getting…' : 'Get'}</button></div>
        <div class="cxolbar"><span class="lbl cxolh">Headings</span><span class="cxoldepth" role="group" aria-label="How deep the list goes">${[1, 2, 3, 4].map(n => `<button data-cxdepth="${n}" class="${(cx.olDepth || 4) === n ? 'on' : ''}" title="${['Pockets', 'Down to hats', 'Down to blocks', 'Everything, down to tags'][n - 1]}">${n}</button>`).join('')}</span><button class="cxolall" data-cxfold="all" title="Collapse everything to pockets">⊟</button><button class="cxolall" data-cxfold="none" title="Expand everything">⊞</button></div>
        <nav class="cxol" id="cxOl"></nav>
      </aside><div class="cxgrip" role="separator" aria-orientation="vertical" aria-label="Resize the side pane" title="Drag to resize. Double-click to reset."></div>
      <div class="cxcanvas ${view.page ? 'page' : ''}" id="cxCanvas"><div class="cxpage" style="zoom:${view.zoom}"><div id="cxEd" class="cxed cmcard ${view.read ? 'read' : ''} ${S.settings.cutMarks ? 'marks' : ''} ${cx.hideCm ? 'nocm' : ''}" style="${cxDocVars()}" contenteditable="${view.read ? 'false' : 'true'}" spellcheck="true" role="textbox" aria-multiline="true" aria-label="Cut file. F1 cite, F4 to F7 Block, Hat, Pocket and Tag, F8 highlight, F9 underline, F10 emphasis, F12 clear."></div></div></div>
    </div>
    <footer class="cxstatus"><span id="cxBarTog"></span><div class="cxzoom" role="group" aria-label="Zoom"><button data-cx="zout" title="Zoom out (${CX_MAC ? '⌥' : 'Alt+'}−)" aria-label="Zoom out">−</button><button data-cx="zreset" id="cxZoomV" title="Back to 100% (${CX_MAC ? '⌥' : 'Alt+'}0)">${Math.round(view.zoom * 100)}%</button><button data-cx="zin" title="Zoom in (${CX_MAC ? '⌥' : 'Alt+'}+)" aria-label="Zoom in">+</button></div><span id="cxStat" class="lbl"></span><span class="cxsaved lbl" id="cxSaved">Saved</span><span class="grow"></span><div class="cxcardbar" id="cxBar"></div></footer>
  </div>`;
  cx.docId = d.id; cx.undo = []; cx.redo = [];
  const ed = cxEd(); ed.innerHTML = d.html || '';
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { }
  cxNormAll();
  if (!ed.textContent.trim() && !d.html) ed.innerHTML = `<p data-hint="1"><br></p>`;
  cxOutline(); cxBar(); cxStat();
  if (keep) cxSetSel(keep);
  if (!cx.files) cutFiles();
}
function cxStat() {
  const el = $('#cxStat'), ed = cxEd(); if (!el || !ed) return;
  let cards = 0, hl = 0; for (const b of ed.children) { if (b.tagName === 'H4' && !b.classList.contains('an') && !/^\s*\[CUT\]/i.test(b.textContent)) cards++; }
  for (const s of ed.querySelectorAll('.hl')) hl += (s.textContent.match(/\S+/g) || []).length;
  const words = (ed.textContent.match(/\S+/g) || []).length, pl = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
  el.textContent = [pl(words, 'word'), pl(cards, 'card'), hl ? `${pl(hl, 'word')} highlighted · about ${Math.max(1, Math.round(hl / 4.5))} s to read` : ''].filter(Boolean).join(' · ');
  clearTimeout(cx.csT); cx.csT = setTimeout(cxCardStats, 250);
}
// Card stats in the side pane: how much of the card under the cursor is underlined, highlighted and
// emphasized, its read time, and ticks for your own median across every card in your docs.
function cxMeasure(c) {
  const m = { all: 0, u: 0, hl: 0, em: 0, paras: c.body.length, author: !!(c.cite && c.cite.querySelector('.ct, .b, b, strong')) };
  for (const p of c.body) {
    const fl = []; let txt = '';
    for (const [f, t] of cxRuns(p)) { txt += t; for (let i = 0; i < t.length; i++) fl.push(f); }
    // One count per word even when its letters sit in different runs.
    for (const w of txt.matchAll(/\S+/g)) {
      let f = 0; for (let i = w.index; i < w.index + w[0].length; i++) f |= fl[i];
      m.all++; if (f & 5) m.u++; if (f & 4) m.hl++; if ((f & 3) === 3) m.em++;
    }
  }
  return m;
}
const cxPct = (n, d) => d ? Math.round(100 * n / d) : 0;
// Card stats in the bar under the doc: words read and read time at your speed, then colored bars for how much
// of the card is underlined and how much of that is highlighted and emphasized.
function cxCardStats() {
  const mini = $('#cxCSmini'), c = cxCardHere(); if (!mini || !c) return;
  const m = cxMeasure(c), wpm = S.settings.cutWpm || 270, secs = Math.round(60 * m.hl / wpm);
  const chip = (name, v, color, of) => `<span class="cxmb" title="${name}: ${v}% of ${of}"><span class="cxmbt"><i style="width:${Math.min(100, v)}%;background:${color}"></i></span>${v}% ${name.toLowerCase()}</span>`;
  mini.innerHTML = `<b class="cxmread">${m.hl} words · ${secs < 60 ? secs + 's' : Math.floor(secs / 60) + 'm ' + (secs % 60) + 's'}</b>`
    + `<select id="cxWpm" class="cxmwpm" aria-label="Speaking speed">${[200, 250, 270, 300, 350, 400].map(n => `<option value="${n}" ${n === wpm ? 'selected' : ''}>${n} wpm</option>`).join('')}</select>`
    + chip('Underlined', cxPct(m.u, m.all), '#6b7c93', 'the card') + chip('Highlighted', cxPct(m.hl, m.u), 'var(--hl,#00ffff)', 'the underlined words') + chip('Emphasized', cxPct(m.em, m.u), '#8a6bb8', 'the underlined words');
}
function cxOutline() {
  const ol = $('#cxOl'), ed = cxEd(); if (!ol || !ed) return;
  const items = [...ed.children].map((b, i) => [b, i]).filter(([b]) => CX_BLOCK[b.tagName] && CX_BLOCK[b.tagName] < 5);
  const list = items.slice(0, 1500), closed = cx.olShut = cx.olShut || new Set();
  let hideBelow = 9; // level of the folded heading we're inside: anything deeper is hidden until a heading at that level or above
  ol.innerHTML = list.length ? list.map(([b, i], k) => {
    const lv = CX_BLOCK[b.tagName], next = list[k + 1], kids = next && CX_BLOCK[next[0].tagName] > lv;
    if (lv > hideBelow || lv > (cx.olDepth || 4)) return '';
    hideBelow = 9;
    const key = lv + ':' + b.textContent.trim().slice(0, 60), shut = kids && closed.has(key);
    if (shut) hideBelow = lv;
    return `<div class="cxolrow l${lv}" draggable="true" data-cxsec="${i}">${kids ? `<button class="cxolfold" data-cxfold="${esc(key)}" aria-expanded="${!shut}" title="${shut ? 'Show' : 'Hide'} what’s under this">${shut ? '▸' : '▾'}</button>` : '<span class="cxolfold"></span>'}<button class="cxoli l${lv}${b.classList.contains('an') ? ' an' : ''}" data-cxgo="${i}">${esc(b.textContent.trim() || '(empty ' + CX_NAMES[lv].toLowerCase() + ')')}</button></div>`;
  }).join('')
    : '<p class="note">Headings and tags show here. F6 Pocket, F5 Hat, F4 Block, F7 Tag.</p>';
}
// The bar under the doc: what you can do with the card under the cursor.
function cxBar() {
  const bar = $('#cxBar'); if (!bar) return;
  // Doc → Card bar, or its ×: hidden leaves one small button to bring it back (S.settings.cutBarHide)
  // one arrow that always sits at the bar's left edge: ▾ puts the bar down, ▴ brings it back
  const hide = !!S.settings.cutBarHide;
  const tog = `<button class="btn cxbartog" data-cx="cardbar" title="${hide ? 'Show the card bar: card stats, Copy card, To speech doc…' : 'Put the card bar down'}" aria-label="${hide ? 'Show' : 'Hide'} the card bar" aria-expanded="${!hide}">${hide ? '▴' : '▾'}</button>`;
  const tg = $('#cxBarTog'); if (tg) tg.innerHTML = tog; // its own spot at the footer's left, so it never moves
  if (hide) { bar.innerHTML = ''; return; }
  const c = cxCardHere();
  const lists = (S.fileLists || []).flatMap(l => l.parts.filter(p => !p.done).map(p => [`${l.id}:${p.id}`, `${l.name}: ${p.text}`]));
  bar.innerHTML = (c ? `<span class="lbl cxcsmini" id="cxCSmini" aria-live="polite"></span>
      <button class="btn solid" data-cx="copy">Copy card</button>
      <button class="btn" data-cx="tospeech" title="Send to your speech doc at your cursor there (\`), or to its end (${cxKeyLabel('\'')})">To speech doc <kbd>\`</kbd></button>
      <button class="btn" data-cx="cm" title="Send the card to your CardMirror speech doc">Send to CardMirror</button>
      <button class="btn" data-cx="note">Copy to a note</button>
      <button class="btn" data-cx="save">Save to a Word file…</button>
      ${lists.length ? `<select id="cxPart" aria-label="Check off a part of a file checklist"><option value="">Check off a checklist part (optional)</option>${lists.map(([k, n]) => `<option value="${k}" ${k === cx.part ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}`
    : `<span class="lbl">Click in a card to copy it or send it somewhere.</span>`);
}

/* --- articles in --- */
// Cites in the team format: Last ’26 [First; March 19; Quals; Publication, “Title,” URL] initials.
// Two authors: Last and Last ’26 [First and First; …]. Three or more: Last et al. ’26 [First and First and …].
function cutCiteOf(src) {
  const parts = n => { const w = String(n).replace(/\(.*?\)/g, '').replace(/,.*$/, '').trim().split(/\s+/).filter(x => x && !/^(jr\.?|sr\.?|ii|iii|iv|phd|md|dr\.?|prof\.?)$/i.test(x)); return { last: w.pop() || '', first: w.join(' ') }; };
  const a = (src.authors || []).filter(Boolean).map(parts), and = xs => xs.filter(Boolean).join(' and ');
  let t = src.date ? new Date(/^\d{4}-\d\d-\d\d$/.test(src.date) ? src.date + 'T12:00:00' : src.date) : null; if (t && isNaN(t)) t = null;
  const yy = t ? String(t.getFullYear()).slice(-2) : (String(src.date || '').match(/(?:19|20)(\d\d)/) || [, 'ND'])[1];
  const md = t ? t.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : '';
  const who = !a.length ? (src.site || 'Unknown') : a.length === 1 ? a[0].last : a.length === 2 ? `${a[0].last} and ${a[1].last}` : `${a[0].last} et al.`;
  const pub = [src.site, src.title ? `“${String(src.title).replace(/[.,]$/, '')},”` : ''].filter(Boolean).join(', ');
  const tail = src.title ? [pub, src.url].filter(Boolean).join(' ') : [src.site, src.url].filter(Boolean).join(', ');
  const inside = [and(a.map(x => x.first)), md, src.quals, tail].filter(Boolean).join('; ');
  const ini = cxCite().trim();
  return [[2, `${who} ’${yy}`], [0, ` [${inside}]${ini ? ' ' + ini : ''}`]];
}
function cxArticle(src, paras, runs) {
  if (!cxShown()) go('cut');
  const slot = cxCaretBlock() || cx.lastBlock, fill = slot && slot.isConnected && slot.tagName === 'H4' && /^\s*\[CUT\]/i.test(slot.textContent) ? slot : null;
  const card = { tag: fill ? fill.textContent.replace(/^\s*\[CUT\]\s*/i, '') : '', citeRuns: cutCiteOf(src), runs: [] };
  paras.forEach((t, i) => { if (i) card.runs.push([0, '\n']); if (runs && runs[i] && runs[i].length) card.runs.push(...runs[i]); else card.runs.push([0, t]); });
  const html = cxCardHTML(card).replace(/ class="sm"/g, '').replace(/ class="([^"]*?) sm"/g, ' class="$1"');
  $('[data-hint]', cxEd())?.remove();
  let tag; if (fill) { cxSnap(true); fill.insertAdjacentHTML('afterend', html); tag = fill.nextElementSibling; fill.remove(); } else tag = cxInsertAfterCard(html);
  cxStore(); cxOutline();
  if (tag) { tag.scrollIntoView({ block: 'center' }); const r = document.createRange(); r.selectNodeContents(tag); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); cxEd().focus(); }
  toast(`Got ${paras.length} paragraphs. ${fill ? 'It filled the [CUT] slot. Now cut it.' : 'Type the tag, then cut.'}${src.authors && src.authors.length ? '' : ' No author found: fix the cite, or Format → Write the cite from its parts.'}`, 5000);
}
async function cxFetch() {
  const url = $('#cxUrl').value.trim(); if (!url) return $('#cxUrl').focus();
  cx.busy = true; cxBusy();
  let r; try { r = await api('POST', './api/cut/fetch', { url }); } catch { r = { error: 'Couldn’t reach Podium’s server.' }; }
  cx.busy = false; cxBusy();
  if (r.paras && r.paras.length) { $('#cxUrl').value = ''; cxArticle(r, r.paras); if (r.error) toast(r.error, 6000); }
  else toast(r.error || 'Couldn’t find the article’s text', 7000);
}
const cxBusy = () => { const b = $('[data-cx="fetch"]'); if (b) { b.disabled = cx.busy; b.textContent = cx.busy ? 'Getting it…' : 'Get article'; } };
function cxPasteArticle() {
  openDrawer(`<div class="lbl">Docs</div><h2>Paste an article</h2>
    <p class="note">Copy the article’s text from your browser or a PDF and paste it here. Blank lines split paragraphs. It comes in as a new card.</p>
    <label><span class="lbl">Article text</span><textarea id="cxPT" rows="14" placeholder="Paste here"></textarea></label>
    <label><span class="lbl">Link (for the cite)</span><input id="cxPU" placeholder="https://…"></label>
    <div class="actions"><button class="btn solid" id="cxPGo">Make a card</button></div>`, 'cxpaste');
  setTimeout(() => $('#cxPT').focus());
  $('#cxPGo').onclick = () => {
    const t = $('#cxPT').value.replace(/\r/g, '');
    let paras = t.split(/\n\s*\n/).map(p => p.replace(/-\n(?=[a-z])/g, '').replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    if (paras.length === 1 && t.split('\n').filter(x => x.trim()).length > 3) paras = t.split('\n').map(x => x.trim()).filter(Boolean);
    if (!paras.length) return toast('Paste some text first');
    const u = $('#cxPU').value.trim(); let site = ''; try { site = u ? new URL(u).hostname.replace(/^www\./, '') : ''; } catch { }
    closeDrawer(); cxArticle({ url: u, site, authors: [] }, paras);
  };
}
// Open a file: a Word file becomes a new doc with its headings and formatting; a PDF or text file comes in as a card.
function cxOpenFile(file) {
  if (!file) return;
  if (file.size > 18e6) return toast('That file is too big (18 MB at most)');
  const fr = new FileReader();
  fr.onload = async () => {
    const data = String(fr.result).split(',')[1] || '';
    if (/\.docx$/i.test(file.name)) {
      toast('Opening…');
      let r; try { r = await api('POST', './api/notes/import', { name: file.name, data }); } catch { r = { error: 'Couldn’t read that Word file.' }; }
      if (r.error || !r.paras) return toast(r.error || 'Couldn’t read that Word file.', 7000);
      const d = { id: uid(), name: r.title || file.name.replace(/\.docx$/i, ''), html: cxFromParas(r.paras), created: Date.now(), updated: Date.now() };
      cutDocs().push(d); S.cutDocId = d.id; save(); renderCut(); return toast(`Opened ${file.name}`);
    }
    cx.busy = true; cxBusy();
    let r; try { r = await api('POST', './api/cut/file', { name: file.name, data }); } catch { r = { error: 'Couldn’t read that file.' }; }
    cx.busy = false; cxBusy();
    if (r.paras && r.paras.length) cxArticle({ title: r.title || '', authors: r.authors || [], date: r.date || '', site: r.site || '', url: r.url || '' }, r.paras, r.runs);
    else toast(r.error || 'No text in that file', 7000);
  };
  fr.readAsDataURL(file);
}
// Word paragraphs ({ level 0–4, runs }) as doc HTML. The cite under a tag gets the cite style on its bold words;
// in a card with underlining, what isn't underlined comes in shrunk, as Verbatim files have it.
function cxFromParas(paras) {
  let h = '', afterTag = false, card = [];
  const KEEP = 7 | 64 | 128 | 256 | CX_FCM; // underline, bold, highlight, strike, super/subscript, font color
  const flush = () => { const shrink = card.some(r => r.some(([f]) => f & 1)); for (const rs of card) h += `<p${rs.list ? ` class="${rs.list === 'ol' ? 'lo' : 'lu'}"` : ''}>${cxRunsHTML(rs.map(([f, t]) => [(f & KEEP) | (shrink && !(f & 1) ? 16 : 0), t]))}</p>`; card = []; };
  for (const p of paras) {
    const runs = (p.runs || []).filter(r => r[1]); const text = runs.map(r => r[1]).join('');
    // Verbatim and CardMirror files: Pocket, Hat, Block, Tag, Analytic (h4.an) and Undertag (h5, between a tag and its cite)
    if (p.level >= 1 && p.level <= 5) { flush(); h += `<h${p.level}${p.an ? ' class="an"' : ''}>${esc(text.replace(/\s+/g, ' ').trim()) || '<br>'}</h${p.level}>`; afterTag = p.level === 5 ? afterTag : p.level === 4 && !p.an; continue; }
    if (!text.trim()) continue;
    if (afterTag) { flush(); h += `<p>${cxRunsHTML(runs.map(([f, t]) => [f & 2 ? 8 : f & KEEP, t]))}</p>`; afterTag = false; continue; }
    if (p.list) runs.list = p.list; // a Word list item keeps its numbers or bullet
    card.push(runs);
  }
  flush();
  return h;
}

/* --- pasting: from Word, CardMirror, Verbatim, the web, or plain (F2) --- */
function cxFromHTML(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style,script,head,title,meta,link,img,svg,button,input').forEach(n => n.remove());
  const out = [];
  const blockOf = el => { const t = el.tagName, cls = (el.className || '') + ' ' + (el.getAttribute('style') || '');
    if (/^H[1-4]$/.test(t)) return +t[1]; if (/^H[56]$/.test(t)) return 4;
    if (/pocket/i.test(cls)) return 1; if (/\bhat\b/i.test(cls)) return 2; if (/\bblock\b/i.test(cls) && !/display/i.test(cls)) return 3; if (/\btag\b|pmd-tag/i.test(cls)) return 4; return 0; };
  const blocks = [...doc.body.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,div')].filter(el => !el.querySelector('h1,h2,h3,h4,h5,h6,p,li,div'));
  if (!blocks.length) return null;
  for (const el of blocks) {
    const lv = blockOf(el);
    if (lv) { const t = el.textContent.replace(/\s+/g, ' ').trim(); if (t) out.push(`<h${lv}>${esc(t)}</h${lv}>`); continue; }
    const runs = [], walk = (n, f) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { const t = c.nodeValue.replace(/\s+/g, ' '); if (t) runs.push([f, t]); continue; }
        if (c.nodeType !== 1) continue;
        let g = f; const t = c.tagName, st = c.getAttribute('style') || '', cl = c.className || '';
        if (t === 'B' || t === 'STRONG' || /font-weight\s*:\s*(bold|[6-9]00)/i.test(st)) g |= 2;
        if (t === 'B' && /font-weight\s*:\s*(normal|[1-5]00)/i.test(st)) g &= ~2;
        if (t === 'U' || t === 'INS' || /text-decoration[^;]*underline/i.test(st) || /underline/.test(cl)) g |= 1;
        if (/emphasis|cm-emph/.test(cl) || /(border|outline)\s*:\s*[^;]*solid/i.test(st)) g |= 3;
        // read the parsed colour, so a "background: none 0% 0% / … rgb(0, 255, 255)" shorthand (Chrome's own copy) counts too
        const bg = (c.style && c.style.backgroundColor || '').replace(/\s/g, '');
        if (t === 'MARK' || /highlight|cm-hl/.test(cl) || /mso-highlight\s*:\s*(?!none)\w/i.test(st) || (bg && !/^(transparent|initial|inherit|white|#fff|#ffffff|rgb\(255,255,255\)|rgba\(.*,0\))$/i.test(bg))) g |= 4;
        if (/pmd-cite|cm-cite/.test(cl)) g |= 8;
        const sz = (st.match(/font-size\s*:\s*([\d.]+)(pt|px)/i) || []); if (sz[1] && (sz[2] === 'pt' ? +sz[1] : +sz[1] * 0.75) < 9.5 && !(g & 1)) g |= 16;
        if (/cm-sm|half-p/.test(cl) || c.hasAttribute('data-half-p')) g |= 16;
        walk(c, g);
      }
    };
    walk(el, 0);
    // the line under a tag is its cite: bold there is the cite style
    const cite = /^<h4/.test(out[out.length - 1] || '');
    if (runs.some(r => r[1].trim())) out.push(`<p>${cxRunsHTML(cite ? runs.map(([f, t]) => [f & 2 && !(f & 1) ? (f & ~2) | 8 : f, t]) : runs)}</p>`);
  }
  return out.join('');
}
function cxPlainHTML(text) {
  const t = String(text || '').replace(/\r/g, '');
  const paras = t.split(/\n\s*\n/).map(p => p.replace(/-\n(?=[a-z])/g, '').replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  return paras.map(p => `<p>${esc(p)}</p>`).join('');
}
function cxInsertHTML(html, single) {
  const ed = cxEd(); if (!ed || !html) return;
  $('[data-hint]', ed)?.remove();
  cxSnap(true);
  if (single) document.execCommand('insertText', false, single);
  else document.execCommand('insertHTML', false, html);
  // a paste into an empty line leaves that line behind: take out empty lines next to what came in
  const here = cxCaretBlock();
  for (const b of [...ed.children]) if (b !== here && b.tagName === 'P' && !b.textContent.trim() && ed.children.length > 1) b.remove();
  const sel = cxGetSel(); cxNormAll(); cxSetSel(sel); cx.lastSnap = 0; cxStore(); cxStat(); cxOutline();
}
async function cxPastePlain() {
  cxEd()?.focus();
  let t = null; try { t = await navigator.clipboard.readText(); } catch { }
  if (t == null) { cx.plain = true; return toast(`Press ${MODK}V: the next paste comes in as plain text`); }
  const paras = cxPlainHTML(t); if (!paras) return;
  const one = !/\n\s*\n/.test(t.trim()) ? t.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim() : null;
  cxInsertHTML(paras, one);
}

/* --- where cards go --- */
function cxCheckOff(fileName) {
  const k = ($('#cxPart') || {}).value; if (!k) return '';
  const [lid, pid] = k.split(':'), l = (S.fileLists || []).find(x => x.id === lid), p = l && l.parts.find(x => x.id === pid);
  if (!p) return '';
  p.done = true; p.doneAt = Date.now(); if (fileName && !p.note) p.note = fileName; cx.part = ''; save();
  return ` Checked off ${p.text} in ${l.name}.`;
}
// ` sends the card to the speech doc where you last left your cursor in it; ⌘/Ctrl+' sends it to the end.
function cxToSpeech(atEnd) {
  const c = cxNeedCard(); if (!c) return;
  const sp = cutDocs().find(x => x.id === S.cutSpeech);
  if (!sp) return toast('Make a doc your speech doc first: open it and press ☆ Speech doc');
  if (sp.id === cx.docId) return toast('This card is already in your speech doc');
  const html = c.all.map(b => b.outerHTML).join(''), box = document.createElement('div');
  box.innerHTML = (sp.html || '').replace(/^<p( data-hint="1")?><br><\/p>$/, '');
  const at = atEnd ? -1 : (sp.caret == null ? -1 : sp.caret);
  let after = at >= 0 ? box.children[Math.min(at, box.children.length - 1)] : null;
  if (after) { // after the card or section the cursor was in, so a card never lands inside another
    let n = after.nextElementSibling; while (n && (n.tagName === 'P' || n.tagName === 'H5')) { after = n; n = n.nextElementSibling; }
    after.insertAdjacentHTML('afterend', html); sp.caret = [...box.children].indexOf(after) + c.all.length;
  } else box.insertAdjacentHTML('beforeend', html);
  sp.html = box.innerHTML; sp.updated = Date.now(); save();
  toast(`Sent to “${sp.name}”${after ? ' at your cursor' : ''}.${cxCheckOff('')}`);
}
function cxDelDoc(d) {
  if (!d) return;
  const cur = d.id === S.cutDocId, at = cutDocs().indexOf(d), sp = S.cutSpeech === d.id;
  if (cur) cxStore(); // so Undo brings back the last thing you typed too
  S.cutDocs = cutDocs().filter(x => x !== d); if (S.cutSpeech === d.id) S.cutSpeech = '';
  if (cur) { S.cutDocId = ''; cx.docId = ''; }
  save(); renderCut();
  toast(`Deleted “${d.name}”`, 8000, () => {
    cxStore(); cutDocs().splice(at, 0, d); d.updated = Date.now(); if (sp) S.cutSpeech = d.id; if (cur) S.cutDocId = d.id;
    cx.docId = ''; save(); renderView(); toast('Put back');
  });
}
function cxNewDoc() { const d = { id: uid(), name: 'New doc', html: '', created: Date.now(), updated: Date.now() }; cutDocs().push(d); S.cutDocId = d.id; save(); renderCut(); setTimeout(() => { $('#cxName')?.select(); }); }
// Doc settings (Doc → Doc settings…): font, sizes and heading looks, kept in S.settings.cutDoc.
const CX_FONTS = [['calibri', 'Calibri', 'Calibri,Carlito,Arial,sans-serif'], ['times', 'Times New Roman', "'Times New Roman',Times,serif"], ['arial', 'Arial', 'Arial,Helvetica,sans-serif'], ['cambria', 'Cambria', 'Cambria,Georgia,serif'], ['georgia', 'Georgia', 'Georgia,serif'], ['garamond', 'Garamond', "Garamond,'EB Garamond',Georgia,serif"], ['verdana', 'Verdana', 'Verdana,Geneva,sans-serif'], ['app', 'Podium’s font', 'var(--sans)']];
const CX_DOC0 = { font: 'calibri', size: 11, line: 1.3, pocketBox: true, pocketW: 3, hatDouble: true, an: '#1f3864', ut: '#385623' };
const cxDocSet = () => ({ ...CX_DOC0, ...((S.settings || {}).cutDoc || {}) });
function cxDocVars() {
  const o = cxDocSet(), f = (CX_FONTS.find(x => x[0] === o.font) || CX_FONTS[0])[2];
  return `--cxfont:${f};--cxsize:${+o.size || 11}pt;--cxline:${+o.line || 1.3};--cxpbox:${o.pocketBox ? (+o.pocketW || 3) : 0}px;--cxppad:${o.pocketBox ? '.5rem 1rem' : '0'};--cxhat:${o.hatDouble ? 'double' : 'solid'};--cxan:${o.an};--cxut:${o.ut}`;
}
function cxDocSettings() {
  const o = cxDocSet(), opt = (v, list) => list.map(([k, n]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${n}</option>`).join('');
  openDrawer(`<div class="lbl">Docs</div><h2>Doc settings</h2>
    <label><span class="lbl">Font</span><select data-cds="font">${opt(o.font, CX_FONTS)}</select></label>
    <label><span class="lbl">Card text size</span><select data-cds="size">${opt(o.size, [10, 10.5, 11, 12, 13, 14].map(n => [n, n + ' pt' + (n === 11 ? ' (standard)' : '')]))}</select></label>
    <label><span class="lbl">Line spacing</span><select data-cds="line">${opt(o.line, [[1, 'Single'], [1.15, '1.15'], [1.3, '1.3 (standard)'], [1.5, '1.5'], [2, 'Double']])}</select></label>
    <label class="chk"><input type="checkbox" data-cds="pocketBox" ${o.pocketBox ? 'checked' : ''}> Box around pockets</label>
    <label><span class="lbl">Pocket box line</span><select data-cds="pocketW">${opt(o.pocketW, [[1, 'Thin'], [2, 'Medium'], [3, 'Thick (standard)'], [4, 'Extra thick']])}</select></label>
    <label class="chk"><input type="checkbox" data-cds="hatDouble" ${o.hatDouble ? 'checked' : ''}> Double underline under hats</label>
    <label><span class="lbl">Analytic color</span><input type="color" data-cds="an" value="${esc(o.an)}"></label>
    <label><span class="lbl">Undertag color</span><input type="color" data-cds="ut" value="${esc(o.ut)}"></label>
    <p class="note">The highlight color is in Settings → Look (blue by default). These change how docs look here; Word files keep the standard styles.</p>
    <div class="actions"><button class="btn" id="cxDSReset">Back to standard</button><button class="btn solid" onclick="closeDrawer()">Done</button></div>`, 'cxdocset');
  const put = (k, v) => { S.settings.cutDoc = { ...cxDocSet(), [k]: v }; save(); const ed = cxEd(); if (ed) ed.style.cssText = cxDocVars(); };
  $$('[data-cds]').forEach(el => el.addEventListener(el.type === 'color' ? 'input' : 'change', () => { const k = el.dataset.cds; put(k, el.type === 'checkbox' ? el.checked : el.type === 'color' ? el.value : ['size', 'line', 'pocketW'].includes(k) ? +el.value : el.value); }));
  $('#cxDSReset').onclick = () => { S.settings.cutDoc = {}; save(); const ed = cxEd(); if (ed) ed.style.cssText = cxDocVars(); cxDocSettings(); };
}
function cxSaveAs() {
  const d = cutCur();
  openDrawer(`<div class="lbl">Docs</div><h2>Save as</h2><label><span class="lbl">File name</span><input id="cxSAN" value="${esc(d.name)}"></label>
    <p class="note">Saves a Word file to your Downloads. To add one card to a Word file in your Files folders, use Save to a Word file on the card.</p>
    <div class="actions"><button class="btn solid" id="cxSAGo">Save as Word</button></div>`, 'cxsaveas');
  setTimeout(() => $('#cxSAN').select());
  const go = () => { const n = $('#cxSAN').value.trim(); if (!n) return; d.name = n.slice(0, 80); save(); closeDrawer(); renderCut(); cxDocx(); };
  $('#cxSAGo').onclick = go; $('#cxSAN').onkeydown = e => { if (e.key === 'Enter') go(); };
}
// The guide's macros: text that goes in at the cursor, with the cursor left where you type next.
function cxMacro(m) {
  const ed = cxEd(); if (!ed) return; ed.focus();
  const sel = getSelection(), picked = sel.rangeCount ? sel.toString() : '';
  const [a, b] = { 'm-ext': ['Extend 1NC [', ']: '], 'm-2ac': ['2AC [', ']: '], 'm-q': ['‘', '’'], 'm-br': ['[', ']'], 'm-at': ['[AT: ', ']'] }[m];
  cxSnap(true); $('[data-hint]', ed)?.removeAttribute('data-hint');
  document.execCommand('insertText', false, a + picked + b);
  if (!picked) for (let i = 0; i < b.length; i++) sel.modify('move', 'backward', 'character');
  cx.lastSnap = 0; cxStore();
}
// ⌘/Ctrl+\: Create reference: the card copied as a "for reference" excerpt, smaller, highlighting turned gray.
async function cxReference() {
  const c = cxNeedCard(); if (!c) return; const card = cxCardOf(c);
  const font = 'font-family:' + cardFontStack().replace(/"/g, "'") + ';', who = (card.citeRuns.find(r => r[0] & 2) || [0, card.tag])[1].trim();
  const run = ([f, t]) => `<span style="font-size:${f & 1 ? 8 : 6}pt;${f & 1 ? 'text-decoration:underline;' : ''}${f & 2 ? 'font-weight:bold;' : ''}${f & 4 ? 'background:#d9d9d9;' : ''}">${esc(t)}</span>`;
  const html = `<div style="${font}"><p style="${font}margin:0;font-size:11pt"><b>&lt;&lt;${esc(who)} FOR REFERENCE&gt;&gt;</b></p><p style="${font}margin:0">${cardCiteHTML(card, true)}</p>` + cardParas(card.runs).map(p => `<p style="${font}margin:0">${p.map(run).join('')}</p>`).join('') + '</div>';
  const text = `<<${who} FOR REFERENCE>>\n` + card.cite + '\n' + card.runs.map(r => r[1]).join('');
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); toast('Copied as a reference. Paste it where it goes.'); }
  catch { toast('Couldn’t copy'); }
}
// Zoom in steps of 10%, from 30% to 300%, without redrawing the doc (it keeps your place).
const CX_ZMIN = 0.3, CX_ZMAX = 3;
function cxZoom(z) {
  const v = cx.view = cx.view || { outline: true, page: false, read: false, zoom: 1 };
  v.zoom = Math.round(Math.min(CX_ZMAX, Math.max(CX_ZMIN, z)) * 10) / 10;
  S.settings.cutView = { outline: v.outline, page: v.page, zoom: v.zoom }; save();
  const pg = $('#v-cut .cxpage'); if (pg) pg.style.zoom = v.zoom;
  const lab = $('#cxZoomV'); if (lab) lab.textContent = Math.round(v.zoom * 100) + '%';
}
const cxZoomBy = d => cxZoom(((cx.view && cx.view.zoom) || 1) + d);
function cxView(k, val) {
  const v = cx.view = cx.view || { outline: true, page: false, read: false, zoom: 1 };
  if (k === 'zoom') return cxZoom(val); v[k] = !v[k];
  S.settings.cutView = { outline: v.outline, page: v.page, zoom: v.zoom }; save();
  cx.docId = ''; renderCut();
  if (k === 'read') toast(v.read ? 'Read mode: just tags, cites and what’s highlighted. Esc or the Read mode button to edit again.' : 'Back to editing');
}
// The style picker shows the paragraph the cursor is in, and sets it.
function cxStyleOf(b) { if (!b) return 'p'; if (b.tagName === 'H4' && b.classList.contains('an')) return 'an'; return CX_BLOCK[b.tagName] ? b.tagName.toLowerCase() : 'p'; }
function cxSetStyle(k) {
  if (k === 'an') return cxHeading(4, true);
  if (k === 'p') { const b = cxCaretBlock(), st = cxStyleOf(b); if (st === 'p') return; return st === 'an' ? cxHeading(4, true) : cxHeading(+st[1]); }
  cxHeading(+k[1]);
}
// Flow's ~ when CardMirror isn't open: headings and boxes go to the end of the speech doc here.
function cutSpeechItems(items) {
  const sp = cutOn() && cutDocs().find(x => x.id === S.cutSpeech); if (!sp) return null;
  const tag = { pocket: 'h1', hat: 'h2', block: 'h3', tag: 'h4', analytic: 'h4' };
  sp.html = (sp.html || '').replace(/^<p><br><\/p>$/, '') + items.map(i => { const t = tag[i.role] || 'h4'; return `<${t}${i.role === 'analytic' ? ' class="an"' : ''}>${esc(i.text)}</${t}>`; }).join('');
  sp.updated = Date.now(); save(); if (cxShown() && cx.docId === sp.id) { cx.docId = ''; renderCut(); }
  return sp.name;
}
// What CardMirror's answers mean, for the cutter and Flow's ~.
const CM_WHY = {
  'not-running': 'Open CardMirror first, then send again.',
  'no-doc': 'Open a doc in CardMirror first, then send again.',
  'no-speech': 'Open a doc in CardMirror first, then send again.',
  'old-cardmirror': 'Update CardMirror to send whole cards (or use Copy card and paste).',
  'not-allowed': 'CardMirror is blocking Podium. Allow it in CardMirror: Settings → Plugins → External apps.',
  'inserts-disabled': 'CardMirror is set not to take inserts. Turn on “Accept inserts from external apps” in its Settings → Plugins.',
  'unidentified': 'Update CardMirror, then send again.',
  'doc-readonly': 'That doc is read-only in CardMirror.',
  'target-not-found': 'That doc just closed in CardMirror. Send again.',
  'no-target-doc': 'Open a doc in CardMirror first, then send again.',
  'internal': 'CardMirror didn’t answer in time. Click into its window once, then send again.',
  'bad-response': 'CardMirror didn’t answer in time. Click into its window once, then send again.',
};
async function cxSendCM() {
  const c = cxNeedCard(); if (!c) return; const card = cxCardOf(c);
  if (!card.tag) return toast('Write a tag first');
  card.hl = { pink: 'magenta', gray: 'lightGray', mono: 'cyan' }[hlName()] || hlName();
  const r = await api('POST', './api/cut/cardmirror', { card }).catch(() => ({ ok: false, error: 'not-running' }));
  if (r.ok) toast(r.pending ? 'CardMirror is asking whether to allow Podium. Pick Always Allow and the card goes in.' : `Sent to ${r.title ? '“' + r.title + '”' : 'CardMirror'}.` + cxCheckOff(''), 4000);
  else toast(CM_WHY[r.error] || 'CardMirror didn’t take it (' + (r.error || 'no answer') + ').', 6000);
}
function cxToNote() {
  const c = cxNeedCard(); if (!c) return; const card = cxCardOf(c);
  const list = (S.notes || []).slice().sort((a, b) => (b.updated || 0) - (a.updated || 0));
  openDrawer(`<div class="lbl">Docs</div><h2>Copy to a note</h2>
    <p class="note">The card goes at the end of the note, with its underlining and highlighting.</p>
    <div class="cxnotes"><button class="btn solid" data-cxnote="">+ A new note</button>${list.map(n => `<button class="btn" data-cxnote="${esc(n.id)}">${esc(typeof ntTitle === 'function' ? ntTitle(n) : n.title || 'Untitled')}</button>`).join('')}</div>`, 'cxnote');
  drawer.onclick = e => {
    const b = e.target.closest('[data-cxnote]'); if (!b) return;
    const run = ([f, t]) => { let x = esc(t); if (f & 1) x = `<u>${x}</u>`; if (f & 2) x = `<b>${x}</b>`; if (f & 4) x = `<mark>${x}</mark>`; return x; };
    const html = `<h3>${esc(card.tag || 'Card')}</h3><p>${card.citeRuns.map(run).join('')}</p>` + cardParas(card.runs).map(p => `<p>${p.map(run).join('')}</p>`).join('');
    let n = (S.notes || []).find(x => x.id === b.dataset.cxnote);
    if (!n) { n = { id: uid(), title: card.tag.slice(0, 80) || 'Card', html: '', created: Date.now(), updated: Date.now() }; S.notes = S.notes || []; S.notes.push(n); }
    n.html = (n.html || '') + html; n.updated = Date.now(); save(); closeDrawer();
    toast(`Copied to “${n.title || 'the note'}”`);
  };
}
async function cutFiles() { try { cx.files = await api('GET', './api/cut/files'); if (!cx.folder) cx.folder = cx.files.folders[0]; } catch { cx.files = { folders: [], files: [] }; } }
function cxSaveFile() {
  const c = cxNeedCard(); if (!c) return; const card = cxCardOf(c);
  if (!card.tag) return toast('Write a tag first');
  const fl = cx.files || { folders: [], files: [] };
  openDrawer(`<div class="lbl">Docs</div><h2>Save to a Word file</h2>
    ${fl.folders.length ? `<p class="note">Adds the card to the end of a Word file in your Files folders, or makes a new file. A copy of the file as it was is kept first.</p>
    <label><span class="lbl">Word file (pick one, or type a new name)</span><input id="cxF" list="cxFL" value="${esc(cx.file || '')}" autocomplete="off" spellcheck="false"></label>
    <datalist id="cxFL">${fl.files.map(f => `<option value="${esc(f)}">`).join('')}</datalist>
    <label><span class="lbl">Folder, for a new file</span><select id="cxFo">${fl.folders.map(f => `<option value="${esc(f)}" ${f === cx.folder ? 'selected' : ''}>${esc(f.split(/[\\/]/).slice(-2).join('/'))}</option>`).join('')}</select></label>
    <div class="actions"><button class="btn solid" id="cxFGo">Save</button></div>` : `<p class="note">To save cards into Word files, add your folders on the Files page first. Or use Doc → Save as Word for the whole doc.</p><div class="actions"><button class="btn" onclick="closeDrawer();go('files')">Go to Files</button></div>`}`, 'cxsave');
  if (!fl.folders.length) return;
  $('#cxFGo').onclick = async () => {
    let f = $('#cxF').value.trim(); if (!f) return $('#cxF').focus();
    if (!fl.files.includes(f)) {
      const dir = $('#cxFo').value; cx.folder = dir;
      if (!/[\\/]/.test(f)) f = dir + (dir.includes('\\') ? '\\' : '/') + f.replace(/[\\/:*?"<>|]/g, '-');
      if (!/\.docx$/i.test(f)) f += '.docx';
    }
    const r = await api('POST', './api/cut/save', { card, file: f, block: f.split(/[\\/]/).pop().replace(/\.docx$/i, '') }).catch(() => ({ error: 'Couldn’t reach Podium’s server.' }));
    if (r.error) return toast(r.error, 6000);
    cx.file = r.file; const name = r.file.split(/[\\/]/).pop(); closeDrawer();
    toast((r.created ? `Made ${name} with your card.` : `Added the card to the end of ${name}.`) + cxCheckOff(name), 5000);
    cutFiles();
  };
}
// Cite details: write the cite again from its parts.
function cxDetails() {
  const c = cxNeedCard(); if (!c) return;
  openDrawer(`<div class="lbl">Docs</div><h2>Cite details</h2>
    <p class="note">Fill these in and the cite under the tag is written again, with the author and year as the cite.</p>
    <label><span class="lbl">Authors (one per line)</span><textarea id="cdA" rows="2"></textarea></label>
    <label><span class="lbl">Qualifications</span><input id="cdQ" placeholder="Professor of economics at …"></label>
    <label><span class="lbl">Date</span><input id="cdD" placeholder="2026-03-14"></label>
    <label><span class="lbl">Title</span><input id="cdT"></label>
    <label><span class="lbl">Site or journal</span><input id="cdS"></label>
    <label><span class="lbl">Link</span><input id="cdU"></label>
    <label><span class="lbl">Your initials (added to every cite; also in Settings → Cards)</span><input id="cdI" value="${esc(cxCite())}"></label>
    <div class="actions"><button class="btn solid" id="cdGo">Write the cite</button></div>`, 'cxcite');
  const old = c.cite ? c.cite.textContent : ''; const url = (old.match(/https?:\/\/\S+?(?=[\],\s]|$)/) || [])[0]; if (url) $('#cdU').value = url;
  $('#cdGo').onclick = () => {
    S.settings.cutInitials = $('#cdI').value.trim();
    const src = { authors: $('#cdA').value.split('\n').map(s => s.trim()).filter(Boolean), quals: $('#cdQ').value.trim(), date: $('#cdD').value.trim(), title: $('#cdT').value.trim(), site: $('#cdS').value.trim(), url: $('#cdU').value.trim() };
    if (!c.tag.isConnected) return closeDrawer();
    cxSnap(true);
    let p = c.cite; if (!p) { p = document.createElement('p'); c.tag.after(p); }
    cxSetRuns(p, cutCiteOf(src).map(([f, t]) => [f & 2 ? 8 : 0, t])); cx.lastSnap = 0; cxStore(); closeDrawer(); toast('Cite written');
  };
}
function cxPrevCite() {
  cxDo(() => {
    const c = cxCardHere(); if (!c) { toast('Click in a card first'); return false; }
    let t = c.tag.previousElementSibling; while (t && !(t.tagName === 'H4' && !t.classList.contains('an'))) t = t.previousElementSibling;
    const prev = t && cxCardAt(t); if (!prev || !prev.cite) { toast('No card with a cite above this one'); return false; }
    if (c.cite) c.cite.innerHTML = prev.cite.innerHTML; else c.tag.insertAdjacentHTML('afterend', prev.cite.outerHTML);
  });
}
// Alt+Shift+F8: the selected card text becomes a new card under this one, with the same tag and cite.
function cxExtract() {
  const sel = cxGetSel(), c = cxCardHere();
  if (!sel || !c || (sel.a[0] === sel.b[0] && sel.a[1] === sel.b[1])) return toast('Select card text first');
  const blocks = [...cxEd().children], out = [];
  for (let i = sel.a[0]; i <= sel.b[0]; i++) {
    const b = blocks[i]; if (!c.body.includes(b)) continue;
    const s = i === sel.a[0] ? sel.a[1] : 0, e = i === sel.b[0] ? sel.b[1] : Infinity, rs = []; let k = 0;
    for (const [f, t] of cxRuns(b)) for (const ch of t) { if (k >= s && k < e) rs.push([f, ch]); k++; }
    if (rs.length) out.push(rs);
  }
  if (!out.length) return toast('Select card text (not the tag or cite)');
  cxSnap(true);
  const html = c.tag.outerHTML + (c.cite ? c.cite.outerHTML : '') + out.map(rs => { const p = document.createElement('p'); cxSetRuns(p, rs); return p.outerHTML; }).join('');
  c.all[c.all.length - 1].insertAdjacentHTML('afterend', html); cx.lastSnap = 0; cxStore(); cxOutline(); toast('Made a new card from the selection, under this one');
}
// The doc as Word paragraphs: { level 0–4, an, runs }
function cxParas(root) {
  const n = { lo: 0, la: 0 }, out = [];
  for (const b of (root || cxEd()).children) {
    if (b.tagName === 'TABLE') { out.push({ table: [...b.rows].map(r => [...r.cells].map(c => c.innerText.replace(/\n+$/, ''))) }); n.lo = n.la = 0; continue; }
    if (b.classList.contains('cximg')) { const im = b.querySelector('img'); if (im) out.push({ img: im.getAttribute('src'), w: im.naturalWidth || +im.dataset.w || 400, h: im.naturalHeight || +im.dataset.h || 300 }); continue; }
    const p = { level: CX_BLOCK[b.tagName] || 0, an: b.classList.contains('an'), runs: CX_BLOCK[b.tagName] ? [[0, b.textContent.trim()]] : cxRuns(b) };
    const ls = ['lo', 'la', 'lu'].find(c => b.classList.contains(c));
    for (const k of ['lo', 'la']) if (ls !== k) n[k] = 0;
    if (ls) { p.list = ls; p.prefix = ls === 'lu' ? '•\t' : ls === 'lo' ? ++n.lo + '.\t' : String.fromCharCode(96 + ((n.la++ % 26) + 1)) + ')\t'; }
    if (b.dataset.cm) p.cm = b.dataset.cm;
    if (p.runs.some(r => r[1].trim())) out.push(p);
  }
  return out;
}
// The Word file for a doc: {name, blob}, or nothing after saying why.
async function cxDocxFile(docId, mode) {
  const d = docId ? cutDocs().find(x => x.id === docId) : cutCur();
  if (!d) return toast('Make a doc your speech doc first (☆ Speech doc)');
  let paras;
  if (d.id === cx.docId && cxEd()) paras = cxParas();
  else { const box = document.createElement('div'); box.innerHTML = d.html || ''; paras = cxParas(box); }
  let name = d.name || 'Cards';
  if (mode === 'send') { // what the judge and the other team get: no analytics, undertags or comments
    paras = paras.filter(p => !p.an && p.level !== 5).map(p => p.runs ? { ...p, cm: undefined, runs: p.runs.map(([f, t]) => [f & ~4096, t]) } : p);
    name = 'SEND ' + name;
  }
  const r = await fetch('./api/cut/docx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: name, paras, hl: (HL_COLORS[hlName()] || [])[1] || 'cyan' }) }).catch(() => null);
  if (!r || !r.ok) return toast('Couldn’t make the Word file');
  return { name: name.replace(/[\\/:*?"<>|]/g, '-') + '.docx', blob: await r.blob() };
}
async function cxDocx(docId, mode) {
  const f = await cxDocxFile(docId, mode); if (!f) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Downloaded');
}
async function cxCopyAll() {
  const ed = cxEd(), font = 'font-family:' + cardFontStack().replace(/"/g, "'") + ';';
  const sz = { H1: 26, H2: 22, H3: 16, H4: 13 };
  const html = `<div style="${font}">` + [...ed.children].map(b => CX_BLOCK[b.tagName] ? `<${b.tagName.toLowerCase()} style="${font}font-size:${sz[b.tagName]}pt;margin:0">${esc(b.textContent)}</${b.tagName.toLowerCase()}>`
    : `<p style="${font}margin:0">${cxRuns(b).map(([f, t]) => `<span style="font-size:${f & 8 ? 13 : f & 16 ? 8 : 11}pt;${f & 1 ? 'text-decoration:underline;' : ''}${f & 10 ? 'font-weight:bold;' : ''}${(f & 3) === 3 ? 'border:1pt solid #000;' : ''}${f & 4 ? 'background:#ffff00;' : ''}">${esc(t)}</span>`).join('')}</p>`).join('') + '</div>';
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([ed.innerText], { type: 'text/plain' }) })]); toast('Copied the whole doc. Paste it into Word or CardMirror.'); }
  catch { toast('Couldn’t copy'); }
}
// Flow it: every tag (with its author and year) and analytic goes into the current speech on the open round.
function cxFlow() {
  if (typeof curFlow !== 'function' || typeof flowDoc !== 'function') return;
  const f = curFlow(); if (!f) { go('flow'); return toast('Start a round first, then Flow it again from Docs'); }
  const items = [];
  for (const b of cxEd().children) {
    const lv = CX_BLOCK[b.tagName], t = b.textContent.replace(/\s+/g, ' ').trim(); if (!t) continue;
    if (!lv) { // a position named on a plain line, under "1NC" or before its first tag
      const prev = items[items.length - 1], next = b.nextElementSibling;
      if (t.length <= 50 && next && CX_BLOCK[next.tagName]) {
        if (prev && prev.head >= 3 && DOC_LABEL.test(prev.text) && !/[.!?]$/.test(t)) prev.text = t;
        else if (docNamed(t)) items.push({ head: docNamed(t), text: t });
      }
      continue;
    }
    if (lv < 4) { items.push({ head: lv, text: t }); continue; }
    const c = b.classList.contains('an') ? null : cxCardAt(b);
    const cite = c && c.cite ? cxRuns(c.cite).filter(([fl]) => fl & 10).map(r => r[1]).join('').trim() : '';
    items.push({ text: t, cite });
  }
  if (!items.some(x => !x.head)) return toast('No tags or analytics in this doc yet');
  const F = fmt(f), curName = (F.speeches[f.cur || 0] || [])[0], ci = Math.max(0, colOf(F, curName));
  const n = flowDoc(f, items, ci, true, true); go('flow'); toast(`Flowed ${n} boxes into ${F.cols[ci] ? F.cols[ci][0] : 'the flow'}`);
}

/* --- events --- */
document.addEventListener('click', e => {
  if (!cxLive()) return;
  const dx = e.target.closest('[data-cxdel]'); if (dx) return cxDelDoc(cutDocs().find(x => x.id === dx.dataset.cxdel));
  const dk = e.target.closest('[data-cxdoc]'); if (dk) { S.cutDocId = dk.dataset.cxdoc; save(); return renderCut(); }
  const of = e.target.closest('[data-cxfold]');
  if (of) {
    const set = cx.olShut = cx.olShut || new Set(), k = of.dataset.cxfold;
    if (k === 'none') set.clear();
    else if (k === 'all') [...cxEd().children].forEach(b => { if (CX_BLOCK[b.tagName] === 1) set.add('1:' + b.textContent.trim().slice(0, 60)); });
    else set.has(k) ? set.delete(k) : set.add(k);
    return cxOutline();
  }
  const dp = e.target.closest('[data-cxdepth]');
  if (dp) { cx.olDepth = +dp.dataset.cxdepth; $$('[data-cxdepth]').forEach(x => x.classList.toggle('on', x === dp)); return cxOutline(); }
  const og = e.target.closest('[data-cxgo]');
  if (og) { // jump there; the row stays picked so ⌘C / ⌘X / ⌘V work on its section (Enter puts the cursor in the doc)
    const b = cxEd().children[+og.dataset.cxgo]; if (b) { b.scrollIntoView({ block: 'start', behavior: 'smooth' }); cx.olSel = +og.dataset.cxgo; $$('.cxoli.sel').forEach(x => x.classList.remove('sel')); og.classList.add('sel'); og.focus(); } return; }
  const om = e.target.closest('[data-cxsecop]'); if (om) { const [op, i] = om.dataset.cxsecop.split(':'); $('#cxOlMenu')?.remove(); return cxSecOp(op, +i); }
  const k = e.target.closest('[data-cxk]');
  if (k) {
    const a = k.dataset.cxk;
    k.closest('details')?.removeAttribute('open');
    if (/^h[1-5]$/.test(a)) return cxHeading(+a[1]);
    if (a === 'an') return cxHeading(4, true);
    if (/^m-/.test(a)) return cxMacro(a);
    if (a === 'ref') return cxReference();
    if (a === 'case') return cxCase();
    if (a === 'extract') return cxExtract();
    if (a === 'plain') return cxPastePlain();
    if (a === 'cond') return cxCondense((S.settings || {}).cutPilcrows);
    if (a === 'shrink') return cxShrink();
    return cxMark(a);
  }
  const li = e.target.closest('[data-cxl]'); if (li) return cxList(li.dataset.cxl);
  const hp = e.target.closest('[data-cxhl]');
  if (hp) { S.settings.hl = hp.dataset.cxhl; save(); applyHl(); hp.closest('details')?.removeAttribute('open'); cx.docId = ''; return renderCut(); }
  const t = e.target.closest('[data-cx]'); if (!t) return;
  t.closest('details')?.removeAttribute('open');
  const a = t.dataset.cx;
  if (a === 'new') return typeof ckTemplates === 'function' ? ckTemplates() : cxNewDoc();
  if (a === 'saveas') return cxSaveAs();
  if (a === 'savespeech') return cxDocx(S.cutSpeech);
  if (a === 'undo' || a === 'redo') return cxUndo(a === 'redo');
  if (a === 'find') return typeof openFind === 'function' && openFind();
  if (a === 'outline' || a === 'read' || a === 'page') return cxView(a);
  if (a === 'cardbar') { S.settings.cutBarHide = !S.settings.cutBarHide; save(); if (!e || !e.target || !e.target.closest('#cxBar, #cxBarTog')) { cx.docId = ''; return renderCut(); } cxBar(); return typeof cxCardStats === 'function' && cxCardStats(); }
  if (a === 'fbig' || a === 'fsmall') { // card text size, the same setting as Doc settings → Card text size
    const sizes = [9, 10, 10.5, 11, 12, 13, 14, 16, 18], cur = +cxDocSet().size || 11, i = sizes.findIndex(n => n >= cur);
    const nx = sizes[Math.max(0, Math.min(sizes.length - 1, (i < 0 ? sizes.length - 1 : i) + (a === 'fbig' ? (sizes[i] === cur ? 1 : 0) : -1)))];
    S.settings.cutDoc = { ...cxDocSet(), size: nx }; save(); const ed = cxEd(); if (ed) ed.style.cssText = cxDocVars(); return toast('Card text ' + nx + ' pt');
  }
  if (a === 'savesend') return cxDocx(cx.docId, 'send');
  if (/^tbl\d+x\d+$/.test(a)) { const [r, c] = a.slice(3).split('x').map(Number); return cxTable(r, c); }
  if (/^tbl/.test(a)) return cxTableEdit(a.slice(3));
  if (a === 'img') return $('#cxImgIn').click();
  if (a === 'comment') return cxComment();
  if (a === 'comments') { cx.hideCm = !cx.hideCm; cx.docId = ''; return renderCut(); }
  if (a === 'marks') { S.settings.cutMarks = !S.settings.cutMarks; save(); cxEd()?.classList.toggle('marks', S.settings.cutMarks); t.classList.toggle('on', S.settings.cutMarks); return t.setAttribute('aria-pressed', S.settings.cutMarks); }
  if (/^zoom/.test(a)) return cxZoom(+a.slice(4));
  if (a === 'zin') return cxZoomBy(0.1);
  if (a === 'zout') return cxZoomBy(-0.1);
  if (a === 'zreset') return cxZoom(1);
  if (a === 'speech') { S.cutSpeech = S.cutSpeech === cx.docId ? '' : cx.docId; save(); cx.docId = ''; return renderCut(); }
  if (a === 'open') return $('#cxFileIn').click();
  if (a === 'docx') return cxDocx();
  if (a === 'copyall') return cxCopyAll();
  if (a === 'flow') return cxFlow();
  if (a === 'del') {
    return cxDelDoc(cutCur());
  }
  if (a === 'fetch') return cxFetch();
  if (a === 'paste') return cxPasteArticle();
  if (a === 'copy') { const c = cxNeedCard(); if (!c) return; const card = cxCardOf(c); return copyCard(card).then(ok => ok && toast('Copied. Paste it into Word or CardMirror.' + cxCheckOff(''))); }
  if (a === 'tospeech') return cxToSpeech();
  if (a === 'tospeechend') return cxToSpeech(true);
  if (a === 'docset') return cxDocSettings();
  if (a === 'link') { if (!cx.view.outline) cxView('outline'); return setTimeout(() => $('#cxUrl')?.focus(), 50); }
  if (a === 'cm') return cxSendCM();
  if (a === 'note') return cxToNote();
  if (a === 'save') return cxSaveFile();
  if (a === 'details') return cxDetails();
  if (a === 'prevcite') return cxPrevCite();
  if (typeof cutCheckDo === 'function') cutCheckDo(a);
});
// Drag the edge of the side pane to resize it; double-click puts it back. Width kept in S.settings.cutSideW.
document.addEventListener('pointerdown', e => {
  const g = e.target.closest && e.target.closest('.cxgrip'); if (!g) return;
  const side = g.previousElementSibling, x0 = e.clientX, w0 = side.offsetWidth;
  e.preventDefault(); g.setPointerCapture(e.pointerId); document.body.classList.add('cxdrag');
  const move = ev => { side.style.width = Math.min(520, Math.max(160, w0 + (ev.clientX - x0) / uiZoom())) + 'px'; };
  const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); document.body.classList.remove('cxdrag'); S.settings.cutSideW = side.offsetWidth; save(); };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
});
document.addEventListener('dblclick', e => { const g = e.target.closest && e.target.closest('.cxgrip'); if (!g) return; g.previousElementSibling.style.width = '240px'; S.settings.cutSideW = 240; save(); });
// keep the toolbar from taking the selection out of the doc
document.addEventListener('mousedown', e => { if (cxLive() && e.target.closest('.cxribbon button, .cxribbon .cxb, .cxzoom button, .cxmenus summary, .cxmenuin button, #cxBar [data-cx], .cxbartog')) e.preventDefault(); });
// one menu open at a time, and a click elsewhere closes it
document.addEventListener('click', e => { if (!cxLive()) return; const m = e.target.closest('.cxmenu'); $$('.cxmenu[open]').forEach(x => { if (x !== m) x.removeAttribute('open'); }); });
document.addEventListener('mouseover', e => { const m = e.target.closest && e.target.closest('.cxmenu'); if (m && !m.open && $('.cxmenu[open]')) { $$('.cxmenu[open]').forEach(x => x.removeAttribute('open')); m.open = true; } });
document.addEventListener('input', e => {
  if (!cxLive()) return;
  if (e.target.id === 'cxName') { const d = cutCur(); d.name = e.target.value.trim().slice(0, 80) || 'Untitled'; save(); const b = $(`[data-cxdoc="${CSS.escape(d.id)}"]`); if (b) b.lastChild.textContent = d.name; return; }
  if (e.target.id === 'cxEd') {
    const ed = cxEd();
    if ([...ed.children].some(b => !CX_BLOCK[b.tagName] && b.tagName !== 'P') || [...ed.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())) { const s = cxGetSel(); cxNormAll(); cxSetSel(s); }
    cxStore(); cxStat();
  }
});
document.addEventListener('beforeinput', e => {
  if (e.target.id !== 'cxEd') return;
  if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); return cxUndo(e.inputType === 'historyRedo'); }
  if (/^format/.test(e.inputType)) { e.preventDefault(); const m = { formatBold: 'b', formatUnderline: 'u' }[e.inputType]; if (m) cxMark(m); return; }
  $('[data-hint]', cxEd())?.removeAttribute('data-hint');
  cxSnap(false);
});
document.addEventListener('paste', e => {
  if (e.target.closest && !e.target.closest('#cxEd')) return;
  e.preventDefault();
  const dt = e.clipboardData, text = dt.getData('text/plain'), html = dt.getData('text/html');
  const plain = cx.plain; cx.plain = false;
  if (!plain && html) { const h = cxFromHTML(html); if (h) return cxInsertHTML(h); }
  const one = !/\n\s*\n/.test(text.trim()) && !/\n/.test(text.trim()) ? text : null;
  cxInsertHTML(cxPlainHTML(text), one);
});
document.addEventListener('change', e => { const f = e.target.closest && e.target.closest('[data-cxfont]'); if (!f) return; S.settings.cutDoc = { ...cxDocSet(), font: f.value }; save(); const ed = cxEd(); if (ed) { ed.style.cssText = cxDocVars(); ed.focus(); } });
document.addEventListener('change', e => {
  if (e.target.id === 'cxFileIn') { [...e.target.files].slice(0, 40).forEach(cxOpenFile); e.target.value = ''; } // several at once: each Word file becomes a doc
  if (e.target.id === 'cxImgIn') { cxPicture(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'cxPart') cx.part = e.target.value;
  if (e.target.id === 'cxWpm') { S.settings.cutWpm = +e.target.value; save(); cxCardStats(); }
  if (e.target.id === 'cxStyle') { const k = e.target.value; cxEd().focus(); cxSetStyle(k); }
});
document.addEventListener('selectionchange', () => {
  if (!cutHere()) return;
  const b = cxCaretBlock(); if (!b) return;
  cx.lastBlock = b;
  const k = cxStyleOf(b); $$('#v-cut .cxgrid.g3 .cxsty').forEach(x => x.classList.toggle('on', x.dataset.cxk === k));
  const sp = cutDocs().find(x => x.id === S.cutSpeech); if (sp && sp.id === cx.docId) sp.caret = [...cxEd().children].indexOf(b);
  const c = cxCardAt(b); if (c && cx.lastCard && c.tag === cx.lastCard.tag) return;
  if (c || !cx.lastCard || !cx.lastCard.tag.isConnected) { cx.lastCard = c; cxBar(); cxCardStats(); }
});
document.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey) || !cutHere() || !e.target.closest || !e.target.closest('#cxCanvas')) return;
  e.preventDefault(); cxZoomBy(e.deltaY > 0 ? -0.1 : 0.1);
}, { passive: false });
document.addEventListener('keydown', e => {
  if (!cutHere() || drawer.classList.contains('on')) return;
  if (e.key === 'Enter' && e.target.id === 'cxUrl') { e.preventDefault(); return cxFetch(); }
  if (e.key === 'Enter' && e.target.id === 'cxName') { e.preventDefault(); return cxEd().focus(); }
  const mod = e.metaKey || e.ctrlKey, K = e.key, k = K.length === 1 ? K.toLowerCase() : K;
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  // doc keys work anywhere on the page
  if (mod && !e.altKey && !e.shiftKey && k === 'n' && (!CX_MAC || e.metaKey)) { stop(); return typeof ckTemplates === 'function' ? ckTemplates() : cxNewDoc(); }
  if (mod && !e.altKey && !e.shiftKey && k === 'o' && (!CX_MAC || e.metaKey)) { stop(); return $('#cxFileIn').click(); }
  if (mod && !e.altKey && e.shiftKey && k === 'm') { stop(); return cxComment(); }
  if (mod && (e.code === 'KeyS')) { stop(); return e.altKey ? cxDocx(S.cutSpeech) : e.shiftKey ? cxSaveAs() : cxDocx(); }
  // zoom (⌥/Alt with - = 0; ⌘- is the whole window's zoom) and read mode (⌥/Alt+R), anywhere on the page
  if (e.altKey && !mod && (e.code === 'Minus' || e.code === 'NumpadSubtract')) { stop(); return cxZoomBy(-0.1); }
  if (e.altKey && !mod && (e.code === 'Equal' || e.code === 'NumpadAdd')) { stop(); return cxZoomBy(0.1); }
  if (e.altKey && !mod && (e.code === 'Digit0' || e.code === 'Numpad0')) { stop(); return cxZoom(1); }
  if (e.altKey && !mod && !e.shiftKey && e.code === 'KeyR') { stop(); return cxView('read'); }
  if (cx.view && cx.view.read) {
    if (e.target.closest('input,select,textarea,button,summary')) return;
    if (K === 'Escape') { stop(); cxView('read'); }
    else if (K === ' ' || K === 'Enter') { stop(); cxReadMark(e.shiftKey ? -1 : 1); }
    else if (K === 'Tab' && !mod) { stop(); cxDropMark(); }
    return;
  }
  if (e.target.id !== 'cxEd') return;
  // the guide's macros: Ctrl (on a Mac, Control rather than ⌘)
  if (e.ctrlKey && !e.metaKey && !e.altKey) {
    const L = (e.code || '').replace(/^Key/, ''), sh = e.shiftKey, win = !CX_MAC;
    const m = L === 'L' && !sh ? 'm-ext' : L === 'T' && !sh ? 'm-2ac' : L === 'E' && !sh ? 'm-br' : L === 'R' && sh === win ? 'm-q' : L === 'A' && sh === win ? 'm-at' : '';
    if (m) { stop(); return cxMacro(m); }
  }
  if (mod && !e.altKey && k === 'z') { stop(); return cxUndo(e.shiftKey); }
  if (mod && !e.altKey && k === 'y') { stop(); return cxUndo(true); }
  if (mod && !e.altKey && k === 'u') { stop(); return cxMark('u'); }
  if (mod && !e.altKey && k === 'b') { stop(); return cxMark('b'); }
  if (mod && !e.altKey && (e.code === 'Slash' || k === '8')) { stop(); return cxShrink(); }
  if (mod && !e.altKey && e.code === 'Backslash') { stop(); return cxReference(); }
  if (mod && !e.altKey && e.code === 'BracketRight') { stop(); return cxHeading(4, true); }
  if (mod && !e.altKey && e.code === 'Quote') { stop(); return cxToSpeech(true); }
  if (K === 'F1') { stop(); return e.altKey && e.shiftKey ? cxExtract() : e.altKey ? cxPrevCite() : cxMark('c'); }
  if (K === 'F2') { stop(); return cxPastePlain(); }
  if (K === 'F3') { stop(); return e.shiftKey ? cxCase() : cxCondense(e.altKey ? false : mod ? true : (S.settings || {}).cutPilcrows); }
  const hd = { F4: 3, F5: 2, F6: 1, F7: 4 }[K];
  if (hd) { stop(); return cxHeading(hd); }
  if (K === 'F8' && mod) { stop(); return cxHeading(5); }
  const op = { F8: 'h', F9: 'u', F10: 'e', F11: 'h', F12: 'x' }[K];
  if (op) { stop(); return cxMark(op); }
  if (K === '`' && !mod && !e.altKey) { stop(); return cxToSpeech(false); }
  if (K === 'Escape') { cxEd().blur(); }
}, true);
RENDERERS.cut = renderCut;
