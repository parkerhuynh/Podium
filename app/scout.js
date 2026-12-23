/* ---------------- Scouting: what the teams going to a tournament have read, side by side ---------------- */
// One sheet per tournament, laid out like a team's scouting spreadsheet: a Neg tab (new positions, where they were read)
// and an Aff tab (up to three affs, their advantages, where they were read), who scouted each team and whether it's done.
// Teams come from the tournament's Tabroom entries for one event, from a tournament in Tournaments, or a paste; the rest
// you type in. Stats count new positions and affs, repeats and teams reading the same thing. Import and export Excel,
// CSV and Google Sheets. Plain code in the app: no AI, no account.
VIEWS.push('scout');
ICONS.scout = '<circle cx="7" cy="15" r="4"/><circle cx="17" cy="15" r="4"/><path d="M5 11 7 4h3l1 8M19 11l-2-7h-3l-1 8M11 14h2"/>';
const scu = ui.scout = ui.scout || { id: '', side: 'aff', q: '', show: 'all', who: '', tab: 'sheets' };
const scouts = () => (S.scouts = S.scouts || []);
const scCur = () => scouts().find(s => s.id === scu.id);
const SC_NEG = [['school', 'Institution'], ['entry', 'Entry'], ['code', 'Code'], ['npos', 'New positions', 'wide'], ['nat', 'Read at'], ['nwho', 'Names']];
const SC_AFF = [['school', 'Institution'], ['entry', 'Entry'], ['code', 'Code'], ...[1, 2, 3].flatMap(i => [['a' + i, 'Aff #' + i, 'mid'], ['a' + i + 'adv', 'Advantages', 'mid'], ['a' + i + 'at', 'Read at']]), ['awho', 'Names']];
const scCols = side => side === 'aff' ? SC_AFF : SC_NEG;
const scDoneKey = side => side === 'aff' ? 'adone' : 'ndone';
const scRow = (o = {}) => ({ id: uid(), school: '', entry: '', code: '', npos: '', nat: '', nwho: '', ndone: false, a1: '', a1adv: '', a1at: '', a2: '', a2adv: '', a2at: '', a3: '', a3adv: '', a3at: '', awho: '', adone: false, ...o });

/* --- reading positions, affs and advantages out of what people type --- */
// "Cast K, Fact Worship DA, Inshallah CP (with a 1, 2 and 3)" → three items: commas inside brackets don't split.
function scSplit(text) {
  const out = []; let cur = '', depth = 0;
  for (const c of String(text || '')) {
    if (c === '(' || c === '[') depth++; else if ((c === ')' || c === ']') && depth) depth--;
    if (!depth && /[,;\n•]/.test(c)) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map(x => x.replace(/^\s*(and|\+|&)\s+/i, '').trim()).filter(x => x && !scNone(x));
}
// "N/A", "none", "no opencaselist", "Nothing for neg", "No New Off", "N/A (No docs/disclo)": nothing to count
const scNone = x => /^(n\/?a\b.*|none\b.*|nothing\b.*|no\b.*|nil|-+|\?+|tbd|unknown|idk|same\b.*)$/i.test(x.trim()) || /\b(no (files|docs|disclo\w*|rounds|new)|opencaselist|disclosure)\b/i.test(x);
const SC_TYPES = [['T', 'Topicality'], ['Theory', 'Theory'], ['CP', 'Counterplan'], ['K', 'Kritik'], ['DA', 'Disad'], ['Turn', 'Impact turn'], ['NC', 'NC / framework'], ['Other', 'Other']];
function scType(pos) {
  const p = ' ' + String(pos).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  if (/^ t /.test(p) || / topicality | t (lambertson|subsets|its|should|substantial)/.test(p) || /\(t\)/i.test(pos) || /^\s*t-/i.test(pos)) return 'T';
  if (/ (a?spec|ospec|theory|condo|vagueness|vague|disclosure theory) /.test(p)) return 'Theory';
  if (/ (cp|cps|counterplan|counterplans|pic|pics|pik|piks) /.test(p)) return 'CP';
  if (/ (k|ks|kritik|kritiks|critique) /.test(p)) return 'K';
  if (/ (da|das|disad|disads|disadvantage) /.test(p)) return 'DA';
  if (/ (turn|turns|spark|wipeout|dedev|good) /.test(p)) return 'Turn';
  if (/ (nc|framework|fw) /.test(p)) return 'NC';
  return 'Other';
}
const SC_STOP = new Set(['the', 'a', 'an', 'of', 'and', 'to', 'in', 'on', 'for', 'new', 'w', 'with', 'v', 'vs']);
const SC_SAME = { disad: 'da', disads: 'da', disadvantage: 'da', das: 'da', counterplan: 'cp', cps: 'cp', kritik: 'k', critique: 'k', ks: 'k', pik: 'pic', piks: 'pic', pics: 'pic', advantage: 'adv', advantages: 'adv' };
// the words that make a name: lower case, no brackets, "disad" = "DA", no little words
const scToks = x => String(x || '').toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(w => SC_SAME[w] || w).filter(w => w && !SC_STOP.has(w));
const scKey = x => scToks(x).join(' ');
function scClose(a, b) { // two names that share most of their words ("Medicare Part E CP" and "Medicare E CP")
  const A = new Set(a), B = new Set(b); if (!A.size || !B.size) return false;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n) >= 0.6;
}
// Put the same (or nearly the same) names together. items: [{ name, row }] → [{ name, names: Set, rows: [row], n }]
function scGroup(items, sameType) {
  const groups = [];
  for (const it of items) {
    const w = scToks(it.name), k = w.join(' '); if (!k) continue;
    const t = sameType ? scType(it.name) : '';
    let g = groups.find(g => g.key === k) || groups.find(g => g.type === t && scClose(g.words, w));
    if (!g) groups.push(g = { key: k, words: w, type: t, name: it.name, names: new Set(), rows: [], uses: 0 });
    g.names.add(it.name); g.uses++; if (!g.rows.includes(it.row)) g.rows.push(it.row);
  }
  return groups.sort((a, b) => b.rows.length - a.rows.length || b.uses - a.uses || a.name.localeCompare(b.name));
}
const scAffs = r => [1, 2, 3].map(i => ({ i, name: String(r['a' + i] || '').trim(), adv: scSplit(r['a' + i + 'adv']), at: r['a' + i + 'at'] || '' })).filter(a => a.name && !scNone(a.name));

/* --- the numbers --- */
function scNegStats(rows) {
  const items = rows.flatMap(r => scSplit(r.npos).map(name => ({ name, row: r })));
  const groups = scGroup(items, true), shared = groups.filter(g => g.rows.length > 1);
  const types = {}; for (const it of items) { const t = scType(it.name); types[t] = (types[t] || 0) + 1; }
  return { total: items.length, unique: groups.length, repeated: shared.length, repeatTeams: new Set(shared.flatMap(g => g.rows)).size,
    teamsWith: new Set(items.map(i => i.row)).size, types, groups, shared };
}
function scAffStats(rows) {
  const affs = rows.flatMap(r => scAffs(r).map(a => ({ ...a, row: r })));
  const groups = scGroup(affs.map(a => ({ name: a.name, row: a.row })), false);
  const advs = affs.flatMap(a => a.adv.map(name => ({ name, row: a.row })));
  const advGroups = scGroup(advs, false);
  const counts = {}; for (const a of affs) { const k = a.adv.length >= 4 ? '4+' : String(a.adv.length); counts[k] = (counts[k] || 0) + 1; }
  const withAdv = affs.filter(a => a.adv.length);
  return { total: affs.length, unique: groups.length, teamsWith: new Set(affs.map(a => a.row)).size, advTotal: advs.length,
    advAvg: withAdv.length ? Math.round(10 * withAdv.reduce((n, a) => n + a.adv.length, 0) / withAdv.length) / 10 : 0,
    counts, groups, shared: groups.filter(g => g.rows.length > 1), advGroups, advShared: advGroups.filter(g => g.rows.length > 1), affs };
}

/* --- drawing it --- */
function renderScout() {
  const v = $('#v-scout'), list = scouts();
  if (scu.tab === 'teams') return renderScoutTeams(v);
  if (scu.id && !scCur()) scu.id = '';
  if (!scu.id && list.length) scu.id = list[0].id;
  const s = scCur();
  v.innerHTML = `<header class="vh"><div><div class="lbl">What the teams going to a tournament have read</div><h1>Scouting</h1></div>
      <div class="row">${scTabSeg()}${s ? `<button class="btn" data-sc="import">Import</button><button class="btn" data-sc="export">Export</button>` : ''}<button class="btn solid" data-sc="new">New scouting sheet</button></div></header>
    ${list.length ? `<div class="tnlist" role="tablist">${list.map(x => `<button class="chip ${x.id === scu.id ? 'on' : ''}" data-scopen="${x.id}">${esc(x.name || 'Untitled')}</button>`).join('')}</div>` : ''}
    <div id="scBody">${s ? scBodyHTML(s) : `<div class="emptyx"><b>No scouting sheets yet.</b><span>Start one for a tournament: Podium fills in the teams from its Tabroom entries, or from Tournaments, and you fill in what they’ve read.</span>
      <div class="actions"><button class="btn solid" data-sc="new">New scouting sheet</button><button class="btn" data-sc="import">Import a spreadsheet</button></div></div>`}</div>`;
}
function scShown(s) {
  const q = scu.q.trim().toLowerCase(), dk = scDoneKey(scu.side), wk = scu.side === 'aff' ? 'awho' : 'nwho';
  return s.teams.filter(r => (scu.show === 'all' || scu.show === 'stats' || (scu.show === 'done') === !!r[dk]) && (!scu.who || String(r[wk] || '').toLowerCase().split(/\s*[,&/]\s*|\s+and\s+/).includes(scu.who.toLowerCase()))
    && (!q || scCols(scu.side).some(([k]) => String(r[k] || '').toLowerCase().includes(q))));
}
function scBodyHTML(s) {
  const dk = scDoneKey(scu.side), wk = scu.side === 'aff' ? 'awho' : 'nwho', n = s.teams.length;
  const done = s.teams.filter(r => r[dk]).length, stats = scu.show === 'stats', all = stats && scu.overall;
  const whos = [...new Set(s.teams.flatMap(r => String(r[wk] || '').split(/\s*[,&/]\s*|\s+and\s+/)).map(x => x.trim()).filter(Boolean))].sort();
  const signed = ui.tabAuth && ui.tabAuth.signedIn;
  return `<div class="tnhead">
      <div class="tnstat"><b>${n}</b><span>teams</span></div>
      ${all ? '' : `<div class="tnstat"><b>${done}/${n}</b><span>${scu.side} done</span></div>`}
      <span class="grow"></span>
      ${s.tabroom ? `<span class="lbl">${s.syncing ? 'Getting entries from Tabroom…' : s.tabroom.at ? 'Tabroom ' + tAgo(s.tabroom.at) : ''}</span><button class="btn" data-sc="sync" ${s.syncing ? 'disabled' : ''}>Sync entries</button>
        <button class="link" data-sc="tablogin">${signed ? 'Tabroom: signed in' : 'Sign in to Tabroom'}</button>` : ''}
    </div>
    <div class="scbar">${seg('scside', [['aff', 'Aff'], ['neg', 'Neg'], ...(stats ? [['all', 'Overall']] : [])], all ? 'all' : scu.side)}
      <input id="scQ" class="fsq" type="search" placeholder="Find a team, position or aff" value="${esc(scu.q)}" aria-label="Find in this sheet" autocomplete="off">
      ${seg('scshow', [['all', 'All'], ['todo', 'To do'], ['done', 'Done'], ['stats', 'Stats']], scu.show)}
      ${whos.length && !all ? `<select id="scWho" aria-label="Who scouted"><option value="">Everyone</option>${whos.map(w => `<option ${w === scu.who ? 'selected' : ''}>${esc(w)}</option>`).join('')}</select>` : ''}
      <span class="grow"></span><button class="btn" data-sc="paste">Paste entries</button><button class="btn" data-sc="edit">Details</button><button class="btn" data-scw="all" ${scClBusy ? 'disabled' : ''} title="Find each team on openCaselist by school and code, put what they read in empty cells, and show their ${scu.side === 'aff' ? 'affs' : 'common 2NRs'}">${scClBusy ? esc(scClBusy) : 'Fill from openCaselist'}</button><button class="btn" data-sc="add">+ Team</button></div>
    ${!stats ? scTableHTML(s) : all ? scAllStatsHTML(s) : scu.side === 'aff' ? scAffStatsHTML(s) : scNegStatsHTML(s)}`;
}
// How many aff columns a sheet shows: 1 to start, more once you add them or a team has a 2nd/3rd aff typed in.
const scAffN = s => Math.max(s.affN || 1, ...s.teams.map(r => [3, 2].find(i => ['', 'adv', 'at'].some(k => String(r['a' + i + k] || '').trim())) || 1));
function scTableHTML(s) {
  const n = scAffN(s), cols = scCols(scu.side).filter(([k]) => !(/^a[23]/.test(k) && +k[1] > n)), dk = scDoneKey(scu.side), rows = scShown(s);
  if (!s.teams.length) return `<div class="emptyx"><b>No teams yet.</b><span>${s.tabroom ? 'Press Sync entries to get them from Tabroom, or paste them.' : 'Paste the entries from Tabroom, link the tournament in Details, or add teams one at a time.'}</span>
    <div class="actions"><button class="btn solid" data-sc="paste">Paste entries</button><button class="btn" data-sc="add">+ Team</button></div></div>`;
  return `<p class="note">Click a cell to type in it, or a team code for its profile (double-click to edit it). Separate positions, affs and advantages with commas so the stats can count them. Enter goes down a row.</p>
    <div class="scwrap"><table class="tntab sctab ${scu.side}"><thead><tr>${cols.map(([k, l, w]) => `<th class="${w || ''}">${l}${k === 'a' + n + 'at' && scu.side === 'aff' ? `${n > 1 ? ` <button class="link tnx" data-sc="affrm" title="Remove Aff #${n} (and what’s typed in it)" aria-label="Remove Aff #${n}">×</button>` : ''}${n < 3 ? ` <button class="link scaffadd" data-sc="affadd" title="Add Aff #${n + 1} columns">+ Aff</button>` : ''}` : ''}</th>`).join('')}<th class="mid sccl" title="What the team disclosed on openCaselist (rounds)">${scu.side === 'aff' ? 'Affs on openCaselist' : 'Common 2NRs'}</th><th>Done?</th><th></th></tr></thead><tbody>
    ${rows.map(r => `<tr data-scr="${r.id}" class="${r[dk] ? 'done' : ''} ${r.gone ? 'gone' : ''}">${cols.map(([k, l, w]) => k === 'code' && r.code ? `<td class="sccode" data-scf="code" aria-label="${esc(l)}" title="Team profile · double-click to edit"><button class="link sctprof" data-sc="prof">${esc(r.code)}</button></td>`
        : `<td class="${w || ''} ${k === 'school' ? 'sch' : ''}" contenteditable="plaintext-only" spellcheck="false" data-scf="${k}" aria-label="${esc(l)}">${k === 'school' && r.school ? `<span class="chip scsch">${esc(r.school)}</span>` : esc(r[k] || '')}</td>`).join('')}
      ${scClTd(r)}
      <td><button class="scdone ${r[dk] ? 'on' : ''}" data-sc="done" aria-pressed="${!!r[dk]}" title="Mark ${esc(r.code || 'this team')} ${r[dk] ? 'not done' : 'done'}">${r[dk] ? 'Yes' : 'No'}</button>${r.gone ? '<span class="lbl" title="Not in Tabroom’s entries any more">dropped</span>' : ''}</td>
      <td><button class="link tnx" data-sc="rm" aria-label="Remove ${esc(r.code || 'team')}">×</button></td></tr>`).join('')}
    </tbody></table></div>${rows.length ? '' : '<div class="empty">Nothing matches.</div>'}`;
}
const scTeams = g => g.rows.map(r => `<span class="tnteam" data-scr="${r.id}">${r.code ? `<button class="link sctprof" data-sc="prof" title="Team profile">${esc(r.code)}</button>` : esc(r.school || '?')}</span>`).join(' ');
const scHov = g => `<span class="schov" tabindex="0">${g.rows.length} teams<span class="schovl" role="tooltip">${scTeams(g)}</span></span>`;
const scNames = g => [...g.names].filter(n => n !== g.name).slice(0, 4).map(esc).join(' · ');
function scNegStatsHTML(s) {
  const st = scNegStats(scShown(s)), tmax = Math.max(1, ...Object.values(st.types));
  return `<div class="tnhead scstats">
      <div class="tnstat"><b>${st.total}</b><span>new positions read</span></div>
      <div class="tnstat"><b>${st.unique}</b><span>different positions</span></div>
      <div class="tnstat"><b>${st.repeated}</b><span>read by 2+ teams</span></div>
      <div class="tnstat"><b>${st.teamsWith}</b><span>teams with new positions</span></div></div>
    <div class="tngrid">
      <div class="tncardx"><div class="lbl">What type of position</div>${st.total ? SC_TYPES.filter(([k]) => st.types[k]).map(([k, l]) => tBar(l, st.types[k], tmax)).join('') : '<p class="note">Nothing typed yet.</p>'}</div>
      <div class="tncardx"><div class="lbl">Teams reading the same new position</div>${st.shared.length ? st.shared.slice(0, 40).map(g => `<div class="scgrp"><b>${esc(g.name)}</b> <span class="chip">${g.type}</span> ${scHov(g)}${g.names.size > 1 ? `<div class="note">Also written: ${scNames(g)}</div>` : ''}</div>`).join('') : '<p class="note">No two teams have the same new position yet.</p>'}</div>
      <div class="tncardx wide"><div class="lbl">Every new position (${st.unique})</div>${st.groups.length ? `<table class="tntab"><thead><tr><th>Position</th><th>Type</th><th>Teams</th><th>Who</th></tr></thead><tbody>
        ${st.groups.map(g => `<tr><td>${esc(g.name)}</td><td>${g.type}</td><td>${g.rows.length}</td><td>${scTeams(g)}</td></tr>`).join('')}</tbody></table>` : '<p class="note">Nothing typed yet.</p>'}</div>
    </div>${scu.q || scu.who ? '<p class="note">These count only the teams your search and filters show.</p>' : ''}`;
}
function scAffStatsHTML(s) {
  const st = scAffStats(scShown(s)), cmax = Math.max(1, ...Object.values(st.counts));
  return `<div class="tnhead scstats">
      <div class="tnstat"><b>${st.total}</b><span>new affs total</span></div>
      <div class="tnstat"><b>${st.unique}</b><span>different affs</span></div>
      <div class="tnstat"><b>${st.advTotal}</b><span>advantages</span></div>
      <div class="tnstat"><b>${st.advAvg || '–'}</b><span>advantages per aff</span></div>
      <div class="tnstat"><b>${st.teamsWith}</b><span>teams with a new aff</span></div></div>
    <div class="tngrid">
      <div class="tncardx"><div class="lbl">How many advantages each aff has</div>${st.total ? ['0', '1', '2', '3', '4+'].filter(k => st.counts[k]).map(k => tBar(k === '0' ? 'none listed' : k === '1' ? '1 advantage' : k + ' advantages', st.counts[k], cmax)).join('') : '<p class="note">Nothing typed yet.</p>'}</div>
      <div class="tncardx"><div class="lbl">Similar affs (2+ teams)</div>${st.shared.length ? st.shared.slice(0, 30).map(g => `<div class="scgrp"><b>${esc(g.name)}</b> ${scHov(g)}${g.names.size > 1 ? `<div class="note">Also written: ${scNames(g)}</div>` : ''}</div>`).join('') : '<p class="note">No two teams have the same aff yet.</p>'}</div>
      <div class="tncardx"><div class="lbl">Similar advantages (2+ teams)</div>${st.advShared.length ? st.advShared.slice(0, 30).map(g => `<div class="scgrp"><b>${esc(g.name)}</b> ${scHov(g)}${g.names.size > 1 ? `<div class="note">Also written: ${scNames(g)}</div>` : ''}</div>`).join('') : '<p class="note">No two teams share an advantage yet.</p>'}</div>
      <div class="tncardx wide"><div class="lbl">Every aff (${st.unique})</div>${st.groups.length ? `<table class="tntab"><thead><tr><th>Aff</th><th>Teams</th><th>Advantages</th><th>Who</th></tr></thead><tbody>
        ${st.groups.map(g => { const adv = [...new Set(st.affs.filter(a => g.rows.includes(a.row) && g.names.has(a.name)).flatMap(a => a.adv))]; return `<tr><td>${esc(g.name)}</td><td>${g.rows.length}</td><td>${esc(adv.join(', ')) || '<span class="lbl">–</span>'}</td><td>${scTeams(g)}</td></tr>`; }).join('')}</tbody></table>` : '<p class="note">Nothing typed yet.</p>'}</div>
    </div>${scu.q || scu.who ? '<p class="note">These count only the teams your search and filters show.</p>' : ''}`;
}
function scAllStatsHTML(s) {
  const rows = scShown(s), neg = scNegStats(rows), aff = scAffStats(rows), n = rows.length, tmax = Math.max(1, ...Object.values(neg.types));
  const nd = rows.filter(r => r[scDoneKey('neg')]).length, ad = rows.filter(r => r[scDoneKey('aff')]).length;
  const top = (gs, k) => { const m = Math.max(1, ...gs.map(g => g.rows.length)); return gs.length ? gs.slice(0, k).map(g => tBar(g.name, g.rows.length, m)).join('') : '<p class="note">Nothing typed yet.</p>'; };
  const sch = {}; rows.forEach(r => { if (r.school) sch[r.school] = (sch[r.school] || 0) + 1; });
  return `<div class="tnhead scstats">
      <div class="tnstat"><b>${nd}/${n}</b><span>neg scouted</span></div>
      <div class="tnstat"><b>${ad}/${n}</b><span>aff scouted</span></div>
      <div class="tnstat"><b>${neg.unique}</b><span>different neg positions</span></div>
      <div class="tnstat"><b>${aff.unique}</b><span>different affs</span></div></div>
    <div class="tngrid">
      <div class="tncardx"><div class="lbl">Most-read neg positions</div>${top(neg.groups, 8)}</div>
      <div class="tncardx"><div class="lbl">Most-read affs</div>${top(aff.groups, 8)}</div>
      <div class="tncardx"><div class="lbl">What type of neg position</div>${neg.total ? SC_TYPES.filter(([k]) => neg.types[k]).map(([k, l]) => tBar(l, neg.types[k], tmax)).join('') : '<p class="note">Nothing typed yet.</p>'}</div>
      <div class="tncardx"><div class="lbl">Schools</div><div class="scschs">${Object.entries(sch).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, v]) => `<span class="chip scsch">${esc(k)}${v > 1 ? ` <span class="lbl">${v} teams</span>` : ''}</span>`).join(' ') || '<p class="note">No schools yet.</p>'}</div></div>
      <div class="tncardx wide"><div class="lbl">Most-read new positions, both sides</div>${top([...neg.groups.map(g => ({ ...g, name: g.name + ' · neg' })), ...aff.groups.map(g => ({ ...g, name: g.name + ' · aff' }))].sort((a, b) => b.rows.length - a.rows.length), 12)}</div>
    </div>${scu.q ? '<p class="note">These count only the teams your search shows.</p>' : ''}`;
}
function scRepaint(focusSel) { const y = $('#v-scout').scrollTop; renderScout(); $('#v-scout').scrollTop = y; if (focusSel) $(focusSel)?.focus(); }

/* --- teams in: Tabroom, Tournaments, a paste --- */
// Add teams; ones already on the sheet (same code) only get a missing school or names filled in.
function scAddTeams(s, list, fromTab) {
  const key = x => String(x || '').trim().toLowerCase();
  let added = 0;
  for (const e of list) {
    if (!e.code) continue;
    const have = s.teams.find(r => key(r.code) === key(e.code));
    if (have) { if (e.school && !have.school) have.school = e.school; if (e.entry && !have.entry) have.entry = e.entry; have.gone = false; continue; }
    s.teams.push(scRow({ school: e.school || String(e.code).replace(/\s+\S+$/, ''), entry: e.entry || '', code: e.code })); added++;
  }
  if (fromTab) { const now = new Set(list.map(e => key(e.code))); for (const r of s.teams) if (r.code) r.gone = !now.has(key(r.code)); }
  s.teams.sort((a, b) => a.school.localeCompare(b.school) || a.code.localeCompare(b.code));
  return added;
}
async function scSync(s, quiet) {
  if (!s.tabroom || !s.tabroom.eventId || s.syncing) return;
  s.syncing = true; scRepaint();
  const r = await api('POST', './api/tabroom/entries', { tourn: s.tabroom.id, event: s.tabroom.eventId }).catch(() => ({ error: 'Couldn’t reach Podium’s server.' }));
  s.syncing = false;
  if (r.expired && typeof tabExpired === 'function') tabExpired();
  if (r.login || r.expired) { scRepaint(); if (!quiet) toast('Tabroom shows entries only when you’re signed in. Sign in to Tabroom, or paste the entries.', 7000); return; }
  if (r.error) { scRepaint(); if (!quiet) toast(r.error, 6000); return; }
  const n = scAddTeams(s, (r.entries || []).map(e => ({ code: e.code, school: e.school, entry: e.name && e.name !== e.code ? e.name : '' })), true);
  s.tabroom.at = Date.now(); save(); scRepaint();
  toast(n ? `Added ${n} team${n === 1 ? '' : 's'} from Tabroom` : 'Entries are up to date');
}
function scPaste(s) {
  openDrawer(`<div class="lbl">${esc(s.name)}</div><h2>Paste entries</h2>
    <p class="note">On Tabroom, open the tournament’s Entries, pick the event, select the table with its header row (School, Entry, Code), copy and paste it here. Or type one team code per line.</p>
    <textarea id="scEnt" rows="14" style="width:100%" placeholder="School&#9;Location&#9;Entry&#9;Code"></textarea>
    <div class="actions"><button class="btn solid" id="scEntGo">Add these teams</button></div>`, 'scout');
  setTimeout(() => $('#scEnt').focus());
  $('#scEntGo').onclick = () => {
    const add = scParseEntries($('#scEnt').value); if (!add.length) return toast('No teams found in that');
    const n = scAddTeams(s, add); save(); closeDrawer(); scRepaint(); toast(`Added ${n} team${n === 1 ? '' : 's'}${add.length > n ? `, ${add.length - n} already here` : ''}`);
  };
}
function scParseEntries(text) {
  const rows = tRows(text); if (!rows.length) return [];
  const h = rows[0].map(c => c.toLowerCase()), col = re => h.findIndex(c => re.test(c));
  const ci = col(/^(code|entry code|team code)$/), si = col(/school|institution/), ei = col(/^(entry|names?|competitors?|debaters?)$/);
  if (ci < 0) return tParseEntries(text);
  return rows.slice(1).map(r => ({ code: r[ci] || '', school: si >= 0 ? r[si] || '' : '', entry: ei >= 0 ? r[ei] || '' : '' })).filter(e => e.code && !/^(code|status|drop|waitlist)$/i.test(e.code));
}

/* --- a new sheet, and its details --- */
function scEdit(s) {
  const isNew = !s, d = s || { name: '', tabroom: null };
  const ts = (S.tourns || []).filter(t => (t.teams || []).length || t.tabroom);
  openDrawer(`<div class="lbl">${isNew ? 'New scouting sheet' : 'Scouting sheet'}</div><h2>${isNew ? 'Scout a tournament' : esc(d.name)}</h2>
    <form id="scForm" autocomplete="off">
      <label><span class="lbl">Name</span><input name="name" value="${esc(d.name)}" placeholder="e.g. Glenbrooks" required></label>
      ${ts.length ? `<label><span class="lbl">A tournament in Tournaments (optional)</span><select name="tourn"><option value="">None</option>${ts.map(t => `<option value="${t.id}" ${d.tourn === t.id ? 'selected' : ''}>${esc(t.name)}${(t.teams || []).length ? ` · ${t.teams.length} teams` : ''}</option>`).join('')}</select></label>` : ''}
      <label><span class="lbl">Tabroom link (optional: the teams come from its entries)</span><input name="tab" value="${esc(d.tabroom ? 'https://www.tabroom.com/index/tourn/index.mhtml?tourn_id=' + d.tabroom.id : '')}" placeholder="Paste the tournament’s Tabroom link"></label>
      <div id="scEv">${d.tabroom && d.tabroom.events ? scEventPick(d.tabroom.events, d.tabroom.eventId) : ''}</div>
      <p class="note">Tabroom shows a tournament’s entries only when you’re signed in to it. Without that, paste the entries table instead.</p>
      <div class="actions"><button class="btn solid">${isNew ? 'Start' : 'Save'}</button>${isNew ? '' : '<button type="button" class="btn danger" data-sc="del">Delete sheet</button>'}</div>
    </form>`, 'scout');
  const f = $('#scForm');
  let look = null;
  const lookUp = async link => {
    if (!link) { $('#scEv').innerHTML = ''; return; }
    $('#scEv').innerHTML = '<p class="note">Looking it up on Tabroom…</p>';
    const r = await api('POST', './api/tabroom/events', { link }).catch(() => ({ error: 'Couldn’t reach Podium’s server.' }));
    if (r.error) { $('#scEv').innerHTML = `<p class="note">${esc(r.error)}</p>`; return; }
    look = r; if (!f.name.value.trim() && r.name) f.name.value = r.name;
    const pick = (d.tabroom && d.tabroom.eventId) || (r.events.find(e => /policy|\bcx\b/i.test(e.name) && /varsity|open|champ/i.test(e.name)) || r.events.find(e => /policy|\bcx\b/i.test(e.name)) || r.events[0]).id;
    $('#scEv').innerHTML = scEventPick(r.events, pick);
  };
  f.tab.addEventListener('change', e => lookUp(e.target.value.trim()));
  f.tourn?.addEventListener('change', e => {
    const t = (S.tourns || []).find(x => x.id === e.target.value); if (!t) return;
    if (!f.name.value.trim()) f.name.value = t.name;
    if (t.tabroom && t.tabroom.id && !f.tab.value.trim()) { f.tab.value = 'https://www.tabroom.com/index/tourn/index.mhtml?tourn_id=' + t.tabroom.id; lookUp(f.tab.value); }
  });
  f.onsubmit = e => {
    e.preventDefault();
    const name = f.name.value.trim(); if (!name) return;
    const link = f.tab.value.trim(), tid = (link.match(/tourn_id=(\d+)/) || [])[1], evSel = $('#scEvent'), evId = evSel && evSel.value;
    const events = (look && look.id === tid ? look.events : d.tabroom && d.tabroom.events) || [];
    const tabroom = !link || !tid ? null : { ...(d.tabroom && d.tabroom.id === tid ? d.tabroom : {}), id: tid, eventId: evId || (d.tabroom && d.tabroom.eventId) || '', event: (events.find(x => x.id === evId) || {}).name || '', events };
    const tourn = f.tourn ? f.tourn.value : d.tourn || '';
    let x = s;
    if (isNew) { x = { id: uid(), created: Date.now(), teams: [] }; scouts().unshift(x); scu.id = x.id; }
    Object.assign(x, { name, tabroom, tourn });
    const t = (S.tourns || []).find(y => y.id === tourn);
    const n = t ? scAddTeams(x, t.teams || []) : 0;
    save(); closeDrawer(); scRepaint();
    if (n) toast(`Added ${n} team${n === 1 ? '' : 's'} from ${t.name}`);
    if (tabroom && tabroom.eventId) scSync(x, !!n);
  };
}
const scEventPick = (events, sel) => `<label><span class="lbl">Event</span><select id="scEvent">${events.map(e => `<option value="${esc(e.id)}" ${e.id === sel ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>`;

/* --- spreadsheets: import (Excel, CSV, Google Sheets) and export --- */
// A sheet laid out like the team's: Institution, Entry, Code, then New Positions / Read At (neg) or Aff #1, Advantages,
// Read At, Aff #2 … (aff), then Names and Done. Which side it is comes from the header.
function scFromRows(rows) {
  const hi = rows.findIndex(r => r.some(c => /^(institution|school|code)$/i.test(String(c).trim())));
  if (hi < 0) return null;
  const h = rows[hi].map(c => String(c).trim().toLowerCase()), map = []; let aff = 0, side = '';
  h.forEach((c, i) => {
    if (/^(institution|school)$/.test(c)) map[i] = 'school';
    else if (/^(entry|team|debaters?|competitors?)$/.test(c)) map[i] = 'entry';
    else if (/^(code|entry code|team code)$/.test(c)) map[i] = 'code';
    else if (/position|^neg\b|^off\b/.test(c)) { map[i] = 'npos'; side = side || 'neg'; }
    else if (/^aff\b|^1ac/.test(c)) { aff = Math.min(3, (+(c.match(/\d/) || [])[0]) || aff + 1); map[i] = 'a' + aff; side = 'aff'; }
    else if (/^adv/.test(c) && aff) map[i] = 'a' + aff + 'adv';
    else if (/^read|^where|^tournament/.test(c)) map[i] = aff ? 'a' + aff + 'at' : 'nat';
    else if (/^(names?|scout|scouted by|who|assigned)/.test(c)) map[i] = 'who';
    else if (/^done|^complete|^finished/.test(c)) map[i] = 'done';
  });
  if (!side) side = 'neg';
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const o = {}; map.forEach((k, i) => { if (k && r[i] != null && String(r[i]).trim()) o[k] = String(r[i]).trim(); });
    if (!o.code && !o.school && !o.entry) continue;
    if (o.who) { o[side === 'aff' ? 'awho' : 'nwho'] = o.who; delete o.who; }
    if ('done' in o) { o[scDoneKey(side)] = /^(y|yes|true|x|✓|✔|done|complete)/i.test(o.done); delete o.done; }
    out.push(o);
  }
  return { side, rows: out };
}
function scMerge(s, got) {
  const key = r => String(r.code || '').trim().toLowerCase() || (String(r.school || '') + '|' + String(r.entry || '')).toLowerCase();
  let added = 0, updated = 0;
  for (const o of got.rows) {
    const have = s.teams.find(r => key(r) === key(o));
    if (have) { for (const [k, v] of Object.entries(o)) if (v !== '' && v != null) have[k] = v; updated++; }
    else { s.teams.push(scRow(o)); added++; }
  }
  return { added, updated };
}
// .xlsx in the page itself: it's a zip of XML files (works in the desktop app and in browsers).
async function scReadXlsx(buf) {
  const bytes = new Uint8Array(buf), dv = new DataView(buf), files = {};
  let e = bytes.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true), td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true);
    const name = td.decode(bytes.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (!/^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(name)) continue;
    const start = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true), data = bytes.subarray(start, start + size);
    files[name] = method === 0 ? td.decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  const xml = s => new DOMParser().parseFromString(s || '<x/>', 'application/xml'), all = (d, t) => [...d.getElementsByTagNameNS('*', t)];
  const strings = all(xml(files['xl/sharedStrings.xml']), 'si').map(si => all(si, 't').map(t => t.textContent).join(''));
  const rels = {}; for (const r of all(xml(files['xl/_rels/workbook.xml.rels']), 'Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/');
  const colNo = ref => { let n = 0; for (const c of ref.replace(/\d+$/, '')) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  return all(xml(files['xl/workbook.xml']), 'sheet').map(sh => {
    const d = xml(files[rels[sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')]]);
    let at = 0; // empty lines aren't in the file, so each row keeps its line number as .r
    const rows = all(d, 'row').map(row => {
      const out = [];
      for (const c of all(row, 'c')) {
        const t = c.getAttribute('t'), v = all(c, 'v')[0]?.textContent ?? '';
        out[c.getAttribute('r') ? colNo(c.getAttribute('r')) : out.length] = t === 's' ? strings[+v] ?? '' : t === 'inlineStr' ? all(c, 't').map(x => x.textContent).join('') : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
      }
      at = +row.getAttribute('r') || at + 1;
      return Object.assign(Array.from(out, x => x ?? ''), { r: at });
    });
    return { name: sh.getAttribute('name') || '', rows };
  });
}
// Ready-to-fill templates (made-up example rows): an .xlsx opens in Excel or Google Sheets (File → Import).
function tplSave(blob, name) { const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
async function tplXlsx(name, sheets) {
  try { const r = await fetch('./api/flows/xlsx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, sheets: sheets.map(([n, head, ...rows]) => ({ name: n, cols: head, rows: rows.map(x => x.map(t => ({ t }))) })) }) });
    if (!r.ok) throw 0; tplSave(await r.blob(), name + '.xlsx'); } catch { toast('Couldn’t make the template'); }
}
// A small spreadsheet to fill in right in Podium: the template's headers and blank rows. Tab and Enter move between cells,
// and pasting cells copied from Excel or Google Sheets spreads them out.
function miniSheetHTML(head, n = 8) {
  const row = () => `<tr>${head.map(() => '<td contenteditable="plaintext-only" spellcheck="false"></td>').join('')}</tr>`;
  return `<div class="minish"><table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: n }, row).join('')}</tbody></table></div>
    <button type="button" class="link" data-minish="more">+ 5 rows</button>`;
}
function miniSheetRows(box) {
  const head = $$('thead th', box).map(th => th.textContent), rows = $$('tbody tr', box).map(tr => $$('td', tr).map(td => td.innerText.trim()));
  return [head, ...rows.filter(r => r.some(Boolean))];
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-minish="more"]'); if (!b) return;
  const tb = $('tbody', b.previousElementSibling), tr = tb.lastElementChild;
  for (let i = 0; i < 5; i++) { const c = tr.cloneNode(true); $$('td', c).forEach(td => { td.textContent = ''; }); tb.append(c); }
});
document.addEventListener('keydown', e => {
  const td = e.target.closest && e.target.closest('.minish td'); if (!td || e.isComposing) return;
  if (e.key !== 'Enter' && e.key !== 'Tab') return;
  e.preventDefault();
  const tr = td.parentElement, i = [...tr.children].indexOf(td);
  const to = e.key === 'Tab' ? (e.shiftKey ? td.previousElementSibling : td.nextElementSibling || tr.nextElementSibling?.firstElementChild) : (e.shiftKey ? tr.previousElementSibling : tr.nextElementSibling)?.children[i];
  if (to) { to.focus(); getSelection().selectAllChildren(to); getSelection().collapseToEnd(); }
});
document.addEventListener('paste', e => {
  const td = e.target.closest && e.target.closest('.minish td'); if (!td) return;
  const t = e.clipboardData.getData('text/plain'); if (!/[\t\n]/.test(t.trim())) return;
  e.preventDefault();
  let tr = td.parentElement; const i0 = [...tr.children].indexOf(td);
  for (const line of t.replace(/\r/g, '').replace(/\n+$/, '').split('\n')) {
    if (!tr) { const last = td.closest('tbody').lastElementChild; tr = last.cloneNode(true); $$('td', tr).forEach(c => { c.textContent = ''; }); last.after(tr); }
    line.split('\t').forEach((v, j) => { const c = tr.children[i0 + j]; if (c) c.textContent = v; });
    tr = tr.nextElementSibling;
  }
});
function scTemplate() {
  const ex = { teams: [scRow({ school: 'Example High', entry: 'Ames & Bell', code: 'Example AB', npos: 'Degrowth CP, Cap K, HHS DA', nat: 'Fall Classic', a1: 'Medicare Part E', a1adv: 'Coverage, Rural Hospitals', a1at: 'Fall Classic' }), scRow({ school: 'Sample Prep', entry: 'Cho & Diaz', code: 'Sample CD' })] };
  tplXlsx('Scouting template', [['Aff', ...scTable(ex, 'aff')], ['Neg', ...scTable(ex, 'neg')]]);
}
function scImport() {
  const s = scCur();
  openDrawer(`<div class="lbl">Scouting</div><h2>Import a scouting sheet</h2>
    <p class="note">A spreadsheet laid out like your team’s: Institution, Entry, Code, then New Positions and Read At for neg, or Aff #1, Advantages, Read At… for aff, then Names and Done. Podium finds the columns by their headers. Teams already here (same code) get filled in.</p>
    <label><span class="lbl">Into</span><select id="scInto">${s ? `<option value="${s.id}">${esc(s.name)}</option>` : ''}<option value="">A new sheet</option></select></label>
    <div class="pfimp"><div class="pfimprow"><input class="pfimplink" type="url" placeholder="Google Sheets link (shared as “Anyone with the link”)" aria-label="Google Sheets link"><button type="button" class="btn" data-sci="link">Load</button></div>
      <div class="pfimprow"><button type="button" class="btn" data-sci="file">Choose an Excel or CSV file</button><span class="lbl">or drop one here</span><input class="pfimpfile" type="file" accept=".xlsx,.csv,.tsv,.txt,text/csv" hidden></div>
      <p class="note pfimpmsg" role="status" hidden></p></div>
    <section class="scfill"><div class="lbl">Or fill it in here</div>
      ${seg('scfillside', [['aff', 'Aff'], ['neg', 'Neg']], 'aff')}
      ${['aff', 'neg'].map(sd => `<div class="scfillbox" data-scfill="${sd}" ${sd === 'aff' ? '' : 'hidden'}>${miniSheetHTML(scTable({ teams: [] }, sd)[0].filter((h, i) => !/^a[23]/.test((scCols(sd)[i] || [''])[0])))}</div>`).join('')}
      <div class="actions"><button class="btn solid" data-sci="fill">Add these teams</button></div>
      <p class="note">Separate positions, affs and advantages with commas. Prefer Excel or Google Sheets? <button class="link" data-sc="template">Download the template</button> (an Aff and a Neg tab).</p></section>
    <p class="note">A Google Sheet with a Neg tab and an Aff tab comes in whole in the desktop app. In a browser, load each tab’s link (open the tab, copy the address).</p>`, 'scout');
  const box = $('.pfimp', drawer), msg = $('.pfimpmsg', box), link = $('.pfimplink', box), file = $('.pfimpfile', box);
  const say = t => { msg.hidden = !t; msg.textContent = t || ''; };
  const use = (tabs, name) => {
    const got = tabs.map(t => ({ t, g: scFromRows(t.rows) })).filter(x => x.g && x.g.rows.length);
    if (!got.length) return say('No scouting table found: it needs a header row with Institution or Code.');
    let x = scouts().find(y => y.id === $('#scInto').value);
    if (!x) { x = { id: uid(), created: Date.now(), name: (name || 'Scouting').replace(/\s*-\s*(neg|aff)\b.*$/i, '').trim() || 'Scouting', teams: [], tabroom: null }; scouts().unshift(x); }
    let a = 0, u = 0; const sides = new Set();
    for (const { g } of got) { const r = scMerge(x, g); a += r.added; u += r.updated; sides.add(g.side); }
    scu.id = x.id; scu.side = sides.has(scu.side) ? scu.side : [...sides][0]; if (scu.show === 'stats') scu.show = 'all';
    save(); closeDrawer(); scRepaint(); toast(`Imported ${[...sides].join(' and ')}: ${a} new team${a === 1 ? '' : 's'}${u ? `, ${u} filled in` : ''}`);
  };
  const loadLink = async () => {
    const l = link.value.trim(); if (!l) return link.focus();
    say('Loading the sheet…');
    const first = await api('POST', './api/prefs/import', { link: l }).catch(() => ({ error: 'Couldn’t reach Podium’s server.' }));
    if (first.error) return say(first.error);
    const tabs = [{ name: first.name, rows: pfTable(first.text) }];
    for (const t of (first.tabs || []).filter(t => t.gid !== first.gid).slice(0, 8)) { // the other tabs: Aff, Neg…
      const r = await api('POST', './api/prefs/import', { link: l, gid: t.gid }).catch(() => ({}));
      if (r.text) tabs.push({ name: t.name, rows: pfTable(r.text) });
    }
    use(tabs, first.name);
  };
  const read = async f => {
    if (!f) return; if (f.size > 20e6) return say('That file is too big.');
    const base = f.name.replace(/\.[^.]+$/, '');
    if (/\.xlsx$/i.test(f.name)) {
      if (typeof DecompressionStream === 'undefined') return say('This browser can’t open Excel files. Save it as CSV and add that.');
      say('Reading the file…');
      try { return use(await scReadXlsx(await f.arrayBuffer()), base); } catch { return say('Couldn’t read that Excel file. Save it as CSV and add that.'); }
    }
    if (/\.xls$/i.test(f.name)) return say('That’s an old Excel file: save it as .xlsx or CSV first.');
    use([{ name: base, rows: pfTable(await f.text()) }], base);
  };
  box.addEventListener('click', e => { const a = e.target.closest('[data-sci]')?.dataset.sci; if (a === 'link') loadLink(); if (a === 'file') file.click(); });
  $('.scfill', drawer).addEventListener('click', e => {
    const sd = e.target.closest('[data-seg="scfillside"] button');
    if (sd) { $$('[data-seg="scfillside"] button', drawer).forEach(b => b.classList.toggle('on', b === sd)); $$('[data-scfill]', drawer).forEach(x => { x.hidden = x.dataset.scfill !== sd.dataset.v; }); return; }
    if (e.target.closest('[data-sci="fill"]')) {
      const tabs = $$('[data-scfill]', drawer).map(x => ({ name: x.dataset.scfill === 'aff' ? 'Aff' : 'Neg', rows: miniSheetRows(x) })).filter(t => t.rows.length > 1);
      if (!tabs.length) return say('Type at least one team first.');
      use(tabs, 'Scouting');
    }
  });
  link.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); loadLink(); } });
  file.addEventListener('change', () => read(file.files[0]));
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('over'); read(e.dataTransfer.files[0]); });
}
// The table as rows of text, laid out like the team's sheet, for Excel, CSV and pasting into Google Sheets.
function scTable(s, side) {
  const cols = scCols(side), dk = scDoneKey(side), cl = s.teams.some(r => r.cl), clK = side === 'aff' ? 'affs' : 'twoNR';
  return [[...cols.map(c => c[1]), ...(cl ? [side === 'aff' ? 'Affs on openCaselist' : 'Common 2NRs (openCaselist)'] : []), 'Done?'],
    ...s.teams.map(r => [...cols.map(([k]) => r[k] || ''), ...(cl ? [r.cl ? scClTxt(r.cl[clK]) : ''] : []), r[dk] ? 'Yes' : 'No'])];
}
const scSideName = () => scu.side === 'aff' ? 'Aff' : 'Neg';
function scExport() {
  const s = scCur(); if (!s) return;
  openDrawer(`<div class="lbl">${esc(s.name)}</div><h2>Export</h2>
    <div class="actions" style="flex-direction:column;align-items:stretch">
      <button class="btn solid" data-scx="xlsx">Download Excel (.xlsx): Aff and Neg tabs</button>
      <button class="btn" data-scx="copy">Copy the ${scSideName()} tab for Google Sheets</button>
      <button class="btn" data-scx="csv">Download the ${scSideName()} tab as CSV</button></div>
    <p class="note">For Google Sheets: copy, click cell A1 of a sheet and paste. Or in Google Sheets use File → Import and upload the .xlsx, which brings both tabs.</p>`, 'scout');
  drawer.onclick = async e => {
    const a = e.target.closest('[data-scx]')?.dataset.scx; if (!a) return;
    const fname = (s.name || 'Scouting').replace(/[\\/:*?"<>|]+/g, ' ').trim() + ' scouting';
    const dl = (blob, name) => { const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
    if (a === 'copy') {
      const tsv = scTable(s, scu.side).map(r => r.map(c => /[\t\n"]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join('\t')).join('\n');
      try { await navigator.clipboard.writeText(tsv); toast('Copied: paste it into cell A1 in Google Sheets'); } catch { toast('Couldn’t copy. Download the CSV instead.'); }
    }
    if (a === 'csv') dl(new Blob(['﻿' + scTable(s, scu.side).map(r => r.map(c => /[",\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\n')], { type: 'text/csv' }), `${fname} ${scu.side}.csv`);
    if (a === 'xlsx') {
      const sheet = side => { const [head, ...rows] = scTable(s, side); return { name: side === 'aff' ? 'Aff' : 'Neg', cols: head, rows: rows.map(r => r.map(t => ({ t }))) }; };
      try {
        const r = await fetch('./api/flows/xlsx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: fname, sheets: [sheet('aff'), sheet('neg')] }) });
        if (!r.ok) throw 0; dl(await r.blob(), fname + '.xlsx');
      } catch { toast('Couldn’t make the Excel file'); }
    }
  };
}

/* --- clicks and typing --- */
document.addEventListener('click', e => {
  if (ui.view !== 'scout') return;
  if (e.target.closest('#drawer') && !e.target.closest('[data-sc]')) return;
  const o = e.target.closest('[data-scopen]'); if (o) { scu.id = o.dataset.scopen; scu.who = ''; return renderScout(); }
  const sd = e.target.closest('[data-seg="scside"] button'); if (sd) { scu.overall = sd.dataset.v === 'all'; if (!scu.overall) scu.side = sd.dataset.v; scu.who = ''; return scRepaint(); }
  const sh = e.target.closest('[data-seg="scshow"] button'); if (sh) { scu.show = sh.dataset.v; return scRepaint(); }
  const a = e.target.closest('[data-sc]'); if (!a) return;
  const act = a.dataset.sc, s = scCur();
  if (act === 'new') return scEdit();
  if (act === 'import') return scImport();
  if (act === 'template') return scTemplate();
  if (!s) return;
  if (act === 'export') return scExport();
  if (act === 'edit') return scEdit(s);
  if (act === 'paste') return scPaste(s);
  if (act === 'sync') return scSync(s);
  if (act === 'tablogin') return openTabLogin();
  if (act === 'del') return undoable(`Deleted ${s.name}`, ['scouts'], () => { S.scouts = scouts().filter(x => x !== s); scu.id = ''; closeDrawer(); renderScout(); });
  if (act === 'affadd') { s.affN = Math.min(3, scAffN(s) + 1); save(); return scRepaint(); }
  if (act === 'affrm') { const i = scAffN(s); return undoable(`Removed Aff #${i}`, ['scouts'], () => { for (const r of s.teams) for (const k of ['', 'adv', 'at']) delete r['a' + i + k]; s.affN = i - 1; scRepaint(); }); }
  if (act === 'add') { scu.show = 'all'; scu.q = ''; const r = scRow(); s.teams.push(r); save(); return scRepaint(`[data-scr="${r.id}"] [data-scf="school"]`); }
  const row = s.teams.find(r => r.id === a.closest('[data-scr]')?.dataset.scr); if (!row) return;
  if (act === 'prof') { clearTimeout(scProfT); if (e.detail > 1) return; scProfT = setTimeout(() => sctOpenRanked({ team: row.code, school: row.school, names: row.entry || '' }, 'stats'), 250); return; } // wait: a double-click edits instead
  if (act === 'done') { const k = scDoneKey(scu.side); row[k] = !row[k]; save(); return scRepaint(); }
  if (act === 'rm') return undoable(`Removed ${row.code || 'the team'}`, ['scouts'], () => { s.teams = s.teams.filter(r => r !== row); scRepaint(); });
});
document.addEventListener('input', e => {
  if (ui.view !== 'scout') return;
  if (e.target.id === 'scQ') { scu.q = e.target.value; const at = e.target.selectionStart; scRepaint(); const q = $('#scQ'); if (q) { q.focus(); q.setSelectionRange(at, at); } return; }
  const c = e.target.closest && e.target.closest('[data-scf]'); if (!c) return;
  const s = scCur(), row = s && s.teams.find(r => r.id === c.closest('[data-scr]').dataset.scr); if (!row) return;
  row[c.dataset.scf] = c.innerText.replace(/\n+$/, ''); save();
});
let scProfT = 0;
// Double-click a team code to edit it (a single click opens the team's profile).
document.addEventListener('dblclick', e => {
  const c = ui.view === 'scout' && e.target.closest('td.sccode'); if (!c) return;
  clearTimeout(scProfT);
  const t = c.textContent; c.innerHTML = ''; c.textContent = t; c.setAttribute('contenteditable', 'plaintext-only'); c.focus(); getSelection().selectAllChildren(c);
  c.addEventListener('blur', () => scRepaint(), { once: true });
});
document.addEventListener('change', e => { if (ui.view === 'scout' && e.target.id === 'scWho') { scu.who = e.target.value; scRepaint(); } });
document.addEventListener('keydown', e => {
  const c = e.target.closest && e.target.closest('#v-scout [data-scf]'); if (!c || e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  e.preventDefault(); // Enter: the same column, one row down, like a spreadsheet (Shift+Enter is a new line)
  const tr = c.closest('tr'), next = (e.altKey ? tr.previousElementSibling : tr.nextElementSibling);
  const to = next && $(`[data-scf="${c.dataset.scf}"]`, next); if (to) { to.focus(); getSelection().selectAllChildren(to); getSelection().collapseToEnd(); } else c.blur();
});
RENDERERS.scout = renderScout;
// No page key of its own: the other pages keep theirs (⌘K and the sidebar still open it).
{ const b = $('.nav .v[data-view="scout"]'); if (b) { b.dataset.ord = 98; if (typeof applyPages === 'function') applyPages(); } }
// Team sync: partners scouting the same tournament share the sheets.
if (typeof TEAM_COLS !== 'undefined') {
  TEAM_COLS.push({ k: 'scouts', name: 'Scouting sheets', get: () => scouts(), set: a => S.scouts = a, keep: () => true, local: ['syncing'], label: s => s.name || 'a scouting sheet', group: 'scout' });
  TEAM_GROUPS.push(['scout', 'Scouting']);
}

/* ---------------- Teams: look up any team's openCaselist wiki ---------------- */
// Apart from the scouting sheets: search a school or team on a caselist and read their disclosed rounds, round reports
// and cites, with the open-source files a click away. It uses Card search's openCaselist sign-in (one sign-in for both)
// and talks to openCaselist through the desktop app's server (./api/caselist/schools, /teams, /team). No AI.
const scTabSeg = () => seg('sctab', [['sheets', 'Sheets'], ['teams', 'Teams']], scu.tab || 'sheets');
const sct = scu.tm = scu.tm || { list: '', q: '', school: null, team: null, schools: null, teams: null, data: null, busy: '', err: '', side: '', find: '', open: {}, topQ: '' };
const sctRecent = () => { try { return JSON.parse(localStorage.getItem('podium-scout-teams') || '[]'); } catch { return []; } };
function sctRemember(t) {
  const k = [t.list, t.school, t.team].join('/'), list = [t, ...sctRecent().filter(x => [x.list, x.school, x.team].join('/') !== k)].slice(0, 12);
  try { localStorage.setItem('podium-scout-teams', JSON.stringify(list)); } catch { }
}
const sctUrl = (...p) => 'https://opencaselist.com/' + p.map(encodeURIComponent).join('/');
const sctSide = x => /^a/i.test(x) ? 'Aff' : /^n/i.test(x) ? 'Neg' : x || '';
async function sctStart() {
  if (typeof CL === 'undefined') return;
  if (!CL.live) { try { CL.live = await api('GET', './api/caselist/status'); } catch { CL.live = { signedIn: false }; } }
  if (CL.live.signedIn && !CL.lists) { try { const r = await api('GET', './api/caselist/lists'); if (r.lists) CL.lists = r.lists; else if (r.signedOut) CL.live = { signedIn: false }; } catch { } }
  if (CL.live.signedIn && CL.lists && CL.lists.length) {
    if (!sct.list || !CL.lists.some(c => c.name === sct.list)) sct.list = (S.settings.clList && CL.lists.some(c => c.name === S.settings.clList)) ? S.settings.clList : CL.lists[0].name;
    if (!sct.schools && !sct.busy) await sctLoad('schools');
  } else if (CL.live.signedIn) sct.err = 'Couldn’t get the list of caselists from openCaselist.';
  if (ui.view === 'scout' && scu.tab === 'teams') renderScout();
}
async function sctLoad(what) {
  sct.busy = what; sct.err = ''; if (ui.view === 'scout' && scu.tab === 'teams') scRepaint();
  const q = k => encodeURIComponent(k);
  try {
    const r = what === 'schools' ? await api('GET', `./api/caselist/schools?list=${q(sct.list)}`)
      : what === 'teams' ? await api('GET', `./api/caselist/teams?list=${q(sct.list)}&school=${q(sct.school.name)}`)
      : await api('GET', `./api/caselist/team?list=${q(sct.list)}&school=${q(sct.school.name)}&team=${q(sct.team.name)}`);
    if (r.signedOut) { CL.live = { signedIn: false }; CL.lists = null; }
    else if (r.error) sct.err = r.error;
    else if (what === 'schools') sct.schools = r.schools;
    else if (what === 'teams') sct.teams = r.teams;
    else { sct.data = r; sctRemember({ list: sct.list, school: sct.school.name, schoolD: sct.school.display, team: sct.team.name, teamD: sct.team.display }); }
  } catch (e) { sct.err = e.message; }
  sct.busy = '';
  if (ui.view === 'scout' && scu.tab === 'teams') scRepaint();
}
function renderScoutTeams(v) {
  const live = typeof CL !== 'undefined' && CL.live, lists = (typeof CL !== 'undefined' && CL.lists) || [];
  let body;
  if (!live) { body = '<p class="note">Checking openCaselist…</p>'; sctStart(); }
  else if (live.signedIn && !live.web && (!sct.schools || !lists.length) && !sct.busy && !sct.err) setTimeout(sctStart);
  else if (live.web) body = `<div class="emptyx"><b>Teams needs the desktop app.</b><span>openCaselist only answers apps on your computer, not web pages. Open Podium on your Mac or PC to look teams up.</span></div>`;
  else if (!live.signedIn) body = `<div class="emptyx"><b>Sign in to openCaselist to look teams up.</b><span>Teams uses the same openCaselist sign-in as Card search (your Tabroom account). Sign in once there and both work.</span>
      <div class="actions"><button class="btn solid" data-sct="signin">Sign in in Card search</button><button class="btn" data-sct="recheck">I’ve signed in</button></div></div>${sctTopHTML()}`;
  else body = `<div class="scbar">
      <select id="sctList" aria-label="Caselist">${lists.map(c => `<option value="${esc(c.name)}" ${c.name === sct.list ? 'selected' : ''}>${esc(c.display)}</option>`).join('')}</select>
      <input id="sctQ" class="fsq" type="search" placeholder="Find a school or team" value="${esc(sct.q)}" aria-label="Find a school or team" autocomplete="off">
      <span class="grow"></span><span class="lbl">Live from <a href="https://opencaselist.com" target="_blank" rel="noopener">openCaselist</a> as ${esc(live.user || 'you')}</span></div>
    ${sct.err ? `<p class="note" role="alert">${esc(sct.err)} <button class="link" data-sct="retry">Try again</button></p>` : ''}
    ${sct.team ? sctTeamHTML() : sct.school ? sctSchoolHTML() : sctPickHTML()}`;
  v.innerHTML = `<header class="vh"><div><div class="lbl">Any team’s disclosed rounds and cites, from openCaselist</div><h1>Scouting</h1></div>
      <div class="row">${scTabSeg()}</div></header><div id="scBody">${body}</div>`;
}
function sctPickHTML() {
  if (sct.busy === 'schools' || !sct.schools) return '<p class="note"><span class="egspin"></span> Getting the schools on this caselist…</p>';
  const q = sct.q.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
  const hits = q ? sct.schools.filter(x => { const t = (x.display + ' ' + x.name + ' ' + x.state).toLowerCase(); return words.every(w => t.includes(w)); }) : [];
  const rec = sctRecent().filter(x => x.list === sct.list);
  return `${rec.length && !q ? `<div class="lbl">Recent</div><div class="tnlist">${rec.map(x => `<button class="chip" data-sctrec="${esc(x.school)}/${esc(x.team)}">${esc(x.schoolD || x.school)} ${esc(x.teamD || x.team)}</button>`).join('')}</div>` : ''}
    ${q ? (hits.length ? `<div class="sctgrid">${hits.slice(0, 80).map(x => `<button class="sctschool" data-sctschool="${esc(x.name)}"><b>${esc(x.display)}</b>${x.state ? `<span class="lbl">${esc(x.state)}</span>` : ''}</button>`).join('')}</div>${hits.length > 80 ? `<p class="note">${hits.length - 80} more: type more of the name.</p>` : ''}`
      : `<p class="note">No school on this caselist matches “${esc(sct.q)}”. Try another caselist, or fewer letters.</p>`)
      : `<p class="note">${sct.schools.length.toLocaleString()} schools on this caselist. Type a school’s name to find its teams.</p>${sctTopHTML()}`}`;
}
function sctSchoolHTML() {
  const sc = sct.school;
  const head = `<p><button class="link" data-sct="back">← All schools</button></p><h2>${esc(sc.display)} <a class="lbl" href="${esc(sctUrl(sct.list, sc.name))}" target="_blank" rel="noopener">openCaselist ↗</a></h2>`;
  if (sct.busy === 'teams' || !sct.teams) return head + '<p class="note"><span class="egspin"></span> Getting the teams…</p>';
  if (!sct.teams.length) return head + '<p class="note">This school has no teams on this caselist.</p>';
  return head + `<div class="sctgrid">${sct.teams.map(t => `<button class="sctschool" data-sctteam="${esc(t.name)}"><b>${esc(sc.display)} ${esc(t.display.replace(sc.display, '').trim() || t.name)}</b><span class="lbl">${esc(t.debaters.join(' & ') || t.name)}</span></button>`).join('')}</div>`;
}
function sctTeamHTML() {
  const sc = sct.school, t = sct.team, d = sct.data;
  const name = `${sc.display} ${t.display.replace(sc.display, '').trim() || t.name}`, cur = scCur() || scouts()[0];
  const head = `<p><button class="link" data-sct="back">← ${esc(sc.display)}</button></p>
    <div class="scthead"><div><h2>${esc(name)}</h2>${t.debaters && t.debaters.length ? `<div class="lbl">${esc(t.debaters.join(' & '))}</div>` : ''}</div><span class="grow"></span>
      ${cur ? `<button class="btn" data-sct="addsheet" title="Put this team and its stats on “${esc(cur.name)}”: affs and neg positions on the Aff and Neg sides, common 2NRs beside them">${cur.teams.some(r => r.cl && r.cl.school === sc.name && r.cl.team === t.name) ? 'Update in' : 'Add to'} ${esc(cur.name)}</button>` : ''}
      <button class="btn" data-sct="refresh">Refresh</button><a class="btn" href="${esc(sctUrl(sct.list, sc.name, t.name))}" target="_blank" rel="noopener">Open on openCaselist ↗</a></div>`;
  if (sct.busy === 'team' || !d) return head + '<p class="note"><span class="egspin"></span> Getting their wiki…</p>';
  const view = `<div class="scbar">${seg('sctview', [['wiki', 'Wiki'], ['stats', 'Stats']], sct.view || 'wiki')}</div>`;
  if (sct.view === 'stats') return head + view + sctRecHTML(name) + sctStatsHTML(sctStats(d));
  const f = sct.find.trim().toLowerCase(), has = x => !f || Object.values(x).some(v => String(v).toLowerCase().includes(f));
  const bySide = r => !sct.side || sctSide(r.side) === sct.side;
  const rounds = d.rounds.filter(r => bySide(r) && (has(r) || d.cites.some(c => c.round === r.id && has(c))));
  const ids = new Set(d.rounds.map(r => r.id)), rmap = new Map(d.rounds.map(r => [r.id, r]));
  const cites = d.cites.filter(c => has(c) && (!sct.side || (rmap.get(c.round) && bySide(rmap.get(c.round)))));
  const nA = d.rounds.filter(r => sctSide(r.side) === 'Aff').length, nN = d.rounds.filter(r => sctSide(r.side) === 'Neg').length;
  const tourns = new Set(d.rounds.map(r => r.tournament).filter(Boolean)).size;
  return head + view + `<div class="tnhead">
      <div class="tnstat"><b>${d.rounds.length}</b><span>rounds</span></div><div class="tnstat"><b>${nA}</b><span>aff</span></div>
      <div class="tnstat"><b>${nN}</b><span>neg</span></div><div class="tnstat"><b>${tourns}</b><span>tournaments</span></div><div class="tnstat"><b>${d.cites.length}</b><span>cites</span></div></div>
    <div class="scbar">${seg('sctside', [['', 'Both'], ['Aff', 'Aff'], ['Neg', 'Neg']], sct.side)}
      <input id="sctFind" class="fsq" type="search" placeholder="Find an argument, tournament or opponent" value="${esc(sct.find)}" aria-label="Find in this team’s wiki" autocomplete="off"></div>
    ${!d.rounds.length && !d.cites.length ? '<p class="note">This team hasn’t disclosed anything on this caselist yet.</p>' : ''}
    ${rounds.length ? `<div class="scwrap"><table class="tntab scttab"><thead><tr><th>Tournament</th><th>Round</th><th>Side</th><th>Opponent</th><th>Judge</th><th>Round report</th><th></th></tr></thead><tbody>
      ${rounds.map(r => `<tr><td>${esc(r.tournament)}</td><td>${esc(r.round)}</td><td><span class="chip ${sctSide(r.side) === 'Aff' ? 'aff' : 'neg'}">${esc(sctSide(r.side))}</span></td><td>${esc(r.opponent)}</td><td>${esc(r.judge)}</td>
        <td class="sctrep">${r.report ? (r.report.length > 220 && !sct.open['r' + r.id] ? `${esc(r.report.slice(0, 220))}… <button class="link" data-sctmore="r${r.id}">more</button>` : esc(r.report)) : ''}</td>
        <td class="sctact">${r.file ? `<button class="link" data-sctfile="${esc(r.file)}" title="Download the open-source file">File</button>` : ''}${r.video ? ` <a class="link" href="${esc(r.video)}" target="_blank" rel="noopener">Video</a>` : ''}</td></tr>`).join('')}
    </tbody></table></div>` : d.rounds.length ? '<p class="note">No rounds match.</p>' : ''}
    ${cites.length ? `<h3>Cites</h3><div class="sctcites">${cites.map(c => { const r = rmap.get(c.round); return `<details class="sctcite" ${sct.open['c' + c.id] || f ? 'open' : ''} data-sctcite="${c.id}"><summary><b>${esc(c.title || 'Cites')}</b>${r ? ` <span class="lbl">${esc([sctSide(r.side), r.tournament, r.round, r.opponent && 'vs ' + r.opponent].filter(Boolean).join(' · '))}</span>` : ids.has(c.round) ? '' : ' <span class="lbl">not tied to a round</span>'}</summary><div class="sctctext">${esc(c.cites)}</div></details>`; }).join('')}</div>` : ''}
    <p class="note">From openCaselist, as the team disclosed it. Rounds and cites refresh every 5 minutes.</p>`;
}
function sctAddToSheet() {
  const s = scCur() || scouts()[0], sc = sct.school, t = sct.team; if (!s || !sct.data) return;
  const code = `${sc.display} ${t.display.replace(sc.display, '').trim() || t.name}`;
  let row = s.teams.find(r => r.cl && r.cl.school === sc.name && r.cl.team === t.name) || s.teams.find(r => (r.code || '').toLowerCase() === code.toLowerCase());
  const added = !row;
  if (added) { row = scRow({ school: sc.display, entry: (t.debaters || []).join(' & '), code }); s.teams.push(row); }
  row.cl = scClOf(sctStats(sct.data), sct.list, sc.name, t.name); scClMerge(row); save();
  toast(`${added ? 'Added' : 'Updated'} ${row.code || code} in ${s.name}: its affs and positions are on the Aff and Neg sides`);
  scRepaint();
}

/* --- a team's stats, from what it disclosed: no AI, just counting --- */
// Affs: the cite titles of its aff rounds (or "1AC: …" in a round report). Neg positions: the cite titles of its neg
// rounds plus "1NC: a, b, c" in reports. 2NRs: "2NR: …" in round reports. Near-same names are put together (scGroup).
const sctClean = x => String(x || '').replace(/\[[^\]]*\]|\((new|updated?)\)/gi, ' ').replace(/\b(1ac|2ac|1nc|2nc|1ar|2nr|aff|neg|ac|nc)\b\s*[-:–—]?\s*/gi, ' ').replace(/\s+/g, ' ').trim().replace(/^[-:–—,\s]+|[-:–—,\s]+$/g, '');
function sctFrom(report, tag) {
  const out = [], re = new RegExp('\\b' + tag + '\\b\\s*[:\\-–—=]?\\s*([^\\n|]+?)(?=\\s*(?:\\b(?:1ac|2ac|1nc|2nc|1nr|1ar|2nr|2ar|block)\\b|\\n|$))', 'gi');
  let m; while ((m = re.exec(String(report || '')))) out.push(...scSplit(m[1].replace(/[.;]+$/, '')));
  // report prose ("concerns", "or accessibility issues") isn't a position: keep short names that start like one
  return out.map(sctClean).filter(x => x && !scNone(x) && /^[A-Z0-9]/.test(x) && x.split(/\s+/).length <= 6 && !/^(case|on case|the case)$/i.test(x));
}
function sctStats(d) {
  const cites = new Map(); for (const c of d.cites) { if (!cites.has(c.round)) cites.set(c.round, []); cites.get(c.round).push(c); }
  const affI = [], negI = [], nrI = [], tourns = new Set();
  for (const r of d.rounds) {
    if (r.tournament) tourns.add(r.tournament);
    const side = sctSide(r.side), titles = (cites.get(r.id) || []).map(c => sctClean(c.title)).filter(x => x && !scNone(x));
    if (side === 'Aff') { const a = titles.length ? titles : sctFrom(r.report, '1ac'); for (const name of new Set(a)) affI.push({ name, row: r }); }
    if (side === 'Neg') {
      for (const name of new Set([...titles, ...sctFrom(r.report, '1nc')])) negI.push({ name, row: r });
      for (const name of new Set(sctFrom(r.report, '2nr'))) nrI.push({ name, row: r });
    }
  }
  const top = (g, typed) => g.map(x => ({ name: x.name, n: x.rows.length, ...(typed ? { type: scType(x.name) } : {}) }));
  const neg = top(scGroup(negI, true), true), types = {};
  for (const x of neg) types[x.type] = (types[x.type] || 0) + x.n;
  return { rounds: d.rounds.length, nAff: d.rounds.filter(r => sctSide(r.side) === 'Aff').length, nNeg: d.rounds.filter(r => sctSide(r.side) === 'Neg').length,
    tourns: tourns.size, affs: top(scGroup(affI, false)), neg, twoNR: top(scGroup(nrI, true), true), types, withReports: d.rounds.filter(r => r.report).length };
}
const sctList = (xs, n, empty) => xs.length ? `<ol class="sctlist">${xs.slice(0, n).map(x => `<li><span>${esc(x.name)}</span>${x.type ? ` <span class="chip">${esc(x.type)}</span>` : ''}<b>${x.n}</b></li>`).join('')}</ol>${xs.length > n ? `<p class="note">and ${xs.length - n} more</p>` : ''}` : `<p class="note">${empty}</p>`;
// Win rates: the season on Extinction.GG (its match history), and rounds against them in your own Tournaments.
const sctFmt = () => /ld/i.test(sct.list) ? 'HSLD' : /pf/i.test(sct.list) ? 'HSPF' : /ndt|ceda|college/i.test(sct.list) ? 'CollegePolicy' : 'HSPolicy';
const sctRecs = {};
function sctXggRow(name) {
  const lb = typeof tXgg === 'function' && tXgg(sctFmt()); if (!lb || !lb.teams) return lb === null ? 'busy' : null;
  const n = typeof tNorm === 'function' ? tNorm : x => String(x).toLowerCase(), want = n(name), letters = want.split(' ').pop(), sch = n(sct.school.display);
  return lb.teams.find(x => n(x.team) === want) || lb.teams.find(x => { const k = n(x.team); return k.startsWith(sch) && k.split(' ').pop() === letters; }) || null;
}
const sctPct = ([w, l]) => w + l ? `${Math.round(100 * w / (w + l))}%` : '–';
function sctRecHTML(name) {
  const row = sctXggRow(name), card = (lbl, wl) => `<div class="tnstat"><b>${sctPct(wl)}</b><span>${lbl} · ${wl[0]}–${wl[1]}</span></div>`;
  let xg = '';
  if (row === 'busy') xg = '<p class="note">Getting Extinction.GG’s rankings…</p>';
  else if (!row) xg = '<p class="note">Not in Extinction.GG’s rankings this season, so no season record.</p>';
  else {
    const r = sctRecs[row.url];
    if (!r) { sctRecs[row.url] = 'busy'; api('GET', './api/caselist/record?url=' + encodeURIComponent(row.url)).then(x => { sctRecs[row.url] = x; }).catch(e => { sctRecs[row.url] = { error: e.message }; }).finally(() => { if (ui.view === 'scout') scRepaint(); }); }
    xg = !r || r === 'busy' ? '<p class="note">Getting their season from Extinction.GG…</p>' : r.error ? `<p class="note">${esc(r.error)}</p>`
      : `<div class="tnhead">${card('win rate', r.all)}${card('on aff', r.aff)}${card('on neg', r.neg)}${r.elims[0] + r.elims[1] ? card('in elims', r.elims) : ''}<div class="tnstat"><b>#${row.rank}</b><span>Elo ${row.elo}</span></div></div>
        <p class="note">Season record from <a href="${esc(row.url)}" target="_blank" rel="noopener">Extinction.GG</a> (bid tournaments).</p>`;
  }
  // rounds you've synced from Tabroom in Tournaments
  const code = String(name).toLowerCase(), mine = { aff: [0, 0], neg: [0, 0] }, hist = [];
  for (const t of S.tourns || []) for (const rd of t.rounds || []) for (const p of rd.pairs || []) {
    for (const [side, c, o] of [['aff', p.aff, p.neg], ['neg', p.neg, p.aff]]) if (String(c || '').toLowerCase() === code) {
      const win = p.win ? (p.win === 'A') === (side === 'aff') : null;
      if (win !== null) mine[side][win ? 0 : 1]++;
      hist.push({ title: `${t.name || 'Tournament'} ${rd.name || ''}`.trim(), side, win, opp: o || '', tourn: t.name || 'Tournament', rd: rd.name || '' });
    }
  }
  const tab = [mine.aff[0] + mine.neg[0], mine.aff[1] + mine.neg[1]];
  // side history: which side they were on each round, from Extinction.GG and your own Tournaments
  const xr = row && row !== 'busy' && sctRecs[row.url] && Array.isArray(sctRecs[row.url].rounds) ? sctRecs[row.url].rounds : [];
  const seen = new Set(hist.map(h => (h.title + h.side).toLowerCase()));
  for (const r of xr) { const m = r.title.match(/^(.*?)\s+((?:Round \d+)|(?:Double|Triple|Octo|Quarter|Semi)?[- ]?(?:Octo)?finals?.*|Finals?.*)$/i); const h = { title: r.title, side: r.side, win: r.win, opp: r.opp || '', tourn: m ? m[1] : r.title, rd: m ? m[2] : '' }; if (!seen.has((h.title + h.side).toLowerCase())) hist.push(h); }
  return `<div class="sctrec"><div class="lbl">Record</div>${xg}${sctSidesHTML(hist)}${tab[0] + tab[1] ? `<div class="tnhead">${card('in your Tournaments', tab)}${card('on aff', mine.aff)}${card('on neg', mine.neg)}</div><p class="note">From rounds in Tournaments (Tabroom).</p>` : ''}</div>`;
}
// One row per tournament, one chip per round: A or N, green for a win, red for a loss, gray with no decision yet.
function sctSidesHTML(hist) {
  if (!hist.length) return '';
  const by = new Map(); for (const h of hist) { if (!by.has(h.tourn)) by.set(h.tourn, []); by.get(h.tourn).push(h); }
  const rnum = h => { const m = String(h.rd).match(/(\d+)/); return /round/i.test(h.rd) && m ? +m[1] : 100; };
  const a = hist.filter(h => h.side === 'aff').length, n = hist.length - a;
  return `<div class="sctsides"><div class="lbl">Side history <span class="note">${a} aff · ${n} neg${hist.length ? ` · ${Math.round(100 * a / hist.length)}% aff` : ''}</span></div>
    <table class="sctsidet"><tbody>${[...by].map(([t, hs]) => `<tr><th>${esc(t)}</th><td>${hs.sort((x, y) => rnum(x) - rnum(y)).map(h => `<span class="scside ${h.side} ${h.win === true ? 'w' : h.win === false ? 'l' : ''}" title="${esc(`${h.rd || h.title}: ${h.side === 'aff' ? 'Aff' : 'Neg'}${h.opp ? ' vs ' + h.opp : ''}${h.win === true ? ', won' : h.win === false ? ', lost' : ''}`)}"><i>${esc(rnum(h) < 100 ? 'R' + rnum(h) : (String(h.rd).match(/^\w/) || ['E'])[0].toUpperCase())}</i>${h.side === 'aff' ? 'A' : 'N'}</span>`).join('')}</td></tr>`).join('')}</tbody></table>
    <p class="note">A = aff, N = neg; green won, red lost. Point at a round for the opponent.</p></div>`;
}
function sctStatsHTML(st) {
  const tot = Object.values(st.types).reduce((a, b) => a + b, 0);
  return `<div class="tnhead"><div class="tnstat"><b>${st.rounds}</b><span>rounds</span></div><div class="tnstat"><b>${st.nAff}</b><span>aff</span></div><div class="tnstat"><b>${st.nNeg}</b><span>neg</span></div>
      <div class="tnstat"><b>${st.affs.length}</b><span>affs</span></div><div class="tnstat"><b>${st.tourns}</b><span>tournaments</span></div></div>
    <div class="tngrid sctstats">
      <div class="tncardx"><div class="lbl">Affs they run (rounds)</div>${sctList(st.affs, 8, 'No aff rounds with cites or a 1AC in the report.')}</div>
      <div class="tncardx"><div class="lbl">Common 2NRs (rounds)</div>${sctList(st.twoNR, 8, st.withReports ? 'No round report names a 2NR.' : 'No round reports to read 2NRs from.')}</div>
      <div class="tncardx"><div class="lbl">Neg positions (rounds read)</div>${sctList(st.neg, 12, 'No neg rounds with cites or a 1NC in the report.')}</div>
      <div class="tncardx"><div class="lbl">Neg by type</div>${tot ? SC_TYPES.filter(([k]) => st.types[k]).map(([k, l]) => `<div class="sctbar"><span>${l}</span><i style="width:${Math.round(100 * st.types[k] / tot)}%"></i><b>${st.types[k]}</b></div>`).join('') : '<p class="note">Nothing to count yet.</p>'}</div>
    </div>
    <p class="note">Counted from the team’s cite titles and round reports (“1AC: …”, “1NC: …”, “2NR: …”). “Add to” puts the neg positions and affs on the sheet’s Neg and Aff sides (in empty cells) with the common 2NRs beside them.</p>`;
}
// What goes on the scouting sheet: the top few of each, with how many rounds.
const scClOf = (st, list, school, team) => ({ list, school, team, at: Date.now(), rounds: st.rounds, affs: st.affs.slice(0, 5).map(x => [x.name, x.n]), twoNR: st.twoNR.slice(0, 5).map(x => [x.name, x.n]), neg: st.neg.slice(0, 8).map(x => [x.name, x.n]) });
const scClTxt = xs => (xs || []).map(([n, c]) => `${n} (${c})`).join(', ');

/* --- openCaselist on the sheet: merged into the Neg and Aff sides --- */
// Filling puts the team's neg positions in an empty New positions cell and its top affs in empty Aff #1–3 cells (never over
// what you typed). The column after them shows the common 2NRs (Neg) or every aff with its rounds (Aff), with a refresh.
function scClTd(r) {
  const k = scu.side === 'aff' ? 'affs' : 'twoNR';
  // a miss shows for a few seconds, then fades (only the Find button stays)
  const miss = r.clMiss && Date.now() - (r.clMissAt || 0) < 6000;
  if (!r.cl) return `<td class="mid sccl">${miss ? `<span class="lbl scmiss" style="animation-delay:${Math.max(0, 4500 - (Date.now() - r.clMissAt))}ms">${esc(r.clMiss)}</span> ` : ''}<button class="link" data-scw="one">Find</button></td>`;
  return `<td class="mid sccl">${esc(scClTxt(r.cl[k])) || '<span class="lbl">none disclosed</span>'}<div class="lbl"><button class="link" data-scw="open" title="See this team in Teams">${r.cl.rounds} rounds</button> · <button class="link" data-scw="one" title="Get it again from openCaselist">${esc(tAgo(r.cl.at))}</button></div></td>`;
}
function scClMerge(r) {
  const names = xs => (xs || []).map(x => x[0]);
  if (!String(r.npos || '').trim() && r.cl.neg.length) r.npos = names(r.cl.neg).join(', ');
  const affs = names(r.cl.affs), have = [1, 2, 3].map(i => String(r['a' + i] || '').trim().toLowerCase());
  for (let i = 1; i <= 3; i++) if (!have[i - 1]) { const a = affs.find(x => !have.includes(x.toLowerCase())); if (a) { r['a' + i] = a; have[i - 1] = a.toLowerCase(); } }
}
// Find a sheet's team on openCaselist: the school by name, then the team by the letters of its code or the debaters' names.
const sctNorm = x => (typeof clNorm === 'function' ? clNorm(x) : String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''));
function sctFindSchool(name) {
  const n = sctNorm(name); if (!n || !sct.schools) return null;
  return sct.schools.find(x => sctNorm(x.display) === n || sctNorm(x.name) === n) || sct.schools.find(x => { const d = sctNorm(x.display); return d.length > 3 && (d.startsWith(n) || n.startsWith(d)); }) || null;
}
function sctFindTeam(row, sc, teams) {
  const rest = String(row.code || '').replace(new RegExp('^\\s*' + (row.school || sc.display).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim();
  const letters = (rest.match(/[A-Za-z]+$/) || [''])[0].toUpperCase();
  const lasts = String(row.entry || '').split(/\s*(?:&|and|,|\/)\s*/i).map(x => x.trim().split(/\s+/).pop().toLowerCase()).filter(Boolean);
  return teams.find(t => letters && t.name.replace(/[^A-Z]/g, '') === letters)
    || teams.find(t => lasts.length && t.debaters.length && lasts.every(l => t.debaters.some(d => d.toLowerCase().endsWith(l))))
    || teams.find(t => letters && t.name.toUpperCase() === letters) || null;
}
let scClBusy = '';
async function scClFill(s, rows) {
  if (typeof CL === 'undefined' || !CL.live || !CL.live.signedIn) return toast('Sign in to openCaselist in Card search first');
  if (!sct.list || !sct.schools) { await sctStart(); if (!sct.schools) return toast(sct.err || 'Couldn’t get the schools from openCaselist'); }
  try { await scClFillRows(s, rows); } finally { scClBusy = ''; save(); scRepaint(); }
}
async function scClFillRows(s, rows) {
  const q = encodeURIComponent; let got = 0, i = 0;
  for (const r of rows) {
    scClBusy = `Filling ${++i} of ${rows.length}…`; scRepaint();
    let sc = r.cl ? { name: r.cl.school } : sctFindSchool(r.school), team = r.cl ? r.cl.team : '';
    if (!sc) { r.clMissAt = Date.now(); r.clMiss = `No school called “${r.school || '?'}” on this caselist`; continue; }
    if (!team) {
      const tr = await api('GET', `./api/caselist/teams?list=${q(sct.list)}&school=${q(sc.name)}`).catch(() => ({}));
      const t = tr.teams && sctFindTeam(r, { ...sc, display: sc.display || r.school }, tr.teams);
      if (!t) { r.clMissAt = Date.now(); r.clMiss = tr.error || `Couldn’t tell which ${sc.display || r.school} team is ${r.code || 'this one'}`; continue; }
      team = t.name;
    }
    const d = await api('GET', `./api/caselist/team?list=${q(r.cl ? r.cl.list : sct.list)}&school=${q(sc.name)}&team=${q(team)}`).catch(e => ({ error: e.message }));
    if (d.signedOut) { CL.live = { signedIn: false }; break; }
    if (d.error || !d.rounds) { r.clMissAt = Date.now(); r.clMiss = d.error || 'openCaselist didn’t answer'; continue; }
    r.cl = scClOf(sctStats(d), r.cl ? r.cl.list : sct.list, sc.name, team); scClMerge(r); delete r.clMiss; got++;
  }
  toast(`Filled ${got} of ${rows.length} team${rows.length === 1 ? '' : 's'} from openCaselist`);
}
document.addEventListener('click', e => {
  if (ui.view !== 'scout') return;
  const a = e.target.closest('[data-scw]')?.dataset.scw; if (!a) return;
  const s = scCur(); if (!s || scClBusy) return;
  if (a === 'all') return scClFill(s, s.teams.filter(r => !r.cl));
  const row = s.teams.find(r => r.id === e.target.closest('[data-scr]')?.dataset.scr); if (!row) return;
  if (a === 'one') return scClFill(s, [row]);
  if (a === 'open' && row.cl) {
    scu.tab = 'teams'; sct.list = row.cl.list; sct.school = (sct.schools || []).find(x => x.name === row.cl.school) || { name: row.cl.school, display: row.school || row.cl.school };
    sct.team = { name: row.cl.team, display: row.cl.team, debaters: String(row.entry || '').split(/\s*&\s*/).filter(Boolean) }; sct.teams = null; sct.data = null; sct.view = 'stats'; sct.find = ''; sct.side = '';
    renderScout(); sctLoad('team');
  }
});
document.addEventListener('click', async e => {
  if (ui.view !== 'scout') return;
  const tb = e.target.closest('[data-seg="sctab"] button'); if (tb) { scu.tab = tb.dataset.v; return renderScout(); }
  if (scu.tab !== 'teams') return;
  const sd = e.target.closest('[data-seg="sctside"] button'); if (sd) { sct.side = sd.dataset.v; return scRepaint(); }
  const sv = e.target.closest('[data-seg="sctview"] button'); if (sv) { sct.view = sv.dataset.v; return scRepaint(); }
  const sch = e.target.closest('[data-sctschool]');
  if (sch) { sct.school = sct.schools.find(x => x.name === sch.dataset.sctschool); sct.teams = null; sct.team = null; return sctLoad('teams'); }
  const tm = e.target.closest('[data-sctteam]');
  if (tm) { sct.team = sct.teams.find(x => x.name === tm.dataset.sctteam); sct.data = null; sct.side = ''; sct.find = ''; sct.open = {}; return sctLoad('team'); }
  const rc = e.target.closest('[data-sctrec]');
  if (rc) {
    const x = sctRecent().find(x => x.list === sct.list && x.school + '/' + x.team === rc.dataset.sctrec); if (!x) return;
    sct.school = (sct.schools || []).find(s => s.name === x.school) || { name: x.school, display: x.schoolD || x.school };
    sct.team = { name: x.team, display: x.teamD || x.team, debaters: [] }; sct.teams = null; sct.data = null; sct.side = ''; sct.find = ''; sct.open = {};
    sctLoad('team'); api('GET', `./api/caselist/teams?list=${encodeURIComponent(sct.list)}&school=${encodeURIComponent(x.school)}`).then(r => { if (r.teams) { sct.teams = r.teams; const t = r.teams.find(t => t.name === x.team); if (t && sct.team && sct.team.name === t.name) { sct.team = t; scRepaint(); } } }).catch(() => { });
    return;
  }
  const more = e.target.closest('[data-sctmore]'); if (more) { sct.open[more.dataset.sctmore] = 1; return scRepaint(); }
  const fl = e.target.closest('[data-sctfile]');
  if (fl) { toast('Downloading…'); try { const r = await api('POST', './api/caselist/file', { path: fl.dataset.sctfile }); toast(r.ok ? 'Saved in Downloads/Podium caselist' : r.signedOut ? 'Sign in to openCaselist again in Card search' : r.error || 'Couldn’t download it'); } catch (err) { toast(err.message); } return; }
  const a = e.target.closest('[data-sct]')?.dataset.sct; if (!a) return;
  if (a === 'signin') { ui.cardSrc = 'live'; go('cards'); return; }
  if (a === 'recheck') { CL.live = null; CL.lists = null; return sctStart(); }
  if (a === 'back') { if (sct.team) { sct.team = null; sct.data = null; if (!sct.teams) sctLoad('teams'); } else { sct.school = null; sct.teams = null; } return scRepaint(); }
  if (a === 'retry' && (typeof CL === 'undefined' || !CL.lists || !CL.lists.length)) { sct.err = ''; return sctStart(); }
  if (a === 'retry') return sctLoad(sct.team ? 'team' : sct.school ? 'teams' : 'schools');
  if (a === 'refresh') return sctLoad('team');
  if (a === 'addsheet') return sctAddToSheet();
});
document.addEventListener('toggle', e => { const d = e.target.closest && e.target.closest('[data-sctcite]'); if (d) sct.open['c' + d.dataset.sctcite] = d.open ? 1 : 0; }, true);
document.addEventListener('input', e => {
  if (ui.view !== 'scout' || scu.tab !== 'teams') return;
  const id = e.target.id; if (id !== 'sctQ' && id !== 'sctFind') return;
  if (id === 'sctQ') { sct.q = e.target.value; if (sct.school) { sct.school = null; sct.team = null; } } else sct.find = e.target.value;
  const at = e.target.selectionStart; scRepaint(); const q = $('#' + id); if (q) { q.focus(); q.setSelectionRange(at, at); }
});
document.addEventListener('change', e => {
  if (ui.view !== 'scout' || e.target.id !== 'sctList') return;
  sct.list = e.target.value; sct.schools = null; sct.school = null; sct.team = null; sct.teams = null; sct.data = null; sctLoad('schools');
});
// Signed in on openCaselist's website in another window: check again when Podium gets focus back.
window.addEventListener('focus', () => { if (ui.view === 'scout' && scu.tab === 'teams' && typeof CL !== 'undefined' && CL.live && !CL.live.signedIn && !CL.live.web) { CL.live = null; sctStart(); } });

/* --- Top teams: the season's Elo leaderboard from Extinction.GG (they welcome reuse with credit and a link) --- */
const SCT_FMT = [['HSPolicy', 'Policy'], ['HSLD', 'LD'], ['HSPF', 'PF'], ['CollegePolicy', 'College policy']];
function sctTopHTML() {
  const fmt = sct.topFmt = sct.topFmt || 'HSPolicy', t = sct.top && sct.top.fmt === fmt ? sct.top : null;
  if (!t && !sct.topBusy) setTimeout(sctTopLoad);
  const q = sct.topQ.trim().toLowerCase(), rows = t && t.teams ? t.teams.filter(x => !q || (x.code + ' ' + x.names + ' ' + x.state).toLowerCase().includes(q)) : [];
  return `<h3 class="scttoph">Top teams</h3>
    <div class="scbar">${seg('sctfmt', SCT_FMT, fmt)}<input id="sctTopQ" class="fsq" type="search" placeholder="Find a ranked team or state" value="${esc(sct.topQ)}" aria-label="Find a ranked team" autocomplete="off">
      <span class="grow"></span><span class="lbl">Elo ranking by <a href="${esc(t && t.source || 'https://extinction.gg')}" target="_blank" rel="noopener">Extinction.GG</a>${t && t.season ? `, ${esc('20' + t.season.slice(0, 2) + '–' + t.season.slice(2))}` : ''}</span></div>
    ${!t ? (sct.topErr ? `<p class="note" role="alert">${esc(sct.topErr)} <button class="link" data-sct="topretry">Try again</button></p>` : '<p class="note"><span class="egspin"></span> Getting the rankings…</p>')
      : `<div class="scwrap"><table class="tntab scttop"><thead><tr><th>#</th><th>Team</th><th>Debaters</th><th>State</th><th>TOC bids</th><th>Elo</th><th></th></tr></thead><tbody>
      ${rows.map(x => `<tr><td>${x.rank}</td><td><button class="link sctcode" data-scttop="${x.rank}" data-sctview="stats" title="Open ${esc(x.team)}’s profile: their stats and openCaselist wiki"><b>${esc(x.team)}</b></button></td><td>${esc(x.names)}</td><td>${esc(x.state)}</td><td>${x.bids || ''}</td><td>${x.elo || ''}</td>
        <td class="sctact"><button class="link" data-scttop="${x.rank}" title="Find this team’s openCaselist wiki">Wiki</button>${x.url ? ` · <a class="link" href="${esc(x.url)}" target="_blank" rel="noopener">Record ↗</a>` : ''}</td></tr>`).join('')}
      </tbody></table></div>${rows.length ? '' : '<p class="note">No ranked team matches.</p>'}<p class="note">The top ${t.teams.length} by Extinction.GG’s Elo over this season’s TOC bid tournaments. Updated every few hours.</p>`}`;
}
async function sctTopLoad() {
  const fmt = sct.topFmt || 'HSPolicy'; sct.topBusy = true; sct.topErr = '';
  try { const r = await api('GET', './api/caselist/top?fmt=' + fmt); if (r.error) sct.topErr = r.error; else if (fmt === sct.topFmt) sct.top = r; }
  catch (e) { sct.topErr = e.message; }
  sct.topBusy = false;
  if (ui.view === 'scout' && scu.tab === 'teams') scRepaint();
}
// A ranked team → its openCaselist wiki: "Whitney Young BM" = school + the debaters' initials, matched like a sheet row.
async function sctOpenRanked(x, view) {
  if (typeof CL === 'undefined' || !CL.live || !CL.live.signedIn) return toast('Sign in to openCaselist in Card search to see their wiki');
  if (!sct.schools) { await sctStart(); if (!sct.schools) return toast(sct.err || 'Couldn’t get the schools from openCaselist'); }
  const school = x.school || x.team.replace(/\s+\S+$/, ''), row = { school, code: x.team, entry: x.names.replace(/\s+and\s+/, ' & ') };
  const sc = sctFindSchool(school); if (!sc) return toast(`No school called “${school}” on this caselist`);
  const tr = await api('GET', `./api/caselist/teams?list=${encodeURIComponent(sct.list)}&school=${encodeURIComponent(sc.name)}`).catch(e => ({ error: e.message }));
  const t = tr.teams && sctFindTeam(row, sc, tr.teams); if (!t) return toast(tr.error || `Couldn’t find ${x.team} among ${sc.display}’s teams`);
  scu.tab = 'teams'; Object.assign(sct, { school: sc, teams: tr.teams, team: t, data: null, side: '', find: '', open: {}, view: view || 'wiki' });
  scRepaint(); sctLoad('team');
}
document.addEventListener('click', e => {
  if (ui.view !== 'scout' || scu.tab !== 'teams') return;
  const f = e.target.closest('[data-seg="sctfmt"] button'); if (f) { sct.topFmt = f.dataset.v; sct.topErr = ''; return scRepaint(); }
  if (e.target.closest('[data-sct="topretry"]')) { sct.topErr = ''; sct.top = null; return scRepaint(); }
  const o = e.target.closest('[data-scttop]'); if (o) { const x = sct.top && sct.top.teams.find(t => String(t.rank) === o.dataset.scttop); if (x) sctOpenRanked(x, o.dataset.sctview); }
});
document.addEventListener('input', e => {
  if (ui.view !== 'scout' || e.target.id !== 'sctTopQ') return;
  sct.topQ = e.target.value; const at = e.target.selectionStart; scRepaint(); const q = $('#sctTopQ'); if (q) { q.focus(); q.setSelectionRange(at, at); }
});

// A team's name anywhere (RFDs first) opens its profile in Scouting → Teams: openCaselist stats, with the wiki one tab over.
const sctLooksTeam = s => /\S\s+(?:[A-Z]{2,4}|[A-Z][a-z][A-Z][a-z])$/.test(String(s || '').trim());
const teamLink = name => sctLooksTeam(name) ? `<button class="link sctprof" data-teamprof="${esc(name)}" title="Team profile">${esc(name)}</button>` : esc(name);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-teamprof]'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); if (e.target.closest('#drawer')) closeDrawer();
  scu.tab = 'teams'; go('scout'); sctOpenRanked({ team: b.dataset.teamprof.trim(), names: '' }, 'stats');
}, true);
