/* ---------------- Notes: debate notes as documents, a little like Google Docs ---------------- */
// A list of documents on the left and the open one on the right. Each saves as you type (S.notes, on this computer).
// Headings, bold, italic, underline, highlight and lists, from the toolbar, the usual keys, or Markdown-style
// shortcuts (# heading, - list). The search bar looks through every note and suggests the words your notes use most.
// Import a Google Doc by its link or a Word file. Plain code in the app: no AI, no account.
VIEWS.push('notes');
ICONS.note = '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 14.5h7M9 18h4"/>';
const nu = ui.notes = ui.notes || { id: '', q: '', open: false };
const notes = () => (S.notes = S.notes || []);
const ntCur = () => notes().find(n => n.id === nu.id);

/* --- keeping pasted and imported text to the formatting Notes has --- */
const NT_BLOCK = { H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', P: 'p', DIV: 'p', BLOCKQUOTE: 'blockquote', UL: 'ul', OL: 'ol', LI: 'li', PRE: 'p', TABLE: 'p', TR: 'p' };
const NT_INLINE = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', MARK: 'mark', INS: 'u' };
function ntClean(html) {
  const doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
  const walk = node => {
    let out = '';
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { if (/^\s*$/.test(c.nodeValue) && /\n/.test(c.nodeValue)) { out += ' '; continue; } out += esc(c.nodeValue.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')); continue; }
      if (c.nodeType !== 1) continue;
      const t = c.tagName;
      if (/^(SCRIPT|STYLE|HEAD|TITLE|META|LINK|NOSCRIPT|TEMPLATE|IFRAME|OBJECT|SVG|IMG|VIDEO|AUDIO|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(t)) continue;
      if (t === 'BR') { out += '<br>'; continue; }
      if (t === 'HR') { out += '<hr>'; continue; }
      let inner = walk(c);
      // Google Docs and Word paste their formatting as inline styles on spans
      const st = c.getAttribute('style') || '';
      if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(st) && !NT_BLOCK[t]) inner = `<b>${inner}</b>`;
      if (/font-style\s*:\s*italic/i.test(st)) inner = `<i>${inner}</i>`;
      if (/text-decoration[^;]*underline/i.test(st)) inner = `<u>${inner}</u>`;
      const bg = (st.match(/background(?:-color)?\s*:\s*([^;]+)/i) || [])[1];
      if (bg && !/transparent|none|initial|inherit|^\s*(#fff(fff)?|white|rgba?\(\s*255\s*,\s*255\s*,\s*255)/i.test(bg) && !/rgba\([^)]*,\s*0\s*\)/i.test(bg)) inner = `<mark>${inner}</mark>`;
      if (t === 'B' && /font-weight\s*:\s*(normal|[1-5]00)/i.test(st)) { out += inner; continue; } // Google Docs wraps a paste in <b style="font-weight:normal">
      if (NT_INLINE[t]) { out += inner ? `<${NT_INLINE[t]}>${inner}</${NT_INLINE[t]}>` : ''; continue; }
      if (NT_BLOCK[t]) {
        const b = NT_BLOCK[t];
        if (t === 'TABLE' || t === 'TR') { out += inner; continue; }
        if (b === 'li' && !/^(UL|OL)$/.test(c.parentElement?.tagName || '')) { out += `<p>${inner}</p>`; continue; }
        out += (b === 'ul' || b === 'ol') ? `<${b}>${inner.replace(/<\/?p>/g, '')}</${b}>` : `<${b}>${inner || '<br>'}</${b}>`;
        continue;
      }
      if (t === 'TD' || t === 'TH') { out += inner + ' '; continue; }
      out += inner;
    }
    return out;
  };
  // block tags inside paragraphs aren't valid: <p><p>…</p></p> comes out as separate paragraphs in the browser anyway
  const B = '(?:p|h1|h2|h3|li|ul|ol|blockquote|hr)';
  return walk(doc.body).replace(/<li><p>|<\/p><\/li>/g, m => m.includes('/') ? '</li>' : '<li>')
    .replace(new RegExp(`(<\\/?${B}>)\\s+(?=<\\/?${B}>)`, 'g'), '$1').replace(new RegExp(`^\\s+(?=<${B}>)|(<\\/${B}>)\\s+$`, 'g'), '$1');
}
const ntText = html => { const d = document.createElement('div'); d.innerHTML = String(html || '').replace(/<\/(p|h1|h2|h3|li|blockquote)>|<br>/g, '$&\n'); return d.textContent; };
const ntTitle = n => (n.title || '').trim() || 'Untitled';
const ntWhen = t => { if (!t) return ''; const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }); };

/* --- search, and the words your notes use most --- */
const NT_STOP = new Set(`a about above after again against all also am an and any are as at be because been before being below between both but by can
could did do does doing don't down during each few for from further had has have having he her here hers him his how i if in into is it it's its
just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there
these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours
im ive dont doesnt didnt cant wont isnt get got go going like one two also etc vs w/ b/c bc`.split(/\s+/));
let ntIdx = null; // { at, words: [[word, count]] }, rebuilt when a note changes
function ntWords() {
  const at = notes().reduce((m, n) => Math.max(m, n.updated || 0), 0) + ':' + notes().length;
  if (ntIdx && ntIdx.at === at) return ntIdx.words;
  const c = new Map();
  for (const n of notes()) for (const w of (ntTitle(n) + ' ' + ntText(n.html)).toLowerCase().replace(/[’‘]/g, "'").split(/[^a-z0-9'+-]+/)) {
    const x = w.replace(/^['+-]+|['+-]+$/g, '').replace(/'s$/, '');
    if (x.length < 2 || NT_STOP.has(x) || /^\d+$/.test(x)) continue;
    c.set(x, (c.get(x) || 0) + 1);
  }
  ntIdx = { at, words: [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) };
  return ntIdx.words;
}
// Suggestions for what's typed: the most used words that start with the last word typed (or contain it).
function ntSuggest(q) {
  const last = q.toLowerCase().split(/\s+/).pop() || '', before = q.slice(0, q.length - last.length);
  const all = ntWords();
  if (!last) return all.slice(0, 12).map(([w, n]) => [before + w, w, n]);
  const starts = all.filter(([w]) => w.startsWith(last) && w !== last), has = all.filter(([w]) => !w.startsWith(last) && w.includes(last));
  return starts.concat(has).slice(0, 8).map(([w, n]) => [before + w, w, n]);
}
const ntTerms = () => nu.q.toLowerCase().split(/\s+/).filter(Boolean);
function ntMatches(n) {
  const ts = ntTerms(); if (!ts.length) return true;
  const hay = (ntTitle(n) + '\n' + ntText(n.html)).toLowerCase();
  return ts.every(t => hay.includes(t));
}
// A line of the note around the first match, with the matches marked.
function ntSnippet(n) {
  const text = ntText(n.html).replace(/\s+/g, ' ').trim(), ts = ntTerms();
  if (!ts.length) return esc(text.slice(0, 120));
  const lo = text.toLowerCase(), i = Math.min(...ts.map(t => lo.indexOf(t)).filter(i => i >= 0).concat([0]));
  const s = Math.max(0, i - 40), part = (s ? '…' : '') + text.slice(s, s + 140);
  const re = new RegExp('(' + ts.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  return esc(part).replace(re, '<mark>$1</mark>');
}
// Marks the search words in the open note without changing it (the browser's highlight layer, not the text).
function ntHighlight() {
  if (!window.CSS || !CSS.highlights || typeof Highlight !== 'function') return;
  CSS.highlights.delete('nt-find');
  const ed = $('#ntEd'), ts = ntTerms(); if (!ed || !ts.length) return;
  const ranges = [], tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode());) {
    const lo = n.nodeValue.toLowerCase();
    for (const t of ts) for (let i = lo.indexOf(t); i >= 0; i = lo.indexOf(t, i + t.length)) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + t.length); ranges.push(r); }
  }
  if (ranges.length) CSS.highlights.set('nt-find', new Highlight(...ranges));
}

/* --- the page --- */
const NTK = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+';
const NT_TOOLS = [
  ['b', 'Bold', NTK + 'B', '<b>B</b>'], ['i', 'Italic', NTK + 'I', '<i>I</i>'], ['u', 'Underline', NTK + 'U', '<u>U</u>'], ['mark', 'Highlight', NTK + 'Shift+H', '<span class="ntmk">H</span>'], ['|'],
  ['ul', 'Bulleted list', NTK + 'Shift+8', '•&nbsp;List'], ['ol', 'Numbered list', NTK + 'Shift+7', '1.&nbsp;List'], ['quote', 'Quote', '', '❝'], ['|'],
  ['clear', 'Clear formatting', NTK + '\\', 'Tx'],
];
function renderNotes() {
  const v = $('#v-notes'), all = notes();
  if (nu.id && !ntCur()) nu.id = '';
  if (!nu.id && all.length && !nu.q) nu.id = ntSorted()[0].id;
  // typing in the open note: only the list changes, so the caret stays where it is
  if (v.contains(document.activeElement) && document.activeElement.closest('#ntEd,#ntTitle,#ntQ') && $('#ntEd')?.dataset.id === nu.id) return ntList();
  const n = ntCur();
  v.classList.toggle('ntopen', !!(nu.open && n));
  v.innerHTML = `<div class="ntwrap">
    <aside class="ntside">
      <header class="nthead"><div><div class="lbl">Notes you can search, with Word and Google Docs import</div><h1>Notes</h1></div><button class="btn solid" data-nt="new" title="New note">New</button></header>
      <div class="ntfind"><input id="ntQ" type="search" placeholder="Search your notes" value="${esc(nu.q)}" autocomplete="off" spellcheck="false" aria-label="Search your notes" role="combobox" aria-expanded="false" aria-controls="ntSug"><div id="ntSug" class="ntsug" role="listbox" hidden></div></div>
      <div id="ntList" class="ntlist"></div>
      <div class="ntfoot"><button class="link" data-nt="import">Import a Google Doc or Word file</button></div>
    </aside>
    <section class="ntdoc">${n ? `
      <div class="ntbar">
        <button class="iconbtn ntback" data-nt="back" title="All notes" aria-label="Back to all notes">‹</button>
        <select id="ntStyle" aria-label="Text style" title="Text style (${NTK}Alt+0–3)"><option value="p">Normal text</option><option value="h1">Title</option><option value="h2">Heading</option><option value="h3">Subheading</option></select>
        ${NT_TOOLS.map(([k, t, key, l]) => k === '|' ? '<span class="ntsep"></span>' : `<button class="nttb" data-ntc="${k}" title="${t}${key ? ` (${key})` : ''}" aria-label="${t}">${l}</button>`).join('')}
        <span class="grow"></span>
        <span class="lbl" id="ntSaved" aria-live="polite"></span>
        <button class="iconbtn" data-nt="more" title="Download, duplicate or delete" aria-label="More for this note">⋯</button>
      </div>
      <div class="ntscroll"><article class="ntpage">
        <input id="ntTitle" class="nttitle" value="${esc(n.title || '')}" placeholder="Untitled" aria-label="Note title" spellcheck="true">
        <div id="ntEd" class="nted" contenteditable="true" spellcheck="true" data-id="${n.id}" role="textbox" aria-multiline="true" aria-label="Note" data-ph="Start typing. # for a heading, - for a list.">${ntClean(n.html)}</div>
      </article></div>` : `<div class="emptyx ntempty"><b>${all.length ? 'Pick a note' : 'No notes yet.'}</b><span>Keep notes on arguments, opponents, judges, topic research or anything else, one document each. They save as you type, on this computer. Already have notes in Google Docs or Word? Import them.</span>
        <div class="actions"><button class="btn solid" data-nt="new">New note</button><button class="btn" data-nt="import">Import a doc</button></div></div>`}
    </section></div>`;
  ntList();
  if (n) { ntStyleSync(); ntCount(); ntHighlight(); }
}
const ntSorted = () => notes().slice().sort((a, b) => (b.updated || 0) - (a.updated || 0));
function ntList() {
  const box = $('#ntList'); if (!box) return;
  const list = ntSorted().filter(ntMatches), q = ntTerms().length;
  box.innerHTML = list.map(n => `<button class="ntitem ${n.id === nu.id ? 'on' : ''}" data-ntid="${n.id}">
      <span class="ntit"><b>${esc(ntTitle(n))}</b><span class="lbl">${esc(ntWhen(n.updated))}</span></span>
      <span class="ntsn">${ntSnippet(n) || '<i>Empty</i>'}</span></button>`).join('')
    || `<p class="lbl ntnone">${q ? 'No notes have that.' : 'Your notes show here.'}</p>`;
  if (q) box.insertAdjacentHTML('afterbegin', `<div class="lbl ntcountq">${list.length} note${list.length === 1 ? '' : 's'} <button class="link" data-nt="clearq">Clear</button></div>`);
}
function ntCount() {
  const ed = $('#ntEd'), s = $('#ntSaved'); if (!ed || !s) return;
  const w = (ed.innerText.match(/\S+/g) || []).length;
  s.textContent = `${w} word${w === 1 ? '' : 's'}`;
}
// the style menu follows the paragraph the caret is in
function ntStyleSync() {
  const sel = $('#ntStyle'), ed = $('#ntEd'); if (!sel || !ed) return;
  const s = getSelection(); let el = s.rangeCount ? s.anchorNode : null;
  if (el && el.nodeType === 3) el = el.parentElement;
  const blk = el && ed.contains(el) ? el.closest('h1,h2,h3,p,li,blockquote,div') : null;
  sel.value = blk && /^H[123]$/.test(blk.tagName) ? blk.tagName.toLowerCase() : 'p';
  for (const b of $$('[data-ntc]')) {
    const k = b.dataset.ntc;
    let on = false;
    try { on = k === 'b' ? document.queryCommandState('bold') : k === 'i' ? document.queryCommandState('italic') : k === 'u' ? document.queryCommandState('underline') : k === 'ul' ? document.queryCommandState('insertUnorderedList') : k === 'ol' ? document.queryCommandState('insertOrderedList') : k === 'mark' ? !!(el && el.closest('mark') && ed.contains(el.closest('mark'))) : k === 'quote' ? !!(blk && blk.closest('blockquote')) : false; } catch { }
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
  }
}

/* --- saving --- */
let ntSaveT = null;
function ntSaveSoon() {
  const n = ntCur(), ed = $('#ntEd'); if (!n || !ed || ed.dataset.id !== n.id) return;
  clearTimeout(ntSaveT);
  ntSaveT = setTimeout(() => ntSaveNow(), 400);
}
function ntSaveNow() {
  clearTimeout(ntSaveT);
  const n = ntCur(), ed = $('#ntEd'), t = $('#ntTitle'); if (!n || !ed || ed.dataset.id !== n.id) return;
  const html = ed.innerHTML === '<br>' ? '' : ed.innerHTML, title = t ? t.value : n.title;
  if (html === n.html && title === n.title) return;
  n.html = html; n.title = title; n.updated = Date.now(); save(); ntList(); ntCount();
}
window.addEventListener('beforeunload', () => { if (ui.view === 'notes') ntSaveNow(); });

function ntNew(fields) {
  ntSaveNow();
  const now = Date.now(), n = Object.assign({ id: uid(), title: '', html: '', created: now, updated: now }, fields || {});
  notes().unshift(n); nu.id = n.id; nu.open = true; nu.q = ''; save();
  if (ui.view !== 'notes') go('notes'); else renderNotes();
  (fields && fields.html ? $('#ntEd') : $('#ntTitle'))?.focus();
  return n;
}
function ntOpen(id) { ntSaveNow(); nu.id = id; nu.open = true; renderNotes(); if (matchMedia('(max-width:760px)').matches) $('#v-notes').scrollTop = 0; }
function ntDelete(n) {
  undoable(`Deleted ${ntTitle(n)}`, ['notes'], () => { S.notes = notes().filter(x => x !== n); if (nu.id === n.id) { nu.id = ''; nu.open = false; } renderNotes(); });
}
function ntMore() {
  const n = ntCur(); if (!n) return; ntSaveNow();
  openDrawer(`<div class="lbl">Note</div><h2>${esc(ntTitle(n))}</h2>
    <p class="note">Started ${esc(new Date(n.created || n.updated || Date.now()).toLocaleString())}. Last changed ${esc(new Date(n.updated || Date.now()).toLocaleString())}.</p>
    <div class="actions ntacts"><button class="btn" data-ntm="docx">Download .docx</button><button class="btn" data-ntm="txt">Download .txt</button><button class="btn" data-ntm="copy">Copy text</button><button class="btn" data-ntm="dup">Duplicate</button><button class="btn danger" data-ntm="del">Delete</button></div>`, 'notemore');
  drawer.onclick = async e => {
    const a = e.target.closest('[data-ntm]')?.dataset.ntm; if (!a) return;
    const file = ntTitle(n).replace(/[\\\/:*?"<>|]/g, ' ').trim().slice(0, 120) || 'Note';
    const dl = (blob, name) => { const u = URL.createObjectURL(blob), x = document.createElement('a'); x.href = u; x.download = name; document.body.append(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
    if (a === 'txt') return dl(new Blob([ntTitle(n) + '\n\n' + ntText(n.html).replace(/\n{3,}/g, '\n\n').trim() + '\n'], { type: 'text/plain' }), file + '.txt');
    if (a === 'copy') { try { await navigator.clipboard.writeText(ntText(n.html).trim()); toast('Copied'); } catch { toast('Couldn’t copy'); } return; }
    if (a === 'docx') {
      const r = await fetch('./api/notes/docx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: ntTitle(n), paras: ntParas(n.html) }) }).catch(() => null);
      if (!r || !r.ok) return toast('Couldn’t make the Word file');
      return dl(await r.blob(), file + '.docx');
    }
    if (a === 'dup') { closeDrawer(); return ntNew({ title: ntTitle(n) + ' copy', html: n.html }); }
    if (a === 'del') { closeDrawer(); return ntDelete(n); }
  };
}
// The note as paragraphs for the Word file: { style: h1|h2|h3|p|li|ol|quote, runs: [[flags, text]] }, flags 1 underline, 2 bold, 4 highlight, 8 italic.
function ntParas(html) {
  const d = document.createElement('div'); d.innerHTML = ntClean(html);
  const out = [], runs = (el, f = 0, acc = []) => {
    for (const c of el.childNodes) {
      if (c.nodeType === 3) { if (c.nodeValue) acc.push([f, c.nodeValue]); continue; }
      if (c.nodeType !== 1) continue;
      if (c.tagName === 'BR') { acc.push([f, '\n']); continue; }
      runs(c, f | ({ U: 1, B: 2, MARK: 4, I: 8 }[c.tagName] || 0), acc);
    }
    return acc;
  };
  let loose = null; // text sitting straight in the note, outside any paragraph
  for (const c of [...d.childNodes]) {
    const t = c.nodeType === 1 ? c.tagName : '';
    if (/^(H1|H2|H3|P|BLOCKQUOTE|UL|OL|HR)$/.test(t)) {
      loose = null;
      if (t === 'UL' || t === 'OL') for (const li of c.children) out.push({ style: t === 'OL' ? 'ol' : 'li', runs: runs(li) });
      else if (t !== 'HR') out.push({ style: t === 'BLOCKQUOTE' ? 'quote' : t.toLowerCase(), runs: runs(c) });
    } else {
      if (!loose) { loose = document.createElement('p'); out.push({ style: 'p', el: loose }); }
      loose.append(c);
    }
  }
  return out.map(p => p.el ? { style: 'p', runs: runs(p.el) } : p).map(p => ({ style: p.style, runs: p.runs.filter((r, i, a) => !(r[1] === '\n' && i === a.length - 1)) }));
}

/* --- importing a Google Doc or a Word file --- */
function ntImport() {
  openDrawer(`<div class="lbl">Notes</div><h2>Import a doc</h2>
    <div class="pfform">
    <p class="note">Paste a Google Docs link, or pick a Word (.docx), text or Markdown file. It comes in as a new note with its headings, bold, underlining, highlighting and lists. The doc itself isn’t changed.</p>
    <label><span class="lbl">Google Docs link</span><span class="pfimprow"><input id="ntiLink" type="url" placeholder="https://docs.google.com/document/d/…" autocomplete="off"><button type="button" class="btn" data-nti="link">Import</button></span></label>
    <p class="lbl ntor">or</p>
    <label class="mffpick"><input type="file" id="ntiFile" accept=".docx,.txt,.md,.html,.htm" multiple><span class="btn">Choose files</span><span class="mffname" id="ntiName">Word (.docx), text or Markdown</span></label>
    <p class="note">A Google Doc has to be shared so <b>anyone with the link can view</b>. If it’s private, use File → Download → Microsoft Word in Google Docs and pick that file here.</p>
    <div id="ntiOut" role="status"></div></div>`, 'noteimport');
  const out = m => { $('#ntiOut').innerHTML = m; };
  const run = async body => {
    out('<p class="note">Reading…</p>');
    const r = await fetch('./api/notes/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({ error: 'Couldn’t reach Podium’s server.' }));
    if (r.error) { out(`<p class="err">${esc(r.error)}</p>`); return null; }
    return r;
  };
  const make = (title, html) => { const n = ntNew({ title, html }); return n; };
  drawer.onclick = async e => {
    if (!e.target.closest('[data-nti=link]')) return;
    const link = $('#ntiLink').value.trim(); if (!link) return $('#ntiLink').focus();
    const r = await run({ link }); if (!r) return;
    closeDrawer(); make(r.title || 'Imported doc', ntFromParas(r.paras)); toast('Imported ' + (r.title || 'the doc'));
  };
  $('#ntiLink').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-nti=link]', drawer).click(); } });
  $('#ntiFile').addEventListener('change', async e => {
    const files = [...e.target.files]; if (!files.length) return;
    $('#ntiName').textContent = files.map(f => f.name).join(', ');
    let n = 0;
    for (const f of files) {
      const base = f.name.replace(/\.[^.]+$/, '');
      if (/\.(txt|md)$/i.test(f.name)) { make(base, ntFromText(await f.text())); n++; continue; }
      if (/\.html?$/i.test(f.name)) { make(base, ntClean(await f.text())); n++; continue; }
      const data = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(f); });
      const r = await run({ name: f.name, data }); if (!r) return;
      make(base, ntFromParas(r.paras)); n++;
    }
    closeDrawer(); toast(n === 1 ? 'Imported ' + files[0].name : `Imported ${n} notes`);
  });
}
// Paragraphs from a Word file (docxParas on the server) to a note
function ntFromParas(paras) {
  let html = '', list = '', blank = 0;
  const run = ([f, t]) => { let s = esc(t); if (f & 8) s = `<i>${s}</i>`; if (f & 1) s = `<u>${s}</u>`; if (f & 2) s = `<b>${s}</b>`; if (f & 4) s = `<mark>${s}</mark>`; return s; };
  for (const p0 of paras || []) {
    const p = Object.assign({}, p0), first = (p.runs || [])[0];
    const lm = !p.list && first && String(first[1]).match(/^(?:([•·▪◦–-])|\d+[.)])\t/);
    if (lm) { p.list = lm[1] ? 'ul' : 'ol'; p.runs = [[first[0], String(first[1]).slice(lm[0].length)], ...p.runs.slice(1)]; }
    const inner = (p.runs || []).map(run).join('').replace(/^\s+|\s+$/g, '').replace(/\n/g, '<br>');
    if (!inner) { if (list) { html += `</${list}>`; list = ''; } if (html && !blank++) html += '<p><br></p>'; continue; }
    blank = 0;
    if (p.list) { const want = p.list === 'ol' ? 'ol' : 'ul'; if (list !== want) { if (list) html += `</${list}>`; html += `<${want}>`; list = want; } html += `<li>${inner}</li>`; continue; }
    if (list) { html += `</${list}>`; list = ''; }
    const tag = p.level === 1 ? 'h1' : p.level === 2 ? 'h2' : p.level >= 3 ? 'h3' : 'p';
    html += `<${tag}>${inner}</${tag}>`;
  }
  if (list) html += `</${list}>`;
  return ntClean(html.replace(/(<p><br><\/p>)+$/, ''));
}
// Text or Markdown to a note: # headings, - and 1. lists, **bold**, *italic*
function ntFromText(text) {
  const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>').replace(/==(.+?)==/g, '<mark>$1</mark>');
  let html = '', list = '';
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const l = raw.trimEnd(), h = l.match(/^(#{1,3})\s+(.*)$/), ul = l.match(/^\s*[-*•]\s+(.*)$/), ol = l.match(/^\s*\d+[.)]\s+(.*)$/);
    const want = ul ? 'ul' : ol ? 'ol' : '';
    if (list && list !== want) { html += `</${list}>`; list = ''; }
    if (want) { if (!list) { html += `<${want}>`; list = want; } html += `<li>${inl((ul || ol)[1])}</li>`; continue; }
    if (h) html += `<h${h[1].length}>${inl(h[2])}</h${h[1].length}>`;
    else if (/^>\s?/.test(l)) html += `<blockquote>${inl(l.replace(/^>\s?/, ''))}</blockquote>`;
    else html += l.trim() ? `<p>${inl(l)}</p>` : '<p><br></p>';
  }
  if (list) html += `</${list}>`;
  return html.replace(/(<p><br><\/p>){2,}/g, '<p><br></p>');
}

/* --- formatting --- */
function ntCmd(k) {
  const ed = $('#ntEd'); if (!ed) return;
  if (!ed.contains(getSelection().anchorNode)) ed.focus();
  const ex = (c, v) => document.execCommand(c, false, v);
  if (k === 'b') ex('bold'); else if (k === 'i') ex('italic'); else if (k === 'u') ex('underline');
  else if (k === 'ul') ex('insertUnorderedList'); else if (k === 'ol') ex('insertOrderedList');
  else if (k === 'quote') { const s = getSelection(); let el = s.anchorNode; if (el && el.nodeType === 3) el = el.parentElement; ex('formatBlock', el && el.closest('blockquote') ? 'p' : 'blockquote'); }
  else if (k === 'mark') ntMark();
  else if (k === 'clear') { ex('removeFormat'); ex('formatBlock', 'p'); ntUnmark(); }
  else if (/^(p|h1|h2|h3)$/.test(k)) ex('formatBlock', k);
  ntEnsureBlocks(ed); ntSaveSoon(); ntStyleSync();
}
// highlight: wrap the selection in <mark>, or take it off if it's already highlighted
function ntMark() {
  const s = getSelection(); if (!s.rangeCount) return;
  let el = s.anchorNode; if (el && el.nodeType === 3) el = el.parentElement;
  if (el && el.closest('mark')) return ntUnmark();
  if (s.isCollapsed) return;
  const r = s.getRangeAt(0), m = document.createElement('mark');
  try { m.append(r.extractContents()); r.insertNode(m); s.removeAllRanges(); const nr = document.createRange(); nr.selectNodeContents(m); s.addRange(nr); } catch { }
}
function ntUnmark() {
  const ed = $('#ntEd'), s = getSelection(); if (!ed || !s.rangeCount) return;
  const r = s.getRangeAt(0);
  for (const m of [...ed.querySelectorAll('mark')]) if (r.intersectsNode(m)) m.replaceWith(...m.childNodes);
}
// Markdown-style shortcuts at the start of a line: "# " title, "## " heading, "### " subheading, "- " or "* " list, "1. " numbered, "> " quote
function ntAutoformat(ed) {
  const s = getSelection(); if (!s.isCollapsed || !s.rangeCount) return false;
  const node = s.anchorNode; if (!node || node.nodeType !== 3) return false;
  const blk = node.parentElement.closest('p,div,h1,h2,h3,li,blockquote');
  if (!blk || blk === ed || !ed.contains(blk) || blk.tagName === 'LI') return false;
  // only what's typed at the very start of the line
  const r0 = document.createRange(); r0.selectNodeContents(blk); r0.setEnd(node, s.anchorOffset);
  const before = r0.toString().replace(/\u00a0/g, ' ');
  const act = { '# ': 'h1', '## ': 'h2', '### ': 'h3', '- ': 'ul', '* ': 'ul', '1. ': 'ol', '> ': 'quote' }[before];
  if (!act) return false;
  s.removeAllRanges(); s.addRange(r0); document.execCommand('delete');
  ntCmd(act); return true;
}
// The note always holds paragraphs, so new lines are <p> and the style menu has something to change.
function ntEnsureBlocks(ed) {
  // a list or heading the browser put inside a paragraph: lift it out, splitting the paragraph around it
  for (const p of [...ed.querySelectorAll('p,h1,h2,h3')]) {
    if (!p.querySelector(':scope > ul, :scope > ol, :scope > p, :scope > h1, :scope > h2, :scope > h3, :scope > blockquote')) continue;
    let cur = null;
    for (const c of [...p.childNodes]) {
      if (c.nodeType === 1 && /^(UL|OL|P|H1|H2|H3|BLOCKQUOTE)$/.test(c.tagName)) { p.before(c); cur = null; }
      else { if (c.nodeType === 3 && !c.nodeValue.trim() && !cur) { c.remove(); continue; } if (!cur) { cur = document.createElement(p.tagName); p.before(cur); } cur.append(c); }
    }
    p.remove();
  }
  if (!ed.firstChild || ed.innerHTML === '<br>') { ed.innerHTML = '<p><br></p>'; const r = document.createRange(); r.setStart(ed.firstChild, 0); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); return; }
  // text typed straight into the note goes into a paragraph
  for (const c of [...ed.childNodes]) if (c.nodeType === 3 && c.nodeValue.trim() || c.nodeType === 1 && /^(B|I|U|MARK|SPAN|BR)$/.test(c.tagName)) {
    const s = getSelection(), had = s.rangeCount && c.contains(s.anchorNode) ? [s.anchorNode, s.anchorOffset] : null;
    const p = document.createElement('p'); c.before(p); p.append(c);
    if (had) { const r = document.createRange(); r.setStart(had[0], had[1]); r.collapse(true); s.removeAllRanges(); s.addRange(r); }
  }
}

/* --- events --- */
document.addEventListener('click', e => {
  if (ui.view !== 'notes') return;
  const v = $('#v-notes'); if (!v.contains(e.target)) return;
  const it = e.target.closest('[data-ntid]'); if (it) return ntOpen(it.dataset.ntid);
  const sg = e.target.closest('[data-ntsug]'); if (sg) { nu.q = sg.dataset.ntsug + ' '; const q = $('#ntQ'); q.value = nu.q; ntSugHide(); ntList(); ntHighlight(); return q.focus(); }
  const c = e.target.closest('[data-ntc]'); if (c) return ntCmd(c.dataset.ntc);
  const a = e.target.closest('[data-nt]')?.dataset.nt; if (!a) return;
  if (a === 'new') return ntNew();
  if (a === 'import') return ntImport();
  if (a === 'more') return ntMore();
  if (a === 'back') { ntSaveNow(); nu.open = false; return renderNotes(); }
  if (a === 'clearq') { nu.q = ''; renderNotes(); }
});
// keep the editor's selection when a toolbar button is pressed
document.addEventListener('mousedown', e => { if (e.target.closest('#v-notes [data-ntc]')) e.preventDefault(); });
document.addEventListener('change', e => { if (e.target.id === 'ntStyle') { const v = e.target.value; $('#ntEd').focus(); ntCmd(v); } });
document.addEventListener('input', e => {
  if (e.target.id === 'ntEd') { ntEnsureBlocks(e.target); if (e.inputType === 'insertText' && e.data === ' ') ntAutoformat(e.target); ntSaveSoon(); ntHighlight(); return; }
  if (e.target.id === 'ntTitle') return ntSaveSoon();
  if (e.target.id === 'ntQ') { nu.q = e.target.value; ntList(); ntHighlight(); ntSugShow(); }
});
document.addEventListener('focusin', e => { if (e.target.id === 'ntQ') ntSugShow(); if (e.target.id === 'ntEd') { try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { } if (!e.target.textContent && !e.target.querySelector('li,hr')) ntEnsureBlocks(e.target); } });
document.addEventListener('focusout', e => { if (e.target.id === 'ntQ') setTimeout(() => { if (document.activeElement?.id !== 'ntQ') ntSugHide(); }, 150); if (e.target.id === 'ntEd' || e.target.id === 'ntTitle') ntSaveNow(); });
document.addEventListener('selectionchange', () => { if (ui.view === 'notes' && document.activeElement?.id === 'ntEd') ntStyleSync(); });
document.addEventListener('paste', e => {
  if (e.target.closest?.('#ntEd') == null) return;
  const html = e.clipboardData.getData('text/html'), text = e.clipboardData.getData('text/plain');
  e.preventDefault();
  document.execCommand('insertHTML', false, html ? ntClean(html) : ntFromText(text).replace(/^<p>(.*)<\/p>$/s, m => /<\/p><p>|<(h\d|ul|ol|blockquote)/.test(m) ? m : m.slice(3, -4)));
  ntSaveSoon();
});
let ntSugI = -1;
function ntSugShow() {
  const box = $('#ntSug'), q = $('#ntQ'); if (!box || !q) return;
  const list = ntSuggest(q.value);
  ntSugI = -1;
  if (!list.length) return ntSugHide();
  box.innerHTML = `<div class="lbl">${q.value.trim() && !/\s$/.test(q.value) ? 'Words in your notes' : 'Common words in your notes'}</div>` + list.map(([full, w, n], i) => `<button type="button" role="option" class="ntsugi" data-ntsug="${esc(full)}" data-i="${i}"><span>${esc(w)}</span><span class="lbl">${n}</span></button>`).join('');
  box.hidden = false; q.setAttribute('aria-expanded', 'true');
}
function ntSugHide() { const box = $('#ntSug'); if (box) box.hidden = true; $('#ntQ')?.setAttribute('aria-expanded', 'false'); ntSugI = -1; }
document.addEventListener('keydown', e => {
  if (e.target.id === 'ntQ') {
    const box = $('#ntSug'), items = box && !box.hidden ? $$('.ntsugi', box) : [];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!items.length) return; e.preventDefault(); ntSugI = (ntSugI + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((b, i) => b.classList.toggle('on', i === ntSugI)); return; }
    if ((e.key === 'Enter' || e.key === 'Tab') && ntSugI >= 0 && items[ntSugI]) { e.preventDefault(); items[ntSugI].click(); return; }
    if (e.key === 'Enter') { e.preventDefault(); ntSugHide(); const first = $('#ntList [data-ntid]'); if (first) ntOpen(first.dataset.ntid); return; }
    if (e.key === 'Escape') { e.stopPropagation(); if (box && !box.hidden) ntSugHide(); else { nu.q = ''; e.target.value = ''; ntList(); ntHighlight(); } return; }
    return;
  }
  if (e.target.id === 'ntTitle' && (e.key === 'Enter' || e.key === 'ArrowDown')) { e.preventDefault(); const ed = $('#ntEd'); ed.focus(); ntEnsureBlocks(ed); let f = ed.firstChild; while (f && f.firstChild && f.nodeType === 1 && f.tagName !== 'BR') f = f.firstChild; const r = document.createRange(); if (f && f.nodeType === 3) r.setStart(f, 0); else r.setStart(f && f.tagName === 'BR' ? f.parentNode : ed, 0); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); return; }
  if (e.target.id !== 'ntEd') return;
  const ed = x => e.target.contains(x);
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.altKey && /^Digit[0-3]$/.test(e.code)) { e.preventDefault(); return ntCmd(['p', 'h1', 'h2', 'h3'][+e.code.slice(5)]); }
  if (mod && e.shiftKey && e.code === 'KeyH') { e.preventDefault(); return ntCmd('mark'); }
  if (mod && e.shiftKey && e.code === 'Digit8') { e.preventDefault(); return ntCmd('ul'); }
  if (mod && e.shiftKey && e.code === 'Digit7') { e.preventDefault(); return ntCmd('ol'); }
  if (mod && e.code === 'Backslash') { e.preventDefault(); return ntCmd('clear'); }
  if (mod && /^Key[BIU]$/.test(e.code)) { setTimeout(() => { ntSaveSoon(); ntStyleSync(); }); return; }
  // Enter on an empty list item ends the list
  if (e.key === 'Enter' && !e.shiftKey) {
    const s = getSelection(); let el = s.anchorNode; if (el && el.nodeType === 3) el = el.parentElement;
    const li = el && el.closest('li');
    if (li && ed(li) && !li.textContent.trim() && !li.querySelector('ul,ol')) { e.preventDefault(); ntCmd(li.parentElement.tagName === 'OL' ? 'ol' : 'ul'); return; }
  }
  // Enter at the end of a heading starts normal text, like Google Docs
  if (e.key === 'Enter' && !e.shiftKey) {
    const s = getSelection(); let el = s.anchorNode; if (el && el.nodeType === 3) el = el.parentElement;
    const h = el && el.closest('h1,h2,h3,blockquote');
    if (h && s.isCollapsed) { const r = document.createRange(); r.selectNodeContents(h); r.setStart(s.anchorNode, s.anchorOffset); if (!r.toString()) { e.preventDefault(); const p = document.createElement('p'); p.innerHTML = '<br>'; h.after(p); const nr = document.createRange(); nr.setStart(p, 0); nr.collapse(true); s.removeAllRanges(); s.addRange(nr); ntSaveSoon(); ntStyleSync(); } }
  }
  // Backspace at the start of a heading or quote turns it back into normal text
  if (e.key === 'Backspace') {
    const s = getSelection(); let el = s.anchorNode; if (el && el.nodeType === 3) el = el.parentElement;
    const h = el && el.closest('h1,h2,h3,blockquote');
    if (h && s.isCollapsed) { const r = document.createRange(); r.selectNodeContents(h); r.setEnd(s.anchorNode, s.anchorOffset); if (!r.toString()) { e.preventDefault(); ntCmd('p'); } }
  }
  // Tab in a list moves the item in or out a level; elsewhere it puts in some space
  if (e.key === 'Tab') {
    e.preventDefault();
    let el = getSelection().anchorNode; if (el && el.nodeType === 3) el = el.parentElement;
    if (el && el.closest('li')) document.execCommand(e.shiftKey ? 'outdent' : 'indent'); else if (!e.shiftKey) document.execCommand('insertText', false, '\u00a0\u00a0\u00a0\u00a0');
    ntSaveSoon();
  }
}, true);

RENDERERS.notes = renderNotes;
