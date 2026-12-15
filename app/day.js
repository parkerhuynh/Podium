/* ================= Tournament day mode =================
   One screen for a tournament day: your next round (side, opponent, room, judge), what you know about the judge (your
   prefs, record in front of them, notes and paradigm), the opponent (your history, their record, what they ran against
   you, their new openCaselist disclosures), the speech and prep timer for the round's flow, and partner chat. It reads
   what Tournaments, Judge prefs, RFDs, Flow and Card search already keep; it adds nothing new to your data. No AI. */
VIEWS.push('day');
const DY = ui.day = ui.day || { tid: '' };
// The tournament day mode is about: the one on today, else the one you picked, else the next one coming up.
function dyTourn() {
  const ts = typeof tourns === 'function' ? tourns() : [];
  return ts.find(t => t.id === DY.tid) || ts.find(t => tLive(t) && t.me) || ts.find(tLive) || upAhead()[0] || null;
}
function dyNow() { const t = ts0(); return t ? { t, nx: tNext4Me(t) } : null; }
const ts0 = () => { const ts = typeof tourns === 'function' ? tourns() : []; return ts.find(t => tLive(t) && t.me) || null; };
function dyRoundKey() {
  const t = dyTourn(), nx = t && tNext4Me(t);
  return nx ? { key: 'r:' + t.id + ':' + nx.r.name, label: `${t.name} ${nx.r.name}${nx.opp ? ' vs ' + nx.opp : ''}` } : { key: '', label: '' };
}
// A flow for the round, made here so the timer works without leaving this screen.
function dyMakeFlow(t, nx) {
  const f = { id: uid(), created: Date.now(), format: (S.settings || {}).flowFormat || 'hs', layout: 2, cur: 0, prep: {}, tournament: t.name, round: String(nx.r.name).replace(/^round\s*/i, ''), opp: nx.opp, judge: nx.p.judge || '', date: today(), side: nx.side, sheets: [newSheet('Advantage 1', 'A')] };
  flows().unshift(f); save(); return f;
}
const dyFlow = () => { const t = dyTourn(), nx = t && tNext4Me(t); return nx ? tFlowFor(t, nx.r, nx.p) : null; };

function renderDay() {
  const v = $('#v-day'), t = dyTourn();
  $$('.nav .v').forEach(b => b.classList.toggle('on', b.dataset.view === 'tourn'));
  if (!t) {
    v.innerHTML = `<header class="vh"><div><div class="lbl">Tournament day</div><h1>No tournaments yet</h1></div><div class="tools"><button class="btn" data-dy="exit">Back</button></div></header>
      <div class="emptyx"><b>Add a tournament you’re going to.</b><span>On the day, this screen shows your next round, the judge, the opponent, the timer and partner chat in one place.</span><div class="actions"><button class="btn solid" data-dy="find">Find one on Tabroom</button></div></div>`;
    return;
  }
  const live = tLive(t), nx = tNext4Me(t), ts = tourns().filter(x => x.date && (x.end || x.date) >= addDays(today(), -14)).sort((a, b) => a.date.localeCompare(b.date));
  const n = Math.round((parseYmd(today()) - parseYmd(t.date)) / 86400000) + 1, days = t.end ? Math.round((parseYmd(t.end) - parseYmd(t.date)) / 86400000) + 1 : 1;
  const st = typeof tStandings === 'function' ? tStandings(t) : [], me = t.me && st.find(x => x.code === t.me);
  v.innerHTML = `<header class="vh dyhead"><div><div class="lbl">${live ? `Tournament day${days > 1 ? ` · day ${n} of ${days}` : ''}` : upDays(t) > 0 ? `In ${upDays(t)} day${upDays(t) === 1 ? '' : 's'} · ${esc(upFmt(t.date, t.end))}` : esc(upFmt(t.date, t.end))}${me && me.w + me.l ? ` · you’re ${me.w}–${me.l}` : ''}</div><h1>${esc(t.name)}</h1></div>
      <div class="tools">${ts.length > 1 ? `<select id="dySel" aria-label="Tournament">${ts.map(x => `<option value="${x.id}" ${x.id === t.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}
        ${t.tabroom ? '<button class="btn" data-dy="sync" title="Get the latest pairings and results from Tabroom">Check Tabroom</button>' : '<button class="btn" data-dy="paste">Paste pairings</button>'}
        <button class="btn" data-dy="full" title="Hide the sidebar (F)">${S.settings.full ? 'Show sidebar' : 'Full screen'}</button><button class="btn" data-dy="tourn">Tournament page</button></div></header>
    ${!live ? `<p class="note dynote">This is how the day will look. Once ${esc(t.name)} starts, Home opens it with your next round.</p>` : ''}
    <div class="dygrid">
      <div class="dycol"><section class="dyp dyround">${dyRoundHTML(t, nx)}</section><section class="dyp dytimer">${dyTimerHTML(t, nx)}</section><section class="dyp dyrounds">${dyRoundsHTML(t)}</section></div>
      <div class="dycol"><section class="dyp dyjudge">${dyJudgeHTML(t, nx)}</section><section class="dyp dyopp">${dyOppHTML(t, nx)}</section></div>
      <div class="dycol"><section class="dyp dychat"><div class="hph"><b>Partner chat</b><button class="link" data-chopen>Open</button></div>${typeof chBoxHTML === 'function' ? chBoxHTML('dy', dyRoundKey()) : ''}</section></div>
    </div>`;
  paintIcons(v);
  dyTick(); if (typeof chScroll === 'function') chScroll(); if (typeof chSeen === 'function') { chSeen(); paintTeam(); }
}
RENDERERS.day = renderDay;

function dyRoundHTML(t, nx) {
  if (!t.me) return `<div class="hph"><b>Your next round</b></div><p>Add your team code in the tournament’s details to see your rounds here.</p><div class="actions"><button class="btn solid" data-dy="edit">Add your team code</button></div>`;
  if (!nx) return `<div class="hph"><b>Your next round</b></div><p>No pairing for <b>${esc(t.me)}</b> yet. ${t.tabroom ? 'It comes in from Tabroom once it’s posted: Podium checks every few minutes while this is open.' : 'Paste the pairings when they’re out.'}</p>`;
  const sn = typeof sideNames === 'function' ? sideNames({ format: (S.settings || {}).flowFormat || 'hs' }) : ['Aff', 'Neg'], fl = tFlowFor(t, nx.r, nx.p);
  const rfd = (S.rfds || []).find(r => jdKey(r.tourn) === jdKey(t.name) && rpRound(r.round) === rpRound(nx.r.name));
  return `<div class="hph"><b>${nx.done ? 'Last round' : 'Next round'}</b><span class="lbl">${esc(nx.r.name)}</span></div>
    <div class="dyside ${nx.side === 'A' ? 'aff' : 'neg'}">${esc(nx.side === 'A' ? sn[0] : sn[1])}</div>
    <div class="dyvs">vs <b>${esc(nx.opp || 'TBA')}</b>${nx.opp ? `<span class="lbl">${esc(tschool(t, nx.opp))}</span>` : ''}</div>
    <div class="dyfacts"><div><span class="lbl">Room</span><b>${esc(nx.p.room || '–')}</b></div><div><span class="lbl">Judge</span><b>${nx.p.judge ? jdLinks(nx.p.judge) : '–'}</b></div></div>
    ${nx.done ? `<p class="dyres ${nx.won ? 'w' : 'l'}">${nx.won ? 'You won' : 'You lost'}${nx.p.ballots ? ' ' + esc(nx.p.ballots) : ''}. Your next pairing shows here once it’s out.</p>` : ''}
    <div class="actions">${fl ? `<button class="btn ${nx.done ? '' : 'solid'}" data-dyflow="${fl.id}">Open the flow</button>` : nx.done ? '' : '<button class="btn solid" data-dy="mkflow">Start the flow</button>'}
      ${!nx.done ? `<button class="btn" ${rpGo({ tourn: t.name, round: nx.r.name, side: nx.side === 'A' ? 'aff' : 'neg', opp: nx.opp, judge: nx.p.judge || '' })}>Prep sheet</button>` : ''}
      ${nx.done && typeof rfdEdit === 'function' ? `<button class="btn ${rfd ? '' : 'solid'}" data-dy="rfd">${rfd ? 'Edit the RFD' : 'Log the RFD'}</button>` : ''}</div>`;
}
function dyJudgeHTML(t, nx) {
  const names = nx && nx.p.judge ? jdSplit(nx.p.judge) : [];
  if (!names.length) return `<div class="hph"><b>Judge</b></div><p class="note">The judge shows here once the pairing has one: your pref for them, your record in front of them, how they vote and your notes.</p>`;
  const all = jdIndex();
  return `<div class="hph"><b>Judge${names.length > 1 ? 's' : ''}</b></div>` + names.map(n => {
    const e = jdFind(all, n) || { key: jdKey(n), name: n, names: new Map(), pref: null, rfds: [], judged: [], flows: [], school: '' };
    return rpJudgeHTML(e, { opp: nx.opp });
  }).join('');
}
function dyOppHTML(t, nx) {
  if (!nx || !nx.opp) return `<div class="hph"><b>Opponent</b></div><p class="note">Once you’re paired: your history against them, their record here, what they ran against you and what they just disclosed on openCaselist.</p>`;
  const opp = nx.opp, hist = rpOppHistory(opp).filter(h => !(jdKey(h.tourn) === jdKey(t.name) && rpRound(h.round) === rpRound(nx.r.name))), rec = rpOppRecords(opp), args = rpArgs({ opp, args: [] });
  const here = rec.find(x => x.t.id === t.id), w = hist.filter(h => h.result === 'W').length, l = hist.filter(h => h.result === 'L').length;
  // openCaselist: disclosures Card search already found for their school, newest first
  const sch = clNorm(tschool(t, opp)), dis = ((typeof CL !== 'undefined' && CL.alerts && CL.alerts.items) || []).filter(x => { const a = clNorm(x.schoolDisplay), b = clNorm(x.school); return sch && (a === sch || b === sch || (sch.length >= 5 && (a.startsWith(sch) || sch.startsWith(a)))); }).slice(0, 6);
  const list = (typeof CL !== 'undefined' && CL.alerts && CL.alerts.list) || (S.settings || {}).clList || '';
  return `<div class="hph"><b>Opponent</b><span class="lbl">${esc(opp)}</span></div>
    <div class="rpfacts"><div><b>${hist.length ? `${w}–${l}` : '–'}</b><span>you against them</span></div><div><b>${here ? `${here.x.w}–${here.x.l}` : '–'}</b><span>their record here${here ? ` · ${ordinal(here.rank)} of ${here.of}` : ''}</span></div>
      <div><b>${rec.filter(x => x.t.id !== t.id).length || '–'}</b><span>other tournaments you tracked them at</span></div></div>
    ${args.length ? `<div class="lbl h">What they ran against you</div><p>${args.map(a => `<span class="pftag">${esc(a)}</span>`).join(' ')}</p>` : ''}
    ${hist.length ? `<div class="lbl h">Your rounds against them</div><table class="tntab"><tbody>${hist.slice(0, 5).map(h => `<tr><td>${rpRes(h.result)}</td><td>${esc(h.tourn || '')} <span class="lbl">${esc(h.round || '')}</span></td><td>${rpSideName(h.side)}</td><td>${esc(h.judge || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="note">You haven’t debated them before (as far as Tournaments and RFDs know).</p>'}
    <div class="lbl h">openCaselist</div>
    ${dis.length ? dis.map(x => `<div class="dydis ${x.isNew ? 'new' : ''}"><b>${esc(x.teamDisplay || x.schoolDisplay)}</b> ${x.isNew ? '<span class="tag pos">New</span>' : ''}<span class="lbl">${esc([x.side === 'A' ? 'Aff' : x.side === 'N' ? 'Neg' : x.side, x.tournament, x.round ? 'round ' + x.round : '', (x.at || '').slice(0, 10)].filter(Boolean).join(' · '))}</span></div>`).join('')
      : `<p class="note">${list ? 'No recent disclosures from their school that Card search has seen.' : 'Pick a caselist in Card search › openCaselist to see what schools at your tournaments disclose.'}</p>`}
    <div class="actions"><button class="btn" data-dy="cards" data-q="${esc(tschool(t, opp))}">Search their cards</button>${list ? `<a class="btn" href="https://opencaselist.com/${encodeURIComponent(list)}" target="_blank" rel="noopener">openCaselist ↗</a>` : ''}</div>`;
}
function dyRoundsHTML(t) {
  const mine = (t.rounds || []).map(r => ({ r, p: (r.pairs || []).find(x => t.me && (x.aff === t.me || x.neg === t.me)) })).filter(x => x.p);
  return `<div class="hph"><b>Your rounds</b><button class="link" data-dy="tourn">All pairings</button></div>
    ${mine.length ? `<table class="tntab"><tbody>${mine.map(({ r, p }) => { const side = p.aff === t.me ? 'A' : 'N', opp = side === 'A' ? p.neg : p.aff, res = p.win ? (p.win === side ? 'W' : 'L') : '';
      return `<tr><td>${esc(r.name)}</td><td>${side === 'A' ? 'Aff' : 'Neg'}</td><td>${esc(opp)}</td><td>${p.judge ? jdLinks(p.judge) : ''}</td><td>${rpRes(res)}${p.ballots ? ` <span class="lbl">${esc(p.ballots)}</span>` : ''}</td></tr>`; }).join('')}</tbody></table>` : '<p class="note">No rounds yet.</p>'}`;
}

/* --- the timer: the round's own flow timer, so prep used here is the prep the Flow page shows --- */
function dyTimerHTML(t, nx) {
  const fl = nx ? tFlowFor(t, nx.r, nx.p) : null;
  if (!fl) return `<div class="hph"><b>Timer</b></div><div class="dyclock dim" aria-hidden="true">0:00</div><p class="note">${nx && !nx.done ? 'Start the round’s flow and its speech and prep timer runs here and on the Flow page.' : 'The timer works once you have a round.'}</p>${nx && !nx.done ? '<div class="actions"><button class="btn solid" data-dy="mkflow">Start the flow</button></div>' : ''}`;
  const F = fmt(fl), sn = sideNames(fl);
  return `<div class="hph"><b>Timer</b><span class="lbl" id="dyLbl"></span></div>
    <div class="dyclock" id="dyClock" role="timer" aria-live="off"></div>
    <div class="actions"><button class="btn solid" data-dyt="go" id="dyGo">Start</button><button class="btn" data-dyt="reset">Reset</button><button class="btn" data-dyt="prev" aria-label="Previous speech">‹</button><button class="btn" data-dyt="next">Next speech ›</button></div>
    ${F.prep ? `<div class="actions"><button class="btn dyprep" data-dyt="prepA">${esc(sn[0])} prep <b id="dyPA"></b></button><button class="btn dyprep" data-dyt="prepN">${esc(sn[1])} prep <b id="dyPN"></b></button></div>` : ''}
    <p class="note">Space starts and stops the speech. The same timer runs on the Flow page.</p>`;
}
function dyTick() {
  if (ui.view !== 'day') return;
  const c = $('#dyClock'), fl = dyFlow(); if (!c || !fl) return;
  const t = ui.ft && ui.ft.flowId === fl.id ? ui.ft : null, prep = t && t.kind !== 'speech', P = fmt(fl).prep * 60, pr = fl.prep || {};
  c.textContent = mmss(prep ? t.left : (t && t.kind === 'speech' ? t.left : speechLen(fl)));
  c.classList.toggle('low', !!t && t.running && t.left <= 30);
  $('#dyLbl').textContent = prep ? sideNames(fl)[t.kind === 'A' ? 0 : 1] + ' prep' : ftLabel(fl);
  $('#dyGo').textContent = t && t.running && t.kind === 'speech' ? 'Pause' : 'Start';
  if ($('#dyPA')) { $('#dyPA').textContent = mmss(pr.A ?? P); $('#dyPN').textContent = mmss(pr.N ?? P); }
  $$('#v-day .dyprep').forEach(b => b.classList.toggle('on', !!t && t.running && b.dataset.dyt === 'prep' + t.kind));
}
setInterval(dyTick, 250);
function dyTimer(a) {
  const fl = dyFlow(); if (!fl) return;
  ui.flowId = fl.id;
  if (a === 'prev') setSpeech((fl.cur || 0) - 1);
  else timerAction(a);
  if (ui.view === 'day') { $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-day')); dyTick(); }
}
// Tabroom pairings come in on their own while this screen is open.
setInterval(() => { if (ui.view !== 'day' || document.hidden) return; const t = dyTourn(); if (t && t.tabroom && t.tabroom.event && Date.now() - (t.tabroom.at || 0) > 3 * 60000) tSync(t, true).then(() => { if (ui.view === 'day' && !document.activeElement?.closest('input,textarea')) renderDay(); }).catch(() => { }); }, 30000);

(function bindDay() {
  const v = $('#v-day');
  v.addEventListener('click', e => {
    const tb = e.target.closest('[data-dyt]'); if (tb) return dyTimer(tb.dataset.dyt);
    const fb = e.target.closest('[data-dyflow]'); if (fb) { ui.flowId = fb.dataset.dyflow; ui.sheetId = null; return go('flow'); }
    const a = e.target.closest('[data-dy]')?.dataset.dy; if (!a) return;
    const t = dyTourn(), nx = t && tNext4Me(t);
    if (a === 'exit') return go('home');
    if (a === 'find') { tu.id = 'upcoming'; return go('tourn'); }
    if (a === 'tourn') { tu.id = t.id; return go('tourn'); }
    if (a === 'edit') { tu.id = t.id; go('tourn'); return tEdit(t); }
    if (a === 'paste') { tu.id = t.id; go('tourn'); return tPastePairings(t); }
    if (a === 'sync') return tSync(t).then(() => ui.view === 'day' && renderDay());
    if (a === 'full') { toggleFull(); return renderDay(); }
    if (a === 'mkflow' && nx) { const f = tFlowFor(t, nx.r, nx.p) || dyMakeFlow(t, nx); ui.flowId = f.id; toast('Flow started: the timer is ready'); return renderDay(); }
    if (a === 'rfd' && nx) { const r = (S.rfds || []).find(x => jdKey(x.tourn) === jdKey(t.name) && rpRound(x.round) === rpRound(nx.r.name)); return r ? rfdEdit(r) : rfdEdit(null, { tourn: t.name, round: nx.r.name, side: nx.side === 'A' ? 'aff' : 'neg', opp: nx.opp, judge: nx.p.judge || '', result: nx.won ? 'W' : 'L', date: today() }); }
    if (a === 'cards') { const q = e.target.closest('[data-q]').dataset.q; go('cards'); const i = $('#cardQ'); if (i) { i.value = q; $('#cardForm').requestSubmit(); } }
  });
  v.addEventListener('change', e => { if (e.target.id === 'dySel') { DY.tid = e.target.value; renderDay(); } });
})();
document.addEventListener('keydown', e => {
  if (ui.view !== 'day' || e.key !== ' ' || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input,textarea,select,button,[contenteditable]') || $('#cmdk') || ui.drawer) return;
  e.preventDefault(); dyTimer('go');
});
function openDay(t) { DY.tid = t ? t.id : ''; go('day'); }
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => add('Page', 'Tournament day', 'Next round, judge, opponent, timer and chat', () => openDay(), '', 'day mode round room judge opponent timer pairing'));
document.addEventListener('click', e => { const b = e.target.closest('[data-dyopen]'); if (!b) return; e.preventDefault(); e.stopPropagation(); openDay(tourns().find(t => t.id === b.dataset.dyopen)); }, true);

/* --- Home: a "Today" strip on tournament days (next round, side, room, judge and your pref, then prep, cards, flow) --- */
function htCount(at) {
  const ms = new Date(at).getTime() - Date.now(); if (isNaN(ms)) return '';
  const m = Math.round(Math.abs(ms) / 60000), txt = m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  return ms > 0 ? 'in ' + txt : m < 1 ? 'starting now' : 'started ' + txt + ' ago';
}
function homeTodayHTML(t) {
  const nx = tNext4Me(t);
  if (!nx) return tDayHTML(t, true); // no team code or no pairing yet: the older card says what to do
  const sn = typeof sideNames === 'function' ? sideNames({ format: (S.settings || {}).flowFormat || 'hs' }) : ['Aff', 'Neg'];
  const fl = tFlowFor(t, nx.r, nx.p), at = nx.r.at && !nx.done ? nx.r.at : '';
  const time = at ? new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  const jn = nx.p.judge ? jdSplit(nx.p.judge) : [], je = jn.length ? jdFind(jdIndex(), jn[0]) : null;
  const pref = je && je.pref && je.pref.hist[0], tags = je ? jdNotes(je).tags.slice(0, 3) : [];
  const school = nx.opp ? tschool(t, nx.opp) : '';
  return `<div class="htoday ${nx.done ? 'over' : ''}" role="region" aria-label="Today at ${esc(t.name)}">
    <div><span class="k">${nx.done ? 'Last round' : 'Next round'} · ${esc(t.name)}</span><span class="v">${esc(nx.r.name)}${time ? ' · ' + esc(time) : ''}</span>
      ${at ? `<span class="cd" data-htat="${esc(at)}">${esc(htCount(at))}</span>` : nx.done ? `<span class="s">${nx.won ? 'You won' : 'You lost'}${nx.p.ballots ? ' ' + esc(nx.p.ballots) : ''}. The next pairing shows here once it’s out.</span>` : ''}</div>
    <div><span class="k">Side and room</span><span class="v"><b class="${nx.side === 'A' ? 'aff' : 'neg'}">${esc(nx.side === 'A' ? sn[0] : sn[1])}</b> vs ${esc(nx.opp || 'TBA')}</span><span class="s">${esc([nx.p.room ? 'Room ' + nx.p.room : 'Room not posted', school].filter(Boolean).join(' · '))}</span></div>
    <div><span class="k">Judge</span><span class="v">${nx.p.judge ? jdLinks(nx.p.judge) : 'Not posted yet'}</span><span class="s">${esc([pref ? 'Your pref ' + pref.place : jn.length ? 'Not preffed' : '', ...tags].filter(Boolean).join(' · '))}</span></div>
    <div class="go">${!nx.done ? `<button class="btn solid" ${rpGo({ tourn: t.name, round: nx.r.name, side: nx.side === 'A' ? 'aff' : 'neg', opp: nx.opp, judge: nx.p.judge || '' })}>Prep sheet</button>` : ''}
      ${school ? `<button class="btn" data-htcards="${esc(school)}" title="Search Card search for ${esc(school)}">Their cards</button>` : ''}
      ${fl ? `<button class="btn" data-tnflow="${fl.id}">Open the flow</button>` : nx.done ? '' : `<button class="btn" data-tn="dayflow" data-tid="${t.id}">Start a flow</button>`}
      <button class="btn" data-htday="${t.id}" title="Day mode: judge, opponent, timer and partner chat">Day mode</button></div></div>`;
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-htcards]'); if (c) { go('cards'); const i = $('#cardQ'); if (i) { i.value = c.dataset.htcards; $('#cardForm').requestSubmit(); } return; }
  const d = e.target.closest('[data-htday]'); if (d) { const t = tourns().find(x => x.id === d.dataset.htday); if (t) openDay(t); }
});
setInterval(() => $$('[data-htat]').forEach(el => { el.textContent = htCount(el.dataset.htat); }), 30000);
