/* ---------------- RFDs: the reasons judges gave for each round, and what keeps coming up in wins and losses ---------------- */
// Log each round's decision (tournament, round, side, opponent, judge, win or loss) and the judge's reasons. The page
// counts the words and two-word phrases that come up most in the rounds you won (green) and the ones you lost (red),
// with ordinary words like "the" and "because" left out. Import a feedback doc (Word or text) laid out with headings, and
// export everything back out as a Word file in the same layout. Plain counting in the app: no AI, no account.
VIEWS.push('rfds');
ICONS.rfd = '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4"/><path d="M8.5 13l2 2 4-4.5"/><path d="M8 18h8"/>';
const ru = ui.rfds = ui.rfds || { tourn: '', side: '', res: '', q: '', word: '', mode: 'words', tab: 'profile' };
const rfds = () => (S.rfds = S.rfds || []);
const rfdSide = s => s === 'aff' ? 'Aff' : s === 'neg' ? 'Neg' : '';
const rfdClean = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

/* --- counting words --- */
// Common English words, filler from quick notes, and words every RFD has (aff, neg, voted…) so they don't crowd out
// the reasons themselves.
const RFD_STOP = new Set(`a about above after again against all almost also although am an and any are aren't as at be because been before
being below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each either else enough
even ever every few for from further get gets getting got had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers
herself him himself his how how's however i i'd i'll i'm i've if in into is isn't it it's its itself just let's lot lots me might more most
much must mustn't my myself no nor not now of off on once one only or other ought our ours ourselves out over own per pretty prob probably
quite rather re really same say said says she she'd she'll she's should shouldn't so some something still such than that that's the their
theirs them themselves then there there's these they they'd they'll they're they've thing things this those though through thus to too
under until up upon us very was wasn't we we'd we'll we're we've were weren't what what's when when's where where's whether which while
who who's whom why why's will with within without won't would wouldn't yet you you'd you'll you're you've your yours yourself yourselves
also bc b/c w/ w/o etc eg ie like kind kinda sort sorta maybe ok okay yeah yes well got gonna wanna lol im dont doesnt didnt cant wont isnt
aff affs neg negs affirmative negative voted vote votes voting decision rfd judge round rounds debate debater debaters team teams side
good fine nice better right need needs needed think thought make makes made way ways go going goes went getting tho thru u ur`.split(/\s+/).filter(Boolean));
// Words every judge uses whatever decided the round (dropped, winning, bad, read…). They start on the list of words
// to leave out, which you can edit on the page; the list above stays out always.
const RFD_GENERIC = `drop drops dropped dropping winning win wins won winner lose loses losing lost loss bad worse worst good better best great
strong stronger weak weaker read reads reading reread argument arguments arg args claim claims point points speech speeches clear clearer
clarity unclear time times explain explained explanation explaining extend extended extension answer answers answered respond response
responses said tell told saying talk talked mention mentioned card cards ev evidence issue issues work works worked problem problems
missing ballot ballots flow flowed line lines overall less`.split(/\s+/).filter(Boolean);
const rfdHidden = () => (S.settings.rfdHide = Array.isArray(S.settings.rfdHide) ? S.settings.rfdHide : RFD_GENERIC.slice());
let rfdSkip = null; // RFD_STOP plus your hidden words, rebuilt on each render
const rfdStop = w => (rfdSkip || RFD_STOP).has(w);
// Words in a piece of text, lower case. Keeps debate shorthand like 1AR, 2NR, CP, DA and K.
function rfdWords(text) {
  return String(text || '').toLowerCase().replace(/[’‘]/g, "'").split(/[^a-z0-9'+]+/).map(w => w.replace(/^'+|'+$/g, '').replace(/'s$/, ''))
    .filter(w => w && (w.length > 1 || w === 'k') && !/^\d+$/.test(w));
}
// What the judge said. "Voted neg" and the like count for nothing: those words are on the stop list.
const rfdBody = r => String(r.rfd || '');
// For each word (or two-word phrase), how many of these rounds mention it at least once.
function rfdCount(list, phrases) {
  const M = new Map();
  for (const r of list) {
    const seen = new Set();
    for (const line of rfdBody(r).split(/\n|[.;!?]|->|→/)) {
      const w = rfdWords(line);
      if (!phrases) { for (const x of w) if (!rfdStop(x)) seen.add(x); continue; }
      for (let i = 0; i + 1 < w.length; i++) if (!rfdStop(w[i]) && !rfdStop(w[i + 1]) && w[i] !== w[i + 1]) seen.add(w[i] + ' ' + w[i + 1]);
    }
    for (const x of seen) M.set(x, (M.get(x) || 0) + 1);
  }
  return [...M.entries()].filter(([, n]) => !phrases || n > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
const rfdHas = (r, word) => { const w = rfdWords(rfdBody(r)).join(' '); return (' ' + w + ' ').includes(' ' + word + ' '); };

/* --- the list --- */
const rfdTourns = () => [...new Set(rfds().map(r => r.tourn || ''))];
function rfdFiltered(noWord) {
  const q = ru.q.trim().toLowerCase();
  return rfds().filter(r => (!ru.tourn || (r.tourn || '') === ru.tourn) && (!ru.side || r.side === ru.side) && (!ru.res || (ru.res === '-' ? !r.result : r.result === ru.res))
    && (!q || `${r.tourn} ${r.round} ${r.opp} ${r.judge} ${r.rfd}`.toLowerCase().includes(q)) && (noWord || !ru.word || rfdHas(r, ru.word)));
}
// Rounds in order: by date, then prelims by number, then elims from doubles to finals.
const RFD_ELIMS = ['trip', 'doub', 'octa', 'octo', 'quar', 'semi', 'fina'];
function rfdOrder(r) {
  const s = String(r.round || '').toLowerCase(), n = s.match(/\d+/), e = RFD_ELIMS.findIndex(x => s.includes(x));
  return e >= 0 ? 1000 + e : n ? +n[0] : 999;
}
// Newest tournament first (oldest first for the Word file, like a feedback doc), rounds in order inside each.
function rfdGroups(list, oldestFirst) {
  const G = new Map();
  for (const r of list) { const k = r.tourn || ''; if (!G.has(k)) G.set(k, []); G.get(k).push(r); }
  const last = a => a.reduce((m, r) => (r.date || '') > m ? r.date : m, '');
  const first = a => Math.min(...a.map(r => r.created || 0));
  return [...G.entries()].map(([name, rs]) => ({ name, rs: rs.sort((a, b) => (a.date || '').localeCompare(b.date || '') || rfdOrder(a) - rfdOrder(b) || (a.created || 0) - (b.created || 0)) }))
    .sort((a, b) => (last(b.rs).localeCompare(last(a.rs)) || first(b.rs) - first(a.rs)) * (oldestFirst ? -1 : 1));
}
// The heading with the opponent as a link to their team profile when the name looks like a team code
const rfdHeadHTML = r => { const h = esc(rfdHead(r)), o = 'vs ' + esc(r.opp || ''); return r.opp && typeof teamLink === 'function' && sctLooksTeam(r.opp) && h.includes(o) ? h.replace(o, 'vs ' + teamLink(r.opp)) : h; };
const rfdHead = r => [r.round, /^bye$/i.test(r.opp || '') ? 'Bye' : [rfdSide(r.side), r.opp ? 'vs ' + r.opp : ''].filter(Boolean).join(' '), r.date && !r.round ? r.date.slice(5).split('-').map(Number).join('/') : ''].filter(Boolean).join('---') || 'Round';
const rfdRes = r => r.result === 'W' ? '<span class="rfdres w">W</span>' : r.result === 'L' ? '<span class="rfdres l">L</span>' : '<span class="rfdres">–</span>';
function rfdMark(text) {
  const t = esc(text); if (!ru.word) return t;
  const parts = ru.word.split(' ').map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join("[^a-z0-9'+]+");
  return t.replace(new RegExp(`(^|[^a-z0-9'+])(${parts})(?=$|[^a-z0-9'+])`, 'gi'), '$1<mark>$2</mark>');
}

function renderRfds() {
  const v = $('#v-rfds'), all = rfds();
  rfdSkip = new Set([...RFD_STOP, ...rfdHidden()]);
  if (ru.tourn && !rfdTourns().includes(ru.tourn)) ru.tourn = '';
  const base = rfdFiltered(true), list = ru.word ? base.filter(r => rfdHas(r, ru.word)) : base;
  const W = base.filter(r => r.result === 'W'), L = base.filter(r => r.result === 'L');
  const rec = (side) => { const a = base.filter(r => r.side === side); return `${a.filter(r => r.result === 'W').length}–${a.filter(r => r.result === 'L').length}`; };
  v.innerHTML = `<header class="vh"><div><div class="lbl">Your team, reasons for decision, season stats and opponents</div><h1>Team profile</h1></div>
      <div class="row">${all.length ? '<button class="btn" data-rf="export">Export .docx</button>' : ''}<button class="btn" data-rf="import">Import a doc</button><button class="btn solid" data-rf="new">Log an RFD</button></div></header>
    ${seg('rftab', [['profile', 'Profile'], ['rounds', 'RFDs'], ['stats', 'Season stats'], ...(typeof oppListHTML === 'function' ? [['opps', 'Opponents']] : [])], ru.tab)}
    ${ru.tab === 'profile' && typeof mtHTML === 'function' ? `<div class="rfdpane"><section class="hometeam" aria-label="My team">${mtHTML()}</section></div>` : ru.tab === 'stats' && typeof stHTML === 'function' ? `<div class="rfdpane">${stHTML()}</div>` : ru.tab === 'opps' && typeof oppListHTML === 'function' ? `<div class="rfdpane">${oppListHTML()}</div>` : !all.length ? `<div class="emptyx"><b>No RFDs yet.</b><span>After each round, write down what the judge said and who they voted for. Once you have a few, this page shows the reasons that keep coming up when you win and when you lose. Already keep a feedback doc? Import it: each tournament heading and round heading comes across.</span>
      <div class="actions"><button class="btn solid" data-rf="new">Log an RFD</button><button class="btn" data-rf="import">Import a doc</button></div></div>` : `
    <div class="tnhead">
      <div class="tnstat"><b>${base.length}</b><span>rounds</span></div>
      <div class="tnstat rfdw"><b>${W.length}–${L.length}</b><span>record</span></div>
      <div class="tnstat"><b>${rec('aff')}</b><span>on aff</span></div>
      <div class="tnstat"><b>${rec('neg')}</b><span>on neg</span></div>
      <span class="grow"></span>
    </div>
    <div class="pftools rfdtools">
      <select id="rfT" aria-label="Tournament"><option value="">Every tournament</option>${rfdTourns().map(t => `<option value="${esc(t)}" ${t === ru.tourn ? 'selected' : ''}>${esc(t || 'No tournament')}</option>`).join('')}</select>
      ${seg('rfside', [['', 'Both sides'], ['aff', 'Aff'], ['neg', 'Neg']], ru.side)}
      ${seg('rfres', [['', 'All'], ['W', 'Wins'], ['L', 'Losses']], ru.res)}
      <input id="rfQ" type="search" placeholder="Find a judge, team or word" value="${esc(ru.q)}" aria-label="Find">
    </div>
    <div class="rfdstats">
      <div class="rfdhd"><div class="lbl h">What comes up most</div>${seg('rfmode', [['words', 'Words'], ['phrases', 'Phrases']], ru.mode)}<span class="lbl">Counted once per round, with the share of those rounds. Click one to see them, × to leave it out.</span><span class="grow"></span><button class="link" data-rf="hidden">Words left out (${rfdHidden().length})</button></div>
      <div class="rfdcols">${rfdCol('Wins', 'w', W)}${rfdCol('Losses', 'l', L)}</div>
    </div>
    ${ru.word ? `<div class="rfdword">Rounds that mention <b>${esc(ru.word)}</b> (${list.length}) <button class="link" data-rf="clearword">Show every round</button></div>` : ''}
    <div class="rfdlist">${rfdGroups(list).map(g => `<section class="rfdgrp"><div class="rfdgh"><b>${esc(g.name || 'No tournament')}</b><span class="lbl">${g.rs.filter(r => r.result === 'W').length}–${g.rs.filter(r => r.result === 'L').length}</span></div>
      ${g.rs.map(r => `<article class="rfdrow ${r.result === 'W' ? 'w' : r.result === 'L' ? 'l' : ''}" data-rfid="${r.id}" tabindex="0" role="button" aria-label="Edit ${esc(rfdHead(r))}">
        ${rfdRes(r)}<div class="rfdmain"><div class="rfdtitle"><b>${rfdHeadHTML(r)}</b>${r.judge ? `<span class="lbl">${typeof jdLinks === 'function' ? jdLinks(r.judge) : esc(r.judge)}</span>` : ''}${r.date ? `<span class="lbl">${esc(r.date)}</span>` : ''}${typeof teamWho === 'function' ? teamWho(r) : ''}</div>
        <div class="rfdtext">${rfdMark(rfdBody(r).trim()) || '<span class="lbl">No reasons written down.</span>'}</div></div></article>`).join('')}</section>`).join('') || '<p class="lbl">No rounds match.</p>'}</div>`}`;
}
function rfdCol(name, cls, list) {
  const top = rfdCount(list, ru.mode === 'phrases').slice(0, 15), max = top.length ? top[0][1] : 1;
  return `<div class="rfdcol ${cls}"><div class="rfdch"><b>${name}</b><span class="lbl">${list.length} round${list.length === 1 ? '' : 's'}</span></div>
    ${!list.length ? `<p class="lbl">No ${name.toLowerCase()} with reasons yet.</p>` : !top.length ? `<p class="lbl">${ru.mode === 'phrases' ? 'No phrase comes up in more than one round yet.' : 'No words to count yet.'}</p>` :
    top.map(([w, n]) => { const pct = Math.round(100 * n / list.length); return `<div class="rfdbarrow"><button class="rfdbar ${ru.word === w ? 'on' : ''}" data-rfword="${esc(w)}" title="In ${n} of ${list.length} ${name.toLowerCase()} (${pct}%)"><span class="rfdbw">${esc(w)}</span><span class="rfdtrack"><i style="width:${Math.max(4, Math.round(100 * n / max))}%"></i></span><b>${n}</b><span class="rfdpct">${pct}%</span></button>${ru.mode === 'words' ? `<button class="rfdhide" data-rfhide="${esc(w)}" title="Leave “${esc(w)}” out of the counts" aria-label="Leave ${esc(w)} out">×</button>` : ''}</div>`; }).join('')}</div>`;
}

/* --- logging a round --- */
// A round from the Tournaments page that matches: same tournament name and round, with your team in it.
function rfdFromTourn(name, round) {
  const t = (typeof tourns === 'function' ? tourns() : []).find(x => (x.name || '').trim().toLowerCase() === String(name || '').trim().toLowerCase()); if (!t || !t.me) return null;
  const norm = s => String(s || '').toLowerCase().replace(/^r(ound)?\s*/, '').trim();
  const r = (t.rounds || []).find(x => norm(x.name) === norm(round)); if (!r) return null;
  const p = r.pairs.find(x => x.aff === t.me || x.neg === t.me); if (!p) return null;
  const aff = p.aff === t.me;
  return { side: aff ? 'aff' : 'neg', opp: aff ? p.neg : p.aff, judge: p.judge || '', result: p.win ? ((p.win === 'A') === aff ? 'W' : 'L') : '' };
}
function rfdEdit(r, pre) { // pre: a new RFD already filled in (from a judge profile)
  const isNew = !r, last = rfds()[0] || {};
  const x = r || Object.assign({ tourn: ru.tourn || last.tourn || '', date: ru.tourn ? (rfds().find(y => y.tourn === ru.tourn) || {}).date || '' : last.date || '', round: '', side: '', opp: '', judge: '', result: '', rfd: '' }, pre);
  const names = [...new Set([...rfdTourns(), ...(typeof tourns === 'function' ? tourns().map(t => t.name) : [])].filter(Boolean))];
  openDrawer(`<div class="lbl">${isNew ? 'Log an RFD' : esc(x.tourn || 'RFD')}</div><h2>${isNew ? 'What did the judge say?' : esc(rfdHead(x))}</h2>
    <form id="rfForm" class="pfform" autocomplete="off">
      <div class="row2"><label><span class="lbl">Tournament</span><input name="tourn" list="rfTl" value="${esc(x.tourn)}"></label><label><span class="lbl">Date</span><input name="date" type="date" value="${esc(x.date)}"></label></div>
      <datalist id="rfTl">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="row2"><label><span class="lbl">Round</span><input name="round" value="${esc(x.round)}" placeholder="R1, Octos…"></label><label><span class="lbl">Opponent</span><input name="opp" value="${esc(x.opp)}"></label></div>
      <label><span class="lbl">Judge (or panel)</span><input name="judge" value="${esc(x.judge)}"></label>
      <div class="row2"><div><span class="lbl">Your side</span>${seg('rfdside', [['aff', 'Aff'], ['neg', 'Neg'], ['', 'Not set']], x.side || '')}</div>
        <div><span class="lbl">Result</span>${seg('rfdres', [['W', 'Won'], ['L', 'Lost'], ['', 'Not set']], x.result || '')}</div></div>
      <p class="note" id="rfAuto" hidden></p>
      <label><span class="lbl">Reasons for decision</span><textarea name="rfd" rows="12" placeholder="Voted neg on the CP: the 2AR dropped the net benefit…&#10;- 1AR needed more time on condo&#10;- clearer on analytics">${esc(x.rfd)}</textarea></label>
      <div class="actions"><button class="btn solid">${isNew ? 'Save' : 'Save changes'}</button>${isNew ? '' : '<button type="button" class="btn danger" data-rfdel>Delete</button>'}</div></form>`, 'rfd');
  const f = $('#rfForm');
  (isNew ? (x.tourn ? f.round : f.tourn) : f.rfd).focus();
  const auto = () => { // fill side, opponent, judge and result from the Tournaments page when it has this round
    const m = rfdFromTourn(f.tourn.value, f.round.value); if (!m) return;
    const segSet = (n, v) => $$(`[data-seg="${n}"] button`, drawer).forEach(b => b.classList.toggle('on', b.dataset.v === v));
    let did = false;
    if (!f.opp.value) { f.opp.value = m.opp; did = true; } if (!f.judge.value && m.judge) { f.judge.value = m.judge; did = true; }
    if (!segVal($('[data-seg="rfdside"]', drawer))) { segSet('rfdside', m.side); did = true; }
    if (m.result && !segVal($('[data-seg="rfdres"]', drawer))) { segSet('rfdres', m.result); did = true; }
    if (did) { const n = $('#rfAuto'); n.hidden = false; n.textContent = 'Filled in from your pairings on the Tournaments page.'; }
  };
  f.round.addEventListener('change', auto); f.tourn.addEventListener('change', auto);
  f.onsubmit = e => {
    e.preventDefault();
    const o = { tourn: f.tourn.value.trim(), date: f.date.value, round: f.round.value.trim(), opp: f.opp.value.trim(), judge: f.judge.value.trim(), side: segVal($('[data-seg="rfdside"]', drawer)) || '', result: segVal($('[data-seg="rfdres"]', drawer)) || '', rfd: rfdClean(f.rfd.value).replace(/\s+$/, '') };
    if (!o.rfd.trim() && !o.round && !o.opp && !o.judge) return toast('Write what the judge said first');
    if (r) Object.assign(r, o); else rfds().unshift(Object.assign({ id: uid(), created: Date.now() }, o));
    save(); closeDrawer(); renderView(); toast(isNew ? 'Saved' : 'Changes saved');
  };
  drawer.onclick = e => {
    if (e.target.closest('[data-rfdel]') && r) { closeDrawer(); undoable('Deleted the RFD', ['rfds'], () => { S.rfds = rfds().filter(y => y !== r); renderView(); }); }
  };
}

/* --- importing a feedback doc --- */
// "R1---Aff CMR FK vs BKRS BH", "Neg Round vs Austin---9/7", "Octos: Aff vs Example AB": the round, the date, and who
// was on which side. code is your team code (or school), to tell which of the two teams is you.
function rfdParseHead(head, code) {
  const out = { round: '', date: '', side: '', opp: '', judge: '' }, rest = [];
  for (const part of String(head).split(/\s*(?:---|—|–|:|\|)\s*/).filter(Boolean)) {
    const d = part.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (d && !out.date) { out.date = d; continue; }
    if (!out.round && /^(r\s*\d+|round\s*\d+|rd\s*\d+|(double|triple|partial)?\s*octa?s?(finals?)?|octo(s|finals?)?|quarters?(finals?)?|semis?(finals?)?|finals?|doubles|triples|partials|elim\s*\d*)$/i.test(part.trim())) { out.round = part.trim(); continue; }
    rest.push(part);
  }
  // "R1---Aff Us vs Neg Them---Judge Name": the part with "vs" is the matchup, a part after it is the judge
  const mi = rest.findIndex(x => /\svs?\.?\s/i.test(' ' + x + ' '));
  if (mi >= 0 && rest.length > 1) { out.judge = rest.slice(mi + 1).join(', '); rest.splice(mi + 1); }
  let m = rest.join(' ').trim();
  const r1 = m.match(/^(r\s*\d+|round\s+\d+)\s+(.*)$/i); if (r1 && !out.round) { out.round = r1[1]; m = r1[2]; }
  const vs = m.split(/\s+vs?\.?\s+/i), sideOf = s => (String(s).match(/^\s*(aff|neg|pro|con)\b/i) || [])[1];
  const norm = s => ({ pro: 'aff', con: 'neg' })[String(s || '').toLowerCase()] || String(s || '').toLowerCase();
  const strip = s => String(s || '').replace(/^\s*(aff|neg|pro|con)\b/i, '').replace(/^\s*round\b/i, '').trim();
  const has = (s, c) => c && (' ' + s.toLowerCase() + ' ').includes(' ' + c.toLowerCase() + ' ');
  if (vs.length >= 2) {
    const ls = norm(sideOf(vs[0])), rs = norm(sideOf(vs[1])), lt = strip(vs[0]), rt = strip(vs.slice(1).join(' vs '));
    if (code && has(rt, code) && !has(lt, code)) { out.side = rs || (ls === 'aff' ? 'neg' : ls === 'neg' ? 'aff' : ''); out.opp = lt; }
    else { out.side = ls || (rs === 'aff' ? 'neg' : rs === 'neg' ? 'aff' : ''); out.opp = rt; }
  } else { out.side = norm(sideOf(m)); if (!out.round) out.round = strip(m); else out.opp = strip(m); }
  if (out.date) { const [, mo, da, yr] = out.date, y = yr ? (yr.length === 2 ? '20' + yr : yr) : String(new Date().getFullYear()); out.date = `${y}-${mo.padStart(2, '0')}-${da.padStart(2, '0')}`; }
  if (!['aff', 'neg'].includes(out.side)) out.side = '';
  return out;
}
// The decision in the notes: "Voted neg", "voted aff on the link turn", "2-1 neg", "we won", "lost on condo".
function rfdParseResult(text, side) {
  for (const l of String(text).split('\n')) {
    const v = l.match(/^\s*(?:voted|decision:?|ballot:?|\d\s*-\s*\d)\s*(?:for\s+(?:the\s+)?)?(aff|neg|pro|con)\b/i);
    if (v) { const s = ({ pro: 'aff', con: 'neg' })[v[1].toLowerCase()] || v[1].toLowerCase(); return { decision: s, result: side ? (s === side ? 'W' : 'L') : '' }; }
    if (/^\s*(we\s+)?(won|win)\s*[.!]?\s*$/i.test(l)) return { result: 'W' }; // only a line that says just that: "won the perm" is a note
    if (/^\s*(we\s+)?(lost|loss)\s*[.!]?\s*$/i.test(l)) return { result: 'L' };
  }
  return { result: '' };
}
// Paragraphs (from docParagraphs in flow.js) to RFDs: heading 1 is the doc's title, heading 2 a tournament, heading 3
// (or 4) a round, everything under a round heading is that round's notes.
function rfdFromDoc(paras, code) {
  let title = '', tourn = '', cur = null; const out = [];
  for (const p of paras) {
    if (p.level === 1 && !title) { title = p.text; continue; }
    if (p.level === 1 || p.level === 2) { tourn = p.text; cur = null; continue; }
    if (p.level >= 3) { cur = Object.assign({ tourn, head: p.text, lines: [] }, rfdParseHead(p.text, code)); out.push(cur); continue; }
    if (cur) cur.lines.push(p.text);
  }
  return { title, rounds: out.map(r => {
    const rfd = r.lines.join('\n').replace(/^\n+|\n+$/g, '').replace(/\n{3,}/g, '\n\n'), res = rfdParseResult(rfd, r.side);
    return { tourn: r.tourn, date: r.date, round: r.round, side: r.side, opp: r.opp, judge: r.judge, result: res.result, rfd: rfdClean(rfd) };
  }) };
}
function rfdImport() {
  openDrawer(`<div class="lbl">RFDs</div><h2>Import a feedback doc</h2>
    <div class="pfform">
    <p class="note">Pick a Word file (.docx) or a text file laid out with headings: the tournament as one heading (Hat), and each round as a smaller heading under it (Block), like “R1---Aff Example AB vs Your Team CD”. Everything under a round heading becomes that round’s notes. A line like “Voted neg” sets the result. Nothing leaves this computer.</p>
    <label><span class="lbl">Your team code or school (to tell which team is you)</span><input id="rfiCode" placeholder="e.g. BH, or Bellarmine BH"></label>
    <label class="mffpick"><input type="file" id="rfiFile" accept=".docx,.txt,.md"><span class="btn">Choose a file</span><span class="mffname" id="rfiName">Word (.docx), text or Markdown</span></label>
    <div id="rfiOut"></div></div>`, 'rfdimport');
  let got = null, file = null;
  const show = async () => {
    if (!file) return;
    try { got = rfdFromDoc(await docParagraphs(file), $('#rfiCode').value.trim()); } catch (e) { got = null; $('#rfiOut').innerHTML = `<p class="err">${esc(e.message || 'Couldn’t read that file')}</p>`; return; }
    const have = new Set(rfds().map(r => `${r.tourn}|${r.round}|${r.opp}|${r.rfd}`)), fresh = got.rounds.filter(r => !have.has(`${r.tourn}|${r.round}|${r.opp}|${r.rfd}`));
    got.fresh = fresh;
    const w = fresh.filter(r => r.result === 'W').length, l = fresh.filter(r => r.result === 'L').length;
    $('#rfiOut').innerHTML = !got.rounds.length ? '<p class="err">No round headings found. Each round needs its own heading (Heading 3 / Block) under a tournament heading.</p>' : `
      <p class="note" role="status">${fresh.length} round${fresh.length === 1 ? '' : 's'} found${got.rounds.length > fresh.length ? ` (${got.rounds.length - fresh.length} already here, skipped)` : ''}: ${w} won, ${l} lost, ${fresh.length - w - l} with no result. Check the sides and results after importing; you can edit any round.</p>
      <table class="tntab"><tbody>${fresh.slice(0, 40).map(r => `<tr><td>${rfdRes(r)}</td><td>${esc(r.tourn)}</td><td>${esc(rfdHead(r))}</td></tr>`).join('')}</tbody></table>
      ${fresh.length > 40 ? `<p class="lbl">…and ${fresh.length - 40} more</p>` : ''}
      <div class="actions"><button class="btn solid" data-rfigo ${fresh.length ? '' : 'disabled'}>Import ${fresh.length} round${fresh.length === 1 ? '' : 's'}</button></div>`;
  };
  $('#rfiFile').addEventListener('change', e => { file = e.target.files[0]; $('#rfiName').textContent = file ? file.name : ''; show(); });
  $('#rfiCode').addEventListener('change', show);
  drawer.onclick = e => {
    if (!e.target.closest('[data-rfigo]') || !got) return;
    const now = Date.now();
    got.fresh.slice().reverse().forEach((r, i) => rfds().unshift(Object.assign({ id: uid(), created: now + got.fresh.length - 1 - i }, r))); // created follows the doc's order
    if (got.title && !(S.settings || {}).rfdTitle) S.settings.rfdTitle = got.title;
    save(); closeDrawer(); ru.tourn = ''; ru.word = ''; renderRfds(); toast(`Imported ${got.fresh.length} round${got.fresh.length === 1 ? '' : 's'}`);
  };
}

/* --- exporting as a Word file --- */
function rfdExport() {
  const list = rfdFiltered(), filtered = list.length !== rfds().length;
  openDrawer(`<div class="lbl">RFDs</div><h2>Export as a Word file</h2>
    <form id="rfeForm" class="pfform" autocomplete="off">
      <p class="note">One heading per tournament and one per round, with the judge, the decision (green for a win, red for a loss) and the reasons under it. ${filtered ? `Exports the ${list.length} round${list.length === 1 ? '' : 's'} that match what you’ve picked on the page.` : `Exports all ${list.length} round${list.length === 1 ? '' : 's'}.`}</p>
      <label><span class="lbl">Title</span><input name="title" value="${esc((S.settings || {}).rfdTitle || '')}" placeholder="2026-2027 Feedback---Your Team"></label>
      <div class="actions"><button class="btn solid">Download .docx</button></div></form>`, 'rfdexport');
  const f = $('#rfeForm'); f.title.focus();
  f.onsubmit = async e => {
    e.preventDefault();
    const title = f.title.value.trim(); S.settings.rfdTitle = title; save();
    const groups = rfdGroups(list, true).map(g => ({ name: g.name || 'Rounds', rounds: g.rs.map(r => {
      // the notes' own "Voted neg" line is coloured in the file; without one, a decision line is added from the side and result
      const has = /^\s*voted\s+(aff|neg|pro|con)\b/im.test(r.rfd || '');
      const decision = has ? '' : r.result && r.side ? `Voted ${r.result === 'W' ? r.side : r.side === 'aff' ? 'neg' : 'aff'}` : '';
      return { head: rfdHead(r), judge: r.judge, result: r.result, decision, voted: has, lines: rfdClean(r.rfd).replace(/^\n+|\s+$/g, '').split('\n') };
    }) }));
    const res = await fetch('./api/rfds/docx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, groups }) }).catch(() => null);
    if (!res || !res.ok) return toast('Couldn’t make the file');
    const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob());
    a.download = (title || 'RFDs').replace(/[\\\/:*?"<>|]/g, ' ').trim().slice(0, 120) + '.docx'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000); closeDrawer(); toast('Exported');
  };
}

/* --- the words left out of the counts --- */
function rfdHiddenEdit() {
  openDrawer(`<div class="lbl">RFDs</div><h2>Words left out</h2>
    <form id="rfhForm" class="pfform" autocomplete="off">
      <p class="note">These words don’t count toward what comes up most, because judges say them whatever decided the round. Separate them with spaces or commas. Ordinary words like “the” and “because” are always left out.</p>
      <textarea name="w" rows="10">${esc(rfdHidden().join(', '))}</textarea>
      <div class="actions"><button class="btn solid">Save</button><button type="button" class="btn" data-rfhreset>Back to the defaults</button></div></form>`, 'rfdhide');
  const f = $('#rfhForm');
  f.onsubmit = e => { e.preventDefault(); S.settings.rfdHide = [...new Set(rfdWords(f.w.value.replace(/,/g, ' ')))]; save(); closeDrawer(); renderRfds(); toast('Saved'); };
  drawer.onclick = e => { if (e.target.closest('[data-rfhreset]')) f.w.value = RFD_GENERIC.join(', '); };
}

/* --- clicks and typing on the page --- */
document.addEventListener('click', e => {
  if (ui.view !== 'rfds' || e.target.closest('#drawer')) return;
  const a = e.target.closest('[data-rf]')?.dataset.rf;
  if (a === 'new') return rfdEdit();
  if (a === 'import') return rfdImport();
  if (a === 'export') return rfdExport();
  if (a === 'clearword') { ru.word = ''; return renderRfds(); }
  if (a === 'hidden') return rfdHiddenEdit();
  const h = e.target.closest('[data-rfhide]'); if (h) { const w = h.dataset.rfhide; rfdHidden().push(w); if (ru.word === w) ru.word = ''; save(); renderRfds(); return toast(`Left out “${w}”`, 6000, () => { S.settings.rfdHide = rfdHidden().filter(x => x !== w); save(); renderRfds(); }); }
  const w = e.target.closest('[data-rfword]'); if (w) { ru.word = ru.word === w.dataset.rfword ? '' : w.dataset.rfword; return renderRfds(); }
  const sb = e.target.closest('.seg[data-seg^="rf"] button'); if (sb) { const k = { rfside: 'side', rfres: 'res', rfmode: 'mode', rftab: 'tab' }[sb.parentElement.dataset.seg]; if (k) { ru[k] = sb.dataset.v; if (k === 'mode') ru.word = ''; return renderRfds(); } }
  const row = e.target.closest('[data-rfid]'); if (row) { const r = rfds().find(x => x.id === row.dataset.rfid); if (r) rfdEdit(r); }
});
document.addEventListener('change', e => { if (e.target.id === 'rfT') { ru.tourn = e.target.value; ru.word = ''; renderRfds(); } });
document.addEventListener('input', e => {
  if (e.target.id !== 'rfQ') return;
  ru.q = e.target.value; const pos = e.target.selectionStart; renderRfds();
  const q = $('#rfQ'); if (q) { q.focus(); q.setSelectionRange(pos, pos); }
});
RENDERERS.rfds = renderRfds;
