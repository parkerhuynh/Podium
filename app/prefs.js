/* ---------------- Judge prefs: rank the judges at each tournament, and keep a record of every judge you've preffed ---------------- */
// One pref sheet per tournament. Paste the judge list (from Tabroom or a spreadsheet), then either put each judge in a
// tier (1, 2, 3… and an optional strike tier, with the tournament's limits checked as you go) or rank them all in order
// (ordinals, with the running share of rounds). Every sheet feeds the judge database, so the next tournament can start
// from what you thought last time. Everything runs in the app: no AI, no account.
VIEWS.push('prefs');
ICONS.gavel = '<path d="M14.5 3.5l6 6M12 6l6 6M9.5 8.5l6 6M13 4.5 6 11.5M19.5 11 12.5 18M9 14l-6 6"/><path d="M3 21h9"/>';
const pu = ui.prefs = ui.prefs || { id: '', q: '', sort: 'pref', only: '', dq: '', dsort: 'name', dtag: '', sel: '' };
pu.pick = new Set(); pu.dpick = new Set(); // ticked judges: on the sheet (ids) and in All judges (keys)
const PF_QUOTA = [['none', 'No limits'], ['pr', '% of rounds'], ['pj', '% of judges'], ['r', 'Number of rounds'], ['j', 'Number of judges']];
const PF_COLS = [['school', 'School'], ['rounds', 'Rounds'], ['past', 'Past prefs'], ['notes', 'Notes'], ['conflict', 'Conflict']];
const pfSheets = () => (S.prefSheets = S.prefSheets || []);
const pfPeople = () => (S.judges = S.judges || []);
const pfCur = () => pfSheets().find(s => s.id === pu.id);
const pfKey = (first, last) => `${first || ''} ${last || ''}`.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const pfName = j => `${j.first || ''} ${j.last || ''}`.trim() || 'Unnamed judge';
const pfPerson = key => pfPeople().find(p => p.id === key);
const pfNum = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };

/* --- settings: every new sheet starts from the defaults, which you can change --- */
function pfDefaults() {
  const d = (S.settings || {}).prefDefaults;
  return JSON.parse(JSON.stringify(d || { mode: 'tiers', tiers: [1, 2, 3, 4, 5, 6].map(n => ({ label: String(n), min: '', max: '' })), strike: true, quota: 'none', cumul: false, rankIn: false, cumPct: true, cuts: 0, cols: { school: true, rounds: true, past: true, notes: true, conflict: true } }));
}
function pfNew(vals) {
  const s = Object.assign(pfDefaults(), { id: uid(), name: '', date: '', tournId: '', judges: [], created: Date.now() }, vals || {});
  pfSheets().unshift(s); return s;
}
const pfLevels = s => s.tiers.length + (s.strike ? 1 : 0);
const pfTierName = (s, t) => t === 'S' ? 'Strike' : t ? ((s.tiers[t - 1] || {}).label || String(t)) : 'Not placed';
const pfTierLong = (s, t) => t === 'S' ? 'Strike' : t ? (/^\d+$/.test(pfTierName(s, t)) ? 'Tier ' + pfTierName(s, t) : pfTierName(s, t)) : 'Not placed';
// A judge's place in the sheet, from 100 (top of the sheet) to 0 (bottom or struck), so sheets with different
// numbers of tiers, or ordinals, can be compared. Null when the judge isn't placed or is a conflict.
function pfRanked(s) { return s.judges.filter(j => !j.conflict && j.tier !== 'S'); }
function pfScore(s, j) {
  if (j.conflict) return null;
  if (j.tier === 'S') return 0;
  if (s.mode === 'ordinal') { const r = pfRanked(s), i = r.indexOf(j); return r.length < 2 ? 100 : Math.round(100 * (1 - i / (r.length - 1))); }
  if (!j.tier) return null;
  const L = pfLevels(s); return L < 2 ? 100 : Math.round(100 * (1 - (j.tier - 1) / (L - 1)));
}
function pfPlace(s, j) {
  if (j.conflict) return 'Conflict';
  if (s.mode === 'ordinal') { if (j.tier === 'S') return 'Strike'; const r = pfRanked(s); return `${ordinal(r.indexOf(j) + 1)} of ${r.length}`; }
  return j.tier ? (j.tier === 'S' ? 'Strike' : `${pfTierLong(s, j.tier)} of ${s.tiers.length}`) : 'Not placed';
}
const pfRounds = j => j.rounds === '' || j.rounds == null ? 1 : pfNum(j.rounds);
const pfHasRounds = s => s.judges.some(j => j.rounds !== '' && j.rounds != null);

/* --- the judge database: everyone on any of your sheets, plus judges you added by hand --- */
function pfHistory(key, except) {
  const out = [];
  for (const s of pfSheets()) {
    if (s === except) continue;
    const j = s.judges.find(x => pfKey(x.first, x.last) === key); if (!j) continue;
    out.push({ s, j, score: pfScore(s, j), place: pfPlace(s, j) });
  }
  return out.sort((a, b) => (b.s.date || '').localeCompare(a.s.date || '') || (b.s.created || 0) - (a.s.created || 0));
}
function pfDb() {
  const M = new Map();
  const get = (key, first, last) => { if (!M.has(key)) M.set(key, { key, first, last, school: '', hist: [] }); return M.get(key); };
  for (const p of pfPeople()) { const e = get(p.id, p.first, p.last); e.school = p.school || ''; }
  for (const s of pfSheets()) for (const j of s.judges) {
    const key = pfKey(j.first, j.last); if (!key) continue;
    const e = get(key, j.first, j.last);
    e.hist.push({ s, j, score: pfScore(s, j), place: pfPlace(s, j) });
  }
  for (const e of M.values()) {
    e.hist.sort((a, b) => (b.s.date || '').localeCompare(a.s.date || '') || (b.s.created || 0) - (a.s.created || 0));
    if (e.hist.length) { e.school = e.hist[0].j.school || e.school; e.first = e.hist[0].j.first; e.last = e.hist[0].j.last; }
    const sc = e.hist.map(h => h.score).filter(x => x != null);
    e.avg = sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null;
    e.conflicts = e.hist.filter(h => h.j.conflict).length;
    const p = pfPerson(e.key) || {}; e.tags = p.tags || []; e.notes = p.notes || ''; e.url = p.url || '';
  }
  return [...M.values()];
}
const pfParadigm = (first, last) => `https://www.tabroom.com/index/paradigm.html?search_first=${encodeURIComponent(first || '')}&search_last=${encodeURIComponent(last || '')}`;
const pfBar = sc => sc == null ? '<span class="lbl">–</span>' : `<span class="pfbar" title="${sc} out of 100: where they sat on your sheets, 100 is the top"><span class="pftrack"><i style="width:${Math.max(3, sc)}%"></i></span><b>${sc}</b></span>`;

/* --- reading what you paste: Tabroom's judge list, a spreadsheet, or one name per line --- */
// Text to rows of cells: tabs (copied tables), CSV (a Google Sheet or a downloaded file), or columns lined up with
// spaces (a PDF's text).
function pfCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"' && !cell) q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
// A PDF's text keeps the table's columns lined up with spaces, but a long cell can leave one space before the next.
// Find the gaps that are blank on (nearly) every line from the header down, and cut every line at those.
function pfColumns(lines) {
  const hi = Math.max(0, lines.findIndex(l => /\b(first|name|judge)\b/i.test(l) && /\S\s{2,}\S/.test(l)));
  const body = lines.slice(hi), W = Math.max(...body.map(l => l.length)), need = Math.ceil(body.length * 0.9);
  const blank = Array.from({ length: W }, (_, x) => body.filter(l => !l[x] || l[x] === ' ').length >= need);
  const cols = []; let st = -1;
  for (let x = 0; x <= W; x++) { if (x < W && !blank[x]) { if (st < 0) st = x; } else if (st >= 0) { cols.push([st, x]); st = -1; } }
  if (cols.length < 2) return lines.map(l => l.trim().split(/\s{2,}/));
  const cut = l => { // cut at each column's start, moved back to a space if it lands inside a word
    const at = [0]; for (let i = 1; i < cols.length; i++) { let b = cols[i][0]; while (b > at[i - 1] + 1 && l[b - 1] && l[b - 1] !== ' ' && l[b] && l[b] !== ' ') b--; at.push(b); }
    return at.map((a, i) => l.slice(a, at[i + 1]).trim());
  };
  return [...lines.slice(0, hi).map(l => [l.trim()]), ...body.map(cut)];
}
function pfTable(text) {
  const t = String(text || '').replace(/\r\n?/g, '\n'), lines = t.split('\n').filter(l => l.trim());
  if (!lines.length) return [];
  let rows;
  if (lines.some(l => l.includes('\t'))) rows = lines.map(l => l.split('\t'));
  else if (lines.filter(l => (l.match(/,/g) || []).length >= 2).length > lines.length / 2) rows = pfCsv(t);
  else if (lines.filter(l => /\S\s{2,}\S/.test(l)).length > lines.length / 2) rows = pfColumns(lines);
  else rows = lines.map(l => [l]);
  rows = rows.map(r => r.map(c => String(c ?? '').trim()));
  while (rows.length && rows[rows.length - 1].every(c => !c)) rows.pop();
  return rows.filter(r => r.some(c => c));
}
// Which row is the header (a PDF or sheet can have a title above it), and which column is which.
function pfCols(rows) {
  for (let k = 0; k < Math.min(rows.length, 12); k++) {
    const h = rows[k].map(c => c.toLowerCase()), col = re => h.findIndex(c => re.test(c));
    const c = { at: k, fi: col(/^first/), li: col(/^last/), ni: col(/^(name|judge|judge name)$/), si: col(/school|institution|team|affiliation/), ri: col(/^(rounds|rds|obligation|oblig)/),
      ti: col(/^(pref|tier|rating|category|bucket)/), oi: col(/^(ordinal|rank|ranking|order)/), xi: col(/^(notes?|comments?)/), mn: col(/^min/), mx: col(/^max/) };
    if (c.fi >= 0 || c.ni >= 0) return c;
  }
  return { at: -1, fi: -1, li: -1, ni: -1, si: -1, ri: -1, ti: -1, oi: -1, xi: -1, mn: -1, mx: -1 };
}
function pfParse(text) {
  const rows = pfTable(text); if (!rows.length) return [];
  let { at, fi, li, ni, si, ri, ti, oi, xi } = pfCols(rows);
  const header = at >= 0;
  const body = header ? rows.slice(at + 1) : rows;
  if (!header) { // no header row: guess from the shape
    const w = Math.max(...rows.map(r => r.length));
    if (w >= 4 && rows.every(r => r.length < 4 || /^\d*$/.test(r[3]))) { fi = 0; li = 1; si = 2; ri = 3; ti = w > 4 ? 4 : -1; }
    else if (w >= 3 && rows.every(r => r.length < 3 || /^\d*$/.test(r[2]))) { ni = 0; si = 1; ri = 2; }
    else if (w >= 2) { ni = 0; si = 1; }
    else ni = 0;
  }
  const out = [];
  for (const r of body) {
    let first = fi >= 0 ? r[fi] || '' : '', last = li >= 0 ? r[li] || '' : '', school = si >= 0 ? r[si] || '' : '';
    if (ni >= 0) {
      let n = r[ni] || '';
      if (!header && si < 0) { // one column: "Name (School)", "Name - School", "Name, School"
        const m = n.match(/^(.*?)\s*(?:\(([^)]*)\)|\s[-–—|]\s(.*)|,\s*(.*))$/);
        if (m) { n = m[1]; school = (m[2] || m[3] || m[4] || '').trim(); }
      }
      if (/,/.test(n) && n.split(',').length === 2) { const [a, b] = n.split(','); n = b.trim() + ' ' + a.trim(); } // "Last, First"
      const parts = n.trim().split(/\s+/); last = parts.length > 1 ? parts.pop() : ''; first = parts.join(' ');
    }
    if (!first && !last) continue;
    if (/^(first|name|judge)$/i.test(first)) continue;
    const t = ti >= 0 ? String(r[ti] || '').trim() : '', o = oi >= 0 ? pfNum(r[oi]) : 0;
    out.push({ first, last, school, rounds: ri >= 0 && r[ri] !== '' && r[ri] != null ? pfNum(r[ri]) : '', tier: /^s(trike)?$|^x$/i.test(t) ? 'S' : /^\d+$/.test(t) ? +t : 0, ord: o, notes: xi >= 0 ? r[xi] || '' : '' });
  }
  // a "Rank" column that only a few rows fill is something else (like a key for a tier table beside the list)
  if (out.filter(x => x.ord > 0).length < out.length / 2) out.forEach(x => x.ord = 0);
  return out;
}
// What an imported sheet says about the tournament's setup: tiers or ordinals, how many tiers, strikes, and any
// min/max table next to the judges (like a "Judges · Rounds · Min · Max" block, one row per tier).
function pfGuess(text) {
  const rows = pfTable(text), judges = pfParse(text), c = pfCols(rows), g = {};
  if (!judges.length) return { judges, g };
  const tiers = judges.map(j => j.tier).filter(t => typeof t === 'number' && t > 0);
  if (tiers.length) { g.mode = 'tiers'; g.n = Math.min(20, Math.max(...tiers)); g.rankIn = judges.some(j => j.ord > 0); }
  else if (judges.some(j => j.ord)) g.mode = 'ordinal';
  if (judges.some(j => j.tier === 'S')) g.strike = true;
  if (g.mode === 'tiers' && c.at >= 0 && (c.mn >= 0 || c.mx >= 0)) {
    const lim = rows.slice(c.at + 1, c.at + 1 + g.n).map(r => ({ min: c.mn >= 0 ? (r[c.mn] || '').replace(/%$/, '') : '', max: c.mx >= 0 ? (r[c.mx] || '').replace(/%$/, '') : '' }));
    const vals = lim.flatMap(l => [l.min, l.max]).filter(v => v !== '' && isFinite(+v)).map(Number);
    if (vals.length) {
      const pct = rows.slice(c.at + 1, c.at + 1 + g.n).some(r => [r[c.mn], r[c.mx]].some(v => /%$/.test(v || '')));
      g.limits = lim; g.quota = pct || (Math.max(...vals) <= 100 && lim.reduce((a, l) => a + (+l.min || 0), 0) <= 100) ? 'pr' : 'r';
    }
  }
  return { judges, g };
}
function pfAddJudges(s, list) {
  let added = 0, updated = 0;
  for (const x of list) {
    const key = pfKey(x.first, x.last); if (!key) continue;
    const old = s.judges.find(j => pfKey(j.first, j.last) === key);
    const tier = x.tier === 'S' ? (s.strike ? 'S' : 0) : x.tier && x.tier <= s.tiers.length ? x.tier : 0;
    if (old) { if (x.school) old.school = x.school; if (x.rounds !== '') old.rounds = x.rounds; if (tier) old.tier = tier; if (x.notes) old.notes = x.notes; if (x.ord) old.ord = x.ord; updated++; continue; }
    s.judges.push({ id: uid(), first: x.first, last: x.last, school: x.school || '', rounds: x.rounds, tier, conflict: false, notes: x.notes || '', ord: x.ord || 0 });
    added++;
  }
  // pasted ordinals put the list in that order
  if (list.some(x => x.ord)) s.judges.sort((a, b) => (a.ord || 1e9) - (b.ord || 1e9));
  s.judges.forEach(j => delete j.ord);
  return { added, updated };
}

/* --- tier limits --- */
function pfSummary(s) {
  const live = s.judges.filter(j => !j.conflict), totR = live.reduce((a, j) => a + pfRounds(j), 0), totJ = live.length;
  const lv = [...s.tiers.map((t, i) => i + 1), ...(s.strike ? ['S'] : [])];
  let cj = 0, cr = 0;
  const rows = lv.map((t, i) => {
    const js = live.filter(j => j.tier === t), r = js.reduce((a, j) => a + pfRounds(j), 0);
    cj += js.length; cr += r;
    const lim = t === 'S' ? s.strikeLim || {} : s.tiers[i];
    const cnt = s.quota === 'pr' || s.quota === 'r' ? (s.cumul ? cr : r) : (s.cumul ? cj : js.length);
    const val = s.quota === 'pr' ? (totR ? 100 * cnt / totR : 0) : s.quota === 'pj' ? (totJ ? 100 * cnt / totJ : 0) : cnt;
    const min = lim.min === '' || lim.min == null ? null : pfNum(lim.min), max = lim.max === '' || lim.max == null ? null : pfNum(lim.max);
    const st = s.quota === 'none' || (min == null && max == null) ? '' : min != null && val < min - 1e-9 ? 'under' : max != null && val > max + 1e-9 ? 'over' : 'ok';
    return { t, n: js.length, r, pr: totR ? Math.round(100 * r / totR) : 0, val, min, max, st };
  });
  return { rows, totR, totJ, open: live.filter(j => !j.tier).length };
}
const pfUnit = s => s.quota === 'pr' || s.quota === 'pj' ? '%' : s.quota === 'r' ? ' rds' : s.quota === 'j' ? ' judges' : '';
const pfFmt = v => Math.round(v * 10) / 10;

/* --- drawing it --- */
function renderPrefs() {
  const v = $('#v-prefs'), list = pfSheets();
  if (pu.id && pu.id !== 'db' && !pfCur()) pu.id = '';
  if (!pu.id) pu.id = list.length ? list[0].id : 'db';
  const s = pfCur(), db = pu.id === 'db';
  v.innerHTML = `<header class="vh"><div><div class="lbl">Rank the judges at each tournament</div><h1>Judge prefs</h1></div>
      <div class="row">${list.length ? '<button class="btn" data-pf="managesheets">Delete sheets</button>' : ''}<button class="btn" data-pf="defaults">Defaults</button><button class="btn solid" data-pf="new">New pref sheet</button></div></header>
    <div class="tnlist" role="tablist">${list.map(x => `<button class="chip ${x.id === pu.id ? 'on' : ''}" data-pfopen="${x.id}">${esc(x.name || 'Untitled')}${x.date ? ` <span class="lbl">${esc(x.date.slice(5).replace('-', '/'))}</span>` : ''}</button>`).join('')}
      <button class="chip ${db ? 'on' : ''}" data-pfopen="db">All judges</button></div>
    <div id="pfBody">${db ? pfDbHTML() : s ? pfSheetHTML(s) : ''}</div>`;
  if (!db && pu.sel) { const r = $(`#v-prefs tr[data-pj="${pu.sel}"]`); if (r) r.classList.add('sel'); }
}
function pfSheetHTML(s) {
  const sm = pfSummary(s), c = s.cols || {}, tiers = s.mode === 'tiers', link = s.tournId && (typeof tourns === 'function' ? tourns() : []).find(t => t.id === s.tournId);
  const head = `<div class="tnhead">
      <div class="tnstat"><b>${s.judges.length}</b><span>judges</span></div>
      ${pfHasRounds(s) ? `<div class="tnstat"><b>${sm.totR}</b><span>rounds</span></div>` : ''}
      ${tiers ? `<div class="tnstat ${sm.open ? '' : 'me'}"><b>${s.judges.length - sm.open - s.judges.filter(j => j.conflict && !j.tier).length}</b><span>placed · ${sm.open} to go</span></div>` : ''}
      <div class="tnstat"><b>${tiers ? s.tiers.length + (s.strike ? '+S' : '') : '1–' + pfRanked(s).length}</b><span>${tiers ? 'tiers' : 'ordinals'}</span></div>
      <span class="grow"></span>
      ${link ? `<button class="link" data-pf="tourn">${esc(link.name)} ↗</button>` : ''}
      <button class="link" data-pf="paste">Paste judges</button>
      <button class="link" data-pf="add">Add a judge</button>
      ${link && pfRoundJudges(link).length ? '<button class="link" data-pf="fromtourn">Judges from pairings</button>' : ''}
      <button class="link" data-pf="fill" title="Place judges you haven't placed yet from where you put them at other tournaments">Fill from past prefs</button>
      <button class="link" data-pf="export">Export</button>
      <button class="link" data-pf="settings">Sheet settings</button>
      <button class="link" data-pf="delsheet">Delete sheet</button>
    </div>`;
  if (!s.judges.length) return head + `<div class="emptyx"><b>No judges on this sheet yet.</b><span>Copy the judge list from the tournament’s Tabroom pref page (or a spreadsheet) and paste it here. First, last, school and rounds come across; tiers and ordinals too, if the list has them.</span>
    <div class="actions"><button class="btn solid" data-pf="paste">Paste judges</button><button class="btn" data-pf="add">Add one by hand</button><button class="btn" data-pf="settings">Tiers or ordinals?</button></div></div>`;
  return head + (tiers ? pfLimitsHTML(s, sm) : '') + `<div class="pftools">
      <input id="pfQ" type="search" placeholder="Find a judge or school" value="${esc(pu.q)}" aria-label="Find a judge">
      ${seg('pfsort', [['pref', tiers ? 'By tier' : 'By rank'], ['name', 'Name'], ['school', 'School'], ['rounds', 'Rounds'], ['past', 'Past prefs']], pu.sort)}
      ${tiers ? seg('pfonly', [['', 'All'], ['open', 'Not placed'], ['conflict', 'Conflicts']], pu.only) : seg('pfonly', [['', 'All'], ['conflict', 'Conflicts']], pu.only)}
      <span class="grow"></span>${pu.pick.size ? `<span class="pfpickbar"><b>${pu.pick.size} ticked</b><button class="btn" data-pf="rmpicked">Remove from sheet</button><button class="link" data-pf="unpick">Clear</button></span>` : `<span class="lbl pfkeys">${tiers ? `Click a row, then 1–${Math.min(9, s.tiers.length)}${s.strike ? ', S to strike' : ''}, 0 to clear` : 'Drag rows, or click one and use Alt+↑ ↓'}</span>`}
    </div>${pfTableHTML(s, c)}`;
}
function pfLimitsHTML(s, sm) {
  const q = s.quota !== 'none', u = pfUnit(s);
  return `<table class="tntab pflimits"><thead><tr><th>Tier</th><th>Judges</th>${pfHasRounds(s) ? '<th>Rounds</th><th>Share of rounds</th>' : '<th>Share of judges</th>'}${q ? `<th>${s.cumul ? 'Through this tier' : 'Counts'}</th><th>Limit</th><th></th>` : ''}</tr></thead><tbody>
    ${sm.rows.map(r => `<tr class="${r.st}"><td><b>${esc(pfTierLong(s, r.t))}</b></td><td>${r.n}</td>${pfHasRounds(s) ? `<td>${r.r}</td><td>${pfMini(r.pr)}</td>` : `<td>${pfMini(sm.totJ ? Math.round(100 * r.n / sm.totJ) : 0)}</td>`}
      ${q ? `<td>${pfFmt(r.val)}${u}</td><td>${r.min != null ? 'at least ' + r.min + u : ''}${r.min != null && r.max != null ? ', ' : ''}${r.max != null ? 'at most ' + r.max + u : ''}${r.min == null && r.max == null ? '<span class="lbl">none</span>' : ''}</td>
      <td>${r.st === 'under' ? '<span class="pfst bad">Too few</span>' : r.st === 'over' ? '<span class="pfst bad">Too many</span>' : r.st === 'ok' ? '<span class="pfst ok">OK</span>' : ''}</td>` : ''}</tr>`).join('')}
    ${sm.open ? `<tr class="pfopen"><td>Not placed</td><td>${sm.open}</td><td colspan="5"></td></tr>` : ''}
    </tbody></table>${q ? '' : '<p class="note pfhint">Tournaments often limit how many judges or rounds go in each tier. Set the limits in <button class="link" data-pf="settings">Sheet settings</button> and this table checks them.</p>'}`;
}
const pfMini = p => `<span class="pfbar sm"><span class="pftrack"><i style="width:${Math.max(1, p)}%"></i></span><b>${p}%</b></span>`;
function pfRows(s) {
  const q = pu.q.trim().toLowerCase(), idx = new Map(s.judges.map((j, i) => [j, i]));
  let js = s.judges.filter(j => !q || `${pfName(j)} ${j.school} ${j.notes}`.toLowerCase().includes(q));
  if (pu.only === 'open') js = js.filter(j => !j.tier && !j.conflict);
  if (pu.only === 'conflict') js = js.filter(j => j.conflict);
  const past = new Map(); const pastOf = j => { if (!past.has(j)) { const h = pfHistory(pfKey(j.first, j.last), s).map(x => x.score).filter(x => x != null); past.set(j, h.length ? h.reduce((a, b) => a + b, 0) / h.length : -1); } return past.get(j); };
  const tierOrd = j => j.conflict ? 1e6 : j.tier === 'S' ? 1e5 : !j.tier ? (s.mode === 'tiers' ? -1 : 0) : j.tier;
  const by = { pref: (a, b) => tierOrd(a) - tierOrd(b) || idx.get(a) - idx.get(b), name: (a, b) => (a.last || '').localeCompare(b.last || '') || (a.first || '').localeCompare(b.first || ''), school: (a, b) => (a.school || '').localeCompare(b.school || '') || (a.last || '').localeCompare(b.last || ''), rounds: (a, b) => pfRounds(b) - pfRounds(a) || idx.get(a) - idx.get(b), past: (a, b) => pastOf(b) - pastOf(a) || idx.get(a) - idx.get(b) };
  return js.sort(by[pu.sort] || by.pref);
}
function pfTableHTML(s, c) {
  const tiers = s.mode === 'tiers', rows = pfRows(s), drag = pu.sort === 'pref' && !pu.q.trim() && !pu.only, ranked = pfRanked(s), sm = pfSummary(s);
  const lv = [...s.tiers.map((t, i) => i + 1), ...(s.strike ? ['S'] : [])];
  const ncol = 4 + (c.school ? 1 : 0) + (c.rounds ? 1 : 0) + (!tiers && s.cumPct ? 1 : 0) + (c.past ? 1 : 0) + (c.notes ? 1 : 0) + (c.conflict ? 1 : 0) + (tiers && s.rankIn ? 1 : 0);
  let cum = 0, cutAt = +s.cuts || 0, nextCut = cutAt, group = null;
  const out = [];
  for (const j of rows) {
    if (drag) { // group headings: a tier, or ordinals' strikes and conflicts
      const g = j.conflict ? 'C' : tiers ? (j.tier || 0) : j.tier === 'S' ? 'S' : 'R';
      if (g !== group) {
        group = g;
        const r = sm.rows.find(x => x.t === g);
        const lab = g === 'C' ? 'Conflicts' : g === 'S' ? 'Strike' : g === 'R' ? '' : g === 0 ? 'Not placed yet' : pfTierLong(s, g);
        if (lab) out.push(`<tr class="pfgrp" data-pfg="${g}"><td colspan="${ncol}"><b>${esc(lab)}</b>${r ? ` <span class="lbl">${r.n} judge${r.n === 1 ? '' : 's'}${pfHasRounds(s) ? ` · ${r.r} rounds · ${r.pr}%` : ''}</span>` : ''}</td></tr>`);
      }
    }
    const rank = ranked.indexOf(j);
    if (!tiers && rank >= 0) {
      cum += pfRounds(j);
      const pct = sm.totR ? 100 * cum / sm.totR : 0;
      if (drag && cutAt > 0) while (nextCut < 100 && pct - 100 * pfRounds(j) / (sm.totR || 1) >= nextCut - 1e-9) { out.push(`<tr class="pfcut"><td colspan="${ncol}"><span>${nextCut}% of rounds</span></td></tr>`); nextCut += cutAt; }
      j._cum = Math.round(pct);
    }
    const h = c.past ? pfHistory(pfKey(j.first, j.last), s) : [];
    const hs = h.map(x => x.score).filter(x => x != null), avg = hs.length ? Math.round(hs.reduce((a, b) => a + b, 0) / hs.length) : null;
    out.push(`<tr data-pj="${j.id}" tabindex="0" class="${j.conflict ? 'conf' : ''}" ${drag ? 'draggable="true"' : ''}>
      <td class="pfh"><input type="checkbox" class="pfpick" data-pfpick ${pu.pick.has(j.id) ? 'checked' : ''} aria-label="Tick ${esc(pfName(j))}">${drag ? '<span class="pfgrip" aria-hidden="true">⋮⋮</span>' : ''}${!tiers ? (rank >= 0 ? `<input class="pfrank" data-pff="rank" type="number" min="1" max="${ranked.length}" value="${rank + 1}" aria-label="Rank">` : '<span class="lbl">–</span>') : ''}</td>
      <td class="pfn"><button class="link" data-pf="judge">${esc(pfName(j))}</button></td>
      ${c.school ? `<td class="pfsch">${esc(j.school)}</td>` : ''}
      ${c.rounds ? `<td><input class="pfrd" data-pff="rounds" type="number" min="0" value="${esc(j.rounds)}" aria-label="Rounds"></td>` : ''}
      <td>${tiers || s.strike ? `<select data-pff="tier" aria-label="Tier">${tiers ? '<option value="0">–</option>' : '<option value="0">Ranked</option>'}${tiers ? lv.filter(t => t !== 'S').map(t => `<option value="${t}" ${j.tier === t ? 'selected' : ''}>${esc(pfTierName(s, t))}</option>`).join('') : ''}${s.strike ? `<option value="S" ${j.tier === 'S' ? 'selected' : ''}>Strike</option>` : ''}</select>` : ''}</td>
      ${tiers && s.rankIn ? `<td class="lbl">${j.tier && j.tier !== 'S' && !j.conflict ? '#' + (s.judges.filter(x => x.tier === j.tier && !x.conflict).indexOf(j) + 1) : ''}</td>` : ''}
      ${!tiers && s.cumPct ? `<td class="lbl" title="Share of all rounds covered by judges ranked this high or higher">${rank >= 0 ? j._cum + '%' : ''}</td>` : ''}
      ${c.past ? `<td>${h.length ? `<span title="${esc(h.map(x => `${x.s.name || 'Untitled'}: ${x.place}`).join('\n'))}">${pfBar(avg)} <span class="lbl">${h.length}×</span></span>` : '<span class="lbl">new</span>'}</td>` : ''}
      ${c.notes ? `<td class="pfnote"><input data-pff="notes" value="${esc(j.notes)}" placeholder="Notes" aria-label="Notes"></td>` : ''}
      ${c.conflict ? `<td><label class="pfconf" title="You can’t have this judge (coach, former teammate…)"><input type="checkbox" data-pff="conflict" ${j.conflict ? 'checked' : ''}> Conflict</label></td>` : ''}
      <td class="pfact">${drag ? '<button class="iconbtn" data-pf="up" title="Move up" aria-label="Move up">↑</button><button class="iconbtn" data-pf="down" title="Move down" aria-label="Move down">↓</button>' : ''}<button class="iconbtn" data-pf="rm" title="Remove from this sheet" aria-label="Remove">×</button></td></tr>`);
  }
  if (!rows.length) out.push(`<tr><td colspan="${ncol}" class="lbl">No judges match.</td></tr>`);
  return `<table class="tntab pftab ${drag ? 'drag' : ''}"><thead><tr><th><input type="checkbox" class="pfpick" data-pfpickall ${rows.length && rows.every(j => pu.pick.has(j.id)) ? 'checked' : ''} aria-label="Tick every judge shown" title="Tick every judge shown">${tiers ? '' : ' Rank'}</th><th>Judge</th>${c.school ? '<th>School</th>' : ''}${c.rounds ? '<th>Rounds</th>' : ''}<th>${tiers ? 'Tier' : s.strike ? 'Strike' : ''}</th>${tiers && s.rankIn ? '<th>In tier</th>' : ''}${!tiers && s.cumPct ? '<th>Rounds so far</th>' : ''}${c.past ? '<th>Past prefs</th>' : ''}${c.notes ? '<th>Notes</th>' : ''}${c.conflict ? '<th></th>' : ''}<th></th></tr></thead><tbody>${out.join('')}</tbody></table>`;
}
function pfDbHTML() {
  const all = pfDb(), tags = [...new Set(all.flatMap(e => e.tags))].sort();
  const q = pu.dq.trim().toLowerCase();
  let list = all.filter(e => (!q || `${e.first} ${e.last} ${e.school} ${e.notes} ${e.tags.join(' ')}`.toLowerCase().includes(q)) && (!pu.dtag || e.tags.includes(pu.dtag)));
  const by = { name: (a, b) => (a.last || '').localeCompare(b.last || '') || (a.first || '').localeCompare(b.first || ''), avg: (a, b) => (b.avg ?? -1) - (a.avg ?? -1), times: (a, b) => b.hist.length - a.hist.length, recent: (a, b) => ((b.hist[0] || {}).s?.date || '').localeCompare((a.hist[0] || {}).s?.date || '') };
  list.sort(by[pu.dsort] || by.name);
  const head = `<div class="tnhead"><div class="tnstat"><b>${all.length}</b><span>judges</span></div><div class="tnstat"><b>${pfSheets().length}</b><span>pref sheets</span></div>
    <span class="grow"></span>${pu.dpick.size ? `<span class="pfpickbar"><b>${pu.dpick.size} ticked</b><button class="btn danger" data-pf="dbdel">Delete everywhere</button><button class="link" data-pf="dbunpick">Clear</button></span>` : ''}<button class="link" data-pf="dbadd">Add a judge</button><button class="link" data-pf="dbexport">Export</button></div>`;
  if (!all.length) return head + `<div class="emptyx"><b>Your judge database fills itself.</b><span>Every judge you put on a pref sheet shows up here, with where you preffed them at each tournament, plus your own notes and tags.</span>
    <div class="actions"><button class="btn solid" data-pf="new">New pref sheet</button><button class="btn" data-pf="dbadd">Add a judge by hand</button></div></div>`;
  return head + `<div class="pftools"><input id="pfDq" type="search" placeholder="Find a judge, school, note or tag" value="${esc(pu.dq)}" aria-label="Find a judge">
      ${seg('pfdsort', [['name', 'Name'], ['avg', 'Pref score'], ['times', 'Times preffed'], ['recent', 'Most recent']], pu.dsort)}</div>
    ${tags.length ? `<div class="tnlist pftags"><button class="chip ${!pu.dtag ? 'on' : ''}" data-pftag="">All</button>${tags.map(t => `<button class="chip ${pu.dtag === t ? 'on' : ''}" data-pftag="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
    <table class="tntab pftab"><thead><tr><th><input type="checkbox" class="pfpick" data-pfdpickall ${list.length && list.every(e => pu.dpick.has(e.key)) ? 'checked' : ''} aria-label="Tick every judge shown" title="Tick every judge shown"></th><th>Judge</th><th>School</th><th title="0 to 100: where they sat on your sheets, 100 is the top">Pref score</th><th>Last time</th><th>Sheets</th><th>Tags</th><th>Notes</th><th></th></tr></thead><tbody>
    ${list.map(e => { const l = e.hist[0]; return `<tr data-pfk="${esc(e.key)}" tabindex="0"><td class="pfh"><input type="checkbox" class="pfpick" data-pfdpick ${pu.dpick.has(e.key) ? 'checked' : ''} aria-label="Tick ${esc(`${e.first} ${e.last}`.trim())}"></td><td><button class="link" data-pf="person">${esc(`${e.first} ${e.last}`.trim())}</button></td><td>${esc(e.school)}</td><td>${pfBar(e.avg)}</td>
      <td>${l ? `${esc(l.place)} <span class="lbl">${esc(l.s.name || 'Untitled')}</span>` : '<span class="lbl">–</span>'}</td><td>${e.hist.length}${e.conflicts ? ` <span class="lbl">(${e.conflicts} conflict${e.conflicts === 1 ? '' : 's'})</span>` : ''}</td>
      <td>${e.tags.map(t => `<span class="pftag">${esc(t)}</span>`).join('')}</td><td class="pfsnip">${esc(e.notes)}</td><td class="pfact"><button class="iconbtn" data-pf="dbdelone" title="Delete this judge everywhere" aria-label="Delete">×</button></td></tr>`; }).join('') || '<tr><td colspan="9" class="lbl">No judges match.</td></tr>'}
    </tbody></table>`;
}

/* --- drawers --- */
function pfSettings(s, isDefaults) {
  const d = s || pfDefaults(), tiers = d.mode === 'tiers';
  const ts = typeof tourns === 'function' ? tourns() : [];
  const isNew = !isDefaults && !s.id;
  openDrawer(`<div class="lbl">${isDefaults ? 'Defaults for new sheets' : isNew ? 'New pref sheet' : 'Pref sheet'}</div><h2>${isDefaults ? 'Default prefs setup' : isNew ? 'Add a pref sheet' : esc(s.name || 'Untitled')}</h2>
    <form id="pfForm" class="pfform" autocomplete="off">
      ${isDefaults ? '<p class="note">New pref sheets start with these settings. Each sheet can still change its own.</p>' : ''}
      ${isNew ? `<section class="pfsec"><div class="pfsech">Start from a sheet or PDF <span>optional</span></div>${pfImportBox()}</section>` : ''}
      ${isDefaults ? '' : `<section class="pfsec"><div class="pfsech">Tournament</div>
        <label class="pff"><span class="lbl">Name</span><input name="name" value="${esc(d.name)}" placeholder="e.g. Glenbrooks" required></label>
        <div class="pfgrid"><label class="pff"><span class="lbl">Date</span><input type="date" name="date" value="${esc(d.date || '')}"></label>
          <label class="pff"><span class="lbl">Linked tournament</span><select name="tournId"><option value="">None</option>${ts.map(t => `<option value="${t.id}" ${t.id === d.tournId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label></div></section>`}
      <section class="pfsec"><div class="pfsech">Prefs format</div>
        ${seg('pfmode', [['tiers', 'Tiers'], ['ordinal', 'Ordinals']], d.mode)}
        <div id="pfModeBox" class="pfsec">${pfModeFields(d)}</div></section>
      <section class="pfsec"><div class="pfsech">Columns to show</div>
        <div class="pfchecks two">${PF_COLS.map(([k, n]) => `<label class="pfchk"><input type="checkbox" name="col_${k}" ${(d.cols || {})[k] !== false ? 'checked' : ''}> ${n}</label>`).join('')}</div></section>
      <div class="actions"><button class="btn solid">${isNew ? 'Add sheet' : 'Save'}</button>
        ${!isDefaults && s.id ? '<button type="button" class="btn" data-pfd="asdefault">Use for new sheets</button><button type="button" class="btn" data-pfd="dup">Duplicate</button><button type="button" class="btn danger" data-pfd="del">Delete</button>' : ''}</div>
    </form>`, 'prefs');
  const f = $('#pfForm');
  let pending = null; // judges from an imported sheet or PDF, added when you press Add sheet
  if (isNew) pfBindImport(f, (r) => {
    const { judges, g } = pfGuess(r.text); pending = judges;
    if (!judges.length) return 'No judges found in that. Check that it has a First / Last (or Name) column.';
    if (r.name && !f.name.value.trim()) f.name.value = r.name;
    const o = Object.assign({}, d, read());
    if (g.mode) { o.mode = g.mode; $$('[data-seg=pfmode] button', f).forEach(x => x.classList.toggle('on', x.dataset.v === g.mode)); }
    if (g.n) o.tiers = Array.from({ length: g.n }, (_, i) => ({ label: String(i + 1), min: g.limits && g.limits[i] ? g.limits[i].min : '', max: g.limits && g.limits[i] ? g.limits[i].max : '' }));
    if (g.strike) o.strike = true;
    if (g.rankIn != null) o.rankIn = g.rankIn;
    o.quota = g.quota || (g.n ? 'none' : o.quota);
    $('#pfModeBox').innerHTML = pfModeFields(o);
    const bits = [`${judges.length} judge${judges.length === 1 ? '' : 's'}`, g.mode === 'tiers' ? `${g.n} tiers${g.strike ? ' and strikes' : ''}` : g.mode === 'ordinal' ? 'ordinals' : '', g.limits ? 'tier limits' : '', judges.some(j => j.tier || j.ord) ? 'your prefs' : ''].filter(Boolean);
    return `Found ${bits.join(', ')}. Check the settings below, then press Add sheet.`;
  });
  const read = () => {
    const mode = segVal($('[data-seg=pfmode]', f)) || 'tiers', o = { mode, cols: {} };
    for (const [k] of PF_COLS) o.cols[k] = f['col_' + k].checked;
    o.strike = f.strike ? f.strike.checked : !!d.strike;
    // read whichever mode's fields are on screen; keep the other mode's settings as they were
    if (f.quota) {
      o.quota = f.quota.value; o.cumul = f.cumul.checked; o.rankIn = f.rankIn.checked;
      o.tiers = $$('[data-pftier]', f).map(r => ({ label: $('[name=tl]', r).value.trim() || String(+r.dataset.pftier + 1), min: $('[name=tmin]', r) ? $('[name=tmin]', r).value : '', max: $('[name=tmax]', r) ? $('[name=tmax]', r).value : '' }));
      const sr = $('[data-pfstrike]', f); o.strikeLim = sr ? { min: $('[name=tmin]', sr).value, max: $('[name=tmax]', sr).value } : d.strikeLim || {};
    }
    if (f.cumPct) { o.cumPct = f.cumPct.checked; o.cuts = +f.cuts.value || 0; }
    return o;
  };
  const redraw = () => { const o = Object.assign({}, d, read()); const n = $('#pfTierN', f); if (n) { const k = clamp(+n.value || 1, 1, 20); o.tiers = Array.from({ length: k }, (_, i) => o.tiers[i] || { label: String(i + 1), min: '', max: '' }); } $('#pfModeBox').innerHTML = pfModeFields(o); };
  f.addEventListener('click', e => { if (e.target.closest('[data-seg=pfmode] button')) setTimeout(() => { const o = Object.assign({}, d, read()); if (o.mode === 'tiers' && !(o.tiers || []).length) o.tiers = pfDefaults().tiers; $('#pfModeBox').innerHTML = pfModeFields(o); }); });
  f.addEventListener('change', e => { if (e.target.id === 'pfTierN' || e.target.name === 'quota' || e.target.name === 'strike') redraw(); });
  f.onsubmit = e => {
    e.preventDefault(); const o = read();
    if (isDefaults) { S.settings.prefDefaults = Object.assign(pfDefaults(), o); save(); closeDrawer(); return toast('Saved: new sheets start like this'); }
    const vals = Object.assign(o, { name: f.name.value.trim(), date: f.date.value, tournId: f.tournId ? f.tournId.value : '' });
    if (!vals.name) return;
    let t = s.id ? s : null;
    if (!t) { t = pfNew(vals); pu.id = t.id; if (pending && pending.length) pfAddJudges(t, pending); }
    else {
      if (t.mode === 'tiers' && vals.mode === 'ordinal') { // start the ranking from the tiers you already set
        const o = j => j.conflict ? 1e6 : j.tier === 'S' ? 1e5 : !j.tier ? 1e4 : j.tier, ix = new Map(t.judges.map((j, i) => [j, i]));
        t.judges.sort((a, b) => o(a) - o(b) || ix.get(a) - ix.get(b));
      }
      Object.assign(t, vals);
      for (const j of t.judges) { if (j.tier === 'S' && !t.strike) j.tier = 0; if (typeof j.tier === 'number' && (t.mode !== 'tiers' || j.tier > t.tiers.length)) j.tier = 0; }
    }
    save(); closeDrawer(); renderPrefs();
    if (!s.id) { if (pending && pending.length) toast(`Added ${t.judges.length} judges`); else pfPaste(t); }
  };
  drawer.onclick = e => {
    const a = e.target.closest('[data-pfd]')?.dataset.pfd; if (!a || !s || !s.id) return;
    if (a === 'asdefault') { const o = read(); S.settings.prefDefaults = Object.assign(pfDefaults(), o); save(); return toast('New sheets will start with these settings'); }
    if (a === 'dup') { const c = JSON.parse(JSON.stringify(s)); c.id = uid(); c.name = (s.name || 'Untitled') + ' copy'; c.created = Date.now(); c.judges.forEach(j => j.id = uid()); pfSheets().unshift(c); pu.id = c.id; save(); closeDrawer(); renderPrefs(); return toast('Duplicated'); }
    if (a === 'del') return undoable(`Deleted ${s.name || 'the sheet'}`, ['prefSheets'], () => { S.prefSheets = pfSheets().filter(x => x !== s); pu.id = ''; closeDrawer(); renderPrefs(); });
  };
  if (!isDefaults && f.name && !d.name) f.name.focus();
}
function pfModeFields(d) {
  if (d.mode !== 'tiers') return `<div class="pfchecks">
      <label class="pfchk"><input type="checkbox" name="strike" ${d.strike ? 'checked' : ''}> Strikes allowed too</label>
      <label class="pfchk"><input type="checkbox" name="cumPct" ${d.cumPct !== false ? 'checked' : ''}> Show the running share of rounds</label></div>
    <div class="pfgrid"><label class="pff"><span class="lbl">Cut line every (%)</span><input type="number" name="cuts" min="0" max="50" step="1" value="${+d.cuts || 0}" placeholder="0 = none"></label><span></span></div>
    <p class="note">Rank 1 is the judge you want most. Drag rows, type a rank, or use Alt+↑ ↓. Tabroom turns ordinals into percentiles using rounds, so the running share shows where each judge falls.</p>`;
  const tiers = d.tiers && d.tiers.length ? d.tiers : pfDefaults().tiers, q = d.quota || 'none', u = q === 'pr' || q === 'pj' ? '%' : '';
  const lim = (x, nm) => q === 'none' ? '' : `<input name="tmin" type="number" min="0" step="any" value="${esc(x.min ?? '')}" placeholder="–" aria-label="${nm} minimum"><input name="tmax" type="number" min="0" step="any" value="${esc(x.max ?? '')}" placeholder="–" aria-label="${nm} maximum">`;
  return `<div class="pfgrid"><label class="pff"><span class="lbl">Number of tiers</span><input id="pfTierN" type="number" min="1" max="20" value="${tiers.length}"></label>
      <label class="pff"><span class="lbl">Tier limits</span><select name="quota">${PF_QUOTA.map(([k, n]) => `<option value="${k}" ${k === q ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="pfchecks">
      <label class="pfchk"><input type="checkbox" name="strike" ${d.strike ? 'checked' : ''}> Add a strike tier</label>
      <label class="pfchk"><input type="checkbox" name="rankIn" ${d.rankIn ? 'checked' : ''}> Rank judges inside each tier too</label>
      <label class="pfchk" ${q === 'none' ? 'hidden' : ''}><input type="checkbox" name="cumul" ${d.cumul ? 'checked' : ''}> Limits count this tier and every tier above</label></div>
    <div class="pftiers ${q === 'none' ? '' : 'lim'}">
      <div class="pftierrow head"><span>#</span><span>Tier name</span>${q === 'none' ? '' : `<span>Min${u}</span><span>Max${u}</span>`}</div>
      ${tiers.map((t, i) => `<div class="pftierrow" data-pftier="${i}"><span class="lbl">${i + 1}</span><input name="tl" value="${esc(t.label)}" aria-label="Name of tier ${i + 1}">${lim(t, 'Tier ' + (i + 1))}</div>`).join('')}
      ${d.strike && q !== 'none' ? `<div class="pftierrow" data-pfstrike><span class="lbl">✕</span><input value="Strike" disabled aria-label="Strike tier">${lim(d.strikeLim || {}, 'Strike')}</div>` : ''}</div>
    <p class="note">Tier 1 is the judges you want most. Name tiers anything (1, 2, 3 or A, B, C). Limits come from the tournament’s pref rules, e.g. “at least 30% of rounds in tier 1”.</p>`;
}
// Bring in a judge list: a Google Sheet link (picks the tab) or a PDF, CSV or text file.
function pfImportBox() {
  return `<div class="pfimp"><div class="pfimprow"><input class="pfimplink" type="url" placeholder="Google Sheets link" aria-label="Google Sheets link"><button type="button" class="btn" data-pfi="link">Load</button></div>
    <div class="pfimprow"><select class="pfimptab" hidden aria-label="Tab"></select></div>
    <div class="pfimprow"><button type="button" class="btn" data-pfi="file">Choose a PDF, Excel or CSV file</button><span class="lbl">or drop one here</span><input class="pfimpfile" type="file" accept=".pdf,.xlsx,.csv,.tsv,.txt,text/csv,application/pdf" hidden></div>
    <div class="pfimprow"><button type="button" class="btn" data-pfi="grid">Fill in a sheet here</button><span class="lbl">or download a template:</span><button type="button" class="link" data-pfi="tplsheet" title="An .xlsx for Excel or Google Sheets (File → Import)">Sheet</button><button type="button" class="link" data-pfi="tpldoc" title="A .docx for Word or Google Docs">Doc</button></div>
    <div class="pfgridbox" hidden>${typeof miniSheetHTML === 'function' ? miniSheetHTML(PF_TPL[0], 10) : ''}<p class="note">Pref is a tier number (1 is best) or S to strike.</p><div class="actions"><button type="button" class="btn solid" data-pfi="griduse">Use these judges</button></div></div>
    <p class="note pfimpmsg" role="status" hidden></p></div>`;
}
// Templates laid out the way the importer reads them (made-up judges): a sheet, and a doc with one comma-separated line per judge.
const PF_TPL = [['First', 'Last', 'School', 'Rounds', 'Pref', 'Notes'], ['Jane', 'Doe', 'Example High', '4', '1', 'Likes clear impact calculus'], ['Sam', 'Lee', 'Sample Prep', '6', '3', '']];
async function pfTemplate(kind) {
  if (kind === 'tplsheet') return tplXlsx('Judge prefs template', [['Prefs', ...PF_TPL]]);
  const paras = [{ runs: [[0, 'Fill in one judge per line, keeping the commas. Pref is a tier number (1 is best) or S to strike. Then copy every line from First down and paste it into Podium (Judge prefs → Add the judge list → Or paste it), or download this as a PDF and choose that file.']] },
    ...PF_TPL.map((r, i) => ({ runs: [[i ? 0 : 2, r.join(', ')]] }))];
  try { const r = await fetch('./api/notes/docx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Judge prefs template', paras }) }); if (!r.ok) throw 0; tplSave(await r.blob(), 'Judge prefs template.docx'); }
  catch { toast('Couldn’t make the template'); }
}
function pfBindImport(root, use) {
  const box = $('.pfimp', root), msg = $('.pfimpmsg', box), link = $('.pfimplink', box), tab = $('.pfimptab', box), file = $('.pfimpfile', box);
  const say = t => { msg.hidden = !t; msg.textContent = t || ''; };
  const got = r => {
    if (r.tabs && r.tabs.length > 1) { tab.hidden = false; tab.innerHTML = r.tabs.map(x => `<option value="${esc(x.gid)}" ${x.gid === r.gid ? 'selected' : ''}>Tab: ${esc(x.name)}</option>`).join(''); }
    if (r.error) return say(r.error);
    say(use(r) || '');
  };
  const load = async gid => { if (!link.value.trim()) return link.focus(); say('Loading the sheet…'); got(await api('POST', './api/prefs/import', { link: link.value.trim(), gid }).catch(() => ({ error: 'Couldn’t reach Podium’s server.' }))); };
  const read = async f => {
    if (!f) return; if (f.size > 20e6) return say('That file is too big.');
    if (/\.(csv|tsv|txt)$/i.test(f.name) || /^text\//.test(f.type)) return got({ name: f.name.replace(/\.[^.]+$/, ''), text: await f.text() });
    if (/\.xlsx$/i.test(f.name) && typeof scReadXlsx === 'function') { try { const tabs = await scReadXlsx(await f.arrayBuffer()); return got({ name: f.name.replace(/\.[^.]+$/, ''), text: (tabs[0] ? tabs[0].rows : []).map(r => r.join('\t')).join('\n') }); } catch { return say('Couldn’t read that Excel file.'); } }
    say('Reading the file…');
    const b64 = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(f); });
    got(await api('POST', './api/prefs/import', { name: f.name, data: b64 }).catch(() => ({ error: 'Couldn’t reach Podium’s server.' })));
  };
  box.addEventListener('click', e => { const a = e.target.closest('[data-pfi]')?.dataset.pfi; if (a === 'link') load(); if (a === 'file') file.click(); if (a && a.startsWith('tpl')) pfTemplate(a);
    if (a === 'grid') { const g = $('.pfgridbox', box); g.hidden = !g.hidden; if (!g.hidden) $('td', g)?.focus(); }
    if (a === 'griduse') { const rows = miniSheetRows($('.pfgridbox', box)); if (rows.length < 2) return say('Type at least one judge first.'); got({ name: 'Judge prefs', text: rows.map(r => r.join('\t')).join('\n') }); } });
  link.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); load(); } });
  tab.addEventListener('change', () => load(tab.value));
  file.addEventListener('change', () => read(file.files[0]));
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('over'); read(e.dataTransfer.files[0]); });
}
function pfPaste(s) {
  openDrawer(`<div class="lbl">${esc(s.name || 'Pref sheet')}</div><h2>Add the judge list</h2>
    <div class="pfform">
    <section class="pfsec"><div class="pfsech">From a Google Sheet or PDF</div>${pfImportBox()}</section>
    <section class="pfsec"><div class="pfsech">Or paste it</div>
      <p class="note">On Tabroom, open the tournament’s prefs page, select the judge table and copy it. A spreadsheet works too, or one judge per line (“First Last, School”). Columns named First, Last, Name, School, Rounds, Tier (or Pref), Ordinal and Notes come across.</p>
      <textarea id="pfPasteT" rows="10" placeholder="First\tLast\tSchool\tRounds&#10;Jane\tDoe\tExample High\t4"></textarea>
      <p id="pfPasteN" class="note" role="status" hidden></p></section>
    <div class="actions"><button class="btn solid" data-pfp="go">Add judges</button></div></div>`, 'prefpaste');
  const ta = $('#pfPasteT'), cnt = () => { const n = pfParse(ta.value).length, el = $('#pfPasteN'); el.hidden = !n; el.textContent = n ? `${n} judge${n === 1 ? '' : 's'} found.` : ''; return n; };
  ta.focus();
  ta.addEventListener('input', cnt);
  pfBindImport(drawer, r => { ta.value = pfTable(r.text).map(x => x.join('\t')).join('\n'); const n = cnt(); return n ? `Loaded. ${n} judge${n === 1 ? '' : 's'} found: check below, then press Add judges.` : 'No judges found in that. Check that it has a First / Last (or Name) column.'; });
  drawer.onclick = e => {
    if (!e.target.closest('[data-pfp]')) return;
    const list = pfParse(ta.value); if (!list.length) return toast('No judges found in that');
    const r = pfAddJudges(s, list); save(); closeDrawer(); renderPrefs();
    toast(`Added ${r.added} judge${r.added === 1 ? '' : 's'}${r.updated ? `, updated ${r.updated}` : ''}`);
  };
}
function pfAddOne(s) {
  openDrawer(`<div class="lbl">${s ? esc(s.name || 'Pref sheet') : 'Judge database'}</div><h2>Add a judge</h2>
    <form id="pfOne" autocomplete="off">
      <div class="row2"><label><span class="lbl">First name</span><input name="first" required></label><label><span class="lbl">Last name</span><input name="last"></label></div>
      <label><span class="lbl">School</span><input name="school"></label>
      ${s ? '<label><span class="lbl">Rounds (optional)</span><input name="rounds" type="number" min="0"></label>' : ''}
      <div class="actions"><button class="btn solid">Add</button></div></form>`, 'prefone');
  const f = $('#pfOne'); f.first.focus();
  f.onsubmit = e => {
    e.preventDefault(); const x = { first: f.first.value.trim(), last: f.last.value.trim(), school: f.school.value.trim(), rounds: f.rounds && f.rounds.value !== '' ? +f.rounds.value : '', tier: 0, notes: '' };
    if (!x.first && !x.last) return;
    if (s) pfAddJudges(s, [x]);
    else { const key = pfKey(x.first, x.last); const p = pfPerson(key); if (p) Object.assign(p, { school: x.school || p.school }); else pfPeople().push({ id: key, first: x.first, last: x.last, school: x.school, notes: '', tags: [], url: '' }); }
    save(); f.reset(); f.first.focus(); renderPrefs(); toast(`Added ${x.first} ${x.last}`.trim());
  };
}
function pfJudge(key, s, j) {
  const e = pfDb().find(x => x.key === key) || { key, first: j ? j.first : '', last: j ? j.last : '', school: j ? j.school : '', hist: [], tags: [], notes: '', url: '' };
  openDrawer(`<div class="lbl">Judge</div><h2>${esc(`${e.first} ${e.last}`.trim())}</h2>
    <p>${esc(e.school || '')}</p>
    <div class="actions"><a class="btn" href="${esc(safeUrl(e.url) || pfParadigm(e.first, e.last))}" target="_blank" rel="noopener">${e.url ? 'Paradigm ↗' : 'Find paradigm on Tabroom ↗'}</a>${typeof renderJudge === 'function' && ui.view !== 'judge' ? `<button class="btn" data-jdname="${esc(`${e.first} ${e.last}`.trim())}">Judge profile</button>` : ''}</div>
    ${s && j ? `<div class="lbl h" style="margin-top:20px">At ${esc(s.name || 'this tournament')}</div>
      <label><span class="lbl">Notes for this tournament</span><textarea id="pfJn" rows="3">${esc(j.notes)}</textarea></label>` : ''}
    <div class="lbl h" style="margin-top:20px">About this judge (every tournament)</div>
    <label><span class="lbl">Tags, separated by commas</span><input id="pfJt" value="${esc(e.tags.join(', '))}" placeholder="e.g. policy, K-friendly, tech"></label>
    <label><span class="lbl">Notes</span><textarea id="pfJo" rows="5" placeholder="How they judge, what they like, what lost you the round…">${esc(e.notes)}</textarea></label>
    <label><span class="lbl">Paradigm link (optional)</span><input id="pfJu" value="${esc(e.url)}" placeholder="https://www.tabroom.com/index/paradigm.html?judge_person_id=…"></label>
    <div class="lbl h" style="margin-top:20px">Every time you’ve preffed them</div>
    ${e.hist.length ? `<table class="tntab"><tbody>${e.hist.map(h => `<tr><td><button class="link" data-pfgo="${h.s.id}" data-pfgj="${h.j.id}">${esc(h.s.name || 'Untitled')}</button> <span class="lbl">${esc(h.s.date || '')}</span></td><td>${esc(h.place)}</td><td>${pfBar(h.score)}</td></tr>${h.j.notes ? `<tr><td colspan="3" class="lbl pfhn">${esc(h.j.notes)}</td></tr>` : ''}`).join('')}</tbody></table>` : '<p class="note">Not on any pref sheet yet.</p>'}
    ${e.hist.length || pfPerson(key) ? `<div class="actions" style="margin-top:20px">${s && j ? '<button class="btn danger" data-pfjrm>Remove from this sheet</button>' : ''}<button class="btn danger" data-pfjdel>Delete judge everywhere</button></div>` : ''}`, 'prefjudge');
  const person = () => { let p = pfPerson(key); if (!p) { p = { id: key, first: e.first, last: e.last, school: e.school, notes: '', tags: [], url: '' }; pfPeople().push(p); } return p; };
  const live = () => { if (ui.view === 'prefs') { const y = $('#v-prefs').scrollTop; renderPrefs(); $('#v-prefs').scrollTop = y; } else if (ui.view === 'judge') renderView(); };
  $('#pfJt').addEventListener('change', ev => { person().tags = [...new Set(ev.target.value.split(',').map(x => x.trim()).filter(Boolean))]; save(); live(); });
  $('#pfJo').addEventListener('change', ev => { person().notes = ev.target.value; save(); live(); });
  $('#pfJu').addEventListener('change', ev => { person().url = ev.target.value.trim(); save(); });
  if (s && j) $('#pfJn').addEventListener('change', ev => { j.notes = ev.target.value; save(); live(); });
  drawer.onclick = ev => {
    const g = ev.target.closest('[data-pfgo]'); if (g) { pu.id = g.dataset.pfgo; pu.sel = g.dataset.pfgj; pu.q = ''; pu.only = ''; closeDrawer(); renderPrefs(); const r = $(`#v-prefs tr[data-pj="${pu.sel}"]`); if (r) { r.scrollIntoView({ block: 'center' }); r.focus(); } return; }
    if (ev.target.closest('[data-pfjdel]')) { closeDrawer(); return pfDeleteJudges([key]); }
    if (ev.target.closest('[data-pfjrm]') && s && j) { closeDrawer(); return undoable(`Removed ${pfName(j)}`, ['prefSheets'], () => { s.judges = s.judges.filter(x => x !== j); live(); }); }
  };
}
function pfExport(s) {
  const tiers = s && s.mode === 'tiers';
  const rows = s ? [[tiers ? 'Tier' : 'Ordinal', 'First', 'Last', 'School', 'Rounds', 'Conflict', 'Notes'], ...s.judges.slice().sort((a, b) => { const o = j => j.conflict ? 1e6 : j.tier === 'S' ? 1e5 : !j.tier ? (tiers ? 1e4 : 0) : tiers ? j.tier : 0; return o(a) - o(b) || s.judges.indexOf(a) - s.judges.indexOf(b); }).map(j => [tiers ? (j.tier ? pfTierName(s, j.tier) : '') : j.conflict ? '' : j.tier === 'S' ? 'Strike' : pfRanked(s).indexOf(j) + 1, j.first, j.last, j.school, j.rounds, j.conflict ? 'yes' : '', j.notes])]
    : [['First', 'Last', 'School', 'Pref score', 'Times preffed', 'Last time', 'Tags', 'Notes'], ...pfDb().map(e => [e.first, e.last, e.school, e.avg ?? '', e.hist.length, e.hist[0] ? `${e.hist[0].place} (${e.hist[0].s.name})` : '', e.tags.join(', '), e.notes])];
  const tsv = rows.map(r => r.map(c => String(c ?? '').replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
  const csv = rows.map(r => r.map(c => { const v = String(c ?? ''); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(',')).join('\n');
  openDrawer(`<div class="lbl">Export</div><h2>${s ? esc(s.name || 'Pref sheet') : 'Judge database'}</h2>
    <p class="note">Copy pastes straight into Google Sheets or Excel. The file is a CSV that any spreadsheet opens.</p>
    <textarea rows="12" readonly id="pfExT">${esc(tsv)}</textarea>
    <div class="actions"><button class="btn solid" data-pfx="copy">Copy</button><button class="btn" data-pfx="csv">Download CSV</button></div>`, 'prefexport');
  drawer.onclick = async e => {
    const a = e.target.closest('[data-pfx]')?.dataset.pfx; if (!a) return;
    if (a === 'copy') { try { await navigator.clipboard.writeText(tsv); } catch { $('#pfExT').select(); document.execCommand('copy'); } return toast('Copied'); }
    const b = new Blob([csv], { type: 'text/csv' }), u = URL.createObjectURL(b), l = document.createElement('a');
    l.href = u; l.download = `${(s ? s.name || 'prefs' : 'judges').replace(/[^\w -]+/g, '')}.csv`; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  };
}
// Judges named in the linked tournament's pairings (handy once a tournament is under way, or for next year).
function pfRoundJudges(t) { return [...new Set((t.rounds || []).flatMap(r => r.pairs || []).flatMap(p => String(p.judge || '').split(/\s*[,;]\s*/)).map(x => x.trim()).filter(x => x && !/^(tba|tbd|bye)$/i.test(x)))]; }
// Place judges you haven't placed from where they sat on your other sheets: the same spot from the top, on this sheet's scale.
function pfFill(s) {
  const tiers = s.mode === 'tiers';
  const score = j => { const h = pfHistory(pfKey(j.first, j.last), s).find(x => x.score != null); return h ? h.score : null; };
  if (tiers) {
    const open = s.judges.filter(j => !j.tier && !j.conflict).map(j => [j, score(j)]).filter(x => x[1] != null);
    if (!open.length) return toast(s.judges.some(j => !j.tier) ? 'None of the judges left have past prefs' : 'Every judge is already placed');
    return undoable(`Placed ${open.length} judge${open.length === 1 ? '' : 's'} from past prefs`, ['prefSheets'], () => {
      for (const [j, sc] of open) j.tier = s.strike && sc === 0 && pfHistory(pfKey(j.first, j.last), s).find(x => x.score != null).j.tier === 'S' ? 'S' : clamp(Math.round(1 + (1 - sc / 100) * (s.tiers.length - 1)), 1, s.tiers.length);
      renderPrefs();
    });
  }
  const r = pfRanked(s), sc = new Map(r.map(j => [j, score(j)])), known = r.filter(j => sc.get(j) != null);
  if (!known.length) return toast('None of these judges have past prefs');
  return undoable('Ordered judges by past prefs', ['prefSheets'], () => {
    const sorted = known.slice().sort((a, b) => sc.get(b) - sc.get(a)), rest = r.filter(j => sc.get(j) == null), other = s.judges.filter(j => !r.includes(j));
    s.judges = [...sorted, ...rest, ...other]; renderPrefs();
  });
}

// Delete judges from the database: off every pref sheet, with their notes and tags. Undo puts them back.
function pfDeleteJudges(keys) {
  const ks = new Set(keys); if (!ks.size) return;
  const n = ks.size, on = pfSheets().filter(s => s.judges.some(j => ks.has(pfKey(j.first, j.last)))).length;
  undoable(`Deleted ${n} judge${n === 1 ? '' : 's'}${on ? ` from ${on} sheet${on === 1 ? '' : 's'}` : ''}`, ['prefSheets', 'judges'], () => {
    for (const s of pfSheets()) s.judges = s.judges.filter(j => !ks.has(pfKey(j.first, j.last)));
    S.judges = pfPeople().filter(p => !ks.has(p.id));
    for (const k of ks) pu.dpick.delete(k);
    pfRepaint();
  });
}
// Delete pref sheets. Your notes and tags on judges stay in All judges. Undo puts the sheets back.
function pfDeleteSheets(ids) {
  const set = new Set(ids); if (!set.size) return toast('Tick the sheets to delete first');
  const names = pfSheets().filter(s => set.has(s.id)).map(s => s.name || 'Untitled');
  undoable(`Deleted ${names.length === 1 ? names[0] : names.length + ' pref sheets'}`, ['prefSheets'], () => {
    S.prefSheets = pfSheets().filter(s => !set.has(s.id));
    if (set.has(pu.id)) { pu.id = ''; pu.pick.clear(); }
    closeDrawer(); renderPrefs();
  });
}
function pfManageSheets() {
  const list = pfSheets();
  openDrawer(`<div class="lbl">Judge prefs</div><h2>Delete pref sheets</h2>
    <p class="note">Tick the sheets to delete, or press Delete on one. Your notes and tags on judges stay in All judges. Undo puts a sheet back.</p>
    <div class="mgsec"><div class="lbl h">Pref sheets (${list.length}) <button class="link" data-pfms="all">select all</button></div>
      ${list.map(s => `<label class="mgrow"><input type="checkbox" data-pfmg="${s.id}"><span><b>${esc(s.name || 'Untitled')}</b><span class="lbl">${esc([s.date, s.judges.length + ' judges', s.mode === 'tiers' ? s.tiers.length + ' tiers' : 'ordinals'].filter(Boolean).join(' · '))}</span></span><button type="button" class="link" data-pfmone="${s.id}">Delete</button></label>`).join('') || '<p class="note">None.</p>'}</div>
    <div class="actions"><button class="btn danger" data-pfms="go">Delete selected</button></div>`, 'prefsheets');
  drawer.onclick = e => {
    const one = e.target.closest('[data-pfmone]'); if (one) { e.preventDefault(); return pfDeleteSheets([one.dataset.pfmone]); }
    const a = e.target.closest('[data-pfms]')?.dataset.pfms; if (!a) return;
    const boxes = $$('[data-pfmg]', drawer);
    if (a === 'all') { const on = !boxes.every(b => b.checked); boxes.forEach(b => b.checked = on); return; }
    pfDeleteSheets(boxes.filter(b => b.checked).map(b => b.dataset.pfmg));
  };
}
/* --- moving judges --- */
function pfMove(s, j, before) { // put j just above another judge
  const a = s.judges; a.splice(a.indexOf(j), 1); a.splice(a.indexOf(before), 0, j);
}
function pfStep(s, j, d) { // up or down one visible row, inside its group
  const rows = pfRows(s), i = rows.indexOf(j), o = rows[i + d]; if (!o) return;
  const same = s.mode === 'tiers' ? o.tier === j.tier && !!o.conflict === !!j.conflict : (o.tier === 'S') === (j.tier === 'S') && !!o.conflict === !!j.conflict;
  if (!same) { if (s.mode === 'tiers' && !j.conflict && o.tier && !o.conflict) j.tier = o.tier; else return; }
  else { const ai = s.judges.indexOf(j), oi = s.judges.indexOf(o); s.judges[ai] = o; s.judges[oi] = j; }
  save(); pfRepaint(j.id);
}
function pfRepaint(focusId) {
  const v = $('#v-prefs'), y = v.scrollTop, act = document.activeElement, keep = act && act.closest && act.closest('#v-prefs') && act.id;
  if (focusId) pu.sel = focusId;
  renderPrefs(); v.scrollTop = y;
  if (focusId) { const r = $(`#v-prefs tr[data-pj="${focusId}"]`); if (r) r.focus({ preventScroll: true }); }
  else if (keep) { const el = $('#' + keep); if (el) { el.focus(); if (el.setSelectionRange && el.type === 'search') el.setSelectionRange(el.value.length, el.value.length); } }
}
const pfRowJ = (s, el) => { const tr = el.closest && el.closest('tr[data-pj]'); return tr && s.judges.find(j => j.id === tr.dataset.pj); };

document.addEventListener('click', e => {
  if (ui.view !== 'prefs' && !e.target.closest('#drawer')) return;
  if (e.target.closest('#drawer') && !e.target.closest('[data-pf]')) return;
  const o = e.target.closest('[data-pfopen]'); if (o) { pu.id = o.dataset.pfopen; pu.q = ''; pu.only = ''; pu.sel = ''; pu.pick.clear(); return renderPrefs(); }
  if (ui.view === 'prefs' && e.target.matches('input.pfpick')) { // ticking judges
    const cs = pfCur(), t = e.target;
    if (t.matches('[data-pfpickall]')) { for (const j of pfRows(cs)) t.checked ? pu.pick.add(j.id) : pu.pick.delete(j.id); }
    else if (t.matches('[data-pfpick]')) { const id = t.closest('tr').dataset.pj; t.checked ? pu.pick.add(id) : pu.pick.delete(id); }
    else if (t.matches('[data-pfdpickall]')) { const ks = $$('#v-prefs tr[data-pfk]').map(r => r.dataset.pfk); for (const k of ks) t.checked ? pu.dpick.add(k) : pu.dpick.delete(k); }
    else if (t.matches('[data-pfdpick]')) { const k = t.closest('tr').dataset.pfk; t.checked ? pu.dpick.add(k) : pu.dpick.delete(k); }
    return pfRepaint();
  }
  const sb = e.target.closest('[data-seg="pfsort"] button'); if (sb) { pu.sort = sb.dataset.v; return pfRepaint(); }
  const ob = e.target.closest('[data-seg="pfonly"] button'); if (ob) { pu.only = ob.dataset.v; return pfRepaint(); }
  const db = e.target.closest('[data-seg="pfdsort"] button'); if (db) { pu.dsort = db.dataset.v; return pfRepaint(); }
  const tg = e.target.closest('[data-pftag]'); if (tg) { pu.dtag = tg.dataset.pftag; return pfRepaint(); }
  const s = pfCur();
  const tr = e.target.closest('tr[data-pj]'); if (tr && ui.view === 'prefs') { pu.sel = tr.dataset.pj; $$('#v-prefs tr.sel').forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); }
  const a = e.target.closest('[data-pf]'); if (!a) return;
  const act = a.dataset.pf;
  if (act === 'new') return pfSettings(Object.assign(pfDefaults(), { name: '', date: '' }), false);
  if (act === 'defaults') return pfSettings(null, true);
  if (act === 'managesheets') return pfManageSheets();
  if (act === 'dbadd') return pfAddOne(null);
  if (act === 'dbexport') return pfExport(null);
  if (act === 'dbdel') return pfDeleteJudges([...pu.dpick]);
  if (act === 'dbunpick') { pu.dpick.clear(); return pfRepaint(); }
  if (act === 'dbdelone') return pfDeleteJudges([a.closest('[data-pfk]').dataset.pfk]);
  if (act === 'person') { const k = a.closest('[data-pfk]').dataset.pfk; return pfJudge(k); }
  if (!s) return;
  if (act === 'settings') return pfSettings(s, false);
  if (act === 'paste') return pfPaste(s);
  if (act === 'add') return pfAddOne(s);
  if (act === 'export') return pfExport(s);
  if (act === 'fill') return pfFill(s);
  if (act === 'delsheet') return pfDeleteSheets([s.id]);
  if (act === 'unpick') { pu.pick.clear(); return pfRepaint(); }
  if (act === 'rmpicked') { const ids = new Set(pu.pick); return undoable(`Removed ${ids.size} judge${ids.size === 1 ? '' : 's'} from ${s.name || 'the sheet'}`, ['prefSheets'], () => { s.judges = s.judges.filter(j => !ids.has(j.id)); pu.pick.clear(); pfRepaint(); }); }
  if (act === 'tourn') { tu.id = s.tournId; return go('tourn'); }
  if (act === 'fromtourn') {
    const t = tourns().find(x => x.id === s.tournId); if (!t) return;
    const r = pfAddJudges(s, pfParse(pfRoundJudges(t).join('\n'))); save(); renderPrefs();
    return toast(r.added ? `Added ${r.added} judge${r.added === 1 ? '' : 's'} from the pairings` : 'Every judge from the pairings is already here');
  }
  const j = pfRowJ(s, a); if (!j) return;
  if (act === 'judge') return pfJudge(pfKey(j.first, j.last), s, j);
  if (act === 'up' || act === 'down') return pfStep(s, j, act === 'up' ? -1 : 1);
  if (act === 'rm') return undoable(`Removed ${pfName(j)}`, ['prefSheets'], () => { s.judges = s.judges.filter(x => x !== j); pfRepaint(); });
});
document.addEventListener('change', e => {
  if (ui.view !== 'prefs' || e.target.closest('#drawer')) return;
  const s = pfCur(), f = e.target.dataset && e.target.dataset.pff; if (!s || !f) return;
  const j = pfRowJ(s, e.target); if (!j) return;
  if (f === 'tier') { const v = e.target.value; j.tier = v === 'S' ? 'S' : +v || 0; save(); return pfRepaint(j.id); }
  if (f === 'conflict') { j.conflict = e.target.checked; save(); return pfRepaint(j.id); }
  if (f === 'rounds') { j.rounds = e.target.value === '' ? '' : pfNum(e.target.value); save(); return pfRepaint(); }
  if (f === 'notes') { j.notes = e.target.value; return save(); }
  if (f === 'rank') { // type a rank to move a judge there
    const r = pfRanked(s), to = clamp(Math.round(+e.target.value) || 1, 1, r.length) - 1;
    if (r[to] === j) return pfRepaint(j.id);
    s.judges.splice(s.judges.indexOf(j), 1);
    const r2 = r.filter(x => x !== j), at = to < r2.length ? s.judges.indexOf(r2[to]) : r2.length ? s.judges.indexOf(r2[r2.length - 1]) + 1 : 0;
    s.judges.splice(at, 0, j);
    save(); return pfRepaint(j.id);
  }
});
document.addEventListener('input', e => {
  if (ui.view !== 'prefs') return;
  if (e.target.id === 'pfQ') { pu.q = e.target.value; return pfRepaint(); }
  if (e.target.id === 'pfDq') { pu.dq = e.target.value; return pfRepaint(); }
});
// Keys on a selected row: 1–9 set the tier, S strikes, 0 or Backspace clears; Alt+↑ ↓ move; ↑ ↓ pick the next row.
// Caught here first so the page shortcuts (1–9 switch pages) don't fire while you're preffing.
$('#v-prefs').addEventListener('keydown', e => {
  const tr = e.target.closest && e.target.closest('tr[data-pj]'); if (!tr || e.target !== tr || e.metaKey || e.ctrlKey) return;
  const s = pfCur(), j = s && s.judges.find(x => x.id === tr.dataset.pj); if (!j) return;
  const k = e.key;
  if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); e.stopPropagation(); return pfStep(s, j, k === 'ArrowUp' ? -1 : 1); }
  if (e.altKey) return;
  if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); const n = k === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling; let x = n; while (x && !x.dataset.pj) x = k === 'ArrowUp' ? x.previousElementSibling : x.nextElementSibling; if (x) { x.focus(); pu.sel = x.dataset.pj; $$('#v-prefs tr.sel').forEach(y => y.classList.remove('sel')); x.classList.add('sel'); } return; }
  if (k === 'Enter') { e.preventDefault(); e.stopPropagation(); return pfJudge(pfKey(j.first, j.last), s, j); }
  if (s.mode === 'tiers' && /^[1-9]$/.test(k) && +k <= s.tiers.length) { e.preventDefault(); e.stopPropagation(); j.tier = +k; save(); return pfRepaint(j.id); }
  if ((k === 's' || k === 'S') && s.strike) { e.preventDefault(); e.stopPropagation(); j.tier = j.tier === 'S' ? 0 : 'S'; save(); return pfRepaint(j.id); }
  if (k === '0' || k === 'Backspace' || k === 'Delete') { e.preventDefault(); e.stopPropagation(); if (j.tier) { j.tier = 0; save(); pfRepaint(j.id); } return; }
  if (/^[0-9]$/.test(k)) e.stopPropagation();
});
// Drag a row to move it. In tiers, dropping it among another tier's judges puts it in that tier.
let pfDrag = null;
$('#v-prefs').addEventListener('dragstart', e => {
  const tr = e.target.closest && e.target.closest('tr[data-pj]'); if (!tr) return;
  pfDrag = tr.dataset.pj; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', pfDrag); } catch { }
  tr.classList.add('dragging');
});
$('#v-prefs').addEventListener('dragover', e => {
  if (!pfDrag) return; const tr = e.target.closest('tr[data-pj],tr.pfgrp'); if (!tr) return;
  e.preventDefault(); $$('#v-prefs .dropa,#v-prefs .dropb').forEach(x => x.classList.remove('dropa', 'dropb'));
  const r = tr.getBoundingClientRect(); tr.classList.add(tr.classList.contains('pfgrp') || e.clientY > r.top + r.height / 2 ? 'dropb' : 'dropa');
});
$('#v-prefs').addEventListener('dragend', () => { pfDrag = null; $$('#v-prefs .dragging,#v-prefs .dropa,#v-prefs .dropb').forEach(x => x.classList.remove('dragging', 'dropa', 'dropb')); });
$('#v-prefs').addEventListener('drop', e => {
  const s = pfCur(), id = pfDrag; pfDrag = null; if (!s || !id) return;
  e.preventDefault();
  const j = s.judges.find(x => x.id === id), tr = e.target.closest('tr[data-pj],tr.pfgrp'); if (!j || !tr) return pfRepaint();
  if (tr.classList.contains('pfgrp')) { // dropped on a heading: top of that group
    const g = tr.dataset.pfg;
    if (g === 'C') j.conflict = true; else { j.conflict = false; j.tier = g === 'S' ? 'S' : +g || 0; }
    const first = pfRows(s).find(x => x !== j && (g === 'C' ? x.conflict : !x.conflict && String(x.tier || 0) === g));
    if (first) pfMove(s, j, first);
  } else {
    const o = s.judges.find(x => x.id === tr.dataset.pj); if (!o || o === j) return pfRepaint();
    const after = tr.classList.contains('dropb');
    j.conflict = o.conflict; if (s.mode === 'tiers' || o.tier === 'S' || j.tier === 'S') j.tier = o.tier;
    s.judges.splice(s.judges.indexOf(j), 1); s.judges.splice(s.judges.indexOf(o) + (after ? 1 : 0), 0, j);
  }
  save(); pfRepaint(j.id);
});
RENDERERS.prefs = renderPrefs;
