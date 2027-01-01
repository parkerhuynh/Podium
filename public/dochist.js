// Doc history: Docs keeps earlier versions of every doc on this computer (IndexedDB, so the
// main save file stays small) with who changed it, and can restore any of them.
// A version is saved once a doc has sat still for 30 seconds, or every 5 minutes while someone keeps typing.
const DH = { db: null, last: {}, by: {}, seen: {} };
const DH_MAX = 80; // shortcut: oldest versions past 80 per doc are dropped; thin out by age if people want months back
function dhDB() {
  if (DH.db) return DH.db;
  return DH.db = new Promise((ok, no) => {
    const r = indexedDB.open('podium-dochist', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('v', { keyPath: 'id', autoIncrement: true }).createIndex('doc', 'doc');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function dhTx(mode, fn) {
  const db = await dhDB();
  return new Promise((ok, no) => { const t = db.transaction('v', mode), s = t.objectStore('v'); let out; Promise.resolve(fn(s, v => out = v)); t.oncomplete = () => ok(out); t.onerror = () => no(t.error); });
}
const dhList = doc => dhTx('readonly', (s, put) => { const r = s.index('doc').getAll(doc); r.onsuccess = () => put(r.result.sort((a, b) => b.at - a.at)); });
const dhHash = h => { let x = 5381; for (let i = 0; i < h.length; i++) x = (x * 33 + h.charCodeAt(i)) | 0; return h.length + ':' + x; };
const dhClean = h => String(h || '').replace(/<span class="rdmark"[^>]*><\/span>/g, '');
const dhMe = () => (typeof wsMyName === 'function' ? wsMyName() : '').replace(/^A teammate$/, '') || 'You';
const dhWords = h => { const t = document.createElement('template'); t.innerHTML = h; return (t.content.textContent.match(/\S+/g) || []).length; };

async function dhSave(d, by) {
  const html = dhClean(d.html), h = dhHash(html);
  if (DH.last[d.id] === h) return;
  const who = by || [...(DH.by[d.id] || [])];
  DH.last[d.id] = h; delete DH.by[d.id];
  await dhTx('readwrite', s => s.add({ doc: d.id, at: Date.now(), by: who.length ? who : ['A teammate'], html, words: dhWords(html) }));
  const all = await dhList(d.id);
  if (all.length > DH_MAX) await dhTx('readwrite', s => all.slice(DH_MAX).forEach(v => s.delete(v.id)));
}
function dhNote(docId, name) { (DH.by[docId] = DH.by[docId] || new Set()).add(name); }

// every 20 seconds: any doc that changed and has settled (or has been changing for 5 minutes) gets a version
async function dhTick() {
  if (typeof cutDocs !== 'function') return;
  for (const d of cutDocs()) {
    if (!(d.id in DH.last)) { const v = (await dhList(d.id))[0]; DH.last[d.id] = v ? dhHash(v.html) : ''; DH.seen[d.id] = v ? v.at : 0; if (!v) { await dhSave(d, ['Earliest saved version']); DH.seen[d.id] = Date.now(); continue; } }
    if (DH.last[d.id] === dhHash(dhClean(d.html))) continue;
    const now = Date.now();
    if (now - (d.updated || 0) > 30000 || now - (DH.seen[d.id] || 0) > 300000) { await dhSave(d); DH.seen[d.id] = now; }
  }
}

// paragraph-level changes between a version and the one before it
function dhBlocks(h) { const t = document.createElement('template'); t.innerHTML = h || ''; return [...t.content.children]; }
function dhDiff(newer, older) {
  const key = b => b.textContent.replace(/\s+/g, ' ').trim();
  const A = dhBlocks(newer), B = dhBlocks(older), inB = new Set(B.map(key)), inA = new Set(A.map(key));
  return { blocks: A, added: new Set(A.filter(b => key(b) && !inB.has(key(b)))), removed: B.filter(b => key(b) && !inA.has(key(b))) };
}
const dhWhen = at => new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function dhOpen() {
  const d = cutCur(); if (!d) return;
  if (cxEd() && cx.docId === d.id) cxStore();
  await dhSave(d, DH.by[d.id] && DH.by[d.id].size ? null : [dhMe()]).catch(() => { });
  const list = await dhList(d.id).catch(() => []);
  if (!list.length) return toast('No earlier versions of this doc yet');
  openDrawer(`<h2>Version history</h2><p class="note">Earlier versions of “${esc(d.name)}” saved on this computer, newest first. Pick one to see what changed.</p>
    <div class="dhwrap"><div class="dhlist" role="listbox" aria-label="Versions">${list.map((v, i) => {
      const df = list[i + 1] ? dhDiff(v.html, list[i + 1].html) : null;
      return `<button class="dhrow${i ? '' : ' on'}" role="option" data-dhv="${v.id}"><b>${i ? esc(dhWhen(v.at)) : 'Now'}</b><span>${esc(v.by.join(', '))}</span><span class="lbl">${df ? `<i class="dhp">+${df.added.size}</i> <i class="dhm">−${df.removed.length}</i> paragraphs · ` : ''}${v.words} words</span></button>`;
    }).join('')}</div><div class="dhview" id="dhView"></div></div>`, 'dochist');
  const show = id => {
    const i = list.findIndex(v => v.id === id), v = list[i]; if (!v) return;
    $$('.dhrow', drawer).forEach(b => b.classList.toggle('on', +b.dataset.dhv === id));
    const df = dhDiff(v.html, list[i + 1] ? list[i + 1].html : v.html), box = $('#dhView');
    box.innerHTML = `<div class="dhbar"><b>${i ? esc(dhWhen(v.at)) : 'The doc now'}</b>${i ? '<button class="btn solid" data-dhr>Restore this version</button>' : ''}<button class="btn" data-dhc>Copy to a new doc</button></div>
      ${list[i + 1] ? `<p class="note">Changed by ${esc(v.by.join(', '))}. <span class="dhkey dhp">new or changed</span>${df.removed.length ? ' <span class="dhkey dhm">removed</span>' : ''}</p>` : '<p class="note">The earliest version kept.</p>'}<div class="dhdoc cxed"></div>`;
    const doc = $('.dhdoc', box);
    df.blocks.forEach(b => { if (df.added.has(b)) b.classList.add('dhadd'); doc.append(b); });
    if (df.removed.length) { doc.insertAdjacentHTML('beforeend', '<h4 class="dhrmh">Removed in this version</h4>'); df.removed.forEach(b => { b.classList.add('dhrm'); doc.append(b); }); }
    $('[data-dhr]', box)?.addEventListener('click', () => dhRestore(d, v));
    $('[data-dhc]', box).addEventListener('click', () => { const n = { id: uid(), name: d.name + ' (' + dhWhen(v.at) + ')', html: v.html, created: Date.now(), updated: Date.now() }; cutDocs().push(n); S.cutDocId = n.id; save(); closeDrawer(); renderCut(); toast('Copied that version into a new doc'); });
  };
  $('.dhlist', drawer).addEventListener('click', e => { const b = e.target.closest('[data-dhv]'); if (b) show(+b.dataset.dhv); });
  show(list[0].id);
}
async function dhRestore(d, v) {
  await dhSave(d, DH.by[d.id] && DH.by[d.id].size ? null : [dhMe()]).catch(() => { });
  const ed = cxEd();
  if (ed && cx.docId === d.id) { ed.innerHTML = v.html; cxStore(); try { cxStat(); cxOutline(); } catch { } } // cxStore also sends it live to teammates
  else { d.html = v.html; d.updated = Date.now(); save(); }
  dhNote(d.id, dhMe() + ' (restored ' + dhWhen(v.at) + ')');
  closeDrawer(); toast('Restored the version from ' + dhWhen(v.at));
}

(function () {
  if (typeof indexedDB === 'undefined' || typeof cxStore !== 'function') return;
  // who changed it: you (typing here), teammates editing live, or the team sync
  const st0 = cxStore;
  window.cxStore = cxStore = function () { const d = cutCur(); if (d && cxEd() && cx.docId === d.id) dhNote(d.id, dhMe()); return st0.apply(this, arguments); };
  if (typeof ldApply === 'function') { const la0 = ldApply; window.ldApply = ldApply = function () { if (typeof LD !== 'undefined' && LD.doc) Object.values(LD.peers).forEach(p => p.name && dhNote(LD.doc, p.name)); return la0.apply(this, arguments); }; }
  if (typeof cutCheckDo === 'function') { const cc0 = cutCheckDo; window.cutCheckDo = cutCheckDo = function (a) { if (a === 'history') return dhOpen(); return cc0.apply(this, arguments); }; }
  setInterval(() => dhTick().catch(() => { }), 20000); setTimeout(() => dhTick().catch(() => { }), 4000);
  addEventListener('beforeunload', () => { const d = typeof cutCur === 'function' && cutCur(); if (d) dhSave(d).catch(() => { }); });
  (window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => { if (pageOn('cut')) add('Do', 'Version history of this doc', 'Docs', () => { if (ui.view !== 'cut' && !cxShown()) go('cut'); setTimeout(dhOpen, 60); }, '', 'history restore undo earlier versions changes who changed'); });
})();
