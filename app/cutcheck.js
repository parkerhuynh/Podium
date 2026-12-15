'use strict';
/* Docs → Check menu: check a doc, compare two docs, templates,
   and Card → Rehighlight. All local: no server calls, no AI. Uses cutter.js helpers. */

// Every card in a doc root (the live editor or a stored doc's HTML) with what the checks need.
function ckCards(root) {
  const kids = [...root.children], out = [];
  for (const t of kids) {
    if (t.tagName !== 'H4' || t.classList.contains('an') || /^\s*\[CUT\]/i.test(t.textContent)) continue;
    const c = cxCardAt(t, root), paras = c.body.map(ckWords);
    const cite = c.cite ? c.cite.textContent.replace(/\s+/g, ' ').trim() : '';
    const author = c.cite ? [...c.cite.querySelectorAll('.ct, .b, b, strong')].map(x => x.textContent).join('').trim() : '';
    out.push({ i: kids.indexOf(t), tag: t.textContent.trim(), cite, author, paras, m: cxMeasure(c),
      read: paras.map(p => p.filter(w => w.hl).map(w => w.t).join(' ')).filter(Boolean), old: paras.some(p => p.some(w => w.og)),
      text: paras.map(p => p.map(w => w.t).join(' ')) });
  }
  return out;
}
// A paragraph as words, each with the flags any of its letters carry.
function ckWords(p) {
  const fl = []; let txt = '';
  for (const [f, t] of cxRuns(p)) { txt += t; for (let i = 0; i < t.length; i++) fl.push(f); }
  return [...txt.matchAll(/\S+/g)].map(w => { let f = 0; for (let i = w.index; i < w.index + w[0].length; i++) f |= fl[i]; return { t: w[0], u: !!(f & 1), hl: !!(f & 4), og: !!(f & 32) }; });
}
const ckRoot = d => d.id === cx.docId && cxEd() ? cxEd() : Object.assign(document.createElement('div'), { innerHTML: d.html || '' });
const ckUrl = s => ((s.match(/https?:\/\/[^\s\]”"]+/) || [''])[0]).replace(/^https?:\/\/(www\.)?/, '').replace(/[/#?]+$/, '').toLowerCase();

// Cite date from "Last ’26 [First; March 19; …]": the bracket's first date-looking part with the ’YY year.
function ckDate(cite) {
  const y = (cite.match(/[’'](\d{2})\b/) || [])[1]; if (!y) return null;
  const md = (cite.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})\b/i) || []);
  const t = new Date(`${md[1] || 'Jan'} ${md[2] || 1}, 20${y}`); return isNaN(t) ? null : { t, exact: !!md[1] };
}
const CK_NOW = /\b(now|currently|current|today|this (week|month|year)|will pass|likely to pass|momentum|poll(s|ing)?|ahead|top of the (docket|agenda)|upcoming|before (the )?(midterms|election)|expected to|on track|front[- ]?runner|lame duck|this session|in congress)\b/i;
const CK_POL = /\b(poll(s|ing)?|election|midterms?|congress|senate|house|vote|ballot|campaign|approval rating|bill|caucus|speaker|filibuster)\b/i;
const CK_NEG = /^(not|no|never|none|nor|neither|cannot|can't|won't|isn't|aren't|wasn't|weren't|doesn't|don't|didn't|hasn't|haven't|hadn't|shouldn't|wouldn't|couldn't|without|unlikely|fail(s|ed)?|lack(s|ed)?|hardly|rarely|little|few|less)$/;
// A negation left unread between read words of one sentence can flip what the card says.
function ckNegations(paras) {
  const out = [];
  for (const p of paras) {
    let sent = [];
    for (const w of [...p, { t: '.', hl: false }]) {
      sent.push(w);
      if (!/[.?!]["”’)]*$/.test(w.t)) continue;
      const hi = sent.map((x, i) => x.hl ? i : -1).filter(i => i >= 0);
      if (hi.length > 1) for (let i = hi[0] + 1; i < hi[hi.length - 1]; i++) {
        const k = sent[i].t.toLowerCase().replace(/’/g, "'").replace(/[^a-z']/g, '');
        if (!sent[i].hl && (CK_NEG.test(k) || /n't$/.test(k))) out.push(`“${sent[i].t.replace(/[.,;:]+$/, '')}” isn’t read in: ${sent.filter(x => x.hl).map(x => x.t).join(' ').slice(0, 80)}`);
      }
      sent = [];
    }
  }
  return out;
}
// The team cite format: Last ’YY [First; Month Day; Quals; Publication, “Title,” URL] initials
function ckCite(c) {
  const out = [], s = c.cite, ini = ((S.settings || {}).cutInitials || '').trim();
  if (!s) return ['No cite'];
  if (!c.author) out.push('No author (the bold part of the cite)');
  if (!/[’](\d{2}|ND)\b/.test(s)) out.push(/['‘](\d{2})\b/.test(s) ? 'Year needs ’ (Smith ’26), not a straight quote' : 'No ’YY year after the author');
  const br = (s.match(/\[(.*)\]/) || [])[1];
  if (!br) out.push('No [bracket] with the details');
  else {
    const parts = br.split(';');
    if (parts.length < 3 || (parts[2] || '').trim().length < 6) out.push('Quals missing or thin');
    if (/\b\d{1,2}(st|nd|rd|th)\b/.test(parts[1] || '')) out.push('Date has a suffix (March 19, not March 19th)');
    if (!/https?:\/\/|HeinOnline|JSTOR|ProQuest|Lexis|EBSCO|Westlaw/i.test(br)) out.push('No URL or database');
  }
  if (ini && !new RegExp('\\]\\s*.*' + ini.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$').test(s)) out.push(`No initials (${ini}) after the bracket`);
  return out;
}
function ckRun(d) {
  const root = ckRoot(d), cards = ckCards(root), items = [], seen = new Map(), now = Date.now();
  const add = (i, tag, msg) => items.push({ i, tag, msg });
  [...root.children].forEach((b, i) => { if (b.tagName === 'H4' && /^\s*\[CUT\]/i.test(b.textContent)) add(i, b.textContent.trim(), 'Empty slot: put your cursor on it, then get or paste an article'); });
  for (const c of cards) {
    const tag = c.tag || '(no tag)';
    if (!c.tag) add(c.i, tag, 'No tag');
    if (!c.paras.length) { add(c.i, tag, 'No card text'); continue; }
    for (const x of ckCite(c)) add(c.i, tag, x);
    if (!c.m.hl) add(c.i, tag, c.old ? 'Rehighlighted, but the new read isn’t highlighted yet' : 'Nothing highlighted');
    if (c.paras.length < 3) add(c.i, tag, `Only ${c.paras.length} paragraph${c.paras.length > 1 ? 's' : ''} of context`);
    for (const x of ckNegations(c.paras)) add(c.i, tag, x);
    if (CK_NOW.test(c.tag)) {
      const dt = ckDate(c.cite), pol = CK_POL.test(c.tag + ' ' + c.cite), lim = pol ? 14 : 30;
      if (!dt) add(c.i, tag, 'Time-sensitive tag, but the cite has no date');
      else { const age = Math.floor((now - dt.t) / 864e5); if (age > lim) add(c.i, tag, `Time-sensitive and ${age} days old (over ${lim}${pol ? ', politics' : ''})${dt.exact ? '' : '; only the year is known'}`); }
    }
    const u = ckUrl(c.cite);
    if (u && !c.old) { if (seen.has(u)) add(c.i, tag, `Same article as “${seen.get(u).slice(0, 50)}”: rehighlight it or extend it instead?`); else seen.set(u, tag); }
  }
  return { cards, items };
}
const ckPct = (n, d) => d ? Math.round(100 * n / d) : 0;
const ckMed = a => { if (!a.length) return 0; a = [...a].sort((x, y) => x - y); const k = a.length >> 1; return a.length % 2 ? a[k] : Math.round((a[k - 1] + a[k]) / 2); };
const ckTime = s => s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + (s % 60) + 's';

function ckCheck() {
  const d = cutCur(), { cards, items } = ckRun(d), wpm = S.settings.cutWpm || 270, cut = cards.filter(c => c.m.u);
  const read = cards.reduce((a, c) => a + c.m.hl, 0);
  const groups = []; for (const x of items) { const g = groups.find(g => g.i === x.i); if (g) g.msgs.push(x.msg); else groups.push({ i: x.i, tag: x.tag, msgs: [x.msg] }); }
  const T = k => cards.reduce((a, c) => a + c.m[k], 0), all = T('all'), u = T('u'), em = T('em'), secs = Math.round(60 * read / wpm);
  const med = k => cut.length ? ckMed(cut.map(c => k === 'u' ? ckPct(c.m.u, c.m.all) : ckPct(c.m[k], c.m.u))) : null;
  const bar = (name, n, base, tick, color) => { const v = ckPct(n, base); return `<div class="ckbar"><div class="ckbarh"><span>${name}</span><b>${v}%</b></div><div class="cxcsbar"><i style="width:${Math.min(100, v)}%;background:${color}"></i>${tick != null ? `<em style="left:${tick}%" title="Median card: ${tick}%"></em>` : ''}</div></div>`; };
  const most = Math.max(1, ...cards.map(c => c.m.hl));
  openDrawer(`<div class="lbl">Docs · Check</div><h2>Check “${esc(d.name)}”</h2>
    <div class="cktiles"><div><b>${cards.length}</b><span>card${cards.length === 1 ? '' : 's'}</span></div><div><b>${read.toLocaleString()}</b><span>words read</span></div><div><b>${ckTime(secs)}</b><span>at ${wpm} wpm</span></div><div class="${items.length ? 'warn' : 'ok'}"><b>${items.length}</b><span>to check</span></div></div>
    ${all ? `<div class="ckbars">${bar('Underlined', u, all, med('u'), '#6b7c93')}${bar('Highlighted', read, u, med('hl'), 'var(--hl,#00ffff)')}${bar('Emphasized', em, u, med('em'), '#8a6bb8')}</div>
    <p class="note">Whole doc. Highlighted and emphasized are shares of the underlined words. Ticks mark the median card.</p>` : ''}
    ${cards.length > 1 ? `<div class="lbl">Words read per card</div><div class="ckcols" role="list">${cards.map(c => `<button class="ckcol" role="listitem" data-cxgo="${c.i}" title="${esc(c.tag.slice(0, 80))}: ${c.m.hl} words read, ${Math.round(60 * c.m.hl / wpm)}s"><i style="height:${Math.max(2, Math.round(100 * c.m.hl / most))}%"></i></button>`).join('')}</div>` : ''}
    ${groups.length ? `<p class="note">${items.length} thing${items.length === 1 ? '' : 's'} to look at. Click a card to jump to it. These are prompts to check, not errors: Podium can’t see the original article.</p>
    <div class="ckl">${groups.map(g => `<div class="cki"><button class="link ckgo" data-cxgo="${g.i}">${esc(g.tag.slice(0, 90))}</button><ul>${g.msgs.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>`).join('')}</div>`
    : '<p>Nothing to flag. Still read each card against its article before a round.</p>'}`, 'ckcheck');
}

// Compare: cards matched by author + the start of their text, so a retagged or recut card still pairs up.
const ckKey = c => (c.author.toLowerCase().replace(/[^a-z]/g, '') + '|' + c.text.join(' ').toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).slice(0, 12).join(' '));
function ckWordDiff(a, b) {
  a = a.slice(0, 600); b = b.slice(0, 600);
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { out.push([0, a[i]]); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) out.push([1, b[j++]]);
    else out.push([-1, a[i++]]);
  }
  return out;
}
function ckCompare(otherId) {
  const d = cutCur(), others = cutDocs().filter(x => x.id !== d.id);
  if (!others.length) return toast('Open or make a second doc first (Doc → Open a Word file), then compare');
  const o = others.find(x => x.id === otherId) || others[0];
  const A = ckCards(ckRoot(o)), B = ckCards(ckRoot(d)), byKey = new Map(A.map(c => [ckKey(c), c])), used = new Set(), rows = [];
  for (const b of B) {
    const a = byKey.get(ckKey(b)); if (!a || used.has(a)) { rows.push({ kind: 'add', b }); continue; }
    used.add(a);
    const ch = [];
    if (a.tag !== b.tag) ch.push(`Tag was “${esc(a.tag)}”`);
    if (a.cite !== b.cite) ch.push('Cite changed');
    if (a.text.join(' ') !== b.text.join(' ')) ch.push('Card text changed');
    const ra = a.read.join(' ').split(/\s+/).filter(Boolean), rb = b.read.join(' ').split(/\s+/).filter(Boolean);
    if (ra.join(' ') !== rb.join(' ')) ch.push('Read: ' + ckWordDiff(ra, rb).map(([k, w]) => k ? `<${k > 0 ? 'ins' : 'del'}>${esc(w)}</${k > 0 ? 'ins' : 'del'}>` : esc(w)).join(' '));
    if (ch.length) rows.push({ kind: 'chg', b, ch });
  }
  const gone = A.filter(a => !used.has(a));
  openDrawer(`<div class="lbl">Docs · Check</div><h2>Compare docs</h2>
    <label><span class="lbl">What changed in “${esc(d.name)}” since</span><select id="ckCmp">${others.map(x => `<option value="${esc(x.id)}" ${x.id === o.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <p class="note">${rows.filter(r => r.kind === 'chg').length} changed · ${rows.filter(r => r.kind === 'add').length} new · ${gone.length} gone. Cards pair up by author and how their text starts. To compare Word files, open both with Doc → Open first.</p>
    <div class="ckl">${rows.map(r => `<div class="cki ${r.kind}"><button class="link ckgo" data-cxgo="${r.b.i}">${r.kind === 'add' ? '<b>New:</b> ' : ''}${esc(r.b.tag.slice(0, 90))}</button>${r.ch ? `<ul>${r.ch.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}</div>`).join('')}
    ${gone.map(a => `<div class="cki gone"><b>Gone:</b> ${esc(a.tag.slice(0, 90))}</div>`).join('')}${!rows.length && !gone.length ? '<p>The cards are the same.</p>' : ''}</div>`, 'ckcompare');
  $('#ckCmp').onchange = e => ckCompare(e.target.value);
}

// Rehighlight the card under the cursor: what was read turns gray, so you can highlight a new read on top.
// Run it again on a card with no new read to put the old read back.
function ckRehighlight() {
  const c = cxNeedCard(); if (!c) return;
  const runs = c.body.map(p => cxRuns(p)), hasNew = runs.some(r => r.some(([f]) => f & 4)), hasOld = runs.some(r => r.some(([f]) => f & 32));
  if (!hasNew && !hasOld) return toast('Nothing highlighted on this card to rehighlight');
  cxDo(() => {
    c.body.forEach((p, i) => cxSetRuns(p, runs[i].map(([f, t]) => [hasNew ? (f & 4 ? (f & ~4) | 32 : f) : (f & 32 ? (f & ~32) | 4 : f), t])));
  });
  toast(hasNew ? 'The old read is gray now. Highlight the new read with F8. Run it again to put the old read back.' : 'Put the old read back');
}

// Templates: a new doc with the headings a file usually needs and [CUT] slots for the cards.
const CK_TPL = {
  DA: ['Disadvantage', n => [[1, n + ' DA'], [2, '1NC'], [3, '1NC: ' + n + ' DA'], [4, '[CUT] Uniqueness'], [4, '[CUT] Link'], [4, '[CUT] Internal link'], [4, '[CUT] Impact'],
    [2, 'Uniqueness'], [3, 'Uniqueness: extension'], [4, '[CUT] More uniqueness'], [3, 'AT: Non-unique'], [4, '[CUT] Answer'],
    [2, 'Link'], [3, 'Link: extension'], [4, '[CUT] More link'], [3, 'AT: No link'], [4, '[CUT] Answer'], [3, 'AT: Link turn'], [4, '[CUT] Answer'],
    [2, 'Impact'], [3, 'Impact: extension'], [4, '[CUT] More impact'], [3, 'AT: Impact defense'], [4, '[CUT] Answer'], [3, 'Turns case'], [4, '[CUT] Turns the advantage'],
    [2, 'Last rebuttal'], [3, 'Impact weighing'], [0, 'Weigh magnitude, probability and timeframe against the case.']]],
  CP: ['Counterplan', n => [[1, n + ' CP'], [2, '1NC'], [3, '1NC: ' + n + ' CP'], [0, 'Counterplan text: '], [4, '[CUT] Solvency'], [4, '[CUT] Net benefit'],
    [2, 'Solvency'], [3, 'Solvency: extension'], [4, '[CUT] More solvency'], [3, 'AT: Solvency deficit'], [4, '[CUT] Answer'],
    [2, 'Permutations'], [3, 'AT: Perm do both'], [4, '[CUT] Answer'], [3, 'AT: Perm do the CP'], [4, '[CUT] Answer'], [3, 'AT: Perm do the CP later'], [0, 'Answer: '],
    [2, 'Theory'], [3, 'AT: Conditionality bad'], [0, 'Answer: '], [3, 'AT: This CP is cheating'], [0, 'Answer: '], [2, 'Net benefit'], [3, 'Net benefit: extension'], [4, '[CUT] More net benefit']]],
  K: ['Kritik', n => [[1, n + ' K'], [2, '1NC'], [3, '1NC: ' + n + ' K'], [4, '[CUT] Link'], [4, '[CUT] Impact'], [4, '[CUT] Alternative'], [4, '[CUT] Framework'],
    [2, 'Framework'], [3, 'Framework: extension'], [4, '[CUT] More framework'], [2, 'Link'], [3, 'Link: extension'], [4, '[CUT] Specific link'], [3, 'AT: Link turn'], [4, '[CUT] Answer'],
    [2, 'Impact'], [3, 'AT: Case outweighs'], [4, '[CUT] Answer'], [2, 'Alternative'], [3, 'Alt: extension'], [4, '[CUT] More alt'], [3, 'AT: Perm'], [4, '[CUT] Answer'], [3, 'AT: Alt fails'], [4, '[CUT] Answer']]],
  T: ['Topicality', n => [[1, 'T: ' + n], [2, '1NC'], [3, '1NC: T ' + n], [4, '[CUT] Interpretation'], [0, 'Violation: '], [0, 'Standards: limits, ground'], [0, 'Voter: fairness and education'],
    [2, 'Interpretation'], [3, 'Interpretation: extension'], [4, '[CUT] More definition'], [2, 'Standards'], [3, 'Limits'], [4, '[CUT] Limits card'], [3, 'Ground'], [0, 'Ground: '],
    [2, 'Answers'], [3, 'AT: We meet'], [0, 'Answer: '], [3, 'AT: Counter-interpretation'], [4, '[CUT] Answer'], [3, 'AT: Reasonability'], [0, 'Answer: ']]],
  Theory: ['Theory', n => [[1, n + ' theory'], [2, 'Shell'], [3, n + ': shell'], [0, 'Interpretation: '], [0, 'Violation: '], [0, 'Standards: '], [0, 'Voter: '],
    [2, 'Answers'], [3, 'AT: ' + n], [0, 'Counter-interpretation: '], [0, 'We meet: '], [0, 'Standards: '], [0, 'Remedy: reject the argument, not the team']]],
  '1AC': ['First affirmative', n => [[1, '1AC: ' + n], [2, 'Advantage 1'], [3, 'Advantage 1'], [4, '[CUT] Uniqueness'], [4, '[CUT] Internal link'], [4, '[CUT] Impact'],
    [2, 'Advantage 2'], [3, 'Advantage 2'], [4, '[CUT] Uniqueness'], [4, '[CUT] Internal link'], [4, '[CUT] Impact'], [2, 'Plan'], [3, 'Plan'], [0, 'Plan text: '], [2, 'Solvency'], [3, 'Solvency'], [4, '[CUT] Solvency advocate'], [4, '[CUT] Solvency']]],
  '2AC': ['Aff answers', n => [[1, '2AC: ' + n], [2, 'AT: Disadvantage'], [3, 'AT: DA'], [4, '[CUT] Non-unique'], [4, '[CUT] No link'], [4, '[CUT] Link turn'], [4, '[CUT] Impact defense'],
    [2, 'AT: Counterplan'], [3, 'AT: CP'], [0, 'Perm do both: '], [4, '[CUT] Solvency deficit'], [0, 'Theory: '], [2, 'AT: Kritik'], [3, 'AT: K'], [4, '[CUT] Framework'], [4, '[CUT] Perm'], [4, '[CUT] Link turn'], [4, '[CUT] Alt fails']]],
  Prep: ['Opponent prep', n => [[1, 'Prep: ' + n], [2, 'Notes'], [0, ''], [2, 'Their 1AC'], [0, ''], [2, '1NC'], [0, ''], [2, 'Case'], [0, ''], [2, 'Block'], [0, ''], [2, 'Other strategies'], [0, '']]],
};
function ckTemplates() {
  openDrawer(`<div class="lbl">Docs</div><h2>New doc</h2>
    <label><span class="lbl">Name (the argument, team or topic)</span><input id="ckTN" placeholder="e.g. Midterms" maxlength="60"></label>
    <button class="btn solid ckblank" data-cktpl="Blank">Blank doc</button>
    <p class="note">Or start from a template: the headings a file usually needs, with a [CUT] tag wherever a card goes. Put your cursor on a [CUT] tag, then paste a link or an article, and the card fills that slot.</p>
    <div class="cktpl">${Object.entries(CK_TPL).map(([k, [n]]) => `<button class="btn" data-cktpl="${k}"><b>${k}</b> <span>${n}</span></button>`).join('')}</div>`, 'cktpl');
  setTimeout(() => $('#ckTN')?.focus());
  $('#ckTN').onkeydown = e => { if (e.key === 'Enter') ckMakeTemplate('Blank'); };
}
function ckMakeTemplate(k) {
  if (k === 'Blank') { const n = ($('#ckTN')?.value || '').trim(); closeDrawer(); cxNewDoc(); if (n) { cutCur().name = n; save(); cx.docId = ''; renderCut(); } return; }
  const name = ($('#ckTN')?.value || '').trim() || (k === 'Prep' ? 'Opponent' : 'Name'), rows = CK_TPL[k][1](name);
  const html = rows.map(([lv, t]) => lv ? `<h${lv}>${esc(t)}</h${lv}>` : `<h4 class="an">${esc(t) || '<br>'}</h4>`).join('');
  const d = { id: uid(), name: (k === 'Prep' ? 'Prep: ' : k + ': ') + name, html, created: Date.now(), updated: Date.now() };
  cutDocs().push(d); S.cutDocId = d.id; save(); closeDrawer(); renderCut();
  toast('Made the doc. Put your cursor on a [CUT] tag, then paste a link or an article to fill it.', 6000);
}

// Pop out: the Docs page alone in its own window (/?docwin=1), to sit beside Flow or go full screen.
// Same app and data as the main window; the two windows already merge each other's saves.
const CK_DOCWIN = new URLSearchParams(location.search).has('docwin');
if (CK_DOCWIN) { document.body.classList.add('docwin'); history.replaceState(null, '', location.pathname + '#cut'); document.title = 'Podium Docs'; }
function ckPopOut() {
  const w = window.open('', 'podium-doc', 'popup,width=1100,height=900');
  if (!w) return toast('Your browser blocked the pop-out window');
  cxStore(); save();
  // Save first so the new window opens on what's here now.
  Promise.resolve(flush()).catch(() => { }).then(() => { w.location.href = '/?docwin=1#cut'; });
  if (ui.view === 'cut') go('flow');
}
function cutCheckDo(a) {
  if (a === 'popout') return ckPopOut();
  if (a === 'fullscreen') return document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => toast('Full screen isn’t available here'));
  if (a === 'stats') {
    if (!cx.view.outline) cxView('outline');
    const box = $('#cxCS'); if (!box || !box.offsetParent) return toast('The side pane is hidden here. Card stats show in the bar under the doc; make the window wider for the full box.', 6000);
    box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
    if (!cxCardHere()) toast('Click in a card (its tag or text) to see its stats');
    return;
  }
  if (a === 'check') return ckCheck();
  if (a === 'compare') return ckCompare();
  if (a === 'rehl') return ckRehighlight();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-cktpl]'); if (b) ckMakeTemplate(b.dataset.cktpl); });
