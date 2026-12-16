/* ================= ⌘F (Ctrl+F): find on this page ================= */
// Searches the words on the page you're on (and an open side panel), marks every match, and steps through them.
// It uses the browser's highlight API, so nothing on the page is changed.
const FD = { q: '', ranges: [], i: 0 };
const fdOK = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function';
function fdRoots() {
  const r = [];
  if (drawer.classList.contains('on')) r.push(drawer);
  const v = $('#v-' + ui.view); if (v) r.push(v);
  return r;
}
function fdRun() {
  const q = FD.q.trim().toLowerCase(); FD.ranges = [];
  if (fdOK) { CSS.highlights.delete('find'); CSS.highlights.delete('findcur'); }
  if (q) {
    for (const root of fdRoots()) {
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => {
        const p = n.parentElement; if (!p || p.closest('#findbar,script,style')) return NodeFilter.FILTER_REJECT;
        if (!p.getClientRects().length) return NodeFilter.FILTER_REJECT; // hidden
        return NodeFilter.FILTER_ACCEPT;
      } });
      let n; while ((n = tw.nextNode())) {
        const t = n.data.toLowerCase(); let k = t.indexOf(q);
        while (k >= 0) { const r = new Range(); r.setStart(n, k); r.setEnd(n, k + q.length); FD.ranges.push(r); k = t.indexOf(q, k + q.length); }
        if (FD.ranges.length > 2000) break;
      }
    }
  }
  FD.i = Math.min(FD.i, Math.max(0, FD.ranges.length - 1));
  fdPaint();
}
function fdPaint(scroll) {
  const c = $('#findCount');
  if (c) c.textContent = !FD.q.trim() ? '' : FD.ranges.length ? `${FD.i + 1} of ${FD.ranges.length}` : 'No matches';
  $('#findbar')?.classList.toggle('none', !!FD.q.trim() && !FD.ranges.length);
  if (!fdOK || !FD.ranges.length) return;
  CSS.highlights.set('find', new Highlight(...FD.ranges));
  CSS.highlights.set('findcur', new Highlight(FD.ranges[FD.i]));
  if (scroll) {
    const r = FD.ranges[FD.i], el = r.startContainer.parentElement;
    // open a closed <details> the match is in
    const det = el && el.closest('details:not([open])'); if (det) det.open = true;
    const box = r.getBoundingClientRect();
    if (box.top < 70 || box.bottom > innerHeight - 70 || box.left < 0 || box.right > innerWidth) el.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
}
function fdStep(n) { if (!FD.ranges.length) return; FD.i = (FD.i + n + FD.ranges.length) % FD.ranges.length; fdPaint(true); }
// Replace works in the Docs editor (the page or the doc beside Flow): it edits the doc's own text, so formatting stays
const fdDoc = () => typeof cxEd === 'function' && cxEd() && typeof cxLive === 'function' && cxLive() ? cxEd() : null;
function fdReplace(all) {
  const ed = fdDoc(), rep = ($('#findR') || {}).value || ''; if (!ed) return;
  const rs = (all ? FD.ranges : [FD.ranges[FD.i]]).filter(r => r && ed.contains(r.startContainer)).map(r => [r.startContainer, r.startOffset, r.endOffset]);
  if (!rs.length) return toast('No matches in the doc');
  cxSnap(true);
  for (const [n, a, b] of rs.reverse()) n.replaceData(a, b - a, rep);
  cxStore(); cxStat(); cxOutline(); fdRun(); fdPaint(true);
  toast(all ? `Replaced ${rs.length}` : 'Replaced');
}
function openFind(replace) {
  let bar = $('#findbar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'findbar'; bar.className = 'findbar'; bar.setAttribute('role', 'search');
    bar.innerHTML = `<input id="findQ" placeholder="Find on this page" autocomplete="off" spellcheck="false" aria-label="Find on this page">
      <span class="lbl" id="findCount" aria-live="polite"></span>
      <button class="tb" data-fd="-1" title="Previous (Shift+Enter)" aria-label="Previous">↑</button><button class="tb" data-fd="1" title="Next (Enter)" aria-label="Next">↓</button>
      <button class="tb" data-fd="x" title="Close (Esc)" aria-label="Close">×</button>
      <div class="fdrep"><input id="findR" placeholder="Replace with" autocomplete="off" spellcheck="false" aria-label="Replace with"><button class="tb fdrb" data-fd="r" title="Replace this one">Replace</button><button class="tb fdrb" data-fd="ra" title="Replace every match in the doc">All</button></div>`;
    document.body.appendChild(bar);
    const q = $('#findQ');
    q.addEventListener('input', () => { FD.q = q.value; FD.i = 0; fdRun(); fdPaint(true); });
    q.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); fdStep(e.shiftKey ? -1 : 1); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); }
    });
    bar.addEventListener('click', e => { const b = e.target.closest('[data-fd]'); if (!b) return; const v = b.dataset.fd; if (v === 'x') closeFind(); else if (v === 'r' || v === 'ra') fdReplace(v === 'ra'); else fdStep(+v); });
    $('#findR').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fdReplace(e.shiftKey); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); } });
  }
  const sel = String(getSelection() || '').trim();
  const q = $('#findQ'); if (sel && sel.length < 80 && !sel.includes('\n')) { q.value = sel; FD.q = sel; }
  bar.classList.toggle('canrep', !!fdDoc());
  if (replace && fdDoc() && q.value) { const r = $('#findR'); r.focus(); r.select(); } else { q.focus(); q.select(); }
  fdRun(); fdPaint(true);
}
function closeFind() {
  $('#findbar')?.remove(); FD.ranges = [];
  if (fdOK) { CSS.highlights.delete('find'); CSS.highlights.delete('findcur'); }
}
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'f' || e.key === 'F')) {
    e.preventDefault(); openFind();
  }
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'h' || e.key === 'H') && fdDoc()) { e.preventDefault(); openFind(true); }
  if ((e.metaKey || e.ctrlKey) && (e.key === 'g' || e.key === 'G') && $('#findbar')) { e.preventDefault(); fdStep(e.shiftKey ? -1 : 1); }
}, true);
// the page changed under the find bar: search again
new MutationObserver(() => { if ($('#findbar') && FD.q.trim()) { clearTimeout(FD.t); FD.t = setTimeout(fdRun, 150); } })
  .observe(document.querySelector('main') || document.body, { childList: true, subtree: true, characterData: true });
