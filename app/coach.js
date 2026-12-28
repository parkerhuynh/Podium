/* ================= Coach view =================
   For a coach (or a captain) on the team's Team sync code: every team's tournaments and record, the RFDs your debaters
   logged, the recordings they shared and what changed lately, on one page you can print. It reads what Team sync
   already brings in (tournaments, RFDs, shared recordings, the team log); it stores nothing new. No AI. */
VIEWS.push('coach');
const CO = ui.coach = ui.coach || { who: '', team: '' };
const coPeople = () => {
  const s = new Set();
  for (const r of S.rfds || []) if (r.by) s.add(r.by);
  for (const r of S.teamRecs || []) if (r.owner) s.add(r.owner);
  for (const l of S.teamLog || []) if (l.who) s.add(l.who);
  const me = typeof shareName === 'function' ? shareName() : ''; if (me) s.add(me);
  return [...s].sort((a, b) => a.localeCompare(b));
};
const coTeams = () => [...new Set((typeof tourns === 'function' ? tourns() : []).map(t => t.me).filter(Boolean))].sort((a, b) => a.localeCompare(b));
const coPct = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
function renderCoach() {
  const v = $('#v-coach'), on = typeof teamCode === 'function' && !!teamCode();
  $$('.nav .v').forEach(b => b.classList.toggle('on', b.dataset.view === 'rfds'));
  const people = coPeople(), teams = coTeams(), who = CO.who, team = CO.team;
  const ts = tourns().filter(t => t.me && (!team || t.me === team)).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  // Rounds: per team code at each tournament (Tournaments), so a coach sees every pair on the code.
  const rows = ts.map(t => { const st = tStandings(t), x = st.find(s => s.code === t.me) || { w: 0, l: 0, aw: 0, al: 0, nw: 0, nl: 0 }; return { t, x, rank: st.indexOf(x) + 1, of: st.length }; });
  const sum = rows.reduce((a, { x }) => ({ w: a.w + x.w, l: a.l + x.l, aw: a.aw + x.aw, al: a.al + x.al, nw: a.nw + x.nw, nl: a.nl + x.nl }), { w: 0, l: 0, aw: 0, al: 0, nw: 0, nl: 0 });
  const rf = (S.rfds || []).filter(r => !who || r.by === who).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created || 0) - (a.created || 0));
  const rw = rf.filter(r => r.result === 'W').length, rl = rf.filter(r => r.result === 'L').length;
  const recs = (S.teamRecs || []).filter(r => !who || r.owner === who).slice().sort((a, b) => (b.shared || b.at || 0) - (a.shared || a.at || 0));
  const log = (S.teamLog || []).filter(l => !who || l.who === who).slice(0, 25);
  const wk = Date.now() - 7 * 864e5, active = new Set((S.teamLog || []).filter(l => l.at > wk).map(l => l.who));
  const words = typeof jdWords === 'function' ? jdWords(rf.filter(r => r.rfd), 8).replace('When you won', 'In wins').replace('When you lost', 'In losses') : '';
  v.innerHTML = `<header class="vh"><div><div class="lbl">Team</div><h1>Coach view</h1></div>
      <div class="tools noprint">${people.length > 1 ? `<select id="coWho" aria-label="Debater"><option value="">Everyone</option>${people.map(p => `<option ${p === who ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>` : ''}
        ${teams.length > 1 ? `<select id="coTeam" aria-label="Team"><option value="">All teams</option>${teams.map(p => `<option ${p === team ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>` : ''}
        <button class="btn" data-co="team">Team sync</button><button class="btn" data-co="print">Print</button></div></header>
    ${on ? '' : `<div class="cobanner"><p><b>Join your team’s code to see everyone.</b> In Team sync, enter the code your debaters use. Their tournaments, RFDs and shared recordings come in here as they work. Until then this page shows what’s on this computer.</p><div class="actions"><button class="btn solid" data-co="team">Set up Team sync</button></div></div>`}
    <div class="tnhead">
      <div class="tnstat rfdw"><b>${sum.w}–${sum.l}</b><span>prelims${team ? ' · ' + esc(team) : ''}</span></div>
      <div class="tnstat"><b>${coPct(sum.aw, sum.aw + sum.al)}</b><span>wins on aff</span></div>
      <div class="tnstat"><b>${coPct(sum.nw, sum.nw + sum.nl)}</b><span>wins on neg</span></div>
      <div class="tnstat"><b>${rf.length}</b><span>RFDs logged${rw + rl ? ` · ${rw}–${rl}` : ''}</span></div>
      <div class="tnstat"><b>${recs.length}</b><span>shared recordings</span></div>
      <div class="tnstat"><b>${active.size}</b><span>active this week</span></div>
    </div>
    <div class="tngrid">
      <div class="tncardx wide"><div class="lbl">Tournaments</div>${rows.length ? `<table class="tntab"><thead><tr><th>Tournament</th><th>Team</th><th>Record</th><th>Aff</th><th>Neg</th><th>Seed</th></tr></thead><tbody>
        ${rows.map(({ t, x, rank, of }) => `<tr data-cotn="${t.id}" class="corow"><td>${esc(t.name)} <span class="lbl">${esc(t.date || '')}</span></td><td>${esc(t.me)}</td><td><b>${x.w}–${x.l}</b></td><td>${x.aw}–${x.al}</td><td>${x.nw}–${x.nl}</td><td>${x.w + x.l && rank ? `${ordinal(rank)} of ${of}` : '–'}</td></tr>`).join('')}</tbody></table>` : '<p class="note">No tournaments with a team code yet.</p>'}</div>
      <div class="tncardx wide"><div class="lbl">RFDs${who ? ' logged by ' + esc(who) : ''}</div>${rf.length ? `<table class="tntab jdtab"><tbody>${rf.slice(0, 30).map(r => `<tr data-corfd="${r.id}" class="corow"><td>${rpRes(r.result)}</td><td>${esc(r.tourn || '')} <span class="lbl">${esc(r.round || '')}</span></td><td>${rpSideName(r.side)}${r.opp ? ' vs ' + esc(r.opp) : ''}</td><td>${esc(r.judge || '')}</td><td class="jdrfd">${esc((r.rfd || '').trim().slice(0, 220))}${(r.rfd || '').trim().length > 220 ? '…' : ''}</td><td class="lbl">${esc(r.by || '')}</td></tr>`).join('')}</tbody></table>${rf.length > 30 ? `<p class="note">The latest 30 of ${rf.length}. <button class="link" data-co="rfds">All on Team profile</button></p>` : ''}` : '<p class="note">No RFDs yet. Debaters log them on Team profile after each round; with Team sync on they show up here.</p>'}</div>
      <div class="tncardx"><div class="lbl">What judges keep saying</div>${words ? `<div class="jdwcols">${words}</div><p class="note">Words from these RFDs, counted once per round.</p>` : '<p class="note">Shows once there are RFDs.</p>'}</div>
      <div class="tncardx"><div class="lbl">Shared recordings</div>${recs.length ? recs.slice(0, 12).map(r => `<div class="corec"><div><b>${esc(r.title || 'Recording')}</b><span class="lbl">${esc([r.owner, r.sp, r.forLabel, r.at ? new Date(r.at).toLocaleDateString() : ''].filter(Boolean).join(' · '))}</span></div><button class="btn" data-corec="${r.id}">Watch</button></div>`).join('') : '<p class="note">None yet. Debaters share a recording from Drills › Record, through a team folder in Dropbox, Google Drive or OneDrive.</p>'}</div>
      <div class="tncardx"><div class="lbl">Lately</div>${log.length ? `<div class="tmlog">${log.map(l => `<div><b>${esc(l.who)}</b> ${esc(l.what)} <span class="lbl">${esc(tAgo(l.at))}</span></div>`).join('')}</div>` : '<p class="note">What your team changes through Team sync shows here.</p>'}</div>
    </div>`;
}
RENDERERS.coach = renderCoach;
(function bindCoach() {
  const v = $('#v-coach');
  v.addEventListener('click', e => {
    const a = e.target.closest('[data-co]')?.dataset.co;
    if (a === 'team') return openTeam();
    if (a === 'print') return print();
    if (a === 'rfds') { ru.tab = 'rounds'; return go('rfds'); }
    const tn = e.target.closest('[data-cotn]'); if (tn) { tu.id = tn.dataset.cotn; return go('tourn'); }
    const rf = e.target.closest('[data-corfd]'); if (rf) { const r = (S.rfds || []).find(x => x.id === rf.dataset.corfd); if (r) return rfdEdit(r); }
    const rc = e.target.closest('[data-corec]'); if (rc) { DR.tab = 'rec'; REC.sel = 'team:' + rc.dataset.corec; return go('drills'); }
  });
  v.addEventListener('change', e => { if (e.target.id === 'coWho') { CO.who = e.target.value; renderCoach(); } if (e.target.id === 'coTeam') { CO.team = e.target.value; renderCoach(); } });
})();
// Team sync's drawer links here.
if (typeof openTeam === 'function') {
  const coOpenTeam = openTeam;
  openTeam = function () {
    coOpenTeam.apply(this, arguments);
    const h = $('#drawer h2'); if (h && !$('#coLink')) h.insertAdjacentHTML('afterend', '<p class="note" id="coLink">Coaching? <button class="link" data-cogo>Open the Coach view</button> for everyone’s rounds, RFDs and recordings. <button class="link" data-chopen>Partner chat</button></p>');
  };
}
document.addEventListener('click', e => { if (e.target.closest('[data-cogo]')) { closeDrawer(); go('coach'); } });
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => add('Page', 'Coach view', 'Team · RFDs, records and recordings', () => go('coach'), '', 'coach team squad overview students rfds recordings stats'));
