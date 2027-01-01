/* ---------------- Season stats: your win rate by side, argument, judge and tournament (the Stats tab on RFDs) ---------------- */
// Every round you have a result for, from two places: the RFDs you logged, and your rounds on the Tournaments page
// (when the tournament has your team code set). The same round in both counts once. Arguments come from the words in
// the judge's reasons and the sheet names on flows linked to the round; judge types come from the tags and pref scores
// in Judge prefs. Plain counting in the app: no AI, no account.
const su = ui.stats = ui.stats || { phase: '', side: '' };
const stNorm = s => String(s || '').trim().toLowerCase();
const stRoundKey = s => stNorm(s).replace(/^r(ound|d)?\s*/, '').replace(/\s+/g, ' ');
const stIsElim = name => typeof rfdOrder === 'function' && rfdOrder({ round: name }) >= 1000 && rfdOrder({ round: name }) < 1999;
// A judge field can be a panel: "Smith, Jones" or "Smith & Jones" or "Smith / Jones".
const stJudges = s => String(s || '').split(/\s*(?:,|;|&|\/|\band\b)\s*/i).map(x => x.trim()).filter(x => x && !/^(tba|tbd|n\/a|-+)$/i.test(x));
const stJudgeKey = name => String(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

// What a round was about. Short forms (T, K, CP, DA) only count in capitals, so "a k" in passing doesn't.
const ST_ARGS = [
  ['Topicality', /\bT\b(?!-)|\btopicality\b|\bextra-?T\b|\bFX?T\b|\bvagueness\b/],
  ['Theory', /\btheory\b|\bcondo\b|\bconditionality\b|\bPICs? bad\b|\bdispo\b|\bperf con\b|\breject the (team|arg)/i],
  ['Counterplans', /\bCPs?\b|\bPICs?\b|\bcounter-?plans?\b|\bprocess cp\b|\badvantage cp\b/],
  ['Disads', /\bDAs?\b|\bdis-?ads?\b|\bdisadvantages?\b|\bpolitics\b|\bptx\b|\belections?\b/],
  ['Kritiks', /\bK\b|\bkritiks?\b|\bkritikal\b|\bcap(italism)?\b|\bthe alt\b|\balternative\b|\bsecuriti[sz]ation\b|\bset ?col\b|\bafro-?pess/],
  ['Framework', /\bFW\b|\bframework\b|\bT-?USFG\b|\bclash\b|\bfairness\b/],
  ['Case', /\bcase\b|\bsolvency\b|\badvantages?\b|\badvs?\b|\binherency\b|\bcircumvention\b/i],
  ['Impact turns', /\bimpact turns?\b|\bdedev\b|\bspark\b|\bwarming good\b|\bheg(emony)? bad\b/i],
  ['Perms', /\bperms?\b|\bpermutations?\b/i],
  ['Dropped args', /\bdropped\b|\bconceded\b|\bconcession\b|\bundercovered\b|\bnot answered\b/i],
];
const stArgs = text => ST_ARGS.filter(([, re]) => re.test(text)).map(([n]) => n);

// Every decided round, newest tournament last. With a team code (My team), only that team's: a tournament set to
// another code is left out (and its RFDs), and one with no code set still counts if the code is in its pairings.
function stRounds(code) {
  const out = [], byKey = new Map(), other = new Set();
  const add = r => { const k = stNorm(r.tourn) + '|' + stRoundKey(r.round); if (r.round && byKey.has(k)) return byKey.get(k); if (r.round) byKey.set(k, r); out.push(r); return r; };
  // Tournaments first: they carry flows, speaks and the full judge panel
  for (const t of (typeof tourns === 'function' ? tourns() : [])) {
    if (code && t.me && stNorm(t.me) !== stNorm(code)) { other.add(stNorm(t.name)); continue; }
    const me = t.me || (code && (t.rounds || []).flatMap(r => (r.pairs || []).flatMap(p => [p.aff, p.neg])).find(c => stNorm(c) === stNorm(code)));
    if (!me) continue;
    for (const r of t.rounds || []) for (const p of r.pairs || []) if ((p.aff === me || p.neg === me) && p.win) {
      const aff = p.aff === me, fl = typeof tFlowFor === 'function' ? tFlowFor(t, r, p) : null;
      add({ tourn: t.name, date: t.date || '', round: r.name, elim: !!r.elim, side: aff ? 'aff' : 'neg', opp: aff ? p.neg : p.aff, judge: p.judge || '', won: (p.win === 'A') === aff,
        text: fl ? (fl.sheets || []).filter(s => s.side !== fl.side && !/^case$/i.test(s.name || '')).map(s => s.name).join(' · ') : '', from: 'tourn' });
    }
    const hasElims = (t.rounds || []).some(r => r.elim && r.pairs.some(p => p.win && (p.aff === me || p.neg === me)));
    const b = !hasElims && t.bracket && Object.keys(t.bracket.wins || {}).length && typeof tBracket === 'function' ? tBracket(t, tStandings(t)) : null;
    if (b) for (const r of b.rounds) for (const m of r.ms) if (m.win && m.a && m.c && (m.a === me || m.c === me))
      add({ tourn: t.name, date: t.date || '', round: r.name, elim: true, side: '', opp: m.a === me ? m.c : m.a, judge: '', won: m.win === me, text: '', from: 'tourn' });
  }
  // Then RFDs: a round already here gets the judge's reasons (and side or judge if missing); a new one is added.
  for (const r of (typeof rfds === 'function' ? rfds() : [])) {
    if ((r.result !== 'W' && r.result !== 'L') || other.has(stNorm(r.tourn))) continue;
    const x = add({ tourn: r.tourn || '', date: r.date || '', round: r.round || '', elim: stIsElim(r.round), side: r.side || '', opp: r.opp || '', judge: r.judge || '', won: r.result === 'W', text: '', from: 'rfd' });
    if (x.from === 'tourn') { if (!x.side) x.side = r.side || ''; if (!x.judge) x.judge = r.judge || ''; if (!x.date) x.date = r.date || ''; }
    x.rfd = r.rfd || ''; x.text = [x.text, r.rfd || ''].filter(Boolean).join('\n');
  }
  for (const r of out) { r.args = stArgs(r.text); r.judges = stJudges(r.judge); }
  return out;
}

// What kind of judge: your tags on them in Judge prefs, and where they usually sit on your pref sheets.
function stJudgeTypes() {
  const M = new Map();
  for (const e of (typeof pfDb === 'function' ? pfDb() : [])) M.set(stJudgeKey(`${e.first || ''} ${e.last || ''}`), e);
  return name => {
    const e = M.get(stJudgeKey(name)); if (!e) return ['Not in Judge prefs'];
    const out = (e.tags || []).map(t => 'Tag: ' + t);
    out.push(e.avg == null ? 'Never preffed' : e.avg >= 67 ? 'Preffed high' : e.avg >= 34 ? 'Preffed middle' : 'Preffed low or struck');
    return out;
  };
}

/* --- drawing it --- */
const stRec = xs => { const w = xs.filter(x => x.won).length; return { w, l: xs.length - w, n: xs.length }; };
const stPct = ({ w, n }) => n ? Math.round(100 * w / n) + '%' : '–';
function stGroup(rows, keyOf) {
  const G = new Map();
  for (const r of rows) for (const k of new Set([].concat(keyOf(r)).filter(Boolean))) { if (!G.has(k)) G.set(k, []); G.get(k).push(r); }
  return [...G.entries()];
}
// One row: the name, then wins (green) and losses (red) side by side, as long as the rounds behind them.
function stBar(label, rows, max, act) {
  const c = stRec(rows), tip = `${label}: ${c.w} won, ${c.l} lost (${stPct(c)} of ${c.n})`;
  return `<${act ? 'button' : 'div'} class="stbar"${act ? ` data-stgo="${esc(act)}"` : ''} title="${esc(tip)}" aria-label="${esc(tip)}">
    <span class="stname">${esc(label)}</span>
    <span class="sttrack" aria-hidden="true">${c.w ? `<i class="w" style="width:${100 * c.w / max}%"></i>` : ''}${c.l ? `<i class="l" style="width:${100 * c.l / max}%"></i>` : ''}</span>
    <b>${c.w}–${c.l}</b><span class="stpct">${stPct(c)}</span></${act ? 'button' : 'div'}>`;
}
function stCard(title, groups, opt = {}) {
  const list = groups.filter(([, v]) => v.length >= (opt.min || 1));
  if (!opt.keepOrder) list.sort((a, b) => b[1].length - a[1].length || stRec(b[1]).w / b[1].length - stRec(a[1]).w / a[1].length || a[0].localeCompare(b[0]));
  const shown = list.slice(0, opt.limit || 12), max = Math.max(1, ...shown.map(([, v]) => v.length));
  return `<div class="tncardx stcard ${opt.wide ? 'wide' : ''}"><div class="lbl">${title}</div>${opt.note ? `<p class="note">${opt.note}</p>` : ''}
    ${shown.length ? shown.map(([k, v]) => stBar(k, v, max, opt.go ? opt.go(k) : '')).join('') : `<div class="empty">${opt.empty || 'Not enough rounds yet.'}</div>`}
    ${list.length > shown.length ? `<p class="lbl">+${list.length - shown.length} more</p>` : ''}</div>`;
}
// Win rate at each tournament, in date order, with a line at 50%.
function stTrend(groups) {
  if (groups.length < 2) return '';
  return `<div class="tncardx stcard wide"><div class="lbl">Win rate by tournament, oldest first</div>
    <div class="stcols" role="img" aria-label="Win rate at each tournament">${groups.map(([k, v]) => { const c = stRec(v), p = Math.round(100 * c.w / c.n);
      return `<button class="stcol" data-stgo="t:${esc(k)}" title="${esc(`${k}: ${c.w}–${c.l} (${p}%)`)}"><span class="stcolbar"><i class="${p >= 50 ? 'w' : 'l'}" style="height:${Math.max(2, p)}%"></i></span><b>${p}%</b><span class="stcoln">${esc(k)}</span></button>`; }).join('')}
      <span class="stmid" aria-hidden="true"></span></div>
    <p class="note">Green at or above half, red below. The line marks 50%.</p></div>`;
}

function stHTML() {
  const every = stRounds();
  if (!every.length) return `<div class="emptyx"><b>No results yet.</b><span>Season stats count every round with a result: the RFDs you log here (with Won or Lost set), and your rounds on the Tournaments page once a tournament has your team code (Details) and winners clicked.</span>
    <div class="actions"><button class="btn solid" data-rf="new">Log an RFD</button><button class="btn" data-stgo="view:tourn">Open Tournaments</button></div></div>`;
  const rows = every.filter(r => (!su.phase || (su.phase === 'elim') === r.elim) && (!su.side || r.side === su.side));
  const all = stRec(rows), aff = stRec(rows.filter(r => r.side === 'aff')), neg = stRec(rows.filter(r => r.side === 'neg')), el = stRec(rows.filter(r => r.elim));
  // tournaments in date order (undated ones keep the order they were added in)
  const tFirst = new Map(); rows.forEach((r, i) => { const k = r.tourn || 'No tournament', d = r.date || ''; const c = tFirst.get(k); if (!c || (d && (!c.d || d < c.d))) tFirst.set(k, { d: d || (c && c.d) || '', i: c ? c.i : i }); });
  const byT = stGroup(rows, r => r.tourn || 'No tournament').sort((a, b) => { const x = tFirst.get(a[0]), y = tFirst.get(b[0]); return (x.d && y.d ? x.d.localeCompare(y.d) : 0) || x.i - y.i; });
  const jt = stJudgeTypes(), withReasons = rows.filter(r => r.text.trim()).length;
  const prefs = typeof pfSheets === 'function' && pfSheets().length;
  return `<div class="tnhead">
      <div class="tnstat rfdw"><b>${all.w}–${all.l}</b><span>record · ${stPct(all)}</span></div>
      <div class="tnstat"><b>${aff.w}–${aff.l}</b><span>aff · ${stPct(aff)}</span></div>
      <div class="tnstat"><b>${neg.w}–${neg.l}</b><span>neg · ${stPct(neg)}</span></div>
      <div class="tnstat"><b>${el.w}–${el.l}</b><span>elims</span></div>
      <div class="tnstat"><b>${byT.length}</b><span>tournament${byT.length === 1 ? '' : 's'}</span></div>
    </div>
    <div class="pftools rfdtools">
      ${seg('stphase', [['', 'Every round'], ['prelim', 'Prelims'], ['elim', 'Elims']], su.phase)}
      ${seg('stside', [['', 'Both sides'], ['aff', 'Aff'], ['neg', 'Neg']], su.side)}
      <span class="lbl">${every.length} round${every.length === 1 ? '' : 's'} with a result, from your RFDs and the Tournaments page. Green is won, red is lost.</span>
    </div>
    ${!rows.length ? '<p class="lbl">No rounds match.</p>' : `<div class="tngrid">
      ${stTrend(byT)}
      ${stCard('By side', [['Aff', rows.filter(r => r.side === 'aff')], ['Neg', rows.filter(r => r.side === 'neg')], ['Side not set', rows.filter(r => !r.side && !r.elim)]].filter(([, v]) => v.length), { keepOrder: true })}
      ${stCard('By argument', stGroup(rows, r => r.args), { note: `Rounds where the judge’s reasons or your flow’s sheet names mention it (${withReasons} of ${rows.length} rounds have either).`, empty: 'Write the judge’s reasons on your RFDs, or link flows to your rounds, and the arguments show up here.' })}
      ${stCard('By judge type', stGroup(rows, r => r.judges.flatMap(jt)), { note: prefs ? 'From your tags and pref scores in Judge prefs. Panels count for each judge’s type.' : 'Add judges to a pref sheet or tag them in Judge prefs to sort them by type.', empty: 'No judges written down yet.' })}
      ${stCard('By tournament', byT, { keepOrder: true, limit: 30, go: k => 't:' + k })}
      ${stCard('Judges you’ve had more than once', stGroup(rows, r => r.judges), { min: 2, go: k => 'q:' + k, empty: 'No judge more than once yet.' })}
      ${stCard('Opponents you’ve hit more than once', stGroup(rows, r => r.opp), { min: 2, go: k => 'q:' + k, empty: 'No opponent more than once yet.' })}
    </div>`}`;
}

document.addEventListener('click', e => {
  if (ui.view !== 'rfds' || e.target.closest('#drawer')) return;
  const sb = e.target.closest('.seg[data-seg^="st"] button');
  if (sb) { const k = { stphase: 'phase', stside: 'side' }[sb.parentElement.dataset.seg]; if (k) { su[k] = sb.dataset.v; renderRfds(); } return; }
  const to = e.target.closest('[data-stgo]')?.dataset.stgo; if (!to) return;
  if (to === 'view:tourn') return go('tourn');
  // a tournament, judge or opponent: show those rounds on the Rounds tab
  ru.tab = 'rounds'; ru.word = ''; ru.side = su.side; ru.res = '';
  if (to.startsWith('t:')) { const t = to.slice(2); ru.tourn = t === 'No tournament' ? '' : t; ru.q = ''; } else { ru.tourn = ''; ru.q = to.slice(2); }
  renderRfds();
});
