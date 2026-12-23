/* ================= Judge a round =================
   For judges: a plain flow (one box per argument, a column per speech), the speech and prep timer, and a ballot with
   the winner, speaker points and an RFD to copy into Tabroom. Rounds live in S.judged, apart from S.flows, so rounds you
   judged never count as rounds you debated. Each is shaped like a flow (format, cur, prep, sheets), so flow.js's drops,
   speech lengths and recap work on it. The link …/app/#judging&guest opens this page in a browser with no account
   (PX_GUEST in app.js). No AI. */
VIEWS.push('judging');
ICONS.judging = '<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-3 7h6zM19 7l-3 7h6z"/>';
const JG_KEEP = 'podium-judging', JG = { id: '', tab: 'flow', sid: '', warned: 0 };
try { JG.id = sessionStorage.getItem(JG_KEEP) || ''; } catch { }
const judged = () => Array.isArray(S.judged) ? S.judged : [];
const jgCur = () => judged().find(r => r.id === JG.id) || null;
const jgSheet = r => { const sh = r.sheets.find(s => s.id === JG.sid) || r.sheets[0]; return sh && normSheet(sh); };
const jgTeam = (r, s) => (s === 'A' ? r.aff : r.neg) || sideNames(r)[s === 'A' ? 0 : 1];
const jgName = r => `${jgTeam(r, 'A')} vs ${jgTeam(r, 'N')}`;
const jgSave = r => { r.updated = Date.now(); save(); };
function jgOpen(id) { Object.assign(JG, { id, tab: 'flow', sid: '' }); try { sessionStorage.setItem(JG_KEEP, id); } catch { } renderJudging(); }

function jgStart(f) {
  const v = k => f[k].value.trim(), format = f.format.value, SN = FLOW_FORMATS[format].sides || ['Aff', 'Neg'];
  const sheet = (name, start) => ({ ...newSheet(name, start), by: undefined });
  const r = {
    id: uid(), created: Date.now(), date: today(), format, layout: 2, cur: 0, prep: {}, tm: null, aff: v('aff'), neg: v('neg'), tournament: v('tournament'), round: v('round'),
    sheets: [sheet(`${SN[0]} case`, 'A'), sheet(POLICY.includes(format) ? 'Off-case' : `${SN[1]} case`, 'N')],
    ballot: { win: '', rfd: '', spk: ['A', 'N'].flatMap(side => Array.from({ length: format === 'ld' ? 1 : 2 }, () => ({ side, name: '', pts: '' }))) },
  };
  S.judged = [r, ...judged()]; save(); jgOpen(r.id);
}

/* ---------- the timer: kept in the round by the clock on the wall, so a reload or a sleeping tab doesn't lose time ---------- */
// tm = { k: 'speech'|'A'|'N', run, left (seconds left at time `at`), at }; prep used is kept in r.prep, in seconds, like a flow
const jgLeft = r => { const t = r.tm; return !t ? speechLen(r) : Math.max(0, t.run ? t.left - (Date.now() - t.at) / 1000 : t.left); };
const jgPrep = (r, k) => r.tm && r.tm.k === k ? jgLeft(r) : r.prep[k] ?? fmt(r).prep * 60;
function jgPause(r) { const t = r.tm; if (!t || !t.run) return; t.left = jgLeft(r); t.run = false; if (t.k !== 'speech') r.prep[t.k] = t.left; }
function jgTimer(a) {
  const r = jgCur(); if (!r) return;
  const t = r.tm, n = fmt(r).speeches.length, begin = (k, left) => { for (const x of judged()) jgPause(x); r.tm = { k, run: true, left, at: Date.now() }; }; // one clock at a time
  if (a === 'go') {
    if (t && t.k === 'speech' && t.run) jgPause(r);
    else if (r.cur >= n) return toast('The round is over');
    else begin('speech', t && t.k === 'speech' && t.left > 0 ? t.left : speechLen(r));
  } else if (a === 'A' || a === 'N') {
    if (t && t.k === a && t.run) jgPause(r);
    else { const left = jgPrep(r, a); if (left <= 0) return toast('No prep left'); begin(a, left); }
  } else if (a === 'reset') { jgPause(r); r.tm = null; }
  else {
    jgPause(r); r.tm = null; r.cur = Math.max(0, Math.min(n, r.cur + (a === 'next' ? 1 : -1)));
    if (a === 'next' && r.cur === n) JG.tab = 'ballot';
    jgSave(r); return renderJudging();
  }
  jgSave(r); jgPaint();
}
function jgTick() {
  const r = judged().find(x => x.tm && x.tm.run); if (!r) return;
  const t = r.tm, left = jgLeft(r);
  if (left > 0 && left <= 60 && t.left > 60 && JG.warned !== t.at) { JG.warned = t.at; beep(1); }
  if (left <= 0) { if (Date.now() - t.at - t.left * 1000 < 5000) beep(3); jgPause(r); jgSave(r); } // long past zero (Podium was closed): no beep
  jgPaint();
}
setInterval(jgTick, 250);
function jgPaint() {
  const r = ui.view === 'judging' && jgCur(), c = $('#jgClock'); if (!r || !c) return;
  const t = r.tm, prep = t && t.k !== 'speech', left = jgLeft(r), SN = sideNames(r);
  c.textContent = mmss(left); c.classList.toggle('low', !!t && left <= 30);
  $('#jgLbl').textContent = prep ? `${SN[t.k === 'A' ? 0 : 1]} prep` : ftLabel(r);
  $('#jgGo').textContent = t && t.run && !prep ? 'Pause' : 'Start';
  for (const k of ['A', 'N']) { const b = $(`#v-judging [data-jgt="${k}"]`); if (b) { $('b', b).textContent = mmss(jgPrep(r, k)); b.classList.toggle('on', !!t && t.run && t.k === k); } }
}

/* ---------- the page ---------- */
function renderJudging() {
  const r = jgCur(), v = $('#v-judging'), guest = window.PX_GUEST;
  if (!r) { v.innerHTML = jgListHTML(guest); return; }
  const F = fmt(r), SN = sideNames(r);
  v.innerHTML = `<header class="vh"><div><div class="lbl">${esc([jgName(r), r.tournament, r.round].filter(Boolean).join(' · '))}</div><h1>Judge a round</h1></div>
      <div class="tools">${seg('jgtab', [['flow', 'Flow'], ['ballot', 'Ballot']], JG.tab)}<button class="btn" data-jg="all">All rounds</button></div></header>
    <section class="dyp jgtimer" aria-label="Timer"><div><span class="lbl" id="jgLbl"></span><div class="dyclock" id="jgClock" role="timer" aria-live="off"></div></div>
      <div class="actions"><button class="btn" data-jgt="back" aria-label="Previous speech">‹</button><button class="btn solid" data-jgt="go" id="jgGo">Start</button><button class="btn" data-jgt="reset">Reset</button><button class="btn" data-jgt="next">Next speech ›</button></div>
      ${F.prep ? `<div class="actions">${['A', 'N'].map((k, i) => `<button class="btn dyprep" data-jgt="${k}">${esc(SN[i])} prep <b></b></button>`).join('')}</div>` : ''}</section>
    ${JG.tab === 'ballot' ? jgBallotHTML(r) : jgFlowHTML(r)}`;
  jgPaint(); $$('textarea', v).forEach(jgGrow);
}
RENDERERS.judging = renderJudging;

function jgListHTML(guest) {
  const st = S.settings, f0 = (judged()[0] || {}).format || st.flowFormat || 'hs';
  return `<header class="vh"><div><div class="lbl">A flow, a timer and a ballot for judges</div><h1>Judge a round</h1></div>${guest ? '<div class="tools"><button class="btn" data-jg="full">Open all of Podium</button></div>' : ''}</header>
    <div class="pxlobby">
    <section class="dyp"><form id="jgForm" class="jgform" autocomplete="off">
      <label><span class="lbl">Event</span><select name="format">${Object.entries(FLOW_FORMATS).map(([k, F]) => `<option value="${k}" ${k === f0 ? 'selected' : ''}>${esc(F.name)}</option>`).join('')}</select></label>
      <div class="row2"><label><span class="lbl">Aff, Pro or Gov team</span><input name="aff" maxlength="80" placeholder="Lincoln HP"></label><label><span class="lbl">Neg, Con or Opp team</span><input name="neg" maxlength="80" placeholder="Westwood AB"></label></div>
      <div class="row2"><label><span class="lbl">Tournament (optional)</span><input name="tournament" maxlength="80"></label><label><span class="lbl">Round (optional)</span><input name="round" maxlength="40" placeholder="Round 3"></label></div>
      <div class="actions"><button class="btn solid">Start judging</button></div>
      ${guest ? '<p class="note">No account, nothing to download. Your flows and ballots stay in this browser. By starting you agree to Podium’s <a href="./legal.html#terms" target="_blank" rel="noopener">Terms</a> and <a href="./legal.html#privacy" target="_blank" rel="noopener">Privacy Policy</a>.</p>' : ''}</form></section>
    ${guest ? '' : `<section class="dyp"><div class="hph"><b>Have a judge without Podium?</b></div><p class="note">Send them this link. It opens this page in their browser, on a computer or a phone, with no account.</p><div class="actions"><button class="btn" data-jg="link">Copy the link</button></div></section>`}
    ${judged().length ? `<section class="dyp pxpast"><div class="hph"><b>Rounds you’ve judged</b></div>${judged().map(r => `<article class="pxrow">
        <div><b>${esc(jgName(r))}</b> <span class="lbl">${esc([r.tournament, r.round, r.date].filter(Boolean).join(' · '))}</span></div>
        <div class="lbl">${r.ballot.win ? `${esc(jgTeam(r, r.ballot.win))} won` : 'No decision yet'}</div>
        <div class="actions"><button class="btn" data-jgopen="${esc(r.id)}">Open</button><button class="link del" data-jgdel="${esc(r.id)}">Delete</button></div></article>`).join('')}</section>` : ''}
    </div>`;
}

/* ---------- the flow ---------- */
function jgFlowHTML(r) {
  const F = fmt(r), sh = jgSheet(r), SN = sideNames(r), cols = visCols(r, sh), sp = (F.speeches[r.cur] || [''])[0], cur = colOf(F, sp), drops = sheetDrops(r, sh);
  const last = Math.max(-1, ...Object.keys(sh.cells).filter(k => sh.cells[k].trim()).map(k => +k.split(':')[0])), rows = Math.max(12, last + 4);
  let h = '';
  for (let i = 0; i < rows; i++) h += '<tr>' + cols.map(c => { const k = cellKey(i, c); return `<td class="${F.cols[c][1] === 'A' ? 'aff' : 'neg'}${drops[k] ? ' drop' : ''}"><textarea rows="1" data-jgc="${k}" aria-label="${esc(F.cols[c][0])}, line ${i + 1}">${esc(cellText(sh, i, c))}</textarea></td>`; }).join('') + '</tr>';
  return `<div class="jgtabs">${r.sheets.map(s => `<button class="btn ${s === sh ? 'on' : ''}" data-jgs="${esc(s.id)}" aria-pressed="${s === sh}">${esc(s.name)}</button>`).join('')}
      <button class="btn" data-jgadd="A">+ ${esc(SN[0])} sheet</button><button class="btn" data-jgadd="N">+ ${esc(SN[1])} sheet</button><button class="link" data-jg="rename">Rename</button>${r.sheets.length > 1 ? '<button class="link del" data-jg="delsheet">Delete sheet</button>' : ''}</div>
    <div class="jgwrap"><table class="jggrid"><thead><tr>${cols.map(c => `<th class="${F.cols[c][1] === 'A' ? 'aff' : 'neg'} ${c === cur ? 'cur' : ''}">${esc(F.cols[c][0])}</th>`).join('')}</tr></thead><tbody>${h}</tbody></table></div>
    <p class="note">Enter goes down, Tab goes to the next speech, Shift+Enter starts a new line. Put an answer on the same line as what it answers: an argument nobody answered gets a red edge once the other side has spoken.</p>`;
}
const jgGrow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
function jgDrops(r) {
  const d = sheetDrops(r, jgSheet(r));
  $$('#v-judging [data-jgc]').forEach(t => t.parentElement.classList.toggle('drop', !!d[t.dataset.jgc]));
}
function jgGoto(row, col) { const t = $(`#v-judging [data-jgc="${cellKey(row, col)}"]`); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } return !!t; }

/* ---------- the ballot ---------- */
function jgBallotHTML(r) {
  const SN = sideNames(r), b = r.ballot, rec = rcMake(r);
  return `<div class="jgballot"><section class="dyp jgform">
      <div><span class="lbl">Winner</span>${seg('jgwin', ['A', 'N'].map((k, i) => [k, esc(r[k === 'A' ? 'aff' : 'neg'] ? `${SN[i]} · ${jgTeam(r, k)}` : SN[i])]), b.win)}</div>
      <div><span class="lbl">Speaker points</span>${b.spk.map((s, i) => `<div class="jgspk"><span class="lbl">${esc(SN[s.side === 'A' ? 0 : 1])}</span><input data-jgname="${i}" value="${esc(s.name)}" maxlength="80" placeholder="Speaker" aria-label="${esc(SN[s.side === 'A' ? 0 : 1])} speaker"><input data-jgpts="${i}" type="number" min="20" max="30" step="0.1" value="${esc(s.pts)}" placeholder="28.5" aria-label="Points"></div>`).join('')}
        <p class="note" id="jgLow" role="status">${jgLowPoint(b)}</p></div>
      <label><span class="lbl">Reason for decision</span><textarea id="jgRfd" rows="8" placeholder="Why this side won, and what each side should work on">${esc(b.rfd)}</textarea></label>
      <div class="actions"><button class="btn solid" data-jg="copy">Copy the RFD</button></div>
      <p class="note">Copies who you voted for and your reasons, ready to paste into your Tabroom ballot. Podium doesn’t submit the ballot, and speaker points aren’t in the copy.</p></section>
    <section class="dyp"><div class="hph"><b>From your flow</b></div>
      <div class="lbl h">Dropped by the ${esc(SN[1].toLowerCase())}</div>${rcListHTML(rec.droppedByNeg)}
      <div class="lbl h">Dropped by the ${esc(SN[0].toLowerCase())}</div>${rcListHTML(rec.droppedByAff)}</section></div>`;
}
function jgLowPoint(b) {
  if (!b.win || b.spk.some(s => s.pts === '')) return '';
  const sum = w => b.spk.reduce((n, s) => n + ((s.side === b.win) === w ? +s.pts : 0), 0);
  return sum(true) < sum(false) - 1e-6 ? 'The winner has fewer speaker points (a low-point win). Check that’s what you meant.' : '';
}
function jgRfdText(r) {
  const b = r.ballot, side = b.win && sideNames(r)[b.win === 'A' ? 0 : 1], team = b.win === 'A' ? r.aff : r.neg;
  return [side && `I voted ${side}${team ? ` (${team})` : ''}.`, b.rfd.trim()].filter(Boolean).join('\n\n');
}

/* ---------- clicks, typing and keys ---------- */
(function bindJudging() {
  const v = $('#v-judging');
  v.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'jgForm') jgStart(e.target); });
  v.addEventListener('click', async e => {
    const d = (e.target.closest('button') || {}).dataset; if (!d) return;
    if (d.jgt) return jgTimer(d.jgt);
    if (d.jgopen) return jgOpen(d.jgopen);
    if (d.jgdel) return undoable('Round deleted', ['judged'], () => { S.judged = judged().filter(x => x.id !== d.jgdel); renderJudging(); });
    if (d.jg === 'link') return navigator.clipboard.writeText(PX_SITE + 'app/#judging&guest').then(() => toast('Link copied. Send it to your judge.'), () => toast('Couldn’t copy'));
    if (d.jg === 'full') { try { sessionStorage.removeItem('px-guest'); } catch { } save(); await settle(); return location.reload(); }
    const r = jgCur(); if (!r) return;
    const sg = e.target.closest('.seg')?.dataset.seg;
    if (sg === 'jgtab') { JG.tab = d.v; return renderJudging(); }
    if (sg === 'jgwin') { r.ballot.win = d.v; jgSave(r); $('#jgLow').textContent = jgLowPoint(r.ballot); return; }
    if (d.jgs) { JG.sid = d.jgs; return renderJudging(); }
    if (d.jgadd) {
      const a = await pdAsk('Add a sheet', { ok: 'Add', fields: [['Name', '', d.jgadd === 'A' ? 'Advantage 1' : 'Disadvantage']] }), x = a && jgCur(); if (!x) return;
      const s = { ...newSheet(a[0], d.jgadd), by: undefined }; x.sheets.push(s); JG.sid = s.id; jgSave(x); return renderJudging();
    }
    if (d.jg === 'rename') { const sid = jgSheet(r).id, a = await pdAsk('Rename the sheet', { ok: 'Rename', fields: [['Name', jgSheet(r).name]] }), x = a && jgCur(), s = x && x.sheets.find(y => y.id === sid); if (s) { s.name = a[0]; jgSave(x); renderJudging(); } return; }
    if (d.jg === 'delsheet') { const s = jgSheet(r); return undoable(`Deleted ${s.name}`, ['judged'], () => { r.sheets = r.sheets.filter(x => x !== s); JG.sid = ''; renderJudging(); }); }
    if (d.jg === 'all') return jgOpen('');
    if (d.jg === 'copy') { const t = jgRfdText(r); return t ? navigator.clipboard.writeText(t).then(() => toast('Copied. Paste it into your Tabroom ballot.'), () => toast('Couldn’t copy')) : toast('Write your reasons first'); }
  });
  v.addEventListener('input', e => {
    const t = e.target, r = jgCur(); if (!r) return;
    if (t.tagName === 'TEXTAREA') jgGrow(t);
    if (t.dataset.jgc) { const sh = jgSheet(r); if (t.value) sh.cells[t.dataset.jgc] = t.value; else delete sh.cells[t.dataset.jgc]; }
    else if (t.id === 'jgRfd') r.ballot.rfd = t.value;
    else if (t.dataset.jgname) r.ballot.spk[t.dataset.jgname].name = t.value;
    else return;
    jgSave(r);
  });
  v.addEventListener('change', e => {
    const t = e.target, r = jgCur(); if (!r) return;
    if (t.dataset.jgc) return jgDrops(r);
    if (t.dataset.jgpts) { t.value = t.value === '' ? '' : Math.max(20, Math.min(30, +t.value)); r.ballot.spk[t.dataset.jgpts].pts = t.value; jgSave(r); $('#jgLow').textContent = jgLowPoint(r.ballot); }
  });
  v.addEventListener('keydown', e => {
    const t = e.target, r = jgCur(); if (!r || !t.dataset.jgc || e.isComposing || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    const [row, col] = t.dataset.jgc.split(':').map(Number);
    if (e.key === 'Enter') { e.preventDefault(); if (!jgGoto(row + 1, col)) { renderJudging(); if (!jgGoto(row + 1, col)) jgGoto(row, col); } }
    else if (e.key === 'ArrowDown' && t.selectionStart === t.value.length || e.key === 'ArrowUp' && !t.selectionEnd) { if (jgGoto(row + (e.key === 'ArrowDown' ? 1 : -1), col)) e.preventDefault(); }
  });
})();
// Space, ← and → run the timer when you aren't typing. On window, before practice.js, which stops a guest's page keys.
addEventListener('keydown', e => {
  if (ui.view !== 'judging' || !jgCur() || e.metaKey || e.ctrlKey || e.altKey || e.repeat || drawer.classList.contains('on') || e.target.closest?.('input,textarea,select,button,a,dialog,[contenteditable]')) return;
  const a = { ' ': 'go', ArrowRight: 'next', ArrowLeft: 'back' }[e.key]; if (!a) return;
  e.preventDefault(); e.stopImmediatePropagation(); jgTimer(a);
}, true);

// No page key of its own, like Scouting: the other pages keep theirs.
{ const b = $('.nav .v[data-view="judging"]'); if (b) { b.dataset.ord = 99; if (typeof applyPages === 'function') applyPages(); } }
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => add('Do', 'Judge a round', 'A simple flow, timer and ballot, with the RFD ready for Tabroom', () => go('judging'), '', 'judge mode ballot rfd speaker points decision timer flow'));
{
  const i = TOUR.findIndex(s => s.view === 'drills');
  TOUR.splice(i < 0 ? TOUR.length - 1 : i, 0, { view: 'judging', el: '.nav [data-view=judging]', title: 'Judge a round', body: 'Judging instead of debating? This page has a simple flow, the speech and prep timer and a ballot, and copies your RFD ready to paste into Tabroom. Judges without Podium can use it in their browser from a link, with no account.' });
}
