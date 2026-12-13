/* ================= Round recap =================
   When a flow reaches "Round over" (the last speech's Next, the Round over chip, or day mode's timer), Podium saves a
   recap of the round into RFDs on its own: what each side dropped, what you starred and your cross-ex notes, with the
   tournament, round, opponent, judge and your side filled in (and the result, once Tournaments has it). The RFD is
   linked to the flow by r.flowId, so finishing the same flow again updates that RFD instead of adding another.
   On the RFDs page the recap shows under the round, and "Recap PDF" prints the RFD, the recap and every flow sheet as
   one document (Save as PDF in the print window). Plain lists from the flow: no AI. */

// The RFD this flow's recap went into.
// A flow shared with your partner (f.share) is one round: their copy finishing finds the same RFD through Team sync.
const rcFind = f => f && (S.rfds || []).find(r => r.flowId === f.id || (f.share && r.flowShare === f.share)) || null;
const rcFlow = r => r && r.flowId ? (S.flows || []).find(f => f.id === r.flowId || (r.flowShare && f.share === r.flowShare)) || null : null;
const rcRound = f => f.round ? (/^\d+$/.test(String(f.round)) ? 'R' + f.round : String(f.round)) : '';

// What's worth keeping from the flow, as plain text (the flow can change or be deleted later; the recap stays).
function rcMake(f) {
  const { F, byA, byN, stars } = roundLists(f), SN2 = sideNames(f);
  const line = x => ({ sheet: x.sh.name || '', col: colName(f, x.c), t: String(x.t || '').split('\n')[0].trim().slice(0, 200) });
  const cx = Object.entries(f.cx || {}).filter(([, v]) => String(v).trim()).map(([k, v]) => ({ k, v: String(v).trim().slice(0, 4000) }));
  return {
    at: Date.now(), sides: SN2.slice(0, 2), format: F.name || '',
    sheets: f.sheets.filter(sh => Object.values(sh.cells || {}).some(c => String(c).trim())).map(sh => ({ name: sh.name || '', start: sh.start })),
    droppedByNeg: byN.map(line), droppedByAff: byA.map(line), stars: stars.map(line), cx,
  };
}

// The flow just reached Round over: make (or refresh) its RFD.
function rcAutoSave(f) {
  if (!f || typeof rfds !== 'function') return null;
  let rec;
  try { rec = rcMake(f); } catch (e) { console.warn('round recap', e); return null; }
  const tn = (f.tourn && typeof tourns === 'function' && (tourns().find(t => t.id === f.tourn) || {}).name) || f.tournament || '';
  const side = f.side === 'A' ? 'aff' : f.side === 'N' ? 'neg' : '';
  let r = rcFind(f), isNew = !r;
  if (!r) {
    r = { id: uid(), created: Date.now(), flowId: f.id, tourn: tn, date: f.date || today(), round: rcRound(f), side, opp: f.opp || '', judge: f.judge || '', result: '', rfd: '' };
    rfds().unshift(r);
  }
  // fill what's still blank; never overwrite what you typed on the RFD
  if (!r.tourn && tn) r.tourn = tn; if (!r.round) r.round = rcRound(f); if (!r.opp && f.opp) r.opp = f.opp; if (!r.judge && f.judge) r.judge = f.judge; if (!r.side && side) r.side = side;
  const m = typeof rfdFromTourn === 'function' ? rfdFromTourn(r.tourn, r.round) : null;
  if (m) { if (!r.opp) r.opp = m.opp; if (!r.judge && m.judge) r.judge = m.judge; if (!r.side) r.side = m.side; if (!r.result && m.result) r.result = m.result; }
  r.recap = rec; if (f.share) r.flowShare = f.share;
  save();
  toast(isNew ? 'Round recap saved to RFDs' : 'Round recap updated on RFDs', 4000);
  if (ui.view === 'rfds') renderView();
  return r;
}

/* --- showing it --- */
function rcListHTML(xs, none) {
  return xs && xs.length ? `<ul class="rclist">${xs.map(x => `<li><span class="lbl">${esc(x.sheet)}${x.col ? ' · ' + esc(x.col) : ''}</span> ${esc(x.t)}</li>`).join('')}</ul>` : `<p class="lbl">${none || 'None.'}</p>`;
}
function rcBodyHTML(rec) {
  const SN = rec.sides || ['Aff', 'Neg'];
  return `<div class="rcgrid">
      <div><div class="lbl h">Dropped by the ${esc(String(SN[1]).toLowerCase())} (${rec.droppedByNeg.length})</div>${rcListHTML(rec.droppedByNeg)}</div>
      <div><div class="lbl h">Dropped by the ${esc(String(SN[0]).toLowerCase())} (${rec.droppedByAff.length})</div>${rcListHTML(rec.droppedByAff)}</div>
      <div><div class="lbl h">★ Starred (${rec.stars.length})</div>${rcListHTML(rec.stars)}</div>
    </div>
    ${rec.sheets && rec.sheets.length ? `<p class="lbl rcsheets">Sheets: ${rec.sheets.map(s => esc(s.name)).join(' · ')}</p>` : ''}
    ${(rec.cx || []).map(c => `<div class="lbl h">${esc(c.k)}</div><p class="rccx">${esc(c.v)}</p>`).join('')}`;
}
function rcSummary(rec) {
  const n = rec.droppedByNeg.length + rec.droppedByAff.length;
  return [n ? `${n} dropped` : 'nothing dropped', rec.stars.length ? `${rec.stars.length} starred` : '', (rec.cx || []).length ? 'CX notes' : ''].filter(Boolean).join(' · ');
}

// Under each RFD that has a recap: a fold-out recap, and buttons for the PDF and the flow.
const rfdRenderBase = renderRfds;
renderRfds = function () {
  rfdRenderBase.apply(this, arguments);
  for (const row of $$('#v-rfds .rfdrow[data-rfid]')) {
    const r = rfds().find(x => x.id === row.dataset.rfid); if (!r || !r.recap) continue;
    const main = $('.rfdmain', row); if (!main) continue;
    const box = document.createElement('div'); box.className = 'rcbox';
    box.innerHTML = `<details><summary><b>Round recap</b> <span class="lbl">${esc(rcSummary(r.recap))}</span></summary>${rcBodyHTML(r.recap)}</details>
      <div class="rcact"><button class="link" data-rcpdf="${r.id}">Recap PDF</button>${rcFlow(r) ? `<button class="link" data-rcflow="${r.id}">Open the flow</button>` : ''}</div>`;
    main.append(box);
    const tx = $('.rfdtext', main); if (tx && !rfdBody(r).trim()) tx.innerHTML = `<span class="lbl">Saved from the flow. Click to add ${r.result ? '' : 'the result and '}what the judge said.</span>`;
  }
  RENDERERS.rfds = renderRfds;
};
RENDERERS.rfds = renderRfds;

// The edit drawer shows the recap too, with the PDF button.
const rfdEditBase = rfdEdit;
rfdEdit = function (r, pre) {
  rfdEditBase.apply(this, arguments);
  if (!r || !r.recap) return;
  const f = $('#rfForm'), act = f && $('.actions', f); if (!act) return;
  const box = document.createElement('div'); box.className = 'rcbox rcdrawer';
  box.innerHTML = `<details open><summary><b>Round recap</b> <span class="lbl">from the flow · ${esc(rcSummary(r.recap))}</span></summary>${rcBodyHTML(r.recap)}</details>`;
  act.before(box);
  const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = 'Recap PDF'; b.dataset.rcpdf = r.id; act.append(b);
  if (rcFlow(r)) { const o = document.createElement('button'); o.type = 'button'; o.className = 'btn'; o.textContent = 'Open the flow'; o.dataset.rcflow = r.id; act.append(o); }
};

/* --- one PDF: the RFD, the recap and the flow --- */
function rcPrint(r) {
  const f = rcFlow(r), rec = r.recap || (f ? rcMake(f) : null);
  const res = r.result === 'W' ? 'Won' : r.result === 'L' ? 'Lost' : 'No result yet';
  const facts = [['Tournament', r.tourn], ['Round', r.round], ['Date', r.date], ['Side', rfdSide(r.side)], ['Opponent', r.opp], ['Judge', r.judge], ['Result', res]].filter(([, v]) => v);
  const sheets = f && typeof flowSheetsHTML === 'function' ? flowSheetsHTML(f) : [];
  const title = [r.tourn, r.round, r.opp ? 'vs ' + r.opp : ''].filter(Boolean).join(' ') || 'Round recap';
  const css = `body{font:10.5px/1.4 ${typeof flowPrintFont === 'function' ? flowPrintFont() : 'system-ui,Arial,sans-serif'};margin:0;color:#111}${typeof FLOW_PRINT_CSS === 'string' ? FLOW_PRINT_CSS : ''}
    .facts{display:grid;grid-template-columns:repeat(4,auto);gap:2px 18px;justify-content:start;margin:6px 0 12px}.facts span{color:#666}.res-W{color:#137333;font-weight:700}.res-L{color:#c5221f;font-weight:700}
    .rfd{white-space:pre-wrap;border-left:3px solid #999;padding:4px 10px;margin:0 0 12px}.lbl{color:#666}.lbl.h{font-weight:700;color:#111;margin:10px 0 3px;font-size:11px}
    .rcgrid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px}.rclist{margin:0;padding-left:16px}.rclist li{margin:2px 0}.rccx{white-space:pre-wrap;margin:0 0 6px}
    @page{size:landscape;margin:12mm}`;
  printDoc(`<!doctype html><html><head><title>${esc(title)}</title><style>${css}</style></head><body>
    <section><h1>${esc(title)}</h1>
      <div class="facts">${facts.map(([k, v]) => `<div><span>${k}</span> <b class="${k === 'Result' ? 'res-' + (r.result || '') : ''}">${esc(v)}</b></div>`).join('')}</div>
      <h2>Reasons for decision</h2><div class="rfd">${esc(rfdBody(r).trim()) || '<span class="lbl">Nothing written down yet.</span>'}</div>
      ${rec ? `<h2>Round recap</h2>${rcBodyHTML(rec)}` : ''}</section>
    ${sheets.join('')}
    ${!f && r.flowId ? '<p class="lbl">The flow for this round is no longer in Podium.</p>' : ''}</body></html>`);
}

function rcOpenFlow(r) { const f = rcFlow(r); if (!f) return toast('That flow isn’t in Podium any more'); closeDrawer(); ui.flowId = f.id; ui.sheetId = null; go('flow'); }

// Clicks on the recap: handled before the RFDs page's own click handler, so they don't open the edit drawer.
document.addEventListener('click', e => {
  const p = e.target.closest('[data-rcpdf],[data-rcflow],.rcbox summary'); if (!p) return;
  if (!p.closest('#v-rfds, #drawer')) return;
  e.stopPropagation();
  const id = p.dataset.rcpdf || p.dataset.rcflow, r = id && rfds().find(x => x.id === id);
  if (p.dataset.rcpdf && r) return rcPrint(r);
  if (p.dataset.rcflow && r) return rcOpenFlow(r);
}, true);
