/* ================= Round reminders =================
   15 minutes before each round starts, Podium pops up a notification (and a message in the app, with a beep): the
   round, your side, the opponent, the room and the judge when the pairing is out. Start times come from Tabroom
   ("Rounds Start Sat 12:45 PM" on the pairings page, see tAtFrom in tourn.js) or you set them on the Tournaments page
   (each round's "Starts" box). Turn it off with the checkbox above the rounds. Each round reminds you once
   (localStorage podium-reminded). Podium has to be open (it can sit in the background) for the reminder to come. */
const RM = { done: null };
function rmDone() { if (!RM.done) { try { RM.done = JSON.parse(localStorage.getItem('podium-reminded') || '{}'); } catch { RM.done = {}; } } return RM.done; }
function rmMark(k) {
  const d = rmDone(); d[k] = Date.now();
  for (const [x, at] of Object.entries(d)) if (Date.now() - at > 30 * 86400000) delete d[x]; // forget old ones
  try { localStorage.setItem('podium-reminded', JSON.stringify(d)); } catch { }
}
const rmTime = at => { const d = new Date(at); return isNaN(d) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };

// The rounds that start within the reminder window and haven't reminded yet.
function rmDue(now = Date.now()) {
  if (typeof tRemindOn !== 'function' || !tRemindOn()) return [];
  const lead = tRemindMin() * 60000, out = [];
  for (const t of typeof tourns === 'function' ? tourns() : []) {
    for (const r of t.rounds || []) {
      if (!r.at) continue;
      const at = new Date(r.at).getTime(); if (isNaN(at)) continue;
      const k = t.id + '|' + r.id + '|' + r.at;
      if (now >= at - lead && now < at + 60000 && !rmDone()[k]) out.push({ t, r, at, k });
    }
  }
  return out;
}
function rmText(t, r, at) {
  const p = t.me ? (r.pairs || []).find(x => x.aff === t.me || x.neg === t.me) : null;
  const mins = Math.max(0, Math.round((at - Date.now()) / 60000));
  const when = typeof tRoundWhen === 'function' ? tRoundWhen(t, r) : rmTime(at);
  const title = `${r.name} ${mins ? `starts in ${mins} minute${mins === 1 ? '' : 's'}` : 'is starting'} (${when || rmTime(at)})`;
  let body = t.name;
  if (p) {
    const aff = p.aff === t.me, sn = typeof sideNames === 'function' ? sideNames({ format: (S.settings || {}).flowFormat || 'hs' }) : ['Aff', 'Neg'];
    body = [`${aff ? sn[0] : sn[1]} vs ${aff ? p.neg : p.aff}`, p.room ? 'Room ' + p.room : '', p.judge ? 'Judge ' + p.judge : '', t.name].filter(Boolean).join(' · ');
  } else if (t.me) body = `No pairing for ${t.me} yet · ${t.name}`;
  return { title, body, mine: !!p };
}
function rmNotify(t, r, at) {
  const { title, body } = rmText(t, r, at);
  toast(`${title}: ${body}`, 15000);
  if (typeof beep === 'function') try { beep(2); } catch { }
  if (typeof paPushOn === 'function' && paPushOn()) return; // Podium Cloud pushes this one to the phone (pairalerts.js)
  const open = () => { if (typeof openDay === 'function') { DY.tid = t.id; openDay(); } else { tu.id = t.id; go('tourn'); } };
  if (typeof podNotify === 'function') return podNotify(title, body, 'podium-round-' + r.id, open);
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      const n = new Notification(title, { body, tag: 'podium-round-' + r.id, icon: './icon-192.png' });
      n.onclick = () => { try { window.focus(); } catch { } open(); n.close(); };
    }
  } catch { }
}
function rmCheck() {
  for (const { t, r, at, k } of rmDue()) { rmMark(k); rmNotify(t, r, at); }
}
setInterval(rmCheck, 20000);
setTimeout(rmCheck, 5000);
// Ask for permission to show notifications when you first set a start time or turn reminders on (it needs a click).
function rmAsk() { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => { }); } catch { } }

document.addEventListener('change', e => {
  if (e.target.matches && e.target.matches('[data-trrem]')) {
    S.settings.roundRemind = e.target.checked; save(); if (e.target.checked) rmAsk();
    return toast(e.target.checked ? `Reminders on: ${tRemindMin()} minutes before each round` : 'Round reminders off');
  }
  if (!e.target.matches || !e.target.matches('[data-trat]')) return;
  const t = typeof tcur === 'function' ? tcur() : null, id = e.target.closest('[data-tr]')?.dataset.tr;
  const r = t && (t.rounds || []).find(x => x.id === id); if (!r) return;
  r.at = e.target.value || ''; r.atHand = true; save(); rmAsk();
  if (r.at) { const at = new Date(r.at).getTime(), m = tRemindMin(); toast(at - m * 60000 > Date.now() ? `Reminder set for ${rmTime(at - m * 60000)}` : 'Start time saved'); }
});

/* ---------- the intro tour covers the round features (recap.js, focus.js, opp.js, this file) ---------- */
if (typeof TOUR !== 'undefined') {
  const at = title => TOUR.findIndex(s => s.title === title), put = (after, step) => { const i = at(after); TOUR.splice(i < 0 ? TOUR.length - 1 : i + 1, 0, step); };
  put('Tournaments', { view: 'tourn', el: '.nav [data-view=tourn]', title: 'Round reminders', body: 'Fifteen minutes before each round, Podium pops up a reminder with your side, opponent, room and judge. Start times come from Tabroom’s pairings, or type them in the round’s Starts box. Turn it off with the checkbox above the rounds.' });
  put('RFDs', { view: 'rfds', el: '#v-rfds [data-seg=rftab]', title: 'Round recap and opponents', body: 'When you finish a flow (Round over), its recap goes into RFDs on its own: what each side dropped, what you starred and your cross-ex notes, with the round, opponent, judge and side filled in. Add what the judge said, and Recap PDF prints the RFD, recap and flow together. The Opponents tab gives every team you’ve faced a page: your record, rounds, judges, what they ran and your notes.' });
  put('Flow', { view: 'flow', el: '[data-focus]', title: 'Focus timer', body: 'Focus opens the speech timer full screen, big enough to read across the room. Space starts it, the arrows move between speeches, A and N run prep, Esc leaves. With no round open it’s a plain countdown. Also in day mode and ⌘K.' });
}
