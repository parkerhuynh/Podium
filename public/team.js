/* ================= Team sync: share more than flows with your partner =================
   One team code keeps your debate tasks, file checklists, research maps, tournaments, judge prefs and RFDs the same on your
   computer and your partner's. It uses the same encrypted relay as shared flows (see share.js): the relay only
   sees scrambled bytes. Each change carries who made it, so you can see who checked off what. */
const TEAM_COLS = [
  // key, name, the list, which items, fields that stay on this computer, a name for an item
  { k: 'tasks', name: 'Debate tasks', get: () => S.tasks, set: a => S.tasks = a, keep: t => t.cat === 'debate', local: ['gcalId', 'gcalCal', 'gUpdated', 'dirty'], label: t => t.title || 'a task', group: 'tasks', what: (n, o) => n.done && !o.done ? `finished ${n.title}` : '' },
  { k: 'fileLists', name: 'File checklists', get: () => S.fileLists || (S.fileLists = []), set: a => S.fileLists = a, keep: () => true, local: ['shut'], label: l => l.name, group: 'files',
    what: (n, o) => { const was = new Map((o.parts || []).map(p => [p.id, p])), on = (n.parts || []).filter(p => p.done && !(was.get(p.id) || {}).done), off = (n.parts || []).filter(p => !p.done && (was.get(p.id) || {}).done), add = (n.parts || []).filter(p => !was.has(p.id));
      return on.length ? `checked off ${on.map(p => p.text).join(', ')} in ${n.name}` : off.length ? `unchecked ${off.map(p => p.text).join(', ')} in ${n.name}` : add.length ? `added ${add.map(p => p.text).join(', ')} to ${n.name}` : ''; } },
  { k: 'boards', name: 'Research maps', get: () => S.boards, set: a => S.boards = a, keep: () => true, local: [], label: b => b.name || 'a map', group: 'maps' },
  { k: 'nodes', name: 'Research map boxes', get: () => S.nodes, set: a => S.nodes = a, keep: () => true, local: ['fresh'], label: n => n.title || 'a box', group: 'maps' },
  { k: 'edges', name: 'Research map links', get: () => S.edges, set: a => S.edges = a, keep: () => true, local: [], label: () => 'a link', group: 'maps', quiet: true },
  { k: 'tourns', name: 'Tournaments', get: () => S.tourns || (S.tourns = []), set: a => S.tourns = a, keep: () => true, local: [], label: t => t.name, group: 'tourns',
    what: (n, o) => { const w = x => (x.rounds || []).flatMap(r => r.pairs).filter(p => p.win).length; return w(n) > w(o) ? `entered ${w(n) - w(o)} result${w(n) - w(o) === 1 ? '' : 's'} at ${n.name}` : (n.rounds || []).length > (o.rounds || []).length ? `added ${n.rounds[n.rounds.length - 1].name} at ${n.name}` : ''; } },
  { k: 'prefSheets', name: 'Pref sheets', get: () => S.prefSheets || (S.prefSheets = []), set: a => S.prefSheets = a, keep: () => true, local: [], label: s => s.name || 'a pref sheet', group: 'prefs' },
  { k: 'rfds', name: 'RFDs', get: () => S.rfds || (S.rfds = []), set: a => S.rfds = a, keep: () => true, local: [], label: r => [r.tourn, r.round].filter(Boolean).join(' ') || 'an RFD', group: 'rfds', logName: 'RFDs',
    what: (n, o) => n.result && n.result !== o.result ? `marked ${[n.tourn, n.round].filter(Boolean).join(' ') || 'a round'} as a ${n.result === 'W' ? 'win' : 'loss'}` : (n.rfd || '') !== (o.rfd || '') ? `edited the RFD for ${[n.tourn, n.round].filter(Boolean).join(' ') || 'a round'}` : '' },
  // Recordings are too big for the relay: only what a shared recording is goes through it. The file itself goes in a
  // folder you both share in Dropbox, Google Drive or OneDrive (see "team folder" in recorder.js).
  { k: 'teamRecs', name: 'Shared recordings', get: () => S.teamRecs || (S.teamRecs = []), set: a => S.teamRecs = a, keep: () => true, local: [], label: r => r.title || 'a recording', group: 'recs' },
  { k: 'judges', name: 'Judge notes', get: () => S.judges || (S.judges = []), set: a => S.judges = a, keep: () => true, local: [], label: p => `${p.first || ''} ${p.last || ''}`.trim() || 'a judge', group: 'prefs' },
];
const TEAM_GROUPS = [['tasks', 'Debate tasks'], ['files', 'File checklists'], ['maps', 'Research maps'], ['tourns', 'Tournaments'], ['prefs', 'Judge prefs'], ['rfds', 'RFDs'], ['recs', 'Shared recordings']];
const TM = { code: '', shadow: null, pend: false, last: 0 };
const teamCode = () => shareNorm((S.settings || {}).teamCode || '');
const teamKey = () => 'team:' + teamCode();
const teamOn = g => { const o = (S.settings || {}).teamSync || {}; return o[g] !== false; };
const teamCols = () => TEAM_COLS.filter(c => teamOn(c.group));
// What counts as a change: everything but who made it and when, and what stays on this computer.
const TM_META = new Set(['by', 'byAt', 'u']);
function tmClean(c, it) { const o = {}; for (const [k, v] of Object.entries(it)) if (!c.local.includes(k)) o[k] = v; return o; }
function tmSig(c, it) { return tmHash(JSON.stringify(it, (k, v) => TM_META.has(k) || c.local.includes(k) ? undefined : v)); }
function tmHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); }
function tmLoadShadow() {
  try { const o = JSON.parse(localStorage.getItem('podium-team-shadow') || 'null'); if (o && o.code === teamCode()) return o.cols; } catch { }
  // first time with this code: what's here now is the starting point, not a change of yours
  const cols = {}; for (const c of TEAM_COLS) { cols[c.k] = {}; for (const it of c.get()) if (c.keep(it)) cols[c.k][it.id] = tmSig(c, it); } return cols;
}
function tmSaveShadow() { try { localStorage.setItem('podium-team-shadow', JSON.stringify({ code: teamCode(), cols: TM.shadow })); } catch { } }
// Who changed which part of a list (a checklist's parts, a tournament's rounds and debates).
function tmStamp(nw, old, who, at) {
  for (const [k, v] of Object.entries(nw)) {
    if (!Array.isArray(v) || !v.length || typeof v[0] !== 'object' || !v[0] || !('id' in v[0])) continue;
    const prev = new Map(((old && old[k]) || []).map(x => [x.id, x]));
    for (const x of v) { const p = prev.get(x.id); const strip = o => JSON.stringify(o, (kk, vv) => TM_META.has(kk) ? undefined : vv); if (!p || strip(p) !== strip(x)) { x.by = who; x.byAt = at; tmStamp(x, p, who, at); } }
  }
}
const tmPrev = {}; // the last version of each item we saw, so tmStamp can tell what changed inside it
function tmLog(who, what) { S.teamLog = S.teamLog || []; S.teamLog.unshift({ at: Date.now(), who, what }); S.teamLog.length = Math.min(S.teamLog.length, 80); }

function teamStart() {
  const code = teamCode(); if (!code) return;
  if (TM.code !== code) { TM.code = code; TM.shadow = tmLoadShadow(); for (const c of TEAM_COLS) for (const it of c.get()) tmPrev[c.k + it.id] = JSON.parse(JSON.stringify(it)); }
  shareWatch(teamKey());
}
function teamStop() {
  const k = teamKey(); shareSend(k, { t: 'bye' }); SH.codes.delete(k);
  S.settings.teamCode = ''; TM.code = ''; TM.shadow = null; save(); try { localStorage.removeItem('podium-team-shadow'); } catch { } paintTeam();
}
// Every second: send what changed here. Offline, a change is still stamped with when you made it (and a delete with
// when you deleted), so once you're back your partner's newer edits still beat your older ones, and the other way round.
setInterval(() => {
  if (teamCode() && TM.code !== teamCode()) teamStart();
  if (!TM.code) return;
  const online = SH.up && SH.codes.has(teamKey()), me = shareName(), now = Date.now(); let any = false, stamped = false;
  S.teamDel = S.teamDel || {}; TM.st = TM.st || {};
  for (const c of teamCols()) {
    const sh = TM.shadow[c.k] = TM.shadow[c.k] || {}, seen = new Set(), send = [], td = S.teamDel[c.k] = S.teamDel[c.k] || {};
    for (const it of c.get()) {
      if (!c.keep(it)) continue; seen.add(it.id);
      const sig = tmSig(c, it); if (sh[it.id] === sig) continue;
      if (TM.st[c.k + it.id] !== sig) { tmStamp(it, tmPrev[c.k + it.id], me, now); it.by = me; it.byAt = now; it.u = now; TM.st[c.k + it.id] = sig; stamped = true; }
      if (!online) continue;
      sh[it.id] = sig; tmPrev[c.k + it.id] = JSON.parse(JSON.stringify(it)); send.push(tmClean(c, it));
    }
    const gone = Object.keys(sh).filter(id => !seen.has(id));
    if (!online) { for (const id of gone) if (!td[id]) { td[id] = now; stamped = true; } continue; }
    if (send.length) { shareSend(teamKey(), { t: 'tm', col: c.k, items: send }); any = true; }
    if (gone.length) { const ids = {}; for (const id of gone) { ids[id] = td[id] || now; delete sh[id]; td[id] = ids[id]; } shareSend(teamKey(), { t: 'tdel', col: c.k, ids }); any = true; }
  }
  if (any) tmSaveShadow();
  if (any || stamped) save();
}, 1000);

// From your partner.
function tmMerge(col, items, from) {
  const c = TEAM_COLS.find(x => x.k === col); if (!c || !teamOn(c.group) || !Array.isArray(items)) return 0;
  const list = c.get(), dels = (S.teamDel || {})[col] || {}, sh = TM.shadow[col] = TM.shadow[col] || {};
  let n = 0;
  for (const it of items) {
    if (!it || !it.id || (dels[it.id] && dels[it.id] >= (it.u || 0))) continue;
    const i = list.findIndex(x => x.id === it.id), mine = i >= 0 ? list[i] : null;
    if (mine && (mine.u || 0) >= (it.u || 0)) continue;
    const next = { ...it }; if (mine) for (const k of c.local) if (k in mine) next[k] = mine[k];
    if (mine) list[i] = next; else list.push(next);
    sh[it.id] = tmSig(c, next); tmPrev[col + it.id] = JSON.parse(JSON.stringify(next)); n++;
    if (!c.quiet && from) tmLog(it.by || from, (mine && c.what && c.what(next, mine)) || `${mine ? 'changed' : 'added'} ${c.label(next)} (${c.logName || c.name.toLowerCase()})`);
  }
  return n;
}
function tmDel(col, ids, from) {
  const c = TEAM_COLS.find(x => x.k === col); if (!c || !teamOn(c.group)) return 0;
  S.teamDel = S.teamDel || {}; const td = S.teamDel[col] = S.teamDel[col] || {}, sh = TM.shadow[col] = TM.shadow[col] || {};
  let n = 0;
  for (const [id, at] of Object.entries(ids || {})) {
    td[id] = Math.max(td[id] || 0, at); delete sh[id];
    const it = c.get().find(x => x.id === id);
    if (it && (it.u || 0) <= at) { c.set(c.get().filter(x => x !== it)); n++; if (!c.quiet) tmLog(from, `removed ${c.label(it)} (${c.logName || c.name.toLowerCase()})`); }
  }
  return n;
}
function teamMsg(m) {
  const who = m.n || 'Partner';
  if (m.t === 'hello') { // they just came online: give them everything
    const cols = {}; for (const c of teamCols()) cols[c.k] = c.get().filter(c.keep).map(it => tmClean(c, it));
    shareSend(teamKey(), { t: 'tfull', cols, dels: S.teamDel || {} });
    if (!TM.seen || !TM.seen[m.c]) toast(`${who} is on your team sync`);
    (TM.seen = TM.seen || {})[m.c] = 1;
    return;
  }
  let n = 0;
  if (m.t === 'tm') n = tmMerge(m.col, m.items, who);
  if (m.t === 'tdel') n = tmDel(m.col, m.ids, who);
  if (m.t === 'tfull') { for (const [col, ids] of Object.entries(m.dels || {})) n += tmDel(col, ids, ''); for (const [col, items] of Object.entries(m.cols || {})) n += tmMerge(col, items, ''); }
  if (n) {
    tmSaveShadow(); save(); teamRepaint();
    // say so, at most every 20 seconds, so a burst of changes is one message
    if (m.t !== 'tfull' && Date.now() - (TM.told || 0) > 20000) { TM.told = Date.now(); toast(`${who} sent ${n === 1 ? 'a change' : n + ' changes'} · synced`); }
  }
}
// Redraw what changed, but not under your cursor while you type.
function teamRepaint() {
  const a = document.activeElement, typing = a && a.closest && a.closest('.view.on') && a.matches('input,textarea,select,[contenteditable]');
  if (typing) { TM.pend = true; return; }
  TM.pend = false;
  if (ui.view === 'tasks') renderTasks(); else if (ui.view === 'map') renderMap(); else if (ui.view === 'tourn') renderTourn();
  else if (ui.view === 'rfds' && typeof renderRfds === 'function') renderRfds();
  else if (ui.view === 'scout' && typeof renderScout === 'function') renderScout();
  else if (ui.view === 'drills' && typeof recTeamRepaint === 'function') recTeamRepaint();
  paintTeam();
}
document.addEventListener('focusout', () => setTimeout(() => { if (TM.pend) teamRepaint(); }, 50));

// "by Alex" next to something your partner changed last.
function teamWho(x, verb = 'by') { return x && x.by && teamCode() && x.by !== shareName() ? `<span class="who" title="${esc(verb + ' ' + x.by)}${x.byAt ? ', ' + new Date(x.byAt).toLocaleString() : ''}">${esc(verb)} ${esc(x.by)}</span>` : ''; }

/* ---------- the Team drawer and the badge in the sidebar ---------- */
function paintTeam() {
  const el = $('#teamBox'); if (!el) return;
  const code = teamCode(), peers = code ? Object.values(SH.peers[teamKey()] || {}) : [];
  el.innerHTML = code ? `<button class="link" data-team="open">${SH.up ? (peers.length ? '● With ' + esc([...new Set(peers.map(p => p.name))].join(', ')) : '○ Team sync: waiting') : '○ Team sync: connecting'}</button>`
    : '<button class="link" data-team="open">Team sync</button>';
  const st = $('#teamStatus'); if (st) st.textContent = !code ? '' : !SH.up ? 'Connecting…' : peers.length ? 'With ' + [...new Set(peers.map(p => p.name))].join(', ') : 'Waiting for your partner (they need Podium open)';
}
function openTeam() {
  const st = S.settings, code = teamCode();
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
  openDrawer(`<div class="lbl">Partner</div><h2>Team sync</h2>
    <p class="note">Keep your debate tasks, file checklists, research maps, tournaments, judge prefs, RFDs and shared recordings the same on your computer and your partner’s (or your coach’s). Changes go through an encrypted relay; anyone with the code can read and edit what you share, so only give it to your partner. (Flows are shared one round at a time from the Flow page.)</p>
    <label><span class="lbl">Your name (your partner sees it next to what you change)</span><input id="tmName" value="${esc(st.shareName || '')}" placeholder="Partner"></label>
    ${code ? `<div class="sharecode" aria-label="Team code">${esc(shareFmt(code))}</div><p class="note" id="teamStatus" aria-live="polite"></p>
      <div class="actions"><button class="btn solid" data-team="copy">Copy code</button><button class="btn" data-team="stop">Stop syncing</button></div>`
    : `<div class="actions"><button class="btn solid" data-team="make">Make a team code</button></div>
      <div class="lbl h">Or join your partner’s</div>
      <label><span class="lbl">Their code</span><input id="tmCode" placeholder="ABCDE-12345" autocomplete="off" spellcheck="false" style="text-transform:uppercase"></label>
      <div class="actions"><button class="btn" data-team="join">Join</button></div>`}
    <div class="lbl h">What to sync</div>
    <div class="pfchecks">${TEAM_GROUPS.map(([g, n]) => `<label class="tmopt"><input type="checkbox" data-tmg="${g}" ${teamOn(g) ? 'checked' : ''}> ${n}</label>`).join('')}</div>
    <div class="lbl h">What your partner did</div>
    <div class="tmlog">${(S.teamLog || []).slice(0, 40).map(l => `<div><b>${esc(l.who)}</b> ${esc(l.what)} <span class="lbl">${ago(l.at)}</span></div>`).join('') || '<p class="note">Nothing yet.</p>'}</div>`, 'team');
  $('#tmName').addEventListener('change', e => { st.shareName = e.target.value.trim(); save(); });
  const ci = $('#tmCode'); if (ci) ci.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-team=join]').click(); } });
  drawer.onclick = async e => {
    const g = e.target.closest('[data-tmg]');
    if (g) { st.teamSync = st.teamSync || {}; st.teamSync[g.dataset.tmg] = g.checked; save(); if (g.checked && TM.code) shareSend(teamKey(), { t: 'hello' }); return; }
    const a = e.target.closest('[data-team]'); if (!a) return;
    const v = a.dataset.team;
    if (v === 'make') { st.teamCode = newShareCode(); save(); teamStart(); openTeam(); }
    if (v === 'join') { const c = shareNorm($('#tmCode').value); if (c.length !== 10) return toast('A team code has 10 letters and numbers'); st.teamCode = c; save(); teamStart(); openTeam(); toast('Joined. Your partner’s things arrive when they have Podium open'); }
    if (v === 'copy') navigator.clipboard.writeText(shareFmt(code)).then(() => toast('Code copied'), () => toast(shareFmt(code)));
    if (v === 'stop') { if (await pdAsk('Stop syncing with your partner?', { body: 'What you have stays on this computer.', ok: 'Stop syncing', danger: true })) { teamStop(); openTeam(); } }
  };
  paintTeam();
}
document.addEventListener('click', e => { const a = e.target.closest('#teamBox [data-team="open"]'); if (a) openTeam(); });
// share.js hands team messages here (see onShareMsg), and the badge follows the connection.
setInterval(() => paintTeam(), 5000);
setTimeout(() => paintTeam(), 1500);
