/* ================= Backups =================
   Podium keeps a copy of your data as it was before each day's first change (the last 30 days), on this computer
   (data/backups) or, in the browser version, in this browser's storage. Restore any of them in one click; the data you
   had just before a restore is kept too, so Undo puts it back. Nothing here uses Claude or the internet. */
const BK = { list: null, busy: false };
const bkWhen = x => {
  const d = new Date(x.kind === 'daily' ? x.day + 'T00:00:00' : x.at), td = today(), y = ymd(new Date(Date.now() - 864e5));
  const day = x.day === td ? 'Today' : x.day === y ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return x.kind === 'daily' ? day + ', start of the day' : day + ', ' + new Date(x.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + (x.kind === 'manual' ? ' (backed up by hand)' : ' (just before a restore)');
};
const bkSum = s => !s ? '' : [[s.tasks, 'task'], [s.flows, 'flow'], [s.tourns, 'tournament'], [s.rfds, 'RFD'], [s.notes, 'note'], [s.prefSheets, 'pref sheet'], [s.cutDocs, 'cut file']]
  .filter(([n]) => n).map(([n, w]) => `${n} ${w}${n === 1 ? '' : 's'}`).join(' · ') || 'empty';
async function bkLoad() { try { BK.list = await api('GET', './api/backups'); } catch (e) { BK.list = { error: e.message, items: [] }; } }
async function openBackups() {
  if (!BK.list) { openDrawer('<div class="lbl">Your data</div><h2>Backups</h2><p class="note">Loading…</p>', 'backups'); await bkLoad(); }
  const L = BK.list, items = L.items || [];
  openDrawer(`<div class="lbl">Your data</div><h2>Backups</h2>
    <p class="note">Every day Podium keeps a copy of all your data as it was before your first change that day, for the last 30 days. It stays ${L.web ? 'in this browser' : 'on this computer'}. Restore puts everything back the way it was then; what you have now is kept as a backup first, so you can undo it.</p>
    ${L.error ? `<p role="alert">${esc(L.error)}</p>` : ''}
    <div class="actions"><button class="btn solid" data-bk="now">Back up now</button>${L.dir && !L.web && window.podiumApp ? '' : ''}</div>
    <div class="bklist">${items.map(x => `<div class="bkrow"><div><b>${esc(bkWhen(x))}</b><span class="lbl">${esc(bkSum(x.sum))}</span></div>
      <span class="grow"></span><a class="btn" href="./api/backups/file?name=${encodeURIComponent(x.name)}" download="Podium backup ${esc(x.name.replace(/^state-|\.json$/g, ''))}.json">Save a copy</a><button class="btn" data-bkrestore="${esc(x.name)}">Restore</button></div>`).join('') || '<p class="note">No backups yet. The first one is made tomorrow, or press Back up now.</p>'}</div>
    ${typeof teamCode === 'function' && teamCode() ? '<p class="note">With Team sync on, what you share comes back from your partner after a restore if they have a newer version.</p>' : ''}`, 'backups');
  drawer.onclick = async e => {
    if (BK.busy) return;
    if (e.target.closest('[data-bk=now]')) { BK.busy = true; await settle(); const r = await api('POST', './api/backups/now').catch(err => ({ error: err.message })); BK.busy = false; toast(r.error || 'Backed up'); await bkLoad(); return openBackups(); }
    const rs = e.target.closest('[data-bkrestore]'); if (rs) bkRestore(rs.dataset.bkrestore);
  };
}
async function bkRestore(name, undo) {
  BK.busy = true;
  await settle();
  const r = await api('POST', './api/backups/restore', { name }).catch(err => ({ error: err.message }));
  BK.busy = false;
  if (!r || r.error) return toast((r && r.error) || 'Couldn’t restore');
  // Team sync: what was just restored is the new starting point here, not a change to send your partner.
  try { localStorage.removeItem('podium-team-shadow'); } catch { }
  if (typeof TM !== 'undefined') { TM.code = ''; TM.shadow = null; }
  await load();
  if (typeof applyPages === 'function') applyPages();
  BK.list = null;
  if (ui.drawer === 'backups') closeDrawer();
  renderView();
  if (typeof teamCode === 'function' && teamCode() && typeof teamStart === 'function') { teamStart(); setTimeout(() => typeof shareSend === 'function' && shareSend(teamKey(), { t: 'hello' }), 1500); }
  toast(undo ? 'Put back the way it was' : 'Restored', 10000, !undo && r.before ? () => bkRestore(r.before, true) : null);
}
// Settings → About gets a Backups section.
if (typeof openAppSettings === 'function') {
  const bkOpenSettings = openAppSettings;
  openAppSettings = function () {
    bkOpenSettings.apply(this, arguments);
    const after = [...drawer.querySelectorAll('[data-st="about"]')].pop(); if (!after || $('#bkSet', drawer)) return;
    after.insertAdjacentHTML('afterend', `<div data-st="about" id="bkSet"><div class="lbl h">Backups</div><p class="note">A copy of your data from the start of each day, for 30 days. Restore any of them in one click.</p><div class="actions"><button class="btn" data-bkopen>Backups and restore</button></div></div>`);
    const el = $('#bkSet', drawer); el.hidden = after.hidden;
    $('[data-bkopen]', el).addEventListener('click', e => { e.stopPropagation(); BK.list = null; openBackups(); });
  };
}
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => {
  add('Do', 'Backups', 'Restore your data from an earlier day', () => { BK.list = null; openBackups(); }, '', 'restore undo lost data recover backup');
});

/* ---------- the intro tour covers the features added with this file and its neighbours ---------- */
if (typeof TOUR !== 'undefined') {
  const at = title => TOUR.findIndex(s => s.title === title), put = (after, step) => { const i = at(after); TOUR.splice(i < 0 ? TOUR.length - 1 : i + 1, 0, step); };
  put('Tournaments', { view: 'day', el: '#v-day .dygrid', title: 'Tournament day mode', body: 'On a tournament day, one screen has it all: your next round with side, opponent, room and judge; your prefs, record and notes on the judge; your history with the opponent, what they ran against you and what they just disclosed on openCaselist; the round’s speech and prep timer (Space starts it); and partner chat. Pairings come in from Tabroom while it’s open. Open it from Home, the tournament’s page or ⌘K.' });
  put('RFDs', { view: 'coach', el: '#v-coach .tnhead', title: 'Coach view', body: 'For coaches and captains on the team’s Team sync code: every team’s tournaments and record, the RFDs your debaters logged, what judges keep saying, the recordings they shared and what changed lately, on one page you can print. Open it from Team sync or ⌘K.' });
  put('Record', { view: 'drills', el: '#v-drills [data-seg=drtab] [data-v=rec]', title: 'Speech scorer', body: 'Under each recording, the speech scorer shows your words a minute, your speed while actually talking, filler words and pauses over a second. Words come from the transcript or your own count, or Podium measures the audio. No AI, and nothing leaves your computer.' });
  put('Speech scorer', { view: 'home', el: '#v-home .pkcard', title: 'Practice streaks', body: 'Set a daily drill goal (15 minutes to start). Time on the Drills page counts while you’re drilling, recording or testing. Home shows today’s progress, your streak and the last two weeks; meet the goal every day to keep the streak going.' });
  put('Team sync', { el: '#teamBox', title: 'Partner chat', body: 'Next to Team sync, Chat messages your partner during prep, with quick buttons like “Read the CP”. Each message is kept with the round you sent it in, so a round’s chat stays with its flow. It goes through the same encrypted relay.' });
  put('Settings', { el: '#appSettings', title: 'Backups', body: 'Podium keeps a copy of all your data from the start of each day, for 30 days. Settings → About → Backups (or ⌘K, Backups) restores any of them in one click, and Undo puts things back.' });
}
