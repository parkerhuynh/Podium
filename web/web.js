/* Podium in the browser (phones, tablets, any computer without the desktop app).
   The app's pages are the same files as the desktop app's. They talk to "/api/..." the way they talk to server.js on a
   computer; here this file answers those calls inside the browser instead:
   - your data (what server.js keeps in data/state.json) is kept in this browser's own storage (IndexedDB), on this
     device only. Team sync still works, through the same encrypted relay, so it also moves your data between devices;
   - speech recordings are kept in the same storage;
   - Excel flows, RFD Word files and Word files for Drills are made or read here (office.js, copied from server.js);
   - everything that needs to reach other websites for you (Card search, Tabroom, openCaselist, Google Calendar) or your
     files (Files, the card cutter's saving, Engine) answers "needs the desktop app".
   Nothing here uses Claude. */
(function () {
'use strict';
const VERSION = '__PODIUM_VERSION__';
window.PODIUM_WEB = { version: VERSION };
document.documentElement.classList.add('web');
const BASE = new URL('./', document.currentScript ? document.currentScript.src : location.href);
const DESKTOP = 'That needs the Podium desktop app (Mac or Windows). It can’t work in a browser.';

/* ---------- storage: IndexedDB, one database ---------- */
const dbP = new Promise((ok, no) => {
  const r = indexedDB.open('podium', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('recs', { keyPath: 'name' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error || new Error('This browser won’t let Podium store anything (private browsing?)'));
});
function idb(store, mode, fn) {
  return dbP.then(db => new Promise((ok, no) => {
    const t = db.transaction(store, mode), req = fn(t.objectStore(store)); let out;
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => ok(out); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('Storage is full'));
  }));
}
const kvGet = k => idb('kv', 'readonly', s => s.get(k));
const kvSet = (k, v) => idb('kv', 'readwrite', s => s.put(v, k));
const recAll = () => idb('recs', 'readonly', s => s.getAll());
const recGet = n => idb('recs', 'readonly', s => s.get(n));
const recPut = r => idb('recs', 'readwrite', s => s.put(r));
const recDel = n => idb('recs', 'readwrite', s => s.delete(n));
window.PODIUM_WEB.recGet = recGet;

/* ---------- backups: the data as it was before each day's first change, kept 30 days ---------- */
const BK_RE = /^state-(\d{4}-\d{2}-\d{2})(?:-(manual|before-restore)-(\d+))?\.json$/;
const kvKeys = () => idb('kv', 'readonly', s => s.getAllKeys());
const bkDay = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
async function bkTake(kind) {
  const day = bkDay(), name = kind === 'daily' ? `state-${day}.json` : `state-${day}-${kind}-${Date.now()}.json`;
  if (kind === 'daily' && (await kvGet('bkLast')) === day) return null;
  const cur = await kvGet('state'); if (!cur) return null;
  await kvSet('backup:' + name, cur); if (kind === 'daily') await kvSet('bkLast', day);
  const keys = (await kvKeys()).filter(k => typeof k === 'string' && k.startsWith('backup:')).map(k => k.slice(7)).filter(n => BK_RE.test(n));
  const daily = keys.filter(n => !BK_RE.exec(n)[2]).sort(), extra = keys.filter(n => BK_RE.exec(n)[2]).sort();
  for (const n of [...daily.slice(0, Math.max(0, daily.length - 30)), ...extra.slice(0, Math.max(0, extra.length - 10))]) await idb('kv', 'readwrite', s => s.delete('backup:' + n));
  return name;
}
async function bkList() {
  const keys = (await kvKeys()).filter(k => typeof k === 'string' && k.startsWith('backup:')).map(k => k.slice(7)).filter(n => BK_RE.test(n)), out = [];
  for (const n of keys) {
    const m = BK_RE.exec(n), o = await kvGet('backup:' + n), c = k => Array.isArray(o && o[k]) ? o[k].length : 0;
    out.push({ name: n, day: m[1], kind: m[2] || 'daily', at: m[3] ? +m[3] : new Date(m[1] + 'T00:00:00').getTime(), size: JSON.stringify(o || {}).length, sum: { tasks: c('tasks'), flows: c('flows'), tourns: c('tourns'), rfds: c('rfds'), notes: c('notes'), prefSheets: c('prefSheets'), cutDocs: c('cutDocs') } });
  }
  return out.sort((a, b) => b.at - a.at);
}
// Ask the browser to keep this data (it may otherwise clear it when the phone runs low on space).
if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => { });

/* ---------- answers ---------- */
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
const fail = (msg, status = 501) => json({ error: msg }, status);
const file = (bytes, type) => new Response(new Blob([bytes], { type }), { status: 200, headers: { 'Content-Type': type } });
async function bodyJSON(init) {
  const b = init && init.body; if (!b) return {};
  try { return JSON.parse(typeof b === 'string' ? b : await new Response(b).text()); } catch { return {}; }
}
const REC_TYPE = { webm: 'video/webm', mp4: 'video/mp4', m4a: 'audio/mp4', ogg: 'audio/ogg', mov: 'video/quicktime' };
const recType = n => REC_TYPE[(n.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
async function recList() {
  const all = await recAll(), now = Date.now();
  for (const r of all) if (r.deleted && now - r.deleted > 864e5) recDel(r.name); // Undo lasts a day, like the desktop app
  const items = all.filter(r => !r.deleted).map(r => ({ name: r.name, size: r.size, at: r.at, audio: /\.(m4a|ogg)$/i.test(r.name) })).sort((a, b) => b.at - a.at);
  return { dir: 'this browser', web: true, custom: false, items };
}
async function recFileResponse(name, range) {
  const r = await recGet(name);
  if (!r || r.deleted) return fail('Not found', 404);
  const blob = r.blob, size = blob.size, type = recType(name), m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
  if (m && size && (m[1] !== '' || m[2] !== '')) {
    let a = m[1] === '' ? size - +m[2] : +m[1], b = m[1] !== '' && m[2] !== '' ? +m[2] : size - 1;
    a = Math.max(0, a); b = Math.min(size - 1, b);
    return new Response(blob.slice(a, b + 1, type), { status: 206, headers: { 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': String(b - a + 1), 'Accept-Ranges': 'bytes' } });
  }
  return new Response(blob, { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
}
window.PODIUM_WEB.recFileResponse = recFileResponse;
const recSafe = n => String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 160);

async function sheetsImport(link, gid) {
  // Google Sheets: the CSV of one tab (the sheet must be shared as "Anyone with the link"). The list of tabs needs the
  // desktop app (Google's page for it doesn't let other websites read it), so this takes the tab in the link.
  const id = (String(link || '').match(/\/spreadsheets\/d\/([\w-]{20,})/) || [])[1];
  if (!id) return { error: 'Paste a Google Sheets link (docs.google.com/spreadsheets/…).' };
  gid = String(gid || (String(link).match(/[#&?]gid=(\d+)/) || [])[1] || '');
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv${gid ? '&gid=' + gid : ''}`, { credentials: 'omit' });
    if (!r.ok) return { error: 'That sheet is private. In Google Sheets press Share and set General access to “Anyone with the link”, or use File → Download → CSV and add the file instead.', tabs: [] };
    const text = await r.text();
    if (/^\s*<(!doctype|html)/i.test(text)) return { error: 'That sheet is private. Set it to “Anyone with the link can view”, or download it as CSV and add the file.', tabs: [] };
    return { name: '', text, tabs: [], gid };
  } catch { return { error: 'Couldn’t reach Google Sheets. Download the tab as CSV (File → Download → CSV) and add the file instead.', tabs: [] }; }
}

async function route(url, init) {
  const m = String((init && init.method) || 'GET').toUpperCase();
  const p = '/' + url.pathname.slice(url.pathname.indexOf('api/'));
  const q = k => url.searchParams.get(k);
  switch (p) {
    case '/api/state': {
      const ws = q('ws') || ''; // a team workspace (workspaces.js): its own data, your settings
      if (ws) {
        if (!/^[a-z0-9]{6,40}$/.test(ws)) return fail('Bad workspace', 400);
        if (m === 'GET') { const st = (await kvGet('ws:' + ws)) || {}; st.settings = ((await kvGet('state')) || {}).settings || {}; return json(st); }
        if (m === 'DELETE') { await idb('kv', 'readwrite', s => s.delete('ws:' + ws)); return json({ ok: true }); }
        const b = await bodyJSON(init);
        if (b.settings) { const st = (await kvGet('state')) || {}; st.settings = b.settings; await kvSet('state', st); }
        delete b.settings; await kvSet('ws:' + ws, b); return json({ ok: true });
      }
      if (m === 'GET') return json((await kvGet('state')) || {});
      await bkTake('daily'); await kvSet('state', await bodyJSON(init)); return json({ ok: true });
    }
    // daily backups, in this browser too (see server.js backupState)
    case '/api/backups': return json({ dir: 'this browser', web: true, items: await bkList() });
    case '/api/backups/now': { const n = await bkTake('manual'); return json(n ? { ok: true, name: n } : { error: 'Nothing to back up yet' }); }
    case '/api/backups/restore': {
      const name = String((await bodyJSON(init)).name || ''), data = BK_RE.test(name) ? await kvGet('backup:' + name) : null;
      if (!data) return json({ error: 'That backup isn’t there any more' });
      const before = await bkTake('before-restore'); await kvSet('state', data); return json({ ok: true, before });
    }
    case '/api/backups/file': {
      const n = q('name') || '', data = BK_RE.test(n) ? await kvGet('backup:' + n) : null;
      return data ? file(JSON.stringify(data, null, 2), 'application/json') : fail('Not found', 404);
    }
    case '/api/update-check': return json({ current: VERSION, latest: VERSION, update: false, auto: false, platform: 'web', shell: 'web' });
    case '/api/update-notes': return json({ current: VERSION, notes: [] });
    case '/api/google/status': return json({ configured: false, connected: false, web: true });
    case '/api/caselist/status': case '/api/tabroom/status': return json({ signedIn: false, web: true });
    case '/api/caselist/archive': if (m === 'GET') return json({ seasons: [], web: true }); break;
    case '/api/search/status': return json({ files: 0, cards: 0, folders: [], web: true });
    case '/api/engine/status': return json({ ready: false, web: true, error: DESKTOP });
    case '/api/engine/usage': return json({});
    case '/api/flows/folder': return json({ ok: false, dir: '', web: true, detected: [] });
    case '/api/flows/save': return fail('On this device, use Download .xlsx: saving into Dropbox needs the desktop app.', 400);
    case '/api/flows/xlsx': {
      try { return file(PodiumOffice.flowXlsx(await bodyJSON(init)), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); }
      catch (e) { return fail(e.message, 400); }
    }
    case '/api/rfds/docx': return file(PodiumOffice.rfdDocx(await bodyJSON(init)), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    case '/api/notes/docx': return file(PodiumOffice.notesDocx(await bodyJSON(init)), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    case '/api/cut/docx': return file(PodiumOffice.cutDocx(await bodyJSON(init)), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    case '/api/notes/import': { try { return json(await PodiumOffice.notesImport(await bodyJSON(init))); } catch { return json({ error: 'Couldn’t read that Word file.' }); } }
    case '/api/drill/doc': { const b = await bodyJSON(init); try { return json(await PodiumOffice.drillDoc(String(b.name || ''), String(b.data || ''))); } catch { return json({ error: 'Couldn’t read that file.' }); } }
    case '/api/prefs/import': {
      const b = await bodyJSON(init);
      if (b.data) {
        const name = String(b.name || ''), base = name.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
        if (/\.pdf$/i.test(name)) return json({ error: 'PDFs open in the Podium desktop app. Here, open the PDF, select the judge table, copy it and paste it.' });
        if (/\.xlsx?$/i.test(name)) return json({ error: 'Save the spreadsheet as CSV first (File → Save As or Download → CSV), then add that file.' });
        return json({ name: base, text: PodiumOffice.fileText(String(b.data)) });
      }
      return json(await sheetsImport(b.link, b.gid));
    }
    // speech recordings, in this browser
    case '/api/rec/list': return json(await recList());
    case '/api/rec/team': return json({ dir: '', web: true, items: [] });
    case '/api/rec/file': return recFileResponse(q('name') || '', init && init.headers && (init.headers.Range || init.headers.range));
    case '/api/rec/save': {
      const blob = init && init.body instanceof Blob ? init.body : new Blob([init && init.body || '']);
      if (!blob.size) return json({ error: 'The recording was empty' });
      let n = recSafe(q('name')); if (!n) return fail('Bad file name', 400);
      const ext = n.includes('.') ? n.slice(n.lastIndexOf('.')) : '', base = n.slice(0, n.length - ext.length);
      for (let i = 2; await recGet(n); i++) n = `${base} (${i})${ext}`;
      try { await recPut({ name: n, blob, size: blob.size, at: Date.now() }); }
      catch (e) { return json({ error: 'Couldn’t save it in this browser (' + (e && e.name === 'QuotaExceededError' ? 'it’s out of space' : (e && e.message) || 'storage error') + ')' }); }
      return json({ ok: true, name: n, dir: 'this browser', size: blob.size });
    }
    case '/api/rec/delete': { const r = await recGet((await bodyJSON(init)).name); if (!r) return json({ error: 'That recording isn’t there any more' }); r.deleted = Date.now(); await recPut(r); return json({ ok: true }); }
    case '/api/rec/undelete': { const r = await recGet((await bodyJSON(init)).name); if (!r || !r.deleted) return json({ error: 'Couldn’t put it back' }); delete r.deleted; await recPut(r); return json({ ok: true }); }
    case '/api/rec/rename': {
      const b = await bodyJSON(init), r = await recGet(b.name); if (!r) return json({ error: 'That recording isn’t there any more' });
      const ext = r.name.includes('.') ? r.name.slice(r.name.lastIndexOf('.')) : '', nn = recSafe(String(b.to || '').replace(/[.\s]+$/, ''));
      if (!nn) return json({ error: 'That name won’t work' });
      const to = nn + ext; if (to !== r.name && await recGet(to)) return json({ error: 'A recording with that name already exists' });
      await recDel(r.name); await recPut(Object.assign(r, { name: to })); return json({ ok: true, name: to });
    }
    case '/api/rec/reveal': case '/api/rec/folder': case '/api/rec/team-folder': case '/api/rec/team-share': case '/api/rec/team-unshare':
      return json({ error: 'In the browser, recordings stay in this browser. Use Download to keep a copy, or the desktop app for folders.' });
    case '/api/rec/reset-permission': return json({ error: 'Allow the camera and microphone for this site in your browser’s settings (on an iPhone: Settings › Apps › Safari › Camera and Microphone).' });
  }
  // like server.js: an answer with an error in it, which the page shows
  return json({ error: DESKTOP, web: true });
}

/* ---------- fetch and sendBeacon go to route() for /api/... ---------- */
const isApi = u => u.origin === location.origin && (u.pathname.startsWith(BASE.pathname + 'api/') || u.pathname.startsWith('/api/'));
const realFetch = window.fetch.bind(window);
window.fetch = function (input, init) {
  let u; try { u = new URL(typeof input === 'string' ? input : input.url, location.href); } catch { return realFetch(input, init); }
  if (!isApi(u)) return realFetch(input, init);
  return route(u, init || {}).catch(e => fail((e && e.message) || 'Storage error', 500));
};
const realBeacon = navigator.sendBeacon ? navigator.sendBeacon.bind(navigator) : null;
navigator.sendBeacon = function (url, data) {
  let u; try { u = new URL(url, location.href); } catch { return false; }
  if (!isApi(u)) return realBeacon ? realBeacon(url, data) : false;
  route(u, { method: 'POST', body: data }); return true;
};

/* ---------- playing recordings: <video src="./api/rec/file?..."> can't go through fetch, so it gets the file itself ---------- */
const urls = new Map(); // recording name → blob: URL, made once
async function blobUrl(name) {
  if (!urls.has(name)) urls.set(name, recGet(name).then(r => r && !r.deleted ? URL.createObjectURL(r.blob) : ''));
  return urls.get(name);
}
function fixMedia(el) {
  for (const a of ['src', 'href']) {
    const v = el.getAttribute && el.getAttribute(a); if (!v || !/api\/rec\/file\?/.test(v)) continue;
    let u; try { u = new URL(v, location.href); } catch { continue; }
    const name = u.searchParams.get('name'), hash = u.hash;
    el.setAttribute(a, ''); // until the file is ready
    blobUrl(name).then(b => { if (b) el.setAttribute(a, b + hash); });
  }
}
const scan = root => { if (root.nodeType !== 1) return; fixMedia(root); root.querySelectorAll('video[src*="api/rec/file"],audio[src*="api/rec/file"],source[src*="api/rec/file"],a[href*="api/rec/file"]').forEach(fixMedia); };
new MutationObserver(list => { for (const m of list) { if (m.type === 'attributes') fixMedia(m.target); else m.addedNodes.forEach(scan); } })
  .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'href'] });
// the src property set from script (video.src = ...) also lands in the attribute, so the observer sees it

/* ---------- offline: the service worker keeps a copy of the app ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { }));
})();
