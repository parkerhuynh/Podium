/* ---------------- Judge profiles and round prep sheets ---------------- */
// Judge profiles: everything Podium knows about one judge on one page: your rounds in front of them (from RFDs and
// Tournaments), what they said, how they vote, where you've preffed them and your notes. Round prep sheet: pick an
// opponent and a judge and get your history with both, what the opponent ran against you, how the judge decides, and
// the blocks in your files and research map for those arguments, on one printable page. Neither is in the sidebar:
// open them from Tournaments, Judge prefs, RFDs or ⌘K. Plain matching and counting in the app: no AI, no account.
VIEWS.push('judge', 'roundprep');
const JD = ui.judge = ui.judge || { key: '', q: '' };
const RP = ui.rp = ui.rp || { found: {}, busy: {} };
const rpState = () => (S.roundPrep = S.roundPrep || { tourn: '', round: '', side: '', opp: '', judge: '', args: [], notes: '' });

/* --- names: the same judge is written many ways ("Jane Smith", "Smith", "Smith; Lee" for a panel) --- */
const jdKey = s => String(s || '').toLowerCase().normalize('NFKD').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
// A judge field to names: panels are split on commas, semicolons, slashes, "&" and "and" (like the pref sheet does).
const jdSplit = s => String(s || '').replace(/\(.*?\)/g, ' ').split(/\s*[,;\/&|]\s*|\s+and\s+/i).map(x => x.trim()).filter(x => x && !/^(tba|tbd|bye|none|n\/?a|-+)$/i.test(x));
const rpRound = s => String(s || '').toLowerCase().replace(/^r(ou)?n?d?\s*/, '').trim();
// Two team names that are the same team: equal, or one inside the other ("Example" and "Example AB").
function oppSame(a, b) {
  const A = jdKey(a), B = jdKey(b); if (!A || !B) return false; if (A === B) return true;
  const [s, l] = A.length < B.length ? [A, B] : [B, A];
  return s.length >= 4 && (' ' + l + ' ').includes(' ' + s + ' ');
}
const rpSideName = s => s === 'aff' || s === 'A' ? 'Aff' : s === 'neg' || s === 'N' ? 'Neg' : '';
const rpRes = r => r === 'W' ? '<span class="rfdres w">W</span>' : r === 'L' ? '<span class="rfdres l">L</span>' : '<span class="rfdres">–</span>';
const jdRec = list => { const w = list.filter(x => x.result === 'W').length, l = list.filter(x => x.result === 'L').length; return { w, l, txt: `${w}–${l}` }; };

// Every judge Podium has seen, from pref sheets, RFDs, tournament pairings and flows, merged by name. A one-word name
// ("Smith") joins the full name it fits when only one does.
function jdIndex() {
  const M = new Map(), src = [];
  for (const p of typeof pfDb === 'function' ? pfDb() : []) src.push([`${p.first || ''} ${p.last || ''}`.trim(), 'pref', p]);
  for (const r of S.rfds || []) for (const n of jdSplit(r.judge)) src.push([n, 'rfd', r]);
  for (const t of typeof tourns === 'function' ? tourns() : []) for (const r of t.rounds || []) for (const p of r.pairs || []) for (const n of jdSplit(p.judge)) src.push([n, 'judged', { t, r, p }]);
  for (const f of S.flows || []) for (const n of jdSplit(f.judge)) src.push([n, 'flow', f]);
  const ent = (key, name) => { let e = M.get(key); if (!e) M.set(key, e = { key, names: new Map(), pref: null, rfds: [], judged: [], flows: [] }); e.names.set(name, (e.names.get(name) || 0) + 1); return e; };
  const put = (e, kind, x) => { if (kind === 'pref') e.pref = x; else if (kind === 'rfd') { if (!e.rfds.includes(x)) e.rfds.push(x); } else if (kind === 'judged') e.judged.push(x); else if (!e.flows.includes(x)) e.flows.push(x); };
  const later = [];
  for (const [name, kind, x] of src) { const k = jdKey(name); if (!k) continue; if (k.includes(' ')) put(ent(k, name), kind, x); else later.push([name, kind, x, k]); }
  const full = [...M.values()];
  for (const [name, kind, x, k] of later) {
    if (M.has(k)) { put(ent(k, name), kind, x); continue; }
    let fit = full.filter(e => e.key.split(' ').pop() === k); if (fit.length !== 1) fit = full.filter(e => e.key.split(' ')[0] === k);
    put(fit.length === 1 ? (fit[0].names.set(name, (fit[0].names.get(name) || 0) + 1), fit[0]) : ent(k, name), kind, x);
  }
  for (const e of M.values()) {
    e.name = e.pref ? `${e.pref.first || ''} ${e.pref.last || ''}`.trim() : [...e.names.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0];
    e.school = (e.pref && e.pref.school) || '';
  }
  return [...M.values()];
}
const jdFind = (list, name) => { const k = jdKey(name); if (!k) return null; return list.find(e => e.key === k) || list.find(e => e.names.has(name)) || list.find(e => [...e.names.keys()].some(n => jdKey(n) === k)) || null; };

// Your rounds in front of a judge: RFDs first, then rounds from Tournaments that no RFD covers.
function jdYours(e) {
  const out = [], seen = new Set(), k = (tn, rd) => jdKey(tn) + '|' + rpRound(rd);
  for (const r of e.rfds) { out.push({ tourn: r.tourn, round: r.round, date: r.date || '', side: r.side, opp: r.opp, result: r.result, rfd: r }); if (r.round) seen.add(k(r.tourn, r.round)); }
  for (const { t, r, p } of e.judged) {
    if (!t.me || (p.aff !== t.me && p.neg !== t.me) || seen.has(k(t.name, r.name))) continue;
    seen.add(k(t.name, r.name)); const aff = p.aff === t.me;
    out.push({ tourn: t.name, round: r.name, date: t.date || '', side: aff ? 'aff' : 'neg', opp: aff ? p.neg : p.aff, result: p.win ? ((p.win === 'A') === aff ? 'W' : 'L') : '', ballots: p.ballots, tid: t.id });
  }
  for (const x of out) x.flow = (S.flows || []).find(f => jdKey(f.tournament) === jdKey(x.tourn) && ((x.round && rpRound(f.round) === rpRound(x.round)) || (x.opp && oppSame(f.opp, x.opp))));
  const ord = typeof rfdOrder === 'function' ? rfdOrder : () => 0;
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || '') || ord(b) - ord(a));
}
// How a judge votes in every decided round you've seen them judge (anyone's), plus your RFDs from them.
function jdLean(e, yours) {
  let a = 0, n = 0; const had = new Set();
  for (const { t, r, p } of e.judged) { if (p.win === 'A') a++; else if (p.win === 'N') n++; had.add(jdKey(t.name) + '|' + rpRound(r.name)); }
  for (const x of yours) if (!x.tid && x.result && x.side && !had.has(jdKey(x.tourn) + '|' + rpRound(x.round))) { const aw = (x.result === 'W') === (x.side === 'aff'); if (aw) a++; else n++; }
  return { a, n, all: a + n };
}
const jdNotes = e => { const p = typeof pfPerson === 'function' ? pfPerson(e.pref ? e.pref.key : e.key) : null; return { tags: (e.pref && e.pref.tags) || (p && p.tags) || [], notes: (e.pref && e.pref.notes) || (p && p.notes) || '', url: (e.pref && e.pref.url) || (p && p.url) || '' }; };
const jdParadigm = e => { const u = jdNotes(e).url; if (safeUrl(u)) return u; const w = e.name.split(' '); return typeof pfParadigm === 'function' ? pfParadigm(w.length > 1 ? w.slice(0, -1).join(' ') : '', w[w.length - 1]) : ''; };
function jdWords(rs, n) {
  if (typeof rfdCount !== 'function') return '';
  const col = (name, cls, list) => { const top = rfdCount(list).slice(0, n); return `<div class="jdwords ${cls}"><b>${name}</b>${top.length ? top.map(([w, c]) => `<span class="jdw">${esc(w)}${c > 1 ? `<i>${c}</i>` : ''}</span>`).join('') : '<span class="lbl">Nothing written yet</span>'}</div>`; };
  const W = rs.filter(r => r.result === 'W' && r.rfd), L = rs.filter(r => r.result === 'L' && r.rfd);
  if (!W.length && !L.length) return '';
  return col('When you won', 'w', W) + col('When you lost', 'l', L);
}
const jdLink = name => `<button class="link jdname" data-jdname="${esc(name)}" title="Judge profile">${esc(name)}</button>`;
// A judge field with each name a link to the profile.
function jdLinks(field) { const s = String(field || ''); if (!s.trim()) return ''; const ns = jdSplit(s); return ns.length ? ns.map(jdLink).join(', ') : esc(s); }
function jdOpenName(name) { const e = jdFind(jdIndex(), name); JD.key = e ? e.key : jdKey(name); go('judge'); }
const jdNavOn = v => $$('.nav .v').forEach(b => b.classList.toggle('on', b.dataset.view === v));

/* --- the judge profile page --- */
function renderJudge() {
  const v = $('#v-judge'), all = jdIndex(), e = JD.key && all.find(x => x.key === JD.key);
  jdNavOn('prefs');
  if (!e) return renderJudgeList(v, all);
  const yours = jdYours(e), rec = jdRec(yours), aff = jdRec(yours.filter(x => x.side === 'aff')), neg = jdRec(yours.filter(x => x.side === 'neg'));
  const lean = jdLean(e, yours), nt = jdNotes(e), hist = e.pref ? e.pref.hist : [], others = e.judged.filter(({ t, p }) => !t.me || (p.aff !== t.me && p.neg !== t.me));
  const words = jdWords(yours.filter(x => x.rfd).map(x => x.rfd), 10);
  v.innerHTML = `<header class="vh"><div><div class="lbl"><button class="link noprint" data-jd="list">Judge profiles</button><span class="printonly">Judge profile</span></div><h1>${esc(e.name)}</h1>
      ${e.school || nt.tags.length ? `<div class="jdsub">${e.school ? `<span>${esc(e.school)}</span>` : ''}${nt.tags.map(t => `<span class="pftag">${esc(t)}</span>`).join('')}</div>` : ''}</div>
      <div class="row noprint">${jdParadigm(e) ? `<a class="btn" href="${esc(jdParadigm(e))}" target="_blank" rel="noopener">Paradigm ↗</a>` : ''}<button class="btn" data-jd="edit">Notes and tags</button><button class="btn" data-jd="print">Print</button><button class="btn solid" data-jd="prep">Prep a round</button></div></header>
    <div class="tnhead">
      <div class="tnstat rfdw"><b>${rec.txt}</b><span>you, in front of them</span></div>
      <div class="tnstat"><b>${aff.txt}</b><span>on aff</span></div>
      <div class="tnstat"><b>${neg.txt}</b><span>on neg</span></div>
      <div class="tnstat" title="Every decided round you've seen them judge, yours and other teams'"><b>${lean.all ? Math.round(100 * lean.a / lean.all) + '%' : '–'}</b><span>aff wins${lean.all ? ` · ${lean.all} rd${lean.all === 1 ? '' : 's'}` : ''}</span></div>
      <div class="tnstat"><b>${e.pref && e.pref.avg != null ? e.pref.avg : '–'}</b><span>pref score${hist.length ? ` · ${hist.length} sheet${hist.length === 1 ? '' : 's'}` : ''}</span></div>
    </div>
    <div class="tngrid">
      <div class="tncardx"><div class="lbl">Your notes</div>${nt.notes ? `<p class="jdnotes">${esc(nt.notes)}</p>` : `<p class="note">No notes yet. <button class="link noprint" data-jd="edit">Add how they judge</button></p>`}
        ${lean.all >= 3 ? `<p class="note">${jdLeanText(lean)}</p>` : ''}</div>
      <div class="tncardx"><div class="lbl">What they said to you</div>${words ? `<div class="jdwcols">${words}</div><p class="note">Words from their RFDs, counted once per round. <button class="link noprint" data-jd="rfds">See them on Team profile</button></p>` : `<p class="note">No RFDs from this judge yet. Log one on Team profile after your next round with them.</p>`}</div>
      <div class="tncardx wide"><div class="lbl">Your rounds in front of them</div>${yours.length ? `<table class="tntab jdtab"><thead><tr><th></th><th>Tournament</th><th>Round</th><th>Side</th><th>Opponent</th><th>What they said</th><th class="noprint"></th></tr></thead><tbody>
        ${yours.map((x, i) => `<tr><td>${rpRes(x.result)}</td><td>${esc(x.tourn || '')}${x.date ? ` <span class="lbl">${esc(x.date)}</span>` : ''}</td><td>${esc(x.round || '')}</td><td>${rpSideName(x.side)}</td><td>${esc(x.opp || '')}</td>
          <td class="jdrfd">${x.rfd && x.rfd.rfd ? esc(x.rfd.rfd.trim()) : `<span class="lbl">${x.ballots ? esc(x.ballots) : 'No RFD logged'}</span>`}</td>
          <td class="noprint jdact">${x.rfd ? `<button class="link" data-jdrfd="${i}">${x.rfd.rfd ? 'Edit' : 'Add RFD'}</button>` : `<button class="link" data-jdlog="${i}">Log RFD</button>`}${x.flow ? ` <button class="link" data-jdflow="${x.flow.id}">Flow</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="note">You haven’t had this judge yet, or the round isn’t in RFDs or Tournaments.</p>'}</div>
      <div class="tncardx"><div class="lbl">Where you’ve preffed them</div>${hist.length ? `<table class="tntab"><tbody>${hist.map(h => `<tr><td>${esc(h.s.name || 'Untitled')} <span class="lbl">${esc(h.s.date || '')}</span></td><td>${esc(h.place)}</td><td>${typeof pfBar === 'function' ? pfBar(h.score) : ''}</td></tr>${h.j.notes ? `<tr><td colspan="3" class="lbl pfhn">${esc(h.j.notes)}</td></tr>` : ''}`).join('')}</tbody></table>` : '<p class="note">Not on any of your pref sheets.</p>'}</div>
      <div class="tncardx"><div class="lbl">Other rounds they judged</div>${others.length ? `<p class="note">${others.length} round${others.length === 1 ? '' : 's'} at your tournaments.</p><table class="tntab"><tbody>${others.slice(-12).reverse().map(({ t, r, p }) => `<tr><td>${esc(t.name)} <span class="lbl">${esc(r.name)}</span></td><td class="${p.win === 'A' ? 'jdwin' : ''}">${esc(p.aff)}</td><td class="${p.win === 'N' ? 'jdwin' : ''}">${esc(p.neg)}</td><td>${p.win ? (p.win === 'A' ? 'Aff' : 'Neg') + (p.ballots ? ' ' + esc(p.ballots) : '') : '<span class="lbl">–</span>'}</td></tr>`).join('')}</tbody></table>` : '<p class="note">None in your Tournaments yet.</p>'}</div>
    </div>`;
  JD.yours = yours;
}
// Rounds you've seen them judge: every pairing at your tournaments, plus RFDs for rounds that aren't there.
function jdSeen(e, yours) { const had = new Set(e.judged.map(({ t, r }) => jdKey(t.name) + '|' + rpRound(r.name))); return e.judged.length + yours.filter(x => !x.tid && !had.has(jdKey(x.tourn) + '|' + rpRound(x.round))).length; }
function jdLeanText(l) {
  const p = Math.round(100 * l.a / l.all);
  return p >= 65 ? `Leans aff: voted aff in ${l.a} of ${l.all} decided rounds you’ve seen.` : p <= 35 ? `Leans neg: voted neg in ${l.n} of ${l.all} decided rounds you’ve seen.` : `No clear side lean: aff ${l.a}, neg ${l.n} in the rounds you’ve seen.`;
}
function renderJudgeList(v, all) {
  const q = JD.q.trim().toLowerCase();
  const rows = all.map(e => ({ e, y: jdYours(e) })).filter(({ e }) => !q || `${e.name} ${e.school} ${jdNotes(e).tags.join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => b.y.length - a.y.length || (b.e.rfds.length + b.e.judged.length) - (a.e.rfds.length + a.e.judged.length) || a.e.name.localeCompare(b.e.name));
  v.innerHTML = `<header class="vh"><div><div class="lbl">Everything on one judge</div><h1>Judge profiles</h1></div>
      <div class="row"><button class="btn" data-jd="goprefs">Judge prefs</button><button class="btn solid" data-jd="newprep">Round prep sheet</button></div></header>
    ${!all.length ? `<div class="emptyx"><b>No judges yet.</b><span>A judge gets a profile once they’re on a pref sheet, in an RFD, in your tournament pairings or on a flow. The profile pulls all of that together: your record in front of them, what they said, how they vote and where you preffed them.</span>
      <div class="actions"><button class="btn solid" data-jd="goprefs">Judge prefs</button><button class="btn" data-jd="gorfds">Log an RFD</button></div></div>` : `
    <div class="pftools"><input id="jdQ" type="search" placeholder="Find a judge, school or tag" value="${esc(JD.q)}" aria-label="Find a judge"></div>
    <table class="tntab pftab"><thead><tr><th>Judge</th><th>School</th><th>You</th><th>Rounds seen</th><th>Pref score</th><th>Last</th></tr></thead><tbody>
    ${rows.slice(0, 300).map(({ e, y }) => { const r = jdRec(y); return `<tr><td><button class="link" data-jdopen="${esc(e.key)}">${esc(e.name)}</button></td><td>${esc(e.school)}</td><td>${y.length ? r.txt : '<span class="lbl">–</span>'}</td><td>${jdSeen(e, y)}</td><td>${e.pref && typeof pfBar === 'function' ? pfBar(e.pref.avg) : '<span class="lbl">–</span>'}</td><td>${y[0] ? `${esc(y[0].tourn || '')} <span class="lbl">${esc(y[0].round || '')}</span>` : '<span class="lbl">–</span>'}</td></tr>`; }).join('') || '<tr><td colspan="6" class="lbl">No judges match.</td></tr>'}
    </tbody></table>`}`;
}

/* --- the round prep sheet --- */
const RP_GENERIC = /^(advantage|adv|off|offcase|off case|case|sheet|plan|solvency|inherency|framework|fw|oncase|on case|t|theory|untitled|cx|notes?|\d+)\s*\d*$/i;
const rpTeams = () => {
  const s = new Set();
  for (const t of typeof tourns === 'function' ? tourns() : []) { for (const e of t.teams || []) if (e.code && e.code !== t.me) s.add(e.code); for (const r of t.rounds || []) for (const p of r.pairs || []) for (const c of [p.aff, p.neg]) if (c && c !== t.me) s.add(c); }
  for (const r of S.rfds || []) if (r.opp && !/^bye$/i.test(r.opp)) s.add(r.opp);
  for (const f of S.flows || []) if (f.opp) s.add(f.opp);
  return [...s].sort((a, b) => a.localeCompare(b));
};
// Your next pairing, from the tournament that's on now (or the latest one with your team code).
function rpNext() {
  const list = typeof tourns === 'function' ? tourns().filter(t => t.me) : [];
  const t = list.find(x => typeof tLive === 'function' && tLive(x)) || list.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  const nx = t && typeof tNext4Me === 'function' ? tNext4Me(t) : null;
  return nx && !nx.done ? { tourn: t.name, round: nx.r.name, side: nx.side === 'A' ? 'aff' : 'neg', opp: nx.opp, judge: nx.p.judge || '' } : null;
}
// The attribute for a button that opens the prep sheet filled in with vals.
const rpGo = vals => `data-rpgo="${esc(JSON.stringify(vals || {}))}"`;
function rpOpen(vals) {
  const st = rpState();
  // a new round starts a fresh sheet; the same opponent and judge (or just the same tournament) keep your notes
  const same = vals && ((Object.keys(vals).length === 1 && vals.tourn && vals.tourn === st.tourn) || (jdKey(vals.opp) === jdKey(st.opp) && jdKey(vals.judge) === jdKey(st.judge)));
  if (vals && !same) { Object.assign(st, { tourn: '', round: '', side: '', opp: '', judge: '', args: [], notes: '' }, vals); save(); }
  else if (vals && same && Object.keys(vals).length > 1) { Object.assign(st, vals); save(); }
  go('roundprep');
}
// What the opponent ran against you: the sheets on their side of your flows against them.
function rpTheirArgs(opp) {
  const out = [];
  for (const f of S.flows || []) {
    if (!oppSame(f.opp, opp)) continue;
    const sheets = (f.sheets || []).filter(sh => sh.start && sh.start !== f.side && (sh.name || '').trim() && Object.values(sh.cells || {}).some(c => String(c).trim()));
    out.push({ f, sheets });
  }
  return out.sort((a, b) => (b.f.date || '').localeCompare(a.f.date || ''));
}
function rpOppHistory(opp) {
  const out = [], seen = new Set();
  for (const r of S.rfds || []) if (oppSame(r.opp, opp)) { out.push({ tourn: r.tourn, round: r.round, date: r.date || '', side: r.side, judge: r.judge, result: r.result, rfd: r }); seen.add(jdKey(r.tourn) + '|' + rpRound(r.round)); }
  for (const t of typeof tourns === 'function' ? tourns() : []) {
    if (!t.me) continue;
    for (const r of t.rounds || []) for (const p of r.pairs || []) {
      const aff = p.aff === t.me; if (!aff && p.neg !== t.me) continue; if (!oppSame(aff ? p.neg : p.aff, opp) || seen.has(jdKey(t.name) + '|' + rpRound(r.name))) continue;
      out.push({ tourn: t.name, round: r.name, date: t.date || '', side: aff ? 'aff' : 'neg', judge: p.judge, result: p.win ? ((p.win === 'A') === aff ? 'W' : 'L') : '' });
    }
  }
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
// The opponent's record at every tournament you've tracked that they were at.
function rpOppRecords(opp) {
  const out = [];
  for (const t of typeof tourns === 'function' ? tourns() : []) {
    const st = tStandings(t), x = st.find(s => jdKey(s.code) === jdKey(opp)) || st.find(s => oppSame(s.code, opp));
    if (x && x.w + x.l) out.push({ t, x, rank: st.indexOf(x) + 1, of: st.length });
  }
  return out.sort((a, b) => (b.t.date || '').localeCompare(a.t.date || ''));
}
function rpArgs(st) {
  const s = new Map();
  for (const { sheets } of rpTheirArgs(st.opp)) for (const sh of sheets) { const n = sh.name.trim(); if (!RP_GENERIC.test(n) && !s.has(n.toLowerCase())) s.set(n.toLowerCase(), n); }
  for (const a of st.args || []) if (!s.has(a.toLowerCase())) s.set(a.toLowerCase(), a);
  return [...s.values()].slice(0, 12);
}
// Blocks for an argument: cards in your Files that match it, grouped by the block (or hat) they sit in.
async function rpFind(arg) {
  if (RP.found[arg] || RP.busy[arg]) return; RP.busy[arg] = true;
  try { const r = await api('GET', './api/search?' + new URLSearchParams({ q: arg, kind: 'cards' })); RP.found[arg] = r.results || []; }
  catch { RP.found[arg] = []; }
  RP.busy[arg] = false;
  if (ui.view === 'roundprep') rpPaintBlocks();
}
function rpBlocksHTML(args) {
  if (!args.length) return '<p class="note">Add the arguments you expect (or flow a round against them) to see your blocks for each one.</p>';
  return args.map(a => {
    const nodes = (S.nodes || []).filter(n => (n.title || '').toLowerCase().includes(a.toLowerCase())).slice(0, 4);
    const cards = RP.found[a], G = new Map();
    for (const c of cards || []) { const k = c.file + '|' + (c.block || c.hat || ''); if (!G.has(k)) G.set(k, { c, n: 0 }); G.get(k).n++; }
    const groups = [...G.values()].slice(0, 5);
    return `<div class="rpblk"><div class="rpbh"><b>${esc(a)}</b>${(rpState().args || []).some(x => x.toLowerCase() === a.toLowerCase()) ? `<button class="link noprint" data-rprmarg="${esc(a)}" aria-label="Remove ${esc(a)}">×</button>` : ''}<span class="grow"></span><button class="link noprint" data-rpfiles="${esc(a)}">Search Files</button></div>
      ${!cards ? '<p class="lbl">Looking in your files…</p>' : groups.length ? `<ul>${groups.map(({ c, n }) => `<li><span>${esc(c.block || c.hat || c.tag || 'Card')}</span> <span class="lbl">${esc(String(c.name || '').replace(/\.\w+$/, ''))}${c.hat && c.block && c.hat !== c.block ? ' › ' + esc(c.hat) : ''} · ${n} card${n === 1 ? '' : 's'}</span> <button class="link noprint" data-rpopen="${esc(c.file)}">Open</button></li>`).join('')}</ul>` : '<p class="lbl">Nothing in your files.</p>'}
      ${nodes.length ? `<div class="rpmap"><span class="lbl">Research map:</span> ${nodes.map(n => `<button class="link" data-rpnode="${n.id}">${esc(n.title.slice(0, 80))}</button>`).join(' · ')}</div>` : ''}</div>`;
  }).join('');
}
function rpPaintBlocks() { const el = $('#rpBlocks'); if (el) el.innerHTML = rpBlocksHTML(rpArgs(rpState())); }

function rpJudgeHTML(e, st) {
  if (!e) return '';
  const yours = jdYours(e), rec = jdRec(yours), lean = jdLean(e, yours), nt = jdNotes(e), last = e.pref && e.pref.hist[0];
  const vsOpp = st.opp ? e.judged.filter(({ p }) => oppSame(p.aff, st.opp) || oppSame(p.neg, st.opp)) : [];
  const words = jdWords(yours.filter(x => x.rfd).map(x => x.rfd), 6), lastRfd = yours.find(x => x.rfd && x.rfd.rfd);
  return `<div class="tncardx"><div class="lbl">Judge · <button class="link jdname" data-jdopen="${esc(e.key)}">${esc(e.name)}</button>${e.school ? ` <span>${esc(e.school)}</span>` : ''}</div>
    <div class="rpfacts">
      <div><b>${yours.length ? rec.txt : '–'}</b><span>you in front of them</span></div>
      <div><b>${lean.all ? Math.round(100 * lean.a / lean.all) + '%' : '–'}</b><span>aff wins (${lean.all} rd${lean.all === 1 ? '' : 's'})</span></div>
      <div><b>${last ? esc(last.place) : '–'}</b><span>${last ? 'your pref at ' + esc(last.s.name || 'last sheet') : 'not preffed'}</span></div>
    </div>
    ${nt.tags.length ? `<p>${nt.tags.map(t => `<span class="pftag">${esc(t)}</span>`).join('')}</p>` : ''}
    ${nt.notes ? `<p class="jdnotes">${esc(nt.notes.length > 500 ? nt.notes.slice(0, 500) + '…' : nt.notes)}</p>` : ''}
    ${lean.all >= 3 ? `<p class="note">${jdLeanText(lean)}</p>` : ''}
    ${words ? `<div class="jdwcols">${words}</div>` : ''}
    ${lastRfd ? `<p class="note"><b>Last RFD (${esc([lastRfd.tourn, lastRfd.round].filter(Boolean).join(' '))}, ${lastRfd.result === 'W' ? 'won' : lastRfd.result === 'L' ? 'lost' : 'no result'}):</b> ${esc(lastRfd.rfd.rfd.trim().slice(0, 400))}${lastRfd.rfd.rfd.trim().length > 400 ? '…' : ''}</p>` : ''}
    ${vsOpp.length ? `<p class="note"><b>Judged ${esc(st.opp)} ${vsOpp.length} time${vsOpp.length === 1 ? '' : 's'}:</b> ${vsOpp.map(({ t, r, p }) => { const aff = oppSame(p.aff, st.opp); return `${esc(r.name)} at ${esc(t.name)} on ${aff ? 'aff' : 'neg'}${p.win ? ((p.win === 'A') === aff ? ', won' : ', lost') : ''}`; }).join('; ')}.</p>` : ''}
    ${!yours.length && !nt.notes && !lean.all && !last ? '<p class="note">Nothing on this judge yet. Check their paradigm before the round.</p>' : ''}
    <div class="actions noprint"><a class="btn" href="${esc(jdParadigm(e))}" target="_blank" rel="noopener">Paradigm ↗</a></div></div>`;
}

function renderRoundPrep() {
  const v = $('#v-roundprep'), st = rpState(), all = jdIndex(), nx = rpNext();
  jdNavOn('tourn');
  const tn = typeof tourns === 'function' ? tourns() : [];
  const judges = jdSplit(st.judge).map(n => jdFind(all, n) || { key: jdKey(n), name: n, names: new Map(), pref: null, rfds: [], judged: [], flows: [], school: '' });
  const hist = st.opp ? rpOppHistory(st.opp) : [], recs = st.opp ? rpOppRecords(st.opp) : [], ran = st.opp ? rpTheirArgs(st.opp) : [], args = rpArgs(st);
  const title = [st.round && (/^\d+$/.test(st.round) ? 'R' + st.round : st.round), rpSideName(st.side), st.opp && 'vs ' + st.opp].filter(Boolean).join(' ');
  v.innerHTML = `<header class="vh"><div><div class="lbl">${esc(st.tourn || 'Round prep sheet')}</div><h1>${esc(title || 'Round prep')}</h1>${st.judge ? `<div class="jdsub"><span>Judge: ${esc(st.judge)}</span></div>` : ''}</div>
      <div class="row noprint">${nx ? '<button class="btn" data-rp="next">Use my next round</button>' : ''}<button class="btn" data-rp="clear">Clear</button><button class="btn solid" data-rp="print">Print</button></div></header>
    <form id="rpForm" class="rpform noprint" autocomplete="off">
      <label><span class="lbl">Opponent</span><input name="opp" list="rpTeams" value="${esc(st.opp)}" placeholder="Team code, e.g. Example AB"></label>
      <label><span class="lbl">Judge (or panel)</span><input name="judge" list="rpJudges" value="${esc(st.judge)}" placeholder="Name; for a panel, separate with commas"></label>
      <label><span class="lbl">Tournament</span><input name="tourn" list="rpTourns" value="${esc(st.tourn)}"></label>
      <label class="rpsm"><span class="lbl">Round</span><input name="round" value="${esc(st.round)}" placeholder="R3"></label>
      <div><span class="lbl">Your side</span>${seg('rpside', [['aff', 'Aff'], ['neg', 'Neg'], ['', 'Not sure']], st.side || '')}</div>
      <datalist id="rpTeams">${rpTeams().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <datalist id="rpJudges">${all.map(e => `<option value="${esc(e.name)}">`).join('')}</datalist>
      <datalist id="rpTourns">${tn.map(t => `<option value="${esc(t.name)}">`).join('')}</datalist>
    </form>
    ${!st.opp && !st.judge ? `<div class="emptyx noprint"><b>Pick an opponent and a judge.</b><span>The sheet pulls together your past rounds against them, what they ran on your flows, their record at tournaments you’ve tracked, how the judge decides, and your blocks for each argument. Print it or keep it open in the round.</span>
      ${nx ? `<div class="actions"><button class="btn solid" data-rp="next">Use my next round (${esc(nx.round)} vs ${esc(nx.opp)})</button></div>` : ''}</div>` : `
    <div class="tngrid rpgrid">
      ${st.opp ? `<div class="tncardx"><div class="lbl">Opponent · ${esc(st.opp)}</div>
        ${hist.length ? `<p><b>You’re ${jdRec(hist).txt} against them.</b></p><table class="tntab"><tbody>${hist.map(h => `<tr><td>${rpRes(h.result)}</td><td>${esc(h.tourn || '')} <span class="lbl">${esc(h.round || '')}</span></td><td>${rpSideName(h.side)}</td><td>${esc(h.judge || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="note">You haven’t debated them in any round Podium knows about.</p>'}
        ${recs.length ? `<div class="lbl h">Their record</div><table class="tntab"><tbody>${recs.map(({ t, x, rank, of }) => `<tr><td>${esc(t.name)}</td><td><b>${x.w}–${x.l}</b></td><td>Aff ${x.aw}–${x.al}</td><td>Neg ${x.nw}–${x.nl}</td><td class="lbl">${ordinal(rank)} of ${of}</td></tr>`).join('')}</tbody></table>` : ''}</div>` : ''}
      ${judges.map(e => rpJudgeHTML(e, st)).join('')}
      ${st.opp ? `<div class="tncardx"><div class="lbl">What they ran against you</div>${ran.length ? ran.map(({ f, sheets }) => `<p><span class="lbl">${esc(flowTitle(f))}</span><br>${sheets.length ? sheets.map(sh => `<span class="rparg">${esc(sh.name)}</span>`).join(' ') : '<span class="lbl">No sheets from their side.</span>'} <button class="link noprint" data-jdflow="${f.id}">Flow</button></p>`).join('') : '<p class="note">No flows against them yet. Arguments you add below show up in your blocks.</p>'}</div>` : ''}
      <div class="tncardx wide"><div class="rpbh"><div class="lbl">Your blocks</div><span class="grow"></span>
        <form id="rpArgForm" class="noprint rpaddarg"><input name="arg" placeholder="Add an argument, e.g. Cap K" aria-label="Add an argument"><button class="btn">Add</button></form></div>
        <div id="rpBlocks" class="rpblocks">${rpBlocksHTML(args)}</div></div>
      <div class="tncardx wide"><div class="lbl">Notes for this round</div><textarea id="rpNotes" class="noprint" rows="5" placeholder="Strategy, what to go for, what to avoid in front of this judge…">${esc(st.notes || '')}</textarea><div class="printonly rpnotesp">${esc(st.notes || '')}</div></div>
    </div>`}`;
  for (const a of args) rpFind(a);
}

/* --- clicks and typing --- */
// Capture phase, so a judge's name inside an RFD row or a pairing opens the profile instead of the row.
document.addEventListener('click', e => {
  const jn = e.target.closest('[data-jdname]'); if (jn) { e.preventDefault(); e.stopPropagation(); if (e.target.closest('#drawer')) closeDrawer(); return jdOpenName(jn.dataset.jdname); }
  const jo = e.target.closest('[data-jdopen]'); if (jo) { e.preventDefault(); e.stopPropagation(); if (e.target.closest('#drawer')) closeDrawer(); JD.key = jo.dataset.jdopen; return go('judge'); }
  const rg = e.target.closest('[data-rpgo]'); if (rg) { e.preventDefault(); e.stopPropagation(); let v = null; try { v = JSON.parse(rg.dataset.rpgo || 'null'); } catch { } return rpOpen(v && Object.keys(v).length ? v : null); }
}, true);
document.addEventListener('click', e => {
  if ((ui.view !== 'judge' && ui.view !== 'roundprep') || e.target.closest('#drawer')) return;
  const fl = e.target.closest('[data-jdflow]'); if (fl) { ui.flowId = fl.dataset.jdflow; ui.sheetId = null; return go('flow'); }
  const a = e.target.closest('[data-jd]')?.dataset.jd;
  if (a === 'list') { JD.key = ''; return renderJudge(); }
  if (a === 'print' || e.target.closest('[data-rp="print"]')) return window.print();
  if (a === 'goprefs') return go('prefs');
  if (a === 'gorfds') { ru.tab = 'rounds'; go('rfds'); return rfdEdit(); }
  if (a === 'newprep') return rpOpen();
  const e_ = ui.view === 'judge' && jdIndex().find(x => x.key === JD.key);
  if (a === 'edit' && e_) return pfJudge(e_.pref ? e_.pref.key : e_.key, null, null);
  if (a === 'prep' && e_) { const nx = rpNext(); return rpOpen(nx && jdSplit(nx.judge).some(n => jdKey(n) === e_.key || e_.names.has(n)) ? nx : { judge: e_.name }); }
  if (a === 'rfds' && e_) { ru.q = e_.name.split(' ').pop(); ru.tourn = ''; ru.word = ''; ru.tab = 'rounds'; return go('rfds'); }
  const ri = e.target.closest('[data-jdrfd]'); if (ri) { const x = (JD.yours || [])[+ri.dataset.jdrfd]; if (x && x.rfd) return rfdEdit(x.rfd); }
  const li = e.target.closest('[data-jdlog]'); if (li && e_) { // log an RFD for a round from Tournaments, already filled in
    const x = (JD.yours || [])[+li.dataset.jdlog]; if (!x) return;
    return rfdEdit(null, { tourn: x.tourn, date: x.date, round: x.round, side: x.side, opp: x.opp, judge: e_.name, result: x.result, rfd: '' });
  }
  const rp = e.target.closest('[data-rp]')?.dataset.rp;
  if (rp === 'next') { const nx = rpNext(); if (nx) { Object.assign(rpState(), nx, { args: [], notes: '' }); save(); } return renderRoundPrep(); }
  if (rp === 'clear') return undoable('Cleared the prep sheet', ['roundPrep'], () => { S.roundPrep = null; renderRoundPrep(); });
  const sb = e.target.closest('.seg[data-seg="rpside"] button'); if (sb) { rpState().side = sb.dataset.v; save(); return renderRoundPrep(); }
  const rm = e.target.closest('[data-rprmarg]'); if (rm) { const st = rpState(); st.args = (st.args || []).filter(x => x.toLowerCase() !== rm.dataset.rprmarg.toLowerCase()); save(); return renderRoundPrep(); }
  const fs = e.target.closest('[data-rpfiles]'); if (fs && typeof fs_ !== 'undefined') { fs_.q = fs.dataset.rpfiles; fs_.kind = 'cards'; go('files'); return typeof fsearch === 'function' && fsearch(); }
  const op = e.target.closest('[data-rpopen]'); if (op) return api('POST', './api/search/open', { file: op.dataset.rpopen }).catch(err => toast(err.message));
  const nd = e.target.closest('[data-rpnode]'); if (nd) { const n = (S.nodes || []).find(x => x.id === nd.dataset.rpnode); if (n) { ui.boardId = n.boardId; ui.sel = { kind: 'node', id: n.id }; go('map'); } }
});
document.addEventListener('change', e => {
  if (ui.view !== 'roundprep') return;
  const f = e.target.form;
  if (f && f.id === 'rpForm' && e.target.name) { // repaint once focus has moved on, and keep it where it went
    rpState()[e.target.name] = e.target.value.trim(); save();
    return setTimeout(() => { const n = document.activeElement && document.activeElement.form && document.activeElement.form.id === 'rpForm' ? document.activeElement.name : ''; renderRoundPrep(); if (n) $(`#rpForm [name="${n}"]`)?.focus(); });
  }
  if (e.target.id === 'rpNotes') { rpState().notes = e.target.value; save(); const p = $('.rpnotesp'); if (p) p.textContent = e.target.value; }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'rpForm') { e.preventDefault(); return; }
  if (e.target.id !== 'rpArgForm') return;
  e.preventDefault(); const v = e.target.arg.value.trim(); if (!v) return;
  const st = rpState(); st.args = st.args || []; if (!st.args.some(x => x.toLowerCase() === v.toLowerCase())) st.args.push(v.slice(0, 80)); save(); renderRoundPrep();
  $('#rpArgForm input')?.focus();
});
document.addEventListener('input', e => {
  if (e.target.id !== 'jdQ') return;
  JD.q = e.target.value; const pos = e.target.selectionStart; renderJudge();
  const q = $('#jdQ'); if (q) { q.focus(); q.setSelectionRange(pos, pos); }
});
RENDERERS.judge = renderJudge;
RENDERERS.roundprep = renderRoundPrep;
