/* ---------------- Tournaments: rounds, results, standings, bracket and stats (break odds, trends, team view) ---------------- */
// Paste a tournament's entries and each round's pairings from Tabroom (copy the table, paste it here), click who
// won, and Podium works out every team's record, the top teams, the elim bracket, who you might hit next and how
// the tournament is going (aff and neg win rates, splits, upsets). Season shows your team across tournaments.
VIEWS.push('tourn');
const tu = ui.tourn = ui.tourn || { id: '', tab: 'rounds', who: '' };
const TTABS = [['rounds', 'Rounds'], ['standings', 'Standings'], ['bracket', 'Bracket'], ['stats', 'Stats']];
const tourns = () => (S.tourns = S.tourns || []);
const tcur = () => tourns().find(t => t.id === tu.id);
const tschool = (t, code) => { const e = (t.teams || []).find(x => x.code === code); return (e && e.school) || String(code).replace(/\s+\S+$/, ''); };
const tElimName = n => ({ 2: 'Finals', 4: 'Semis', 8: 'Quarters', 16: 'Octos', 32: 'Doubles', 64: 'Triples' })[n] || n + 's';
const tpct = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';

/* --- reading what you paste from Tabroom --- */
function tRows(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').filter(l => l.trim());
  return lines.map(l => (l.includes('\t') ? l.split('\t') : l.split(/\s{3,}| \| /)).map(c => c.trim()));
}
function tParseEntries(text) {
  const rows = tRows(text); if (!rows.length) return [];
  const h = rows[0].map(c => c.toLowerCase()), ci = h.findIndex(c => /^(code|entry code|team code)$/.test(c)), si = h.findIndex(c => /school|institution/.test(c));
  const body = ci >= 0 ? rows.slice(1) : rows;
  return body.map(r => ci >= 0 ? { code: r[ci] || '', school: si >= 0 ? r[si] || '' : '' } : r.length > 1 ? { school: r[0], code: r[r.length - 1] } : { code: r[0], school: '' })
    .filter(e => e.code && !/^(code|status|drop|waitlist)$/i.test(e.code));
}
function tParsePairings(text) {
  const rows = tRows(text); if (!rows.length) return [];
  const h = rows[0].map(c => c.toLowerCase()), has = re => h.findIndex(c => re.test(c));
  let ai = has(/^(aff|pro|gov|1ac|affirmative|proposition)/), ni = has(/^(neg|con|opp|negative|opposition)/), ji = has(/judge|panel|adjud/), ri = has(/^room|location/);
  let body = rows.slice(1);
  if (ai < 0 || ni < 0) { // no header row: "Aff  Neg  Judge  Room", or "Team A vs Team B"
    body = rows; ai = 0; ni = 1; ji = 2; ri = 3;
    if (rows.every(r => r.length === 1 && / vs?\.? /i.test(r[0]))) body = rows.map(r => r[0].split(/ vs?\.? /i).map(s => s.trim()));
  }
  const out = [];
  for (const r of body) {
    if (r.length < 2 && out.length) { out[out.length - 1].judge += (out[out.length - 1].judge ? ', ' : '') + r[0]; continue; } // a panel copied as extra lines
    const aff = (r[ai] || '').replace(/\s*\((aff|neg|pro|con)\)\s*$/i, ''), neg = (r[ni] || '').replace(/\s*\((aff|neg|pro|con)\)\s*$/i, '');
    if (!aff || !neg || /^bye$/i.test(aff)) continue;
    out.push({ id: uid(), aff, neg, judge: ji >= 0 ? (r[ji] || '') : '', room: ri >= 0 ? (r[ri] || '') : '', win: '', ballots: '', spk: {} });
  }
  return out;
}

/* --- working it out --- */
// Every team's prelim record, in order: wins, then speaks, then the wins of the teams they beat and lost to.
function tStandings(t) {
  const T = {};
  const team = c => T[c] = T[c] || { code: c, school: tschool(t, c), w: 0, l: 0, aw: 0, al: 0, nw: 0, nl: 0, spk: 0, spkN: 0, opps: [], seq: '', ballots: 0 };
  for (const e of t.teams || []) team(e.code);
  for (const r of (t.rounds || []).filter(r => !r.elim)) for (const p of r.pairs) {
    const a = team(p.aff), n = team(p.neg);
    a.opps.push(p.neg); n.opps.push(p.aff);
    if (p.spk && +p.spk.aff) { a.spk += +p.spk.aff; a.spkN++; } if (p.spk && +p.spk.neg) { n.spk += +p.spk.neg; n.spkN++; }
    if (!p.win) { a.seq += '·'; n.seq += '·'; continue; }
    const [wt, lt] = p.win === 'A' ? [a, n] : [n, a];
    wt.w++; lt.l++; wt.seq += 'W'; lt.seq += 'L';
    if (p.win === 'A') { a.aw++; n.nl++; } else { n.nw++; a.al++; }
    const b = String(p.ballots || '').match(/(\d)\s*-\s*(\d)/); wt.ballots += b ? Math.max(+b[1], +b[2]) : 1; lt.ballots += b ? Math.min(+b[1], +b[2]) : 0;
  }
  const list = Object.values(T);
  for (const x of list) x.ow = x.opps.reduce((s, o) => s + (T[o] ? T[o].w : 0), 0);
  return list.sort((a, b) => b.w - a.w || b.ballots - a.ballots || b.spk - a.spk || b.ow - a.ow || a.code.localeCompare(b.code));
}
function tAutoBreak(st) {
  const winning = st.filter(x => x.w > x.l).length; let n = 2;
  while (n * 2 <= Math.min(64, winning)) n *= 2;
  return st.length >= 2 ? n : 0;
}
const tBreak = (t, st) => +t.breakSize || tAutoBreak(st);
function tSeedOrder(n) { let o = [1]; while (o.length < n) { const m = o.length * 2; o = o.flatMap(x => [x, m + 1 - x]); } return o; }
// The bracket: seeds from the standings (kept once elims start), winners you click.
function tBracket(t, st) {
  const size = tBreak(t, st); if (!size) return null;
  const b = t.bracket = t.bracket || { wins: {} };
  const started = Object.keys(b.wins || {}).length > 0;
  const seeds = started && b.seeds && b.size === size ? b.seeds : st.slice(0, size).map(x => x.code);
  if (!started) { b.seeds = seeds; b.size = size; }
  const rounds = []; let teams = tSeedOrder(size).map(s => seeds[s - 1] || null);
  for (let r = 0; teams.length > 1; r++) {
    const ms = [];
    for (let i = 0; i < teams.length; i += 2) {
      const a = teams[i], c = teams[i + 1], k = `${r}-${i / 2}`;
      const win = !a ? c : !c ? a : b.wins[k] === a || b.wins[k] === c ? b.wins[k] : '';
      ms.push({ k, a, c, win, sa: a ? seeds.indexOf(a) + 1 : 0, sc: c ? seeds.indexOf(c) + 1 : 0 });
    }
    rounds.push({ name: tElimName(teams.length), ms });
    teams = ms.map(m => m.win || null);
  }
  return { size, seeds, rounds };
}
// Who a team could hit next: teams on the same record it hasn't debated, not from its school, sides that fit.
function tNext(t, st, code) {
  const me = st.find(x => x.code === code); if (!me) return [];
  const mySide = me.aw + me.al > me.nw + me.nl ? 'N' : me.aw + me.al < me.nw + me.nl ? 'A' : '';
  const ok = x => x.code !== code && !me.opps.includes(x.code) && x.school !== me.school;
  let c = st.filter(x => ok(x) && x.w === me.w);
  if (c.length < 3) c = c.concat(st.filter(x => ok(x) && Math.abs(x.w - me.w) === 1));
  return c.map(x => {
    const xs = x.aw + x.al > x.nw + x.nl ? 'N' : x.aw + x.al < x.nw + x.nl ? 'A' : '';
    const fits = !mySide || !xs || xs !== mySide;
    return { ...x, fits, score: (x.w === me.w ? 0 : 10) + (fits ? 0 : 5) + Math.abs((x.spk / (x.spkN || 1)) - (me.spk / (me.spkN || 1))) / 10 };
  }).sort((a, b) => a.score - b.score).slice(0, 8).map(x => ({ ...x, side: mySide }));
}

/* --- round start times, for reminders --- */
const tRemindOn = () => (S.settings || {}).roundRemind !== false;
const tRemindMin = () => Math.max(1, Math.min(120, +(S.settings || {}).remindMin || 15));
// Tabroom says "Sat 12:45 PM": the tournament day that's a Saturday (the first day if none is).
function tAtFrom(t, st) {
  if (!st || !/^\d\d:\d\d$/.test(st.time || '') || !t.date) return '';
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], want = days.indexOf(st.dow);
  const n = t.end ? Math.min(14, Math.round((parseYmd(t.end) - parseYmd(t.date)) / 86400000)) : 0;
  let day = t.date; for (let i = 0; i <= n; i++) { const d = addDays(t.date, i); if (parseYmd(d).getDay() === want) { day = d; break; } }
  return tZoned(day, st.time, st.tz);
}
// A wall-clock time in a US time zone ("CST") as this computer's local time, for the datetime-local box and reminders.
// Synced again every few minutes during a tournament, so it follows the computer if it changes zones.
const T_ZONES = { EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, PST: -480, PDT: -420, AKST: -540, AKDT: -480, HST: -600, HDT: -540 };
function tZoned(day, time, tz) {
  if (!(tz in T_ZONES)) return day + 'T' + time;
  const [y, mo, d] = day.split('-').map(Number), [hh, mm] = time.split(':').map(Number);
  const at = new Date(Date.UTC(y, mo - 1, d, hh, mm) - T_ZONES[tz] * 60000);
  return ymd(at) + 'T' + hhmm(at);
}

/* --- drawing it --- */
function renderTourn() {
  if (!ui.tabAuth) { ui.tabAuth = { signedIn: false }; api('GET', './api/tabroom/status').then(s => { ui.tabAuth = s; if (ui.view === 'tourn' && s.signedIn) renderTourn(); }).catch(() => { }); }
  const v = $('#v-tourn'), list = tourns();
  if (tu.tab === 'matchups' || tu.tab === 'trends') tu.tab = 'stats'; // both live in Stats now
  if (tu.id && tu.id !== 'season' && tu.id !== 'upcoming' && !tcur()) tu.id = '';
  const live = list.filter(x => !x.archived), arch = list.length - live.length;
  if (!tu.id) tu.id = live.length ? live[0].id : 'upcoming';
  const t = tcur(), season = tu.id === 'season', upc = tu.id === 'upcoming';
  const shown = tu.showArch ? list : list.filter(x => !x.archived || x.id === tu.id), today = ymd(new Date());
  const past = live.filter(x => (x.end || x.date) && (x.end || x.date) < today).length;
  v.innerHTML = `<header class="vh"><div><div class="lbl">Tabroom pairings, results, standings, break odds and stats</div><h1>Tournaments</h1></div>
      <div class="row"><button class="btn" data-tn="manage">Manage</button><button class="btn solid" data-tn="new">New tournament</button></div></header>
    <div class="tnlist" role="tablist"><button class="chip ${upc ? 'on' : ''}" data-tnopen="upcoming">Upcoming</button>${shown.map(x => `<button class="chip ${x.id === tu.id ? 'on' : ''}${x.archived ? ' tnarch' : ''}" data-tnopen="${x.id}">${modeIc(tMode(x))}${esc(x.name)}${x.date ? ` <span class="lbl">${esc(x.date.slice(5).replace('-', '/'))}</span>` : ''}</button>`).join('')}
      ${list.length ? `<button class="chip ${season ? 'on' : ''}" data-tnopen="season">Season</button>` : ''}
      ${arch ? `<button class="chip" data-tn="showarch" aria-pressed="${!!tu.showArch}">${tu.showArch ? 'Hide past' : `Past (${arch})`}</button>` : ''}
      ${past ? `<button class="link" data-tn="archpast" title="Move tournaments that have ended to Past (Season stats still count them)">Move ended to Past (${past})</button>` : ''}</div>
    <div id="tnBody">${upc ? tUpHTML() : season ? tSeasonHTML() : t ? tBodyHTML(t) : `<div class="emptyx"><b>No tournaments yet.</b><span>Find yours on Tabroom’s list, or add one by hand.</span>
      <div class="actions"><button class="btn solid" data-tnopen="upcoming">Find one on Tabroom</button><button class="btn" data-tn="new">Add one by hand</button></div></div>`}</div>`;
}
function tBodyHTML(t) {
  const st = tStandings(t), me = st.find(x => x.code === t.me), done = (t.rounds || []).filter(r => !r.elim).length;
  const schools = new Set(st.map(x => x.school)).size;
  return `<div class="tnhead">
      <div class="tnstat"><b>${st.length}</b><span>entries</span></div>
      <div class="tnstat"><b>${schools}</b><span>schools</span></div>
      <div class="tnstat"><b>${done}</b><span>prelims</span></div>
      ${me ? `<div class="tnstat me"><b>${me.w}–${me.l}</b><span>${esc(t.me)} · ${ordinal(st.indexOf(me) + 1)}</span></div>` : ''}
      <span class="grow"></span>
      ${t.tabroom ? `<label class="tnevpick"><span class="lbl">My event</span><select id="tnEvPick" aria-label="The event you’re entered in" ${t.syncing ? 'disabled' : ''}>${(t.tabroom.events || []).length ? '' : `<option value="">${t.syncing ? 'Loading…' : 'Pick…'}</option>`}${(t.tabroom.events || []).map(e => `<option ${e === t.tabroom.event ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></label>
        <span class="lbl">${t.syncing ? 'Syncing with Tabroom…' : t.tabroom.at ? 'Tabroom ' + tAgo(t.tabroom.at) : ''}</span><button class="btn" data-tn="tabsync" ${t.syncing ? 'disabled' : ''}>Sync from Tabroom</button>` : '<button class="link" data-tn="edit">Link Tabroom</button>'}
      <span class="linkset">${t.tabroom ? `<button class="link" data-tn="tablogin">${ui.tabAuth && ui.tabAuth.signedIn ? 'Tabroom: signed in' : 'Sign in to Tabroom'}</button>` : ''}
      <button class="link" data-tn="entries">Entries (${(t.teams || []).length})</button>
      ${typeof rpGo === 'function' && t.me ? (() => { const nx = tNext4Me(t); return `<button class="link" ${rpGo(nx && !nx.done ? { tourn: t.name, round: nx.r.name, side: nx.side === 'A' ? 'aff' : 'neg', opp: nx.opp, judge: nx.p.judge || '' } : { tourn: t.name })}>Prep sheet</button>`; })() : ''}
      <button class="link" data-tn="edit">Details</button>
      <button class="link" data-tn="archive">${t.archived ? 'Take out of Past' : 'Move to Past'}</button></span>
    </div>
    ${tDayHTML(t)}${(t.rounds || []).length ? '' : tPrepHTML(t)}
    ${seg('tntab', TTABS, tu.tab)}
    <div class="tnpane">${tu.tab === 'standings' ? tStandHTML(t, st) : tu.tab === 'bracket' ? tBracketHTML(t, st) : tu.tab === 'stats' ? tStatsHTML(t, st) : tRoundsHTML(t)}</div>
    ${(t.rounds || []).length ? tPrepHTML(t) : ''}${tTopHereHTML(t, st)}`; // rounds first; the checklist leads only until there are some
}
// The ranked teams entered here (Extinction.GG), best first; each opens its team profile.
function tTopHereHTML(t, st) {
  if (!st.length) return '';
  const RT = tRatings(t, st), top = st.filter(x => RT.ranked[x.code]).sort((a, b) => RT.ranked[a.code].rank - RT.ranked[b.code].rank);
  if (!top.length) return '';
  const tl = typeof teamLink === 'function' ? teamLink : esc;
  return `<div class="tncardx tntop"><div class="lbl">Top teams here · Extinction.GG</div><table class="tntab"><thead><tr><th>Rank</th><th>Team</th><th>School</th><th>Elo</th><th>Bids</th><th>Here</th></tr></thead><tbody>
    ${top.slice(0, 8).map(x => { const m = RT.ranked[x.code]; return `<tr class="${x.code === t.me ? 'mine' : ''}"><td><b>#${m.rank}</b></td><td>${tl(x.code)}</td><td>${esc(x.school || '')}</td><td>${m.elo}</td><td>${m.bids || '–'}</td><td>${x.w + x.l ? `${x.w}–${x.l}` : '–'}</td></tr>`; }).join('')}</tbody></table>
    ${top.length > 8 ? `<button class="link" data-tn="topmore">All ${top.length} ranked teams in Stats</button>` : ''}</div>`;
}
const tAgo = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
const tTeam = (t, c) => `<span class="tnteam ${c === t.me ? 'me' : ''}">${esc(c)}</span>`;
function tFlowFor(t, r, p) {
  if (!t.me || (p.aff !== t.me && p.neg !== t.me)) return null;
  const rn = String(r.name).replace(/^r(ound)?\s*/i, '').toLowerCase(), opp = p.aff === t.me ? p.neg : p.aff;
  return (S.flows || []).find(f => (f.tournament || '').toLowerCase() === t.name.toLowerCase() && (String(f.round || '').replace(/^r(ound)?\s*/i, '').toLowerCase() === rn || (opp && (f.opp || '').toLowerCase().includes(opp.toLowerCase()))));
}
function tRoundsHTML(t) {
  const rs = t.rounds || [];
  return `<div class="row tnadd"><button class="btn" data-tn="paste">Paste pairings</button><button class="btn" data-tn="addround">Add rounds manually</button></div>
    ${rs.length ? '' : `<div class="empty">No rounds yet. ${!t.tabroom ? 'Paste them from Tabroom, or link the tournament in Details and pairings come in on their own.' : 'Pairings come in from Tabroom as they’re posted. ' + (ui.tabAuth && ui.tabAuth.signedIn ? 'You’re signed in, so results come in too.' : 'Sign in to Tabroom to get results too.')}</div>`}
    ${rs.slice().reverse().map(r => `<div class="tnround" data-tr="${r.id}">
      <div class="tnrh"><b>${esc(r.name)}</b>${r.elim ? '<span class="chip on">elim</span>' : ''}<span class="lbl">${r.pairs.filter(p => p.win).length}/${r.pairs.length} decided</span>
        <label class="tnat" title="When the round starts. Podium reminds you ${tRemindMin()} minutes before."><span class="lbl">Starts</span><input type="datetime-local" data-trat value="${esc(r.at || '')}" aria-label="When ${esc(r.name)} starts"></label>
        <span class="grow"></span><button class="link" data-tn="addpair">+ Pairing</button><button class="link del" data-tn="rmround">Delete round</button></div>
      <table class="tntab"><thead><tr><th>Aff</th><th>Neg</th><th>Judge</th><th>Room</th><th>Winner</th><th>Ballots</th><th>Speaks A / N</th><th></th></tr></thead><tbody>
      ${r.pairs.map(p => { const fl = tFlowFor(t, r, p); return `<tr data-tp="${p.id}" class="${p.aff === t.me || p.neg === t.me ? 'mine' : ''}">
        <td>${tTeam(t, p.aff)}</td><td>${tTeam(t, p.neg)}</td><td>${typeof jdLinks === 'function' ? jdLinks(p.judge) : esc(p.judge)}</td><td>${esc(p.room)}</td>
        <td><div class="tnwin"><button class="${p.win === 'A' ? 'on' : ''}" data-tw="A" title="${esc(p.aff)} won">Aff</button><button class="${p.win === 'N' ? 'on' : ''}" data-tw="N" title="${esc(p.neg)} won">Neg</button></div>${typeof teamWho === 'function' ? teamWho(p) : ''}</td>
        <td><input class="tnin" data-tf="ballots" value="${esc(p.ballots || '')}" placeholder="2-1" aria-label="Ballots"></td>
        <td><input class="tnin" data-tf="sa" value="${esc((p.spk || {}).aff || '')}" placeholder="–" aria-label="Aff speaks"> <input class="tnin" data-tf="sn" value="${esc((p.spk || {}).neg || '')}" placeholder="–" aria-label="Neg speaks"></td>
        <td>${fl ? `<button class="link" data-tnflow="${fl.id}">flow</button>` : ''}<button class="link tnx" data-tn="rmpair" aria-label="Remove pairing">×</button></td></tr>`; }).join('')}
      </tbody></table></div>`).join('')}`;
}
function tStandHTML(t, st) {
  const br = tBreak(t, st);
  return `<p class="note">Ranked by wins, then ballots, then speaks, then opponents’ wins. The line is the break (${br ? br + ' teams' : 'not enough results yet'}).</p>
    <table class="tntab tnstand"><thead><tr><th>#</th><th>Team</th><th>School</th><th>Record</th><th>Rounds</th><th>Aff</th><th>Neg</th><th>Speaks</th><th>Opp wins</th></tr></thead><tbody>
    ${st.map((x, i) => `<tr class="${x.code === t.me ? 'mine' : ''} ${i === br - 1 ? 'tnbreak' : ''} ${i < 8 && x.w ? 'top' : ''}">
      <td>${i + 1}</td><td>${tTeam(t, x.code)}</td><td>${esc(x.school)}</td><td><b>${x.w}–${x.l}</b></td><td class="tnseq">${x.seq.split('').map(c => `<i class="${c}">${c}</i>`).join('')}</td>
      <td>${x.aw}–${x.al}</td><td>${x.nw}–${x.nl}</td><td>${x.spkN ? Math.round(x.spk * 10) / 10 : '–'}</td><td>${x.ow}</td></tr>`).join('')}
    </tbody></table>`;
}
function tBracketHTML(t, st) {
  const b = tBracket(t, st);
  if (!b) return '<div class="empty">The bracket appears once there are results.</div>';
  const sizes = [2, 4, 8, 16, 32, 64].filter(n => n <= Math.max(2, st.length));
  return `<div class="row"><label class="lbl">Break <select id="tnBreak"><option value="">Auto (${tAutoBreak(st)})</option>${sizes.map(n => `<option value="${n}" ${+t.breakSize === n ? 'selected' : ''}>${n}: ${tElimName(n)}</option>`).join('')}</select></label>
      <span class="note">Seeds come from the standings. Click the team that won each elim to move it on.${Object.keys(t.bracket.wins || {}).length ? ' <button class="link" data-tn="reseed">Clear elim results and reseed</button>' : ''}</span></div>
    <div class="tnbr">${b.rounds.map((r, ri) => `<div class="tnbcol"><div class="lbl">${r.name}</div>${r.ms.map(m => `<div class="tnm">
      ${[['a', m.a, m.sa], ['c', m.c, m.sc]].map(([s, c, sd]) => c ? `<button class="tnbt ${m.win === c ? 'won' : m.win ? 'lost' : ''} ${c === t.me ? 'me' : ''}" data-tb="${m.k}" data-tc="${esc(c)}"><span class="sd">${sd}</span>${esc(c)}</button>`
        : `<div class="tnbt empty">${ri === 0 ? 'bye' : '–'}</div>`).join('')}</div>`).join('')}</div>`).join('')}
      <div class="tnbcol"><div class="lbl">Champion</div><div class="tnm">${(() => { const f = b.rounds[b.rounds.length - 1].ms[0]; return f.win ? `<div class="tnbt won champ">${esc(f.win)}</div>` : '<div class="tnbt empty">–</div>'; })()}</div></div></div>`;
}
function tMatchHTML(t, st) {
  const who = tu.who && st.some(x => x.code === tu.who) ? tu.who : t.me || (st[0] && st[0].code) || '';
  const me = st.find(x => x.code === who);
  if (!me) return '<div class="empty">Add entries or pairings first.</div>';
  const nx = tNext(t, st, who), b = tBracket(t, st), seed = b ? b.seeds.indexOf(who) + 1 : 0;
  // the elim path if the higher seed wins every round
  const path = [];
  if (seed) {
    let teams = tSeedOrder(b.size);
    while (teams.length > 1) {
      const i = teams.indexOf(seed), opp = teams[i ^ 1];
      path.push([tElimName(teams.length), opp, b.seeds[opp - 1]]);
      const nt = []; for (let k = 0; k < teams.length; k += 2) nt.push(Math.min(teams[k], teams[k + 1])); teams = nt;
      if (!teams.includes(seed)) break;
    }
  }
  const h2h = [];
  for (const r of t.rounds || []) for (const p of r.pairs) if (p.aff === who || p.neg === who) h2h.push([r.name, p.aff === who ? 'Aff' : 'Neg', p.aff === who ? p.neg : p.aff, p.win ? ((p.win === 'A') === (p.aff === who) ? 'W' : 'L') : '·', p.judge, p.ballots]);
  return `<div class="row"><label class="lbl">Team <select id="tnWho">${st.map(x => `<option ${x.code === who ? 'selected' : ''}>${esc(x.code)}</option>`).join('')}</select></label>
      <span class="note">${esc(who)} is ${me.w}–${me.l}, ${ordinal(st.indexOf(me) + 1)} of ${st.length}${me.spkN ? `, ${Math.round(me.spk * 10) / 10} speaks` : ''}.</span></div>
    <div class="tngrid">
    <div class="tncardx"><div class="lbl">Likely next prelim opponents</div>
      <p class="note">Power-matched: same record, not debated yet, not from ${esc(me.school)}${nx[0] && nx[0].side ? `. You’re likely <b>${nx[0].side === 'A' ? 'aff' : 'neg'}</b> (you’ve had more ${nx[0].side === 'A' ? 'neg' : 'aff'} rounds)` : ''}.</p>
      ${nx.length ? `<table class="tntab"><tbody>${nx.map(x => `<tr><td>${tTeam(t, x.code)}</td><td>${x.w}–${x.l}</td><td class="tnseq">${x.seq.split('').map(c => `<i class="${c}">${c}</i>`).join('')}</td><td>${x.spkN ? Math.round(x.spk / x.spkN * 10) / 10 + ' avg' : ''}</td><td>${x.fits ? '' : '<span class="lbl">side clash</span>'}</td><td>${typeof rpGo === 'function' && who === t.me ? `<button class="link" ${rpGo({ tourn: t.name, side: x.side === 'A' ? 'aff' : x.side === 'N' ? 'neg' : '', opp: x.code })}>Prep</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No one left on that record.</div>'}</div>
    <div class="tncardx"><div class="lbl">Elim path</div>
      ${seed ? `<p class="note">${esc(who)} would be the ${ordinal(seed)} seed of ${b.size}. If the higher seed wins every round:</p>
        <table class="tntab"><tbody>${path.map(([n, s, c]) => `<tr><td>${n}</td><td>${s}</td><td>${c ? tTeam(t, c) : 'bye'}</td><td>${c ? (() => { const x = st.find(y => y.code === c); return x ? x.w + '–' + x.l : ''; })() : ''}</td></tr>`).join('')}</tbody></table>`
        : `<p class="note">${esc(who)} isn’t in the break right now${b ? ` (top ${b.size}; the last team in is ${b.seeds[b.size - 1] ? esc(b.seeds[b.size - 1]) + ' at ' + (st[b.size - 1].w + '–' + st[b.size - 1].l) : '–'})` : ''}.</p>`}</div>
    <div class="tncardx wide"><div class="lbl">${esc(who)}’s rounds</div>
      ${h2h.length ? `<table class="tntab"><thead><tr><th>Round</th><th>Side</th><th>Opponent</th><th></th><th>Judge</th><th>Ballots</th></tr></thead><tbody>${h2h.map(([r, s, o, w, j, bl]) => `<tr><td>${esc(r)}</td><td>${s}</td><td>${tTeam(t, o)}</td><td class="tnseq"><i class="${w}">${w}</i></td><td>${typeof jdLinks === 'function' ? jdLinks(j) : esc(j)}</td><td>${esc(bl || '')}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No rounds yet.</div>'}</div>
    </div>`;
}
const tBar = (label, val, max, txt) => `<div class="tnbar"><span>${label}</span><i style="width:${max ? Math.round(100 * val / max) : 0}%"></i><b>${txt != null ? txt : val}</b></div>`;
function tTrendHTML(t, st) {
  const pre = (t.rounds || []).filter(r => !r.elim), all = pre.flatMap(r => r.pairs).filter(p => p.win);
  const affW = all.filter(p => p.win === 'A').length;
  const splits = all.filter(p => /^\s*(\d)\s*-\s*(\d)/.test(p.ballots || '') && Math.min(...p.ballots.match(/\d/g).map(Number)) > 0).length;
  const dist = {}; for (const x of st) { const k = `${x.w}–${x.l}`; dist[k] = (dist[k] || 0) + 1; }
  const distK = Object.keys(dist).sort((a, b) => parseInt(b) - parseInt(a)), dmax = Math.max(1, ...Object.values(dist));
  const sch = {}; for (const x of st) { const s = sch[x.school] = sch[x.school] || { n: 0, w: 0, l: 0 }; s.n++; s.w += x.w; s.l += x.l; }
  const schL = Object.entries(sch).filter(([, s]) => s.w + s.l).sort((a, b) => b[1].w / (b[1].w + b[1].l) - a[1].w / (a[1].w + a[1].l) || b[1].w - a[1].w).slice(0, 10);
  const b = tBracket(t, st), elimMs = b ? b.rounds.flatMap(r => r.ms).filter(m => m.a && m.c && m.win) : [];
  const upsets = elimMs.filter(m => (m.win === m.a ? m.sa : m.sc) > (m.win === m.a ? m.sc : m.sa));
  const spkR = pre.map(r => { const v = r.pairs.flatMap(p => [+(p.spk || {}).aff, +(p.spk || {}).neg]).filter(x => x > 0); return [r.name, v.length ? v.reduce((a, c) => a + c, 0) / v.length : 0]; }).filter(x => x[1]);
  const sMin = Math.min(...spkR.map(x => x[1])), sMax = Math.max(...spkR.map(x => x[1]));
  return `<div class="tngrid">
    <div class="tncardx"><div class="lbl">Side bias</div>
      ${all.length ? `${tBar('Aff', affW, all.length, tpct(affW, all.length))}${tBar('Neg', all.length - affW, all.length, tpct(all.length - affW, all.length))}
      <p class="note">${all.length} decided prelims${splits ? `; ${splits} on a split panel (${tpct(splits, all.length)})` : ''}.</p>` : '<div class="empty">No results yet.</div>'}
      ${pre.length > 1 ? `<div class="lbl">Aff wins by round</div>${pre.map(r => { const d = r.pairs.filter(p => p.win), a = d.filter(p => p.win === 'A').length; return d.length ? tBar(esc(r.name), a, d.length, tpct(a, d.length)) : ''; }).join('')}` : ''}</div>
    <div class="tncardx"><div class="lbl">Records</div>
      ${distK.map(k => tBar(k, dist[k], dmax, dist[k] + (dist[k] === 1 ? ' team' : ' teams'))).join('')}
      ${b ? `<p class="note">To break into ${tElimName(b.size).toLowerCase()} (${b.size}) you need about ${st[b.size - 1] ? st[b.size - 1].w + '–' + st[b.size - 1].l : '–'}.</p>` : ''}</div>
    <div class="tncardx"><div class="lbl">Top schools</div>
      ${schL.map(([n, s]) => tBar(esc(n), s.w, Math.max(...schL.map(x => x[1].w + x[1].l)), `${s.w}–${s.l} · ${s.n} team${s.n === 1 ? '' : 's'}`)).join('') || '<div class="empty">No results yet.</div>'}</div>
    <div class="tncardx"><div class="lbl">Elims</div>
      ${elimMs.length ? `<p>${tpct(elimMs.length - upsets.length, elimMs.length)} of decided elims went to the higher seed.</p>${upsets.map(m => `<p class="note">Upset: ${esc(m.win)} (${m.win === m.a ? m.sa : m.sc}) beat ${esc(m.win === m.a ? m.c : m.a)} (${m.win === m.a ? m.sc : m.sa}).</p>`).join('')}` : '<div class="empty">No elim results yet.</div>'}
      ${spkR.length > 1 ? `<div class="lbl">Average speaks by round</div>${spkR.map(([n, v]) => tBar(esc(n), v - sMin + 0.1, sMax - sMin + 0.1, Math.round(v * 10) / 10)).join('')}` : ''}</div>
    </div>`;
}
/* --- Stats: break odds from simulating the prelims left, Elo from Extinction.GG, the field's arguments, trends and one team's path --- */
const T_FMTS = [['HSPolicy', 'Policy (HS)'], ['HSLD', 'LD (HS)'], ['HSPF', 'PF (HS)'], ['CollegePolicy', 'Policy (college)']];
function tFmt(t) {
  if (t.xggFmt) return t.xggFmt;
  const e = `${(t.tabroom || {}).event || ''} ${t.name || ''}`;
  return /\bLD\b|lincoln/i.test(e) ? 'HSLD' : /\bPF\b|public forum/i.test(e) ? 'HSPF' : /\b(NDT|CEDA|college)\b/i.test(e) ? 'CollegePolicy' : 'HSPolicy';
}
const TXG = ui.txgg = ui.txgg || {}; // format → Extinction.GG's leaderboard, { error }, or 'busy'
function tXgg(fmt) {
  if (TXG[fmt]) return TXG[fmt] === 'busy' ? null : TXG[fmt];
  TXG[fmt] = 'busy';
  api('GET', './api/caselist/top?fmt=' + fmt).then(r => { TXG[fmt] = r || { error: 'No answer' }; }).catch(e => { TXG[fmt] = { error: e.message }; })
    .finally(() => { if (ui.view === 'tourn') tRepaint(); else if (ui.view === 'scout' && typeof scRepaint === 'function') scRepaint(); }); // the top-teams strip shows on every tab; team profiles use it too
  return null;
}
const tNorm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// An entry's ranked team: the same code, or the same last letters ("AB") with the school starting the same way.
function tEloOf(t, code, teams) {
  const c = tNorm(code), cp = c.split(' '), sch = tNorm(tschool(t, code)).split(' ')[0];
  return teams.find(x => {
    const k = tNorm(x.team); if (k === c) return true;
    const kp = k.split(' ');
    return cp.length > 1 && kp.length > 1 && kp[kp.length - 1] === cp[cp.length - 1] && (kp[0] === cp[0] || (sch && kp[0] === sch));
  }) || null;
}
// Strength = Elo (unranked teams sit a bit under the lowest ranked one) + how the tournament is going for them.
function tRatings(t, st) {
  const src = tXgg(tFmt(t)), teams = (src && src.teams) || [];
  const base = teams.length ? Math.min(...teams.map(y => y.elo)) - 100 : 1500, R = {}, R0 = {}, ranked = {};
  for (const x of st) { const m = teams.length ? tEloOf(t, x.code, teams) : null; if (m) ranked[x.code] = m; R0[x.code] = m ? m.elo : base; R[x.code] = R0[x.code] + 40 * (x.w - x.l); }
  return { R, R0, ranked, src, base };
}
const tWinP = (ra, rb) => 1 / (1 + Math.pow(10, (rb - ra) / 400));
const tPrelims = t => { const done = (t.rounds || []).filter(r => !r.elim).length; return Math.max(+t.prelims || (done > 6 ? done : 6), done); };
// Plays out the prelims left many times: the round waiting on results with its real pairings, later rounds power-matched.
function tSim(t, st, R) {
  const pre = (t.rounds || []).filter(r => !r.elim), open = pre.filter(r => r.pairs.some(p => !p.win));
  const total = tPrelims(t), left = total - pre.length, n = st.length, idx = {};
  st.forEach((x, i) => { idx[x.code] = i; });
  const N = Math.max(300, Math.min(3000, Math.round(2e6 / Math.max(1, n * (left + 1)))));
  const r = st.map(x => R[x.code] || 1500), spk = st.map(x => x.spkN ? x.spk / x.spkN : 0);
  const broke = new Float64Array(n), cut = {}, byRec = {};
  for (let k = 0; k < N; k++) {
    const w = st.map(x => x.w);
    for (const rd of open) for (const p of rd.pairs) if (!p.win) { const a = idx[p.aff], b = idx[p.neg]; if (a != null && b != null) Math.random() < tWinP(r[a], r[b]) ? w[a]++ : w[b]++; }
    for (let j = 0; j < left; j++) {
      // shortcut: power-matches by record in a random order within a record; ignores side, school and rematch rules
      const o = [...Array(n).keys()].map(i => [w[i] + Math.random() * 0.9, i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
      for (let i = 0; i + 1 < n; i += 2) { const a = o[i], b = o[i + 1]; Math.random() < tWinP(r[a], r[b]) ? w[a]++ : w[b]++; }
      if (n % 2) w[o[n - 1]]++; // the bye
    }
    const key = w.map((v, i) => v * 1000 + spk[i] + Math.random() * 0.8), fin = [...Array(n).keys()].sort((a, b) => key[b] - key[a]);
    const B = Math.min(n, +t.breakSize || tAutoBreak(fin.map(i => ({ w: w[i], l: total - w[i] }))));
    fin.forEach((i, pos) => { const b = byRec[w[i]] = byRec[w[i]] || [0, 0]; b[1]++; if (pos < B) { b[0]++; broke[i]++; } });
    if (B) { const cw = w[fin[B - 1]]; cut[cw] = (cut[cw] || 0) + 1; }
  }
  const cuts = Object.keys(cut).map(Number);
  return { N, total, left, open, odds: st.map((x, i) => broke[i] / N), cut, byRec, minCut: Math.min(...cuts), maxCut: Math.max(...cuts) };
}
function tSimFor(t, st, R) {
  const key = [t.id, tPrelims(t), t.breakSize, tFmt(t), JSON.stringify(R), (t.rounds || []).map(r => r.elim ? '' : r.pairs.map(p => p.aff + '/' + p.neg + '/' + p.win).join()).join('|')].join('#');
  const c = ui.tsim; if (c && c.key === key) return c.v;
  const v = tSim(t, st, R); ui.tsim = { key, v }; return v;
}
const tPctTxt = p => p >= 0.995 ? '99%+' : p > 0 && p < 0.005 ? '<1%' : Math.round(p * 100) + '%';
const tOddsTd = p => `<td class="tnodds"><span><i style="width:${Math.round(p * 100)}%"></i></span><b>${tPctTxt(p)}</b></td>`;

function tStatsHTML(t, st) {
  if (!st.length) return '<div class="empty">Stats show up once there are entries or pairings.</div>';
  const fmt = tFmt(t), RT = tRatings(t, st), sim = tSimFor(t, st, RT.R), me = t.me && st.find(x => x.code === t.me);
  const src = RT.src, nRanked = Object.keys(RT.ranked).length;
  const openP = {}; for (const rd of sim.open) for (const p of rd.pairs) if (!p.win) { const pa = tWinP(RT.R[p.aff] || 1500, RT.R[p.neg] || 1500); openP[p.aff] = [pa, p.neg]; openP[p.neg] = [1 - pa, p.aff]; }
  const rows = st.map((x, i) => {
    const p = sim.odds[i], here = openP[x.code], maxW = x.w + sim.left + (here ? 1 : 0);
    return { x, p, here, out: p === 0 && sim.N && maxW < sim.minCut, lock: p === 1 && x.w > sim.maxCut, rank: i + 1 };
  });
  const alive = rows.filter(r => !r.out).sort((a, b) => b.p - a.p || a.rank - b.rank), out = rows.filter(r => r.out);
  const B = +t.breakSize || tBreak(t, st);
  const cutK = Object.keys(sim.cut).map(Number).sort((a, b) => b - a), cutMax = Math.max(1, ...Object.values(sim.cut));
  const recK = Object.keys(sim.byRec).map(Number).sort((a, b) => b - a);
  const rankedRows = rows.filter(r => RT.ranked[r.x.code]).sort((a, b) => RT.ranked[a.x.code].rank - RT.ranked[b.x.code].rank);
  // how often the stronger team (by Elo coming in) has won so far
  let fav = 0, favN = 0;
  for (const r of (t.rounds || []).filter(r => !r.elim)) for (const p of r.pairs) if (p.win && RT.R0[p.aff] !== RT.R0[p.neg]) { favN++; if ((p.win === 'A') === (RT.R0[p.aff] > RT.R0[p.neg])) fav++; }
  const srcNote = !src ? 'Getting Extinction.GG rankings…' : src.error ? `Rankings unavailable (${esc(src.error)}), so every team starts even.` : `${nRanked} of ${st.length} entries are in Extinction.GG’s top ${src.teams.length}. Elo from <a href="${esc(src.source || 'https://extinction.gg')}" target="_blank" rel="noopener">Extinction.GG</a>.`;
  return `<div class="row tnstatbar">
      <label class="lbl">Prelims <input id="tnPrelims" type="number" min="1" max="12" value="${sim.total}" style="width:60px"></label>
      <label class="lbl">Rankings <select id="tnFmt">${T_FMTS.map(([k, n]) => `<option value="${k}" ${k === fmt ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <span class="note">${srcNote}</span></div>
    ${me ? (() => { const r = rows.find(y => y.x.code === me.code); return `<div class="tnme"><b>${esc(me.code)}</b> is ${me.w}–${me.l}${r.out ? ' and can’t reach the break anymore.' : r.lock ? ' and is in the break.' : `: <b>${tPctTxt(r.p)}</b> to break`}${r.here ? `, <b>${tPctTxt(r.here[0])}</b> to win this round against ${esc(r.here[1])}` : ''}.</div>`; })() : ''}
    <div class="tngrid">
    <div class="tncardx"><div class="lbl">What it takes to break${B ? ` · top ${B}` : ''}</div>
      ${cutK.length ? `<p class="note">The last team in finished on:</p>${cutK.map(k => tBar(`${k}–${sim.total - k}`, sim.cut[k], cutMax, tPctTxt(sim.cut[k] / sim.N))).join('')}
        <div class="lbl" style="margin-top:10px">Chance to break by final record</div>
        ${recK.filter(k => sim.byRec[k][1] / sim.N > 0.05).map(k => tBar(`${k}–${sim.total - k}`, sim.byRec[k][0], sim.byRec[k][1], tPctTxt(sim.byRec[k][0] / sim.byRec[k][1]))).join('')}` : '<div class="empty">Not enough teams to break.</div>'}</div>
    <div class="tncardx"><div class="lbl">This round${sim.open[0] ? ' · ' + esc(sim.open[0].name) : ''}</div>
      ${sim.open.length ? `<table class="tntab"><tbody>${sim.open.flatMap(rd => rd.pairs.filter(p => !p.win)).map(p => { const pa = openP[p.aff][0]; return `<tr class="${p.aff === t.me || p.neg === t.me ? 'mine' : ''}"><td>${tTeam(t, p.aff)}</td><td class="tnvs"><span class="tnsplit"><i style="width:${Math.round(pa * 100)}%"></i></span><b>${Math.round(pa * 100)}–${100 - Math.round(pa * 100)}</b></td><td>${tTeam(t, p.neg)}</td></tr>`; }).join('')}</tbody></table>`
        : '<div class="empty">No round is waiting on results.</div>'}
      ${favN ? `<p class="note">The team ranked higher coming in has won ${tpct(fav, favN)} of ${favN} decided prelims.</p>` : ''}</div>
    <div class="tncardx"><div class="lbl">Top teams here</div>
      ${rankedRows.length ? `<table class="tntab"><thead><tr><th>Rank</th><th>Team</th><th>Elo</th><th>Here</th><th>Break</th></tr></thead><tbody>${rankedRows.slice(0, 12).map(r => { const m = RT.ranked[r.x.code]; return `<tr class="${r.x.code === t.me ? 'mine' : ''}"><td>#${m.rank}</td><td>${tTeam(t, r.x.code)}${m.bids ? ` <span class="lbl">${m.bids} bid${m.bids === 1 ? '' : 's'}</span>` : ''}</td><td>${m.elo}</td><td>${r.x.w}–${r.x.l}</td>${r.out ? '<td>Out</td>' : tOddsTd(r.p)}</tr>`; }).join('')}</tbody></table>`
        : `<div class="empty">${src && !src.error ? 'None of the ranked teams are entered here.' : 'Ranked teams show here once the rankings load.'}</div>`}</div>
    <div class="tncardx"><div class="lbl">Teams that are out · ${out.length}</div>
      ${out.length ? `<p class="note">Even winning every round left can’t get them to the break.</p><div class="tnoutl">${out.map(r => `<span>${tTeam(t, r.x.code)} <span class="lbl">${r.x.w}–${r.x.l}</span></span>`).join('')}</div>` : '<div class="empty">Everyone can still break.</div>'}</div>
    ${tArgsHTML(t, st)}
    <div class="tncardx wide"><div class="lbl">Break odds · ${sim.left ? `${sim.left} prelim${sim.left === 1 ? '' : 's'} left` : sim.open.length ? 'last round out' : 'prelims done'}</div>
      <table class="tntab tnoddst"><thead><tr><th>#</th><th>Team</th><th>Record</th><th>Elo</th><th>Break</th><th>This round</th></tr></thead><tbody>
      ${alive.map(r => `<tr class="${r.x.code === t.me ? 'mine' : ''}"><td>${r.rank}</td><td>${tTeam(t, r.x.code)} <span class="lbl">${esc(r.x.school)}</span></td><td><b>${r.x.w}–${r.x.l}</b></td><td>${RT.ranked[r.x.code] ? RT.ranked[r.x.code].elo : '<span class="lbl">–</span>'}</td>${r.lock ? '<td class="tnodds"><b>In</b></td>' : tOddsTd(r.p)}<td>${r.here ? `${tPctTxt(r.here[0])} <span class="lbl">vs ${esc(r.here[1])}</span>` : ''}</td></tr>`).join('')}
      </tbody></table>
      <p class="note">Podium plays out the rest of the prelims ${sim.N.toLocaleString()} times: the round waiting on results with its real pairings, later rounds power-matched by record. Each round’s winner is drawn from the two teams’ Elo, moved 40 points for every win or loss here. Ties at the line go to speaks. No Claude is used.</p></div>
    </div>
    ${tTrendHTML(t, st)}
    <h3 class="tnh3">Team view</h3>
    ${tMatchHTML(t, st)}`;
}
// What the field reads, from the Scouting sheets' rows for the teams entered here (and their openCaselist 2NRs).
function tArgsHTML(t, st) {
  if (typeof scNegStats !== 'function') return '';
  const codes = new Set(st.map(x => tNorm(x.code))), seen = new Set(), rows = [];
  for (const s of S.scouts || []) for (const r of s.teams || []) { const k = tNorm(r.code); if (k && codes.has(k) && !seen.has(k) && !r.gone) { seen.add(k); rows.push(r); } }
  if (!rows.length) return `<div class="tncardx"><div class="lbl">Argument trends</div><div class="empty">Scout this field to see what it reads: Scouting → New scouting sheet fills in these teams.</div><button class="link" data-tn="toscout">Open Scouting</button></div>`;
  const neg = scNegStats(rows), aff = scAffStats(rows), nr = {};
  for (const r of rows) for (const [n, c] of (r.cl && r.cl.twoNR) || []) nr[n] = (nr[n] || 0) + c;
  const nrL = Object.entries(nr).sort((a, b) => b[1] - a[1]).slice(0, 5), ty = Object.entries(neg.types).sort((a, b) => b[1] - a[1]);
  const top = (gs, n) => gs.slice(0, n).map(g => tBar(esc(g.name), g.rows.length, rows.length, `${g.rows.length} team${g.rows.length === 1 ? '' : 's'}`)).join('');
  return `<div class="tncardx"><div class="lbl">Argument trends · ${rows.length} of ${st.length} teams scouted</div>
    ${neg.groups.length ? `<div class="lbl">Neg positions</div>${top(neg.groups, 6)}` : ''}
    ${ty.length ? `<div class="lbl" style="margin-top:8px">Neg by kind</div>${ty.map(([k, v]) => tBar(esc(k), v, neg.total, tpct(v, neg.total))).join('')}` : ''}
    ${aff.groups.length ? `<div class="lbl" style="margin-top:8px">Affs</div>${top(aff.groups, 6)}` : ''}
    ${nrL.length ? `<div class="lbl" style="margin-top:8px">2NRs on openCaselist</div>${nrL.map(([n, c]) => tBar(esc(n), c, nrL[0][1], c + '×')).join('')}` : ''}
    <button class="link" data-tn="toscout">Open Scouting</button></div>`;
}

// Season: your team in every tournament: record by side, judge and opponent, speaks, and the positions on your flows.
function tSeasonHTML() {
  const rows = [];
  for (const t of tourns()) {
    if (!t.me) continue;
    for (const r of t.rounds || []) for (const p of r.pairs) if ((p.aff === t.me || p.neg === t.me) && p.win) {
      const aff = p.aff === t.me, won = (p.win === 'A') === aff, fl = tFlowFor(t, r, p);
      rows.push({ t: t.name, r: r.name, elim: r.elim, side: aff ? 'Aff' : 'Neg', opp: aff ? p.neg : p.aff, oschool: tschool(t, aff ? p.neg : p.aff), judge: p.judge, won, spk: +(p.spk || {})[aff ? 'aff' : 'neg'] || 0,
        pos: fl ? (fl.sheets || []).filter(s => s.side !== fl.side && !/^case$/i.test(s.name || '')).map(s => s.name).filter(Boolean) : [] });
    }
    // elims decided on the bracket page
    const hasElimRounds = (t.rounds || []).some(r => r.elim && r.pairs.some(p => p.win && (p.aff === t.me || p.neg === t.me)));
    const b = !hasElimRounds && t.bracket && Object.keys(t.bracket.wins || {}).length ? tBracket(t, tStandings(t)) : null;
    if (b) for (const r of b.rounds) for (const m of r.ms) if (m.win && m.a && m.c && (m.a === t.me || m.c === t.me)) {
      const opp = m.a === t.me ? m.c : m.a;
      rows.push({ t: t.name, r: r.name, elim: true, side: 'Elim', opp, oschool: tschool(t, opp), judge: '', won: m.win === t.me, spk: 0, pos: [] });
    }
  }
  if (!rows.length) return '<div class="empty">Set your team’s code in each tournament (Details) and enter results; your season shows up here.</div>';
  const rec = xs => { const w = xs.filter(x => x.won).length; return [w, xs.length - w]; };
  const group = (key, min = 1) => { const g = {}; for (const x of rows) for (const k of [].concat(key(x))) if (k) (g[k] = g[k] || []).push(x); return Object.entries(g).filter(([, v]) => v.length >= min).sort((a, b) => b[1].length - a[1].length); };
  const tbl = (title, g, note) => `<div class="tncardx"><div class="lbl">${title}</div>${note ? `<p class="note">${note}</p>` : ''}${g.length ? `<table class="tntab"><tbody>${g.slice(0, 12).map(([k, v]) => { const [w, l] = rec(v); return `<tr><td>${esc(k)}</td><td><b>${w}–${l}</b></td><td>${tpct(w, w + l)}</td></tr>`; }).join('')}</tbody></table>` : '<div class="empty">Not enough rounds yet.</div>'}</div>`;
  const [w, l] = rec(rows), byT = group(x => x.t), spk = byT.map(([k, v]) => [k, v.filter(x => x.spk && !x.elim).reduce((a, x) => a + x.spk, 0) / (v.filter(x => x.spk && !x.elim).length || 1)]).filter(x => x[1] > 1).reverse();
  return `<div class="tnhead"><div class="tnstat me"><b>${w}–${l}</b><span>season · ${tpct(w, w + l)}</span></div>
      <div class="tnstat"><b>${rec(rows.filter(x => x.side === 'Aff')).join('–')}</b><span>aff</span></div>
      <div class="tnstat"><b>${rec(rows.filter(x => x.side === 'Neg')).join('–')}</b><span>neg</span></div>
      <div class="tnstat"><b>${rec(rows.filter(x => x.elim)).join('–')}</b><span>elims</span></div>
      <div class="tnstat"><b>${byT.length}</b><span>tournaments</span></div></div>
    <div class="tngrid">
      ${tbl('By tournament', byT)}
      ${tbl('Judges you’ve had more than once', group(x => x.judge, 2))}
      ${tbl('Schools you’ve debated', group(x => x.oschool))}
      ${tbl('Positions on your flows', group(x => x.pos), 'From the sheets on flows linked to your rounds (same tournament name and round).')}
      ${spk.length > 1 ? `<div class="tncardx"><div class="lbl">Average speaks by tournament</div>${(() => { const mn = Math.min(...spk.map(x => x[1])), mx = Math.max(...spk.map(x => x[1])); return spk.map(([k, v]) => tBar(esc(k), v - mn + 0.1, mx - mn + 0.1, Math.round(v * 10) / 10)).join(''); })()}</div>` : ''}
    </div>`;
}

/* --- editing --- */
function tEdit(t) {
  const isNew = !t, d = t || { name: '', date: today(), me: (S.settings || {}).myTeam || '', breakSize: '' };
  openDrawer(`<div class="lbl">${isNew ? 'New tournament' : 'Tournament'}</div><h2>${isNew ? 'Add a tournament' : esc(d.name)}</h2>
    <form id="tnForm" autocomplete="off">
      <label><span class="lbl">Name</span><input name="name" value="${esc(d.name)}" placeholder="e.g. Glenbrooks" required></label>
      <div class="row2"><label><span class="lbl">First day</span><input type="date" name="date" value="${esc(d.date || '')}"></label><label><span class="lbl">Last day</span><input type="date" name="end" value="${esc(d.end || '')}"></label></div>
      <label><span class="lbl">How it’s held</span>${seg('tnmode', [['In person', 'In person'], ['Online', 'Online'], ['Hybrid', 'Hybrid'], ['', 'Not sure']], tMode(d))}</label>
      <label><span class="lbl">Your team’s code (as Tabroom writes it)</span><input name="me" value="${esc(d.me || '')}" placeholder="e.g. Lincoln HP"></label>
      <label><span class="lbl">Tabroom link (optional: pairings come in on their own)</span><input name="tab" value="${esc(d.tabroom ? 'https://www.tabroom.com/index/tourn/index.mhtml?tourn_id=' + d.tabroom.id : '')}" placeholder="Paste the tournament’s Tabroom link"></label>
      <div id="tnTabEv">${d.tabroom && d.tabroom.events ? tEventPick(d.tabroom.events, d.tabroom.event) : ''}</div>
      ${isNew ? '' : `<div><div class="lbl h">Alerts for every tournament</div>
        <label class="tnrem"><input type="checkbox" data-trrem ${tRemindOn() ? 'checked' : ''}> Remind me ${tRemindMin()} minutes before each round starts</label>
        ${typeof paSwitchesHTML === 'function' ? paSwitchesHTML() : ''}</div>`}
      <div class="actions"><button class="btn solid">${isNew ? 'Add' : 'Save'}</button>${isNew ? '' : '<button type="button" class="btn danger" data-tn="deltourn">Delete tournament</button>'}</div>
    </form>`, 'tourn');
  // a Tabroom link: fill in the name and pick the event
  $('#tnForm [name=tab]').addEventListener('change', async e => {
    const link = e.target.value.trim(); if (!link) return;
    $('#tnTabEv').innerHTML = '<p class="note">Looking it up on Tabroom…</p>';
    const r = await api('POST', './api/tabroom/rounds', { link }).catch(() => ({ error: 'Couldn’t reach Podium’s server.' }));
    if (r.error && !r.rounds) { $('#tnTabEv').innerHTML = `<p class="note">${esc(r.error)}</p>`; return; }
    const nm = $('#tnForm [name=name]'); if (!nm.value.trim() && r.name) nm.value = r.name;
    ui.tabLook = r; $('#tnTabEv').innerHTML = tEventPick(r.events, (t && t.tabroom && t.tabroom.event) || (r.events.includes('CX') ? 'CX' : r.events[0]));
  });
  $('#tnForm').onsubmit = e => {
    e.preventDefault(); const f = e.target, vals = { name: f.name.value.trim(), date: f.date.value, end: f.end.value && f.end.value >= f.date.value ? f.end.value : '', me: f.me.value.trim(), mode: segVal($('[data-seg=tnmode]', f)) || '' };
    if (!vals.name) return;
    const link = f.tab.value.trim(), tid = (link.match(/tourn_id=(\d+)/) || [])[1], ev = $('#tnEvent') && $('#tnEvent').value;
    if (!link) vals.tabroom = null;
    else if (tid) vals.tabroom = { ...((t && t.tabroom && t.tabroom.id === tid) ? t.tabroom : {}), id: tid, event: ev || (t && t.tabroom && t.tabroom.event) || '', events: (ui.tabLook && ui.tabLook.id === tid ? ui.tabLook.events : (t && t.tabroom && t.tabroom.events)) || [] };
    S.settings = S.settings || {}; if (vals.me) S.settings.myTeam = vals.me;
    if (isNew) { const nt = { id: uid(), teams: [], rounds: [], bracket: { wins: {} }, ...vals }; tourns().unshift(nt); tu.id = nt.id; tu.tab = 'rounds'; }
    else Object.assign(t, vals);
    save(); closeDrawer(); renderTourn();
    const nt = tcur(); if (nt && nt.tabroom && nt.tabroom.event) tSync(nt);
  };
}
function tPasteEntries(t) {
  openDrawer(`<div class="lbl">${esc(t.name)}</div><h2>Entries</h2>
    <p class="note">On Tabroom, open the event’s entries (Fields), select the table with its header row, copy and paste it here. Or type one team code per line.</p>
    <textarea id="tnEnt" rows="14" style="width:100%" placeholder="School&#9;Location&#9;Entry&#9;Code"></textarea>
    <div class="actions"><button class="btn solid" id="tnEntGo">Add these teams</button></div>
    <div class="lbl">${(t.teams || []).length} teams</div><div class="tnents">${(t.teams || []).map((e, i) => `<span class="chip">${esc(e.code)}<button class="link tnx" data-tnent="${i}" aria-label="Remove ${esc(e.code)}" title="Remove">×</button></span>`).join(' ')}</div>`, 'tourn');
  $('#drawer .tnents')?.addEventListener('click', e => {
    const b = e.target.closest('[data-tnent]'); if (!b) return; const x = t.teams[+b.dataset.tnent]; if (!x) return;
    closeDrawer(); undoable(`Removed ${x.code}`, ['tourns'], () => { t.teams = t.teams.filter(y => y !== x); if (t.me === x.code) t.me = ''; renderTourn(); tPasteEntries(t); });
  });
  $('#tnEntGo').onclick = () => {
    const add = tParseEntries($('#tnEnt').value); if (!add.length) return toast('No teams found in that');
    let n = 0; for (const e of add) { const x = t.teams.find(y => y.code === e.code); if (x) { if (e.school) x.school = e.school; } else { t.teams.push({ ...e, byHand: true }); n++; } }
    save(); closeDrawer(); renderTourn(); toast(`Added ${n} team${n === 1 ? '' : 's'}${add.length > n ? `, updated ${add.length - n}` : ''}`);
  };
}
function tPastePairings(t, manual) {
  const pre = (t.rounds || []).filter(r => !r.elim).length;
  openDrawer(`<div class="lbl">${esc(t.name)}</div><h2>${manual ? 'Add a round' : 'Paste pairings'}</h2>
    <div class="row2"><label><span class="lbl">Round</span><input id="tnRName" value="Round ${pre + 1}"></label>
      <label><span class="lbl">Kind</span>${seg('tnkind', [['pre', 'Prelim'], ['elim', 'Elim']], 'pre')}</label></div>
    ${manual ? '<p class="note">One debate per line: aff, then neg, with a tab or “vs” between them; add the judge after another tab if you like.</p>'
      : '<p class="note">On Tabroom, open the round’s pairings, select the table with its header row (Aff, Neg, Judge, Room), copy and paste it here.</p>'}
    <textarea id="tnPair" rows="14" style="width:100%" placeholder="${manual ? 'Lincoln HP vs Westwood AB' : 'Aff&#9;Neg&#9;Judge&#9;Room'}"></textarea>
    <div class="actions"><button class="btn solid" id="tnPairGo">Add the round</button></div>`, 'tourn');
  setTimeout(() => $('#tnPair').focus());
  $('#tnPairGo').onclick = () => {
    const pairs = tParsePairings($('#tnPair').value); if (!pairs.length && !manual) return toast('No pairings found. Include the header row (Aff, Neg, …).', 5000);
    const elim = segVal($('[data-seg=tnkind]')) === 'elim';
    t.rounds.push({ id: uid(), name: $('#tnRName').value.trim() || `Round ${pre + 1}`, elim, pairs });
    for (const p of pairs) for (const c of [p.aff, p.neg]) if (!t.teams.some(e => e.code === c)) t.teams.push({ code: c, school: '' });
    save(); closeDrawer(); tu.tab = 'rounds'; renderTourn(); toast(`${pairs.length} debate${pairs.length === 1 ? '' : 's'} added`);
  };
}
async function tAddPair(t, r) {
  const [aff, neg] = await pdAsk('Add a pairing', { ok: 'Add', fields: [['Aff team code', '', 'e.g. Lincoln HP'], ['Neg team code', '', 'e.g. Westwood AB']] }) || []; if (!aff) return;
  r.pairs.push({ id: uid(), aff, neg, judge: '', room: '', win: '', ballots: '', spk: {} });
  for (const c of [aff, neg]) if (!t.teams.some(e => e.code === c)) t.teams.push({ code: c, school: '' });
  save(); renderTourn();
}
const tEventPick = (evs, sel) => `<label><span class="lbl">Event on Tabroom</span><select id="tnEvent">${(evs || []).map(e => `<option ${e === sel ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></label>`;
// Pull every posted round of your event from Tabroom. Results you've entered stay; new debates and rounds come in.
async function tSync(t, quiet) {
  if (!t.tabroom || t.syncing) return;
  t.syncing = true; if (ui.view === 'tourn') tRepaint();
  try {
    const r = await api('POST', './api/tabroom/rounds', { link: t.tabroom.id });
    if (r.error) { if (!quiet) toast(r.error, 6000); return; }
    t.tabroom.events = r.events;
    const ev = t.tabroom.event || (r.events.includes('CX') ? 'CX' : r.events[0]); t.tabroom.event = ev;
    const mine = r.rounds.filter(x => x.event === ev);
    let added = 0, rounds = 0;
    for (const tr of mine) {
      const g = await api('POST', './api/tabroom/round', { tourn: t.tabroom.id, round: tr.id });
      if (g.error || !g.pairs || !g.pairs.length) continue;
      const name = tr.label.slice(ev.length).trim() || tr.label;
      let rd = t.rounds.find(x => x.tab === tr.id) || t.rounds.find(x => !x.tab && x.name.toLowerCase() === name.toLowerCase());
      if (!rd) { rd = { id: uid(), name, elim: g.elim || !/round\s*\d|^r\d/i.test(name), pairs: [] }; t.rounds.push(rd); rounds++; }
      rd.tab = tr.id; rd.flip = g.flip;
      if (g.start && !rd.atHand) { const at = tAtFrom(t, g.start); if (at) rd.at = at; } // "Rounds Start Sat 12:45 PM": for round reminders (remind.js)
      for (const p of g.pairs) {
        const have = rd.pairs.find(x => (x.aff === p.aff && x.neg === p.neg) || (g.flip && x.aff === p.neg && x.neg === p.aff));
        if (have) { if (p.judge) have.judge = p.judge; if (p.room) have.room = p.room; continue; }
        rd.pairs.push({ id: uid(), aff: p.aff, neg: p.neg, judge: p.judge, room: p.room, win: '', ballots: '', spk: {} }); added++;
        for (const c of [p.aff, p.neg]) if (!t.teams.some(e => e.code === c)) t.teams.push({ code: c, school: '' });
      }
    }
    // Signed in: schools for every entry, then winners and ballots for rounds still missing them.
    let filled = 0;
    if (r.signedIn) {
      ui.tabAuth = { ...(ui.tabAuth || {}), signedIn: true };
      const eid = (r.eventIds || {})[ev];
      if (eid && Date.now() - (t.tabroom.entAt || 0) > 6 * 3600000) {
        const en = await api('POST', './api/tabroom/entries', { tourn: t.tabroom.id, event: eid });
        if (en.expired) tabExpired();
        else if (en.entries) {
          for (const e of en.entries) { const have = t.teams.find(x => x.code === e.code); if (have) { if (e.school) have.school = e.school; } else t.teams.push({ code: e.code, school: e.school }); }
          t.tabroom.entAt = Date.now();
        }
      }
      let asked = 0;
      for (const rd of t.rounds.filter(x => x.tab && x.pairs.some(p => !p.win))) {
        if (asked++ >= 8 || !ui.tabAuth.signedIn) break;
        const rs = await api('POST', './api/tabroom/results', { tourn: t.tabroom.id, round: rd.tab });
        if (rs.expired) { tabExpired(); break; }
        for (const x of rs.results || []) {
          const p = rd.pairs.find(q => (q.aff === x.aff && q.neg === x.neg) || (q.aff === x.neg && q.neg === x.aff)); if (!p || p.win) continue;
          const swap = p.aff !== x.aff;
          p.win = swap ? (x.win === 'A' ? 'N' : 'A') : x.win; if (x.ballots) p.ballots = x.ballots;
          if (x.spk) p.spk = swap ? { aff: x.spk.neg, neg: x.spk.aff } : { aff: x.spk.aff, neg: x.spk.neg };
          p.fromTab = true; filled++;
        }
      }
    }
    else if (!quiet && eidHint(r, ev) && !t.teams.some(e => e.school)) toast('Sign in to Tabroom (next to Sync) to fill in every entry for ' + ev, 6000);
    // Tabroom's order: prelims, then elims
    const order = mine.map(x => x.id); t.rounds.sort((a, b) => (a.tab ? order.indexOf(a.tab) : 999) - (b.tab ? order.indexOf(b.tab) : 999));
    t.tabroom.at = Date.now(); save();
    if (!quiet || added || filled) toast(added || rounds || filled ? `From Tabroom: ${[rounds ? rounds + ' new round' + (rounds === 1 ? '' : 's') : '', added ? added + ' new debate' + (added === 1 ? '' : 's') : '', filled ? filled + ' result' + (filled === 1 ? '' : 's') : ''].filter(Boolean).join(', ')}` : 'Up to date with Tabroom', 4000);
  } catch { if (!quiet) toast('Couldn’t reach Tabroom'); }
  finally { t.syncing = false; if (ui.view === 'tourn') tRepaint(); }
}
const eidHint = (r, ev) => !!(r.eventIds || {})[ev];
// Switching your event: rounds and entries pulled for the old one go (anything you typed stays), then the new event syncs in.
function tSetEvent(t, ev) {
  if (!t.tabroom || ev === t.tabroom.event) return;
  t.tabroom.event = ev; t.tabroom.entAt = 0; t.tabroom.at = 0;
  t.rounds = (t.rounds || []).filter(rd => !rd.tab || rd.pairs.some(p => p.win && !p.fromTab));
  const used = new Set(t.rounds.flatMap(rd => rd.pairs.flatMap(p => [p.aff, p.neg])).concat(t.me || []));
  t.teams = (t.teams || []).filter(e => used.has(e.code) || e.byHand);
  save(); tSync(t);
}
// While a linked tournament is open, check Tabroom for new pairings every 5 minutes.
setInterval(() => { const t = ui.view === 'tourn' && tcur(); if (t && t.tabroom && t.tabroom.event && !document.hidden && Date.now() - (t.tabroom.at || 0) > 5 * 60000) tSync(t, true); }, 30000);

/* --- Online or in person: a small icon by the name --- */
function tMode(t) { if (!t) return ''; if (t.mode) return t.mode; const x = t.tabroom && typeof upFind === 'function' && UP.data ? upFind(t.tabroom.id) : null; return x ? x.mode || '' : ''; }
function modeIc(mode) {
  const k = mode === 'Online' ? 'online' : mode === 'In person' ? 'inperson' : mode === 'Hybrid' ? 'hybrid' : '';
  return k ? `<span class="tnmode ${k}" title="${esc(mode)}" aria-label="${esc(mode)}">${ic(k)}</span>` : '';
}
/* --- Before the tournament: a short checklist, due dates counted back from the first day --- */
const T_PREP = [['Register on Tabroom', 21], ['Judges set', 14], ['Travel and hotel booked', 10], ['Files and blocks ready', 2], ['Pack: laptop, charger, flow paper, timer', 1]];
const tAddDays = (d, n) => { const x = parseYmd(d); x.setDate(x.getDate() + n); return ymd(x); };
function tPrep(t) {
  if (!t.prep && t.date && (t.end || t.date) >= today()) { t.prep = T_PREP.map(([text, n]) => ({ id: uid(), text, due: tAddDays(t.date, -n), done: false })); setTimeout(save); }
  return t.prep || [];
}
function tPrepHTML(t) {
  const ps = tPrep(t); if (!ps.length && !(t.date && t.date >= today())) return '';
  if ((t.end || t.date) < today()) return '';
  const done = ps.filter(p => p.done).length, td = today();
  return `<details class="tnprep" ${done < ps.length ? 'open' : ''}><summary class="lbl h">Before the tournament · ${done}/${ps.length} done</summary>
    ${ps.map(p => `<div class="tnpi ${p.done ? 'done' : ''} ${!p.done && p.due && p.due < td ? 'late' : ''}" data-tpi="${p.id}">
      <input type="checkbox" data-tpd ${p.done ? 'checked' : ''} aria-label="Done">
      <input class="tnpt" data-tpt value="${esc(p.text)}" aria-label="What to do" spellcheck="false">
      <input type="date" class="tnpdue" data-tpdue value="${esc(p.due || '')}" aria-label="Due">
      <button class="link tnx" data-tn="preprm" aria-label="Remove">×</button></div>`).join('')}
    <button class="link" data-tn="prepadd">+ Add a step</button>
    <p class="note">Steps show on Calendar on their due dates. Your partner sees them with Team sync.</p></details>`;
}
// Tournament day: while it's on, your next round comes first, with a button to start its flow.
const tLive = t => t && t.date && t.date <= today() && today() <= (t.end || t.date);
function tNext4Me(t) {
  if (!t.me) return null;
  let last = null;
  for (const r of t.rounds || []) { const p = r.pairs.find(x => x.aff === t.me || x.neg === t.me); if (p) last = { r, p }; }
  if (!last) return null;
  const { r, p } = last, side = p.aff === t.me ? 'A' : 'N', opp = side === 'A' ? p.neg : p.aff;
  return { r, p, side, opp, done: !!p.win, won: p.win ? p.win === side : null };
}
function tDayHTML(t, home) {
  if (!tLive(t)) return '';
  const nx = tNext4Me(t), n = Math.round((parseYmd(today()) - parseYmd(t.date)) / 86400000) + 1, days = t.end ? Math.round((parseYmd(t.end) - parseYmd(t.date)) / 86400000) + 1 : 1;
  const head = `<div class="lbl">${home ? esc(t.name) + ' · ' : ''}Tournament day${days > 1 ? ` · day ${n} of ${days}` : ''}</div>`;
  if (!t.me) return `<div class="tnday">${head}<p>Add your team code in <button class="link" data-tn="edit" data-tid="${t.id}">Details</button> to see your next round here.</p></div>`;
  if (!nx) return `<div class="tnday">${head}<p>No pairing for <b>${esc(t.me)}</b> yet. ${t.tabroom ? 'It comes in from Tabroom once it’s posted.' : 'Paste the pairings when they’re out.'} <button class="link" data-dyopen="${t.id}">Day mode</button></p></div>`;
  const fl = tFlowFor(t, nx.r, nx.p), sn = typeof sideNames === 'function' ? sideNames({ format: (S.settings || {}).flowFormat || 'hs' }) : ['Aff', 'Neg'];
  return `<div class="tnday ${nx.done ? 'over' : ''}">${head}
    <div class="tndayrow"><span class="tndayr">${esc(nx.r.name)}</span><b class="${nx.side === 'A' ? 'aff' : 'neg'}">${esc(nx.side === 'A' ? sn[0] : sn[1])}</b> vs <b>${esc(nx.opp)}</b>
      <span class="lbl">${esc([tschool(t, nx.opp), nx.p.room ? 'Room ' + nx.p.room : '', nx.p.judge ? 'Judge ' + nx.p.judge : ''].filter(Boolean).join(' · '))}</span></div>
    ${nx.done ? `<p>${nx.won ? 'You won' : 'You lost'}${nx.p.ballots ? ' ' + esc(nx.p.ballots) : ''}. The next pairing shows here once it’s out.</p>` : ''}
    <div class="actions">${fl ? `<button class="btn ${nx.done ? '' : 'solid'}" data-tnflow="${fl.id}">Open the flow</button>` : nx.done ? '' : `<button class="btn solid" data-tn="dayflow" data-tid="${t.id}">Start the flow</button>`}${!nx.done && typeof rpGo === 'function' ? `<button class="btn" ${rpGo({ tourn: t.name, round: nx.r.name, side: nx.side === 'A' ? 'aff' : 'neg', opp: nx.opp, judge: nx.p.judge || '' })}>Prep sheet</button>` : ''}<button class="btn" data-dyopen="${t.id}" title="Next round, judge, opponent, timer and partner chat on one screen">Day mode</button></div></div>`;
}
function tDayFlow(t) {
  const nx = tNext4Me(t); if (!nx) return;
  go('flow'); openRoundForm(null, { tournament: t.name, round: String(nx.r.name).replace(/^round\s*/i, ''), opp: nx.opp, judge: nx.p.judge || '', side: nx.side, date: today() });
}

/* --- Upcoming: Tabroom's list of tournaments, to add the ones you're going to --- */
const UP = ui.up = ui.up || { data: null, key: null, loading: false, err: '', q: '', view: 'list', month: null };
const upKey = () => { const st = S.settings || {}; return (st.upState || '') + '|' + (st.upCircuit || ''); };
async function upLoad(force) {
  const k = upKey(); if (UP.loading || (!force && UP.key === k && UP.data && Date.now() - UP.data.at < 3600000)) return;
  UP.loading = true; UP.err = ''; upRepaint();
  const [st, ci] = k.split('|');
  const r = await api('GET', `./api/tabroom/upcoming?state=${encodeURIComponent(st)}&circuit=${encodeURIComponent(ci)}`).catch(() => ({ error: 'Couldn’t reach Podium’s server.' }));
  UP.loading = false;
  if (r.error) UP.err = r.error; else { UP.data = r; UP.key = k; if (r.states) UP.states = r.states; if (r.circuits) UP.circuits = r.circuits; }
  upRepaint();
}
function upRepaint() {
  if (ui.view === 'tourn' && tu.id === 'upcoming') { const b = $('#tnBody'); if (b) b.innerHTML = tUpHTML(); }
  if (ui.view === 'calendar' && typeof renderCalendar === 'function') renderCalendar();
}
// Tabroom's list changes as tournaments open, close and get added: check again every hour while Podium is open.
setInterval(() => { if (!document.hidden && UP.key && ((ui.view === 'tourn' && tu.id === 'upcoming') || (S.settings || {}).calTab)) upLoad(true); }, 3600000);
const upMine = id => tourns().find(t => t.tabroom && String(t.tabroom.id) === String(id));
const upFmt = (a, b) => { const o = { month: 'short', day: 'numeric' }, s = parseYmd(a).toLocaleDateString(undefined, o); return b && b !== a ? s + ' – ' + (a.slice(5, 7) === b.slice(5, 7) ? String(+b.slice(8)) : parseYmd(b).toLocaleDateString(undefined, o)) : s; };
function upList() {
  const q = (UP.q || '').toLowerCase(), td = today();
  return ((UP.data && UP.data.list) || []).filter(x => x.end >= td && (!q || (x.name + ' ' + x.city + ' ' + x.loc).toLowerCase().includes(q))).sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
}
function tUpHTML() {
  if (!UP.data && !UP.loading && !UP.err) setTimeout(() => upLoad(), 0);
  const st = S.settings || {}, list = upList();
  const opts = (arr, cur, none) => `<option value="">${none}</option>` + (arr || []).map(([v, n]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const row = x => { const m = upMine(x.id); return `<tr class="${m ? 'mine' : ''}">
      <td class="tnupd">${esc(upFmt(x.start, x.end))}</td>
      <td><b>${modeIc(x.mode)}${esc(x.name)}</b><div class="lbl">${esc([x.city, x.loc, x.mode].filter(Boolean).join(' · '))}</div></td>
      <td class="lbl">${esc(x.reg || '')}</td>
      <td class="tnupgo">${m ? `<button class="link" data-upopen="${m.id}">On your list ✓</button>` : `<button class="btn" data-upgo="${esc(x.id)}">I’m going</button>`}
        <a class="link tnuptab" href="https://www.tabroom.com/index/tourn/index.mhtml?tourn_id=${encodeURIComponent(x.id)}" target="_blank" rel="noopener">Tabroom ↗</a></td></tr>`; };
  return `<div class="tnup">
    <div class="row tnupbar">
      <label class="upsel"><span class="sr">State</span><select id="upState">${opts(UP.states, st.upState || '', 'Every state')}</select></label>
      <label class="upsel"><span class="sr">Circuit</span><select id="upCircuit">${opts(UP.circuits, st.upCircuit || '', 'Every circuit')}</select></label>
      <input id="upQ" placeholder="Search by name or city" value="${esc(UP.q || '')}" autocomplete="off">
      ${seg('upview', [['list', 'List'], ['month', 'Month']], UP.view)}
      <span class="grow"></span>
      <span class="lbl">${UP.loading ? 'Checking Tabroom…' : UP.data ? 'Tabroom ' + tAgo(UP.data.at) : ''}</span><button class="link" data-upref>Refresh</button>
    </div>
    <p class="note">Tournaments posted on Tabroom, soonest first. Press <b>I’m going</b> to add one to your tournaments: its pairings come in once they’re posted, and Calendar counts down the days. Show them on Calendar too with the switch there.</p>
    ${UP.err ? `<div class="empty">${esc(UP.err)}</div>` : ''}
    ${!UP.data && UP.loading ? '<div class="empty">Getting the list from Tabroom…</div>' : ''}
    ${UP.data ? (UP.view === 'month' ? upMonthHTML(list) : list.length ? `<table class="tntable tnuptable"><colgroup><col class="c1"><col><col class="c3"><col class="c4"></colgroup><thead><tr><th>Dates</th><th>Tournament</th><th>Registration</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>` : '<div class="empty">No upcoming tournaments match.</div>') : ''}
  </div>`;
}
function upMonthHTML(list) {
  const m = UP.month || (UP.month = (() => { const d = new Date(); d.setDate(1); return d; })());
  const start = new Date(m); start.setDate(1 - m.getDay());
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i); const day = ymd(d);
    const on = list.filter(x => x.start <= day && day <= x.end);
    cells += `<div class="upcell ${d.getMonth() !== m.getMonth() ? 'out' : ''} ${day === today() ? 'today' : ''}"><div class="dn">${d.getDate()}</div>${on.slice(0, 5).map(x => `<div class="it tnu ${upMine(x.id) ? 'mine' : ''}" data-upinfo="${esc(x.id)}" title="${esc(x.name + ' · ' + [x.city, x.loc, x.mode].filter(Boolean).join(', '))}">${modeIc(x.mode)}${esc(x.name)}</div>`).join('')}${on.length > 5 ? `<div class="more">+${on.length - 5} more</div>` : ''}</div>`;
  }
  return `<div class="row tnupmon"><button class="btn" data-upm="-1" aria-label="Previous month">‹</button><b>${m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b><button class="btn" data-upm="1" aria-label="Next month">›</button></div>
    <div class="calhead"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div><div class="upgrid">${cells}</div>`;
}
const upFind = id => ((UP.data && UP.data.list) || []).find(x => String(x.id) === String(id));
function upGoing(x) {
  const have = upMine(x.id); if (have) return have;
  const nt = { id: uid(), name: x.name, mode: x.mode || '', date: x.start, end: x.end !== x.start ? x.end : '', where: [x.city, x.loc].filter(Boolean).join(', '), me: (S.settings || {}).myTeam || '', teams: [], rounds: [], bracket: { wins: {} }, tabroom: { id: String(x.id), event: '', events: [] } };
  tourns().push(nt); tourns().sort((a, b) => (b.date || '').localeCompare(a.date || '')); save();
  const c = upCountText(nt); toast(`${x.name} is on your list${c ? ': ' + c : ''}.`, 5000); return nt;
}
function upInfo(x) {
  const m = upMine(x.id);
  openDrawer(`<div class="lbl">Tabroom tournament</div><h2>${esc(x.name)}</h2>
    <p>${esc(upFmt(x.start, x.end))}${x.start.slice(0, 4) !== String(new Date().getFullYear()) ? ', ' + x.start.slice(0, 4) : ''}</p>
    <p class="note">${esc([x.city, x.loc, x.mode].filter(Boolean).join(' · '))}${x.reg ? '<br>Registration: ' + esc(x.reg) : ''}</p>
    <div class="actions">${m ? `<button class="btn solid" data-upopen="${m.id}">Open it in Tournaments</button>` : `<button class="btn solid" data-upgo="${esc(x.id)}">I’m going</button>`}
      <a class="btn" href="https://www.tabroom.com/index/tourn/index.mhtml?tourn_id=${encodeURIComponent(x.id)}" target="_blank" rel="noopener">Open on Tabroom</a></div>`, 'upinfo');
  drawer.onclick = e => {
    const g = e.target.closest('[data-upgo]'); if (g) { upGoing(x); closeDrawer(); upRepaint(); return; }
    const o = e.target.closest('[data-upopen]'); if (o) { closeDrawer(); tu.id = o.dataset.upopen; go('tourn'); }
  };
}
// "Glenbrooks in 12 days" (and "today", "day 2 of 3")
function upDays(t) { const td = parseYmd(today()); return Math.round((parseYmd(t.date) - td) / 86400000); }
function upCountText(t) {
  const n = upDays(t), last = t.end || t.date;
  if (n > 1) return `${n} days to go`; if (n === 1) return 'tomorrow'; if (n === 0) return 'starts today';
  if (today() <= last) return `day ${1 - n} of ${Math.round((parseYmd(last) - parseYmd(t.date)) / 86400000) + 1}`;
  return '';
}
const upAhead = () => tourns().filter(t => t.date && (t.end || t.date) >= today()).sort((a, b) => a.date.localeCompare(b.date));

function tabExpired() { if (ui.tabAuth && ui.tabAuth.signedIn) toast('Your Tabroom sign-in ran out. Sign in again to keep getting results.', 7000); ui.tabAuth = { signedIn: false }; }
// Sign in to Tabroom: the password goes straight to Tabroom; Podium keeps only the session on this computer.
async function openTabLogin(t) {
  const s = ui.tabAuth = await api('GET', './api/tabroom/status').catch(() => ui.tabAuth || { signedIn: false });
  if (s.signedIn) {
    openDrawer(`<div class="lbl">Tabroom</div><h2>Signed in to Tabroom</h2>
      <p>${esc(s.name || s.user || 'Your account')}${s.at ? ` · since ${esc(new Date(s.at).toLocaleDateString())}` : ''}</p>
      <p class="note">Linked tournaments get winners, ballots, speaks (when Tabroom shows them) and every entry’s school. Podium only reads pages and checks every 5 minutes while Tournaments is open.</p>
      <div class="actions"><button class="btn solid" data-tl="sync">Sync now</button><button class="btn" data-tl="out">Sign out of Tabroom</button></div>`, 'tablogin');
  } else {
    openDrawer(`<div class="lbl">Tabroom</div><h2>Sign in to Tabroom</h2>
      <p class="note">Optional. Pairings already come in without it. Signing in adds results (winners, ballots, speaks) and schools.</p>
      <form id="tlForm" autocomplete="on">
        <label><span class="lbl">Tabroom email</span><input name="user" type="email" autocomplete="username" required></label>
        <label><span class="lbl">Password</span><input name="pass" type="password" autocomplete="current-password" required></label>
        <div class="actions"><button class="btn solid">Sign in</button></div>
        <p id="tlMsg" class="note" role="status"></p>
      </form>
      <details class="note"><summary>What Podium does with this</summary>
        <ul><li>Your password goes straight to tabroom.com and is never saved.</li>
        <li>Podium keeps only Tabroom’s sign-in session, in a file on this computer only you can read. Team sync never sends it.</li>
        <li>Podium only reads pages: it never changes anything on Tabroom. It checks your linked tournaments every 5 minutes while Tournaments is open.</li>
        <li>Sign out here any time to delete the session. Tabroom can change its pages, so a result may still need a click.</li></ul></details>`, 'tablogin');
    const fm = $('#tlForm');
    fm.addEventListener('submit', async e => {
      e.preventDefault(); const b = fm.querySelector('button'); b.disabled = true; $('#tlMsg').textContent = 'Signing in…';
      const r = await api('POST', './api/tabroom/signin', { user: fm.user.value, pass: fm.pass.value }).catch(() => ({ error: 'Couldn’t reach Podium’s server.' }));
      fm.pass.value = ''; b.disabled = false;
      if (r.error) { $('#tlMsg').textContent = r.error; return; }
      ui.tabAuth = r; closeDrawer(); toast('Signed in to Tabroom'); tRepaint();
      if (t && t.tabroom) { t.tabroom.entAt = 0; tSync(t); }
    });
    fm.user.focus();
  }
  drawer.onclick = async e => {
    const a = e.target.closest('[data-tl]')?.dataset.tl; if (!a) return;
    if (a === 'sync') { closeDrawer(); if (t) tSync(t); }
    if (a === 'out') { ui.tabAuth = await api('POST', './api/tabroom/signout').catch(() => ({ signedIn: false })); closeDrawer(); toast('Signed out of Tabroom'); tRepaint(); }
  };
}

// One place to delete tournaments and flows.
function openManage(which) {
  const ts = tourns(), fs = typeof flows === 'function' ? flows() : (S.flows || []);
  const row = (kind, id, name, sub) => `<label class="mgrow"><input type="checkbox" data-mg="${kind}:${id}"><span><b>${esc(name)}</b><span class="lbl">${esc(sub)}</span></span><button type="button" class="link del" data-mgdel="${kind}:${id}">Delete</button></label>`;
  openDrawer(`<div class="lbl">Manage</div><h2>Delete tournaments and flows</h2>
    <p class="note">Tick the ones to delete, or press Delete on one. Flows saved to Dropbox stay there.</p>
    <div class="mgsec ${which === 'flows' ? 'second' : ''}"><div class="lbl h">Tournaments (${ts.length}) <button class="link" data-mgall="t">select all</button></div>
      ${ts.map(t => row('t', t.id, t.name, [t.date, (t.rounds || []).length + ' rounds', t.me].filter(Boolean).join(' · '))).join('') || '<p class="note">None.</p>'}</div>
    <div class="mgsec"><div class="lbl h">Flows (${fs.length}) <button class="link" data-mgall="f">select all</button></div>
      ${fs.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created || 0) - (a.created || 0)).map(f => row('f', f.id, typeof flowTitle === 'function' ? flowTitle(f) : f.tournament || 'Round', [f.date, f.side === 'N' ? 'Neg' : 'Aff', f.share ? 'shared' : ''].filter(Boolean).join(' · '))).join('') || '<p class="note">None.</p>'}</div>
    <div class="actions"><button class="btn danger" data-mgdo>Delete selected</button></div>`, 'manage');
  const del = async keys => {
    if (!keys.length) return toast('Tick what to delete first');
    const nt = keys.filter(k => k[0] === 't').length, nf = keys.length - nt;
    const ids = new Set(keys.map(k => k.slice(2)));
    const shared = (S.flows || []).filter(f => ids.has(f.id) && f.share).length;
    if (shared && !await pdAsk(`Delete ${shared === 1 ? 'a shared flow' : shared + ' shared flows'}?`, { body: 'Deleting stops sharing with your partner, and Undo won’t turn it back on.', ok: 'Delete', danger: true })) return;
    undoable(`Deleted ${[nt ? nt + ' tournament' + (nt === 1 ? '' : 's') : '', nf ? nf + ' flow' + (nf === 1 ? '' : 's') : ''].filter(Boolean).join(' and ')}`, ['tourns', 'flows'], () => {
    S.tourns = tourns().filter(t => !ids.has(t.id));
    if (nf) {
      for (const f of (S.flows || []).filter(f => ids.has(f.id) && f.share)) try { stopShare(f); } catch { }
      S.flows = (S.flows || []).filter(f => !ids.has(f.id));
      if (ids.has(ui.flowId)) { ui.flowId = null; ui.sheetId = null; }
    }
    if (ids.has(tu.id)) tu.id = '';
    save(); openManage(which);
    if (ui.view === 'tourn') renderTourn(); if (ui.view === 'flow' && typeof renderFlow === 'function') renderFlow();
    });
  };
  drawer.onclick = e => {
    const one = e.target.closest('[data-mgdel]'); if (one) { e.preventDefault(); return del([one.dataset.mgdel]); }
    const all = e.target.closest('[data-mgall]'); if (all) { const boxes = $$(`[data-mg^="${all.dataset.mgall}:"]`, drawer), on = !boxes.every(b => b.checked); boxes.forEach(b => b.checked = on); return; }
    if (e.target.closest('[data-mgdo]')) del($$('[data-mg]:checked', drawer).map(b => b.dataset.mg));
  };
}
const tKeep = () => ({ y: $('#v-tourn').scrollTop });
function tRepaint() { const k = tKeep(); renderTourn(); $('#v-tourn').scrollTop = k.y; }

document.addEventListener('click', e => {
  if (ui.view !== 'tourn' && !e.target.closest('#drawer')) return;
  const o = e.target.closest('[data-tnopen]'); if (o) { tu.id = o.dataset.tnopen; return renderTourn(); }
  const ug = e.target.closest('[data-upgo]'); if (ug) { const x = upFind(ug.dataset.upgo); if (x) { upGoing(x); renderTourn(); } return; }
  const uo = e.target.closest('[data-upopen]'); if (uo) { tu.id = uo.dataset.upopen; return renderTourn(); }
  const ui_ = e.target.closest('[data-upinfo]'); if (ui_) { const x = upFind(ui_.dataset.upinfo); if (x) upInfo(x); return; }
  if (e.target.closest('[data-upref]')) return upLoad(true);
  const um = e.target.closest('[data-upm]'); if (um) { const d = new Date(UP.month); d.setMonth(d.getMonth() + +um.dataset.upm); UP.month = d; return upRepaint(); }
  const uv = e.target.closest('[data-seg=upview] button'); if (uv) { UP.view = uv.dataset.v; return upRepaint(); }
  const sb = e.target.closest('[data-seg="tntab"] button'); if (sb) { tu.tab = sb.dataset.v; return tRepaint(); }
  const fl = e.target.closest('[data-tnflow]'); if (fl) { ui.flowId = fl.dataset.tnflow; ui.sheetId = null; return go('flow'); }
  const t = tcur();
  const w = e.target.closest('[data-tw]');
  if (w && t) { const r = t.rounds.find(x => x.id === w.closest('[data-tr]').dataset.tr), p = r.pairs.find(x => x.id === w.closest('[data-tp]').dataset.tp); p.win = p.win === w.dataset.tw ? '' : w.dataset.tw; save(); return tRepaint(); }
  const bt = e.target.closest('[data-tb]');
  if (bt && t) { const b = t.bracket; b.wins[bt.dataset.tb] = b.wins[bt.dataset.tb] === bt.dataset.tc ? undefined : bt.dataset.tc; if (!b.wins[bt.dataset.tb]) delete b.wins[bt.dataset.tb];
    // a changed result clears the later rounds it fed
    const [r0] = bt.dataset.tb.split('-').map(Number); for (const k of Object.keys(b.wins)) { const [rr, ii] = k.split('-').map(Number); if (rr > r0 && !tBracket(t, tStandings(t)).rounds[rr].ms[ii].win) delete b.wins[k]; }
    save(); return tRepaint(); }
  const a = e.target.closest('[data-tn]'); if (!a) return;
  const act = a.dataset.tn;
  if (act === 'new') return tEdit();
  if (act === 'manage') return openManage('tourns');
  if (act === 'toscout') return go('scout');
  if (act === 'topmore') { tu.tab = 'stats'; return renderTourn(); }
  if (act === 'showarch') { tu.showArch = !tu.showArch; return renderTourn(); }
  if (act === 'archpast') { const today = ymd(new Date()), old = tourns().filter(x => !x.archived && (x.end || x.date) && (x.end || x.date) < today);
    return undoable(`Moved ${old.length} tournament${old.length === 1 ? '' : 's'} to Past`, ['tourns'], () => { old.forEach(x => { x.archived = true; }); if (old.some(x => x.id === tu.id)) tu.id = ''; renderTourn(); }); }
  if (a.dataset.tid) { const x = tourns().find(y => y.id === a.dataset.tid); if (x && act === 'dayflow') return tDayFlow(x); if (x && act === 'edit') { tu.id = x.id; return tEdit(x); } }
  if (!t) return;
  if (act === 'prepadd') { tPrep(t); (t.prep = t.prep || []).push({ id: uid(), text: '', due: t.date ? tAddDays(t.date, -1) : '', done: false }); save(); tRepaint(); const ins = $$('.tnpt'); if (ins.length) ins[ins.length - 1].focus(); return; }
  if (act === 'preprm') { const id = a.closest('[data-tpi]').dataset.tpi; return undoable('Removed the step', ['tourns'], () => { t.prep = t.prep.filter(p => p.id !== id); tRepaint(); }); }
  if (act === 'edit') return tEdit(t);
  if (act === 'archive') { t.archived = !t.archived; save(); toast(t.archived ? `Moved ${t.name} to Past. Show it again with “Past” at the end of the list.` : `${t.name} is back in the list`); if (t.archived && !tu.showArch) tu.id = ''; return renderTourn(); }
  if (act === 'tabsync') return tSync(t);
  if (act === 'tablogin') return openTabLogin(t);
  if (act === 'deltourn') return undoable(`Deleted ${t.name}`, ['tourns'], () => { S.tourns = tourns().filter(x => x !== t); tu.id = ''; closeDrawer(); renderTourn(); });
  if (act === 'entries') return tPasteEntries(t);
  if (act === 'paste') return tPastePairings(t, false);
  if (act === 'addround') return tPastePairings(t, true);
  if (act === 'reseed') return undoable('Cleared the elim results', ['tourns'], () => { t.bracket = { wins: {} }; tRepaint(); });
  const rEl = a.closest('[data-tr]'), r = rEl && t.rounds.find(x => x.id === rEl.dataset.tr); if (!r) return;
  if (act === 'addpair') return tAddPair(t, r);
  if (act === 'rmround') return undoable(`Deleted ${r.name}`, ['tourns'], () => { t.rounds = t.rounds.filter(x => x !== r); tRepaint(); });
  if (act === 'rmpair') { r.pairs = r.pairs.filter(p => p.id !== a.closest('[data-tp]').dataset.tp); save(); return tRepaint(); }
});
// No events yet: ask Tabroom for them as soon as you open the menu.
document.addEventListener('focusin', e => { const t = e.target.id === 'tnEvPick' && tcur(); if (t && !(t.tabroom.events || []).length) tSync(t, true); });
document.addEventListener('change', e => {
  if (ui.view !== 'tourn') return; const t = tcur();
  if (e.target.id === 'tnBreak' && t) { t.breakSize = e.target.value; t.bracket = { wins: {} }; save(); return tRepaint(); }
  if (e.target.id === 'tnWho') { tu.who = e.target.value; return tRepaint(); }
  if (e.target.id === 'tnEvPick' && t) return e.target.value && tSetEvent(t, e.target.value);
  if (e.target.id === 'tnPrelims' && t) { t.prelims = Math.max(1, Math.min(12, +e.target.value || 0)) || ''; save(); return tRepaint(); }
  if (e.target.id === 'tnFmt' && t) { t.xggFmt = e.target.value; save(); return tRepaint(); }
  const pi = e.target.closest && e.target.closest('[data-tpi]');
  if (pi && t) {
    const p = (t.prep || []).find(x => x.id === pi.dataset.tpi); if (!p) return;
    if (e.target.matches('[data-tpd]')) { p.done = e.target.checked; save(); return tRepaint(); }
    if (e.target.matches('[data-tpt]')) { p.text = e.target.value.trim(); return save(); }
    if (e.target.matches('[data-tpdue]')) { p.due = e.target.value; save(); return tRepaint(); }
  }
  if (e.target.id === 'upState' || e.target.id === 'upCircuit') { S.settings = S.settings || {}; S.settings[e.target.id] = e.target.value; save(); return upLoad(); }
  const f = e.target.dataset && e.target.dataset.tf; if (!f || !t) return;
  const r = t.rounds.find(x => x.id === e.target.closest('[data-tr]').dataset.tr), p = r.pairs.find(x => x.id === e.target.closest('[data-tp]').dataset.tp);
  if (f === 'ballots') p.ballots = e.target.value.trim();
  if (f === 'sa' || f === 'sn') { p.spk = p.spk || {}; p.spk[f === 'sa' ? 'aff' : 'neg'] = e.target.value.trim(); }
  save();
});
document.addEventListener('input', e => {
  if (e.target.id !== 'upQ') return; UP.q = e.target.value;
  const at = e.target.selectionStart; upRepaint(); const q = $('#upQ'); if (q) { q.focus(); q.setSelectionRange(at, at); }
});
RENDERERS.tourn = renderTourn;
