/* ---------------- File checklist (under the Tasks list) ---------------- */
// Pick what kind of file you're making; Podium lists the parts that file needs. Check each part off as you
// hand it in, add a note or link to where it is, and add parts of your own.
const FILE_TYPES = [
  ['1ac', '1AC', ['Plan text', 'Inherency', 'Advantage 1: uniqueness', 'Advantage 1: internal link', 'Advantage 1: impact', 'Advantage 2', 'Solvency', 'Framing']],
  ['da', 'Disad (DA)', ['1NC shell', 'Uniqueness', 'Link', 'Internal link', 'Impact']],
  ['cp', 'Counterplan (CP)', ['1NC shell', 'Solvency', 'Net benefits', 'Perms/Theory']],
  ['k', 'Kritik (K)', ['1NC shell', 'Link', 'Impact', 'Alternative', 'Perms/Theory']],
  ['t', 'Topicality (T)', ['Interpretation', 'Violation', 'Standards', 'Voters']],
  ['theory', 'Theory', ['Interpretation', 'Violation', 'Standards', 'Voters']],
  ['case', 'Case neg', ['Solvency', 'Advantage answers', 'Impact defense', 'Case turns']],
  ['aff', 'Aff answers (2AC)', ['2AC vs. DAs', '2AC vs. CPs', '2AC vs. Ks', '2AC vs. T', 'Add-ons', '1AR extensions', '2AR overview']],
  ['impact', 'Impact turn', ['Uniqueness', 'Link', 'Impact']],
  ['custom', 'Something else', []],
];
// A file can have a due date (l.due) and, in a team workspace, someone it's for: l.to and l.from = { id, name }, l.toAt.
// The people are the workspace's members (S.squad); workspaces.js tells you when one is yours.
const fcTeam = () => typeof wsInTeam === 'function' && wsInTeam();
const fcMine = l => !!(l.to && S.settings.memberId && l.to.id === S.settings.memberId);
const fcDone = l => (l.parts || []).length > 0 && l.parts.every(p => p.done);
const fcLate = l => !!l.due && l.due < today() && !fcDone(l);
const fcSort = (a, b) => fcMine(b) - fcMine(a) || (a.due || '9999').localeCompare(b.due || '9999');
function fcDue(l) {
  if (!l.due || fcDone(l)) return '';
  const n = Math.round((parseYmd(today()) - parseYmd(l.due)) / 864e5);
  return `<span class="fcdue ${n > 0 ? 'late' : ''}">${n > 0 ? `${n} day${n === 1 ? '' : 's'} late` : n === 0 ? 'due today' : 'due ' + esc(fmtDate(l.due))}</span>`;
}
function fcPeople(to, none) {
  const me = wsMemberId(), ms = (S.squad || []).filter(m => m.id !== me).map(m => [m.id, m.name || 'A teammate']).sort((a, b) => a[1].localeCompare(b[1]));
  ms.unshift([me, 'Me']);
  if (to && !ms.some(m => m[0] === to.id)) ms.push([to.id, to.name || 'A teammate']);
  return `<option value="">${none}</option>` + ms.map(([id, n]) => `<option value="${esc(id)}" ${to && to.id === id ? 'selected' : ''}>${esc(n)}</option>`).join('');
}
function fcAssign(l, id) {
  const me = wsMemberId();
  if (!id) { delete l.to; delete l.from; delete l.toAt; return; }
  l.to = { id, name: id === me ? wsMyName() : ((S.squad || []).find(m => m.id === id) || l.to || {}).name || 'A teammate' };
  l.from = { id: me, name: wsMyName() }; l.toAt = Date.now();
  if (!l.parts.length) l.parts.push({ id: uid(), text: 'The whole file', done: false }); // something to check off when it's handed in
}
const ftype = k => FILE_TYPES.find(t => t[0] === k) || FILE_TYPES[FILE_TYPES.length - 1];

function renderFileCheck() {
  const el = $('#fileCheck'); if (!el) return;
  S.fileLists = S.fileLists || [];
  for (const l of S.fileLists) for (const p of l.parts || []) if (p.text === 'Perms/theory') p.text = 'Perms/Theory';
  const sel = ui.fcType || 'da';
  el.innerHTML = `<div class="group fcwrap"><div class="lbl"><span>File checklist</span><span>${S.fileLists.length || ''}</span></div>
    <div class="fcnew">
      <label class="sr" for="fcType">Kind of file</label>
      <select id="fcType">${FILE_TYPES.map(([k, n]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <input id="fcName" placeholder="Name it, e.g. States CP (optional)" autocomplete="off">
      ${fcTeam() ? `<select id="fcTo" aria-label="Who it’s for">${fcPeople(ui.fcTo && { id: ui.fcTo }, 'For: nobody yet')}</select>` : ''}
      <label class="fcduein"><span class="lbl">Due</span><input type="date" id="fcDue" value="${esc(ui.fcDue || '')}"></label>
      <button class="btn solid" data-fc="new">Start file</button>
    </div>
    ${fcTeam() && !(S.squad || []).some(m => m.id !== wsMemberId()) ? '<p class="note">To give a file to a teammate, invite them first. They show up in this list once they’ve opened the workspace. <button class="link" data-wsa="manage">Invite</button></p>' : ''}
    ${S.fileLists.map(fcList).join('')}
    ${S.fileLists.length ? '' : `<div class="fcempty"><span class="note">Making a file? Pick its kind for a checklist of its parts:</span><div class="fcquick">${FILE_TYPES.filter(([k]) => ['da', 'cp', 'k', 't', '1ac'].includes(k)).map(([k, n]) => `<button class="btn" data-fcquick="${k}">${esc(n.replace(/ \(.*\)/, ''))}</button>`).join('')}</div></div>`}
  </div>`;
}
function fcList(l) {
  const done = l.parts.filter(p => p.done).length, all = l.parts.length;
  return `<div class="fclist ${l.shut ? 'shut' : ''}" data-fl="${l.id}">
    <div class="fchead">
      <button class="fctoggle" data-fc="shut" aria-expanded="${!l.shut}" title="${l.shut ? 'Show' : 'Hide'} parts">${l.shut ? '▸' : '▾'}</button>
      <input class="fcname" data-fc="lname" value="${esc(l.name)}" aria-label="Checklist name" title="Click to rename" spellcheck="false"><span class="tag">${esc(ftype(l.type)[1])}</span>
      ${l.to ? `<span class="fcto">for ${fcMine(l) ? 'you' : esc(l.to.name || 'a teammate')}</span>` : ''}${fcDue(l)}
      <span class="fcbar" aria-hidden="true"><i style="width:${all ? Math.round(done / all * 100) : 0}%"></i></span>
      <span class="fccount">${done}/${all}${all && done === all ? ' · done' : ''}</span>
      <button class="iconbtn sm" data-fc="del" aria-label="Delete the ${esc(l.name)} checklist" title="Delete this checklist">×</button>
    </div>
    ${l.shut ? '' : `<div class="fcparts"><div class="fcwho">${fcTeam() ? `<label><span class="lbl">For</span><select data-fc="to">${fcPeople(l.to, 'Nobody yet')}</select></label>` : ''}<label><span class="lbl">Due</span><input type="date" data-fc="due" value="${esc(l.due || '')}"></label>${l.from && l.to && l.from.id !== l.to.id ? `<span class="note">Given by ${esc(l.from.name)}</span>` : ''}</div>
      ${l.parts.map(p => `<div class="fcpart ${p.done ? 'done' : ''}" data-fp="${p.id}">
        <div class="fcmain"><input type="checkbox" data-fc="tick" ${p.done ? 'checked' : ''} aria-label="Done: ${esc(p.text)}"><input class="fcpname" data-fc="name" value="${esc(p.text)}" aria-label="Part name" spellcheck="false">${typeof teamWho === 'function' ? teamWho(p, p.done ? 'checked by' : 'by') : ''}</div>
        <input class="fcnote" data-fc="note" value="${esc(p.note || '')}" placeholder="${p.done ? 'Where is it? Link or note' : 'Note'}" aria-label="Note for ${esc(p.text)}">
        <button class="link fcx" data-fc="rmpart" aria-label="Remove ${esc(p.text)}" title="Remove this part">×</button>
      </div>`).join('')}
      <div class="fcadd"><input data-fc="addin" placeholder="Add a part" aria-label="Add a part to ${esc(l.name)}"><button class="btn" data-fc="add">Add</button></div></div>`}
  </div>`;
}
function fcNew() {
  const type = $('#fcType').value, t = ftype(type), name = $('#fcName').value.trim() || (type === 'custom' ? 'Untitled file' : t[1]);
  S.fileLists = S.fileLists || [];
  const l = { id: uid(), type, name, at: Date.now(), parts: t[2].map(text => ({ id: uid(), text, done: false })) };
  if (ui.fcDue) l.due = ui.fcDue;
  if (fcTeam() && ui.fcTo) { fcAssign(l, ui.fcTo); if (!fcMine(l)) toast(`${name} is for ${l.to.name}. They’ll see it on their Home.`); }
  ui.fcTo = ui.fcDue = '';
  S.fileLists.unshift(l);
  save(); renderFileCheck();
  if (type === 'custom') { const i = $(`[data-fl="${S.fileLists[0].id}"] [data-fc="addin"]`); if (i) i.focus(); }
}
function fcAdd(l, input) {
  const text = input.value.trim(); if (!text) return;
  l.parts.push({ id: uid(), text, done: false }); save(); renderFileCheck();
  const i = $(`[data-fl="${l.id}"] [data-fc="addin"]`); if (i) i.focus();
}
document.addEventListener('change', e => {
  if (e.target.id === 'fcType') { ui.fcType = e.target.value; return; }
  if (e.target.id === 'fcTo') { ui.fcTo = e.target.value; return; }
  if (e.target.id === 'fcDue') { ui.fcDue = e.target.value; return; }
  const t = e.target.closest('[data-fc]'); if (!t || !t.closest('#fileCheck')) return;
  const l = (S.fileLists || []).find(x => x.id === t.closest('[data-fl]')?.dataset.fl); if (!l) return;
  const p = l.parts.find(x => x.id === t.closest('[data-fp]')?.dataset.fp);
  if (t.dataset.fc === 'tick' && p) { p.done = t.checked; p.doneAt = t.checked ? Date.now() : null; save(); renderFileCheck(); if (l.parts.every(x => x.done)) toast(l.name + ': every part is in.'); }
  if (t.dataset.fc === 'to') { fcAssign(l, t.value); save(); renderFileCheck(); }
  if (t.dataset.fc === 'due') { if (t.value) l.due = t.value; else delete l.due; save(); renderFileCheck(); }
  if (t.dataset.fc === 'note' && p) { p.note = t.value.trim(); save(); }
  if (t.dataset.fc === 'lname') { const v = t.value.trim(); if (v) { l.name = v; save(); } else t.value = l.name; }
  if (t.dataset.fc === 'name' && p) { const v = t.value.trim(); if (v) { p.text = v; save(); } else t.value = p.text; }
});
document.addEventListener('keydown', e => {
  if (!e.target.closest || !e.target.closest('#fileCheck') || e.key !== 'Enter') return;
  if (e.target.id === 'fcName') { e.preventDefault(); return fcNew(); }
  const l = (S.fileLists || []).find(x => x.id === e.target.closest('[data-fl]')?.dataset.fl); if (!l) return;
  if (e.target.dataset.fc === 'addin') { e.preventDefault(); fcAdd(l, e.target); }
  if (e.target.dataset.fc === 'note' || e.target.dataset.fc === 'name' || e.target.dataset.fc === 'lname') { e.preventDefault(); e.target.blur(); }
});
document.addEventListener('click', e => {
  const q = e.target.closest('[data-fcquick]'); if (q) { $('#fcType').value = q.dataset.fcquick; return fcNew(); }
  const t = e.target.closest('[data-fc]'); if (!t || !t.closest('#fileCheck')) return;
  const a = t.dataset.fc;
  if (a === 'new') return fcNew();
  const l = (S.fileLists || []).find(x => x.id === t.closest('[data-fl]')?.dataset.fl); if (!l) return;
  if (a === 'shut') { l.shut = !l.shut; save(); renderFileCheck(); }
  if (a === 'add') fcAdd(l, $('[data-fc="addin"]', t.closest('.fcadd')));
  if (a === 'rmpart') { l.parts = l.parts.filter(p => p.id !== t.closest('[data-fp]').dataset.fp); save(); renderFileCheck(); }
  if (a === 'del') {
    undoable(`Deleted the ${l.name} checklist`, ['fileLists'], () => { const i = S.fileLists.indexOf(l); S.fileLists.splice(i, 1); renderFileCheck(); });
  }
});
