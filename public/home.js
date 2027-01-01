/* ---------------- Home and the ⌘K finder ---------------- */
// Home: today in one place: a tournament that's on (your next round), countdowns, tasks due,
// tournament steps due, checklists still open and your last flow.
VIEWS.push('home');
ICONS.home = '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>';
ICONS.cmd = '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>';

function renderHome() {
  const v = $('#v-home'), td = today(), wk = ymd(new Date(Date.now() + 7 * 86400000));
  const hr = new Date().getHours(), nm = ((S.settings || {}).userName || '').trim();
  const hi = esc(hr < 5 ? 'Good evening' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + (nm ? ', <span class="hiname">' + esc(nm) + '</span>' : '');
  const ts = typeof tourns === 'function' ? tourns() : [];
  const live = ts.filter(tLive), ahead = upAhead().filter(t => !tLive(t)).slice(0, 3);
  const open = S.tasks.filter(t => !t.done && t.date && t.date <= wk).sort(taskSort);
  const late = open.filter(t => t.date < td), now = open.filter(t => t.date === td), soon = open.filter(t => t.date > td);
  const steps = ts.flatMap(t => tPrep(t).filter(p => !p.done && p.text && p.due && p.due <= ymd(new Date(Date.now() + 14 * 86400000))).map(p => ({ t, p }))).sort((a, b) => a.p.due.localeCompare(b.p.due));
  const lists = (S.fileLists || []).filter(l => l.parts.length && l.parts.some(p => !p.done)).sort(fcSort);
  const mine = typeof asgMine === 'function' ? asgMine() : []; // files your teams gave you (workspaces.js)
  const fl = (S.flows || []).slice().sort((a, b) => (b.created || 0) - (a.created || 0))[0];
  const grp = (name, l) => l.length ? `<div class="lbl h">${name} · ${l.length}</div><div class="list">${l.map(taskRow).join('')}</div>` : '';
  v.innerHTML = `<header class="vh homehero"><div><div class="lbl">${esc(new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}</div><h1>${hi}</h1>
      <p class="hometip"><span class="lbl">Tip</span> ${esc(HOME_TIPS[Math.floor(Date.now() / 86400000) % HOME_TIPS.length])}</p></div>
      <div class="tools"><button class="btn" data-h="cmdk" title="Find anything (${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'}K)">${ic('cmd')} Find anything <kbd>${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'}K</kbd></button>${!(S.flows || []).length ? '<button class="btn" data-h="sample" title="Open a filled-in practice round to see how flowing works">Try a sample round</button>' : ''}</div></header>
    ${homeStats()}
    ${live.map(t => typeof homeTodayHTML === 'function' ? homeTodayHTML(t) : tDayHTML(t, true)).join('')}
    ${ahead.length ? `<div class="calcount homecd">${ahead.map(t => `<button class="calcd" data-tnid="${t.id}"><b>${upDays(t) > 0 ? upDays(t) : '●'}</b><span>${upDays(t) > 1 ? 'days to ' : upDays(t) === 1 ? 'day to ' : ''}${esc(t.name)}</span><span class="lbl">${esc(upDays(t) > 1 ? upFmt(t.date, t.end) : upCountText(t))}</span></button>`).join('')}</div>` : ''}
    <div class="homegrid">
      <section class="homep homet"><div class="hph"><b>Tasks</b><button class="link" data-h="tasks">All tasks</button></div>
        <form id="homeAdd" autocomplete="off"><input placeholder="Add a task for today — Enter" aria-label="Add a task for today"></form>
        <div id="homeTasks">${grp('Overdue', late)}${grp('Today', now)}${grp('Next 7 days', soon)}${open.length ? '' : '<div class="emptyx sm"><span>Nothing due this week.</span></div>'}</div></section>
      <section class="homep"><div class="hph"><b>Tournaments</b><button class="link" data-h="tourn">Open</button></div>
        ${steps.length ? `<div class="lbl h">Steps due soon</div>${steps.slice(0, 6).map(({ t, p }) => `<label class="homestep ${p.due < td ? 'late' : ''}"><input type="checkbox" data-hstep="${t.id}|${p.id}"><span>${esc(p.text)}<span class="lbl">${esc(t.name)} · ${p.due < td ? 'was due ' : 'due '}${esc(upFmt(p.due))}</span></span></label>`).join('')}` : ''}
        ${ts.length ? (steps.length ? '' : `<p class="note">${ahead.length || live.length ? 'Nothing to do before your tournaments right now.' : 'No tournaments coming up.'}</p>`) : '<p class="note">Add the tournaments you’re going to and they count down here.</p>'}
        <div class="actions"><button class="btn" data-h="upcoming">Find one on Tabroom</button>${ts.length ? '<button class="btn" data-h="day" title="Next round, judge, opponent, timer and partner chat on one screen">Tournament day mode</button>' : ''}</div></section>
      <section class="homep"><div class="hph"><b>File checklists</b><button class="link" data-h="tasks">Open</button></div>
        ${mine.map(({ w, l }) => `<button class="homelist" data-asgws="${esc(w.id)}" title="Open it in ${esc(w.name || 'your team')}"><span>${esc(l.name)}<span class="lbl"> from ${esc((l.from || {}).name || 'a teammate')} · ${esc(w.name || 'Team')}</span></span>${fcDue(l)}<span class="lbl">${l.parts.filter(p => p.done).length}/${l.parts.length}</span></button>`).join('')}
        ${lists.length ? lists.slice(0, 5).map(l => { const d = l.parts.filter(p => p.done).length; return `<button class="homelist" data-h="tasks"><span>${esc(l.name)}${l.to ? `<span class="lbl"> for ${fcMine(l) ? 'you' : esc(l.to.name || 'a teammate')}</span>` : ''}</span>${fcDue(l)}<span class="fcbar"><i style="width:${Math.round(d / l.parts.length * 100)}%"></i></span><span class="lbl">${d}/${l.parts.length}</span></button>`; }).join('') : mine.length ? '' : '<p class="note">No files in progress.</p>'}</section>
      <section class="homep"><div class="hph"><b>Flow</b><button class="link" data-h="flow">Open</button></div>
        ${fl ? `<button class="homelist" data-hflow="${fl.id}"><span>${esc(flowTitle(fl))}</span><span class="lbl">${esc(fl.date || '')}</span></button>` : '<p class="note">No rounds yet.</p>'}
        <div class="actions"><button class="btn" data-h="newround">${ic('plus')} New round</button></div></section>
      ${homeSpeak()}
      <section class="homep homeq"><div class="hph"><b>Jump to</b></div>
        <div class="actions"><button class="btn" data-h="cut">Cut a card</button><button class="btn" data-h="cards">Card search</button><button class="btn" data-h="files">Files</button><button class="btn" data-h="map">Research map</button></div></section>
    </div>`;
  paintIcons(v);
  if (!window.PX_GUEST && !S.settings.userName && !S.settings.nameAsked && !document.querySelector('.terms-gate') && !document.body.classList.contains('touring')) setTimeout(() => askName(), 400);
}
RENDERERS.home = renderHome;
const HOME_TIPS = [
  'Extend the warrant, then the author: say why it’s true before you say who said it.',
  'Flow the 2AC on its own sheet per off-case so nothing gets lost in the block.',
  'Ten minutes of speed drills a day beats an hour the night before a tournament.',
  'Before every speech, write your first sentence: it’s the hardest one to start.',
  'Judge adaptation starts with their paradigm: read it before the round, not during.',
  'If you can’t explain your counterplan’s net benefit in one sentence, the judge can’t either.',
  'Number your arguments. It makes the next speech easy to answer, and easy to extend.',
  'Cross-ex is for setting up the next speech, not for winning the argument right there.',
  'Impact calculus is comparison: magnitude, probability, timeframe — and why yours outweighs.',
  'Read your rebuttal blocks out loud once. Words that look fine on paper trip you up at speed.',
  'Mark where you stop reading a card, every time. It saves arguments about what was read.',
  'After the round, write down the one argument that decided it. Prep that one first.',
];
// The strip under the greeting: debate hours against your goal, tasks done, a streak, your speaking speed.
function homeStats() {
  const ws = weekStart().getTime(), goal = S.settings.weeklyGoal || 0;
  const dWeek = totals(s => s.start >= ws && s.cat === 'debate') / 3600000, pct = goal ? Math.min(1, dWeek / goal) : 0;
  const doneWk = S.tasks.filter(t => t.done && t.doneAt >= ws).length;
  // a day counts toward the streak if you finished a task, timed work or ran a drill
  const days = new Set();
  S.tasks.forEach(t => { if (t.done && t.doneAt) days.add(ymd(new Date(t.doneAt))); });
  (S.sessions || []).forEach(x => days.add(ymd(new Date(x.start))));
  ((S.drill || {}).tests || []).forEach(x => days.add(ymd(new Date(x.at))));
  Object.entries((S.drill || {}).days || {}).forEach(([k, v]) => { if (v >= 60) days.add(k); }); // a minute or more of drills (streak.js)
  let streak = 0; const d = new Date(); if (!days.has(ymd(d))) d.setDate(d.getDate() - 1);
  while (days.has(ymd(d))) { streak++; d.setDate(d.getDate() - 1); }
  const tests = ((S.drill || {}).tests || []).slice(-10), wpm = tests.length ? Math.round(tests.reduce((a, x) => a + x.wpm, 0) / tests.length) : 0;
  const R = 22, C = 2 * Math.PI * R;
  return `<div class="homestats">
    <button class="hstat" data-h="tracker"><svg class="hring" viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r="${R}"/><circle class="on" cx="27" cy="27" r="${R}" stroke-dasharray="${(pct * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
      <span><b>${dWeek >= 10 ? Math.round(dWeek) : dWeek.toFixed(1)}h</b><span class="lbl">${goal ? `of ${goal}h debate this week` : 'debate this week · set a goal'}</span></span></button>
    <button class="hstat" data-h="tasks"><span class="hbig">${doneWk}</span><span><b>done</b><span class="lbl">task${doneWk === 1 ? '' : 's'} this week</span></span></button>
    <div class="hstat"><span class="hbig ${streak ? 'fire' : ''}">${streak}</span><span><b>day${streak === 1 ? '' : 's'}</b><span class="lbl">${streak ? 'in a row' : 'start a streak today'}</span></span></div>
    <button class="hstat" data-h="drills"><span class="hbig">${wpm || '—'}</span><span><b>wpm</b><span class="lbl">${wpm ? 'your average speed' : 'take a speed test'}</span></span></button>
  </div>`;
}
function homeSpeak() {
  const d = S.drill || {}, tests = (d.tests || []).slice(-14), max = Math.max(100, ...tests.map(x => x.wpm));
  return `<section class="homep"><div class="hph"><b>Speaking</b><button class="link" data-h="drills">Drills</button></div>
    ${tests.length ? `<div class="drbars homebars">${tests.map(x => `<i style="height:${Math.round(x.wpm / max * 100)}%" title="${x.wpm} wpm"></i>`).join('')}</div><p class="note">Your last ${tests.length} speed test${tests.length === 1 ? '' : 's'}.</p>` : '<p class="note">15 minutes of drills a day builds speed and clarity. Take a speed test to see where you are.</p>'}
    <div class="actions"><button class="btn solid" data-h="drillroutine">Start the ${drRoutineMins()}-min warmup</button><button class="btn" data-h="drillspeed">Speed words</button></div></section>`;
}
// Once, the first time Home opens: what to call you.
// A brand-new user: terms first (app.js), then their name, then the tour of every page.
function onboardNext() {
  if (window.PX_GUEST) return;
  const tour = () => { if (!S.settings.tourDone && typeof startTour === 'function') setTimeout(startTour, 350); };
  if (!S.settings.userName && !S.settings.nameAsked) { if (ui.view !== 'home') go('home'); return askName(tour); }
  tour();
}
function askName(after) {
  if (S.settings.userName || S.settings.nameAsked || document.body.classList.contains('touring')) return after && after();
  if (after) askName.after = after;
  if ($('#nameAsk') || !S.settings.termsAccepted || document.querySelector('.terms-gate')) return;
  const box = document.createElement('div'); box.id = 'nameAsk'; box.className = 'cmdk nameask'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'nameAskH');
  box.innerHTML = `<form class="cmdkcard nameaskcard" autocomplete="off"><div class="lbl">Welcome to Podium</div><h2 id="nameAskH">What should we call you?</h2>
    <input id="nameAskQ" placeholder="Your first name" maxlength="40" spellcheck="false">
    <div class="actions"><button class="btn solid">Save</button><button type="button" class="link" data-skip>Skip</button></div>
    <p class="note">It stays on this computer. Change it any time in Settings → Look.</p></form>`;
  document.body.appendChild(box); $('#nameAskQ').focus();
  const done = name => { S.settings.nameAsked = true; if (name) S.settings.userName = name; save(); box.remove(); if (ui.view === 'home') renderHome(); const a = askName.after; askName.after = null; if (a) a(); };
  $('form', box).onsubmit = e => { e.preventDefault(); done($('#nameAskQ').value.trim().slice(0, 40)); };
  $('[data-skip]', box).onclick = () => done('');
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done(''); } });
}

(function bindHome() {
  const v = $('#v-home');
  v.addEventListener('click', e => {
    if (e.target.closest('#homeTasks')) { onTaskListClick(e); if (e.target.closest('[data-act]')) return; }
    const h = e.target.closest('[data-h]')?.dataset.h;
    if (h === 'cmdk') return openCmdk();
    if (h === 'sample' && typeof sampleRound === 'function') return sampleRound();
    if (h === 'upcoming') { tu.id = 'upcoming'; return go('tourn'); }
    if (h === 'newround') { go('flow'); return openRoundForm(); }
    if (h === 'cut') return go(pageOn('cut') ? 'cut' : 'cards');
    if (h === 'drillroutine') { DR.tab = 'drills'; go('drills'); DR.routine = { step: 0 }; drPickDrill(drWarm()[0]); return drTimerGo(true); }
    if (h === 'drillspeed') { DR.tab = 'speed'; return go('drills'); }
    if (h === 'drills') { DR.tab = (S.drill && S.drill.tests && S.drill.tests.length) ? DR.tab : 'test'; return go('drills'); }
    if (h) return go(h);
    const tn = e.target.closest('[data-tnid]'); if (tn) { tu.id = tn.dataset.tnid; return go('tourn'); }
    const hf = e.target.closest('[data-hflow],[data-tnflow]'); if (hf) { ui.flowId = hf.dataset.hflow || hf.dataset.tnflow; ui.sheetId = null; return go('flow'); }
    const a = e.target.closest('[data-tn][data-tid]'); if (a) { const t = tourns().find(x => x.id === a.dataset.tid); if (!t) return; if (a.dataset.tn === 'dayflow') return tDayFlow(t); tu.id = t.id; go('tourn'); return tEdit(t); }
  });
  v.addEventListener('change', e => {
    const s = e.target.dataset.hstep; if (!s) return;
    const [tid, pid] = s.split('|'), t = tourns().find(x => x.id === tid), p = t && (t.prep || []).find(x => x.id === pid);
    if (p) { p.done = e.target.checked; save(); setTimeout(renderHome, 250); }
  });
  v.addEventListener('submit', e => {
    if (e.target.id !== 'homeAdd') return; e.preventDefault();
    const i = $('input', e.target), title = i.value.trim(); if (!title) return;
    addTask({ title, date: today(), cat: cats()[0].id }); renderHome(); $('#homeAdd input').focus();
  });
})();

/* ---------- ⌘K: find any page, tournament, flow, checklist or action ---------- */
const MODK = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+';
function cmdkItems() {
  // key: the shortcut shown on the right; also: extra words it can be found by
  const out = [], add = (kind, name, sub, run, key, also) => out.push({ kind, name, sub, run, key, also });
  // every page in the sidebar, in its order, with its key and the group it sits under
  let grp = '';
  for (const el of $$('.nav .navgrp, .nav .v[data-view]')) {
    if (el.classList.contains('navgrp')) { grp = el.textContent.trim(); continue; }
    const v = el.dataset.view, n = $('span', el)?.textContent || v;
    add('Page', n, grp && grp !== n ? grp : '', () => go(v), navKeyFor(v));
  }
  const drill = (tab, then) => () => { DR.tab = tab; go('drills'); if (then) then(); };
  add('Do', 'New task', '', () => { go('tasks'); setTimeout(() => $('#addTitle')?.focus(), 30); }, 'N', 'add todo');
  add('Do', 'New round', 'Start a flow', () => { go('flow'); openRoundForm(); });
  if (pageOn('cut')) {
    add('Do', 'Cut a card', 'Docs', () => go('cut'), '', 'cardmirror verbatim cutter evidence underline highlight');
    add('Do', 'New cut file', 'Docs', () => { go('cut'); $('[data-cx=new]')?.click(); }, '', 'doc verbatim');
    add('Do', 'Get an article to cut', 'Docs', () => { go('cut'); setTimeout(() => $('#cxUrl')?.focus(), 30); }, '', 'link url pdf');
    for (const d of S.cutDocs || []) add('Cut file', d.name, d.id === S.cutSpeech ? 'Speech doc' : 'Docs', () => { S.cutDocId = d.id; go('cut'); });
  }
  add('Do', 'Turn pages on or off', 'Settings → Pages', () => { ui.setTab = 'pages'; openAppSettings(); }, '', 'research map card cutter docs hide show sidebar');
  add('Do', 'New tournament', '', () => { go('tourn'); tEdit(); });
  add('Do', 'Find a tournament on Tabroom', 'Upcoming', () => { tu.id = 'upcoming'; go('tourn'); });
  add('Do', 'Start a file checklist', 'DA, CP, K, T…', () => { go('tasks'); setTimeout(() => $('#fcType')?.focus(), 30); });
  add('Do', 'Settings', '', () => openAppSettings());
  add('Do', 'Card library', 'Files', () => go('library'), '', 'browse cards folder side author year');
  add('Do', 'Switch light or dark', '', () => $('#themeBtn').click());
  add('Do', (S.settings.compact ? 'Turn off' : 'Turn on') + ' compact mode', 'Tighter spacing', () => { S.settings.compact = !S.settings.compact; save(); applyA11y(); });
  add('Do', 'Full view', 'Hide the sidebar', () => toggleFull(), 'F');
  add('Do', 'New pref sheet', 'Judge prefs', () => { go('prefs'); pfSettings(Object.assign(pfDefaults(), { name: '', date: '' }), false); }, '', 'judges tiers');
  add('Do', 'New note', 'Notes', () => ntNew(), '', 'notes document doc write');
  add('Do', 'Import a Google Doc', 'Notes', () => { go('notes'); ntImport(); }, '', 'notes docx word import');
  add('Do', 'Log an RFD', 'RFDs', () => { ru.tab = 'rounds'; go('rfds'); rfdEdit(); }, '', 'reason for decision ballot feedback judge');
  if (typeof renderJudge === 'function') {
    add('Page', 'Judge profiles', 'Judge prefs', () => { JD.key = ''; go('judge'); }, '', 'judges paradigm record history');
    add('Do', 'Round prep sheet', 'Tournaments', () => rpOpen(), '', 'prep opponent judge print scout');
  }
  add('Do', S.timer ? 'Stop the timer' : 'Start the timer', 'Tracker', () => { if (S.timer) stopTimer(); else startTimer(); }, '', 'track time clock');
  add('Do', 'Speed words', 'Drills', drill('speed'), '', 'speed reading spreading');
  add('Do', 'Start the daily warmup', 'Drills · ' + drRoutineMins() + ' minutes', drill('drills', () => { DR.routine = { step: 0 }; drPickDrill(drWarm()[0]); drTimerGo(true); }), '', 'practice speaking');
  add('Do', 'WPM test', 'Drills', drill('test'), '', 'words per minute speed');
  add('Do', 'Speech timer', 'Drills', drill('timer'), '', 'clock');
  add('Do', 'Record a speech', 'Drills', drill('rec'), '', 'camera video audio recorder');
  add('Do', 'How to flow', 'Flow keys and marks', () => { go('flow'); openFlowHelp(); }, '', 'help shortcuts');
  add('Do', 'Find on this page', '', () => openFind(), MODK + 'F', 'search');
  add('Do', 'Keyboard shortcuts', 'Every key in Podium', () => openKeys(), '?', 'keys hotkeys help');
  add('Do', 'Take the tour', '', () => typeof startTour === 'function' ? startTour() : $('[data-a=tour]')?.click());
  for (const t of (typeof tourns === 'function' ? tourns() : [])) add('Tournament', t.name, [t.date ? upFmt(t.date, t.end) : '', t.where].filter(Boolean).join(' · '), () => { tu.id = t.id; go('tourn'); });
  if (typeof jdIndex === 'function') for (const j of jdIndex()) add('Judge', j.name, j.school || 'Judge profile', () => { JD.key = j.key; go('judge'); });
  for (const f of (S.flows || []).slice().sort((a, b) => (b.created || 0) - (a.created || 0))) add('Flow', flowTitle(f), f.date || '', () => { ui.flowId = f.id; ui.sheetId = null; go('flow'); });
  for (const l of S.fileLists || []) add('Checklist', l.name, `${l.parts.filter(p => p.done).length}/${l.parts.length} done`, () => go('tasks'));
  for (const n of (S.notes || []).slice().sort((a, b) => (b.updated || 0) - (a.updated || 0))) add('Note', ntTitle(n), ntWhen(n.updated), () => { nu.id = n.id; nu.open = true; go('notes'); });
  if (pageOn('map')) for (const b of S.boards || []) add('Map', b.name, 'Research map board', () => { ui.boardId = b.id; go('map'); });
  for (const t of S.tasks.filter(t => !t.done)) add('Task', t.title, t.date ? upFmt(t.date) : '', () => openTask(t.id));
  for (const f of window.CMDK_EXTRA || []) { try { f(add); } catch { } } // more actions from later files (day.js, chat.js, coach.js, backup.js…)
  return out;
}
const CK = { q: '', i: 0, list: [] };
function cmdkFilter(q) {
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean), all = cmdkItems();
  if (!ws.length) return all.filter(x => x.kind === 'Page').concat(all.filter(x => x.kind === 'Do').slice(0, 6), all.filter(x => x.kind === 'Tournament' || x.kind === 'Flow').slice(0, 6));
  const sc = x => { const n = x.name.toLowerCase(), s = (x.kind + ' ' + x.sub + ' ' + (x.also || '')).toLowerCase(); let v = 0; for (const w of ws) { if (n.startsWith(w)) v += 4; else if (n.includes(w)) v += 2; else if (s.includes(w)) v += 1; else return -1; } return v + (x.kind === 'Page' ? 0.5 : 0); };
  return all.map(x => [sc(x), x]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]).slice(0, 30).map(([, x]) => x);
}
function openCmdk() {
  if ($('#cmdk')) return;
  const box = document.createElement('div'); box.id = 'cmdk'; box.className = 'cmdk'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Find anything');
  box.innerHTML = `<div class="cmdkcard"><input id="cmdkQ" placeholder="Go to a page, do something, or find a tournament, flow or task" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="cmdkL"><div id="cmdkL" class="cmdkl" role="listbox"></div><div class="cmdkfoot lbl">↑↓ to move · Enter to open · Esc to close · <button class="link" data-ckkeys>All keyboard shortcuts (?)</button></div></div>`;
  document.body.appendChild(box);
  const q = $('#cmdkQ'), close = () => { box.remove(); };
  const paint = () => {
    CK.list = cmdkFilter(q.value); CK.i = Math.min(CK.i, Math.max(0, CK.list.length - 1));
    $('#cmdkL').innerHTML = CK.list.map((x, i) => `<div class="cmdki ${i === CK.i ? 'on' : ''}" role="option" aria-selected="${i === CK.i}" data-ck="${i}"><span class="tag">${esc(x.kind)}</span><b>${esc(x.name)}</b><span class="lbl">${esc(x.sub || '')}</span>${x.key ? `<kbd>${esc(x.key)}</kbd>` : ''}</div>`).join('') || '<div class="note cmdkno">Nothing matches.</div>';
    const on = $('.cmdki.on', box); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  const run = i => { const x = CK.list[i]; if (!x) return; close(); x.run(); };
  q.addEventListener('input', () => { CK.i = 0; paint(); });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); CK.i = Math.min(CK.list.length - 1, CK.i + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); CK.i = Math.max(0, CK.i - 1); paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(CK.i); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  });
  box.addEventListener('click', e => { if (e.target.closest('[data-ckkeys]')) { close(); return openKeys(); } const it = e.target.closest('[data-ck]'); if (it) return run(+it.dataset.ck); if (e.target === box) close(); });
  CK.i = 0; paint(); q.focus();
}
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); return $('#cmdk') ? $('#cmdk').remove() : openCmdk(); }
  if (e.key === 'h' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest('input,textarea,select,[contenteditable]') && !$('#cmdk') && ui.view !== 'flow') { e.preventDefault(); go('home'); }
}, true);

/* ---------- ?: every keyboard shortcut in one panel ---------- */
function openKeys() {
  const k = t => `<kbd>${esc(t)}</kbd>`;
  const sec = (title, rows) => `<h3 class="fhh">${title}</h3><dl class="fhelp">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
  const pages = [['home', 'Home']].concat(navPages().map(b => [b.dataset.view, $('span', b)?.textContent || '']));
  openDrawer(`<div class="lbl">Help</div><h2>Keyboard shortcuts</h2>
    <p class="note">Page keys work anywhere except while you’re typing in a box. ${k(MODK + 'K')} reaches every page and action too: type a few letters and press Enter.</p>
    ${sec('Anywhere', [
      [k(MODK + 'K'), 'Find anything: any page, action, tournament, flow, checklist or task.'],
      [k(MODK + 'F'), 'Find words on the page you’re on.'],
      [k('N'), 'New task.'],
      [k('F'), 'Full view: hide or show the sidebar.'],
      [k('?'), 'This list.'],
      [k(MODK + 'P'), 'Prints the page you’re on. A round prep sheet or judge profile prints on its own, without the sidebar.'],
      [k('Esc'), 'Closes a side panel or box.'],
    ])}
    ${sec('Pages', pages.map(([v, n]) => [k(navKeyFor(v) || '—'), esc(n)]))}
    ${sec('Judge prefs (on a selected judge)', [
      [k('1') + '–' + k('9'), 'Puts the judge in that tier.'], [k('S'), 'Strikes the judge.'], [k('0') + ' or ' + k('Delete'), 'Takes the judge out of their tier.'],
      [k('↑') + ' ' + k('↓'), 'The judge above or below.'], [k('Alt↑') + ' ' + k('Alt↓'), 'Moves the judge up or down.'], [k('Enter'), 'Opens the judge.'],
    ])}
    ${sec('Drills', [
      [k('Space'), 'Starts or stops speed words, the timer, the WPM test or a recording.'], [k('←') + ' ' + k('→'), 'Back or ahead in speed words, the next card or tongue twister.'],
      [k('↑') + ' ' + k('↓'), 'Faster or slower in speed words.'], [k('Esc'), 'Leaves focus mode.'],
    ])}
    ${sec('Docs (while typing in the doc)', [[k('F1'), 'Cite (the author and date). ' + k('Alt+F1') + ' copies the cite of the card above; ' + k('Alt+Shift+F1') + ' makes a new card from the selected text.'],
      [k('F2'), 'Pastes plain text.'], [k('F3'), 'Condenses the selected paragraphs, or the card’s text, into one. ' + k('Shift+F3') + ' changes case.'],
      [k('F4') + ' ' + k('F5') + ' ' + k('F6') + ' ' + k('F7'), 'Block, Hat, Pocket, Tag. Press again to go back to text.'],
      [k(MODK + 'F8') + ' ' + k(MODK + ']'), 'Undertag, analytic.'],
      [k('F8'), 'Highlight.'], [k('F9'), 'Underline.'], [k('F10'), 'Emphasis.'], [k('F12'), 'Clears formatting (a second press clears highlighting too).'],
      [k(MODK + '/'), 'Shrinks what isn’t underlined in the card, or grows it back.'], [k(MODK + '\\'), 'Create reference: copies the card as a “for reference” excerpt.'],
      [k('`') + ' ' + k(MODK + '\''), 'Sends the card to your speech doc, at your cursor there or at its end.'],
      [k(MODK + 'N') + ' ' + k(MODK + 'O') + ' ' + k(MODK + 'S'), 'New doc, open a file, save as Word. ' + k(MODK + 'Shift+S') + ' Save as, ' + k(MODK + 'Alt+S') + ' saves the speech doc.'],
      [k('Ctrl+L') + ' ' + k('Ctrl+T'), 'Types “Extend 1NC [ ]:” or “2AC [ ]:”.'], [k(cxMacroKey('R')) + ' ' + k('Ctrl+E') + ' ' + k(cxMacroKey('A')), 'Puts ‘ ’, [ ] or [AT: ] around the selection, or types them.'],
      [k(MODK + 'B') + ' ' + k(MODK + 'U') + ' ' + k(MODK + 'Z'), 'Bold, underline, undo.'],
      [k(MODK + 'F') + ' ' + k(MODK + 'H'), 'Find, and find and replace.'], [k(MODK + 'Shift+M'), 'Comment on the selection.'],
      [k('Alt+R'), 'Read mode: only what you’ll read. ' + k('Space') + ' moves the marker to the next part, ' + k('Tab') + ' drops a MARKED sign where you clicked, ' + k('Esc') + ' leaves.'],
      [k('Alt+−') + ' ' + k('Alt+=') + ' ' + k('Alt+0'), 'Zoom the doc out, in, back to 100%.']])}
    ${sec('Docs: Headings pane', [[k('Click'), 'Jump there and pick the heading. ' + k('Enter') + ' puts the cursor in the doc.'],
      [k(MODK + 'C') + ' ' + k(MODK + 'X') + ' ' + k(MODK + 'V'), 'Copy, cut, or paste below, the picked heading with everything under it. ' + k('Delete') + ' deletes it. Right-click for the same menu.'],
      [k('Drag'), 'Move a section.']])}
    ${sec('Flow', [['Flow has its own keys for writing and marking.', '<button class="link" data-keysflow>How to flow</button>']])}`, 'keys');
  $('[data-keysflow]', drawer)?.addEventListener('click', () => { go('flow'); openFlowHelp(); });
}
