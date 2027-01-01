/* ================= Share a round with your partner =================
   A share code links rounds across computers. Partners either flow the SAME round together, or each
   flow their OWN round and see (and can edit) each other's. Changes travel through a public relay
   (MQTT over a secure WebSocket), encrypted with a key made from the code, so the relay only ever
   sees scrambled bytes. Anyone with the code can read and edit the shared rounds. */
const SHARE_RELAY = 'wss://broker.hivemq.com:8884/mqtt';
const SHARE_ME = uid() + uid();                       // this window
const SH_CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const shareNorm = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
const shareFmt = c => c.slice(0, 5) + '-' + c.slice(5);
const shareRelay = () => (S.settings.shareRelay || '').trim() || (typeof cloudUrl === 'function' && cloudUrl()) || SHARE_RELAY;
function newShareCode() { const a = crypto.getRandomValues(new Uint8Array(10)); return [...a].map(x => SH_CODE_CH[x % SH_CODE_CH.length]).join(''); }
const shareName = () => (S.settings.shareName || '').trim() || 'Partner';

/* ---------- a small MQTT 3.1.1 client (QoS 0 only) ---------- */
const enc = new TextEncoder(), dec = new TextDecoder();
const mqStr = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function mqPacket(type, body) {
  const len = []; let n = body.length;
  do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; len.push(d); } while (n);
  const out = new Uint8Array(1 + len.length + body.length); out[0] = type; out.set(len, 1); out.set(body, 1 + len.length); return out;
}
class Mqtt {
  constructor(url, onMsg, onState) { this.url = url; this.onMsg = onMsg; this.onState = onState; this.subs = new Set(); this.buf = new Uint8Array(0); this.pid = 1; this.wait = 1000; this.up = false; this.open(); }
  open() {
    let ws; try { ws = new WebSocket(this.url, 'mqtt'); } catch { return this.retry(); }
    this.ws = ws; ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(mqPacket(0x10, new Uint8Array([...mqStr('MQTT'), 4, 2, 0, 60, ...mqStr('podium-' + SHARE_ME.slice(0, 16))])));
    ws.onmessage = e => this.read(new Uint8Array(e.data));
    ws.onclose = () => { this.up = false; clearInterval(this.ping); this.onState(false); if (!this.closed) this.retry(); };
    ws.onerror = () => { };
  }
  retry() { clearTimeout(this.rt); this.rt = setTimeout(() => this.open(), this.wait); this.wait = Math.min(this.wait * 2, 30000); }
  read(chunk) {
    const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
    for (;;) {
      let i = 1, len = 0, mul = 1, d;
      do { if (i >= this.buf.length) return; d = this.buf[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
      if (this.buf.length < i + len) return;
      const type = this.buf[0], body = this.buf.slice(i, i + len); this.buf = this.buf.slice(i + len);
      if (type >> 4 === 2) { // CONNACK
        if (body[1] !== 0) { this.ws.close(); continue; }
        this.up = true; this.wait = 1000; this.onState(true);
        for (const t of this.subs) this.sendSub(t);
        clearInterval(this.ping); this.ping = setInterval(() => this.ws.readyState === 1 && this.ws.send(new Uint8Array([0xC0, 0])), 30000);
      } else if (type >> 4 === 3) { // PUBLISH
        const tl = (body[0] << 8) | body[1], topic = dec.decode(body.slice(2, 2 + tl)), q = (type >> 1) & 3;
        this.onMsg(topic, body.slice(2 + tl + (q ? 2 : 0)));
      }
    }
  }
  sendSub(t) { const id = this.pid++ & 0xffff || 1; this.ws.send(mqPacket(0x82, new Uint8Array([id >> 8, id & 255, ...mqStr(t), 0]))); }
  subscribe(t) { if (this.subs.has(t)) return; this.subs.add(t); if (this.up) this.sendSub(t); }
  publish(t, payload) { if (!this.up) return false; const ts = mqStr(t), b = new Uint8Array(ts.length + payload.length); b.set(ts); b.set(payload, ts.length); this.ws.send(mqPacket(0x30, b)); return true; }
  close() { this.closed = true; clearTimeout(this.rt); clearInterval(this.ping); try { this.ws.close(); } catch { } }
}

// Podium Cloud as the relay (cloud/worker.js, client in workspaces.js): the same messages, one room per topic, passed on
// and never stored. Used whenever Podium Cloud is set up and you haven't entered your own MQTT server.
class CloudRelay {
  constructor(url, onMsg, onState) { this.url = url; this.onMsg = onMsg; this.onState = onState; this.rooms = {}; this.up = false; }
  async subscribe(t) {
    if (this.rooms[t] || this.closed) return;
    this.rooms[t] = 'opening';
    const auth = await cSha('podium-relay:' + t);
    this.rooms[t] = new CloudRoom(await cRoomOf(auth), auth, {
      say: v => this.onMsg(t, cU8(v)),
      up: on => { const was = this.up; this.up = Object.values(this.rooms).some(r => r.ready); if (on || was !== this.up) this.onState(this.up); },
    }, 1e15); // never anything stored to catch up on
  }
  publish(t, payload) { const r = this.rooms[t]; return !!(r && r.send && r.send({ t: 'say', v: cB64(payload) })); }
  close() { this.closed = true; for (const r of Object.values(this.rooms)) r.close && r.close(); }
}
const shareUseCloud = () => !(S.settings.shareRelay || '').trim() && typeof cloudUrl === 'function' && !!cloudUrl();

/* ---------- keys: topic and AES key both come from the code ---------- */
const shareKeys = {};
async function keyFor(code) {
  if (shareKeys[code]) return shareKeys[code];
  const raw = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('podium-share-v1'), iterations: 150000, hash: 'SHA-256' }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('podium-topic:' + code)));
  return (shareKeys[code] = { key, topic: 'podium/v1/' + [...h.slice(0, 16)].map(x => x.toString(16).padStart(2, '0')).join('') });
}

/* ---------- connection ---------- */
const SH = { mq: null, peers: {}, shadow: {}, parts: {}, codes: new Set(), byTopic: {}, up: false, pendingRender: false, cursors: {}, myCur: null };
const sharedFlows = code => flows().filter(f => f.share === code);
function shareCodes() { return new Set(flows().filter(f => f.share).map(f => f.share)); }
function shareConnect() {
  if (!SH.mq || SH.mq.url !== shareRelay()) {
    if (SH.mq) SH.mq.close();
    SH.mq = new (shareUseCloud() ? CloudRelay : Mqtt)(shareRelay(), onShareMsg, up => { SH.up = up; if (up) for (const c of SH.codes) shareSend(c, { t: 'hello' }); paintShare(); });
  }
}
async function shareWatch(code) {
  const { topic } = await keyFor(code);
  SH.byTopic[topic] = code; SH.codes.add(code);
  for (const f of sharedFlows(code)) if (!SH.shadow[f.id]) SH.shadow[f.id] = flatFlow(f);
  shareConnect(); SH.mq.subscribe(topic);
  if (SH.up) shareSend(code, { t: 'hello' });
}
async function shareSend(code, msg) {
  if (!SH.mq || !SH.up) return false;
  const k = await keyFor(code);
  const s = JSON.stringify({ ...msg, c: SHARE_ME, n: shareName() });
  const pieces = [];
  if (s.length > 40000) { const id = uid(); for (let i = 0, n = Math.ceil(s.length / 40000); i < n; i++) pieces.push(JSON.stringify({ t: 'part', id, i, n, s: s.slice(i * 40000, (i + 1) * 40000), c: SHARE_ME })); }
  else pieces.push(s);
  for (const p of pieces) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k.key, enc.encode(p)));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    SH.mq.publish(k.topic, out);
  }
  return true;
}
async function onShareMsg(topic, data) {
  const code = SH.byTopic[topic]; if (!code || data.length < 13) return;
  let m; try { const k = await keyFor(code); m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, k.key, data.slice(12)))); } catch { return; }
  if (!m || m.c === SHARE_ME) return;
  if (m.t === 'part') {
    const p = (SH.parts[m.id] = SH.parts[m.id] || []); p[m.i] = m.s;
    if (p.filter(x => x != null).length < m.n) return;
    delete SH.parts[m.id]; try { m = JSON.parse(p.join('')); } catch { return; }
  }
  SH.peers[code] = SH.peers[code] || {};
  const seenBefore = !!SH.peers[code][m.c];
  SH.peers[code][m.c] = { name: m.n || 'Partner', seen: Date.now() };
  if (code.startsWith('PR') && typeof practiceMsg === 'function' && practiceMsg(code, m)) return; // practice rooms: practice.js
  if (code.startsWith('team:')) { if (m.t === 'bye') delete SH.peers[code][m.c]; else teamMsg(m); return paintTeam(); } // team sync: team.js
  if (m.t === 'hello') { // someone joined: hand them the rounds under this code
    for (const f of sharedFlows(code)) shareSend(code, { t: 'flow', flow: f });
    SH.myCur = null; // and where you are, on the next tick
    if (!seenBefore && !code.startsWith('PR')) toast(`${m.n || 'Your partner'} joined the shared round`); // practice rooms say it themselves
  } else if (m.t === 'flow') receiveFlow(code, m.flow);
  else if (m.t === 'diff') receiveDiff(m);
  else if (m.t === 'cur') { (SH.cursors[code] = SH.cursors[code] || {})[m.c] = { name: m.n || 'Partner', fid: m.fid, sid: m.sid, k: m.k, edit: !!m.edit }; paintCursors(); }
  else if (m.t === 'bye') { delete SH.peers[code][m.c]; paintCursors(); }
  paintShare();
}
function receiveFlow(code, nf) {
  if (!nf || !nf.id || !Array.isArray(nf.sheets)) return;
  const have = flows().find(f => f.id === nf.id);
  if (have) { if (!have.share) have.share = code; }
  else {
    nf.share = code; nf.sheets.forEach(normSheet); delete nf.cur; delete nf.prep; nf.cur = 0; nf.prep = {};
    flows().push(nf); SH.shadow[nf.id] = flatFlow(nf); save();
    if (SH.joining && SH.joining.code === code) finishJoin(nf);
    else if (ui.view === 'flow' && !ui.fedit) renderFlow();
  }
}

/* ---------- diffs: a round flattened into paths ---------- */
const NO_SYNC = new Set(['id', 'sheets', 'share', 'cur', 'prep']);
const SHEET_MAPS = ['cells', 'marks', 'star', 'ext', 'head', 'ans'];
function flatFlow(f) {
  const o = {};
  for (const [k, v] of Object.entries(f)) if (!NO_SYNC.has(k) && v !== undefined) o['f:' + k] = v;
  o['o'] = f.sheets.map(s => s.id);
  for (const sh of f.sheets) {
    for (const [k, v] of Object.entries(sh)) if (k !== 'id' && !SHEET_MAPS.includes(k) && v !== undefined) o[`s:${sh.id}:${k}`] = v;
    for (const m of SHEET_MAPS) for (const [k, v] of Object.entries(sh[m] || {})) o[`s:${sh.id}:${m}:${k}`] = v;
  }
  // what you're typing right now goes out too
  const e = ui.fedit;
  if (e && curFlow() && curFlow().id === f.id) {
    const sh = editSheet(e) || curSheet(f), td = typeof tdAt === 'function' && tdAt(e.r, e.vc), ct = td && td.querySelector('.ct');
    if (ct) { const t = readCell(ct); if (t) o[`s:${sh.id}:cells:${e.k}`] = t; else delete o[`s:${sh.id}:cells:${e.k}`]; }
  }
  return o;
}
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
function diffFlat(a, b) {
  const set = {}, del = [];
  for (const [k, v] of Object.entries(b)) if (!(k in a) || !same(a[k], v)) set[k] = v;
  for (const k of Object.keys(a)) if (!(k in b)) del.push(k);
  return Object.keys(set).length || del.length ? { set, del } : null;
}
function applyFlat(f, set, del) {
  const sheet = id => { let sh = f.sheets.find(s => s.id === id); if (!sh) { sh = normSheet({ ...newSheet('', 'A'), id }); f.sheets.push(sh); } return sh; };
  let structural = false;
  const editing = ui.fedit && curFlow() && curFlow().id === f.id ? `s:${ui.fedit.sid || curSheet(f).id}:cells:${ui.fedit.k}` : null;
  for (const k of del) {
    const p = k.split(':');
    if (p[0] === 'f') delete f[p[1]];
    else if (p[0] === 's') { const sh = f.sheets.find(s => s.id === p[1]); if (!sh) continue; if (SHEET_MAPS.includes(p[2])) { if (k !== editing) delete sh[p[2]][p.slice(3).join(':')]; } else delete sh[p[2]]; }
  }
  for (const [k, v] of Object.entries(set)) {
    const p = k.split(':');
    if (p[0] === 'f') { f[p[1]] = v; structural = true; }
    else if (p[0] === 's') { const sh = sheet(p[1]); if (SHEET_MAPS.includes(p[2])) { if (k !== editing) sh[p[2]][p.slice(3).join(':')] = v; } else { sh[p[2]] = v; structural = true; } }
  }
  if ('o' in set) {
    const order = set.o || [];
    f.sheets = order.map(id => sheet(id));
    if (!f.sheets.length) f.sheets.push(newSheet('Advantage 1', 'A'));
    structural = true;
  }
  return structural;
}
function receiveDiff(m) {
  const f = flows().find(x => x.id === m.fid); if (!f || !f.share) return;
  const shadow = SH.shadow[f.id] || (SH.shadow[f.id] = flatFlow(f));
  for (const k of m.del || []) delete shadow[k];
  Object.assign(shadow, m.set || {});
  const structural = applyFlat(f, m.set || {}, m.del || []);
  save();
  if (ui.view === 'flow' && curFlow() && curFlow().id === f.id) {
    if (ui.fedit) SH.pendingRender = structural ? 'flow' : (SH.pendingRender || 'grid');
    else structural ? renderFlow() : rerenderGrid();
  }
}
// Send what changed every half second.
setInterval(() => {
  const codes = shareCodes();
  for (const c of codes) if (!SH.codes.has(c)) shareWatch(c);
  if (SH.up) for (const f of flows()) {
    if (!f.share || !SH.codes.has(f.share)) continue;
    const now = flatFlow(f), d = diffFlat(SH.shadow[f.id] || {}, now);
    if (d) { SH.shadow[f.id] = now; shareSend(f.share, { t: 'diff', fid: f.id, ...d }); }
  }
  if (SH.pendingRender && !ui.fedit && ui.view === 'flow') { const p = SH.pendingRender; SH.pendingRender = false; p === 'flow' ? renderFlow() : rerenderGrid(); }
  sendCursor(); paintCursors();
}, 500);

/* ---------- where your partner is: a colored box on their cell with their name ---------- */
// Only the cell you're on is sent (the sheet and the cell's row:column, never what's in it), and only to people
// with the round's code. Columns are the format's, so the same cell is the same box on both computers even if
// one of you hides a column.
const SH_COLORS = ['var(--c3)', 'var(--c2)', 'var(--c1)', 'var(--c4)', 'var(--c0)'];
const peerColor = id => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return SH_COLORS[h % SH_COLORS.length]; };
function myCursor() {
  const f = ui.view === 'flow' && !document.hidden && typeof curFlow === 'function' ? curFlow() : null;
  if (!f || !f.share) return null;
  const sh = curSheet(f), e = ui.fedit, s = fsel(), c = visCols(f, sh)[e ? e.vc : s.ac];
  return { code: f.share, fid: f.id, sid: sh.id, k: e ? e.k : c == null ? '' : cellKey(s.ar, c), edit: !!e };
}
function sendCursor() {
  if (!SH.up) return;
  const now = myCursor(), was = SH.myCur, sig = x => x ? [x.code, x.fid, x.sid, x.k, x.edit].join('|') : '';
  if (sig(now) === sig(was)) return;
  if (was && (!now || was.code !== now.code)) shareSend(was.code, { t: 'cur', fid: null }); // you left that round
  if (now) shareSend(now.code, { t: 'cur', fid: now.fid, sid: now.sid, k: now.k, edit: now.edit });
  SH.myCur = now;
}
function paintCursors() {
  const g = $('#v-flow .fgrid'), f = ui.view === 'flow' && typeof curFlow === 'function' ? curFlow() : null;
  const want = [];
  if (g && f && f.share) {
    const sh = curSheet(f), peers = SH.peers[f.share] || {}, cur = SH.cursors[f.share] || {};
    for (const [id, p] of Object.entries(cur)) {
      if (!peers[id] || p.fid !== f.id || !p.k) continue;
      const col = peerColor(id);
      if (p.sid !== sh.id) { want.push({ id, tab: p.sid, name: p.name, col }); continue; }
      const [r, c] = p.k.split(':').map(Number), vc = visCols(f, sh).indexOf(c);
      if (vc >= 0) want.push({ id, r, vc, name: p.name, col, edit: p.edit });
    }
  }
  // redraw only when something moved, or the grid was drawn again under the boxes
  const sig = JSON.stringify(want), have = $$('#v-flow .pcur, #v-flow .ptab').length;
  if (g && g.dataset.pcur === sig && have === want.length) return;
  $$('#v-flow .pcur, #v-flow .ptab').forEach(x => x.remove());
  $$('#v-flow td.fcell.peer').forEach(td => { td.classList.remove('peer'); td.style.removeProperty('--pc'); });
  if (!g) return;
  g.dataset.pcur = sig;
  for (const w of want) {
    const tag = document.createElement('span');
    tag.style.setProperty('--pc', w.col); tag.textContent = w.name + (w.edit ? ' ✎' : '');
    if (w.tab) { // they're on another sheet: a dot on that sheet's tab
      const t = $(`#v-flow [data-sheet="${w.tab}"]`); if (!t) continue;
      tag.className = 'ptab'; tag.title = w.name + ' is on this sheet'; tag.textContent = ''; t.appendChild(tag); continue;
    }
    const td = tdAt(w.r, w.vc); if (!td) continue;
    td.classList.add('peer'); td.style.setProperty('--pc', w.col);
    tag.className = 'pcur'; tag.setAttribute('aria-hidden', 'true'); td.appendChild(tag);
  }
}
// Tell partners you're still here; forget the ones gone quiet.
setInterval(() => {
  for (const c of SH.codes) shareSend(c, { t: 'here' });
  for (const c in SH.peers) for (const [id, p] of Object.entries(SH.peers[c])) if (Date.now() - p.seen > 75000) { delete SH.peers[c][id]; if (SH.cursors[c]) delete SH.cursors[c][id]; }
  paintShare();
}, 30000);
addEventListener('pagehide', () => { for (const c of SH.codes) shareSend(c, { t: 'bye' }); });

/* ---------- joining ---------- */
function finishJoin(first) {
  const j = SH.joining; SH.joining = null; clearTimeout(j.timer);
  let target = first;
  if (j.mode === 'own') {
    // your own round for the same debate, shared with your partner
    const mine = { id: uid(), created: Date.now(), format: first.format, layout: first.layout, cur: 0, prep: {},
      tournament: first.tournament || '', round: first.round || '', opp: first.opp || '', judge: first.judge || '', date: first.date || today(), side: first.side,
      owner: shareName(), share: j.code, sheets: [first.side === 'N' ? newSheet('Off-case 1', 'N') : newSheet('Advantage 1', 'A')] };
    flows().push(mine); SH.shadow[mine.id] = flatFlow(mine); save();
    shareSend(j.code, { t: 'flow', flow: mine });
    target = mine;
  }
  ui.flowId = target.id; ui.sheetId = target.sheets[0].id;
  closeDrawer(); go('flow'); renderFlow();
  toast(j.mode === 'own' ? 'Joined. This is your round; your partner’s is in the round list' : 'Joined. You’re flowing the same round');
}
async function joinShare(codeIn, mode) {
  const code = shareNorm(codeIn);
  if (code.length !== 10) return toast('A share code has 10 letters and numbers');
  const known = sharedFlows(code);
  if (known.length && mode === 'same') { ui.flowId = known[0].id; closeDrawer(); go('flow'); return renderFlow(); }
  SH.joining = { code, mode, timer: setTimeout(() => { if (SH.joining && SH.joining.code === code) { SH.joining = null; toast('No one is sharing with that code right now. Your partner needs Podium open with sharing on'); paintShare(); } }, 15000) };
  paintShare();
  await shareWatch(code);
}
function startShare(f) {
  if (!f.share) { f.share = newShareCode(); if (!f.owner) f.owner = shareName(); save(); }
  shareWatch(f.share); openShare();
}
function stopShare(f) {
  const code = f.share; delete f.share; delete SH.shadow[f.id]; save();
  if (code && !shareCodes().has(code)) { shareSend(code, { t: 'bye' }); SH.codes.delete(code); }
  openShare();
}

/* ---------- the Share drawer ---------- */
function shareStatus(code) {
  const peers = Object.values((SH.peers[code]) || {});
  if (!SH.up) return 'Connecting…';
  return peers.length ? 'With ' + [...new Set(peers.map(p => p.name))].join(', ') : 'Waiting for your partner';
}
function paintShare() {
  const b = $('[data-fa=share]'), f = curFlow();
  if (b && f) { b.classList.toggle('on', !!f.share); const s = $('.shstat', b); if (s) s.textContent = f.share ? (Object.keys(SH.peers[f.share] || {}).length ? ' · ' + Object.keys(SH.peers[f.share]).length : '') : ''; }
  const st = $('#shareStatus'); if (st && f && f.share) st.textContent = shareStatus(f.share);
  const jb = $('#shJoin'); if (jb) { jb.disabled = !!SH.joining; jb.textContent = SH.joining ? 'Looking for your partner…' : 'Join'; }
}
function openShare() {
  const f = curFlow(), st = S.settings;
  const mine = f && f.share ? `
    <div class="sharecode" aria-label="Share code">${esc(shareFmt(f.share))}</div>
    <p class="note" id="shareStatus" aria-live="polite">${esc(shareStatus(f.share))}</p>
    <div class="actions"><button class="btn solid" data-sh="copy">Copy code</button><button class="btn" data-sh="stop">Stop sharing this round</button></div>
    <label><span class="lbl">How you flow it</span>${seg('shsplit', [['together', 'Together: both edit every sheet'], ['split', 'Split: each flows their own sheets']], f.split ? 'split' : 'together')}</label>
    <p class="note">Split: a sheet belongs to whoever adds it, or claims it in the sheet’s menu (click its name). The other partner sees it but can’t change it.</p>
    <p class="note">Your partner enters this code under <b>Join a partner</b>. They can flow this same round with you, or flow their own round that you both see. Anyone with the code can read and edit it, so only give it to your partner.</p>`
    : f ? `<p class="note">Get a code for <b>${esc(flowTitle(f))}</b> and give it to your partner.</p>
    <div class="actions"><button class="btn solid" data-sh="start">Share this round</button></div>` : '<p class="note">Start a round first, or join your partner’s below.</p>';
  openDrawer(`<div class="lbl">Flow</div><h2>Share with your partner</h2>
    <label><span class="lbl">Your name (your partner sees it)</span><input id="shName" value="${esc(st.shareName || '')}" placeholder="Partner"></label>
    <div><div class="lbl h">This round</div>${mine}</div>
    <div><div class="lbl h">Join a partner</div>
      <label><span class="lbl">Their code</span><input id="shCode" placeholder="ABCDE-12345" autocomplete="off" spellcheck="false" style="text-transform:uppercase"></label>
      <label><span class="lbl">How</span>${seg('shmode', [['same', 'Same flow: we both edit one round'], ['own', 'My own round, shared with them']], st.shareMode === 'own' ? 'own' : 'same')}</label>
      <div class="actions"><button class="btn solid" id="shJoin" data-sh="join">Join</button></div></div>
    <details><summary class="lbl">Relay</summary><p class="note">Changes go through Podium Cloud (or a public relay when it isn’t set up), encrypted with the code before they leave this computer. To use your own MQTT server instead, enter its secure WebSocket address.</p>
      <label><span class="lbl">Relay address</span><input id="shRelay" value="${esc(st.shareRelay || '')}" placeholder="${SHARE_RELAY}"></label></details>`, 'share');
  $('#shName').addEventListener('change', e => { st.shareName = e.target.value.trim(); if (f && f.share && !f.owner) f.owner = shareName(); save(); });
  $('#shRelay').addEventListener('change', e => { st.shareRelay = e.target.value.trim(); save(); if (SH.codes.size) { shareConnect(); for (const c of [...SH.codes]) { SH.codes.delete(c); shareWatch(c); } } });
  $('[data-seg=shmode]', drawer).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.shareMode = b.dataset.v; save(); } });
  const sp = $('[data-seg=shsplit]', drawer);
  if (sp) sp.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !f) return; f.split = b.dataset.v === 'split'; if (!f.split) delete f.split; flowEdited(); renderFlow(); openShare(); });
  $('#shCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#shJoin').click(); } });
  drawer.onclick = e => {
    const a = e.target.closest('[data-sh]'); if (!a) return;
    const v = a.dataset.sh;
    if (v === 'start') startShare(f);
    if (v === 'stop') stopShare(f);
    if (v === 'copy') { navigator.clipboard.writeText(shareFmt(f.share)).then(() => toast('Code copied'), () => toast(shareFmt(f.share))); }
    if (v === 'join') joinShare($('#shCode').value, segVal($('[data-seg=shmode]', drawer)) || st.shareMode || 'same');
  };
  paintShare();
}
