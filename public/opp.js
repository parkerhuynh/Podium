/* ================= Opponent notes =================
   A page for every team you've debated: your record against them, every round (tournament, side, judge, result, the
   RFD), the judges who've seen you two, what they ran against you (the sheets on their side of your flows), their
   record at tournaments you tracked, and your own notes and arguments to expect, which you type here and keep.
   The list is the "Opponents" tab on RFDs; a team's page opens from there, day mode, the prep sheet or ⌘K.
   Teams are matched by name the same way judge profiles match ("Example" and "Example AB" are one team).
   Your notes are S.oppNotes[key] = { notes, args: [..], updated }. Plain matching and counting: no AI. */
VIEWS.push('opp');
const OP = ui.opp = ui.opp || { key: '', q: '' };
const oppNotesAll = () => (S.oppNotes = S.oppNotes && typeof S.oppNotes === 'object' ? S.oppNotes : {});

// Every team you've faced, from RFDs, your Tournaments pairings and your flows, merged by name.
function oppIndex() {
  const M = new Map(), add = (name, kind, x) => {
    name = String(name || '').trim(); if (!name || /^(bye|tba|tbd|-+)$/i.test(name)) return;
    const k = jdKey(name); if (!k) return;
    let e = M.get(k) || [...M.values()].find(v => oppSame(v.key, k));
    if (!e) M.set(k, e = { key: k, names: new Map(), n: 0, last: '' });
    e.names.set(name, (e.names.get(name) || 0) + 1); e.n++;
    const d = kind === 'rfd' ? x.date : kind === 'flow' ? x.date : x.date; if (d && d > e.last) e.last = d;
  };
  for (const r of S.rfds || []) add(r.opp, 'rfd', r);
  for (const t of typeof tourns === 'function' ? tourns() : []) {
    if (!t.me) continue;
    for (const r of t.rounds || []) for (const p of r.pairs || []) { if (p.aff === t.me) add(p.neg, 'tourn', t); else if (p.neg === t.me) add(p.aff, 'tourn', t); }
  }
  for (const f of S.flows || []) add(f.opp, 'flow', f);
  for (const k of Object.keys(oppNotesAll())) { const n = oppNotesAll()[k]; if (n && n.name && !M.has(k)) add(n.name, 'note', {}); }
  return [...M.values()].map(e => {
    const name = [...e.names.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0];
    const hist = rpOppHistory(name), w = hist.filter(h => h.result === 'W').length, l = hist.filter(h => h.result === 'L').length;
    return { key: e.key, name, hist, w, l, last: e.last || (hist[0] && hist[0].date) || '', flows: (S.flows || []).filter(f => oppSame(f.opp, name)), note: oppNotesAll()[e.key] };
  }).sort((a, b) => (b.last || '').localeCompare(a.last || '') || a.name.localeCompare(b.name));
}
const oppFind = (all, name) => all.find(e => e.key === jdKey(name)) || all.find(e => oppSame(e.name, name));
function oppOpen(name) { const all = oppIndex(), e = oppFind(all, name); OP.key = e ? e.key : jdKey(name); OP.name = e ? e.name : String(name || ''); go('opp'); }
// A link that opens a team's page.
const oppLink = name => name && String(name).trim() ? `<button class="link oplink" data-oppopen="${esc(name)}">${esc(name)}</button>` : '';

/* --- the list (RFDs → Opponents) --- */
function oppListHTML() {
  const q = (OP.q || '').trim().toLowerCase(), all = oppIndex(), list = all.filter(e => !q || e.name.toLowerCase().includes(q) || [...(e.note ? [e.note.notes || '', ...(e.note.args || [])] : [])].join(' ').toLowerCase().includes(q));
  if (!all.length) return `<div class="emptyx"><b>No opponents yet.</b><span>Teams show up here once they’re on an RFD, a flow (Round details → Opponent) or your pairings on the Tournaments page. Each one gets a page with your record against them, every round, the judges, what they ran and your notes.</span></div>`;
  return `<div class="pftools"><input id="opQ" type="search" placeholder="Find a team, or a word in your notes" value="${esc(OP.q || '')}" aria-label="Find a team"><span class="lbl">${all.length} team${all.length === 1 ? '' : 's'}</span></div>
    <table class="tntab optab"><thead><tr><th>Team</th><th>You vs them</th><th>Last met</th><th>Flows</th><th>What they ran</th><th>Notes</th></tr></thead><tbody>
    ${list.map(e => { const ran = rpArgs({ opp: e.name, args: (e.note && e.note.args) || [] }).slice(0, 4); return `<tr data-oppopen="${esc(e.name)}" tabindex="0" role="button">
      <td><b>${esc(e.name)}</b></td><td>${e.w + e.l ? `<span class="${e.w > e.l ? 'opw' : e.l > e.w ? 'opl' : ''}">${e.w}–${e.l}</span>` : '<span class="lbl">–</span>'}</td>
      <td>${esc(e.last || '')}</td><td>${e.flows.length || ''}</td><td>${ran.map(a => `<span class="pftag">${esc(a)}</span>`).join(' ')}</td>
      <td>${e.note && (e.note.notes || '').trim() ? '<span class="lbl">✎ yes</span>' : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="lbl">No team matches.</td></tr>'}
    </tbody></table>`;
}

/* --- one team's page --- */
function renderOpp() {
  const v = $('#v-opp'); if (!v) return;
  opFlush(); // notes typed in the last moment are saved before the page is drawn again
  $$('.nav .v').forEach(b => b.classList.toggle('on', b.dataset.view === 'rfds'));
  const all = oppIndex(), e = all.find(x => x.key === OP.key) || (OP.name && oppFind(all, OP.name));
  const name = e ? e.name : OP.name || '';
  if (!name) { v.innerHTML = `<header class="vh"><div><div class="lbl">Opponent notes</div><h1>Opponents</h1></div><div class="tools"><button class="btn" data-op="back">Back to RFDs</button></div></header>${oppListHTML()}`; return; }
  const key = e ? e.key : jdKey(name), note = oppNotesAll()[key] || {}, hist = e ? e.hist : rpOppHistory(name);
  const w = hist.filter(h => h.result === 'W').length, l = hist.filter(h => h.result === 'L').length;
  const recs = rpOppRecords(name), ran = rpTheirArgs(name), args = rpArgs({ opp: name, args: note.args || [] });
  // judges who've seen you two, with your record in front of each
  const J = new Map();
  for (const h of hist) for (const j of jdSplit(h.judge)) { const k = jdKey(j); const x = J.get(k) || { name: j, w: 0, l: 0, n: 0 }; x.n++; if (h.result === 'W') x.w++; if (h.result === 'L') x.l++; J.set(k, x); }
  const judges = [...J.values()].sort((a, b) => b.n - a.n);
  const sides = ['aff', 'neg'].map(s => { const a = hist.filter(h => h.side === s); return `${a.filter(h => h.result === 'W').length}–${a.filter(h => h.result === 'L').length}`; });
  v.innerHTML = `<header class="vh"><div><div class="lbl">Opponent notes</div><h1>${esc(name)}</h1></div>
      <div class="tools"><button class="btn" data-op="list">All opponents</button>${typeof rpGo === 'function' ? `<button class="btn" ${rpGo({ opp: name })}>Prep sheet</button>` : ''}<button class="btn" data-op="print">Print</button></div></header>
    <div class="tnhead">
      <div class="tnstat ${w > l ? 'rfdw' : ''}"><b>${hist.length ? `${w}–${l}` : '–'}</b><span>you against them</span></div>
      <div class="tnstat"><b>${sides[0]}</b><span>when you’re aff</span></div>
      <div class="tnstat"><b>${sides[1]}</b><span>when you’re neg</span></div>
      <div class="tnstat"><b>${hist.length}</b><span>round${hist.length === 1 ? '' : 's'}</span></div>
    </div>
    <div class="opgrid">
      <section class="opp-sec"><div class="lbl h">Your notes</div>
        <textarea id="opNotes" rows="8" placeholder="How they debate, what they read on each side, what worked against them, who their coach is…">${esc(note.notes || '')}</textarea>
        <div class="lbl h">Arguments to expect</div>
        <div class="opargs">${args.map(a => `<span class="pftag">${esc(a)}${(note.args || []).some(x => x.toLowerCase() === a.toLowerCase()) ? ` <button class="link" data-oprmarg="${esc(a)}" aria-label="Remove ${esc(a)}">×</button>` : ''}</span>`).join(' ') || '<span class="lbl">Nothing yet: flow a round against them, or add one.</span>'}</div>
        <form id="opArgF" class="row" autocomplete="off"><input name="a" placeholder="Add an argument, like Fed DA or Cap K" aria-label="Add an argument"><button class="btn">Add</button></form>
        <p class="lbl" id="opSaved">${note.updated ? 'Saved ' + new Date(note.updated).toLocaleDateString() : 'Notes save as you type, on this computer.'}</p>
      </section>
      <section class="opp-sec"><div class="lbl h">Rounds against them</div>
        ${hist.length ? `<table class="tntab"><tbody>${hist.map(h => `<tr${h.rfd ? ` data-oprfd="${h.rfd.id}" tabindex="0" role="button" title="Open the RFD"` : ''}><td>${rpRes(h.result)}</td><td>${esc(h.tourn || '')} <span class="lbl">${esc(h.round || '')}${h.date ? ' · ' + esc(h.date) : ''}</span></td><td>${rpSideName(h.side)}</td><td>${typeof jdLinks === 'function' ? jdLinks(h.judge) : esc(h.judge || '')}</td><td>${h.rfd && rfdBody(h.rfd).trim() ? `<span class="lbl">${esc(rfdBody(h.rfd).trim().slice(0, 90))}${rfdBody(h.rfd).trim().length > 90 ? '…' : ''}</span>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="note">No rounds against them yet (as far as RFDs and Tournaments know).</p>'}
        <div class="lbl h">Judges who’ve seen you two</div>
        ${judges.length ? `<table class="tntab"><tbody>${judges.map(j => `<tr><td>${typeof jdLink === 'function' ? jdLink(j.name) : esc(j.name)}</td><td>${j.w}–${j.l}</td><td class="lbl">${j.n} round${j.n === 1 ? '' : 's'}</td></tr>`).join('')}</tbody></table>` : '<p class="lbl">None yet.</p>'}
      </section>
      <section class="opp-sec"><div class="lbl h">What they ran against you</div>
        ${ran.length ? ran.map(({ f, sheets }) => `<div class="opflow"><button class="link" data-opflow="${f.id}">${esc(flowTitle(f))}</button> <span class="lbl">${esc(f.date || '')}</span><div>${sheets.map(sh => `<span class="pftag">${esc(sh.name)}</span>`).join(' ') || '<span class="lbl">No sheets on their side.</span>'}</div></div>`).join('') : '<p class="lbl">No flows against them yet.</p>'}
        <div class="lbl h">Their record at tournaments you tracked</div>
        ${recs.length ? `<table class="tntab"><tbody>${recs.map(x => `<tr><td>${esc(x.t.name)}</td><td>${x.x.w}–${x.x.l}</td><td class="lbl">${ordinal(x.rank)} of ${x.of}</td></tr>`).join('')}</tbody></table>` : '<p class="lbl">Not at any tournament you tracked with pairings.</p>'}
      </section>
    </div>`;
}
function oppNoteSet(key, name, fn) { const all = oppNotesAll(), n = all[key] = all[key] || { notes: '', args: [] }; n.name = name; fn(n); n.updated = Date.now(); save(); }
function oppPrint() {
  const v = $('#v-opp'); if (!v) return;
  const clone = v.cloneNode(true); $$('button.btn, form, .tools', clone).forEach(x => x.remove());
  const ta = $('#opNotes', clone); if (ta) { const d = document.createElement('div'); d.style.whiteSpace = 'pre-wrap'; d.textContent = $('#opNotes').value || '—'; ta.replaceWith(d); }
  printDoc(`<!doctype html><html><head><title>${esc($('h1', v).textContent)}</title><style>body{font:11px/1.4 system-ui,Arial,sans-serif;margin:16px;color:#111}table{border-collapse:collapse;width:100%;margin:4px 0 10px}td{border-bottom:1px solid #ddd;padding:3px 6px;vertical-align:top}.lbl{color:#666}.lbl.h{font-weight:700;color:#111;margin:12px 0 4px}.tnhead{display:flex;gap:24px;margin:8px 0}.tnstat b{display:block;font-size:16px}.pftag{display:inline-block;border:1px solid #ccc;border-radius:10px;padding:0 6px;margin:1px}.rfdres.w{color:#137333;font-weight:700}.rfdres.l{color:#c5221f;font-weight:700}button.link{border:0;background:none;padding:0;font:inherit;color:inherit}</style></head><body>${clone.innerHTML}</body></html>`);
}

/* --- clicks and typing --- */
document.addEventListener('click', e => {
  const o = e.target.closest('[data-oppopen]'); if (o && !e.target.closest('[data-jdopen]')) { e.preventDefault(); return oppOpen(o.dataset.oppopen); }
  if (ui.view !== 'opp' || !e.target.closest('#v-opp')) return;
  const a = e.target.closest('[data-op]')?.dataset.op;
  if (a === 'back') return go('rfds');
  if (a === 'list') { ru.tab = 'opps'; return go('rfds'); }
  if (a === 'print') return oppPrint();
  const fl = e.target.closest('[data-opflow]'); if (fl) { ui.flowId = fl.dataset.opflow; ui.sheetId = null; return go('flow'); }
  const rf = e.target.closest('[data-oprfd]'); if (rf && !e.target.closest('button')) { const r = (S.rfds || []).find(x => x.id === rf.dataset.oprfd); if (r) return rfdEdit(r); }
  const rm = e.target.closest('[data-oprmarg]'); if (rm) { const all = oppIndex(), x = all.find(y => y.key === OP.key); const name = x ? x.name : OP.name; oppNoteSet(OP.key, name, n => { n.args = (n.args || []).filter(y => y.toLowerCase() !== rm.dataset.oprmarg.toLowerCase()); }); return renderOpp(); }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'opArgF') return; e.preventDefault();
  const a = e.target.a.value.trim(); if (!a) return;
  const x = oppIndex().find(y => y.key === OP.key), name = x ? x.name : OP.name;
  oppNoteSet(OP.key, name, n => { n.args = n.args || []; if (!n.args.some(y => y.toLowerCase() === a.toLowerCase())) n.args.push(a); });
  renderOpp(); const inp = $('#opArgF input'); if (inp) inp.focus();
});
let opT = null, opPending = null;
function opFlush() { if (!opPending) return; clearTimeout(opT); const p = opPending; opPending = null; oppNoteSet(p.key, p.name, n => { n.notes = p.val; }); }
document.addEventListener('input', e => {
  if (e.target.id === 'opQ') { OP.q = e.target.value; const pos = e.target.selectionStart; renderRfds(); const q = $('#opQ'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } return; }
  if (e.target.id !== 'opNotes') return;
  const val = e.target.value, key = OP.key, x = oppIndex().find(y => y.key === key), name = x ? x.name : OP.name;
  opPending = { key, name, val }; clearTimeout(opT); opT = setTimeout(() => { opFlush(); const s = $('#opSaved'); if (s) s.textContent = 'Saved'; }, 400);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('tr[data-oppopen]')) oppOpen(e.target.dataset.oppopen); });
RENDERERS.opp = renderOpp;

// Day mode's opponent panel and the prep sheet link to the team's page.
if (typeof dyOppHTML === 'function') {
  const opDyBase = dyOppHTML;
  dyOppHTML = function (t, nx) { const h = opDyBase.apply(this, arguments); return nx && nx.opp ? h.replace(/(<div class="hph"><b>Opponent<\/b>)/, `$1<button class="link" data-oppopen="${esc(nx.opp)}">Opponent notes</button>`) : h; };
}
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => {
  add('Page', 'Opponents', 'Every team you’ve debated, with your notes', () => { ru.tab = 'opps'; go('rfds'); }, '', 'opponent teams notes scouting record');
  for (const e of oppIndex().slice(0, 60)) add('Opponent', e.name, `${e.w + e.l ? e.w + '–' + e.l + ' against them' : 'opponent'}${e.last ? ' · ' + e.last : ''}`, () => oppOpen(e.name), '', 'opponent team notes ' + e.name);
});
