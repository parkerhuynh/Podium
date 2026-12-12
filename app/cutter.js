/* ---------------- Card cutter: a Verbatim-style evidence editor, with no AI ---------------- */
// Its own page (sidebar → Research → Card cutter; Settings → Pages turns it off). Each cut file is a document of
// Pockets, Hats, Blocks and cards (a tag, its cite, the card text), edited in place with the keys debaters already
// know: F4–F7 headings, F8 cite, F9 underline, F10 emphasis, F11 highlight, F12 clear, F2 paste plain, F3 condense.
// It works with the rest of Podium: Card search and Files add cards to it, Flow's ~ can send to its speech doc,
// "Flow it" puts the doc's tags on the flow, cards go to Notes, Word files and CardMirror, and the whole doc downloads
// as a Word file. Plain code on this computer: it uses none of your Claude plan.
VIEWS.push('cut');
const cx = ui.cx = ui.cx || { undo: [], redo: [], lastSnap: 0, plain: false, busy: false, files: null, docId: '', outlineT: 0 };
const cutOn = () => (S.settings || {}).cutter !== false;
const cutDocs = () => (S.cutDocs = Array.isArray(S.cutDocs) ? S.cutDocs : []);
const cutHere = () => ui.view === 'cut' && !!$('#cxEd');
const CX_BLOCK = { H1: 1, H2: 2, H3: 3, H4: 4 };
const CX_NAMES = { 1: 'Pocket', 2: 'Hat', 3: 'Block', 4: 'Tag' };
// inline flags, as on cards elsewhere in Podium: 1 underline, 2 bold (with underline: emphasis), 4 highlight; and here 8 cite, 16 shrunk
const CX_CLS = [[1, 'u'], [2, 'b'], [4, 'hl'], [8, 'ct'], [16, 'sm']];
const cxCls = f => CX_CLS.filter(([b]) => f & b).map(([, c]) => c).join(' ');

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
  d.html = ed.innerHTML; d.updated = Date.now(); save();
  clearTimeout(cx.outlineT); cx.outlineT = setTimeout(cxOutline, 300);
}

/* --- runs: a paragraph as [[flags, text]] and back --- */
function cxNodeFlags(node, block) {
  let f = 0;
  for (let el = node.parentElement; el && el !== block; el = el.parentElement) {
    if (el.dataset && el.dataset.set != null) return +el.dataset.set | f;
    const cl = el.classList;
    if (cl) for (const [b, c] of CX_CLS) if (cl.contains(c)) f |= b;
    const t = el.tagName, st = el.getAttribute && el.getAttribute('style') || '';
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
    if (!CX_BLOCK[n.tagName] && n.tagName !== 'P') {
      if (n.tagName === 'BR') { n.remove(); continue; }
      const p = document.createElement(/^H[56]$/.test(n.tagName) ? 'h4' : 'p'); p.innerHTML = n.innerHTML; n.replaceWith(p);
    }
  }
  for (const b of ed.children) { if (b.querySelector('p,div,h1,h2,h3,h4,h5,h6,li')) { b.innerHTML = esc(b.textContent); } cxNorm(b); }
  if (!ed.children.length) ed.innerHTML = '<p><br></p>';
}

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
function cxMark(op) {
  cxDo(sel => {
    if (!sel) { toast('Click in the doc first'); return false; }
    const collapsed = sel.a[0] === sel.b[0] && sel.a[1] === sel.b[1];
    if (collapsed) { if (op === 'h') { toast('Select the words to highlight'); return false; } sel = cxWordSel(sel); if (!sel) return false; }
    const blocks = [...cxEd().children], spans = [];
    for (let i = sel.a[0]; i <= sel.b[0]; i++) if (blocks[i] && blocks[i].tagName === 'P') spans.push([i, i === sel.a[0] ? sel.a[1] : 0, i === sel.b[0] ? sel.b[1] : Infinity]);
    if (!spans.length) { toast('That works on card text, not headings'); return false; }
    // look at what's there now, to toggle
    const fl = [];
    for (const [i, s, e] of spans) { let k = 0; for (const [f, t] of cxRuns(blocks[i])) { for (const ch of t) { if (k >= s && k < e && /\S/.test(ch)) fl.push(f); k++; } } }
    const all = test => fl.length && fl.every(test);
    const fn = op === 'x' ? (all(f => !(f & ~4)) ? () => 0 : f => f & 4)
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
// The card the cursor is in: its tag and every paragraph under it, up to the next heading.
function cxCardAt(block) {
  const ed = cxEd(); if (!ed || !block) return null;
  let t = block; while (t && t.tagName === 'P') t = t.previousElementSibling;
  if (!t || t.tagName !== 'H4') return null;
  const body = []; for (let n = t.nextElementSibling; n && n.tagName === 'P'; n = n.nextElementSibling) body.push(n);
  return { tag: t, cite: body[0] || null, body: body.slice(1), all: [t, ...body] };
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
      const n = document.createElement(back ? 'p' : tag); if (!back && analytic) n.className = 'an';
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
  if (!cutOn()) return toast('Turn on the Card cutter in Settings → Pages first');
  const d = docId ? cutDocs().find(x => x.id === docId) : cutCur(); if (!d) return;
  const html = cards.map(cxCardHTML).join('');
  if (cutHere() && cx.docId === d.id) { cxSnap(true); cxEd().insertAdjacentHTML('beforeend', html); cxStore(); }
  else { d.html = (d.html || '').replace(/^<p><br><\/p>$/, '') + html; d.updated = Date.now(); save(); }
  toast(`Added ${cards.length === 1 ? 'the card' : cards.length + ' cards'} to “${d.name}” in Card cutter`);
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
  if (!cutOn()) { v.innerHTML = `<header class="vh"><div><div class="lbl">Research</div><h1>Card cutter</h1></div></header><div class="empty">The Card cutter is off. <button class="link" onclick="ui.setTab='pages';openAppSettings()">Turn it on in Settings → Pages</button></div>`; return; }
  const d = cutCur();
  const fresh = !cxEd() || cx.docId !== d.id;
  if (!fresh && v.contains(document.activeElement) && document.activeElement !== v) { cxBar(); cxOutline(); cxStat(); return; }
  const keep = cxEd() && cx.docId === d.id ? cxGetSel() : null;
  v.innerHTML = `<div class="cxwrap">
    <aside class="cxside" aria-label="Cut files and outline">
      <div class="cxdocs">${cutDocs().map(x => `<button class="cxdoc ${x.id === d.id ? 'on' : ''}" data-cxdoc="${esc(x.id)}" title="${esc(x.name)}">${x.id === S.cutSpeech ? '<span class="cxstar" title="Speech doc">★</span>' : ''}${esc(x.name)}</button>`).join('')}
        <button class="cxdoc cxnew" data-cx="new">+ New doc</button></div>
      <div class="lbl cxolh">Outline</div><nav class="cxol" id="cxOl"></nav>
    </aside>
    <div class="cxmain">
      <header class="cxhead">
        <input id="cxName" class="cxname" value="${esc(d.name)}" aria-label="Doc name" spellcheck="false">
        <div class="cxdocacts">
          <button class="btn ${d.id === S.cutSpeech ? 'solid' : ''}" data-cx="speech" title="Mark this as your speech doc: \` sends the card under your cursor here, and Flow’s ~ can too">${d.id === S.cutSpeech ? '★ Speech doc' : '☆ Make speech doc'}</button>
          <details class="fmenu"><summary class="btn">File ▾</summary><div class="fmenuin" role="menu">
            <button role="menuitem" data-cx="open">Open a Word, PDF or text file…</button>
            <button role="menuitem" data-cx="docx">Download as Word (.docx)</button>
            <button role="menuitem" data-cx="copyall">Copy the whole doc</button>
            <button role="menuitem" data-cx="flow">Flow it: tags into this speech on Flow</button>
            <button role="menuitem" data-cx="del">Delete this doc</button>
          </div></details>
          <input id="cxFileIn" type="file" accept=".docx,.pdf,.txt,.md,.html,.htm" hidden>
        </div>
      </header>
      <div class="cutsrc cxsrc">
        <input id="cxUrl" type="url" placeholder="Paste a link to an article or PDF: it comes in as a new card with its cite written" autocomplete="off" spellcheck="false" aria-label="Link to an article">
        <button class="btn solid" data-cx="fetch" ${cx.busy ? 'disabled' : ''}>${cx.busy ? 'Getting it…' : 'Get article'}</button>
        <button class="btn" data-cx="paste" title="Paste an article’s text as a new card">Paste article</button>
      </div>
      <div class="cxtools" role="toolbar" aria-label="Cutting">
        <span class="cxgrp"><button class="btn" data-cxk="h1" title="Pocket (F4)">Pocket <kbd>F4</kbd></button><button class="btn" data-cxk="h2" title="Hat (F5)">Hat <kbd>F5</kbd></button><button class="btn" data-cxk="h3" title="Block (F6)">Block <kbd>F6</kbd></button><button class="btn" data-cxk="h4" title="Tag (F7)">Tag <kbd>F7</kbd></button></span>
        <span class="cxgrp"><button class="btn" data-cxk="c" title="Cite: author and date (F8)"><b>Cite</b> <kbd>F8</kbd></button><button class="btn" data-cxk="u" title="Underline (F9)"><u>Underline</u> <kbd>F9</kbd></button><button class="btn" data-cxk="e" title="Emphasis (F10)"><b class="cutemph">Emphasis</b> <kbd>F10</kbd></button><button class="btn" data-cxk="h" title="Highlight (F11)"><span class="cuthl">Highlight</span> <kbd>F11</kbd></button><button class="btn" data-cxk="x" title="Clear formatting (F12)">Clear <kbd>F12</kbd></button></span>
        <span class="cxgrp"><button class="btn" data-cxk="plain" title="Paste as plain text (F2)">Paste plain <kbd>F2</kbd></button><button class="btn" data-cxk="cond" title="Condense paragraphs (F3)">Condense <kbd>F3</kbd></button><button class="btn" data-cxk="shrink" title="Shrink what isn’t underlined (${MODK}8)">Shrink <kbd>${MODK}8</kbd></button></span>
        <span class="grow"></span><span class="lbl" id="cxStat"></span>
      </div>
      <div class="cxpaper"><div id="cxEd" class="cxed cmcard" contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true" aria-label="Cut file. F4 to F7 make headings, F8 to F12 format, F2 pastes plain, F3 condenses."></div></div>
      <div class="cxcardbar" id="cxBar"></div>
    </div>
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
  let cards = 0, hl = 0; for (const b of ed.children) { if (b.tagName === 'H4' && !b.classList.contains('an')) cards++; }
  for (const s of ed.querySelectorAll('.hl')) hl += (s.textContent.match(/\S+/g) || []).length;
  el.textContent = `${cards} card${cards === 1 ? '' : 's'}${hl ? ` · ${hl} word${hl === 1 ? '' : 's'} highlighted · about ${Math.max(1, Math.round(hl / 4.5))} s to read` : ''}`;
}
function cxOutline() {
  const ol = $('#cxOl'), ed = cxEd(); if (!ol || !ed) return;
  const items = [...ed.children].map((b, i) => [b, i]).filter(([b]) => CX_BLOCK[b.tagName]);
  ol.innerHTML = items.length ? items.slice(0, 1500).map(([b, i]) => `<button class="cxoli l${CX_BLOCK[b.tagName]}${b.classList.contains('an') ? ' an' : ''}" data-cxgo="${i}">${esc(b.textContent.trim() || '(empty ' + CX_NAMES[CX_BLOCK[b.tagName]].toLowerCase() + ')')}</button>`).join('')
    : '<p class="note">Headings and tags show here. F4 Pocket, F5 Hat, F6 Block, F7 Tag.</p>';
}
// The bar under the doc: what you can do with the card under the cursor.
function cxBar() {
  const bar = $('#cxBar'); if (!bar) return;
  const c = cxCardHere(), name = c ? (c.tag.textContent.trim() || 'Untitled card') : '';
  const lists = (S.fileLists || []).flatMap(l => l.parts.filter(p => !p.done).map(p => [`${l.id}:${p.id}`, `${l.name}: ${p.text}`]));
  bar.innerHTML = c ? `<span class="lbl cxbarname" title="${esc(name)}">This card: ${esc(name.slice(0, 60))}</span>
      <button class="btn solid" data-cx="copy">Copy card</button>
      <button class="btn" data-cx="tospeech" title="Send to your speech doc (\`)">To speech doc <kbd>\`</kbd></button>
      <button class="btn" data-cx="cm" title="Send the card to your CardMirror speech doc">Send to CardMirror</button>
      <button class="btn" data-cx="note">Copy to a note</button>
      <button class="btn" data-cx="save">Save to a Word file…</button>
      <button class="btn" data-cx="details" title="Rebuild the cite from the author, date, title and link">Cite details</button>
      <button class="link" data-cx="prevcite" title="Use the cite of the card above (Alt+F8)">Cite from card above</button>
      ${lists.length ? `<select id="cxPart" aria-label="Check off a part of a file checklist"><option value="">Check off a checklist part (optional)</option>${lists.map(([k, n]) => `<option value="${k}" ${k === cx.part ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}`
    : `<span class="lbl">Click in a card for its options. Select text in a card and press Alt+Shift+F8 to make a new card from it.</span>`;
}

/* --- articles in --- */
function cutCiteOf(src) {
  const last = n => String(n).replace(/\(.*?\)/g, '').replace(/,.*$/, '').trim().split(/\s+/).filter(w => !/^(jr\.?|sr\.?|ii|iii|iv|phd|md)$/i.test(w)).pop() || '';
  const date = d => { if (!d) return ''; const t = new Date(/^\d{4}-\d\d-\d\d$/.test(d) ? d + 'T12:00:00' : d); return isNaN(t) ? String(d) : `${t.getMonth() + 1}-${t.getDate()}-${t.getFullYear()}`; };
  const a = (src.authors || []).filter(Boolean), y = (date(src.date).match(/(\d{4})$/) || [, 'ND'])[1].slice(-2);
  const who = a.length === 0 ? (src.site || 'Unknown') : a.length === 1 ? last(a[0]) : a.length === 2 ? `${last(a[0])} & ${last(a[1])}` : `${last(a[0])} et al.`;
  const parts = [a.join(', ') + (src.quals ? ', ' + src.quals : ''), src.title ? `“${String(src.title).replace(/[.,]$/, '')}”` : '', src.site, date(src.date), src.url].filter(Boolean);
  const ini = cxCite().trim();
  return [[2, `${who} ${y}`], [0, ` [${parts.join(', ')}]${ini ? ' ' + ini : ''}`]];
}
function cxArticle(src, paras, runs) {
  if (!cutHere()) go('cut');
  const card = { tag: '', citeRuns: cutCiteOf(src), runs: [] };
  paras.forEach((t, i) => { if (i) card.runs.push([0, '\n']); if (runs && runs[i] && runs[i].length) card.runs.push(...runs[i]); else card.runs.push([0, t]); });
  const html = cxCardHTML(card).replace(/ class="sm"/g, '').replace(/ class="([^"]*?) sm"/g, ' class="$1"');
  $('[data-hint]', cxEd())?.remove();
  const tag = cxInsertAfterCard(html);
  cxStore(); cxOutline();
  if (tag) { tag.scrollIntoView({ block: 'center' }); const r = document.createRange(); r.selectNodeContents(tag); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); cxEd().focus(); }
  toast(`Got ${paras.length} paragraphs. Type the tag, then cut.${src.authors && src.authors.length ? '' : ' No author found: fix the cite or use Cite details.'}`, 5000);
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
  openDrawer(`<div class="lbl">Card cutter</div><h2>Paste an article</h2>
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
  const flush = () => { const shrink = card.some(r => r.some(([f]) => f & 1)); for (const rs of card) h += `<p>${cxRunsHTML(rs.map(([f, t]) => [(f & 7) | (shrink && !(f & 1) ? 16 : 0), t]))}</p>`; card = []; };
  for (const p of paras) {
    const runs = (p.runs || []).filter(r => r[1]); const text = runs.map(r => r[1]).join('');
    if (p.level >= 1 && p.level <= 4) { flush(); h += `<h${p.level}>${esc(text.replace(/\s+/g, ' ').trim()) || '<br>'}</h${p.level}>`; afterTag = p.level === 4; continue; }
    if (!text.trim()) continue;
    if (afterTag) { flush(); h += `<p>${cxRunsHTML(runs.map(([f, t]) => [f & 2 ? 8 : f & 7, t]))}</p>`; afterTag = false; continue; }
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
        if (/emphasis|cm-emph/.test(cl) || /border\s*:\s*[^;]*solid/i.test(st)) g |= 3;
        if (t === 'MARK' || /highlight|cm-hl/.test(cl) || /background(-color)?\s*:\s*(?!transparent|none|initial|inherit|#fff\b|#ffffff|white|rgba?\(\s*255\s*,\s*255\s*,\s*255)/i.test(st)) g |= 4;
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
function cxToSpeech() {
  const c = cxNeedCard(); if (!c) return;
  const sp = cutDocs().find(x => x.id === S.cutSpeech);
  if (!sp) return toast('Make a doc your speech doc first: open it and press ☆ Make speech doc');
  if (sp.id === cx.docId) return toast('This card is already in your speech doc');
  sp.html = (sp.html || '').replace(/^<p><br><\/p>$/, '') + c.all.map(b => b.outerHTML).join(''); sp.updated = Date.now(); save();
  toast(`Sent to “${sp.name}”.${cxCheckOff('')}`);
}
// Flow's ~ when CardMirror isn't open: headings and boxes go to the end of the speech doc here.
function cutSpeechItems(items) {
  const sp = cutOn() && cutDocs().find(x => x.id === S.cutSpeech); if (!sp) return null;
  const tag = { pocket: 'h1', hat: 'h2', block: 'h3', tag: 'h4', analytic: 'h4' };
  sp.html = (sp.html || '').replace(/^<p><br><\/p>$/, '') + items.map(i => { const t = tag[i.role] || 'h4'; return `<${t}${i.role === 'analytic' ? ' class="an"' : ''}>${esc(i.text)}</${t}>`; }).join('');
  sp.updated = Date.now(); save(); if (cutHere() && cx.docId === sp.id) { cx.docId = ''; renderCut(); }
  return sp.name;
}
async function cxSendCM() {
  const c = cxNeedCard(); if (!c) return; const card = cxCardOf(c);
  if (!card.tag) return toast('Write a tag first');
  const r = await api('POST', './api/cut/cardmirror', { card }).catch(() => ({ ok: false, error: 'not-running' }));
  const why = { 'not-running': 'Open CardMirror first.', 'no-speech': 'Open or make a speech doc in CardMirror first.', 'old-cardmirror': 'Update CardMirror to send whole cards (or use Copy card and paste).' };
  if (r.ok) toast(r.pending ? 'Allow Podium in CardMirror, then send again.' : `Sent to ${r.title || 'your speech doc'}.` + cxCheckOff(''), 4000);
  else toast(why[r.error] || 'CardMirror didn’t take it: ' + (r.error || 'unknown error'), 6000);
}
function cxToNote() {
  const c = cxNeedCard(); if (!c) return; const card = cxCardOf(c);
  const list = (S.notes || []).slice().sort((a, b) => (b.updated || 0) - (a.updated || 0));
  openDrawer(`<div class="lbl">Card cutter</div><h2>Copy to a note</h2>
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
  openDrawer(`<div class="lbl">Card cutter</div><h2>Save to a Word file</h2>
    ${fl.folders.length ? `<p class="note">Adds the card to the end of a Word file in your Files folders, or makes a new file. A copy of the file as it was is kept first.</p>
    <label><span class="lbl">Word file (pick one, or type a new name)</span><input id="cxF" list="cxFL" value="${esc(cx.file || '')}" autocomplete="off" spellcheck="false"></label>
    <datalist id="cxFL">${fl.files.map(f => `<option value="${esc(f)}">`).join('')}</datalist>
    <label><span class="lbl">Folder, for a new file</span><select id="cxFo">${fl.folders.map(f => `<option value="${esc(f)}" ${f === cx.folder ? 'selected' : ''}>${esc(f.split(/[\\/]/).slice(-2).join('/'))}</option>`).join('')}</select></label>
    <div class="actions"><button class="btn solid" id="cxFGo">Save</button></div>` : `<p class="note">To save cards into Word files, add your folders on the Files page first. Or use File → Download as Word for the whole doc.</p><div class="actions"><button class="btn" onclick="closeDrawer();go('files')">Go to Files</button></div>`}`, 'cxsave');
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
  openDrawer(`<div class="lbl">Card cutter</div><h2>Cite details</h2>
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
function cxParas() {
  return [...cxEd().children].map(b => ({ level: CX_BLOCK[b.tagName] || 0, an: b.classList.contains('an'), runs: CX_BLOCK[b.tagName] ? [[0, b.textContent.trim()]] : cxRuns(b) })).filter(p => p.runs.some(r => r[1].trim()));
}
async function cxDocx() {
  const d = cutCur();
  const r = await fetch('./api/cut/docx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: d.name, paras: cxParas() }) }).catch(() => null);
  if (!r || !r.ok) return toast('Couldn’t make the Word file');
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = (d.name || 'Cards').replace(/[\\/:*?"<>|]/g, '-') + '.docx';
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
  const f = curFlow(); if (!f) { go('flow'); return toast('Start a round first, then Flow it again from the Card cutter'); }
  const items = [];
  for (const b of cxEd().children) {
    const lv = CX_BLOCK[b.tagName], t = b.textContent.replace(/\s+/g, ' ').trim(); if (!lv || !t) continue;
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
  if (ui.view !== 'cut') return;
  const dk = e.target.closest('[data-cxdoc]'); if (dk) { S.cutDocId = dk.dataset.cxdoc; save(); return renderCut(); }
  const og = e.target.closest('[data-cxgo]');
  if (og) { const b = cxEd().children[+og.dataset.cxgo]; if (b) { b.scrollIntoView({ block: 'start', behavior: 'smooth' }); const r = document.createRange(); r.selectNodeContents(b); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); cxEd().focus({ preventScroll: true }); } return; }
  const k = e.target.closest('[data-cxk]');
  if (k) {
    const a = k.dataset.cxk;
    if (/^h[1-4]$/.test(a)) return cxHeading(+a[1]);
    if (a === 'plain') return cxPastePlain();
    if (a === 'cond') return cxCondense((S.settings || {}).cutPilcrows);
    if (a === 'shrink') return cxShrink();
    return cxMark(a);
  }
  const t = e.target.closest('[data-cx]'); if (!t) return;
  t.closest('details')?.removeAttribute('open');
  const a = t.dataset.cx;
  if (a === 'new') { const d = { id: uid(), name: 'New doc', html: '', created: Date.now(), updated: Date.now() }; cutDocs().push(d); S.cutDocId = d.id; save(); renderCut(); return setTimeout(() => { $('#cxName')?.select(); }); }
  if (a === 'speech') { S.cutSpeech = S.cutSpeech === cx.docId ? '' : cx.docId; save(); cx.docId = ''; return renderCut(); }
  if (a === 'open') return $('#cxFileIn').click();
  if (a === 'docx') return cxDocx();
  if (a === 'copyall') return cxCopyAll();
  if (a === 'flow') return cxFlow();
  if (a === 'del') {
    const d = cutCur(); if (!confirm(`Delete “${d.name}”? This can’t be undone. Download it as Word first if you want a copy.`)) return;
    S.cutDocs = cutDocs().filter(x => x !== d); if (S.cutSpeech === d.id) S.cutSpeech = ''; S.cutDocId = ''; save(); cx.docId = ''; return renderCut();
  }
  if (a === 'fetch') return cxFetch();
  if (a === 'paste') return cxPasteArticle();
  if (a === 'copy') { const c = cxNeedCard(); if (!c) return; const card = cxCardOf(c); return copyCard(card).then(ok => ok && toast('Copied. Paste it into Word or CardMirror.' + cxCheckOff(''))); }
  if (a === 'tospeech') return cxToSpeech();
  if (a === 'cm') return cxSendCM();
  if (a === 'note') return cxToNote();
  if (a === 'save') return cxSaveFile();
  if (a === 'details') return cxDetails();
  if (a === 'prevcite') return cxPrevCite();
});
// keep the toolbar from taking the selection out of the doc
document.addEventListener('mousedown', e => { if (ui.view === 'cut' && e.target.closest('.cxtools [data-cxk], #cxBar [data-cx]')) e.preventDefault(); });
document.addEventListener('input', e => {
  if (ui.view !== 'cut') return;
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
document.addEventListener('change', e => {
  if (e.target.id === 'cxFileIn') { cxOpenFile(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'cxPart') cx.part = e.target.value;
});
document.addEventListener('selectionchange', () => {
  if (!cutHere()) return;
  const b = cxCaretBlock(); if (!b) return;
  const c = cxCardAt(b); if (c && cx.lastCard && c.tag === cx.lastCard.tag) return;
  if (c || !cx.lastCard || !cx.lastCard.tag.isConnected) { cx.lastCard = c; cxBar(); }
});
document.addEventListener('keydown', e => {
  if (!cutHere() || drawer.classList.contains('on')) return;
  if (e.key === 'Enter' && e.target.id === 'cxUrl') { e.preventDefault(); return cxFetch(); }
  if (e.key === 'Enter' && e.target.id === 'cxName') { e.preventDefault(); return cxEd().focus(); }
  if (e.target.id !== 'cxEd') return;
  const mod = e.metaKey || e.ctrlKey, K = e.key;
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (mod && !e.altKey && K.toLowerCase() === 'z') { stop(); return cxUndo(e.shiftKey); }
  if (mod && !e.altKey && K.toLowerCase() === 'y') { stop(); return cxUndo(true); }
  if (mod && !e.altKey && K.toLowerCase() === 'u') { stop(); return cxMark('u'); }
  if (mod && !e.altKey && K.toLowerCase() === 'b') { stop(); return cxMark('b'); }
  if (mod && !e.altKey && K === '8') { stop(); return cxShrink(); }
  if (K === 'F2') { stop(); return cxPastePlain(); }
  if (K === 'F3') { stop(); return e.shiftKey ? cxCase() : cxCondense(e.altKey ? false : mod ? true : (S.settings || {}).cutPilcrows); }
  if (/^F[4-7]$/.test(K)) { stop(); return cxHeading(+K[1] - 3, K === 'F7' && mod); }
  if (K === 'F8') { stop(); return e.altKey && e.shiftKey ? cxExtract() : e.altKey ? cxPrevCite() : cxMark('c'); }
  const op = { F9: 'u', F10: 'e', F11: 'h', F12: 'x' }[K];
  if (op) { stop(); return cxMark(op); }
  if (K === '`' && !mod && !e.altKey) { stop(); return cxToSpeech(); }
  if (K === 'Escape') { cxEd().blur(); }
}, true);
RENDERERS.cut = renderCut;
