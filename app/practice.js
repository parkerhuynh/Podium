/* ================= Practice rounds online =================
   Run a practice round with your partner, the other team or a coach, each on their own computer. One person starts a room
   and reads out its code (ABC-123); everyone else joins with it and picks a role (Aff, Neg, Judge or Watch).
   - The room's flow is a shared flow (share.js), so everyone flows the same round live.
   - One speech and prep timer for the whole room: whoever presses Start, everyone's clock runs.
   - A call with mic and camera, straight between the computers (WebRTC). Only the call's setup goes through the relay.
   - Record the round like Drills → Record: your mic plus everyone's call audio (and your camera when it's on), saved to
     your recordings folder with a mark at each speech, so it shows up in Drills → Record.
   - A ballot at the end: winner, speaker points and the RFD. It goes into RFDs for the debaters.
   Everything goes through the same encrypted relay as shared flows (Podium Cloud, or the public relay), with a key made
   from the room code. No account and no Claude. */
VIEWS.push('practice');
ICONS.practice = '<rect x="3" y="4" width="18" height="12" rx="1"/><circle cx="9" cy="9" r="2"/><circle cx="15" cy="9" r="2"/><path d="M6 14c.5-1.5 1.6-2.2 3-2.2s2.5.7 3 2.2M12 14c.5-1.5 1.6-2.2 3-2.2s2.5.7 3 2.2M8 20h8M12 16v4"/>';

const PX = { code: null, role: '', st: null, v: 0, people: {}, fid: null, local: null, cam: false, mute: false, pcs: {}, remote: {}, rec: null, told: {}, joinT: 0, last: null };
const PX_ROLES = [['A', 'Aff'], ['N', 'Neg'], ['J', 'Judge'], ['W', 'Watch']];
const PX_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
const pxRounds = () => (S.practice = Array.isArray(S.practice) ? S.practice : []);
const pxNew = () => [...crypto.getRandomValues(new Uint8Array(6))].map(x => SH_CODE_CH[x % SH_CODE_CH.length]).join('');
const pxFmtCode = c => c.slice(0, 3) + '-' + c.slice(3);
const pxShare = c => 'PR' + c; // the shared flow's code: its own space, apart from 10-letter flow share codes
const pxF = () => FLOW_FORMATS[(PX.st && PX.st.fmt) || 'hs'] || FLOW_FORMATS.hs;
const pxRoleName = r => { const SN = pxF().sides || ['Aff', 'Neg']; return r === 'A' ? SN[0] : r === 'N' ? SN[1] : r === 'J' ? 'Judge' : 'Watching'; };
const pxFlow = () => PX.fid ? flows().find(f => f.id === PX.fid) || null : null;
const pxRec = () => PX.code && PX.st ? pxRounds().find(r => r.code === PX.code && r.started === PX.st.started) || null : null;
const pxSpeech = i => pxF().speeches[i == null ? (PX.st ? PX.st.cur : 0) : i];
// who's here: you plus everyone the relay has heard from lately
function pxPeople() {
  const here = SH.peers[pxShare(PX.code)] || {}, out = [{ id: SHARE_ME, name: shareName(), role: PX.role, call: !!PX.local, me: true }];
  for (const [id, p] of Object.entries(PX.people)) if (here[id]) out.push({ id, ...p });
  return out;
}

/* ---------- the room's shared state: the speech, the clock and prep (last change wins) ---------- */
// tm: the running clock. left = ms left at time 'at' (each computer's clock: close enough for a speech timer).
function pxLeft(tm) { if (!tm) return (pxSpeech() || [0, 0])[1] * 60000; return Math.max(0, tm.run ? tm.left - (Date.now() - tm.at) : tm.left); }
const pxPrep = k => { const st = PX.st, tm = st.tm; if (tm && tm.k === k) return pxLeft(tm); return st.prep[k] ?? pxF().prep * 60000; };
function pxSet(fn) {
  if (!PX.st) return;
  fn(PX.st);
  PX.v = Math.max(PX.v + 1, Date.now());
  shareSend(pxShare(PX.code), { t: 'pxs', st: PX.st, v: PX.v });
  pxApply();
}
function pxStop(st) { // pause whatever runs, keeping prep used
  const tm = st.tm; if (!tm || !tm.run) return;
  tm.left = pxLeft(tm); tm.run = false;
  if (tm.k !== 'speech') st.prep[tm.k] = tm.left;
}
function pxAct(a) {
  const F = pxF();
  pxSet(st => {
    const tm = st.tm, now = Date.now();
    if (a === 'go') {
      if (st.cur >= F.speeches.length) return;
      if (tm && tm.k === 'speech') { if (tm.run) pxStop(st); else { tm.run = true; tm.at = now; } }
      else { pxStop(st); st.tm = { k: 'speech', run: true, left: F.speeches[st.cur][1] * 60000, at: now }; }
    } else if (a === 'A' || a === 'N') {
      if (tm && tm.k === a && tm.run) return pxStop(st);
      pxStop(st);
      const left = st.prep[a] ?? F.prep * 60000; if (left <= 0) return;
      st.tm = { k: a, run: true, left, at: now };
    } else if (a === 'reset') { pxStop(st); st.tm = null; }
    else { // a speech number: next, back or a chip
      const i = a === 'next' ? st.cur + 1 : a === 'back' ? st.cur - 1 : +a;
      pxStop(st); st.cur = Math.max(0, Math.min(F.speeches.length, i)); st.tm = null;
    }
  });
}
// After any change, ours or theirs: keep the flow on the same speech, the round's record, recording marks, the page.
function pxApply() {
  const st = PX.st; if (!st) return;
  const f = pxFlow();
  if (f && f.cur !== st.cur) { f.cur = st.cur; if (ui.view === 'flow' && curFlow() === f && !ui.fedit) renderFlow(); }
  if (PX.rec && PX.rec.sp !== st.cur) { PX.rec.sp = st.cur; const sp = pxSpeech(); PX.rec.marks.push({ t: Math.round((Date.now() - PX.rec.t0) / 100) / 10, note: sp ? sp[0] : 'Round over' }); }
  let r = pxRec();
  if (!r) { r = { id: uid(), code: PX.code, started: st.started, at: Date.now(), fmt: st.fmt, role: PX.role, fid: PX.fid, recs: [], people: [] }; pxRounds().unshift(r); }
  r.role = PX.role; r.fid = PX.fid || r.fid; r.people = [...new Set([...r.people, ...pxPeople().filter(p => !p.me).map(p => p.name)])].slice(0, 12);
  if (st.ballot && r.ballotId !== st.ballot.id) pxBallotSaved(r, st.ballot);
  save();
  if (ui.view === 'practice' && !(drawer.classList.contains('on') && ui.drawer === 'pxballot')) renderPractice();
}

/* ---------- messages from the room (share.js hands every message on a practice code to this) ---------- */
function practiceMsg(code, m) {
  if (!PX.code || code !== pxShare(PX.code)) return false;
  const known = !!PX.people[m.c];
  if (m.t === 'bye') { pxHangup(m.c); delete PX.people[m.c]; pxPaint(); return false; }
  if (m.t === 'hello') { if (PX.st) shareSend(code, { t: 'pxs', st: PX.st, v: PX.v }); pxMe(false); return false; }
  if (!known && m.t !== 'pxme' && m.t !== 'here') pxMe(true);
  if (m.t === 'pxme') {
    const was = PX.people[m.c];
    PX.people[m.c] = { name: m.n || 'Someone', role: m.role || 'W', call: !!m.call };
    if (!was) toast(`${m.n || 'Someone'} joined the practice round as ${pxRoleName(m.role).toLowerCase()}`);
    if (m.ask) pxMe(false);
    if (!m.call) pxHangup(m.c); else pxCallCheck();
    pxApply(); return true;
  }
  if (m.t === 'pxs') {
    if (!m.st || !(m.v > PX.v || (m.v === PX.v && m.c > SHARE_ME))) return true;
    const first = !PX.st; PX.st = m.st; PX.v = m.v;
    if (first) { clearTimeout(PX.joinT); pxFindFlow(); toast('You’re in the practice round'); }
    pxApply(); return true;
  }
  if (m.t === 'pxrtc') { if (m.to === SHARE_ME) pxSignal(m.c, m); return true; }
  return m.t.startsWith('px');
}
function pxMe(ask) { if (PX.code) shareSend(pxShare(PX.code), { t: 'pxme', role: PX.role, call: !!PX.local, ...(ask ? { ask: 1 } : {}) }); }
function pxFindFlow() { const f = flows().find(x => x.share === pxShare(PX.code)); if (f) PX.fid = f.id; return f; }

/* ---------- starting, joining and leaving ---------- */
const PX_KEEP = 'podium-practice';
function pxRemember() { try { if (PX.code) localStorage.setItem(PX_KEEP, JSON.stringify({ code: PX.code, role: PX.role, at: Date.now() })); else localStorage.removeItem(PX_KEEP); } catch { } }
async function pxStart(fmt, role) {
  const code = pxNew(), share = pxShare(code), SN = (FLOW_FORMATS[fmt] || FLOW_FORMATS.hs).sides || ['Aff', 'Neg'];
  // no side on the flow: it's shared, and each person's side comes from their role in the room
  const f = { id: uid(), created: Date.now(), format: fmt, layout: 2, cur: 0, prep: {}, tournament: 'Practice round', round: '', opp: '', judge: '', date: today(),
    owner: shareName(), share, sheets: [newSheet(POLICY.includes(fmt) ? 'Advantage 1' : SN[0] + ' case', 'A'), newSheet(POLICY.includes(fmt) ? 'Off-case 1' : SN[1] + ' case', 'N')] };
  flows().push(f); SH.shadow[f.id] = flatFlow(f);
  Object.assign(PX, { code, role, fid: f.id, st: { fmt, cur: 0, tm: null, prep: {}, ballot: null, started: Date.now() }, v: Date.now(), people: {}, told: {} });
  pxRemember(); save();
  await shareWatch(share);
  pxApply();
}
async function pxJoin(codeIn, role, quiet) {
  const code = shareNorm(codeIn).replace(/^PR/, '');
  if (code.length !== 6) return toast('A room code has 6 letters and numbers, like ABC-123');
  if (PX.code && PX.code !== code) await pxLeave(true);
  Object.assign(PX, { code, role, st: null, v: 0, people: {}, told: {} });
  pxFindFlow(); pxRemember();
  const share = pxShare(code);
  await shareWatch(share);
  // ask again every few seconds until the room answers; give up after 20 seconds
  const t0 = Date.now(), ask = () => { if (PX.code !== code || PX.st) return; if (Date.now() - t0 > 20000) { if (!quiet) toast('No one is in that room right now. Check the code, and that the person who started it still has Podium open', 9000); pxLeave(true); return; } shareSend(share, { t: 'hello' }); PX.joinT = setTimeout(ask, 3000); };
  PX.joinT = setTimeout(ask, 1500);
  if (ui.view === 'practice') renderPractice();
}
async function pxLeave(quiet) {
  const code = PX.code; if (!code) return;
  clearTimeout(PX.joinT);
  if (PX.rec) await pxRecStop();
  pxCallLeave(true);
  const share = pxShare(code), f = pxFlow();
  if (f) { delete f.share; delete SH.shadow[f.id]; }
  for (const x of flows()) if (x.share === share) delete x.share;
  shareSend(share, { t: 'bye' }); SH.codes.delete(share);
  Object.assign(PX, { code: null, role: '', st: null, v: 0, people: {}, fid: null });
  pxRemember(); save();
  $('#pxPill')?.remove();
  if (!quiet) toast('You left the practice round. It’s saved under Past practice rounds');
  if (ui.view === 'practice') renderPractice();
}

/* ---------- the call: mic and camera, straight between computers ---------- */
// Each pair connects once: the one whose window id sorts first makes the offer. The offer, the answer and the network
// addresses go through the encrypted relay; the sound and video then go directly. Without a relay server for media
// (TURN), a few school or office networks can't connect directly: the room says so, and everything else still works.
async function pxMedia(video) {
  const br = typeof recBridge === 'function' && recBridge();
  if (br) { try { const st = await br.ask(video ? ['microphone', 'camera'] : ['microphone']); if (st && st.platform === 'darwin' && (st.microphone === 'denied' || st.microphone === 'restricted')) throw Object.assign(new Error('macOS has the microphone turned off for Podium'), { name: 'NotAllowedError' }); } catch (e) { if (e.name === 'NotAllowedError') throw e; } }
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: video ? { width: { ideal: 640 }, height: { ideal: 360 } } : false });
}
async function pxCallJoin(video) {
  if (!navigator.mediaDevices || !window.RTCPeerConnection) return toast('This browser can’t make calls. Use the Podium app, Chrome or Edge');
  try { PX.local = await pxMedia(video); }
  catch (e) { return toast(typeof recErr === 'function' ? recErr(e, video).replace(/<[^>]+>/g, '') : 'Couldn’t start the microphone', 9000); }
  PX.cam = !!video; PX.mute = false;
  if (PX.rec) pxRecMix(PX.local);
  pxMe(false); pxCallCheck(); renderPractice();
}
function pxCallLeave(quiet) {
  for (const id of Object.keys(PX.pcs)) pxHangup(id);
  if (PX.local) PX.local.getTracks().forEach(t => t.stop());
  PX.local = null; PX.cam = false;
  if (!quiet) { pxMe(false); renderPractice(); }
}
function pxCallCheck() {
  if (!PX.local) return;
  for (const p of pxPeople()) if (!p.me && p.call && !PX.pcs[p.id] && SHARE_ME < p.id) pxPc(p.id, true);
}
function pxPc(id, offer) {
  const pc = new RTCPeerConnection({ iceServers: PX_ICE }), share = pxShare(PX.code);
  const entry = PX.pcs[id] = { pc, q: [], state: 'connecting' };
  if (PX.local) for (const t of PX.local.getTracks()) pc.addTrack(t, PX.local);
  pc.onicecandidate = e => { if (e.candidate) shareSend(share, { t: 'pxrtc', to: id, ice: e.candidate.toJSON() }); };
  pc.ontrack = e => { const s = e.streams[0]; if (!s || PX.remote[id] === s) return; PX.remote[id] = s; if (PX.rec) pxRecMix(s); pxTiles(); };
  pc.onconnectionstatechange = () => { entry.state = pc.connectionState; if (pc.connectionState === 'failed') toast('The call couldn’t reach ' + ((PX.people[id] || {}).name || 'someone') + ' directly (some school networks block it). The flow, timer and ballot still work', 9000); pxTiles(); };
  if (offer) pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => shareSend(share, { t: 'pxrtc', to: id, sdp: pc.localDescription.toJSON() })).catch(e => console.warn('call', e));
  return entry;
}
async function pxSignal(from, m) {
  try {
    if (m.sdp) {
      if (m.sdp.type === 'offer') { if (PX.pcs[from]) pxHangup(from); if (!PX.local) return; }
      const en = PX.pcs[from] || pxPc(from, false), pc = en.pc;
      await pc.setRemoteDescription(m.sdp);
      for (const c of en.q.splice(0)) await pc.addIceCandidate(c).catch(() => { });
      if (m.sdp.type === 'offer') { await pc.setLocalDescription(await pc.createAnswer()); shareSend(pxShare(PX.code), { t: 'pxrtc', to: from, sdp: pc.localDescription.toJSON() }); }
    } else if (m.ice) {
      const en = PX.pcs[from]; if (!en) return;
      if (en.pc.remoteDescription) await en.pc.addIceCandidate(m.ice).catch(() => { }); else en.q.push(m.ice);
    }
  } catch (e) { console.warn('call', e); }
}
function pxHangup(id) { const en = PX.pcs[id]; if (en) try { en.pc.close(); } catch { } delete PX.pcs[id]; delete PX.remote[id]; pxTiles(); }
function pxTiles() {
  const g = $('#pxTiles'); if (!g) return;
  const tiles = [];
  if (PX.local) tiles.push({ id: 'me', name: shareName() + ' (you)', s: PX.local, me: true });
  for (const p of pxPeople()) if (!p.me && p.call) tiles.push({ id: p.id, name: p.name, s: PX.remote[p.id], state: (PX.pcs[p.id] || {}).state });
  const sig = tiles.map(t => t.id + (t.s ? t.s.id : '') + (t.state || '')).join('|') + PX.cam;
  if (g.dataset.sig === sig) return; g.dataset.sig = sig;
  g.innerHTML = tiles.length ? tiles.map(t => `<figure class="pxtile ${t.me ? 'me' : ''}" data-tile="${esc(t.id)}"><video autoplay playsinline ${t.me ? 'muted' : ''}></video><figcaption>${esc(t.name)}${!t.me && !t.s ? ` · ${t.state === 'failed' ? 'couldn’t connect' : 'connecting…'}` : ''}</figcaption></figure>`).join('') : '<p class="note">No one is on the call yet. Join with your mic (and camera) to talk; or use Zoom or Discord and keep Podium for the flow, timer and ballot.</p>';
  for (const t of tiles) { const v = $(`[data-tile="${CSS.escape(t.id)}"] video`, g); if (v && t.s) { v.srcObject = t.s; v.play().catch(() => { }); } }
}

/* ---------- recording the round, like Drills → Record ---------- */
// Your mic and everyone's call audio mixed into one track (and your camera when it's on), saved a second at a time to your
// recordings folder like a Drills recording, with a mark at every speech. It's yours alone: nobody else gets the file.
function pxRecMix(stream) { const R = PX.rec; if (!R || !stream.getAudioTracks().length || R.mixed.has(stream.id)) return; R.mixed.add(stream.id); try { R.ctx.createMediaStreamSource(stream).connect(R.dest); } catch { } }
async function pxRecStart() {
  if (typeof REC !== 'undefined' && REC.mr && REC.mr.state === 'recording') return toast('Drills is recording already. Stop that first');
  if (!window.MediaRecorder) return toast('This browser can’t record');
  let own = null;
  if (!PX.local) { try { own = await pxMedia(false); } catch (e) { return toast('Couldn’t start the microphone: ' + (e.message || e.name), 9000); } }
  const A = window.AudioContext || window.webkitAudioContext, ctx = new A(), dest = ctx.createMediaStreamDestination();
  const vt = PX.local && PX.cam ? PX.local.getVideoTracks().filter(t => t.readyState === 'live') : [], video = vt.length > 0, t = recType(video);
  const R = PX.rec = { ctx, dest, own, mixed: new Set(), chunks: [], marks: [], t0: Date.now(), at: new Date(), sp: PX.st.cur, ext: t.ext, type: t.type, video };
  for (const s of [PX.local || own, ...Object.values(PX.remote)]) if (s) pxRecMix(s);
  const sp = pxSpeech(); R.marks.push({ t: 0, note: sp ? sp[0] : 'Round over' });
  let mr;
  try { mr = R.mr = new MediaRecorder(new MediaStream([...vt, ...dest.stream.getAudioTracks()]), { ...(t.type ? { mimeType: t.type } : {}), ...(video ? { videoBitsPerSecond: 1e6 } : {}), audioBitsPerSecond: 96000 }); }
  catch (e) { PX.rec = null; ctx.close(); own && own.getTracks().forEach(x => x.stop()); return toast('Couldn’t start recording: ' + e.message); }
  // each second goes to disk as it's recorded (as Drills does), so a long round never sits in memory only
  const live = R.live = { id: [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join(''), q: Promise.resolve(), ok: !window.PODIUM_WEB, sent: 0 };
  mr.ondataavailable = e => {
    if (!e.data || !e.data.size) return; R.chunks.push(e.data);
    if (!live.ok) return; const part = e.data;
    live.q = live.q.then(async () => {
      if (!live.ok) return;
      try { const r = await fetch(`./api/rec/part?id=${live.id}&ext=${R.ext}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: part, signal: AbortSignal.timeout(20000) }); const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || r.status); live.sent += part.size; }
      catch { live.ok = false; }
    });
  };
  R.done = new Promise(ok => { mr.onstop = ok; });
  mr.start(1000);
  if (typeof recSfx === 'function') recSfx('go');
  toast('Recording this round on this computer'); renderPractice();
}
async function pxRecStop() {
  const R = PX.rec; if (!R) return; PX.rec = null;
  try { R.mr.stop(); } catch { }
  await Promise.race([R.done, new Promise(ok => setTimeout(ok, 4000))]);
  if (typeof recSfx === 'function') recSfx('stop');
  if (R.own) R.own.getTracks().forEach(x => x.stop());
  try { R.ctx.close(); } catch { }
  renderPractice();
  const blob = new Blob(R.chunks, { type: R.mr.mimeType || R.type || 'audio/webm' }), at = R.at, pad = n => String(n).padStart(2, '0'), h = at.getHours() % 12 || 12;
  const name = `Practice round ${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} at ${h}.${pad(at.getMinutes())}.${pad(at.getSeconds())} ${at.getHours() < 12 ? 'AM' : 'PM'}.${R.ext}`;
  let r = null;
  await Promise.race([R.live.q, new Promise(ok => setTimeout(() => { R.live.ok = false; ok(); }, 25000))]);
  if (R.live.ok && R.live.sent === blob.size) r = await api('POST', './api/rec/finish', { id: R.live.id, ext: R.ext, name }).catch(e => ({ error: e.message }));
  if (!r || r.error) {
    try { const res = await fetch('./api/rec/save?name=' + encodeURIComponent(name), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob, signal: AbortSignal.timeout(120000) }); r = await res.json(); }
    catch (e) { r = { error: e.message }; }
  }
  if (!r || r.error) { // don't lose it
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    return toast('Couldn’t save to your recordings folder (' + ((r && r.error) || 'unknown error') + '), so it was downloaded instead', 10000);
  }
  const fid = R.fid || PX.fid, meta = recMeta();
  meta[r.name] = { sp: 'Practice round', ...(fid ? { for: 'f:' + fid } : {}), marks: R.marks, dur: Math.round((Date.now() - R.t0) / 100) / 10 };
  const rec = pxRec() || pxRounds()[0]; if (rec) (rec.recs = rec.recs || []).push(r.name);
  if (typeof REC !== 'undefined') REC.list = null;
  save(); toast('Saved the recording: ' + recBase(r.name) + '. It’s in Drills → Record', 8000);
  if (ui.view === 'practice') renderPractice();
}
function pxOpenRec(name) { if (typeof REC !== 'undefined') { REC.sel = name; REC.list = null; } DR.tab = 'rec'; go('drills'); }

/* ---------- the ballot ---------- */
function pxBallotForm() {
  const SN = pxF().sides || ['Aff', 'Neg'], ppl = pxPeople().filter(p => p.role === 'A' || p.role === 'N'), b = PX.st.ballot || {};
  const pts = (b.pts || []).reduce((o, x) => (o[x.name] = x.pts, o), {});
  openDrawer(`<div class="lbl">Practice round</div><h2>Ballot</h2>
    <form id="pxBallot">
      <label><span class="lbl">Winner</span>${seg('pxwin', [['A', SN[0]], ['N', SN[1]]], b.win || '')}</label>
      <div><div class="lbl h">Speaker points</div>${ppl.length ? ppl.map(p => `<label class="pxpts"><span>${esc(p.name)} <span class="lbl">${esc(pxRoleName(p.role))}</span></span><input type="number" min="20" max="30" step="0.1" data-pts="${esc(p.name)}" data-side="${p.role}" value="${esc(pts[p.name] ?? '')}" placeholder="28.5"></label>`).join('') : '<p class="note">No debaters in the room yet.</p>'}</div>
      <label><span class="lbl">Reason for decision</span><textarea name="rfd" rows="8" placeholder="Why this side won, and what each debater should work on">${esc(b.rfd || '')}</textarea></label>
      <div class="actions"><button class="btn solid">Send the ballot to the room</button></div>
      <p class="note">Everyone in the room sees it, and it’s saved to RFDs for the debaters (with the round’s recap).</p>
    </form>`, 'pxballot');
  $('#pxBallot').onsubmit = e => {
    e.preventDefault();
    const win = segVal($('[data-seg=pxwin]', drawer)); if (!win) return toast('Pick the winner');
    const ballot = { id: uid(), by: shareName(), byRole: PX.role, at: Date.now(), win, rfd: e.target.rfd.value.trim().slice(0, 8000),
      pts: $$('[data-pts]', drawer).filter(i => i.value).map(i => ({ name: i.dataset.pts, side: i.dataset.side, pts: Math.max(20, Math.min(30, +i.value)) })) };
    closeDrawer();
    pxSet(st => { pxStop(st); st.ballot = ballot; });
  };
}
// a ballot arrived (or we sent it): debaters get it on RFDs, together with the flow's recap
function pxBallotSaved(r, b) {
  r.ballotId = b.id; r.ballot = b;
  if (PX.role !== 'A' && PX.role !== 'N') return;
  const f = pxFlow(), SN = pxF().sides || ['Aff', 'Neg'];
  let x = f && typeof rcAutoSave === 'function' ? rcAutoSave(f) : null;
  if (!x) { x = { id: uid(), created: Date.now(), date: today(), result: '', rfd: '' }; rfds().unshift(x); }
  const opp = pxPeople().filter(p => (p.role === 'A' || p.role === 'N') && p.role !== PX.role).map(p => p.name);
  Object.assign(x, { tourn: x.tourn || 'Practice round', round: x.round || 'Practice', side: PX.role === 'A' ? 'aff' : 'neg', result: b.win === PX.role ? 'W' : 'L', judge: b.by || x.judge || '',
    opp: x.opp || opp.join(' & '), rfd: [b.rfd, b.pts.length ? 'Speaker points: ' + b.pts.map(p => `${p.name} ${p.pts}`).join(', ') : ''].filter(Boolean).join('\n\n'), practice: r.code });
  toast(`Ballot: ${b.win === 'A' ? SN[0] : SN[1]} wins. Saved to RFDs`, 6000);
}

/* ---------- the page ---------- */
const pxMMSS = ms => mmss(ms / 1000);
function pxLobbyHTML() {
  const st = S.settings, fmt = st.pxFmt || st.flowFormat || 'hs', role = st.pxRole || 'A', past = pxRounds().slice(0, 30);
  return `<div class="pxlobby">
    <section class="dyp"><div class="hph"><b>Start a practice round</b></div>
      <label><span class="lbl">Your name (the room sees it)</span><input id="pxName" value="${esc(st.shareName || '')}" placeholder="Your name" autocomplete="off"></label>
      <label><span class="lbl">Event</span><select id="pxFmt">${Object.entries(FLOW_FORMATS).map(([k, F]) => `<option value="${k}" ${k === fmt ? 'selected' : ''}>${esc(F.name)}</option>`).join('')}</select></label>
      <label><span class="lbl">You are</span>${seg('pxrole', PX_ROLES, role)}</label>
      <div class="actions"><button class="btn solid" data-px="start">Start a room</button></div>
      <p class="note">You get a room code to give the others. The room has one shared flow, one speech and prep timer for everyone, a call with mic and camera, recording, and a ballot at the end.</p></section>
    <section class="dyp"><div class="hph"><b>Join with a room code</b></div>
      <label><span class="lbl">Room code</span><input id="pxCode" placeholder="ABC-123" autocomplete="off" spellcheck="false" maxlength="9" class="pxcodein"></label>
      <label><span class="lbl">You are</span>${seg('pxrole2', PX_ROLES, role)}</label>
      <div class="actions"><button class="btn solid" data-px="join">Join</button></div>
      <p class="note">Ask whoever started the round for the code. Partners can both pick Aff (or Neg): a side can have two debaters.</p></section>
    <section class="dyp pxpast"><div class="hph"><b>Past practice rounds</b><span class="lbl">${past.length || ''}</span></div>
      ${past.length ? past.map(r => { const F = FLOW_FORMATS[r.fmt] || FLOW_FORMATS.hs, SN = F.sides || ['Aff', 'Neg'], b = r.ballot; return `<article class="pxrow">
        <div><b>${esc(new Date(r.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</b> <span class="lbl">${esc(F.name.split(' (')[0])} · ${esc(r.role === 'A' ? SN[0] : r.role === 'N' ? SN[1] : r.role === 'J' ? 'Judge' : 'Watching')}${r.people && r.people.length ? ' · with ' + esc(r.people.join(', ')) : ''}</span></div>
        ${b ? `<div class="pxres ${r.role === 'A' || r.role === 'N' ? (b.win === r.role ? 'w' : 'l') : ''}">${esc(b.win === 'A' ? SN[0] : SN[1])} won${b.by ? ' · ballot from ' + esc(b.by) : ''}</div>${b.rfd ? `<p class="pxrfd">${esc(b.rfd.slice(0, 280))}${b.rfd.length > 280 ? '…' : ''}</p>` : ''}` : '<div class="lbl">No ballot</div>'}
        <div class="actions">${r.fid && flows().some(f => f.id === r.fid) ? `<button class="btn" data-pxflow="${esc(r.fid)}">Flow</button>` : ''}${(r.recs || []).map((n, i) => `<button class="btn" data-pxrec="${esc(n)}">▶ Recording${r.recs.length > 1 ? ' ' + (i + 1) : ''}</button>`).join('')}<button class="link" data-pxdel="${esc(r.id)}">Remove</button></div></article>`; }).join('') : '<p class="note">Rounds you practice here are listed with their ballot, flow and recordings.</p>'}</section>
  </div>
  <p class="note pxprivacy">Everything goes through Podium’s encrypted relay with a key made from the room code, so only people with the code can see the round. Calls go straight between computers. Recordings stay on your computer. No account, no Claude.</p>`;
}
function pxRoomHTML() {
  const st = PX.st, code = PX.code;
  if (!st) return `<section class="dyp pxwait"><div class="pxcode">${esc(pxFmtCode(code))}</div><p>Looking for the room…</p><div class="actions"><button class="btn" data-px="leave">Cancel</button></div></section>`;
  const F = pxF(), SN = F.sides || ['Aff', 'Neg'], tm = st.tm, over = st.cur >= F.speeches.length, sp = pxSpeech();
  const ppl = pxPeople(), prep = tm && tm.k !== 'speech', b = st.ballot, f = pxFlow();
  const canBallot = PX.role === 'J' || PX.role === 'W' || !ppl.some(p => p.role === 'J');
  return `<div class="pxroom">
    <div class="pxcol">
      <section class="dyp pxtimer"><div class="hph"><b>${prep ? esc(SN[tm.k === 'A' ? 0 : 1]) + ' prep' : over ? 'Round over' : esc(sp[0]) + ' · ' + sp[1] + ' min'}</b><span class="lbl">Everyone’s clock</span></div>
        <div class="dyclock" id="pxClock">${over && !prep ? '—' : pxMMSS(prep ? pxLeft(tm) : pxLeft(tm && tm.k === 'speech' ? tm : null))}</div>
        <div class="spchips pxchips" role="list">${F.speeches.map(([n, m, k], i) => `<button class="spc ${k || ''} ${i === st.cur ? 'on' : i < st.cur ? 'done' : ''}" data-pxsp="${i}" title="${esc(n)} · ${m} min">${esc(n.replace('CX of ', 'CX '))}</button>`).join('')}<button class="spc end ${over ? 'on' : ''}" data-pxsp="${F.speeches.length}">Round over</button></div>
        <div class="actions"><button class="btn solid" data-pxa="go" ${over ? 'disabled' : ''}>${tm && tm.k === 'speech' && tm.run ? 'Pause' : 'Start'} <kbd>Space</kbd></button><button class="btn" data-pxa="reset">Reset</button><button class="btn" data-pxa="back">‹ Back</button><button class="btn" data-pxa="next">Next ›</button></div>
        ${F.prep ? `<div class="actions"><button class="btn dyprep ${tm && tm.k === 'A' && tm.run ? 'on' : ''}" data-pxa="A">${esc(SN[0])} prep <b id="pxPrepA">${pxMMSS(pxPrep('A'))}</b></button><button class="btn dyprep ${tm && tm.k === 'N' && tm.run ? 'on' : ''}" data-pxa="N">${esc(SN[1])} prep <b id="pxPrepN">${pxMMSS(pxPrep('N'))}</b></button></div>` : ''}
        <p class="note">Anyone in the room can run the clock. The shared flow follows the speech.</p></section>
      <section class="dyp pxrecbox"><div class="hph"><b>Record this round</b>${PX.rec ? '<span class="pxdot">● REC <b id="pxRecT"></b></span>' : ''}</div>
        <div class="actions">${PX.rec ? '<button class="btn solid" data-px="recstop">Stop and save</button>' : '<button class="btn" data-px="rec">● Record</button>'}</div>
        <p class="note">Records your mic and everyone on the call${PX.cam ? ', with your camera' : ''}, with a mark at each speech. It’s saved to your recordings and shows up in Drills → Record.</p>
        ${(pxRec() || {}).recs && pxRec().recs.length ? `<div class="actions">${pxRec().recs.map((n, i) => `<button class="btn" data-pxrec="${esc(n)}">▶ Recording ${i + 1}</button>`).join('')}</div>` : ''}</section>
    </div>
    <div class="pxcol">
      <section class="dyp pxcall"><div class="hph"><b>Call</b><span class="lbl">${PX.local ? 'You’re on the call' : ''}</span></div>
        <div class="pxtiles" id="pxTiles"></div>
        <div class="actions">${PX.local ? `<button class="btn ${PX.mute ? 'on' : ''}" data-px="mute">${PX.mute ? 'Unmute' : 'Mute'}</button>${PX.local.getVideoTracks().length ? `<button class="btn" data-px="cam">${PX.cam ? 'Camera off' : 'Camera on'}</button>` : '<button class="btn" data-px="addcam">Turn on camera</button>'}<button class="btn" data-px="hangup">Leave the call</button>` : '<button class="btn solid" data-px="call">Join with mic + camera</button><button class="btn" data-px="callmic">Mic only</button>'}</div></section>
      <section class="dyp pxballotbox"><div class="hph"><b>Ballot</b>${b ? `<span class="lbl">from ${esc(b.by)}</span>` : ''}</div>
        ${b ? `<div class="pxwin">${esc(b.win === 'A' ? SN[0] : SN[1])} wins</div>${b.pts.length ? `<ul class="pxptslist">${b.pts.map(p => `<li><span>${esc(p.name)} <span class="lbl">${esc(pxRoleName(p.side))}</span></span><b>${p.pts}</b></li>`).join('')}</ul>` : ''}${b.rfd ? `<p class="pxrfd">${esc(b.rfd)}</p>` : ''}` : `<p class="note">${over ? 'The round is over.' : 'At the end of the round,'} ${canBallot ? 'fill in the ballot: winner, speaker points and the RFD.' : 'the judge sends the ballot here.'}</p>`}
        ${canBallot ? `<div class="actions"><button class="btn ${over && !b ? 'solid' : ''}" data-px="ballot">${b ? 'Change the ballot' : 'Fill in the ballot'}</button></div>` : ''}</section>
    </div>
    <div class="pxcol">
      <section class="dyp pxpeople"><div class="hph"><b>In the room</b><span class="lbl">${ppl.length}</span></div>
        <ul>${ppl.map(p => `<li><span class="pxrole r${p.role}">${esc(pxRoleName(p.role))}</span> ${esc(p.name)}${p.me ? ' <span class="lbl">you</span>' : ''}${p.call ? ' <span title="On the call">🎙</span>' : ''}</li>`).join('')}</ul>
        <label><span class="lbl">You are</span>${seg('pxme', PX_ROLES, PX.role)}</label></section>
      <section class="dyp"><div class="hph"><b>Shared flow</b></div>
        <p class="note">Everyone flows the same round, live${f ? '' : ' (it’s on its way from the room)'}. The clock above follows you there.</p>
        <div class="actions"><button class="btn solid" data-px="flow" ${f ? '' : 'disabled'}>Open the flow</button></div></section>
    </div>
  </div>`;
}
function renderPractice() {
  const v = $('#v-practice'); if (!v) return;
  const inRoom = !!PX.code;
  v.innerHTML = `<header class="vh"><div><div class="lbl">Online, with your partner, the other team or a coach</div><h1>Practice rounds</h1></div>
    ${inRoom ? `<div class="tools"><span class="pxcode sm" title="Room code">${esc(pxFmtCode(PX.code))}</span><button class="btn" data-px="copy">Copy code</button><button class="btn" data-px="leave">Leave the room</button></div>` : ''}</header>
    ${inRoom ? pxRoomHTML() : pxLobbyHTML()}`;
  if (inRoom) pxTiles();
  pxPaint();
}
RENDERERS.practice = renderPractice;

// the clocks, every quarter second, without drawing the page again; plus a small clock on other pages
function pxPaint() {
  const st = PX.st;
  let pill = $('#pxPill');
  if (!PX.code || !st) { pill && pill.remove(); return; }
  if (!PX.fid && pxFindFlow()) pxApply(); // the room's flow arrived
  const F = pxF(), tm = st.tm, prep = tm && tm.k !== 'speech', left = prep ? pxLeft(tm) : st.cur >= F.speeches.length ? 0 : pxLeft(tm && tm.k === 'speech' ? tm : null);
  const label = prep ? (F.sides || ['Aff', 'Neg'])[tm.k === 'A' ? 0 : 1] + ' prep' : (pxSpeech() || ['Round over'])[0];
  // a minute left and time's up beep here too (flow.js's beeps; off with the Flow sound setting)
  const key = (tm ? tm.k + tm.at : '') + st.cur;
  if (tm && tm.run && PX.last && PX.last.key === key) { if (PX.last.left > 60000 && left <= 60000 && left > 0) beep(1); if (PX.last.left > 0 && left <= 0) beep(3); }
  PX.last = { key, left };
  const c = $('#pxClock'); if (c && !(st.cur >= F.speeches.length && !prep)) { c.textContent = pxMMSS(left); c.classList.toggle('low', !!tm && tm.run && left <= 30000); }
  for (const k of ['A', 'N']) { const el = $('#pxPrep' + k); if (el) el.textContent = pxMMSS(pxPrep(k)); }
  const rt = $('#pxRecT'); if (rt && PX.rec) rt.textContent = mmss((Date.now() - PX.rec.t0) / 1000);
  if (ui.view === 'practice') { pill && pill.remove(); return; }
  if (!pill) { pill = document.createElement('button'); pill.id = 'pxPill'; pill.className = 'pxpill'; pill.title = 'Back to the practice round'; pill.onclick = () => go('practice'); document.body.appendChild(pill); }
  pill.innerHTML = `<span class="lbl">Practice</span> ${esc(label)} <b>${pxMMSS(left)}</b>${PX.rec ? ' <span class="pxdot">●</span>' : ''}`;
  pill.classList.toggle('low', !!tm && tm.run && left <= 30000);
}
setInterval(pxPaint, 250);

document.addEventListener('click', e => {
  const v = e.target.closest('#v-practice'); if (!v) return;
  const px = e.target.closest('[data-px]')?.dataset.px, st = S.settings;
  const a = e.target.closest('[data-pxa]'); if (a) return pxAct(a.dataset.pxa);
  const sp = e.target.closest('[data-pxsp]'); if (sp) return pxAct(sp.dataset.pxsp);
  const rec = e.target.closest('[data-pxrec]'); if (rec) return pxOpenRec(rec.dataset.pxrec);
  const fl = e.target.closest('[data-pxflow]'); if (fl) { ui.flowId = fl.dataset.pxflow; return go('flow'); }
  const del = e.target.closest('[data-pxdel]'); if (del) { const r = pxRounds().find(x => x.id === del.dataset.pxdel); if (r) undoable('Removed the practice round', ['practice'], () => { S.practice = pxRounds().filter(x => x !== r); renderPractice(); }); return; }
  const rb = e.target.closest('[data-seg=pxme] button'); if (rb) { PX.role = rb.dataset.v; pxRemember(); pxMe(false); return pxApply(); }
  const lr = e.target.closest('[data-seg=pxrole] button, [data-seg=pxrole2] button'); if (lr) { st.pxRole = lr.dataset.v; save(); return; }
  if (!px) return;
  const name = $('#pxName'); if (name && name.value.trim() !== (st.shareName || '')) { st.shareName = name.value.trim(); save(); }
  if (px === 'start') { const fmt = $('#pxFmt').value; st.pxFmt = fmt; save(); return pxStart(fmt, segVal($('[data-seg=pxrole]', v)) || 'A'); }
  if (px === 'join') return pxJoin($('#pxCode').value, segVal($('[data-seg=pxrole2]', v)) || 'A');
  if (px === 'leave') return pxLeave();
  if (px === 'copy') return navigator.clipboard.writeText(pxFmtCode(PX.code)).then(() => toast('Room code copied'), () => toast(pxFmtCode(PX.code)));
  if (px === 'flow') { if (pxFlow()) { ui.flowId = PX.fid; ui.sheetId = null; go('flow'); } return; }
  if (px === 'ballot') return pxBallotForm();
  if (px === 'call') return pxCallJoin(true);
  if (px === 'callmic') return pxCallJoin(false);
  if (px === 'addcam') { pxCallLeave(true); return pxCallJoin(true); }
  if (px === 'hangup') return pxCallLeave();
  if (px === 'mute') { PX.mute = !PX.mute; PX.local.getAudioTracks().forEach(t => { t.enabled = !PX.mute; }); return renderPractice(); }
  if (px === 'cam') { PX.cam = !PX.cam; PX.local.getVideoTracks().forEach(t => { t.enabled = PX.cam; }); return renderPractice(); }
  if (px === 'rec') return pxRecStart();
  if (px === 'recstop') return pxRecStop();
});
document.addEventListener('keydown', e => {
  if (ui.view !== 'practice' || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input,textarea,select,[contenteditable]') || drawer.classList.contains('on')) return;
  if (e.key === 'Enter' && e.target.id === 'pxCode') return;
  if (!PX.st) return;
  if (e.key === ' ') { e.preventDefault(); pxAct('go'); }
  else if (e.key === 'ArrowRight') pxAct('next');
  else if (e.key === 'ArrowLeft') pxAct('back');
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pxCode') { e.preventDefault(); $('#v-practice [data-px=join]')?.click(); } });
addEventListener('pagehide', () => { if (PX.rec) try { PX.rec.mr.stop(); } catch { } });

// back in the room after Podium reloads (an update, a crash), if it was in the last few hours
setTimeout(() => {
  try {
    const k = JSON.parse(localStorage.getItem(PX_KEEP) || 'null');
    if (k && k.code && Date.now() - k.at < 4 * 3600e3 && !PX.code) pxJoin(k.code, k.role || 'W', true);
  } catch { }
}, 2500);

(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => {
  add('Do', 'Start a practice round', 'Online with your partner or coach: room code, shared flow, timer, call, recording, ballot', () => go('practice'), '', 'practice round online room code partner coach judge ballot');
  if (PX.code) add('Do', 'Leave the practice room', pxFmtCode(PX.code), () => pxLeave(), '', 'leave practice room');
});
if (typeof TOUR !== 'undefined') {
  const i = TOUR.findIndex(s => s.title === 'Record');
  TOUR.splice(i < 0 ? TOUR.length - 1 : i + 1, 0, { view: 'practice', el: '.nav [data-view=practice]', title: 'Practice rounds', body: 'Run a practice round online with your partner, the other team or a coach. Start a room and give out its 6-letter code; everyone joins as Aff, Neg, Judge or Watch. The room has one shared flow, one speech and prep timer for everyone, a call with mic and camera, and a ballot at the end that goes into RFDs. Record the round and it lands in Drills → Record with a mark at each speech. No account and no Claude.' });
}
