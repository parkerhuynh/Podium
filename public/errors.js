/* ---------- Error codes and problem reports ----------
   Loaded before everything else, so an error in any other script is noticed.
   - perr('NET-2') gives a message that ends in its code, so "NET-2" in a text message says exactly what went wrong.
   - Errors on the page are noted in data/crash.log next to the server's own. After a crash a small bar offers a report.
     Nothing is sent until you press Send in the box that shows the whole report.
   - reportClean() takes out what could be yours (file names, folders, emails, quoted text) before the report is shown. */
const ERRS = {
  'NET-1': 'You’re offline. Connect to the internet and try again.',
  'NET-2': 'This network can’t reach Podium Cloud. Some school and work networks block it. Try another network or a phone hotspot, or ask for {x} to be allowed.',
  'NET-3': 'Podium couldn’t look up Podium Cloud’s address. Check your internet and try again.',
  'CLOUD-1': 'Podium Cloud has reached its limit for today. It works again after midnight UTC. Your work is still saved on this device.',
  'CLOUD-2': 'Podium Cloud is having trouble right now. It isn’t your internet. Try again in a few minutes.',
  'SIGN-1': 'Wrong email or password.',
  'SIGN-2': 'Too many wrong passwords. Wait 15 minutes and try again.',
  'SIGN-3': 'There’s already an account with this email. Choose Sign in instead.',
  'SIGN-4': 'This email already signs in with Google. Use Continue with Google, or set a password with “Forgot or never set a password?” under Sign in.',
  'SIGN-5': 'Your browser blocked the sign-in window. Allow pop-ups for Podium and try again.',
  'SIGN-6': 'Google sign-in wasn’t finished in time. Press Continue with Google to try again.',
  'SIGN-7': 'Resetting a password by email isn’t switched on yet. Send feedback from Settings → About and we’ll help.',
  'SIGN-8': 'There’s no Podium account with this email. Check the spelling, or make an account.',
  'SIGN-9': 'That code is wrong or has run out. Check it, or get a new one.',
  'SIGN-10': 'Too many tries. Wait a minute and try again.',
  'SIGN-11': 'The email couldn’t be sent. Try again in a few minutes.',
  'SIGN-12': 'Podium can’t send more reset emails today. Try again tomorrow.',
  'SYNC-1': 'Something was too big to sync. Try removing big pictures from it.',
  'SYNC-2': 'This team workspace is full on Podium Cloud (about 900 MB). Delete big docs or recordings to make room.',
  'SAVE-1': 'Not saved: your disk or this browser’s storage is full. Free up some space. Podium keeps trying while it’s open.',
  'SAVE-2': 'Not saved: Podium isn’t allowed to write in its own folder. Podium keeps trying while it’s open.',
  'SAVE-3': 'Not saved yet: Podium’s background part isn’t answering. Keep this window open.',
  'SAVE-4': 'Save failed: {x}',
  'UPD-1': 'The update didn’t install: Podium couldn’t reach GitHub. Check your internet.',
  'UPD-2': 'The update didn’t install: the download was incomplete or damaged. Try again later.',
  'UPD-3': 'The update didn’t install: the new version didn’t start when Podium tried it. You’re still on the version that works.',
  'UPD-4': 'The update didn’t install: Podium’s files couldn’t be replaced. Nothing was changed.',
  'UPD-5': 'The update didn’t install: your disk is full.',
  'UPD-6': 'The update didn’t install: {x}',
  'FILES-1': 'Your folders are too big for Podium to read. Choose a smaller folder.',
  'FILES-2': 'Podium couldn’t finish checking your folders: {x}',
  'APP-1': 'Podium isn’t answering right now.',
};
const recentErrs = []; // [code, time], for the report: codes only, never the message
function noteErr(code) { const l = recentErrs[recentErrs.length - 1]; if (l && l[0] === code) l[1] = Date.now(); else recentErrs.push([code, Date.now()]); if (recentErrs.length > 12) recentErrs.shift(); }
function perr(code, x) { noteErr(code); return ERRS[code].replace('{x}', x || 'unknown error') + ` (${code})`; }
// Why a save didn't work, from what the server (or the browser's storage) said.
function saveErr(e) {
  const c = String((e && e.code) || ''), m = String((e && e.message) || e);
  if (e instanceof TypeError || /^(Abort|Timeout)Error$/.test(e && e.name)) return perr('SAVE-3'); // the request itself never got through
  if (/^(ENOSPC|EDQUOT)$/.test(c) || /quota|storage is full/i.test(m)) return perr('SAVE-1');
  if (/^(EACCES|EPERM|EROFS)$/.test(c)) return perr('SAVE-2');
  return perr('SAVE-4', m);
}

/* ---------- taking private things out ---------- */
function reportClean(s) {
  const kept = []; const keep = t => `\u0001${kept.push(t) - 1}\u0001`;
  return String(s ?? '').replace(/\u0001/g, '')
    .replace(/(Unexpected )[\s\S]*?(is not valid JSON)/g, '$1[…] $2') // these quote what was being read
    .replace(/https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/([\w./-]*\.js)(?:\?[^\s:)]*)?((?::\d+)*)/g, (_, f, l) => keep(f + l))
    .replace(/https?:\/\/([\w.-]+)[^\s)]*/g, (_, h) => keep(h))
    .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.\w+/g, '[email]')
    .replace(/(^|[\s(])(\/api\/[a-z-]+(?:\/[a-z-]+)?)(?![\w-])[^\s,)]*/g, (_, a, p) => a + keep(p))
    .replace(/\bnode:[\w/]+(?::\d+)*/g, t => keep(t))
    .replace(/(?:~|[A-Za-z]:|\\)?[\\/](?:[^\\/:*?"'“”‘’<>|\n()]+[\\/])*(?:(server|main|preload|errors)\.js((?::\d+)+)|[^\\/:*?"'“”‘’<>|\n()]*)/g, (t, f, l) => f ? keep(f + '.js' + l) : t.trim().length < 2 ? t : '[path]')
    .replace(/"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|`[^`\n]*`|(?<!\w)'[^'\n]*'/g, q => /^.[\w$]{1,40}.$/.test(q) ? q : q[0] + '…' + q[q.length - 1])
    .replace(/[^\s,;:]+\.(?:docx?|dotx?|pdf|txt|rtf|xlsx?|csv|pptx?|json|html?|webm|mp4|m4a|png|jpe?g)\b/gi, '[file]')
    .replace(/(?=[\w-]*\d)[\w-]{20,}/g, '[key]')
    .replace(/\u0001(\d+)\u0001/g, (_, i) => kept[i]);
}
// One noted event, cut to its message and the first lines of where it happened.
function reportEvent(ev) {
  const [first, ...rest] = reportClean(ev.text).split('\n');
  return `${new Date(ev.at).toISOString()} ${[first.slice(0, 300), ...rest.filter(l => /^\s+at /.test(l)).slice(0, 10).map(l => l.slice(0, 200))].join('\n')}`;
}
const REPORT_ASK = /^(page error|uncaught error|quitting|page stopped|server stopped|restarting the server|rolled back|state\.json unreadable)/; // worth asking about
const REPORT_ANY = /^(page|update failed|uncaught|unhandled|quitting|server stopped|restarting|rolled back|rollback|state|stuck|busy|files)/;
const reportTitle = t => reportClean(t).split('\n')[0].replace(/ \(Podium [^)]*\)/, '').replace(/\d+/g, '#').slice(0, 160);

/* ---------- noticing errors on the page ---------- */
const pageErrs = { seen: new Set(), n: 0 };
const isWeb = () => !!window.PODIUM_WEB;
const webCrash = v => { try { if (v) localStorage.setItem('podium-crash', JSON.stringify(v)); return JSON.parse(localStorage.getItem('podium-crash') || '{}'); } catch { return {}; } };
function notePageErr(kind, err) {
  const msg = String((err && err.message) || err || '');
  if (/ResizeObserver loop|^Script error\.?$|Failed to fetch|Load failed|NetworkError/i.test(msg) || /^(Abort|Timeout|NotAllowed)Error$/.test(err && err.name)) return; // harmless, or simply no internet
  const stack = String((err && err.stack) || ''), text = `${stack.includes(msg) ? stack : `${(err && err.name) || 'Error'}: ${msg}\n${stack}`}`.slice(0, 4000);
  if (pageErrs.seen.has(text) || ++pageErrs.n > 20) return;
  pageErrs.seen.add(text);
  if (isWeb()) { const c = webCrash(); c.events = [...(c.events || []), { at: Date.now(), text: `${kind} (Podium ${window.PODIUM_WEB.version}): ${text}` }].slice(-20); webCrash(c); if (kind === 'page error') reportSoon(1500); return; }
  fetch('/api/crash', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, text }) }).then(() => { if (kind === 'page error') reportSoon(1500); }).catch(() => { });
}
addEventListener('error', e => { if (e.error || e.message) notePageErr('page error', e.error || new Error(e.message)); });
addEventListener('unhandledrejection', e => notePageErr('page promise', e.reason));

/* ---------- the report ---------- */
async function reportData() {
  if (isWeb()) { const c = webCrash(); return { events: c.events || [], seen: c.seen || { at: 0, titles: [] }, info: { version: window.PODIUM_WEB.version } }; }
  const r = await fetch('/api/crash', { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
// What hasn't been asked about yet. An error on a page is asked about once; a crash every time it happens.
function reportNew(d) {
  const from = Math.max(d.seen.at || 0, Date.now() - 7 * 86400000);
  return d.events.filter(e => e.at > from && REPORT_ASK.test(e.text) && !/EADDRINUSE/.test(e.text) && !(/^page error/.test(e.text) && (d.seen.titles || []).includes(reportTitle(e.text))));
}
function reportText(d) {
  const ua = navigator.userAgent, shell = (/ Podium\/([\d.]+)/i.exec(ua) || [])[1], i = d.info;
  const evs = d.events.filter(e => REPORT_ANY.test(e.text)).slice(-12);
  return [
    `Podium ${i.version}${shell ? ` · installed app ${shell}` : isWeb() ? ' · browser version' : ' · in a browser'}`,
    `Computer: ${i.os || (/iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : navigator.platform)}${i.memory ? ` · ${i.memory} GB memory` : ''}`,
    i.data ? `Size of saved data: ${i.data} MB · Files index: ${i.index} MB` : '',
    `Page: ${typeof ui === 'object' && ui.view || 'starting'}`,
    recentErrs.length ? `Recent error codes: ${recentErrs.map(([c, t]) => `${c} at ${new Date(t).toISOString().slice(11, 16)}`).join(', ')}` : '',
    d.fatal ? `The server's last words: ${reportClean(d.fatal).slice(0, 300)}` : '',
    '', evs.length ? 'What was noted (times in UTC):' : 'No crashes or errors were noted.',
    ...evs.map(reportEvent),
  ].filter((l, n, a) => l || a[n - 1]).join('\n').slice(0, 12000);
}
async function reportSeen(d) {
  const at = Math.max(d.seen.at || 0, ...d.events.map(e => e.at));
  const titles = [...new Set([...(d.seen.titles || []), ...d.events.filter(e => /^page error/.test(e.text)).map(e => reportTitle(e.text))])].slice(-100);
  if (isWeb()) { const c = webCrash(); c.seen = { at, titles }; webCrash(c); return; }
  await fetch('/api/crash/seen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ at, titles }) }).catch(() => { });
}
let reportT = 0;
function reportSoon(ms) { clearTimeout(reportT); reportT = setTimeout(reportAsk, ms); }
// The bar: small and out of the way, because this can happen in the middle of a round.
async function reportAsk() {
  if (document.getElementById('crashBar') || document.getElementById('crashBox') || window.PX_GUEST) return;
  if (document.querySelector('.terms-gate, #boot, #lookpick, #srvDown') || document.body.classList.contains('boothold')) return reportSoon(5000);
  let d; try { d = await reportData(); } catch { return; }
  const evs = reportNew(d); if (!evs.length) return;
  const crash = evs.some(e => !/^page error/.test(e.text));
  const b = document.createElement('div'); b.id = 'crashBar'; b.className = 'crashbar'; b.setAttribute('role', 'status');
  b.innerHTML = `<span>${crash ? 'Podium stopped unexpectedly and started again.' : 'Something on this page went wrong.'} Your saved work is safe.</span><button class="btn solid" data-cr="see">See the report</button><button class="link" data-cr="no">Not now</button>`;
  b.onclick = e => { const a = e.target.closest('[data-cr]')?.dataset.cr; if (!a) return; b.remove(); if (a === 'see') openReport(); else reportSeen(d); };
  document.body.append(b);
}
async function openReport() {
  if (document.getElementById('crashBox')) return;
  let d; try { d = await reportData(); } catch { return toast(perr('APP-1')); }
  const text = reportText(d), last = reportNew(d).pop() || d.events.filter(e => REPORT_ASK.test(e.text)).pop();
  const box = document.createElement('div'), was = document.activeElement;
  box.id = 'crashBox'; box.className = 'terms-gate fbbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'crH');
  box.innerHTML = `<div class="terms-card">
    <h2 id="crH">Send a problem report</h2>
    <p class="note">This is everything that gets sent. File names, folders, emails and quoted text are taken out, but look it over first. It goes to Podium’s maker and is deleted after 90 days.</p>
    <textarea id="crNote" rows="2" maxlength="1000" placeholder="What were you doing? (optional)" aria-label="What were you doing? Optional"></textarea>
    <pre class="crtext" tabindex="0" aria-label="The report">${esc(text)}</pre>
    <p class="note crmsg" role="alert"></p>
    <div class="actions"><button class="btn solid" data-cr="send">Send</button><button class="btn" data-cr="copy">Copy</button><button class="link" data-cr="close">Don’t send</button></div>
  </div>`;
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const close = () => { reportSeen(d); box.remove(); document.removeEventListener('keydown', key, true); was && was.focus && was.focus(); };
  document.addEventListener('keydown', key, true);
  box.onclick = async e => {
    const btn = e.target.closest('[data-cr]'), a = btn && btn.dataset.cr, note = $('#crNote', box).value.trim(), say = t => { $('.crmsg', box).textContent = t; };
    if (a === 'close') close();
    if (a === 'copy') navigator.clipboard.writeText((note ? note + '\n\n' : '') + text).then(() => toast('Copied'), () => toast('Couldn’t copy'));
    if (a === 'send') {
      btn.disabled = true; say('Sending…');
      const r = await reportSend({ title: last ? reportTitle(last.text) : 'Sent by hand', version: d.info.version, note, text });
      if (r.ok) { close(); return toast('Sent. Thank you!', 4000); }
      btn.disabled = false; say(`${r.error} You can press Copy and send it with Send feedback instead.`);
    }
  };
  document.body.append(box); $('#crNote', box).focus();
}
async function reportSend(o) {
  if (!cloudUrl()) await cloudFind();
  if (!cloudUrl()) return { error: perr('NET-3') };
  try {
    const r = await fetch(cloudUrl() + '/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o), signal: AbortSignal.timeout(20000) });
    const j = await r.json(); return r.ok ? { ok: true } : { error: cloudErr(j) };
  } catch { return { error: await cloudWhy() }; }
}
// An error Podium Cloud answered with. Its code is in "err", because "code" is an account's sync code.
const cloudErr = j => j && j.err && ERRS[j.err] ? perr(j.err) : (j && j.error) || perr('CLOUD-2');
addEventListener('load', () => reportSoon(6000));
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-report]')) { e.preventDefault(); openReport(); } });
