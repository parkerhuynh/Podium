/* ================= Pairing alerts =================
   During a tournament linked to Tabroom, Podium checks Tabroom every 3 minutes on its own (any page, even in the
   background) and tells you the moment your pairing is out, and again if its room or judge changes: your side, the
   opponent, the room, the judge, and when the round starts and ends. Round start reminders are in remind.js.
   On a phone (the browser version, added to the Home Screen), "Phone alerts" asks Podium Cloud (cloud/push.js) to
   watch Tabroom for you and push the same alerts with Podium closed. Nothing here uses Claude. */
const PA = { busy: false, sig: '', at: 0 };
// How long a round lasts, for "12:45–2:45 PM": by format (Settings key roundLen overrides it).
const tRoundLen = t => +(S.settings || {}).roundLen || ({ HSLD: 75, HSPF: 60 }[typeof tFmt === 'function' ? tFmt(t) : ''] || 120);
const paClock = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function tRoundWhen(t, r) {
  const at = r && r.at ? new Date(r.at).getTime() : NaN;
  return isNaN(at) ? '' : `${paClock(at)}–${paClock(at + tRoundLen(t) * 60000)}`;
}
const paSides = () => typeof sideNames === 'function' ? sideNames({ format: (S.settings || {}).flowFormat || 'hs' }) : ['Aff', 'Neg'];
function paPairText(t, r, p) {
  const aff = p.aff === t.me, sn = paSides(), opp = aff ? p.neg : p.aff;
  return [r.flip ? `vs ${opp} (flip for sides)` : `${aff ? sn[0] : sn[1]} vs ${opp}`, p.room ? 'Room ' + p.room : '', p.judge ? 'Judge ' + p.judge : '', tRoundWhen(t, r)].filter(Boolean).join(' · ');
}

/* ---------- showing one ---------- */
// Phones only show notifications through the service worker; the desktop app and computers' browsers take either.
async function podNotify(title, body, tag, onclick, url = '#tourn') {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (reg && reg.showNotification) { await reg.showNotification(title, { body, tag, icon: 'icon-192.png', data: { url } }); return true; }
    const n = new Notification(title, { body, tag, icon: './icon-192.png' });
    n.onclick = () => { try { window.focus(); } catch { } if (onclick) onclick(); n.close(); };
    return true;
  } catch { return false; }
}
const paOpen = t => () => { if (typeof openDay === 'function') { DY.tid = t.id; openDay(); } else { tu.id = t.id; go('tourn'); } };

/* ---------- new or changed pairings, after each Tabroom sync ---------- */
const paMine = t => {
  const o = {};
  for (const r of t.rounds || []) { const p = t.me && (r.pairs || []).find(x => x.aff === t.me || x.neg === t.me); if (p) o[r.id] = [p.aff, p.neg, p.room, p.judge].join('|'); }
  return o;
};
const paLive = t => !!(t && t.date && !t.archived && addDays(t.date, -1) <= today() && today() <= addDays(t.end || t.date, 1));
// Pushes already cover this phone: don't show the same alert twice.
const paPushOn = () => { try { return localStorage.getItem('podium-push') === '1'; } catch { return false; } };
if (typeof tSync === 'function') {
  const tSync0 = tSync;
  tSync = async function (t, quiet) {
    const before = paMine(t), had = !!(t.tabroom && t.tabroom.at);
    const out = await tSync0.apply(this, arguments);
    if (!had || !paLive(t) || !t.me || (S.settings || {}).pairAlerts === false) return out;
    const now = paMine(t);
    for (const r of t.rounds || []) {
      if (!now[r.id] || now[r.id] === before[r.id]) continue;
      const p = r.pairs.find(x => x.aff === t.me || x.neg === t.me), title = `${r.name} ${before[r.id] ? 'pairing changed' : 'pairings are out'}`, body = paPairText(t, r, p);
      toast(`${title}: ${body}`, 15000);
      if (typeof beep === 'function') try { beep(2); } catch { }
      if (!paPushOn()) podNotify(title, `${body} · ${t.name}`, 'podium-r-' + (r.tab || r.id), paOpen(t));
    }
    return out;
  };
}
// Every 3 minutes during a live tournament, on any page. The desktop app keeps checking with its window hidden;
// a phone checks while Podium is open (Podium Cloud covers the rest).
setInterval(() => {
  if ((S.settings || {}).pairAlerts === false || (window.PODIUM_WEB && document.hidden)) return;
  for (const t of typeof tourns === 'function' ? tourns() : []) {
    if (paLive(t) && t.me && t.tabroom && t.tabroom.event && !t.syncing && Date.now() - (t.tabroom.at || 0) > 3 * 60000) { tSync(t, true); break; }
  }
}, 30000);

/* ---------- Phone alerts: Podium Cloud pushes them with Podium closed ---------- */
const paCanPush = () => !!(window.PODIUM_WEB && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
const paIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const paStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// What Podium Cloud watches: each tournament on now or soon that's linked to Tabroom, with your entry picked.
function paWatches() {
  return (typeof tourns === 'function' ? tourns() : []).filter(t => !t.archived && t.me && t.tabroom && t.tabroom.id && t.tabroom.event && t.date && (t.end || t.date) >= addDays(today(), -1) && t.date <= addDays(today(), 14))
    .map(t => ({ tid: String(t.tabroom.id), event: t.tabroom.event, me: t.me, name: t.name, date: t.date, end: t.end || t.date, len: tRoundLen(t), sides: paSides() }));
}
async function paSub(make) {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && make) {
    const base = cloudUrl(); if (!base) throw new Error('Podium Cloud isn’t reachable right now.');
    const k = await (await fetch(base + '/push/key')).json();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(k.key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((k.key.length + 3) % 4)), c => c.charCodeAt(0)) });
  }
  return sub;
}
async function paPushSync(test) {
  if (!paCanPush() || !paPushOn() || Notification.permission !== 'granted') return;
  const watches = paWatches(), sig = JSON.stringify([watches, tRemindMin()]);
  if (!test && sig === PA.sig && Date.now() - PA.at < 6 * 3600000) return;
  const sub = await paSub(true), base = cloudUrl();
  const r = await fetch(base + '/push/watch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sub: sub.toJSON(), watches, lead: tRemindMin(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, test: !!test }) }).then(x => x.json());
  if (r.error) throw new Error(r.error);
  PA.sig = sig; PA.at = Date.now();
  return r;
}
// Phone alerts didn't turn on: untick the box again.
const paBox = () => $$('[data-tpush]').forEach(b => { b.checked = paPushOn(); });
async function paPushOnOff(on) {
  if (!on) {
    try { localStorage.removeItem('podium-push'); } catch { }
    try { const sub = await paSub(false); if (sub) { const base = cloudUrl(); if (base) fetch(base + '/push/stop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => { }); await sub.unsubscribe(); } } catch { }
    return toast('Phone alerts off');
  }
  if (paIOS() && !paStandalone()) { paBox(); return toast('On iPhone, add Podium to your Home Screen first (Share → Add to Home Screen), then open it from there and turn this on.', 9000); }
  const perm = await Notification.requestPermission().catch(() => 'denied');
  if (perm !== 'granted') { paBox(); return toast('Notifications are blocked for Podium. Allow them in your phone’s Settings, then try again.', 8000); }
  try { localStorage.setItem('podium-push', '1'); } catch { }
  try {
    const r = await paPushSync(true);
    toast(r && r.watching ? `Phone alerts on for ${r.watching} tournament${r.watching === 1 ? '' : 's'}. A test alert is on its way.` : 'Phone alerts on. Link a tournament to Tabroom and pick your entry to get them.', 7000);
  } catch (e) { try { localStorage.removeItem('podium-push'); } catch { } paBox(); toast('Couldn’t turn on phone alerts: ' + e.message, 8000); }
}
// Keep Podium Cloud up to date as tournaments, entries and the reminder time change.
setInterval(() => { paPushSync().catch(() => { }); }, 60000);
setTimeout(() => { paPushSync().catch(() => { }); }, 8000);

// The switches, under the reminder checkbox in a tournament’s Details (tourn.js calls this).
function paSwitchesHTML() {
  const off = (S.settings || {}).pairAlerts === false;
  let h = `<label class="tnrem"><input type="checkbox" data-tpair ${off ? '' : 'checked'}> Alert me when my pairing is out or changes (side, opponent, room, judge, start and end time)</label>`;
  if (paCanPush()) h += `<label class="tnrem"><input type="checkbox" data-tpush ${paPushOn() ? 'checked' : ''}> Phone alerts, even with Podium closed${paIOS() && !paStandalone() ? ' (add Podium to your Home Screen first)' : ''}</label>`;
  return h;
}
document.addEventListener('change', e => {
  if (!e.target.matches) return;
  if (e.target.matches('[data-tpair]')) { S.settings.pairAlerts = e.target.checked; save(); if (e.target.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => { }); toast(e.target.checked ? 'Pairing alerts on' : 'Pairing alerts off'); }
  if (e.target.matches('[data-tpush]')) paPushOnOff(e.target.checked);
});

/* ---------- the intro tour ---------- */
if (typeof TOUR !== 'undefined') {
  const i = TOUR.findIndex(s => s.title === 'Round reminders');
  TOUR.splice(i < 0 ? TOUR.length - 1 : i + 1, 0, { view: 'tourn', el: '.nav [data-view=tourn]', title: 'Pairing alerts', body: 'During a tournament linked to Tabroom, Podium checks Tabroom every few minutes and tells you the moment your pairing is out, or its room or judge changes: your side, opponent, room, judge, and when the round starts and ends. On a phone, turn on Phone alerts in a tournament’s Details to get them with Podium closed.' });
}
