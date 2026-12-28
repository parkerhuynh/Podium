/* ================= Workspaces: your own Podium, plus one for each team you're on =================
   Like Notion: the switcher under the logo moves between "Personal" and team workspaces. A team workspace is a whole
   Podium (flows, docs, notes, tournaments, RFDs…) that every member has, kept the same on all their computers and
   phones through Podium Cloud (cloud/worker.js), and kept there when nobody is online.
   - Everything is encrypted here with a key made from the team's invite code before it leaves this computer; Podium
     Cloud only stores scrambled bytes. Anyone with the invite code can read and change the workspace.
   - Your settings (look, keys, name…) stay yours: they live in your personal data and follow you into every workspace.
   - Each window keeps its own copy on disk too (data/ws/<id>.json, see server.js), so a workspace opens offline and
     what you change there goes up when you're back online.
   Also here: live links (a flow or a speech doc that judges and spectators watch in a browser, no app) and the squad
   dashboard (team workspaces only). No AI anywhere. */
// Where Podium Cloud is: cloud/url.txt on the main branch (read at start, so a new server address reaches every copy of
// Podium without an update), or S.settings.cloudUrl to use another server.
const CLOUD_URL_SRC = 'https://raw.githubusercontent.com/parkerhuynh/Podium/main/cloud/url.txt';
const cloudUrl = () => {
  const o = ((typeof S !== 'undefined' && S.settings) || {}).cloudUrl; let u = o || '';
  if (!u) try { u = localStorage.getItem('podium-cloud-url') || ''; } catch { }
  return /^https?:\/\/[\w.:-]+$/.test(u.trim().replace(/\/+$/, '')) ? u.trim().replace(/\/+$/, '') : '';
};
async function cloudFind() {
  try {
    const r = await fetch(CLOUD_URL_SRC, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const u = r.ok ? (await r.text()).trim() : '';
    if (/^https:\/\/[\w.-]+$/.test(u)) localStorage.setItem('podium-cloud-url', u); else if (r.status === 404 || (r.ok && !u)) localStorage.removeItem('podium-cloud-url');
  } catch { }
}
const cloudWsUrl = () => cloudUrl().replace(/^http/, 'ws');

/* ---------- bytes and keys ---------- */
const cEnc = new TextEncoder(), cDec = new TextDecoder();
const cB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const cU8 = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
const cB64u = u8 => cB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const cHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const cSha = async s => cHex(await crypto.subtle.digest('SHA-256', cEnc.encode(s)));
const cRand = n => crypto.getRandomValues(new Uint8Array(n));
async function cEncrypt(key, obj) {
  const iv = cRand(12), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, cEnc.encode(JSON.stringify(obj))));
  const o = new Uint8Array(12 + ct.length); o.set(iv); o.set(ct, 12); return cB64(o);
}
async function cDecrypt(key, v) { const b = cU8(v); return JSON.parse(cDec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)))); }
// A secret's room: the server lets you write only if sha256(auth) is the room's name.
async function cRoomOf(auth) { return cSha(auth); }
const wsHash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); };

/* ---------- one connection to one room on Podium Cloud ---------- */
class CloudRoom {
  // on: { put(k, v, seq, catchup), ready(m), say(v), peers(m), err(m), up(bool) }
  constructor(room, auth, on, since) { this.room = room; this.auth = auth || ''; this.on = on; this.seq = since || 0; this.tries = 0; this.chain = Promise.resolve(); this.open(); }
  open() {
    if (this.closed) return;
    let ws; try { ws = new WebSocket(`${cloudWsUrl()}/r/${this.room}?since=${this.seq}${this.auth ? '&auth=' + this.auth : ''}`); } catch { return this.retry(); }
    this.ws = ws; this.ready = false; this.catchup = true;
    ws.onopen = () => { this.tries = 0; };
    ws.onmessage = e => { if (e.data === 'pong') return; let m; try { m = JSON.parse(e.data); } catch { return; } this.chain = this.chain.then(() => this.handle(m)).catch(err => console.warn('cloud', err)); };
    ws.onclose = () => { if (this.ws !== ws) return; this.ready = false; this.ws = null; this.on.up && this.on.up(false); this.retry(); };
    clearInterval(this.ping); this.ping = setInterval(() => { try { ws.readyState === 1 && ws.send('ping'); } catch { } }, 30000);
  }
  retry() { if (this.closed) return; clearTimeout(this.rt); this.rt = setTimeout(() => this.open(), Math.min(30000, 1000 * 2 ** this.tries++) + Math.random() * 500); }
  async handle(m) {
    const put = this.on.put || (() => { });
    if (m.t === 'puts') { for (const [k, v, s] of m.items) { await put(k, v, s, true); this.seq = Math.max(this.seq, s); } }
    else if (m.t === 'put') { await put(m.k, m.v, m.seq, false); this.seq = Math.max(this.seq, m.seq); }
    else if (m.t === 'ack') { this.seq = Math.max(this.seq, m.seq); this.on.ack && this.on.ack(m); }
    else if (m.t === 'ready') { this.ready = true; this.catchup = false; this.rw = !!m.rw; this.seq = Math.max(this.seq, m.seq || 0); this.on.up && this.on.up(true); this.on.ready && await this.on.ready(m); }
    else if (m.t === 'say') this.on.say && this.on.say(m.v);
    else if (m.t === 'peers') this.on.peers && this.on.peers(m);
    else if (m.t === 'err') this.on.err && this.on.err(m);
  }
  send(o) { if (!this.ws || this.ws.readyState !== 1 || !this.ready) return false; try { this.ws.send(JSON.stringify(o)); return true; } catch { return false; } }
  close() { this.closed = true; clearInterval(this.ping); clearTimeout(this.rt); try { this.ws && this.ws.close(); } catch { } this.ws = null; }
}

/* ---------- the list of workspaces (kept in your settings, so every workspace knows it) ---------- */
const WS_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const wsList = () => (S.settings.workspaces = Array.isArray(S.settings.workspaces) ? S.settings.workspaces : []);
const wsRec = id => wsList().find(w => w.id === id) || null;
const wsInTeam = () => !!wsCur() && !!wsRec(wsCur());
const wsNewCode = () => [...cRand(20)].map(x => WS_CH[x % WS_CH.length]).join('');
const wsNormCode = c => String(c || '').toUpperCase().replace(/^\s*PODIUM[-\s]*/, '').replace(/[^A-Z0-9]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
const wsFmtCode = c => 'PODIUM-' + c.match(/.{1,5}/g).join('-');
const wsMemberId = () => { if (!S.settings.memberId) { S.settings.memberId = [...cRand(8)].map(x => x.toString(16).padStart(2, '0')).join(''); save(); } return S.settings.memberId; };
const wsMyName = () => { const n = typeof shareName === 'function' ? shareName() : ((S.settings.shareName || '').trim()); return n && n !== 'Partner' ? n : 'A teammate'; };
const wsNameField = () => `<label><span class="lbl">Your name (your team sees it)</span><input id="wsMe" value="${esc((S.settings.shareName || S.settings.userName || '').trim())}" placeholder="First name and last initial" maxlength="40"></label>`;
const wsNameSave = () => { const n = ($('#wsMe')?.value || '').trim(); if (n) S.settings.shareName = n; };
// You, in the open team workspace's list of members, so teammates can give you prep as soon as you join. Your own
// workspace fills in the rest (sqSend).
function wsListMe() {
  const id = wsMemberId(), name = wsMyName(), a = Array.isArray(S.squad) ? S.squad : (S.squad = []), m = a.find(x => x.id === id);
  if (m && m.name === name) return;
  if (m) m.name = name; else a.push({ id, name, at: Date.now() });
  save();
}
async function wsKeys(code) {
  const raw = await crypto.subtle.importKey('raw', cEnc.encode(code), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: cEnc.encode('podium-ws-v1'), iterations: 150000, hash: 'SHA-256' }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const auth = await cSha('podium-ws-auth:' + code);
  return { key, auth, room: await cRoomOf(auth), salt: await cSha('podium-ws-k:' + code) };
}
async function wsSwitch(id) {
  try { await settle(); } catch { }
  try { sessionStorage.setItem(WS_KEY, id); localStorage.setItem(WS_KEY, id); } catch { }
  location.reload();
}

/* ---------- syncing the open team workspace ---------- */
// What stays on this computer: your settings, your work timer and drills, which doc is open, your live links.
// (Drills and rounds you judged are yours, so in a team workspace they stay here; your personal one syncs them to your other devices.)
const WS_LOCAL0 = new Set(['settings', '_rev', 'version', 'timer', 'cutDocId', 'cutSpeech', 'live', 'deletedEvents']);
const WS_LOCAL = { has: p => WS_LOCAL0.has(p) || (['drill', 'judged'].includes(p) && !(WS.rec && WS.rec.personal)) };
const WS = { rec: null, keys: null, room: null, shadow: {}, base: {}, kn: {}, pend: {}, up: false, peers: 0, dirty: false, warned: {}, t: 0, waiting: 0, merged: 0 };
const wsMetaKey = () => 'podium-wsync:' + (WS.rec ? WS.rec.id : '');
function wsLoadMeta() { try { const o = JSON.parse(localStorage.getItem(wsMetaKey()) || 'null'); if (o && o.code === WS.rec.code) return o; } catch { } return { seq: 0, shadow: {} }; }
let wsMetaT;
// Offline-safe sync: WS.base holds each piece as it was when it last matched the team's copy. What you change with no
// internet waits here (on disk, and counted on the workspace button). Back online, a piece both you and a teammate
// changed is merged field by field against that base (mergeVal in app.js), so neither side's edits are thrown away;
// only the very same field changed on both sides keeps yours. The bases of pieces waiting to go up are kept with the
// sync notes, so a restart while offline still merges.
function wsWaiting() {
  const items = wsItems(), out = [];
  for (const [n, v] of items) if (WS.shadow[n] !== wsHash(JSON.stringify(v))) out.push(n);
  for (const n of Object.keys(WS.shadow)) if (!items.has(n)) out.push(n);
  return out;
}
function wsSaveMeta() {
  clearTimeout(wsMetaT);
  // only once the data it describes is on disk, so a crash can't skip changes
  wsMetaT = setTimeout(async () => {
    try {
      await settle();
      const wait = wsWaiting(), base = {}; let size = 0;
      for (const n of wait) if (WS.base[n] !== undefined && (size += WS.base[n].length) < 2e6) base[n] = WS.base[n];
      const was = WS.waiting; WS.waiting = wait.length; if (!was !== !WS.waiting || !WS.up) wsPaintBtn();
      const o = { code: WS.rec.code, seq: WS.room ? WS.room.seq : 0, shadow: WS.shadow, base };
      try { localStorage.setItem(wsMetaKey(), JSON.stringify(o)); } catch { o.base = {}; localStorage.setItem(wsMetaKey(), JSON.stringify(o)); } // too big for the browser: plain notes
    } catch { }
  }, 1200);
}
// The workspace as named pieces: one per item of a list of things with ids ("flows/abc"), one per anything else ("wsMeta").
function wsItems() {
  const out = new Map();
  for (const [p, v] of Object.entries(S)) {
    if (WS_LOCAL.has(p) || v === undefined || typeof v === 'function') continue;
    if (Array.isArray(v) && v.every(x => x && typeof x === 'object' && x.id != null)) { for (const x of v) out.set(p + '/' + x.id, x); }
    else out.set(p, v);
  }
  if (WS.rec && WS.rec.personal && S.settings) out.set('settings', wsSetShared(S.settings));
  return out;
}
// Signed in, your settings follow you to your other devices, except what only makes sense on this one (folders, paths).
const wsDeviceKey = k => /dir|folder|path/i.test(k) || ['account', 'lastAccount', 'cloudUrl'].includes(k);
const wsSetShared = st => { const o = {}; for (const [k, v] of Object.entries(st)) if (!wsDeviceKey(k)) o[k] = v; return o; };
const wsSplit = n => { const i = n.indexOf('/'); return i < 0 ? [n, null] : [n.slice(0, i), n.slice(i + 1)]; };
function wsGet(n) { if (n === 'settings') return WS.rec && WS.rec.personal ? wsSetShared(S.settings) : undefined; const [p, id] = wsSplit(n); if (id === null) return S[p]; return Array.isArray(S[p]) ? S[p].find(x => x && String(x.id) === id) : undefined; }
function wsSet(n, v) {
  if (n === 'settings') {
    if (!WS.rec || !WS.rec.personal || !v || typeof v !== 'object') return;
    const keep = {}; for (const [k, x] of Object.entries(S.settings)) if (wsDeviceKey(k)) keep[k] = x;
    for (const k of Object.keys(S.settings)) delete S.settings[k];
    Object.assign(S.settings, v, keep);
    try { applyTheme(); applyHl(); applyA11y(); } catch { }
    return;
  }
  const [p, id] = wsSplit(n);
  if (WS_LOCAL.has(p)) return;
  if (id === null) { if (v === undefined) { if (!(Array.isArray(S[p]) && S[p].every(x => x && x.id != null))) delete S[p]; } else S[p] = v; return; }
  const a = Array.isArray(S[p]) ? S[p] : (S[p] = []), i = a.findIndex(x => x && String(x.id) === id);
  if (v === undefined) { if (i > -1) a.splice(i, 1); return; }
  if (i < 0) { a.push(v); return; }
  // change the object in place: pages keep references to the round or doc they show
  const o = a[i];
  if (o && typeof o === 'object' && v && typeof v === 'object' && !Array.isArray(v)) { for (const k of Object.keys(o)) if (!(k in v)) delete o[k]; Object.assign(o, v); }
  else a[i] = v;
}
async function wsK(n) { return (await cSha(WS.keys.salt + ':' + n)).slice(0, 40); }
let wsPushing = false, wsAgain = false;
async function wsPush() {
  if (!WS.room || !WS.room.ready || !WS.room.rw) return;
  if (wsPushing) { wsAgain = true; return; }
  wsPushing = true;
  try {
    const items = wsItems(), gone = Object.keys(WS.shadow).filter(n => !items.has(n));
    // Lots of things gone at once looks like lost data here, not a choice: get the team's copy back instead.
    if (gone.length > 20 && gone.length > Object.keys(WS.shadow).length / 2) { toast('This workspace looked emptied on this computer, so Podium is getting the team’s copy back.', 6000); WS.shadow = {}; WS.room.seq = 0; wsSaveMeta(); WS.room.ws && WS.room.ws.close(); return; }
    for (const [n, v] of items) {
      const s = JSON.stringify(v), h = wsHash(s);
      if (WS.shadow[n] === h) continue;
      if (s.length > 5.5e6) { if (!WS.warned[n]) { WS.warned[n] = 1; toast(`Something in this workspace is too big to sync (over 5 MB): ${n.split('/')[0]}. Try removing big pictures.`, 7000); } continue; }
      const k = await wsK(n), prev = WS.shadow[n];
      WS.shadow[n] = h; WS.kn[k] = n;
      if (!WS.room.send({ t: 'put', k, v: await cEncrypt(WS.keys.key, { n, d: v, by: wsMyName(), at: Date.now() }) })) { if (prev === undefined) delete WS.shadow[n]; else WS.shadow[n] = prev; return; }
      WS.pend[k] = n; WS.base[n] = s;
    }
    for (const n of gone) {
      const k = await wsK(n), prev = WS.shadow[n];
      delete WS.shadow[n]; WS.kn[k] = n;
      if (!WS.room.send({ t: 'put', k, v: await cEncrypt(WS.keys.key, { n, x: 1, by: wsMyName(), at: Date.now() }) })) { WS.shadow[n] = prev; return; }
      WS.pend[k] = n; delete WS.base[n];
    }
    wsSaveMeta();
  } finally { wsPushing = false; if (wsAgain) { wsAgain = false; setTimeout(wsPush, 50); } }
}
const wsSoon = () => { if (!WS.room) return; clearTimeout(WS.t); WS.t = setTimeout(() => WS.room.ready ? wsPush() : wsSaveMeta(), 700); }; // offline: note what's waiting
async function wsOnPut(k, v, seq, catchup) {
  if (!v) return;
  let m; try { m = await cDecrypt(WS.keys.key, v); } catch { return; }
  const n = m && m.n; if (typeof n !== 'string' || !n) return;
  WS.kn[k] = n;
  const [p] = wsSplit(n); if (WS_LOCAL.has(p) && !(n === 'settings' && WS.rec.personal)) return;
  const cur = wsGet(n), curH = cur === undefined ? undefined : wsHash(JSON.stringify(cur));
  // Catching up after being away: what you changed here in the meantime wins (it goes up next). Except settings the
  // first time a device signs in: a new phone's defaults mustn't replace the settings you already have.
  const mineChanged = catchup && curH !== WS.shadow[n] && !(n === 'settings' && WS.shadow[n] === undefined);
  if (m.x) {
    if (cur === undefined) { delete WS.shadow[n]; delete WS.base[n]; return; }
    if (mineChanged) return;
    wsSet(n, undefined); delete WS.shadow[n]; delete WS.base[n]; WS.dirty = true; return;
  }
  const js = JSON.stringify(m.d), h = wsHash(js), base = WS.base[n];
  if (h === curH) { WS.shadow[n] = h; WS.base[n] = js; return; }
  // You changed this piece too (offline, or in the second before it went up): merge the two against the copy you
  // both started from. The merged piece then differs from the team's, so it goes up on the next push.
  if (cur !== undefined && WS.shadow[n] !== undefined && curH !== WS.shadow[n] && base !== undefined && typeof mergeVal === 'function') {
    let b; try { b = JSON.parse(base); } catch { }
    if (b !== undefined) { wsSet(n, mergeVal(cur, b, m.d)); WS.shadow[n] = h; WS.base[n] = js; WS.dirty = true; WS.merged++; if (!catchup && m.by && m.by !== wsMyName()) wsNote(m.by); return; }
  }
  if (mineChanged && cur !== undefined) return;
  wsSet(n, m.d); WS.shadow[n] = h; WS.base[n] = js; WS.dirty = true;
  if (n === 'wsMeta' && m.d && m.d.name && WS.rec.name !== m.d.name) { WS.rec.name = m.d.name; wsPaintBtn(); }
  if (!catchup && m.by && m.by !== wsMyName()) wsNote(m.by);
}
let wsNoteT, wsWho = new Set();
function wsNote(who) { wsWho.add(who); clearTimeout(wsNoteT); wsNoteT = setTimeout(() => { wsWho.clear(); wsPaintBtn(); }, 8000); wsPaintBtn(); }
let wsApplyT;
function wsApplied() {
  if (!WS.dirty) return;
  clearTimeout(wsApplyT);
  wsApplyT = setTimeout(() => {
    WS.dirty = false; save(); wsSaveMeta(); asgTell();
    // repaint, unless you're typing somewhere (it repaints after)
    const busy = document.activeElement?.closest('input,textarea,select,[contenteditable]');
    if (busy) { WS.dirty = true; return wsApplyLater(); }
    try { renderView(); } catch { }
  }, 120);
}
function wsApplyLater() { clearTimeout(wsApplyT); wsApplyT = setTimeout(() => { if (WS.dirty) wsApplied(); }, 1500); }
async function wsOpen(rec) {
  WS.rec = rec; if (!rec.personal) document.body.classList.add('inws');
  if (!cloudUrl()) return wsPaintBtn();
  WS.keys = await wsKeys(rec.code);
  const meta = wsLoadMeta(), items = wsItems();
  WS.shadow = meta.shadow || {};
  // the copy here was lost or reset: start over from the team's copy instead of telling the team to delete it all
  if (![...items.keys()].some(n => WS.shadow[n]) && Object.keys(WS.shadow).length) { WS.shadow = {}; meta.seq = 0; }
  // what still matches the team's copy is its own base; the pieces changed offline brought theirs along in the notes
  WS.base = {}; for (const [n, v] of items) { const s = JSON.stringify(v); if (WS.shadow[n] === wsHash(s)) WS.base[n] = s; }
  for (const [n, s] of Object.entries(meta.base || {})) if (WS.base[n] === undefined && typeof s === 'string') WS.base[n] = s;
  WS.waiting = wsWaiting().length;
  WS.room = new CloudRoom(WS.keys.room, WS.keys.auth, {
    put: async (k, v, s, catchup) => { await wsOnPut(k, v, s, catchup); if (!catchup) wsApplied(); },
    ready: async () => {
      for (const n of Object.values(WS.pend)) delete WS.shadow[n]; // sent but never confirmed: send again
      WS.pend = {};
      if (!S.wsMeta && !rec.personal) { S.wsMeta = { name: rec.name }; WS.dirty = true; }
      const had = WS.waiting;
      if (!rec.personal) wsListMe();
      wsApplied(); await wsPush();
      if (WS.merged) toast(`Back online: merged your changes with ${WS.merged} your ${rec.personal ? 'other devices' : 'team'} made meanwhile.`, 5000);
      else if (had) toast(`Back online: ${had} change${had === 1 ? '' : 's'} made offline went up.`, 4000);
      WS.merged = 0; WS.waiting = 0; wsPaintBtn();
    },
    ack: m => { delete WS.pend[m.k]; },
    up: on => { WS.up = on; wsPaintBtn(); },
    peers: m => { WS.peers = Math.max(0, (m.rw || 1) - 1); wsPaintBtn(); },
    err: m => { const n = WS.kn[m.k]; if (n) { delete WS.shadow[n]; delete WS.pend[m.k]; } toast(perr(m.error === 'full' ? 'SYNC-2' : 'SYNC-1'), 7000); },
  }, meta.seq || 0);
  wsPaintBtn();
}

/* ---------- the switcher under the logo ---------- */
function wsPaintBtn() {
  let b = $('#wsBtn');
  if (!b) {
    const foot = $('.nav .navfoot'); if (!foot) return;
    b = document.createElement('button'); b.id = 'wsBtn'; b.type = 'button'; b.className = 'wsbtn'; b.setAttribute('aria-haspopup', 'true');
    foot.prepend(b); b.addEventListener('click', e => { e.stopPropagation(); wsMenu(); }); // bottom of the sidebar, just above Settings
  }
  const r = WS.rec && !WS.rec.personal ? WS.rec : null, acct = S.settings && S.settings.account;
  const st = r || acct ? (!cloudUrl() ? 'off' : WS.up ? 'on' : 'wait') : '';
  const tip0 = acct ? `Your own Podium, synced to your devices as ${acct.email}. ${WS.up ? 'Synced.' : 'Connecting…'}` : 'Your own Podium. Switch to a team workspace or make one.'; !cloudUrl() ? 'off' : WS.up ? 'on' : 'wait';
  const off = navigator.onLine === false, wait = !WS.up && WS.waiting ? ` ${WS.waiting} change${WS.waiting === 1 ? '' : 's'} waiting to go up; they merge with your team’s when you’re back.` : '';
  const tip = (!r ? tip0 : !cloudUrl() ? 'Podium Cloud isn’t set up, so this workspace only changes on this computer.' : WS.up ? `Synced with your team${WS.peers ? ` · ${WS.peers} other${WS.peers === 1 ? '' : 's'} here now` : ''}` : off ? 'Offline. Keep working: changes are saved here.' : 'Connecting to Podium Cloud. Changes are saved here and go up when it connects.') + (st && !WS.up ? wait : '');
  b.title = tip;
  b.innerHTML = `<span class="wsav">${esc(((r ? r.name : 'Personal') || '?').trim().charAt(0).toUpperCase())}</span><span class="wsname">${esc(r ? r.name || 'Team' : 'Personal')}</span>${st ? `<i class="wsdot ${st}" aria-label="${esc(tip)}"></i>` : ''}${st && !WS.up && WS.waiting ? `<span class="wswait" title="${esc(tip)}">${WS.waiting}</span>` : ''}${wsWho.size ? `<span class="wswho">${esc([...wsWho].join(', '))}</span>` : ''}<span class="wscar">▾</span>`;
}
function wsMenu() {
  const old = $('#wsMenu'); if (old) return old.remove();
  const cur = wsCur(), m = document.createElement('div'); m.id = 'wsMenu'; m.className = 'wsmenu'; m.setAttribute('role', 'menu');
  const row = (id, name, sub) => `<button role="menuitem" data-wsgo="${esc(id)}" class="${id === cur || (!id && !wsInTeam()) ? 'on' : ''}"><span class="wsav">${esc((name || '?').charAt(0).toUpperCase())}</span><span><b>${esc(name)}</b><span class="lbl">${esc(sub)}</span></span></button>`;
  const acct = S.settings.account;
  m.innerHTML = `${acct ? `<div class="wsacct"><span class="lbl">Signed in as</span><b>${esc(acct.email || acct.name || 'Your account')}</b></div>` : `<button role="menuitem" data-wsa="signin" class="wssign">${GOOGLE_G}<span><b>Sign in or make an account</b><span class="lbl">Your Podium on every device</span></span></button><hr>`}<div class="lbl">Workspaces</div>${row('', 'Personal', acct ? 'Yours, on all your devices' : 'Just you, on this device')}${wsList().map(w => row(w.id, w.name || 'Team', 'Team workspace')).join('')}<hr>
    ${wsInTeam() ? `<button role="menuitem" data-wsa="squad">${ic('users')} Squad dashboard</button><button role="menuitem" data-wsa="manage">${ic('settings')} Invite and manage…</button><hr>` : ''}
    <button role="menuitem" data-wsa="new">${ic('plus')} New team workspace…</button><button role="menuitem" data-wsa="join">Join with an invite code…</button>${acct ? '<hr><button role="menuitem" data-wsa="signout">Sign out</button>' : ''}`;
  const b = $('#wsBtn'), r = b.getBoundingClientRect();
  document.body.append(m);
  const h = m.offsetHeight * uiZoom();
  placeFixed(m, r.left, r.bottom + 4 + h > innerHeight ? r.top - h - 4 : r.bottom + 4);
  setTimeout(() => m.querySelector('button')?.focus(), 0);
}
document.addEventListener('click', e => {
  const m = $('#wsMenu');
  const go2 = e.target.closest('[data-wsgo]'), a = e.target.closest('[data-wsa]')?.dataset.wsa;
  if (go2) { m && m.remove(); if (go2.dataset.wsgo !== (wsInTeam() ? wsCur() : '')) wsSwitch(go2.dataset.wsgo); return; }
  if (a) { m && m.remove(); if (a === 'new') return wsNewDlg(); if (a === 'join') return wsJoinDlg(); if (a === 'manage') return wsManage(); if (a === 'squad') return go('squad'); if (a === 'signin') return acctGate(); if (a === 'signout') return acctSignOut(); }
  if (m && !m.contains(e.target)) m.remove();
});
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#wsMenu')) { $('#wsMenu').remove(); $('#wsBtn')?.focus(); } });
const wsNoCloud = () => `<p class="note">Podium can’t reach Podium Cloud right now (or it isn’t set up yet), so a team workspace would only live on this computer until it can.</p>`;
function wsNewDlg() {
  openDrawer(`<h2>New team workspace</h2>
    <p class="note">A whole Podium for your team: flows, docs, notes, tournaments, RFDs and the rest. Everyone you invite has it, all the time, kept the same through Podium Cloud. It’s encrypted with the invite code before it leaves your computer.</p>
    ${cloudUrl() ? '' : wsNoCloud()}
    <label><span class="lbl">Name</span><input id="wsNewName" placeholder="Lincoln Debate" maxlength="60"></label>
    ${wsNameField()}
    <div><span class="lbl">Start with</span>
      <label class="chk"><input type="radio" name="wsStart" value="starter" checked>A starter set: a sample tournament, doc, flow, note and tasks to show the team around</label>
      <label class="chk"><input type="radio" name="wsStart" value="copy">A copy of my own Podium: my tournaments, docs, flows, notes and the rest</label>
      <label class="chk"><input type="radio" name="wsStart" value="empty">Nothing</label></div>
    <div class="actions"><button class="btn solid" id="wsNewGo">Make it</button></div>`, 'ws');
  setTimeout(() => $('#wsNewName')?.focus(), 50);
  $('#wsNewName').addEventListener('keydown', e => { if (e.key === 'Enter') $('#wsNewGo').click(); });
  $('#wsNewGo').onclick = () => {
    const name = ($('#wsNewName').value || '').trim() || 'Team';
    const rec = { id: [...cRand(9)].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''), name, code: wsNewCode(), made: Date.now() };
    wsNameSave(); wsList().push(rec); save(); closeDrawer();
    const start = ($('input[name=wsStart]:checked') || {}).value || 'empty';
    try { sessionStorage.setItem('podium-ws-new', start); } catch { }
    wsSwitch(rec.id);
  };
}
function wsJoinDlg() {
  openDrawer(`<h2>Join a team workspace</h2>
    <p class="note">Paste the invite code a teammate sent you (it starts with PODIUM-). The workspace comes down to this computer and stays in sync.</p>
    ${cloudUrl() ? '' : wsNoCloud()}
    <label><span class="lbl">Invite code</span><input id="wsJoinCode" placeholder="PODIUM-XXXXX-XXXXX-XXXXX-XXXXX" autocomplete="off" spellcheck="false"></label>
    ${wsNameField()}
    <div class="actions"><button class="btn solid" id="wsJoinGo">Join</button></div>`, 'ws');
  setTimeout(() => $('#wsJoinCode')?.focus(), 50);
  $('#wsJoinCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('#wsJoinGo').click(); });
  $('#wsJoinGo').onclick = () => {
    const code = wsNormCode($('#wsJoinCode').value);
    if (code.length !== 20) return toast('That doesn’t look like a whole invite code. It has 20 letters and numbers after PODIUM-.');
    const have = wsList().find(w => w.code === code); if (have) { closeDrawer(); return wsSwitch(have.id); }
    const rec = { id: [...cRand(9)].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''), name: 'Team', code, made: Date.now() };
    wsNameSave(); wsList().push(rec); save(); closeDrawer(); wsSwitch(rec.id);
  };
}
function wsManage() {
  const r = WS.rec; if (!r) return;
  openDrawer(`<h2>${esc(r.name || 'Team')}</h2>
    <p class="note">${!cloudUrl() ? 'Podium Cloud isn’t set up, so this workspace only changes on this computer.' : WS.up ? `Synced with Podium Cloud.${WS.peers ? ` ${WS.peers} teammate${WS.peers === 1 ? ' is' : 's are'} here now.` : ''}` : 'Connecting to Podium Cloud. What you change is saved here and goes up when it connects.'}</p>
    <label><span class="lbl">Name</span><input id="wsName" value="${esc(r.name || '')}" maxlength="60"></label>
    ${wsNameField()}
    <div class="lbl">Invite code</div>
    <p class="note">Send this to teammates and your coach. In Podium they pick the workspace menu under the logo, then <b>Join with an invite code</b>. Anyone with the code can see and change everything here, so share it only with your team.</p>
    <div class="wscode"><code id="wsCode">${esc(wsFmtCode(r.code))}</code><button class="btn" id="wsCopy">Copy</button></div>
    <div class="actions"><button class="btn" data-wsa="squad">Squad dashboard</button><button class="btn" id="wsCopyMine" title="Adds your tournaments, docs, flows, notes, RFDs and the rest; nothing here is replaced">Copy my own Podium here</button></div>
    <hr><p class="note">Leaving takes this workspace off this computer. It stays on Podium Cloud for everyone else, and you can join again with the code.</p>
    <div class="actions"><button class="btn danger" id="wsLeave">Leave this workspace</button></div>`, 'ws');
  $('#wsCopyMine').onclick = async () => { if (await pdAsk(`Copy your own Podium into ${r.name || 'this workspace'}?`, { body: 'Your teammates will see everything you copy. Nothing here gets replaced.', ok: 'Copy it' })) wsCopyMine(); };
  $('#wsCopy').onclick = () => navigator.clipboard.writeText(wsFmtCode(r.code)).then(() => toast('Invite code copied'), () => toast('Couldn’t copy. Select the code and copy it.'));
  $('#wsName').addEventListener('change', e => { const n = e.target.value.trim(); if (!n) return; r.name = n; S.wsMeta = Object.assign({}, S.wsMeta, { name: n }); save(); wsPaintBtn(); });
  $('#wsMe').addEventListener('change', () => { wsNameSave(); save(); wsListMe(); });
  $('#wsLeave').onclick = async () => {
    if (!await pdAsk(`Leave ${r.name || 'this workspace'}?`, { body: 'It comes off this computer. Your team keeps it.', ok: 'Leave', danger: true })) return;
    S.settings.workspaces = wsList().filter(w => w.id !== r.id); save();
    try { localStorage.removeItem(wsMetaKey()); } catch { }
    if (WS.room) WS.room.close();
    try { await settle(); await fetch('./api/state?ws=' + encodeURIComponent(r.id), { method: 'DELETE' }); } catch { }
    wsSwitch('');
  };
}

// Copy your own (personal) Podium into the open team workspace: every list is added to, item by item, never replaced.
// Settings, timers, drills and which doc is open stay yours (WS_LOCAL0).
async function wsCopyMine() {
  let mine; try { mine = await (await fetch('./api/state', { cache: 'no-store' })).json(); } catch { return toast('Couldn’t read your own Podium'); }
  let n = 0;
  for (const [k, v] of Object.entries(mine || {})) {
    if (WS_LOCAL0.has(k) || k === 'drill' || k === 'wsMeta' || !Array.isArray(v)) continue;
    const cur = Array.isArray(S[k]) ? S[k] : (S[k] = []), have = new Set(cur.map(x => x && x.id).filter(Boolean));
    for (const x of v) if (!(x && x.id && have.has(x.id))) { cur.push(x); n++; }
  }
  save(); go(ui.view);
  toast(n ? `Copied ${n} thing${n === 1 ? '' : 's'} from your own Podium` : 'Nothing new to copy');
}
// A new team workspace's starter set: made-up samples that show each page, all marked "(sample)" so they're easy to delete
function wsStarter() {
  const d = new Date(Date.now() + 21 * 86400000), td = today(), at = ymd(d), id = () => uid();
  const t = { id: id(), name: 'Sample Invitational (sample)', mode: '', date: at, end: ymd(new Date(d.getTime() + 86400000)), where: '', me: '', teams: [], rounds: [], bracket: { wins: {} } };
  (S.tourns = S.tourns || []).unshift(t);
  (S.cutDocs = Array.isArray(S.cutDocs) ? S.cutDocs : []).push({ id: id(), name: 'Team shell (sample)', created: Date.now(), updated: Date.now(),
    html: '<h1>1AC</h1><h2>Advantage 1: Water</h2><h4>Aquifers are running dry now.</h4><p><b>Rivera 26</b> [Maria Rivera, hydrologist, “Groundwater Outlook,” Sample Journal, 3/2026]</p><p>Across the plains, <u>aquifers <span class="hl">are being drained faster than they refill</span></u>, and <u><span class="hl">wells are going dry</span></u> in farm towns.</p>' +
      '<h3>AT: Tech solves</h3><h4 class="an">Tech can’t outpace the drawdown: our card says refill takes decades.</h4>' });
  if (typeof newSheet === 'function') (S.flows = S.flows || []).unshift({ id: id(), created: Date.now(), format: (S.settings || {}).flowFormat || 'hs', layout: 2, cur: 0, prep: {}, tournament: t.name, round: '1', opp: 'Sample Team', judge: '', date: td, side: 'A', sheets: [newSheet('Advantage 1', 'A'), newSheet('Topicality', 'N')] });
  (S.notes = S.notes || []).unshift({ id: id(), title: 'How we use this workspace (sample)', created: Date.now(), updated: Date.now(), html: '<h2>How we use this workspace</h2><ul><li>Docs: one shell per side, cards go under the right block.</li><li>Flows: start one from Tournaments so the round fills in.</li><li>RFDs: log every ballot the night of the tournament.</li></ul><p>Delete the samples once you’re set up.</p>' });
  for (const title of ['Add your team’s real tournaments (sample)', 'Invite your partner and coach with the invite code (sample)']) (S.tasks = S.tasks || []).push({ id: id(), title, date: td, time: '', dur: 30, cat: 'debate', notes: '', done: false, nodeId: '', created: Date.now(), dirty: true });
  save();
}
async function wsFirstOpen(start) {
  if (start === 'starter') { wsStarter(); toast('Added a starter set. Everything marked (sample) is safe to delete.'); }
  if (start === 'copy') await wsCopyMine();
  go(ui.view);
}

/* ---------- Your Podium account: Google or email + password, needed to use Podium ----------
   Signing in gives this device your account's sync code (kept in S.settings.account on this device only), and your
   personal workspace syncs with it exactly like a team one. Google: the browser signs in on Podium Cloud
   (cloud/worker.js, /auth/…) and this window asks until it's done. Email + password: one request to /auth/password.
   Forgot password: /auth/reset emails a code, then takes the code with a new password and signs in.
   A Google account with no password is asked to make one: signed in, through /auth/setpw; signed out, with the same
   emailed code.
   The account screen shows on every start until you're signed in; if Podium Cloud can't be reached it lets you
   carry on offline and asks again next time. */
// asks: every Google sign-in started in the last 20 minutes ({n, at}), kept in localStorage too, so it still finishes
// if the button was pressed twice or Podium loaded again (phones do that) while you were in the other tab.
const ACCT_ASKS = 'podium-google-asks', ACCT_MS = 20 * 60000;
let acctWait = null, acctAsks = [];
const acctAsksSet = a => { acctAsks = a; try { if (a.length) localStorage.setItem(ACCT_ASKS, JSON.stringify(a)); else localStorage.removeItem(ACCT_ASKS); } catch { } };
const GOOGLE_G = `<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path fill="#4285F4" stroke="none" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#34A853" stroke="none" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#FBBC05" stroke="none" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14z"/><path fill="#EA4335" stroke="none" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z"/></svg>`;
async function acctDone(r) {
  if (!r || !r.code) return false;
  clearInterval(acctWait); acctAsksSet([]);
  const last = S.settings.lastAccount;
  // someone else's data may still be here after they signed out: don't fold it into a new account without asking
  if (last && last !== r.email && !await pdAsk(`Add ${last}’s data to this account?`, { body: `This device still has Podium data from ${last}. Signing in as ${r.email} adds that data to ${r.email}’s Podium too.`, ok: 'Sign in and add it' })) return false;
  S.settings.account = { email: r.email || '', name: r.name || '', code: wsNormCode(r.code), at: Date.now() };
  S.settings.lastAccount = r.email || '';
  if (!(S.settings.userName || '').trim() && r.name) { S.settings.userName = String(r.name).split(/\s+/)[0].slice(0, 40); S.settings.nameAsked = true; }
  save();
  try { sessionStorage.setItem('pd-acct-new', '1'); } catch { }
  toast(`Signed in as ${r.email}. Syncing your Podium…`, 5000);
  $('#acctGate')?.remove();
  wsSwitch('');
  return true;
}
async function acctSignIn() {
  if (!cloudUrl()) await cloudFind();
  if (!cloudUrl()) return toast(perr(navigator.onLine === false ? 'NET-1' : 'NET-3'), 6000);
  const n = cHex(cRand(24)), w = window.open(`${cloudUrl()}/auth/start?n=${n}`, '_blank');
  // the desktop app opens the page in your own browser, so window.open answers null there even though it worked
  if (!w && !/Electron\//.test(navigator.userAgent)) return toast(perr('SIGN-5'), 7000);
  toast('Finish signing in with Google in the window that opened.', 8000);
  acctSay('Waiting for you to finish signing in with Google in your browser…', true);
  acctAsksSet([...acctAsks, { n, at: Date.now() }]); acctListen();
}
// a line on the sign-in screen, when it's up
const acctSay = (t, wait) => { const e = $('#acctGate .accterr'); if (e) { e.textContent = t; e.classList.toggle('wait', !!wait); } return !!e; };
function acctListen() {
  clearInterval(acctWait);
  let fails = 0;
  acctWait = setInterval(async () => {
    if (S.settings.account) { clearInterval(acctWait); return acctAsksSet([]); } // signed in some other way, or in another window
    const live = acctAsks.filter(a => Date.now() - a.at < ACCT_MS);
    if (live.length < acctAsks.length) acctAsksSet(live);
    if (!live.length) { clearInterval(acctWait); return toast(perr('SIGN-6'), 8000); }
    for (const a of live) {
      let r; try { const res = await fetch(`${cloudUrl()}/auth/poll?n=${a.n}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }); if (!res.ok) throw 0; r = await res.json(); fails = 0; }
      catch { if (++fails === 5) { const why = await cloudWhy(); if (!acctSay(why)) toast(why, 8000); } continue; } // keeps trying
      if (r && r.code && acctAsks.includes(a)) return acctDone(r); // not in the list any more: an earlier answer already signed in
    }
  }, 2000);
}
// Podium loaded again in the middle of a Google sign-in: keep asking
function acctResume() {
  if (S.settings.account || window.PX_GUEST) return;
  try { acctAsks = JSON.parse(localStorage.getItem(ACCT_ASKS) || '[]').filter(a => Date.now() - a.at < ACCT_MS); } catch { }
  if (acctAsks.length) acctListen();
}
// mode 'signup' | 'signin'. Answers the account, or { error }.
// What a new password needs; the same rules Podium Cloud holds it to (cloud/worker.js).
const COMMON_PW = /^(password\d{1,4}|passw0rd\d*|qwerty\d+|abc12345\d*|1q2w3e4r\w*|iloveyou\d+|welcome\d+|letmein\d+|debate\d+|podium\d+)[!.]*$/i;
function pwProblem(pw, email) {
  if (pw.length < 8 || pw.length > 200) return 'Passwords need at least 8 characters.';
  if (!/\p{L}/u.test(pw) || !/\d/.test(pw)) return 'Passwords need at least one letter and one number.';
  const name = String(email || '').split('@')[0].toLowerCase();
  if (name.length >= 4 && pw.toLowerCase().includes(name)) return 'Don’t put your email name in your password.';
  if (COMMON_PW.test(pw)) return 'That password is too easy to guess. Pick another.';
  return '';
}
const PW_HINT = '8+ characters, with a letter and a number';
const acctPassword = (mode, email, password, name) => acctPost('password', { mode, email, password, name });
async function acctPost(what, body) {
  if (!cloudUrl()) await cloudFind();
  if (!cloudUrl()) return { error: perr(navigator.onLine === false ? 'NET-1' : 'NET-3'), offline: true };
  try {
    const r = await fetch(`${cloudUrl()}/auth/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const j = await r.json(); if (r.ok) return j;
    return { error: cloudErr(j), err: j.err, offline: r.status >= 500 };
  } catch { return { error: await cloudWhy(), offline: true }; }
}
// Why a request to Podium Cloud failed. A plain request whose answer we can't read still tells "it answered, with an
// error" apart from "this network never got there".
async function cloudWhy() {
  if (navigator.onLine === false) return perr('NET-1');
  try { await fetch(cloudUrl() + '/', { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(8000) }); }
  catch { return perr('NET-2', cloudUrl().replace(/^https?:\/\//, '')); }
  return perr('CLOUD-2');
}
function acctGate(mode) {
  if ($('#acctGate')) return;
  mode = mode || (S.settings.lastAccount ? 'signin' : 'signup');
  const box = document.createElement('div');
  box.id = 'acctGate'; box.className = 'terms-gate acctgate'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'acctH');
  let offline = !cloudUrl(), typed = S.settings.lastAccount || '', sentTo = '', first = false; // sentTo: where the code went; first: making a first password
  const paint = () => {
    if (mode === 'newpw') return paintNew();
    if (mode === 'forgot') return paintForgot();
    const up = mode === 'signup';
    box.innerHTML = `<form class="terms-card acctcard" autocomplete="on" novalidate>
      <img src="${typeof logoUrl === 'function' ? logoUrl() : './icon.svg'}" alt="" width="56" height="56">
      <div class="lbl">Podium account</div>
      <h2 id="acctH">${up ? 'Make your Podium account' : 'Sign in to Podium'}</h2>
      <p class="note">${up ? 'Podium needs an account. It keeps your Podium the same on your computer, your phone and any other device you sign in on.' : 'Sign in to bring your Podium to this device. What’s already here is kept and added to your account.'}</p>
      <div class="seg acctseg" role="tablist"><button type="button" role="tab" data-am="signup" class="${up ? 'on' : ''}" aria-selected="${up}">Make an account</button><button type="button" role="tab" data-am="signin" class="${up ? '' : 'on'}" aria-selected="${!up}">Sign in</button></div>
      <button type="button" class="btn acctg" data-aa="google">${GOOGLE_G}<span>Continue with Google</span></button>
      <div class="acctor"><span>or with email</span></div>
      ${up ? '<label><span class="lbl">Name</span><input name="name" autocomplete="name" maxlength="80" placeholder="Your name"></label>' : ''}
      ${up ? mtFieldHTML() : ''}
      <label><span class="lbl">Email</span><input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com" value="${esc(up ? '' : typed)}"></label>
      <label><span class="lbl">Password</span><input name="password" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" required minlength="8" maxlength="200" placeholder="${up ? PW_HINT : ''}"></label>
      ${up ? '<label><span class="lbl">Password again</span><input name="password2" type="password" autocomplete="new-password" required maxlength="200"></label>' : ''}
      <div class="accterr" role="alert" aria-live="polite"></div>
      <div class="actions"><button class="btn solid" type="submit">${up ? 'Make my account' : 'Sign in'}</button></div>
      ${up ? '' : '<p class="note"><button type="button" class="link" data-am="forgot">Forgot your password?</button> · <button type="button" class="link" data-am="create">Signed up with Google? Create a password</button></p>'}
      ${offline ? '<p class="note acctoff">Podium can’t reach Podium Cloud right now. <button type="button" class="link" data-aa="retry">Try again</button> · <button type="button" class="link" data-aa="offline">Use Podium offline for now</button> (it asks again next time).</p>' : ''}
      <p class="note">By ${up ? 'making an account' : 'signing in'} you agree to the <a href="${window.PODIUM_WEB ? 'legal.html' : './legal.html'}#terms" target="_blank" rel="noopener">Terms of Service</a> and <a href="${window.PODIUM_WEB ? 'legal.html' : './legal.html'}#privacy" target="_blank" rel="noopener">Privacy Policy</a>.</p>
    </form>`;
    setTimeout(() => !box.contains(document.activeElement) && (box.querySelector(up ? '[name=name]' : S.settings.lastAccount ? '[name=password]' : '[name=email]') || box.querySelector('input'))?.focus(), 30);
  };
  const paintForgot = () => {
    box.innerHTML = `<form class="terms-card acctcard" autocomplete="on" novalidate>
      <img src="${typeof logoUrl === 'function' ? logoUrl() : './icon.svg'}" alt="" width="56" height="56">
      <div class="lbl">Podium account</div>
      <h2 id="acctH">${first ? 'Create a password' : sentTo ? 'Set a new password' : 'Reset your password'}</h2>
      <p class="note">${sentTo ? `We emailed a code to <b>${esc(sentTo)}</b>. It works for 30 minutes. If it isn’t there, check your spam folder.` : first ? 'You haven’t made a password yet. We’ll email you a code, then you pick one. Everything in your account stays.' : 'We’ll email you a code to set a new password. Everything in your account stays.'}</p>
      <label ${sentTo ? 'hidden' : ''}><span class="lbl">Email</span><input name="email" type="email" autocomplete="username" required maxlength="254" placeholder="you@example.com" value="${esc(sentTo || typed)}"></label>
      ${sentTo ? `<label><span class="lbl">Code from the email</span><input name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required maxlength="20" placeholder="ABCD-2345"></label>
      <label><span class="lbl">${first ? 'Password' : 'New password'}</span><input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200" placeholder="${PW_HINT}"></label>
      <label><span class="lbl">${first ? 'Password again' : 'New password again'}</span><input name="password2" type="password" autocomplete="new-password" required maxlength="200"></label>
      ${first ? '' : '<label class="acctfresh"><input name="fresh" type="checkbox"><span>Someone else made or used this account. Start it empty and cut off every other device.</span></label>'}` : ''}
      <div class="accterr" role="alert" aria-live="polite"></div>
      <div class="actions"><button class="btn solid" type="submit">${sentTo ? (first ? 'Create password and sign in' : 'Set password and sign in') : 'Email me a code'}</button></div>
      <p class="note">${sentTo ? '<button type="button" class="link" data-aa="recode">Get a new code</button> · ' : ''}<button type="button" class="link" data-am="signin">Back to sign in</button></p>
    </form>`;
    setTimeout(() => !box.contains(document.activeElement) && box.querySelector(sentTo ? '[name=code]' : '[name=email]')?.focus(), 30);
  };
  const paintNew = () => {
    box.innerHTML = `<form class="terms-card acctcard" autocomplete="on" novalidate>
      <img src="${typeof logoUrl === 'function' ? logoUrl() : './icon.svg'}" alt="" width="56" height="56">
      <div class="lbl">Podium account</div>
      <h2 id="acctH">Create a password</h2>
      <p class="note">Your account only signs in with Google. Make a password so you can also get in with your email.</p>
      <input name="email" type="email" autocomplete="username" value="${esc(S.settings.account.email)}" readonly aria-label="Email">
      <label><span class="lbl">Password</span><input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="200" placeholder="${PW_HINT}"></label>
      <label><span class="lbl">Password again</span><input name="password2" type="password" autocomplete="new-password" maxlength="200"></label>
      <div class="accterr" role="alert" aria-live="polite"></div>
      <div class="actions"><button class="btn solid" type="submit">Create password</button></div>
      <p class="note"><button type="button" class="link" data-aa="later">Not now</button></p>
    </form>`;
    setTimeout(() => !box.contains(document.activeElement) && box.querySelector('[name=password]')?.focus(), 30);
  };
  const newPw = async f => {
    const weak = pwProblem(f.password.value, S.settings.account.email);
    if (weak) return err(weak);
    if (f.password.value !== f.password2.value) return err('The two passwords don’t match.');
    const btn = $('[type=submit]', f); btn.disabled = true; err('Saving your password…');
    const r = await acctPost('setpw', { code: S.settings.account.code, password: f.password.value });
    btn.disabled = false;
    if (!r.has) return err(r.error || 'Something went wrong. Try again.');
    S.settings.account.pw = true; save(); box.remove(); toast('Password created. You can now sign in with your email too.', 6000);
  };
  // signed out, and the account has no password: email the code straight away
  const create = email => { typed = email; mode = 'forgot'; first = true; sentTo = ''; paint(); if (email) forgot(box.querySelector('form')); };
  const forgot = async f => {
    const btn = $('[type=submit]', f), email = f.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Type your email address.');
    let body = { email };
    if (sentTo) {
      if (!f.code.value.trim()) return err('Type the code from the email.');
      const weak = pwProblem(f.password.value, email);
      if (weak) return err(weak);
      if (f.password.value !== f.password2.value) return err('The two passwords don’t match.');
      body = { email, code: f.code.value, password: f.password.value, fresh: !!(f.fresh && f.fresh.checked) };
      if (body.fresh && !await pdAsk('Start this account empty?', { body: 'What was synced to it before can’t be brought back to it. What’s on this device is kept and added to your account. Devices signed in to it stop syncing with it.', ok: 'Start it empty' })) return;
    }
    btn.disabled = true; err(sentTo ? 'Setting your password…' : 'Sending the code…');
    const r = await acctPost('reset', body);
    btn.disabled = false; typed = email;
    if (r && r.code) { if (!await acctDone(r)) { mode = 'signin'; sentTo = ''; paint(); } return; } // the code is used up; the new password works
    if (r && r.sent) { sentTo = email; return paint(); }
    err((r && r.error) || 'Something went wrong. Try again.');
  };
  const err = t => { const e = $('.accterr', box); if (e) { e.textContent = t || ''; e.classList.remove('wait'); } };
  box.addEventListener('click', e => {
    const m = e.target.closest('[data-am]')?.dataset.am, a = e.target.closest('[data-aa]')?.dataset.aa;
    if (m && m !== mode) { if (box.querySelector('[name=email]').value) typed = box.querySelector('[name=email]').value.trim(); mode = m === 'create' ? 'forgot' : m; first = m === 'create'; sentTo = ''; paint(); }
    if (a === 'later') box.remove();
    if (a === 'recode') { typed = sentTo; sentTo = ''; paint(); }
    if (a === 'google') { mtKeep(box.querySelector('[name=team]')?.value); acctSignIn(); }
    if (a === 'retry') cloudFind().then(() => { offline = !cloudUrl(); paint(); if (offline) err('Still can’t reach Podium Cloud.'); });
    if (a === 'offline') { try { sessionStorage.setItem('pd-acct-later', '1'); } catch { } box.remove(); }
  });
  box.addEventListener('submit', async e => {
    e.preventDefault();
    if (mode === 'newpw') return newPw(e.target);
    if (mode === 'forgot') return forgot(e.target);
    const f = e.target, email = f.email.value.trim(), pw = f.password.value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Type your email address.');
    const weak = mode === 'signup' ? pwProblem(pw, email) : pw.length < 8 && 'Passwords need at least 8 characters.';
    if (weak) return err(weak);
    if (mode === 'signup' && pw !== f.password2.value) return err('The two passwords don’t match.');
    const btn = $('[type=submit]', f); btn.disabled = true; err(mode === 'signup' ? 'Making your account…' : 'Signing in…');
    const r = await acctPassword(mode, email, pw, mode === 'signup' ? f.name.value.trim() : '');
    btn.disabled = false;
    if (r && r.code) { mtKeep(f.team?.value); if (!await acctDone(r)) err(''); return; }
    if (r && (r.err === 'SIGN-13' || r.err === 'SIGN-4')) return create(email);
    if (r && r.offline && !offline) { offline = true; const em = email; paint(); box.querySelector('[name=email]').value = em; }
    err((r && r.error) || 'Something went wrong. Try again.');
  });
  box.addEventListener('keydown', e => { if (e.key === 'Escape') e.stopPropagation(); }, true);
  paint();
  document.body.appendChild(box);
  mtSuggest();
}
// The first-launch intro, look picker, beta notice and terms come first.
async function acctOverlays() {
  for (let i = 0; i < 2400 && ($('#boot') || $('#lookpick') || $('#betaH') || $('#termsH') || document.body.classList.contains('boothold')); i++) await new Promise(r => setTimeout(r, 250));
}
// Shown once nothing else is on screen.
async function acctGateSoon() {
  // shortcut: automated test browsers (navigator.webdriver) skip the account screen so the app's tests can run
  if (S.settings.account || navigator.webdriver || window.PX_GUEST) return; // practice round guests need no account
  try { if (sessionStorage.getItem('pd-acct-later') && !cloudUrl()) return; } catch { }
  await acctOverlays();
  if (!S.settings.account) acctGate();
}
// Signed in with Google and never made a password: ask for one, on every start until there is one.
async function acctAskPw() {
  const a = S.settings.account; if (!a || a.pw || window.PX_GUEST || !cloudUrl()) return;
  const r = await acctPost('setpw', { code: a.code });
  if (r.has) { a.pw = true; save(); } else if (r.has === false) { await acctOverlays(); acctGate('newpw'); }
}
async function acctSignOut() {
  const a = S.settings.account; if (!a) return;
  if (!await pdAsk(`Sign out of ${a.email || 'your account'}?`, { body: 'Your data stays on this device and in your account. Podium asks you to sign in again.', ok: 'Sign out' })) return;
  if (WS.rec && WS.rec.personal && WS.room) WS.room.close();
  try { localStorage.removeItem('podium-wsync:'); } catch { }
  S.settings.lastAccount = a.email || S.settings.lastAccount || '';
  delete S.settings.account; save(); wsSwitch('');
}

/* ---------- live links: a flow or a speech doc anyone can watch in a browser ---------- */
// S.live = [{ id, kind: 'flow'|'doc', ref, a (write secret), k (read key, goes in the link's # part), made }]
const LV = { rooms: {}, last: {}, keys: {} };
const liveList = () => (S.live = Array.isArray(S.live) ? S.live : []);
const liveFor = (kind, ref) => liveList().find(l => l.kind === kind && l.ref === ref);
async function liveRoomName(l) { return cRoomOf(l.a); }
async function liveLink(l) { return `${cloudUrl()}/v#${await liveRoomName(l)}.${l.k}`; }
function liveSnap(l) {
  if (l.kind === 'doc') {
    const d = (S.cutDocs || []).find(x => x.id === l.ref); if (!d) return null;
    if (typeof cx !== 'undefined' && cx.docId === d.id && typeof cxStore === 'function') { try { cxStore(); } catch { } }
    return { kind: 'doc', title: d.name || 'Speech doc', html: d.html || '' };
  }
  const f = (S.flows || []).find(x => x.id === l.ref); if (!f) return null;
  const F = fmt(f);
  return {
    kind: 'flow', title: flowTitle(f),
    sheets: f.sheets.map(sh0 => {
      const sh = normSheet(sh0), cols = visCols(f, sh);
      let rows = 0; for (const k of Object.keys(sh.cells)) if ((sh.cells[k] || '').trim()) rows = Math.max(rows, +k.split(':')[0] + 1);
      return { name: sh.name, cols: cols.map(c => [F.cols[c][0], F.cols[c][1]]), rows: [...Array(rows)].map((_, r) => cols.map(c => { const k = cellKey(r, c), t = sh.cells[k] || ''; return t ? (sh.ext[k] ? { t, x: 1 } : t) : ''; })) };
    }),
  };
}
async function livePublish(l, force) {
  const snap = liveSnap(l);
  const body = snap ? { ...snap, by: wsMyName(), at: Date.now() } : { stopped: 1 };
  const h = wsHash(JSON.stringify(snap));
  if (!force && LV.last[l.id] === h) return;
  let R = LV.rooms[l.id];
  if (!R) {
    const key = LV.keys[l.id] || (LV.keys[l.id] = await crypto.subtle.importKey('raw', cU8(l.k.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((l.k.length + 3) % 4)), 'AES-GCM', false, ['encrypt']));
    R = LV.rooms[l.id] = new CloudRoom(await liveRoomName(l), l.a, { ready: () => { LV.last[l.id] = ''; livePublish(l); }, up: () => livePaint(), peers: m => { l.watching = m.ro; livePaint(); } });
    R.key = key; return;
  }
  if (!R.ready) return;
  if (R.send({ t: 'put', k: 'live', v: await cEncrypt(R.key, body) })) LV.last[l.id] = h;
}
let liveT;
function liveSoon() { if (!liveList().length || !cloudUrl()) return; clearTimeout(liveT); liveT = setTimeout(() => liveList().forEach(l => livePublish(l)), 900); }
function liveOpen(kind, ref) {
  if (!ref) return toast(kind === 'doc' ? 'Open a doc first' : 'Open a round first');
  if (!cloudUrl()) return openDrawer(`<h2>Live link</h2>${wsNoCloud()}`, 'live');
  let l = liveFor(kind, ref);
  const paint = async () => {
    l = liveFor(kind, ref);
    const url = l ? await liveLink(l) : '';
    openDrawer(`<h2>Live link</h2>
      <p class="note">Judges, coaches and spectators open the link in any browser, on a phone or a laptop, with no app and no account. They see this ${kind === 'doc' ? 'doc' : 'flow'} as you change it, and can’t change anything. It’s encrypted: the key is in the link, so only people with the link can read it.</p>
      ${l ? `<div class="wscode"><code id="lvUrl">${esc(url)}</code><button class="btn" id="lvCopy">Copy link</button></div>
        <p class="note" id="lvWatch">${l.watching ? `${l.watching} watching now` : 'Nobody watching yet'}</p>
        <div class="actions"><button class="btn" id="lvOpen">Open it</button><button class="btn danger" id="lvStop">Stop sharing</button></div>`
        : `<div class="actions"><button class="btn solid" id="lvMake">Make a live link</button></div>`}`, 'live');
    $('#lvMake') && ($('#lvMake').onclick = () => { liveList().push({ id: uid(), kind, ref, a: cB64u(cRand(24)), k: cB64u(cRand(32)), made: Date.now() }); save(); livePublish(liveFor(kind, ref), true); paint(); });
    $('#lvCopy') && ($('#lvCopy').onclick = () => navigator.clipboard.writeText(url).then(() => toast('Link copied. Send it to the judge.'), () => toast('Couldn’t copy. Select the link and copy it.')));
    $('#lvOpen') && ($('#lvOpen').onclick = () => window.open(url, '_blank', 'noopener'));
    $('#lvStop') && ($('#lvStop').onclick = async () => {
      const lid = l.id, R = LV.rooms[lid];
      S.live = liveList().filter(x => x.id !== lid);
      if (R && R.ready) R.send({ t: 'put', k: 'live', v: await cEncrypt(R.key, { stopped: 1 }) });
      setTimeout(() => { R && R.close(); delete LV.rooms[lid]; }, 1500); save(); paint(); toast('Stopped sharing. The link now says so.');
    });
  };
  paint();
}
function livePaint() { const w = $('#lvWatch'); if (w && ui.drawer === 'live') { const l = liveList().find(x => LV.rooms[x.id] && x.watching != null); w.textContent = l && l.watching ? `${l.watching} watching now` : 'Nobody watching yet'; } }

/* ---------- squad dashboard (team workspaces): each member's prep at a glance ---------- */
// Each member's Podium sends a short summary of their own (personal) prep into every team workspace they're in:
// S.squad = [{ id, name, streak, best, goal, today, week, open, doneWeek, next, w, l, at }].
function sqStatus() {
  const wk = Date.now() - 7 * 864e5;
  let st = { cur: 0, best: 0 }, goal = 0, td = 0, week = 0;
  try { st = pkStreak(); goal = pkGoal(); td = pkSecs(today()); for (let i = 0; i < 7; i++) week += pkSecs(addDays(today(), -i)); } catch { }
  const tasks = (S.tasks || []).filter(t => t.cat === 'debate');
  let next = null;
  try {
    const up = tourns().filter(t => (t.end || t.date) >= today()).sort((a, b) => (a.date || '').localeCompare(b.date || ''))[0];
    if (up) { const nx = typeof tNext4Me === 'function' ? tNext4Me(up) : null; next = { name: up.name, date: up.date, round: nx && !nx.done ? nx.r.name : '', opp: nx && !nx.done ? nx.opp : '' }; }
  } catch { }
  const rf = S.rfds || [];
  return { id: wsMemberId(), name: wsMyName(), streak: st.cur, best: st.best, goal, today: td, week, open: tasks.filter(t => !t.done).length, doneWeek: tasks.filter(t => t.done && (t.doneAt || 0) > wk).length, next, w: rf.filter(r => r.result === 'W').length, l: rf.filter(r => r.result === 'L').length, at: Date.now() };
}
// From your personal workspace, about every 10 minutes when something changed: one short connection per team.
async function sqSend() {
  if (wsCur() && wsRec(wsCur())) return; // only your own data says how your prep is going
  if (!wsList().length || !cloudUrl()) return;
  const s = sqStatus(), h = wsHash(JSON.stringify({ ...s, at: 0 }));
  let sent = {}; try { sent = JSON.parse(localStorage.getItem('podium-squad-sent') || '{}'); } catch { }
  for (const w of wsList()) {
    if (sent[w.id] && sent[w.id].h === h && Date.now() - sent[w.id].at < 6 * 3600e3) continue;
    const keys = await wsKeys(w.code), n = 'squad/' + s.id, k = (await cSha(keys.salt + ':' + n)).slice(0, 40);
    await new Promise(done => {
      const R = new CloudRoom(keys.room, keys.auth, { ready: async () => { R.send({ t: 'put', k, v: await cEncrypt(keys.key, { n, d: s, by: s.name, at: s.at }) }); }, ack: () => { sent[w.id] = { h, at: Date.now() }; R.close(); done(); } }, 1e15);
      setTimeout(() => { R.close(); done(); }, 15000);
    });
  }
  try { localStorage.setItem('podium-squad-sent', JSON.stringify(sent)); } catch { }
}

/* ---------- files a teammate gave you (l.to on a file checklist, checklist.js) ---------- */
// While your own workspace is open, Podium looks into each team about every 10 minutes for files that are yours, so
// they show on your Home without opening the team. localStorage podium-asg = { <workspace id>: { seq, lists } }; seq
// is how far it has read, so each look only gets what changed since.
const asgRead = k => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } };
const asgIs = l => fcMine(l) && Array.isArray(l.parts);
function asgMine() {
  if (wsInTeam()) return [];
  const all = asgRead('podium-asg');
  return wsList().flatMap(w => ((all[w.id] || {}).lists || []).filter(l => asgIs(l) && !fcDone(l)).map(l => ({ w, l }))).sort((a, b) => fcSort(a.l, b.l));
}
async function asgPull() {
  if (wsInTeam() || !wsList().length || !cloudUrl()) return;
  const all = asgRead('podium-asg'), out = {};
  for (const w of wsList()) {
    let a = all[w.id] || { seq: 0, lists: [] };
    // you had the team open since: start from the copy on this computer
    const meta = asgRead('podium-wsync:' + w.id);
    if (meta.seq > a.seq) try { a = { seq: meta.seq, lists: ((await api('GET', './api/state?ws=' + encodeURIComponent(w.id))).fileLists || []).filter(asgIs) }; } catch { }
    out[w.id] = a;
    const keys = await wsKeys(w.code), got = new Map(a.lists.map(l => [l.id, l]));
    await new Promise(done => {
      const end = () => { clearTimeout(t); R.close(); done(); }, t = setTimeout(end, 60000);
      const R = new CloudRoom(keys.room, keys.auth, {
        put: async (k, v) => {
          let m; try { m = await cDecrypt(keys.key, v); } catch { return; }
          const [p, id] = wsSplit(String(m.n)); if (p !== 'fileLists') return;
          if (!m.x && m.d && asgIs(m.d)) got.set(id, m.d); else got.delete(id);
        },
        ready: () => { out[w.id] = { seq: R.seq, lists: [...got.values()] }; end(); },
      }, a.seq);
    });
  }
  try { localStorage.setItem('podium-asg', JSON.stringify(out)); } catch { }
  asgTell();
  if (ui.view === 'home' && !document.activeElement?.closest('input,textarea,select,[contenteditable]')) renderHome();
}
// Says once, on this device, that a teammate gave you a file.
function asgTell() {
  const seen = asgRead('podium-asg-seen'), now = Date.now(), me = S.settings.memberId;
  for (const l of wsInTeam() ? (S.fileLists || []).filter(l => asgIs(l) && !fcDone(l)) : asgMine().map(x => x.l)) {
    const k = l.id + '|' + l.toAt;
    if (seen[k] || !l.from || l.from.id === me || now - l.toAt > 14 * 864e5) continue;
    seen[k] = now;
    const title = `${l.from.name || 'A teammate'} gave you a file to cut`, body = l.name + (l.due ? `, due ${fmtDate(l.due)}` : '');
    toast(`${title}: ${body}`, 10000);
    if (typeof podNotify === 'function') podNotify(title, body, 'podium-asg-' + l.id, () => go(wsInTeam() ? 'tasks' : 'home'), '#home');
  }
  for (const [k, at] of Object.entries(seen)) if (now - at > 30 * 864e5) delete seen[k];
  try { localStorage.setItem('podium-asg-seen', JSON.stringify(seen)); } catch { }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-asgws]');
  if (b) { history.replaceState(null, '', '#tasks'); return wsSwitch(b.dataset.asgws); }
  if (e.target.closest('[data-sq="assign"]')) asgNew();
});
function asgNew() { go('tasks'); setTimeout(() => { $('#fcTo')?.scrollIntoView({ block: 'center' }); $('#fcTo')?.focus(); }, 60); }
VIEWS.push('squad');
function renderSquad() {
  let v = $('#v-squad');
  if (!wsInTeam()) { v.innerHTML = `<header class="vh"><div><div class="lbl">Team</div><h1>Squad dashboard</h1></div></header><div class="cobanner"><p><b>The squad dashboard is for team workspaces.</b> Make one for your team, or join yours with its invite code, from the workspace menu under the logo.</p><div class="actions"><button class="btn solid" data-wsa="new">New team workspace</button><button class="btn" data-wsa="join">Join with a code</button></div></div>`; return; }
  const me = wsMemberId(), ms = (S.squad || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0) || (a.name || '').localeCompare(b.name || ''));
  const min = s => Math.floor((s || 0) / 60), ago = t => typeof tAgo === 'function' ? tAgo(t) : new Date(t).toLocaleString();
  const ts = (S.tourns || []).filter(t => (t.end || t.date) >= today()).sort((a, b) => (a.date || '').localeCompare(b.date || '')).slice(0, 6);
  const tk = (S.tasks || []).filter(t => !t.done), tkd = (S.tasks || []).filter(t => t.done && (t.doneAt || 0) > Date.now() - 7 * 864e5);
  const as = (S.fileLists || []).filter(l => l.to || l.due), asOpen = as.filter(l => !fcDone(l)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')), late = asOpen.filter(fcLate).length;
  const fl = (S.flows || []).length, docs = (S.cutDocs || []).length;
  v.innerHTML = `<header class="vh"><div><div class="lbl">${esc(WS.rec.name || 'Team')}</div><h1>Squad dashboard</h1></div><div class="tools noprint"><button class="btn" data-wsa="manage">Invite</button><button class="btn" data-sq="print">Print</button></div></header>
    <div class="tnhead">
      <div class="tnstat"><b>${ms.length}</b><span>member${ms.length === 1 ? '' : 's'} reporting</span></div>
      <div class="tnstat"><b>${ms.filter(m => m.goal ? m.today >= m.goal * 60 : m.today >= 60).length}</b><span>met today’s drill goal</span></div>
      <div class="tnstat"><b>${min(ms.reduce((a, m) => a + (m.week || 0), 0))}</b><span>drill minutes this week</span></div>
      <div class="tnstat"><b>${tk.length}</b><span>open team tasks${tkd.length ? ` · ${tkd.length} done this week` : ''}</span></div>
      <div class="tnstat ${late ? 'fclateb' : ''}"><b>${late}</b><span>file${late === 1 ? '' : 's'} late · ${asOpen.length} assigned</span></div>
      <div class="tnstat"><b>${fl}</b><span>flows · ${docs} docs</span></div>
    </div>
    <div class="tngrid">
      <div class="tncardx wide"><div class="lbl">Assigned prep</div>${asOpen.length ? `<table class="tntab sqtab"><thead><tr><th>File</th><th>For</th><th>Due</th><th>Parts done</th></tr></thead><tbody>
        ${asOpen.map(l => `<tr><td><b>${esc(l.name)}</b></td><td>${l.to ? fcMine(l) ? 'You' : esc(l.to.name || 'A teammate') : '–'}</td><td>${fcDue(l) || '–'}</td><td>${(l.parts || []).filter(p => p.done).length} of ${(l.parts || []).length}</td></tr>`).join('')}</tbody></table>` : `<p class="note">${as.length ? 'Every assigned file is done.' : 'Give a teammate a file to cut and a due date, and it shows here, late ones first.'}</p>`}
        <div class="actions"><button class="btn" data-sq="assign">Assign a file</button></div></div>
      <div class="tncardx wide"><div class="lbl">Members</div>${ms.length ? `<table class="tntab sqtab"><thead><tr><th>Debater</th><th>Streak</th><th>Drills today</th><th>This week</th><th>Their tasks</th><th>Next round</th><th>Record</th><th>Updated</th></tr></thead><tbody>
        ${ms.map(m => `<tr${m.id === me ? ' class="sqme"' : ''}><td><b>${esc(m.name || 'Teammate')}</b>${m.id === me ? ' <span class="lbl">you</span>' : ''}</td>
          <td>${m.streak ? `<b>${m.streak}</b> day${m.streak === 1 ? '' : 's'}` : '–'}${m.best > m.streak ? ` <span class="lbl">best ${m.best}</span>` : ''}</td>
          <td><span class="sqbar"><i style="width:${Math.min(100, Math.round(100 * (m.today || 0) / Math.max(60, (m.goal || 1) * 60)))}%"></i></span> ${min(m.today)}${m.goal ? ` of ${m.goal}` : ''} min</td>
          <td>${min(m.week)} min</td><td>${m.open || 0} open${m.doneWeek ? ` · ${m.doneWeek} done` : ''}</td>
          <td>${m.next ? `${esc(m.next.name)}${m.next.round ? ` · ${esc(m.next.round)}${m.next.opp ? ' vs ' + esc(m.next.opp) : ''}` : ''} <span class="lbl">${esc(m.next.date || '')}</span>` : '–'}</td>
          <td>${m.w + m.l ? `${m.w}–${m.l}` : '–'}</td><td class="lbl">${esc(ago(m.at))}</td></tr>`).join('')}</tbody></table>`
        : `<p class="note">Nobody has reported yet. Each member’s Podium sends how their own prep is going (drill streak, tasks, next round) from their personal workspace every few minutes. Ask your team to open Podium once after joining.</p>`}
        <p class="note">From each member’s personal workspace: drill time on the Drills page, their debate tasks, their next round from Tournaments and their RFD record. Nothing else of theirs is shared.</p></div>
      <div class="tncardx"><div class="lbl">Coming up</div>${ts.length ? ts.map(t => `<div class="corec"><div><b>${esc(t.name)}</b><span class="lbl">${esc([t.date, t.end && t.end !== t.date ? '– ' + t.end : ''].filter(Boolean).join(' '))}</span></div></div>`).join('') : '<p class="note">Add the team’s tournaments on the Tournaments page in this workspace.</p>'}</div>
      <div class="tncardx"><div class="lbl">Open team tasks</div>${tk.length ? tk.slice(0, 10).map(t => `<div class="corec"><div><b>${esc(t.title || 'A task')}</b><span class="lbl">${esc([t.due, t.by].filter(Boolean).join(' · '))}</span></div></div>`).join('') + (tk.length > 10 ? `<p class="note">and ${tk.length - 10} more on Tasks.</p>` : '') : '<p class="note">No open tasks in this workspace.</p>'}</div>
    </div>`;
}
RENDERERS.squad = renderSquad;
document.addEventListener('click', e => { if (e.target.closest('[data-sq="print"]')) print(); });

/* ---------- hooks into the rest of the app ---------- */
// Back online: connect now instead of waiting out the retry timer.
window.addEventListener('online', () => { const R = WS.room; if (R && !R.ws && !R.closed) { R.tries = 0; clearTimeout(R.rt); R.open(); } wsPaintBtn(); });
window.addEventListener('offline', () => wsPaintBtn());
{ const save0 = save; save = function () { const r = save0.apply(this, arguments); wsSoon(); liveSoon(); return r; }; }
if (typeof cutCheckDo === 'function') { const cc0 = cutCheckDo; cutCheckDo = function (a) { if (a === 'live') return liveOpen('doc', typeof cx !== 'undefined' ? cx.docId : ''); return cc0.apply(this, arguments); }; }
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => {
  add('Go', 'Personal workspace', 'Switch to your own Podium', () => wsSwitch(''), '', 'workspace personal switch mine');
  for (const w of wsList()) add('Go', w.name || 'Team', 'Switch to this team workspace', () => wsSwitch(w.id), '', 'workspace team switch ' + (w.name || ''));
  if (S.settings.account) add('Do', 'Sign out', 'Sign this device out of your Podium account', acctSignOut, '', 'account sign out log out google');
  else add('Do', 'Sign in or make an account', 'Your Podium on your computer and phone', () => acctGate(), '', 'account sign in log in sign up register google password sync devices phone');
  add('Do', 'New team workspace', 'A whole Podium your team shares, synced through Podium Cloud', wsNewDlg, '', 'workspace team new create notion');
  add('Do', 'Join a team workspace', 'Paste an invite code', wsJoinDlg, '', 'workspace team join invite code');
  if (wsInTeam()) { add('Go', 'Squad dashboard', 'Every member’s drills, tasks and next round', () => go('squad'), '', 'squad coach dashboard team assigned prep late'); add('Do', 'Assign a file to a teammate', 'With a due date', asgNew, '', 'assign prep give file cut due homework'); add('Do', 'Invite to this workspace', 'Copy the invite code', wsManage, '', 'invite team code share'); }
  add('Do', 'Live link for this flow', 'Judges and spectators watch it in a browser', () => liveOpen('flow', typeof curFlow === 'function' && curFlow() ? curFlow().id : ''), '', 'live link share judge spectator flow watch');
  add('Do', 'Live link for this doc', 'Judges and spectators watch the speech doc in a browser', () => liveOpen('doc', S.cutDocId || ''), '', 'live link share judge spectator doc speech watch');
});
(async function wsBoot() {
  if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
  for (let i = 0; i < 400 && !(typeof BASE !== 'undefined' && BASE && S.settings); i++) await new Promise(r => setTimeout(r, 50));
  const sec = document.createElement('section'); sec.tabIndex = -1; sec.className = 'view'; sec.id = 'v-squad';
  ($('#v-coach') || $('.view:last-of-type')).after(sec);
  const id = wsCur();
  if (id && !wsRec(id)) return wsSwitch('');
  if (!cloudUrl()) await cloudFind(); else cloudFind(); // a workspace you left: back to your own
  acctResume(); acctGateSoon(); if (!navigator.webdriver) acctAskPw(); // test browsers call it themselves
  try { if (sessionStorage.getItem('pd-acct-new')) { sessionStorage.removeItem('pd-acct-new'); if (!S.settings.tourDone && typeof onboardNext === 'function') setTimeout(onboardNext, 900); } } catch { }
  if (id) await wsOpen(wsRec(id));
  else if (S.settings.account && S.settings.account.code) await wsOpen({ id: '', name: 'Personal', code: S.settings.account.code, personal: true });
  wsPaintBtn();
  if (ui.view === 'squad') renderSquad();
  if (id) { try { const st = sessionStorage.getItem('podium-ws-new'); if (st) { sessionStorage.removeItem('podium-ws-new'); await wsFirstOpen(st); setTimeout(wsManage, 400); } } catch { } }
  liveSoon();
  setTimeout(sqSend, 20000); setInterval(sqSend, 10 * 60 * 1000);
  setTimeout(asgPull, 3000); setInterval(asgPull, 10 * 60 * 1000);
})();
