/* ================= Practice streaks =================
   A daily drill goal (minutes) and a streak of days you met it. Practice time is time on the Drills page while you're
   actually using it: typing, clicking, a drill timer or speed words running, recording, or a recording playing. A WPM
   test running counts too. The same time is logged in the Tracker as Debate. Home shows today's progress, the streak and a 14-day bar that fills left to right from the streak's first day. No AI. */
const pkS = () => { const d = drS(); d.days = d.days || {}; if (!d.goal && d.goal !== 0) d.goal = 15; return d; };
const PK = { act: 0 };
['keydown', 'pointerdown', 'wheel'].forEach(t => addEventListener(t, () => { PK.act = Date.now(); }, { capture: true, passive: true }));
function pkBusy() {
  if (typeof DR !== 'undefined' && DR.timer && DR.timer.run) return true;
  if (typeof DR !== 'undefined' && (DR.playing || (typeof DRL !== 'undefined' && DRL.run) || (DR.test && DR.test.start && !DR.test.end))) return true;
  if (typeof REC !== 'undefined' && REC.mr && REC.mr.state === 'recording') return true;
  return [...document.querySelectorAll('#v-drills video, #v-drills audio')].some(m => !m.paused && !m.ended);
}
// Every 15 seconds on Drills, active in the last 90 seconds (or something running): 15 seconds of practice.
setInterval(() => {
  if (ui.view !== 'drills' || document.hidden || !S.settings) return;
  if (!pkBusy() && Date.now() - PK.act > 90000) return;
  const d = pkS(), td = today(), before = pkMet(td);
  d.days[td] = (d.days[td] || 0) + 15; if (DR.tab === 'drills' || DR.tab === 'speed') { d.by = d.by || {}; const x = drDay(d.by), k = DR.tab === 'speed' ? 'speed' : DR.drill; x[k] = (x[k] || 0) + 15; for (const old of Object.keys(d.by).sort().slice(0, -60)) delete d.by[old]; } pkTrim(d); pkLog(15000); save();
  if (!before && pkMet(td)) { const s = pkStreak(); toast(`Daily drill goal met${s.cur > 1 ? ` · ${s.cur} days in a row` : ''}. Nice work.`, 5000); }
  pkPaintBar();
}, 15000);
// Drill time goes in the Tracker under Debate, as one entry per sitting. A running Tracker timer already counts it.
function pkLog(ms) {
  if (S.timer) return;
  const now = Date.now(), last = S.sessions.find(x => x.id === PK.sid);
  if (last && now - last.end < ms + 60000) { last.end += ms; return; }
  const cs = cats(), cat = (cs.find(c => c.id === 'debate') || cs[0]).id;
  S.sessions.push({ id: PK.sid = uid(), label: 'Drills', cat, start: now - ms, end: now });
}
function pkTrim(d) { const ks = Object.keys(d.days).sort(); if (ks.length > 400) for (const k of ks.slice(0, ks.length - 400)) delete d.days[k]; }
// a day's practice in seconds
const pkSecs = day => pkS().days[day] || 0;
const pkGoal = () => Math.max(0, +pkS().goal || 0);
const pkMet = day => pkGoal() ? pkSecs(day) >= pkGoal() * 60 : pkSecs(day) >= 60;
function pkStreak() {
  // today doesn't break the streak until it's over
  const d = new Date(); let cur = 0; if (!pkMet(ymd(d))) d.setDate(d.getDate() - 1);
  while (pkMet(ymd(d))) { cur++; d.setDate(d.getDate() - 1); }
  let best = 0, run = 0; const days = Object.keys(pkS().days).sort();
  if (days.length) { const x = parseYmd(days[0]), end = today(); while (ymd(x) <= end) { run = pkMet(ymd(x)) ? run + 1 : 0; best = Math.max(best, run); x.setDate(x.getDate() + 1); } }
  return { cur, best: Math.max(best, cur) };
}
const pkMin = s => Math.floor(s / 60);
function pkCard() {
  const td = today(), g = pkGoal(), secs = pkSecs(td), pct = g ? Math.min(1, secs / (g * 60)) : 0, st = pkStreak(), R = 22, C = 2 * Math.PI * R;
  // the bar fills left to right: its first square is the streak's first day (today when there's no streak), each day after moves right
  const end = pkMet(td) ? td : addDays(td, -1), from = st.cur ? (st.cur > 14 ? addDays(td, -13) : addDays(end, 1 - st.cur)) : td;
  const last = [...Array(14)].map((_, i) => { const day = addDays(from, i); return { day, met: pkMet(day), s: pkSecs(day), fut: day > td }; });
  return `<div class="pkcard">
      <div class="pkring"><svg class="hring" viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r="${R}"/><circle class="on" cx="27" cy="27" r="${R}" stroke-dasharray="${(pct * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
        <span><b>${pkMin(secs)}${g ? ` of ${g}` : ''} min</b><span class="lbl">${g ? (secs >= g * 60 ? 'today’s goal met' : 'drills today') : 'drills today'}</span></span></div>
      <div class="pkstreak"><span class="hbig ${st.cur ? 'fire' : ''}">${st.cur}</span><span><b>day${st.cur === 1 ? '' : 's'}</b><span class="lbl">${st.cur ? 'drill streak' : 'no drill streak yet'}${st.best > st.cur ? ` · best ${st.best}` : ''}</span></span></div>
      <div class="pkdays" aria-label="Your streak, one square a day">${last.map(x => `<i class="${x.met ? 'on' : x.s ? 'some' : ''} ${x.day === td ? 'td' : ''} ${x.fut ? 'fut' : ''}" title="${esc(fmtDate(x.day))}${x.fut ? '' : `: ${pkMin(x.s)} min`}"></i>`).join('')}</div>
    </div>`;
}
// Home: the Speaking card gets the goal, the streak and the last two weeks.
if (typeof homeSpeak === 'function') {
  const pkHomeSpeak = homeSpeak;
  homeSpeak = function () {
    return pkHomeSpeak().replace('<div class="hph"><b>Speaking</b><button class="link" data-h="drills">Drills</button></div>',
      `<div class="hph"><b>Speaking</b><span><button class="link" data-pk="goal">Goal: ${pkGoal() ? pkGoal() + ' min a day' : 'none'}</button> <button class="link" data-h="drills">Drills</button></span></div>${pkCard()}`);
  };
}
// Drills: a thin bar under the title with today's progress.
function pkBarHTML() {
  const g = pkGoal(), secs = pkSecs(today()), st = pkStreak();
  return `<div class="pkbar" id="pkBar"><span class="pkfill"><i style="width:${g ? Math.min(100, Math.round(secs / (g * 60) * 100)) : 0}%"></i></span>
    <span class="lbl">${pkMin(secs)}${g ? ` of ${g}` : ''} min today${st.cur ? ` · ${st.cur}-day streak` : ''}</span><button class="link" data-pk="goal">Change goal</button></div>`;
}
function pkPaintBar() { const b = $('#pkBar'); if (b) b.outerHTML = pkBarHTML(); }
if (typeof renderDrills === 'function') {
  const pkRenderDrills = renderDrills;
  renderDrills = function () { pkRenderDrills.apply(this, arguments); const h = $('#v-drills > header.vh'); if (h && !$('#pkBar')) h.insertAdjacentHTML('afterend', pkBarHTML()); };
  RENDERERS.drills = renderDrills;
}
function pkGoalAsk() {
  openDrawer(`<div class="lbl">Practice</div><h2>Daily drill goal</h2>
    <p class="note">Minutes of drills a day. Time counts while you use the Drills page: drilling, speed words, a WPM test, recording or watching a recording. Meet it every day to build a streak on Home.</p>
    <div class="pkgoals">${[5, 10, 15, 20, 30, 45, 60].map(m => `<button class="btn ${pkGoal() === m ? 'solid' : ''}" data-pkset="${m}">${m} min</button>`).join('')}<button class="btn ${!pkGoal() ? 'solid' : ''}" data-pkset="0">No goal</button></div>`, 'pkgoal');
  drawer.onclick = e => { const b = e.target.closest('[data-pkset]'); if (!b) return; pkS().goal = +b.dataset.pkset; save(); closeDrawer(); if (ui.view === 'home') renderHome(); else pkPaintBar(); toast(+b.dataset.pkset ? `Goal: ${b.dataset.pkset} minutes a day` : 'No daily goal'); };
}
document.addEventListener('click', e => { if (e.target.closest('[data-pk=goal]')) { e.stopPropagation(); pkGoalAsk(); } }, true);
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => add('Do', 'Daily drill goal', `Practice streak · ${pkStreak().cur} days`, pkGoalAsk, '', 'streak practice goal minutes habit'));
