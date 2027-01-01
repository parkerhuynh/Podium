/* ================= Live shared Docs: edit a doc together, with live cursors and card comments =================
   In a team workspace, everyone who has the same doc open edits it at once. Each top-level paragraph of the doc has
   an id (data-p). What you change goes out paragraph by paragraph, a moment after you type, through the workspace's
   Podium Cloud room (passed on, never stored), encrypted with the workspace key like everything else.
   Merging: every paragraph carries a version [count, member]; the higher version wins, so two people typing in
   different paragraphs never touch each other's words, and two people in the same paragraph settle on the later one.
   The whole doc still syncs the usual way (workspaces.js), so whoever opens it later gets every change.
   Card comments: a thread on a card's tag (d.notes [{id, p, by, at, text}]), synced with the doc.
   Plain code, no AI. */
const LD = { doc: '', snap: {}, after: {}, ver: {}, clock: 0, peers: {}, t: 0, curT: 0, stored: null, open: '' };
const ldMe = () => (typeof wsMemberId === 'function' ? wsMemberId() : 'me');
const ldOn = () => typeof WS !== 'undefined' && !!(WS.room && WS.keys && WS.rec) && typeof cxEd === 'function' && !!cxEd() && cx.docId === LD.doc;
const ldColor = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ['#e5484d', '#0090ff', '#30a46c', '#f76b15', '#8e4ec6', '#d6409f', '#12a594', '#ffb224'][h % 8]; };
const ldNewId = () => Math.random().toString(36).slice(2, 10);
const ldHTML = el => el.outerHTML.replace(/<span class="rdmark"[^>]*><\/span>/g, '');
const ldNewer = (a, b) => !b || a[0] > b[0] || (a[0] === b[0] && String(a[1]) > String(b[1]));

// every top-level block gets an id; a copy (Enter splits a paragraph and copies its attributes) gets a new one
function ldIds(ed) {
  const seen = new Set(); let changed = false;
  for (const b of ed.children) { if (!b.dataset.p || seen.has(b.dataset.p)) { b.dataset.p = ldNewId(); changed = true; } seen.add(b.dataset.p); }
  return changed;
}
// start over on the doc that's open now: what's on screen is where everyone's changes build from
function ldReset() {
  const ed = cxEd(); if (!ed) return;
  const d = cutCur(), was = LD.doc;
  if (was !== d.id) { if (was) ldSend({ bye: 1, doc: was }); LD.ver = {}; LD.peers = {}; }
  LD.doc = d.id; LD.snap = {}; LD.after = {};
  if (!(typeof WS !== 'undefined' && WS.room)) return;
  if (ldIds(ed)) { d.html = ed.innerHTML.replace(/<span class="rdmark"[^>]*><\/span>/g, ''); save(); }
  let prev = '';
  for (const b of ed.children) { LD.snap[b.dataset.p] = ldHTML(b); LD.after[b.dataset.p] = prev; prev = b.dataset.p; }
  LD.stored = d.html;
  ldSend({ hello: 1 });
  ldPaint();
}

/* ---------- sending ---------- */
async function ldSend(m) {
  if (typeof WS === 'undefined' || !WS.room || !WS.keys) return false;
  m.ld = 1; m.doc = m.doc || LD.doc; m.from = ldMe(); m.name = wsMyName();
  try { return WS.room.send({ t: 'say', v: await cEncrypt(WS.keys.key, m) }); } catch { return false; }
}
// what changed since the last look, paragraph by paragraph
function ldDiff() {
  if (!ldOn()) return;
  const ed = cxEd(), d = cutCur();
  if (ldIds(ed)) { d.html = ed.innerHTML.replace(/<span class="rdmark"[^>]*><\/span>/g, ''); save(); }
  const ops = [], here = new Set(); let prev = '';
  for (const b of ed.children) {
    const id = b.dataset.p, h = ldHTML(b); here.add(id);
    if (LD.snap[id] !== h || LD.after[id] !== prev) { const v = [++LD.clock, ldMe()]; LD.ver[id] = v; ops.push([id, v, h, prev]); LD.snap[id] = h; LD.after[id] = prev; }
    prev = id;
  }
  for (const id of Object.keys(LD.snap)) if (!here.has(id)) { const v = [++LD.clock, ldMe()]; LD.ver[id] = v; ops.push([id, v, null, '']); delete LD.snap[id]; delete LD.after[id]; }
  LD.stored = d.html;
  if (ops.length) ldSend({ ops, cur: ldCaret() });
}
const ldSoon = () => { clearTimeout(LD.t); LD.t = setTimeout(ldDiff, 120); };
// where your cursor is: [paragraph id, start, end] in characters
function ldCaret() {
  const s = typeof cxGetSel === 'function' && cxGetSel(), ed = cxEd(); if (!s || !ed) return null;
  const a = ed.children[s.a[0]]; if (!a || !a.dataset.p) return null;
  return [a.dataset.p, s.a[1], s.a[0] === s.b[0] ? s.b[1] : s.a[1]];
}

/* ---------- receiving ---------- */
function ldApply(ops) {
  const ed = cxEd(), d = cutCur(); if (!ed) return;
  // keep your own selection where it was, by paragraph id (blocks above it may come and go)
  const s = cxGetSel(), kids = () => [...ed.children];
  const keep = s && { a: [kids()[s.a[0]]?.dataset.p, s.a[1]], b: [kids()[s.b[0]]?.dataset.p, s.b[1]] };
  let n = 0;
  for (const [id, v, h, after] of ops) {
    if (typeof id !== 'string' || !Array.isArray(v)) continue;
    LD.clock = Math.max(LD.clock, +v[0] || 0);
    if (!ldNewer(v, LD.ver[id])) continue;
    LD.ver[id] = v;
    const el = ed.querySelector(`:scope > [data-p="${CSS.escape(id)}"]`);
    if (h === null) { if (el) { el.remove(); n++; } delete LD.snap[id]; delete LD.after[id]; continue; }
    if (typeof h !== 'string') continue;
    let node = el;
    if (!el || ldHTML(el) !== h) {
      const t = document.createElement('template'); t.innerHTML = h; node = t.content.firstElementChild;
      if (!node) continue;
      node.dataset.p = id;
      if (el) el.replaceWith(node);
    }
    const prev = after ? ed.querySelector(`:scope > [data-p="${CSS.escape(after)}"]`) : null;
    if (!el || (node.previousElementSibling ? node.previousElementSibling.dataset.p : '') !== after) {
      if (after && prev && prev !== node) prev.after(node); else if (!after) ed.prepend(node); else if (!el) ed.append(node);
    }
    LD.snap[id] = h; LD.after[id] = after || ''; n++;
  }
  if (!n) return;
  $('[data-hint]', ed)?.removeAttribute('data-hint');
  // the "after" of whatever now follows a moved block changed too; note it so it isn't sent back
  let prev = ''; for (const b of ed.children) { if (b.dataset.p && LD.snap[b.dataset.p] !== undefined) LD.after[b.dataset.p] = prev; prev = b.dataset.p || prev; }
  if (keep && keep.a[0]) {
    const idx = id => kids().findIndex(b => b.dataset.p === id);
    const ia = idx(keep.a[0]), ib = idx(keep.b[0]);
    if (ia > -1 && document.activeElement === ed) cxSetSel({ a: [ia, keep.a[1]], b: [ib > -1 ? ib : ia, ib > -1 ? keep.b[1] : keep.a[1]] });
  }
  d.html = ed.innerHTML.replace(/<span class="rdmark"[^>]*><\/span>/g, ''); d.updated = Date.now(); LD.stored = d.html; save();
  clearTimeout(cx.outlineT); cx.outlineT = setTimeout(() => { try { cxOutline(); cxStat(); } catch { } }, 300);
  ldPaint();
}
async function ldOnSay(v) {
  let m; try { m = await cDecrypt(WS.keys.key, v); } catch { return false; }
  if (!m || !m.ld) return false;
  if (m.from === ldMe()) return true;
  const d = cutDocs().find(x => x.id === m.doc);
  if (m.notes && d && Array.isArray(m.notes) && (+m.nat || 0) > (+d.notesAt || 0)) { d.notes = m.notes; d.notesAt = +m.nat; save(); if (ldOn() && m.doc === LD.doc) ldPaint(); }
  if (m.doc !== LD.doc || !ldOn()) { if (m.bye) delete LD.peers[m.from]; return true; }
  const p = LD.peers[m.from] = LD.peers[m.from] || {}; p.name = String(m.name || 'A teammate').slice(0, 40); p.at = Date.now();
  if (m.bye) { delete LD.peers[m.from]; ldPaint(); return true; }
  if (m.hello) { setTimeout(() => ldFull(), 100 + Math.random() * 400); }
  if (Array.isArray(m.ops)) ldApply(m.ops);
  if ('cur' in m) p.cur = Array.isArray(m.cur) ? m.cur : null;
  ldPaint();
  return true;
}
// someone just opened the doc: send every paragraph changed live, so they catch up before the whole doc syncs
function ldFull() {
  if (!ldOn()) return;
  ldDiff();
  const ed = cxEd(), ops = [], at = {}; let prev = '';
  for (const b of ed.children) { at[b.dataset.p] = prev; prev = b.dataset.p; }
  for (const [id, v] of Object.entries(LD.ver)) {
    const el = ed.querySelector(`:scope > [data-p="${CSS.escape(id)}"]`);
    ops.push([id, v, el ? ldHTML(el) : null, el ? at[id] : '']);
  }
  const d = cutCur();
  ldSend({ ops, cur: ldCaret(), notes: d.notes || [], nat: d.notesAt || 0 });
}

/* ---------- painting: who's here, their cursors, comment bubbles ---------- */
function ldLayer() {
  const ed = cxEd(); if (!ed) return null;
  const page = ed.parentElement; if (getComputedStyle(page).position === 'static') page.style.position = 'relative';
  let l = $('#ldLayer'); if (!l || l.parentElement !== page) { l?.remove(); l = document.createElement('div'); l.id = 'ldLayer'; l.className = 'ldlayer'; page.append(l); }
  return l;
}
function ldPaint() {
  const ed = cxEd(); if (!ed) return;
  const l = ldLayer(), page = ed.parentElement, z = page.currentCSSZoom || parseFloat(page.style.zoom) || 1, pr = page.getBoundingClientRect(), out = [];
  const rel = r => [(r.left - pr.left) / z, (r.top - pr.top) / z, r.height / z];
  const now = Date.now();
  for (const [id, p] of Object.entries(LD.peers)) {
    if (now - p.at > 90000) { delete LD.peers[id]; continue; }
    if (!p.cur) continue;
    const el = ed.querySelector(`:scope > [data-p="${CSS.escape(p.cur[0])}"]`); if (!el) continue;
    const pt = (off) => { const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, c = off, last = null; while ((n = tw.nextNode())) { if (c <= n.nodeValue.length) return [n, c]; c -= n.nodeValue.length; last = n; } return last ? [last, last.nodeValue.length] : [el, 0]; };
    const r = document.createRange();
    try { r.setStart(...pt(p.cur[1])); r.setEnd(...pt(Math.max(p.cur[1], p.cur[2] || p.cur[1]))); } catch { continue; }
    const col = ldColor(id), rects = [...r.getClientRects()];
    if (p.cur[2] > p.cur[1]) for (const rc of rects) { const [x, y, h] = rel(rc); out.push(`<i class="ldsel" style="left:${x}px;top:${y}px;width:${rc.width / z}px;height:${h}px;background:${col}"></i>`); }
    const c0 = rects[0] || el.getBoundingClientRect(), [x, y, h] = rel(c0);
    out.push(`<i class="ldcar" style="left:${x}px;top:${y}px;height:${h || 18}px;--c:${col}"><b>${esc(p.name)}</b></i>`);
  }
  // card comments: a bubble beside each tag that has some
  const d = cutCur(), count = {};
  for (const c of d.notes || []) count[c.p] = (count[c.p] || 0) + 1;
  for (const [pid, n] of Object.entries(count)) {
    const el = ed.querySelector(`:scope > [data-p="${CSS.escape(pid)}"]`); if (!el) continue;
    const [, y] = rel(el.getBoundingClientRect());
    out.push(`<button class="ldbub" style="top:${y}px" data-ldc="${esc(pid)}" title="${n} comment${n === 1 ? '' : 's'} on this card" aria-label="${n} comment${n === 1 ? '' : 's'} on this card">${ic('chat')}<span>${n}</span></button>`);
  }
  l.innerHTML = out.join('');
  // who's here, in the status bar
  const st = $('.cxstatus'); if (!st) return;
  let w = $('#ldWho'); if (!w) { w = document.createElement('span'); w.id = 'ldWho'; w.className = 'ldwho'; $('#cxSaved')?.before(w); }
  const ps = Object.entries(LD.peers);
  w.innerHTML = ps.length ? `<span class="lddot"></span>Live with ${ps.map(([id, p]) => `<span class="ldav" style="--c:${ldColor(id)}" title="${esc(p.name)}">${esc(p.name.charAt(0).toUpperCase())}</span>`).join('')}` : (ldOn() && WS.up && !WS.rec.personal ? '<span class="lddot off"></span>Live: teammates who open this doc edit it with you' : '');
}

/* ---------- card comments ---------- */
function ldComment(pid) {
  const ed = cxEd(); if (!ed) return;
  let tag = pid && ed.querySelector(`:scope > [data-p="${CSS.escape(pid)}"]`);
  if (!tag) { const c = cxNeedCard(); if (!c) return; tag = c.tag; }
  if (!tag.dataset.p) { ldIds(ed); cxStore(); }
  const d = cutCur(), id = tag.dataset.p, list = () => (d.notes || []).filter(c => c.p === id).sort((a, b) => a.at - b.at);
  const paint = () => {
    $('#ldThread').innerHTML = list().map(c => `<div class="ldcm"><div><b>${esc(c.by || 'Someone')}</b> <span class="lbl">${esc(new Date(c.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span><button class="link" data-ldx="${esc(c.id)}" title="Delete this comment">Resolve</button></div><p>${esc(c.text)}</p></div>`).join('') || '<p class="note">No comments on this card yet.</p>';
  };
  openDrawer(`<h2>Comments on this card</h2><p class="note cxcmtag">${esc(tag.textContent.trim().slice(0, 160) || 'Card')}</p><div id="ldThread" class="ldthread"></div>
    <label><span class="lbl">Add a comment</span><textarea id="ldText" rows="3" placeholder="Needs a better warrant, cut more of the card…"></textarea></label>
    <div class="actions"><button class="btn solid" id="ldAdd">Comment</button></div><p class="note">Everyone in this workspace sees comments on the card. They stay out of Word files.</p>`, 'ldcm');
  paint();
  const set = arr => { d.notes = arr; d.notesAt = Date.now(); d.updated = Date.now(); save(); ldSend({ notes: d.notes, nat: d.notesAt }); paint(); ldPaint(); };
  $('#ldAdd').onclick = () => { const t = $('#ldText').value.trim(); if (!t) return; set([...(d.notes || []), { id: uid(), p: id, by: (typeof wsMyName === 'function' ? wsMyName() : 'Me').replace(/^A teammate$/, 'Me'), at: Date.now(), text: t.slice(0, 2000) }]); $('#ldText').value = ''; $('#ldText').focus(); };
  $('#ldText').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('#ldAdd').click(); });
  $('#ldThread').addEventListener('click', e => { const x = e.target.closest('[data-ldx]'); if (x) set((d.notes || []).filter(c => c.id !== x.dataset.ldx)); });
  setTimeout(() => $('#ldText')?.focus(), 50);
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-ldc]'); if (b) { e.preventDefault(); ldComment(b.dataset.ldc); } });

/* ---------- hooks into the Docs page and the workspace room ---------- */
(function () {
  if (typeof renderCut !== 'function') return;
  // keep the whole-doc sync from repainting the doc under you when it holds nothing new
  const rc0 = renderCut;
  window.renderCut = renderCut = function () {
    const d = cutDocs().find(x => x.id === S.cutDocId);
    if (ldOn() && d && d.id === LD.doc && d.html === LD.stored) { try { cxBar(); cxOutline(); cxStat(); } catch { } return ldPaint(); }
    const was = cxEd() && cx.docId, r = rc0.apply(this, arguments);
    if (cxEd() && (cx.docId !== was || !LD.open || LD.open !== cx.docId || (d && d.html !== LD.stored))) { LD.open = cx.docId; ldReset(); }
    return r;
  };
  if (RENDERERS.cut) RENDERERS.cut = renderCut;
  // the card bar gets a Comment button (with the count) for the card under the cursor
  const bar0 = cxBar;
  window.cxBar = cxBar = function () {
    const r = bar0.apply(this, arguments), cp = $('#cxBar [data-cx="copy"]'); if (!cp) return r;
    const c = cxCardHere(), n = c && c.tag.dataset.p ? (cutCur().notes || []).filter(x => x.p === c.tag.dataset.p).length : 0;
    cp.insertAdjacentHTML('afterend', `<button class="btn" data-ldc="" title="Comment on this card for your team">Comment${n ? ` (${n})` : ''}</button>`);
    return r;
  };
  const st0 = cxStore;
  window.cxStore = cxStore = function () { const r = st0.apply(this, arguments); if (typeof WS !== 'undefined' && WS.room) ldSoon(); return r; };
  // the room: workspaces.js hands every 'say' message here first
  const hook = () => {
    if (typeof WS === 'undefined' || !WS.room || WS.room._ld) return;
    const on = WS.room.on, say0 = on.say, ready0 = on.ready;
    on.say = v => { ldOnSay(v).then(mine => { if (!mine && say0) say0(v); }); };
    on.ready = async m => { const r = ready0 && await ready0(m); if (cxEd() && LD.doc) setTimeout(ldReset, 300); return r; };
    WS.room._ld = 1;
  };
  setInterval(() => { hook(); if (ldOn() && Object.keys(LD.peers).length) ldPaint(); }, 3000);
  setTimeout(hook, 1500);
  // your cursor goes to the others as you move it
  document.addEventListener('selectionchange', () => {
    if (!ldOn() || !Object.keys(LD.peers).length || !cutHere()) return;
    clearTimeout(LD.curT); LD.curT = setTimeout(() => ldSend({ cur: ldCaret() }), 150);
  });
  addEventListener('resize', () => ldOn() && ldPaint());
  document.addEventListener('scroll', e => { if (e.target && e.target.id === 'cxCanvas' && ldOn() && Object.keys(LD.peers).length) ldPaint(); }, true);
  addEventListener('beforeunload', () => { if (LD.doc) ldSend({ bye: 1 }); });
  // leaving Docs: tell the others you're gone
  if (typeof go === 'function') { const go0 = go; window.go = go = function (v) { if (LD.doc && v !== 'cut' && v !== 'flow') { ldSend({ bye: 1 }); LD.open = ''; } return go0.apply(this, arguments); }; }
  // ⌘K
  (window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => { if (pageOn('cut')) add('Do', 'Comment on this card', 'Docs', () => { if (ui.view !== 'cut' && !cxShown()) go('cut'); setTimeout(() => ldComment(), 60); }, '', 'note feedback partner live shared'); });
})();
