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
ICONS.practice = '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10.5" r="2"/><circle cx="15" cy="10.5" r="2"/><path d="M5.8 16.5c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4M11.8 16.5c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4"/>'; // a call: two people on a screen, centered in its tile

const PX = { code: null, role: '', st: null, v: 0, people: {}, fid: null, local: null, cam: false, mute: false, pcs: {}, remote: {}, rec: null, told: {}, joinT: 0, last: null, panel: 'people', docs: [], gone: new Set(), listen: false };
const PX_ROLES = [['A', 'Aff'], ['N', 'Neg'], ['J', 'Judge'], ['W', 'Watch']];
const PX_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
const pxRounds = () => (S.practice = Array.isArray(S.practice) ? S.practice : []);
const pxNew = () => [...crypto.getRandomValues(new Uint8Array(6))].map(x => SH_CODE_CH[x % SH_CODE_CH.length]).join('');
const pxFmtCode = c => c.slice(0, 3) + '-' + c.slice(3);
const pxShare = c => 'PR' + c; // the shared flow's code: its own space, apart from 10-letter flow share codes
const pxChatOK = () => PX.role === 'A' || PX.role === 'N' || PX.role === 'J';
const pxG = () => !!window.PX_GUEST, pxGW = () => pxG() && PX.role === 'W';
const pxF = () => FLOW_FORMATS[(PX.st && PX.st.fmt) || 'hs'] || FLOW_FORMATS.hs;
const pxRoleName = r => { const SN = pxF().sides || ['Aff', 'Neg']; return r === 'A' ? SN[0] : r === 'N' ? SN[1] : r === 'J' ? 'Judge' : 'Watching'; };
const pxFlow = () => (PX.fid && flows().find(f => f.id === PX.fid)) || (PX.code && flows().find(f => f.share === pxShare(PX.code))) || null;
const pxRec = () => PX.code && PX.st ? pxRounds().find(r => r.code === PX.code && r.started === PX.st.started) || null : null;
const pxSpeech = i => pxF().speeches[i == null ? (PX.st ? PX.st.cur : 0) : i];
// who's here: you plus everyone the relay has heard from lately
function pxPeople() {
  const here = SH.peers[pxShare(PX.code)] || {}, out = [{ id: SHARE_ME, name: shareName(), role: PX.role, call: !!PX.local || !!PX.listen, ls: !PX.local && !!PX.listen, av: S.settings.avatar || '', cam: !!PX.local && PX.cam, mute: PX.mute, me: true }];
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
  if (PX.people[m.c]) PX.people[m.c].seen = Date.now();
  if (m.t === 'bye' || m.t === 'pxbye') { pxGone(m.c); pxPaint(); return m.t === 'pxbye'; }
  if (m.t === 'pxkick') {
    if (m.to === SHARE_ME) { try { sessionStorage.setItem('px-out-' + PX.code, '1'); } catch { } const by = m.n || 'Someone'; pxLeave(true).then(() => toast(`${by} removed you from the practice round`, 9000)); return true; }
    if (PX.people[m.to]) pxGone(m.to, `${m.n || 'Someone'} removed ${m.who || PX.people[m.to].name}`); return true;
  }
  if (m.t === 'pxhb') { if (PX.people[m.c]) PX.people[m.c].hb = true; return true; }
  if (m.t === 'hello') { if (PX.st) shareSend(code, { t: 'pxs', st: PX.st, v: PX.v }); pxMe(false); for (const d of PX.docs) if (d.mine) shareSend(code, { t: 'pxdoc', doc: pxDocOut(d) }); return false; }
  if (!known && m.t !== 'pxme' && m.t !== 'here') pxMe(true);
  if (m.t === 'pxme') {
    const was = PX.people[m.c];
    PX.people[m.c] = { seen: Date.now(), name: m.n || 'Someone', role: m.role || 'W', call: !!m.call, ls: !!m.ls, av: pxAvOk(m.av) ? m.av : '', cam: !!m.cam, mute: !!m.mute };
    if (!was && PX.st && PX.st.locked && PX.role === 'J' && m.role === 'W') { shareSend(pxShare(PX.code), { t: 'pxkick', to: m.c, who: m.n }); delete PX.people[m.c]; return true; }
    if (!was) pxChime(true);
    if (!was) toast(`${m.n || 'Someone'} joined the practice round as ${pxRoleName(m.role).toLowerCase()}`);
    if (m.ask) pxMe(false);
    if (!m.call) pxHangup(m.c); else pxCallCheck();
    pxApply(); return true;
  }
  if (m.t === 'pxs') {
    if (!m.st || !(m.v > PX.v || (m.v === PX.v && m.c > SHARE_ME))) return true;
    const first = !PX.st; PX.st = m.st; PX.v = m.v;
    if (first && m.st.locked && PX.role === 'W') { const code = PX.code; pxLeave(true).then(() => toast('The judge locked this practice round: no spectators right now', 9000)); return true; }
    if (first) { clearTimeout(PX.joinT); pxFindFlow(); pxChime(true); toast('You’re in the practice round'); }
    pxApply(); return true;
  }
  if (m.t === 'pxrtc') { if (m.to === SHARE_ME) pxSignal(m.c, m); return true; }
  if (m.t === 'pxdoc') { pxDocIn(m.doc); return true; }
  if (m.t === 'pxflow') { toast(`${m.n || 'Someone'} shared a flow with the room${m.split ? ' (split)' : ''}. Open it from Flow`, 6000); if (PX.panel === 'flow') setTimeout(pxPanelPaint, 400); return true; }
  if (m.t === 'pxchat') {
    if (typeof m.x !== 'string' || !['A', 'N', 'J'].includes((PX.people[m.c] || {}).role)) return true;
    (PX.chat = PX.chat || []).push({ by: m.n || 'Someone', x: m.x.slice(0, 1000), at: Date.now() });
    if (PX.panel === 'chat' && ui.view === 'practice') pxPanelPaint(); else { PX.unread = (PX.unread || 0) + 1; toast(`${m.n || 'Someone'}: ${m.x.slice(0, 80)}`, 5000); if (ui.view === 'practice') renderPractice(); }
    return true;
  }
  if (m.t === 'pxcap') { pxCapIn(m.c, m.x); return true; }
  if (m.t === 'pxdocdel') { pxDocGone(m.id, m.n); return true; }
  return m.t.startsWith('px');
}
function pxKick(id) {
  const p = PX.people[id]; if (!p || p.role !== 'W' || (PX.role !== 'A' && PX.role !== 'N')) return;
  shareSend(pxShare(PX.code), { t: 'pxkick', to: id, who: p.name });
  pxGone(id, `You removed ${p.name}`);
}
// someone left (said bye, closed the tab, or went quiet): hang up, a sound, and a popup
function pxGone(id, msg) {
  const p = PX.people[id]; if (!p) return;
  pxHangup(id); delete PX.people[id]; if (SH.peers[pxShare(PX.code)]) delete SH.peers[pxShare(PX.code)][id];
  pxChime(false); toast(msg || `${p.name}${p.role === 'W' ? ' (watching)' : ''} left the round`, 5000); pxApply();
}
function pxMe(ask) { if (PX.code) shareSend(pxShare(PX.code), { t: 'pxme', role: PX.role, call: !!PX.local || !!PX.listen, ...(!PX.local && PX.listen ? { ls: 1 } : {}), ...(S.settings.avatar ? { av: S.settings.avatar } : {}), cam: !!PX.local && PX.cam, mute: PX.mute, ...(ask ? { ask: 1 } : {}) }); }
// your own flow for this round (private until you share it)
function pxMyFlow(make) {
  let f = PX.fid && flows().find(x => x.id === PX.fid);
  if (f || !make) return f || null;
  const fmt = (PX.st && PX.st.fmt) || 'hs', SN = (FLOW_FORMATS[fmt] || FLOW_FORMATS.hs).sides || ['Aff', 'Neg'];
  f = { id: uid(), created: Date.now(), format: fmt, layout: 2, cur: PX.st ? PX.st.cur : 0, prep: {}, tournament: 'Practice round', round: '', opp: '', judge: '', date: today(),
    side: PX.role === 'A' ? 'aff' : PX.role === 'N' ? 'neg' : '', owner: shareName(), sheets: [newSheet(POLICY.includes(fmt) ? 'Advantage 1' : SN[0] + ' case', 'A'), newSheet(POLICY.includes(fmt) ? 'Off-case 1' : SN[1] + ' case', 'N')] };
  flows().push(f); PX.fid = f.id; save(); pxApply();
  return f;
}
function pxShareFlow(split) {
  const f = pxMyFlow(true), code = pxShare(PX.code);
  for (const x of flows()) if (x !== f && x.share === code) delete x.share; // one room flow at a time
  f.share = code; f.owner = f.owner || shareName(); if (split) f.split = true; else delete f.split;
  delete f.side; SH.shadow[f.id] = flatFlow(f); save();
  shareSend(code, { t: 'flow', flow: f }); shareSend(code, { t: 'pxflow', split: !!split });
  toast(split ? 'Shared your flow with the room, split: each person flows their own sheets' : 'Shared your flow with the room');
  pxPanelPaint();
}
function pxUnshareFlow() {
  const f = pxMyFlow(false); if (!f || !f.share) return;
  delete f.share; delete f.split; delete SH.shadow[f.id]; save(); toast('Your flow is private again (the others keep the copy they have)'); pxPanelPaint();
}
function pxOpenFlow(f) { if (!f) return; ui.flowId = f.id; ui.sheetId = null; go('flow'); }
function pxFindFlow() { const f = flows().find(x => x.share === pxShare(PX.code)); if (f && !PX.fid) PX.fid = f.id; return f; }

// someone joins: two notes up; someone leaves: two notes down (Settings in the room turns it off)
function pxChime(up) {
  if (S.settings.pxSounds === false) return;
  try {
    const ac = pxChime.ac = pxChime.ac || new AudioContext(), t0 = ac.currentTime + .02;
    (up ? [523, 784] : [784, 523]).forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), at = t0 + i * .13; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(.16, at + .02); g.gain.exponentialRampToValueAtTime(.001, at + .35); o.connect(g).connect(ac.destination); o.start(at); o.stop(at + .4); });
  } catch { }
}

// mute and unmute: a quick blip, like Meet (with the join sounds setting)
function pxTick(on) {
  if (S.settings.pxSounds === false) return;
  // two soft notes (up = unmuted, down = muted): pure sine, quick attack, smooth decay, rounded off by a low-pass
  try { const ac = pxChime.ac = pxChime.ac || new AudioContext(), t0 = ac.currentTime + .01, lp = ac.createBiquadFilter(); ac.resume().catch(() => { });
    lp.type = 'lowpass'; lp.frequency.value = 2200; lp.connect(ac.destination);
    (on ? [587.33, 880] : [880, 587.33]).forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), at = t0 + i * .07;
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(.18, at + .006); g.gain.setTargetAtTime(0, at + .018, .022);
      o.connect(g).connect(lp); o.start(at); o.stop(at + .2); }); } catch { }
}

/* ---------- captions: the call written out as people talk. No Claude: the app runs the same small speech model as
   Drills' live transcripts on this computer and shares the lines with the room; the browser version shows those lines ---------- */
function pxCapShow(text, by) {
  const el = $('#pxCap'); if (!el) return;
  el.hidden = !text; el.innerHTML = text ? `${by ? `<b>${esc(by)}</b> ` : ''}${esc(text)}` : '';
}
async function pxCcStart() {
  PX.cc = true; renderPractice();
  if (typeof txStart !== 'function' || txEngine() !== 'local') { pxCapShow('Captions show here when someone in the room with the Podium app turns them on.'); return; }
  const i = await txInfo(true).catch(() => ({}));
  if (!i.ready) { pxCapShow('Captions need the speech model: turn on Live transcript once in Drills → Record (a one-time download), then try again.'); return; }
  const ac = new AudioContext(), dst = ac.createMediaStreamDestination();
  PX.ccMix = { ac, dst, srcs: new Set() };
  if (PX.local) pxCcAdd(PX.local);
  for (const s of Object.values(PX.remote)) pxCcAdd(s);
  if (!PX.ccMix.srcs.size) pxCapShow('Captions start when someone talks on the call.');
  let sent = 0;
  PX.ccT = txStart(dst.stream, t => {
    pxCapShow(txTail(t, 24));
    for (; sent < t.final.length; sent++) if (t.final[sent]) shareSend(pxShare(PX.code), { t: 'pxcap', x: t.final[sent].slice(0, 400) });
  });
}
function pxCcAdd(s) {
  const M = PX.ccMix; if (!M || !s || M.srcs.has(s.id) || !s.getAudioTracks().length) return;
  M.srcs.add(s.id); try { M.ac.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(M.dst); } catch { }
}
function pxCcStop(quiet) {
  if (!PX.cc) return; PX.cc = false;
  if (PX.ccT && typeof txStop === 'function') txStop(PX.ccT); PX.ccT = null;
  if (PX.ccMix) { PX.ccMix.ac.close().catch(() => { }); PX.ccMix = null; }
  pxCapShow(''); if (!quiet) renderPractice();
}
// lines from someone else's captions (one source at a time, so two captioners don't double up)
function pxCapIn(from, x) {
  if (!PX.cc || PX.ccT || typeof x !== 'string') return;
  const now = Date.now(); if (PX.capSrc && PX.capSrc !== from && now - PX.capAt < 20000) return;
  PX.capSrc = from; PX.capAt = now;
  PX.capLines = (PX.capLines || []).concat(x.slice(0, 400)).slice(-2);
  pxCapShow(PX.capLines.join(' '));
}

/* ---------- profile picture: a small square picture, sent with your name to the room ---------- */
const pxAvOk = a => typeof a === 'string' && a.length < 60000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a);
const pxAvInner = t => t.av && pxAvOk(t.av) ? `<img src="${t.av}" alt="">` : esc((t.name || '?').trim().charAt(0).toUpperCase());
const pxAvatarHTML = () => `<span class="pxavset"><span class="pxav">${pxAvInner({ av: S.settings.avatar, name: S.settings.shareName || S.settings.userName || '?' })}</span><button class="btn" data-avpick>${S.settings.avatar ? 'Change…' : 'Choose a picture…'}</button>${S.settings.avatar ? '<button class="link" data-avclear>Remove</button>' : ''}</span>`;
function pxAvatarPick() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
  i.onchange = () => {
    const f = i.files[0]; if (!f) return; if (f.size > 20e6) return toast('That picture is too big');
    const im = new Image(); im.onload = () => {
      const c = document.createElement('canvas'), n = 128, sd = Math.min(im.width, im.height); c.width = c.height = n;
      c.getContext('2d').drawImage(im, (im.width - sd) / 2, (im.height - sd) / 2, sd, sd, 0, 0, n, n); URL.revokeObjectURL(im.src);
      S.settings.avatar = c.toDataURL('image/jpeg', .82); save(); pxAvatarRepaint(); toast('Profile picture set');
    };
    im.onerror = () => toast('Couldn’t read that picture'); im.src = URL.createObjectURL(f);
  };
  i.click();
}
function pxAvatarRepaint() { $$('.pxavset').forEach(el => { el.outerHTML = pxAvatarHTML(); }); if (PX.code) { pxMe(false); pxTiles(); const w = $('#pxMini'); if (w) w.dataset.sig = ''; } }
document.addEventListener('click', e => {
  if (e.target.closest('[data-avpick]')) return pxAvatarPick();
  if (e.target.closest('[data-avclear]')) { delete S.settings.avatar; save(); pxAvatarRepaint(); }
});

/* ---------- starting, joining and leaving ---------- */
const PX_KEEP = 'podium-practice';
function pxRemember() { try { if (PX.code) localStorage.setItem(PX_KEEP, JSON.stringify({ code: PX.code, role: PX.role, at: Date.now() })); else localStorage.removeItem(PX_KEEP); } catch { } }
async function pxStart(fmt, role, given) {
  const code = given || pxNew(), share = pxShare(code), SN = (FLOW_FORMATS[fmt] || FLOW_FORMATS.hs).sides || ['Aff', 'Neg'];
  Object.assign(PX, { code, role, fid: null, st: { fmt, cur: 0, tm: null, prep: {}, ballot: null, started: Date.now() }, v: Date.now(), people: {}, told: {} });
  pxRemember(); save();
  await shareWatch(share);
  pxApply();
}
async function pxJoin(codeIn, role, quiet) {
  const code = shareNorm(codeIn).replace(/^PR/, '');
  if (code.length !== 6) return toast('A room code has 6 letters and numbers, like ABC-123');
  if (PX.code && PX.code !== code) await pxLeave(true);
  Object.assign(PX, { code, role, st: null, v: 0, people: {}, told: {}, docs: [], gone: new Set() });
  pxFindFlow(); pxRemember();
  const share = pxShare(code);
  await shareWatch(share);
  // ask again every few seconds until the room answers; give up after 20 seconds
  const t0 = Date.now(), ask = () => { if (PX.code !== code || PX.st) return; if (Date.now() - t0 > 12000) { // no one's here yet (a scheduled round, or you're first): open the room with this code
      const sc = pxScheds().find(x => x.code === code); clearTimeout(PX.joinT); PX.code = null;
      pxStart((sc && sc.fmt) || S.settings.pxFmt || S.settings.flowFormat || 'hs', role, code);
      if (!quiet) toast('No one’s here yet, so you opened the room. Others join with the same code, ' + pxFmtCode(code), 9000);
      return;
    } shareSend(share, { t: 'hello' }); PX.joinT = setTimeout(ask, 3000); };
  PX.joinT = setTimeout(ask, 1500);
  if (ui.view === 'practice') renderPractice();
}
async function pxLeave(quiet) {
  if (PX.code && !quiet) pxChime(false);
  pxMiniGone(); pxMicTestStop(); pxCcStop(true);
  if (pxG() && PX.lastGuest) PX.guest = PX.lastGuest;
  PX.chat = []; PX.unread = 0;
  const code = PX.code; if (!code) return;
  clearTimeout(PX.joinT);
  if (PX.rec) await pxRecStop();
  pxCallLeave(true);
  const share = pxShare(code), f = pxFlow();
  if (f) { delete f.share; delete SH.shadow[f.id]; }
  for (const x of flows()) if (x.share === share) delete x.share;
  shareSend(share, { t: 'bye' }); SH.codes.delete(share);
  Object.assign(PX, { code: null, role: '', st: null, v: 0, people: {}, fid: null, docs: [] });
  if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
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
  const st = S.settings;
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(st.pxMic ? { deviceId: { ideal: st.pxMic } } : {}) }, video: video ? { width: { ideal: 1280 }, height: { ideal: 720 }, ...(st.pxCam ? { deviceId: { ideal: st.pxCam } } : {}) } : false });
}
async function pxCallJoin(video) {
  if (pxGW()) return toast('Viewers watch and listen. Your mic and camera stay off');
  if (!navigator.mediaDevices || !window.RTCPeerConnection) return toast('This browser can’t make calls. Use the Podium app, Chrome or Edge');
  if (PX.listen) { PX.listen = false; pxCallLeave(false); } // was only listening: connect again, now sending too
  try { PX.local = await pxMedia(video); }
  catch (e) { return toast(typeof recErr === 'function' ? recErr(e, video).replace(/<[^>]+>/g, '') : 'Couldn’t start the microphone', 9000); }
  PX.cam = !!video; PX.mute = false;
  if (PX.rec) pxRecMix(PX.local);
  pxMe(false); pxCallCheck(); renderPractice();
}
function pxCallLeave(quiet) {
  for (const id of Object.keys(PX.pcs)) pxHangup(id);
  if (PX.local) PX.local.getTracks().forEach(t => t.stop());
  PX.local = null; PX.cam = false; PX.listen = false;
  if (!quiet) { pxMe(false); renderPractice(); }
}
function pxListen() {
  if (!window.RTCPeerConnection) return toast('This browser can’t join calls. Try Chrome, Edge or Safari');
  if (PX.local) return;
  PX.listen = true; pxMe(false); pxCallCheck(); renderPractice();
}
function pxCallCheck() {
  if (!PX.local && !PX.listen) return;
  for (const p of pxPeople()) if (!p.me && p.call && !(p.ls && !PX.local) && !PX.pcs[p.id] && SHARE_ME < p.id) pxPc(p.id, true); // two viewers have nothing to send each other
}
function pxPc(id, offer) {
  const pc = new RTCPeerConnection({ iceServers: PX_ICE }), share = pxShare(PX.code);
  const entry = PX.pcs[id] = { pc, q: [], state: 'connecting' };
  if (PX.local) for (const t of PX.local.getTracks()) pc.addTrack(t, PX.local);
  else for (const k of ['audio', 'video']) pc.addTransceiver(k, { direction: 'recvonly' }); // a viewer: receive only
  pc.onicecandidate = e => { if (e.candidate) shareSend(share, { t: 'pxrtc', to: id, ice: e.candidate.toJSON() }); };
  pc.ontrack = e => { const s = e.streams[0]; if (!s || PX.remote[id] === s) return; PX.remote[id] = s; if (PX.ccMix) pxCcAdd(s); if (PX.rec) pxRecMix(s); pxTiles(); };
  pc.onconnectionstatechange = () => { entry.state = pc.connectionState; if (pc.connectionState === 'failed') toast('The call couldn’t reach ' + ((PX.people[id] || {}).name || 'someone') + ' directly (some school networks block it). The flow, timer and ballot still work', 9000); pxTiles(); };
  if (offer) pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => shareSend(share, { t: 'pxrtc', to: id, sdp: pc.localDescription.toJSON() })).catch(e => console.warn('call', e));
  return entry;
}
async function pxSignal(from, m) {
  try {
    if (m.sdp) {
      if (m.sdp.type === 'offer') { if (PX.pcs[from]) pxHangup(from); if (!PX.local && !PX.listen) return; }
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
// Everyone in the room gets a tile, like a Meet call: their camera when it's on, otherwise a circle with their initial.
// The <video> stays even with the camera off, because it also plays their sound.
function pxTiles() {
  const g = $('#pxTiles'); if (!g) return;
  const tiles = pxPeople().filter(p => !p.ls).map(p => ({ ...p, s: p.me ? PX.local : PX.remote[p.id], state: (PX.pcs[p.id] || {}).state }));
  const sig = tiles.map(t => [t.id, t.s ? t.s.id : '', t.state || '', t.cam, t.mute, t.call, t.role, t.name, (t.av || '').length].join(':')).join('|') + (S.settings.pxMirror === false);
  g.dataset.n = Math.min(tiles.length, 9);
  if (g.dataset.sig === sig) return; g.dataset.sig = sig;
  const hue = id => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 360; };
  g.innerHTML = tiles.map(t => `<figure class="pxtile ${t.me ? 'me' : ''} ${t.cam && t.s ? 'cam' : ''} ${t.me && S.settings.pxMirror === false ? 'nomirror' : ''}" data-tile="${esc(t.id)}">
      <video autoplay playsinline ${t.me ? 'muted' : ''}></video>
      <span class="pxav" style="--h:${hue(t.id)}" aria-hidden="true">${pxAvInner(t)}</span>
      <figcaption>${t.mute || !t.call ? `<i class="pxmuted" title="${t.call ? 'Muted' : 'Not on the call'}">${PX_IC.micoff}</i>` : ''}${esc(t.name)}${t.me ? ' (you)' : ''} <span class="pxrole r${t.role}">${esc(pxRoleName(t.role))}</span>${!t.me && t.call && PX.local && !t.s ? ` · ${t.state === 'failed' ? 'couldn’t connect' : 'connecting…'}` : ''}</figcaption></figure>`).join('');
  for (const t of tiles) { const v = $(`[data-tile="${CSS.escape(t.id)}"] video`, g); if (v && t.s) { v.srcObject = t.s; if (!t.me && S.settings.pxSpeaker && v.setSinkId) v.setSinkId(S.settings.pxSpeaker).catch(() => { }); v.play().catch(() => { }); } }
}
// switch the mic or camera mid-call without dropping it
async function pxSwitch(kind, id) {
  S.settings[kind === 'audio' ? 'pxMic' : 'pxCam'] = id; save();
  if (!PX.local) return;
  const old = PX.local.getTracks().find(t => t.kind === kind); if (!old) return;
  let nt; try { nt = (await navigator.mediaDevices.getUserMedia({ [kind]: { deviceId: { exact: id } } })).getTracks()[0]; } catch (e) { return toast('Couldn’t switch: ' + (e.message || e.name)); }
  nt.enabled = old.enabled; PX.local.removeTrack(old); PX.local.addTrack(nt); old.stop();
  for (const en of Object.values(PX.pcs)) { const snd = en.pc.getSenders().find(x => x.track === old || (x.track && x.track.kind === kind)); if (snd) snd.replaceTrack(nt).catch(() => { }); }
  if (PX.rec && kind === 'audio') pxRecMix(new MediaStream([nt]));
  PX.local = new MediaStream(PX.local.getTracks()); // a new id, so the tile picks up the new camera
  pxTiles();
}

/* ---------- round docs: upload a speech doc and everyone in the room gets it ---------- */
// The file goes through the same encrypted relay in pieces; whoever shared it hands it to people who join later.
const PX_DOC_MAX = 8e6;
const pxDocOut = d => ({ id: d.id, name: d.name, by: d.by, size: d.size, type: d.type, data: d.data });
function pxDocIn(d) {
  if (!d || !d.id || PX.gone.has(d.id) || PX.docs.some(x => x.id === d.id) || typeof d.data !== 'string' || d.data.length > PX_DOC_MAX * 1.4) return;
  PX.docs.push({ ...d, name: String(d.name || 'Doc').slice(0, 140) });
  toast(`${d.by || 'Someone'} shared ${d.name}`);
  if (ui.view === 'practice') renderPractice();
}
function pxDocUpload(files) {
  for (const file of files) {
    if (file.size > PX_DOC_MAX) { toast(`${file.name} is too big (8 MB at most)`); continue; }
    const fr = new FileReader();
    fr.onload = () => {
      const d = { id: uid(), name: file.name, by: shareName(), size: file.size, type: file.type, data: String(fr.result).split(',')[1] || '', mine: true };
      PX.docs.push(d); shareSend(pxShare(PX.code), { t: 'pxdoc', doc: pxDocOut(d) });
      toast('Shared ' + file.name + ' with the room'); PX.panel = 'docs'; renderPractice();
    };
    fr.readAsDataURL(file);
  }
}
function pxDocGone(id, by) {
  const d = PX.docs.find(x => x.id === id); PX.gone.add(id); if (!d) return;
  PX.docs = PX.docs.filter(x => x !== d);
  if (by) toast(`${by} removed ${d.name}`);
  if (ui.view === 'practice') renderPractice();
}
async function pxDocDel(id) {
  const d = PX.docs.find(x => x.id === id); if (!d || !await pdAsk(`Remove ${d.name}?`, { body: 'It goes away for everyone in the room.', ok: 'Remove', danger: true })) return;
  shareSend(pxShare(PX.code), { t: 'pxdocdel', id }); pxDocGone(id); toast('Removed ' + d.name);
}
const pxDocFile = d => new File([Uint8Array.from(atob(d.data), c => c.charCodeAt(0))], d.name, { type: d.type || 'application/octet-stream' });
function pxDocOpen(id) {
  const d = PX.docs.find(x => x.id === id); if (!d) return;
  if (pxG()) return pxDocSave(id); // guests get the file, not the Docs page
  if (/\.(docx|pdf|txt|md)$/i.test(d.name) && typeof cxOpenFile === 'function' && pageOn('cut')) { go('cut'); return cxOpenFile(pxDocFile(d)); }
  pxDocSave(id);
}
function pxDocSave(id) {
  const d = PX.docs.find(x => x.id === id); if (!d) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(pxDocFile(d)); a.download = d.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- call settings: mic, camera, speaker, recordings folder ---------- */
async function pxSettingsHTML() {
  let devs = []; try { devs = await navigator.mediaDevices.enumerateDevices(); } catch { }
  const st = S.settings, cur = k => PX.local && (PX.local.getTracks().find(t => t.kind === k) || { getSettings: () => ({}) }).getSettings().deviceId;
  const pick = (kind, attr, val) => { const xs = devs.filter(d => d.kind === kind); return xs.length ? `<select ${attr}>${xs.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === val ? 'selected' : ''}>${esc(d.label || (kind === 'audioinput' ? 'Microphone ' : kind === 'videoinput' ? 'Camera ' : 'Speaker ') + (i + 1))}</option>`).join('')}</select>` : '<p class="note">None found (or Podium isn’t allowed to see them yet: join the call first).</p>'; };
  let rl = null; try { rl = await api('GET', './api/rec/list'); } catch { }
  return `<label><span class="lbl">Microphone</span>${pick('audioinput', 'data-pxdev="audio"', cur('audio') || st.pxMic)}</label>
    <label><span class="lbl">Camera</span>${pick('videoinput', 'data-pxdev="video"', cur('video') || st.pxCam)}</label>
    <div class="pxtest"><span class="lbl">Test your mic</span><div class="pxmeter" aria-label="Microphone level"><i id="pxLevel"></i></div><button class="btn" data-px="mictest">${PX.mt ? 'Stop' : 'Test mic'}</button><button class="btn" data-px="micplay" ${PX.mt ? '' : 'disabled'} title="Records 3 seconds, then plays it back">Hear yourself</button></div>
    ${'setSinkId' in HTMLMediaElement.prototype ? `<label><span class="lbl">Speaker</span>${pick('audiooutput', 'data-pxdev="out"', st.pxSpeaker)}</label>` : ''}
    <div class="actions"><button class="btn" data-px="spktest">Play a test sound</button></div>
    <label><span class="lbl">Your video</span>${seg('pxmirror', [['on', 'Mirrored'], ['off', 'As others see it']], st.pxMirror === false ? 'off' : 'on')}</label>
    <label><span class="lbl">Your name</span><input data-pxname value="${esc(st.shareName || '')}" placeholder="Your name"></label>
    <div><span class="lbl">Profile picture</span>${pxAvatarHTML()}</div>
    <label><span class="lbl">Join and leave sounds</span>${seg('pxsounds', [['on', 'On'], ['off', 'Off']], st.pxSounds === false ? 'off' : 'on')}</label>
    ${rl && rl.roundDir && !pxG() ? `<div><div class="lbl h">Round recordings save to</div><code class="pxpath">${esc(rl.roundDir)}</code>
      <div class="actions"><button class="btn" data-px="recdir">Change…</button>${rl.roundCustom ? '<button class="btn" data-px="recdirreset">Use Podium’s Recordings folder</button>' : ''}</div>
      <p class="note">Podium’s folder is ${esc(rl.home || 'Documents › Podium')}: Drills, Recordings and Flows. Drills and Flow each have their own Change… too.</p></div>` : ''}`;
}

// the test: a level bar for the chosen mic (the call's own mic when you're on the call), and 3 seconds recorded and played back
async function pxMicTest() {
  if (PX.mt) return pxMicTestStop();
  let s, own = false;
  if (PX.local && PX.local.getAudioTracks().length) s = new MediaStream(PX.local.getAudioTracks());
  else { try { s = await navigator.mediaDevices.getUserMedia({ audio: S.settings.pxMic ? { deviceId: { ideal: S.settings.pxMic } } : true }); own = true; } catch (e) { return toast('Couldn’t start the microphone: ' + (e.message || e.name)); } }
  const ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(s).connect(an);
  const buf = new Uint8Array(an.fftSize);
  PX.mt = { s, own, ac, t: setInterval(() => { an.getByteTimeDomainData(buf); let pk = 0; for (const v of buf) pk = Math.max(pk, Math.abs(v - 128)); const el = $('#pxLevel'); if (el) el.style.width = Math.min(100, pk / 1.1) + '%'; }, 60) };
  pxPanelPaint();
}
function pxMicTestStop() {
  const t = PX.mt; if (!t) return; PX.mt = null;
  clearInterval(t.t); t.ac.close().catch(() => { }); if (t.own) t.s.getTracks().forEach(x => x.stop());
  pxPanelPaint();
}
function pxMicPlay() {
  if (!PX.mt || !window.MediaRecorder) return;
  const mr = new MediaRecorder(PX.mt.s), parts = [];
  mr.ondataavailable = e => e.data.size && parts.push(e.data);
  mr.onstop = () => { const a = new Audio(URL.createObjectURL(new Blob(parts, { type: mr.mimeType }))); if (S.settings.pxSpeaker && a.setSinkId) a.setSinkId(S.settings.pxSpeaker).catch(() => { }); a.play().catch(() => { }); a.onended = () => URL.revokeObjectURL(a.src); toast('Playing it back'); };
  mr.start(); toast('Say something… (3 seconds)', 3000); setTimeout(() => mr.state !== 'inactive' && mr.stop(), 3000);
}
// a short two-note chime through the chosen speaker
function pxSpeakerTest() {
  const ac = new AudioContext(), dst = ac.createMediaStreamDestination(), a = new Audio();
  [[660, 0], [880, .35]].forEach(([f, at]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, ac.currentTime + at); g.gain.linearRampToValueAtTime(.3, ac.currentTime + at + .03); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + at + .6); o.connect(g).connect(dst); o.start(ac.currentTime + at); o.stop(ac.currentTime + at + .65); });
  a.srcObject = dst.stream;
  (S.settings.pxSpeaker && a.setSinkId ? a.setSinkId(S.settings.pxSpeaker).catch(() => { }) : Promise.resolve()).then(() => a.play()).catch(() => { });
  setTimeout(() => { a.pause(); ac.close().catch(() => { }); }, 1300);
}

/* ---------- sharing: a link for the browser, no download, as a viewer or to take part ---------- */
const pxWebLink = (code, as) => PX_SITE + 'app/#practice=' + code + '&as=' + as;
function pxShareHTML() {
  const row = (as, title, note) => `<div class="pxinvite"><b>${title}</b><input readonly value="${esc(pxWebLink(PX.code, as))}" data-pxsel><div class="actions"><button class="btn solid" data-pxshare="${as}">Copy link</button>${navigator.share ? `<button class="btn" data-pxsend="${as}">Send…</button>` : ''}</div><p class="note">${note}</p></div>`;
  return `<h3>Share this round</h3>
    <p class="note">These links open the round in any browser (Chrome, Edge, Safari, on a computer or a phone). Nobody needs to download Podium.</p>
    ${row('W', 'Viewers', 'They watch and listen to the call and see the clock. Their mic and camera stay off.')}
    ${row('J', 'Judges', 'They join as the judge: mic and camera, and they send the ballot.')}
    ${row('P', 'Debaters', 'They pick Aff or Neg and join with their mic and camera.')}
    <p class="note">People who open a link get only the round: no account, no other Podium pages.</p>
    <div class="pxinvite"><span class="lbl">Or the room code, for people with Podium</span><b class="pxcode">${esc(pxFmtCode(PX.code))}</b><button class="btn" data-px="copy">Copy code</button></div>`;
}

/* ---------- the room: a big call like Google Meet, with a button bar and side panels ---------- */
const PX_IC = {
  chat: '<svg viewBox="0 0 24 24"><path d="M20 15a2 2 0 0 1-2 2H8l-4 3V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/></svg>',
  cc: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6M17 10.2a2.3 2.3 0 1 0 0 3.6"/></svg>',
  side: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/><circle cx="17.5" cy="10" r="1.6"/><path d="M15.5 15c.4-1.2 1.1-1.8 2-1.8s1.6.6 2 1.8"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
  ear: '<svg viewBox="0 0 24 24"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  micoff: '<svg viewBox="0 0 24 24"><path d="M15 9.3V6a3 3 0 0 0-5.8-1M9 9v2a3 3 0 0 0 4.5 2.6M5 11a7 7 0 0 0 11.2 5.6M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/></svg>',
  camoff: '<svg viewBox="0 0 24 24"><path d="M16 10l5-3v10l-5-3M9 6h5a2 2 0 0 1 2 2v5M16 16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2M3 3l18 18"/></svg>',
  rec: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4" fill="currentColor"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" stroke-width="3"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M6 5l9 7-9 7zM18 5v14"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  exitfull: '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
  end: '<svg viewBox="0 0 24 24"><path d="M3 14.5c5-4.7 13-4.7 18 0l-2.4 2.4-3.6-1.6v-2.6a12 12 0 0 0-6 0v2.6l-3.6 1.6z" fill="currentColor"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.4.2 4 1.8 4.5 4.3"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg>',
  docs: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
  flow: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16"/><path d="M9 4v16M15 4v16M3 10h18"/></svg>',
  ballot: '<svg viewBox="0 0 24 24"><path d="M5 3h10l4 4v14H5z"/><path d="M8.5 13l2 2 4-4.5"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
};
const pxBtn = (px, ic, label, cls = '', extra = '') => `<button class="pxb ${cls}" data-px="${px}" title="${esc(label)}" aria-label="${esc(label)}" ${extra}>${PX_IC[ic]}</button>`;
function pxPanelHTML() {
  const st = PX.st, F = pxF(), SN = F.sides || ['Aff', 'Neg'], tm = st.tm, over = st.cur >= F.speeches.length, ppl = pxPeople(), b = st.ballot, f = pxFlow();
  const canBallot = PX.role === 'J' || (PX.role === 'W' && !pxG()) || (!pxG() && !ppl.some(p => p.role === 'J'));
  const p = PX.panel;
  if (p === 'people') return `<h3>People <span class="lbl">${ppl.length}</span></h3>
    <div class="pxinvite"><span class="lbl">Room code</span><b class="pxcode">${esc(pxFmtCode(PX.code))}</b><button class="btn" data-px="copy">Copy code</button></div>
    <label><span class="lbl">Your name</span><input data-pxname value="${esc(S.settings.shareName || '')}" placeholder="Your name" maxlength="40"></label>
    <ul class="pxplist">${ppl.slice().sort((a, b) => 'ANJW'.indexOf(a.role) - 'ANJW'.indexOf(b.role) || String(a.name).localeCompare(b.name)).map(p => `<li><span class="pxrole r${p.role}">${esc(pxRoleName(p.role))}</span> <span class="grow">${esc(p.name)}${p.me ? ' <span class="lbl">you</span>' : ''}</span>${p.call ? `<i class="pxmini" title="${p.ls ? 'Listening' : p.mute ? 'Muted' : 'On the call'}">${p.ls ? PX_IC.ear : p.mute ? PX_IC.micoff : PX_IC.mic}</i>` : ''}${!p.me && p.role === 'W' && (PX.role === 'A' || PX.role === 'N') ? `<button class="link pxdel" data-pxkick="${esc(p.id)}" title="Remove from the round">Remove</button>` : ''}</li>`).join('')}</ul>
    ${PX.role === 'J' ? `<label><span class="lbl">Spectators</span>${seg('pxlock', [['open', 'Can join'], ['locked', 'Locked: no new spectators']], PX.st.locked ? 'locked' : 'open')}</label>` : PX.st.locked ? '<p class="note">🔒 The judge locked the room: no new spectators.</p>' : ''}
    ${pxG() ? '' : `<label><span class="lbl">You are</span>${seg('pxme', PX_ROLES, PX.role)}</label>`}`;
  if (p === 'timer') return `<h3>Timer</h3>
    <div class="spchips pxchips" role="list">${F.speeches.map(([n, m, k], i) => `<button class="spc ${k || ''} ${i === st.cur ? 'on' : i < st.cur ? 'done' : ''}" data-pxsp="${i}" title="${esc(n)} · ${m} min">${esc(n.replace('CX of ', 'CX '))}</button>`).join('')}<button class="spc end ${over ? 'on' : ''}" data-pxsp="${F.speeches.length}">Round over</button></div>
    <div class="actions"><button class="btn solid" data-pxa="go" ${over ? 'disabled' : ''}>${tm && tm.k === 'speech' && tm.run ? 'Pause' : 'Start'} <kbd>Space</kbd></button><button class="btn" data-pxa="reset">Reset</button><button class="btn" data-pxa="back">‹ Back</button><button class="btn" data-pxa="next">Next ›</button></div>
    ${F.prep ? `<div class="actions"><button class="btn dyprep ${tm && tm.k === 'A' && tm.run ? 'on' : ''}" data-pxa="A">${esc(SN[0])} prep <b id="pxPrepA">${pxMMSS(pxPrep('A'))}</b></button><button class="btn dyprep ${tm && tm.k === 'N' && tm.run ? 'on' : ''}" data-pxa="N">${esc(SN[1])} prep <b id="pxPrepN">${pxMMSS(pxPrep('N'))}</b></button></div>` : ''}
    <p class="note">Anyone in the room can run the clock, and everyone’s runs with it. The shared flow follows the speech.</p>
    <div class="actions"><button class="btn" data-px="flow" ${f ? '' : 'disabled'}>Open the shared flow</button></div>`;
  if (p === 'docs') return `<h3>Round docs <span class="lbl">${PX.docs.length || ''}</span></h3>
    ${pxG() ? '' : `<label class="btn solid pxupload">${PX_IC.up} Upload round docs<input type="file" id="pxDocIn" accept=".docx,.doc,.pdf,.txt,.md,.rtf" multiple hidden></label>`}
    <p class="note">Speech docs, cards or the 1AC: everyone in the room gets a copy (8 MB each at most). Open one in Docs or save it.</p>
    ${PX.docs.length ? `<ul class="pxdocs">${PX.docs.map(d => `<li><b>${esc(d.name)}</b><span class="lbl">${esc(d.by || '')} · ${recSize(d.size || 0)}</span><span class="actions"><button class="btn" data-pxdoc="${esc(d.id)}">Open</button><button class="link" data-pxdocsave="${esc(d.id)}">Save</button>${pxG() ? '' : `<button class="link pxdel" data-pxdocdel="${esc(d.id)}" title="Remove it for everyone">Delete</button>`}</span></li>`).join('')}</ul>` : '<p class="note">No docs yet.</p>'}`;
  if (p === 'ballot') return `<h3>Ballot ${b ? `<span class="lbl">from ${esc(b.by)}</span>` : ''}</h3>
    ${b ? `<div class="pxwin">${esc(b.win === 'A' ? SN[0] : SN[1])} wins</div>${b.pts.length ? `<ul class="pxptslist">${b.pts.map(p => `<li><span>${esc(p.name)} <span class="lbl">${esc(pxRoleName(p.side))}</span></span><b>${p.pts}</b></li>`).join('')}</ul>` : ''}${b.rfd ? `<p class="pxrfd">${esc(b.rfd)}</p>` : ''}` : `<p class="note">${over ? 'The round is over.' : 'At the end of the round,'} ${canBallot ? 'fill in the ballot: winner, speaker points and the RFD.' : 'the judge sends the ballot here.'}</p>`}
    ${canBallot ? `<div class="actions"><button class="btn ${over && !b ? 'solid' : ''}" data-px="ballot">${b ? 'Change the ballot' : 'Fill in the ballot'}</button></div>` : ''}
    <p class="note">Debaters get it in RFDs with the round’s recap.</p>`;
  if (p === 'chat') return `<h3>Chat <span class="lbl">Aff, Neg and Judge</span></h3>
    <div class="pxchat" id="pxChat">${(PX.chat || []).length ? PX.chat.map(c => `<div class="pxcm ${c.me ? 'me' : ''}"><b>${esc(c.by)}</b> <span class="lbl">${new Date(c.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span><p>${esc(c.x)}</p></div>`).join('') : '<p class="note">Aff, Neg and the judge can write here. Spectators can read along.</p>'}</div>
    ${pxChatOK() ? '' : '<p class="note">Only Aff, Neg and the judge can send messages.</p>'}
    <form class="pxchatf" id="pxChatF" ${pxChatOK() ? '' : 'hidden'}><input name="x" placeholder="Message" autocomplete="off" maxlength="1000"><button class="btn solid">Send</button></form>`;
  if (p === 'share') return pxShareHTML();
  if (p === 'flow') { const mine = pxMyFlow(false), room = flows().find(x => x.share === pxShare(PX.code)), roomMine = room && mine && room.id === mine.id;
    return `<h3>Flow</h3>
    <p class="note">Your flow is yours: the room doesn’t share it unless you do.</p>
    <div class="actions"><button class="btn solid" data-px="myflow">${mine ? 'Open my flow' : 'Start my flow'}</button></div>
    ${room && !roomMine ? `<div class="pxinvite"><b>${esc(room.owner || 'Someone')} shared a flow${room.split ? ' (split)' : ''}</b><div class="actions"><button class="btn" data-px="roomflow">Open it</button></div></div>` : ''}
    ${roomMine ? `<div class="pxinvite"><b>Your flow is shared with the room${mine.split ? ', split' : ''}</b><div class="actions"><button class="btn" data-px="unshareflow">Stop sharing</button></div></div>`
      : `<div class="pxinvite"><b>Share my flow with the room</b><div class="actions"><button class="btn" data-px="shareflow">Together</button><button class="btn" data-px="shareflowsplit">Split</button></div><p class="note">Together: everyone edits every sheet. Split: each person flows their own sheets and sees the others’.</p></div>`}`; }
  if (p === 'settings') return `<h3>Settings</h3><div class="pxset" id="pxSet"><p class="note">Loading…</p></div>`;
  return '';
}
function pxPanelPaint() {
  const el = $('#pxPanel'); if (!el) return;
  if (PX.mt && PX.panel !== 'settings') pxMicTestStop();
  if (PX.panel === 'chat' && PX.unread) { PX.unread = 0; setTimeout(renderPractice); }
  if (!PX.panel) { el.hidden = true; return; }
  el.hidden = false; el.innerHTML = `<button class="x" data-pxpanel="" aria-label="Close panel">×</button>` + pxPanelHTML();
  if (PX.panel === 'chat') { const c = $('#pxChat'); if (c) c.scrollTop = c.scrollHeight; if (pxChatOK()) setTimeout(() => $('#pxChatF input')?.focus()); }
  if (PX.panel === 'settings') pxSettingsHTML().then(h => { const s = $('#pxSet'); if (s) s.innerHTML = h; });
  $$('#v-practice .pxbr [data-pxpanel]').forEach(b => b.classList.toggle('on', b.dataset.pxpanel === PX.panel));
}
/* ---------- recording the round, like Drills → Record ---------- */
// Your mic and everyone's call audio mixed into one track (and your camera when it's on), saved a second at a time to your
// recordings folder like a Drills recording, with a mark at every speech. It's yours alone: nobody else gets the file.
function pxRecMix(stream) { const R = PX.rec; if (!R || !stream.getAudioTracks().length || R.mixed.has(stream.id)) return; R.mixed.add(stream.id); try { R.ctx.createMediaStreamSource(stream).connect(R.dest); } catch { } }
// 3, 2, 1 with a tick each second (Drills' sounds), then recording starts; pressing Record again cancels it
function pxRecCount() {
  const show = () => { const c = $('#pxCount'); if (c) { c.hidden = !PX.count; c.textContent = PX.count || ''; } if (PX.count && typeof recSfx === 'function') recSfx('tick'); };
  if (PX.count) { clearInterval(PX.cdi); PX.count = 0; return show(); }
  PX.count = 3; show();
  PX.cdi = setInterval(() => { PX.count--; show(); if (!PX.count) { clearInterval(PX.cdi); if (PX.code) pxRecStart(); } }, 1000);
}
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
      try { const r = await fetch(`./api/rec/part?kind=round&id=${live.id}&ext=${R.ext}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: part, signal: AbortSignal.timeout(20000) }); const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || r.status); live.sent += part.size; }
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
  const end = Date.now(), cs = typeof cats === 'function' ? cats() : [];
  if (end - R.t0 >= 30000 && Array.isArray(S.sessions) && cs.length) { // the Tracker's Debate time
    S.sessions.push({ id: uid(), label: 'Practice round' + (PX.code ? ' ' + pxFmtCode(PX.code) : ''), cat: (cs.find(c => c.id === 'debate') || cs[0]).id, start: R.t0, end }); save();
  }
  const blob = new Blob(R.chunks, { type: R.mr.mimeType || R.type || 'audio/webm' }), at = R.at, pad = n => String(n).padStart(2, '0'), h = at.getHours() % 12 || 12;
  const name = `Practice round ${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} at ${h}.${pad(at.getMinutes())}.${pad(at.getSeconds())} ${at.getHours() < 12 ? 'AM' : 'PM'}.${R.ext}`;
  let r = null;
  await Promise.race([R.live.q, new Promise(ok => setTimeout(() => { R.live.ok = false; ok(); }, 25000))]);
  if (R.live.ok && R.live.sent === blob.size) r = await api('POST', './api/rec/finish', { id: R.live.id, ext: R.ext, name, kind: 'round' }).catch(e => ({ error: e.message }));
  if (!r || r.error) {
    try { const res = await fetch('./api/rec/save?kind=round&name=' + encodeURIComponent(name), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob, signal: AbortSignal.timeout(120000) }); r = await res.json(); }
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
  save(); toast('Saved the recording to your Recordings folder: ' + recBase(r.name) + '. It plays in Drills → Record too', 8000);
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

/* ---------- scheduling a practice round: a calendar invite with a link that opens the room ---------- */
// The room code is made now; whoever opens the link first at round time opens the room (see pxJoin). With Google Calendar
// connected, the event goes on your calendar with the invitees as guests and Google emails them; otherwise your email app
// opens with the invite written out. The link goes to the website's join page, which opens the Podium app (podium://) or
// the browser version.
const PX_SITE = 'https://parkerhuynh.github.io/Podium/';
const pxLink = code => PX_SITE + 'join.html#' + code;
const pxScheds = () => (S.practiceSched = Array.isArray(S.practiceSched) ? S.practiceSched : []);
function pxInviteText(sc) {
  const F = FLOW_FORMATS[sc.fmt] || FLOW_FORMATS.hs, when = new Date(sc.at).toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `${sc.by} invited you to a practice round in Podium.\n\n${F.name.split(' (')[0]}, ${when}.\n\nJoin: ${pxLink(sc.code)}\nRoom code: ${pxFmtCode(sc.code)}${sc.note ? '\n\n' + sc.note : ''}\n\nThe link opens the round in the Podium app, or in your browser if you don’t have it. Get Podium free: ${PX_SITE}`;
}
async function pxSchedule(f) {
  const at = new Date(f.when.value), mins = Math.max(15, Math.min(600, +f.len.value || 120));
  if (isNaN(at)) return toast('Pick the day and time');
  const emails = f.emails.value.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean), bad = emails.filter(x => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  if (bad.length) return toast('Check these emails: ' + bad.join(', '));
  const sc = { id: uid(), code: pxNew(), at: at.getTime(), mins, fmt: f.fmt.value, emails, note: f.note.value.trim().slice(0, 1000), by: shareName() };
  S.settings.pxFmt = sc.fmt;
  const summary = 'Practice round · Podium', description = pxInviteText(sc);
  if (G.connected) {
    const r = await api('POST', './api/google/invite', { summary, description, location: pxLink(sc.code), start: at.toISOString(), end: new Date(sc.at + mins * 60000).toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, emails }).catch(e => ({ error: e.message }));
    if (r.error) return toast('Google Calendar said: ' + r.error, 9000);
    sc.event = r.link; pxScheds().unshift(sc); save();
    toast(emails.length ? `Scheduled. Google emailed the invite to ${emails.length} ${emails.length === 1 ? 'person' : 'people'}` : 'Scheduled on your Google Calendar', 8000);
    if (typeof queueSync === 'function') queueSync();
  } else {
    pxScheds().unshift(sc); save();
    location.href = `mailto:?${emails.length ? 'bcc=' + encodeURIComponent(emails.join(',')) + '&' : ''}subject=${encodeURIComponent(summary)}&body=${encodeURIComponent(description)}`;
    toast('Scheduled. Your email app opened with the invite: press Send there. (Connect Google Calendar on the Calendar page and Podium sends the invites itself)', 12000);
  }
  renderPractice();
}
function pxScheduleHTML() {
  const st = S.settings, fmt = st.pxFmt || st.flowFormat || 'hs', d = new Date(Date.now() + 864e5); d.setHours(18, 0, 0, 0);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const up = pxScheds().filter(x => x.at + x.mins * 60000 > Date.now()).sort((a, b) => a.at - b.at);
  return `<section class="dyp pxsched"><div class="hph"><b>Schedule a practice round</b>${G.connected ? '<span class="lbl">Google Calendar</span>' : ''}</div>
    <form id="pxSchedF" class="pxschedf">
      <label><span class="lbl">When</span><input type="datetime-local" name="when" value="${local}" required></label>
      <label><span class="lbl">Minutes</span><input type="number" name="len" value="120" min="15" max="600" step="15"></label>
      <label><span class="lbl">Event</span><select name="fmt">${Object.entries(FLOW_FORMATS).map(([k, F]) => `<option value="${k}" ${k === fmt ? 'selected' : ''}>${esc(F.name.split(' (')[0])}</option>`).join('')}</select></label>
      <label class="wide"><span class="lbl">Invite (emails, separated by commas)</span><input name="emails" placeholder="partner@school.org, coach@school.org" autocomplete="off"></label>
      <label class="wide"><span class="lbl">Note (optional)</span><input name="note" placeholder="Neg, run the CP" autocomplete="off"></label>
      <div class="actions wide"><button class="btn solid">${G.connected ? 'Schedule and send invites' : 'Schedule and write the invite'}</button></div>
    </form>
    <p class="note">${G.connected ? 'It goes on your Google Calendar and Google emails each person an invite.' : 'Your email app opens with the invite written out. Connect Google Calendar (Calendar page) and Podium puts it on your calendar and sends the invites itself.'} The invite’s link opens this round in Podium.</p>
    ${up.length ? `<div class="lbl h">Coming up</div>${up.map(x => `<div class="pxup"><div><b>${esc(new Date(x.at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</b> <span class="lbl">${esc(pxFmtCode(x.code))}${x.emails.length ? ' · ' + esc(x.emails.join(', ')) : ''}</span></div>
      <div class="actions"><button class="btn solid" data-pxgo="${esc(x.code)}">Join</button><button class="link" data-pxcopy="${esc(x.code)}">Copy link</button>${x.event ? `<a class="link" href="${esc(x.event)}" target="_blank" rel="noopener">Calendar ↗</a>` : ''}<button class="link" data-pxunsched="${esc(x.id)}">Remove</button></div></div>`).join('')}` : ''}
  </section>`;
}

/* ---------- the page ---------- */
const pxMMSS = ms => mmss(ms / 1000);
// a share link: name, a role (viewers just watch), Join
function pxGuestHTML() {
  try { if (sessionStorage.getItem('px-out-' + PX.guest.code)) return `<section class="dyp pxguestcard"><div class="hph"><b>You were removed from this practice round</b></div><p class="note">Ask the debaters for a new link if that was a mistake.</p></section>`; } catch { }
  const g = PX.guest, st = S.settings, role = g.as === 'W' ? 'W' : g.as === 'J' ? 'J' : ['A', 'N'].includes(st.pxRole) ? st.pxRole : 'A';
  return `<section class="dyp pxguestcard"><div class="hph"><b>${g.as === 'W' ? 'Watch a practice round' : g.as === 'J' ? 'Judge a practice round' : 'Join a practice round'}</b><span class="lbl">Room ${esc(pxFmtCode(g.code))}</span></div>
    <label><span class="lbl">Your name (the room sees it)</span><input id="pxName" value="${esc(st.shareName || st.userName || '')}" placeholder="Your name" autocomplete="off"></label>
    ${g.as !== 'P' ? '' : `<label><span class="lbl">You are</span>${seg('pxguest', PX_ROLES.filter(r => r[0] === 'A' || r[0] === 'N'), role)}</label>`}
    <div class="actions"><button class="btn solid" data-px="guest">${g.as === 'W' ? 'Watch' : 'Join'}</button></div>
    <p class="note">${g.as === 'W' ? 'You’ll see and hear the call and the clock. Your mic and camera stay off.' : 'Your browser asks to use your mic and camera when you join the call.'} No account, nothing to download.</p>
    <p class="note pxlegal">By joining you agree to Podium’s <a href="legal.html#terms" target="_blank" rel="noopener">Terms</a> and <a href="legal.html#privacy" target="_blank" rel="noopener">Privacy Policy</a>.</p></section>`;
}
function pxGuestJoin() {
  const g = PX.guest; if (!g) return;
  const name = ($('#pxName') || {}).value || ''; if (!name.trim()) { toast('Type your name first'); return $('#pxName')?.focus(); }
  S.settings.shareName = name.trim().slice(0, 40); save();
  const role = g.as === 'W' ? 'W' : g.as === 'J' ? 'J' : segVal($('#v-practice [data-seg=pxguest]')) || 'A';
  PX.guest = null; PX.lastGuest = g;
  pxJoin(g.code, role).then(() => { if (role === 'W') pxListen(); });
}
function pxLobbyHTML() {
  if (PX.guest) return pxGuestHTML();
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
    ${pxScheduleHTML()}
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
  const F = pxF(), SN = F.sides || ['Aff', 'Neg'], tm = st.tm, over = st.cur >= F.speeches.length, sp = pxSpeech(), prep = tm && tm.k !== 'speech';
  const running = tm && tm.k === 'speech' && tm.run, vid = PX.local && PX.local.getVideoTracks().length, fs = !!document.fullscreenElement, n = pxPeople().length;
  return `<div class="pxmeet" id="pxMeet">
    <div class="pxstage">
      <div class="pxmain">
        <div class="pxtop"><span class="pxclockpill"><span id="pxClockLbl">${prep ? esc(SN[tm.k === 'A' ? 0 : 1]) + ' prep' : over ? 'Round over' : esc(sp[0])}</span> <b id="pxClock">${over && !prep ? '—' : pxMMSS(prep ? pxLeft(tm) : pxLeft(tm && tm.k === 'speech' ? tm : null))}</b></span>${PX.rec ? '<span class="pxrecpill"><i></i>REC <b id="pxRecT"></b></span>' : ''}</div>
        <button class="pxfull" data-px="full" title="${fs ? 'Exit full screen' : 'Full screen'}" aria-label="${fs ? 'Exit full screen' : 'Full screen'}">${PX_IC[fs ? 'exitfull' : 'full']}</button>
        <div class="pxgrid" id="pxTiles"></div>
        <div class="pxcount" id="pxCount" hidden></div>
        <div class="pxcap" id="pxCap" aria-live="polite" hidden></div>
      </div>
      <aside class="pxside" id="pxPanel" ${PX.panel ? '' : 'hidden'}></aside>
    </div>
    <div class="pxbar">
      <div class="pxbl"><b id="pxNow"></b><span>|</span><span>${esc(pxFmtCode(code))}</span></div>
      <div class="pxbc">
        ${pxGW() ? '' : pxBtn('mic', PX.local && !PX.mute ? 'mic' : 'micoff', PX.local ? (PX.mute ? 'Turn on microphone' : 'Turn off microphone') : 'Join the call with your microphone', PX.local && !PX.mute ? '' : 'off')}
        ${pxGW() ? '' : pxBtn('cam', vid && PX.cam ? 'cam' : 'camoff', vid && PX.cam ? 'Turn off camera' : 'Turn on camera', vid && PX.cam ? '' : 'off')}
        ${PX.role === 'W' && !PX.local ? pxBtn('listen', 'ear', PX.listen ? 'Watching and listening' : 'Watch and listen to the call', PX.listen ? 'on' : '', PX.listen ? 'disabled' : '') : ''}
        ${pxBtn('cc', 'cc', PX.cc ? 'Turn off captions' : 'Turn on captions', PX.cc ? 'on' : '')}
        ${pxG() ? '' : pxBtn(PX.rec ? 'recstop' : 'rec', 'rec', PX.rec ? 'Stop recording and save' : 'Record this round', PX.rec ? 'recon' : '')}
        ${PX.role === 'W' ? '' : pxBtn('go', running ? 'pause' : 'play', running ? 'Pause the speech timer (Space)' : 'Start the speech timer (Space)', running ? 'on' : '', over ? 'disabled' : '')}
        ${PX.role === 'W' ? '' : pxBtn('next', 'next', 'Next speech (→)')}
        ${pxG() ? '' : `<span class="pxsidewrap">${pxBtn('side', 'side', 'Side by side: the call beside the flow or a doc')}<span class="pxsidemenu" hidden><button data-px="sideflow">${PX_IC.flow} With the shared flow</button><button data-px="sidecut">${PX_IC.docs} With Docs</button></span></span>`}
        <button class="pxb end" data-px="leave" title="Leave the room" aria-label="Leave the room">${PX_IC.end}</button>
      </div>
      <div class="pxbr">
        ${pxG() ? '' : `<button class="pxb flat" data-pxpanel="share" title="Share: a link for viewers, or for debaters and judges, in any browser" aria-label="Share">${PX_IC.share}</button>`}
        <button class="pxb flat" data-pxpanel="people" title="People" aria-label="People">${PX_IC.people}<span class="pxbadge">${n}</span></button>
        <button class="pxb flat" data-pxpanel="chat" title="Chat" aria-label="Chat">${PX_IC.chat}${PX.unread ? `<span class="pxbadge">${PX.unread}</span>` : ''}</button>
        <button class="pxb flat" data-pxpanel="timer" title="Timer and speeches" aria-label="Timer and speeches">${PX_IC.timer}</button>
        <button class="pxb flat" data-pxpanel="docs" title="Round docs" aria-label="Round docs">${PX_IC.docs}${PX.docs.length ? `<span class="pxbadge">${PX.docs.length}</span>` : ''}</button>
        <button class="pxb flat" data-pxpanel="ballot" title="Ballot" aria-label="Ballot">${PX_IC.ballot}${st.ballot ? '<span class="pxbadge">✓</span>' : ''}</button>
        ${pxG() ? '' : `<button class="pxb flat" data-px="flow" title="Flow: yours, or one shared with the room" aria-label="Flow">${PX_IC.flow}</button>`}
        <button class="pxb flat" data-pxpanel="settings" title="Settings: mic, camera, speaker, where recordings save" aria-label="Settings">${PX_IC.gear}</button>
      </div>
    </div>
  </div>`;
}

function renderPractice() {
  const v = $('#v-practice'); if (!v) return;
  const inRoom = !!PX.code;
  v.classList.toggle('pxin', inRoom && !!PX.st);
  // in a call, redraw the bar and panel only: the video tiles stay put so nobody's picture blinks
  if (inRoom && PX.st && $('#pxMeet', v)) {
    const t = document.createElement('div'); t.innerHTML = pxRoomHTML();
    for (const sel of ['.pxtop', '.pxbar', '.pxfull']) $(sel, v).replaceWith($(sel, t));
    if (PX.panel !== 'settings' || $('#pxPanel', v).hidden) pxPanelPaint();
    pxTiles(); pxPaint(); return;
  }
  v.innerHTML = inRoom && PX.st ? pxRoomHTML() : `<header class="vh"><div><div class="lbl">Online, with your partner, the other team or a coach</div><h1>Practice rounds</h1></div></header>
    ${inRoom ? pxRoomHTML() : pxLobbyHTML()}`;
  if (inRoom && PX.st) { pxPanelPaint(); pxTiles(); }
  pxPaint();
}
RENDERERS.practice = renderPractice;

// the clocks, every quarter second, without drawing the page again; plus a small clock on other pages
function pxPaint() {
  const st = PX.st;
  let pill = $('#pxPill');
  if (!PX.code || !st) { pill && pill.remove(); return pxFloatClose(); }
  if (!PX.fid && PX.code && pxFindFlow()) pxApply(); // a flow someone shared arrived
  const F = pxF(), tm = st.tm, prep = tm && tm.k !== 'speech', left = prep ? pxLeft(tm) : st.cur >= F.speeches.length ? 0 : pxLeft(tm && tm.k === 'speech' ? tm : null);
  const label = prep ? (F.sides || ['Aff', 'Neg'])[tm.k === 'A' ? 0 : 1] + ' prep' : (pxSpeech() || ['Round over'])[0];
  // a minute left and time's up beep here too (flow.js's beeps; off with the Flow sound setting)
  const key = (tm ? tm.k + tm.at : '') + st.cur;
  if (tm && tm.run && PX.last && PX.last.key === key) { if (PX.last.left > 60000 && left <= 60000 && left > 0) beep(1); if (PX.last.left > 0 && left <= 0) beep(3); }
  PX.last = { key, left };
  const c = $('#pxClock'); if (c && !(st.cur >= F.speeches.length && !prep)) { c.textContent = pxMMSS(left); c.classList.toggle('low', !!tm && tm.run && left <= 30000); }
  for (const k of ['A', 'N']) { const el = $('#pxPrep' + k); if (el) el.textContent = pxMMSS(pxPrep(k)); }
  const rt = $('#pxRecT'); if (rt && PX.rec) rt.textContent = mmss((Date.now() - PX.rec.t0) / 1000);
  const now = $('#pxNow'); if (now) now.textContent = new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const low = !!tm && tm.run && left <= 30000, time = `<span class="lbl">Practice</span> ${esc(label)} <b>${pxMMSS(left)}</b>${PX.rec ? ' <span class="pxdot">●</span>' : ''}`;
  const inCall = !!(PX.local || PX.listen);
  if (!inCall) pxFloatClose();
  else if (pxFloat && !pxFloat.closed && pxFloat.document.body?.id === 'pxFloat') pxMiniPaint(time, low, pxFloat.document); // id: the page has loaded
  if (ui.view === 'practice') { pill && pill.remove(); pxMiniGone(); return; }
  if (inCall && !PX.miniMin) { pill && pill.remove(); return pxMiniPaint(time, low); }
  pxMiniGone();
  if (!pill) {
    pill = document.createElement('div'); pill.id = 'pxPill'; pill.className = 'pxpill';
    pill.onclick = e => { if (e.target.closest('.pxpup')) { PX.miniMin = false; return pxPaint(); } go('practice'); };
    document.body.appendChild(pill);
  }
  pill.innerHTML = `<button class="pxpgo" title="Back to the practice round">${time}</button>${inCall ? '<button class="pxpup" title="Show the call window" aria-label="Show the call window">⤢</button>' : ''}`;
  pill.classList.toggle('low', low);
}
// a small call window on every other page: up to two others (cameras first) and you; drag it by its top, minimize it to the clock
// side by side: on Flow and Docs the call sits in a column beside the page (unless you float it); elsewhere it floats (unless you dock it)
const pxDocked = () => innerWidth >= 700 && (S.settings.pxDock === true || (S.settings.pxDock !== false && ['flow', 'cut'].includes(ui.view)));
function pxMiniGone() { $('#pxMini')?.remove(); document.body.classList.remove('pxdock'); }
function pxSideBy(view) {
  if (!PX.local && !PX.listen) return toast('Join the call first (mic or camera), then open it side by side');
  if (S.settings.pxDock === false) { delete S.settings.pxDock; save(); }
  PX.miniMin = false;
  if (view === 'flow') { ui.flowId = (pxFlow() || pxMyFlow(true)).id; ui.sheetId = null; }
  go(view);
}
// Leave Podium in a call (minimize it, or cover it) and the same small window floats over the whole screen, as Meet's does.
// The app opens a window of its own for it (electron/main.js keeps it on top); Chrome and Edge use Picture-in-Picture.
let pxFloat = null;
function pxFloatClose() { pxFloat?.close(); pxFloat = null; }
function pxFloatSetup(w) {
  pxFloat = w;
  const fill = () => {
    const d = w.document;
    for (const a of document.documentElement.attributes) d.documentElement.setAttribute(a.name, a.value); // theme and look
    for (const el of $$('link[rel=stylesheet], style')) { const c = d.importNode(el, true); if (el.href) c.href = el.href; d.head.appendChild(c); }
    d.title = 'Podium call'; d.body.id = 'pxFloat'; pxPaint();
  };
  if (window.podiumApp) w.addEventListener('load', fill); else fill();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return pxFloatClose();
  if (!window.podiumApp || !(PX.local || PX.listen)) return;
  const w = window.open('./callpopout.html', 'podium-call', 'width=320,height=320'); if (w) pxFloatSetup(w);
});
// browsers only allow this from their own "you left the tab during a call" signal
try { if (window.documentPictureInPicture && !window.podiumApp) navigator.mediaSession.setActionHandler('enterpictureinpicture', async () => { if (PX.local || PX.listen) pxFloatSetup(await documentPictureInPicture.requestWindow({ width: 320, height: 320 })); }); } catch { }
addEventListener('pagehide', pxFloatClose);
function pxMiniPaint(time, low, doc = document) {
  const float = doc !== document;
  let w = doc.getElementById('pxMini');
  if (!w) {
    w = doc.createElement('div'); w.id = 'pxMini'; w.className = 'pxmw';
    w.innerHTML = `<div class="pxmh" title="Drag to move"><span class="pxmt"></span><button data-m="dock" class="pxmdock"></button><button data-m="min" title="Minimize" aria-label="Minimize">–</button><button data-m="back" title="Back to the round" aria-label="Back to the round">⤢</button></div><div class="pxmv"></div><div class="pxmb"></div>`;
    if (!float) try { const p = JSON.parse(localStorage.getItem('podium-pxmini') || 'null'); if (p) Object.assign(w.style, { left: Math.max(0, Math.min(innerWidth - 120, p.x)) / uiZoom() + 'px', top: Math.max(0, Math.min(innerHeight - 80, p.y)) / uiZoom() + 'px', right: 'auto', bottom: 'auto' }); } catch { }
    w.addEventListener('click', e => {
      const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return;
      if (m === 'min') { if (float) return pxFloatClose(); PX.miniMin = true; return pxPaint(); }
      if (m === 'dock') { S.settings.pxDock = !w.classList.contains('dock'); save(); w.dataset.sig = ''; return pxPaint(); }
      if (m === 'back') { if (float) { if (window.podiumApp?.show) podiumApp.show(); else window.focus(); pxFloatClose(); } return go('practice'); }
      if (m === 'mic' && PX.local) { PX.mute = !PX.mute; pxTick(!PX.mute); PX.local.getAudioTracks().forEach(t => { t.enabled = !PX.mute; }); pxMe(false); }
      if (m === 'cam' && PX.local && PX.local.getVideoTracks().length) { PX.cam = !PX.cam; PX.local.getVideoTracks().forEach(t => { t.enabled = PX.cam; }); pxMe(false); }
      w.dataset.sig = ''; if (ui.view === 'practice') renderPractice(); else pxPaint();
    });
    const h = $('.pxmh', w);
    h.addEventListener('pointerdown', e => {
      if (float || e.target.closest('button') || w.classList.contains('dock')) return;
      const z = uiZoom(), r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; h.setPointerCapture(e.pointerId);
      const mv = ev => Object.assign(w.style, { left: Math.max(0, Math.min(innerWidth - r.width, ev.clientX - dx)) / z + 'px', top: Math.max(0, Math.min(innerHeight - r.height, ev.clientY - dy)) / z + 'px', right: 'auto', bottom: 'auto' });
      const up = () => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); const b = w.getBoundingClientRect(); try { localStorage.setItem('podium-pxmini', JSON.stringify({ x: b.left, y: b.top })); } catch { } };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
    });
    doc.body.appendChild(w);
  }
  const dock = !float && pxDocked(); w.classList.toggle('dock', dock); if (!float) document.body.classList.toggle('pxdock', dock);
  const db = $('.pxmdock', w); db.textContent = dock ? '⧉' : '◫'; db.title = dock ? 'Float the call in a small window' : 'Side by side: the call in a column beside this page';
  $('.pxmt', w).innerHTML = time; w.classList.toggle('low', low);
  const others = pxPeople().filter(p => !p.me && p.call && !p.ls).sort((a, b) => (b.cam && PX.remote[b.id] ? 1 : 0) - (a.cam && PX.remote[a.id] ? 1 : 0)).slice(0, dock ? 6 : 2);
  const tiles = [...others.map(p => ({ ...p, s: PX.remote[p.id] })), ...(PX.local ? [{ id: SHARE_ME, name: shareName(), me: true, av: S.settings.avatar, cam: PX.cam, mute: PX.mute, s: PX.local }] : [])];
  const vid = PX.local && PX.local.getVideoTracks().length;
  const sig = tiles.map(t => [t.id, t.s ? t.s.id : '', t.cam, t.mute, t.name, (t.av || '').length].join(':')).join('|') + '/' + dock + !!vid + PX.cam + PX.mute + (S.settings.pxMirror === false);
  if (w.dataset.sig === sig) return; w.dataset.sig = sig;
  const v = $('.pxmv', w); v.dataset.n = tiles.length;
  // muted: the sound keeps playing from the room's own tiles
  v.innerHTML = tiles.length ? tiles.map(t => `<figure class="pxtile ${t.me ? 'me' : ''} ${t.cam && t.s && (!t.me || vid) ? 'cam' : ''} ${t.me && S.settings.pxMirror === false ? 'nomirror' : ''}" data-mt="${esc(t.id)}"><video autoplay playsinline muted></video><span class="pxav" aria-hidden="true">${pxAvInner(t)}</span><figcaption>${t.mute ? `<i class="pxmuted">${PX_IC.micoff}</i>` : ''}${esc(t.name)}${t.me ? ' (you)' : ''}</figcaption></figure>`).join('') : '<p class="note">Listening…</p>';
  for (const t of tiles) { const el = $(`[data-mt="${CSS.escape(t.id)}"] video`, v); if (el && t.s) { el.srcObject = t.s; el.play().catch(() => { }); } }
  $('.pxmb', w).innerHTML = PX.local ? `<button class="pxb ${PX.mute ? 'off' : ''}" data-m="mic" title="${PX.mute ? 'Turn on microphone' : 'Turn off microphone'}">${PX.mute ? PX_IC.micoff : PX_IC.mic}</button>${vid ? `<button class="pxb ${PX.cam ? '' : 'off'}" data-m="cam" title="${PX.cam ? 'Turn off camera' : 'Turn on camera'}">${PX.cam ? PX_IC.cam : PX_IC.camoff}</button>` : ''}` : '';
}
setInterval(pxPaint, 250);
setInterval(() => {
  if (!PX.code || !PX.st) return;
  shareSend(pxShare(PX.code), { t: 'pxhb' });
  for (const [id, p] of Object.entries(PX.people)) if (p.hb && Date.now() - p.seen > 16000) pxGone(id); // p.hb: only peers new enough to send the heartbeat
}, 5000);
// closing the tab or the app: tell the room right away (the heartbeat covers it if this doesn't get out in time)
addEventListener('pagehide', () => { if (PX.code) shareSend(pxShare(PX.code), { t: 'pxbye' }); });

document.addEventListener('click', e => {
  const v = e.target.closest('#v-practice'); if (!v) return;
  const px = e.target.closest('[data-px]')?.dataset.px, st = S.settings;
  const a = e.target.closest('[data-pxa]'); if (a) return pxAct(a.dataset.pxa);
  const sp = e.target.closest('[data-pxsp]'); if (sp) return pxAct(sp.dataset.pxsp);
  const rec = e.target.closest('[data-pxrec]'); if (rec) return pxOpenRec(rec.dataset.pxrec);
  const fl = e.target.closest('[data-pxflow]'); if (fl) { ui.flowId = fl.dataset.pxflow; return go('flow'); }
  const pg = e.target.closest('[data-pxgo]'); if (pg) return pxJoin(pg.dataset.pxgo, S.settings.pxRole || 'A');
  const pc = e.target.closest('[data-pxcopy]'); if (pc) return navigator.clipboard.writeText(pxLink(pc.dataset.pxcopy)).then(() => toast('Link copied'), () => toast(pxLink(pc.dataset.pxcopy)));
  const pu = e.target.closest('[data-pxunsched]'); if (pu) { S.practiceSched = pxScheds().filter(x => x.id !== pu.dataset.pxunsched); save(); return renderPractice(); }
  const sh = e.target.closest('[data-pxshare]'); if (sh) { const u = pxWebLink(PX.code, sh.dataset.pxshare); return navigator.clipboard.writeText(u).then(() => toast('Link copied'), () => toast(u)); }
  const sn = e.target.closest('[data-pxsend]'); if (sn) return navigator.share({ title: 'Podium practice round', text: sn.dataset.pxsend === 'W' ? 'Watch our practice round' : 'Join our practice round', url: pxWebLink(PX.code, sn.dataset.pxsend) }).catch(() => { });
  const sl = e.target.closest('[data-pxsel]'); if (sl) return sl.select();
  const pn = e.target.closest('[data-pxpanel]'); if (pn) { PX.panel = pn.dataset.pxpanel === PX.panel ? '' : pn.dataset.pxpanel; return pxPanelPaint(); }
  const dc = e.target.closest('[data-pxdoc]'); if (dc) return pxDocOpen(dc.dataset.pxdoc);
  const ds = e.target.closest('[data-pxdocsave]'); if (ds) return pxDocSave(ds.dataset.pxdocsave);
  const lk = e.target.closest('[data-seg=pxlock] button'); if (lk && PX.role === 'J') { pxSet(st => { st.locked = lk.dataset.v === 'locked'; }); toast(PX.st.locked ? 'Room locked: no new spectators can join' : 'Spectators can join again'); return pxPanelPaint(); }
  const kk = e.target.closest('[data-pxkick]'); if (kk) return pxKick(kk.dataset.pxkick);
  const dd = e.target.closest('[data-pxdocdel]'); if (dd) return pxDocDel(dd.dataset.pxdocdel);
  const so = e.target.closest('[data-seg=pxsounds] button'); if (so) { st.pxSounds = so.dataset.v !== 'off'; save(); if (st.pxSounds) pxChime(true); return; }
  const mr = e.target.closest('[data-seg=pxmirror] button'); if (mr) { st.pxMirror = mr.dataset.v !== 'off'; save(); return pxTiles(); }
  const del = e.target.closest('[data-pxdel]'); if (del) { const r = pxRounds().find(x => x.id === del.dataset.pxdel); if (r) undoable('Removed the practice round', ['practice'], () => { S.practice = pxRounds().filter(x => x !== r); renderPractice(); }); return; }
  const rb = e.target.closest('[data-seg=pxme] button'); if (rb) { PX.role = rb.dataset.v; pxRemember(); pxMe(false); return pxApply(); }
  const lr = e.target.closest('[data-seg=pxrole] button, [data-seg=pxrole2] button'); if (lr) { st.pxRole = lr.dataset.v; save(); return; }
  if (!px) return;
  const name = $('#pxName'); if (name && name.value.trim() !== (st.shareName || '')) { st.shareName = name.value.trim(); save(); }
  if (px === 'start') { const fmt = $('#pxFmt').value; st.pxFmt = fmt; save(); return pxStart(fmt, segVal($('[data-seg=pxrole]', v)) || 'A'); }
  if (px === 'join') return pxJoin($('#pxCode').value, segVal($('[data-seg=pxrole2]', v)) || 'A');
  if (px === 'leave') return pxLeave();
  if (px === 'copy') return navigator.clipboard.writeText(pxFmtCode(PX.code)).then(() => toast('Room code copied'), () => toast(pxFmtCode(PX.code)));
  if (px === 'flow') { PX.panel = PX.panel === 'flow' ? '' : 'flow'; return pxPanelPaint(); }
  if (px === 'myflow') return pxOpenFlow(pxMyFlow(true));
  if (px === 'roomflow') return pxOpenFlow(flows().find(x => x.share === pxShare(PX.code)));
  if (px === 'shareflow' || px === 'shareflowsplit') return pxShareFlow(px === 'shareflowsplit');
  if (px === 'unshareflow') return pxUnshareFlow();
  if (px === 'ballot') return pxBallotForm();
  if (px === 'mic') {
    if (!PX.local) return pxCallJoin(false);
    PX.mute = !PX.mute; pxTick(!PX.mute); PX.local.getAudioTracks().forEach(t => { t.enabled = !PX.mute; }); pxMe(false); return renderPractice();
  }
  if (px === 'cam') {
    if (!PX.local) return pxCallJoin(true);
    if (!PX.local.getVideoTracks().length) { const m = PX.mute; pxCallLeave(false); // the others hang up, then connect again with video
      return pxCallJoin(true).then(() => { if (m && PX.local) { PX.mute = true; PX.local.getAudioTracks().forEach(t => { t.enabled = false; }); pxMe(false); renderPractice(); } }); }
    PX.cam = !PX.cam; PX.local.getVideoTracks().forEach(t => { t.enabled = PX.cam; }); pxMe(false); return renderPractice();
  }
  if (px === 'go' || px === 'next') return pxAct(px);
  if (px === 'upload') { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.docx,.doc,.pdf,.txt,.md,.rtf'; i.onchange = () => pxDocUpload([...i.files]); return i.click(); }
  if (px === 'full') { const m = $('#pxMeet'); return document.fullscreenElement ? document.exitFullscreen().catch(() => { }) : m && m.requestFullscreen().catch(() => toast('Full screen isn’t allowed here')); }
  if (px === 'recdir' || px === 'recdirreset') return api('POST', './api/rec/folder', { kind: 'round', ...(px === 'recdirreset' ? { reset: true } : {}) }).then(r => { if (r.cancelled) return; if (r.error) return toast(r.error); toast('Round recordings now save to ' + r.roundDir); pxPanelPaint(); }).catch(e => toast(e.message));
  if (px === 'side') { const m = $('.pxsidemenu', v); m.hidden = !m.hidden; return; }
  if (px === 'sideflow') return pxSideBy('flow');
  if (px === 'sidecut') return pxSideBy('cut');
  if (px === 'cc') return PX.cc ? pxCcStop() : pxCcStart();
  if (px === 'listen') return pxListen();
  if (px === 'mictest') return pxMicTest();
  if (px === 'micplay') return pxMicPlay();
  if (px === 'spktest') return pxSpeakerTest();
  if (px === 'guest') return pxGuestJoin();
  if (px === 'rec') return pxRecCount();
  if (px === 'recstop') return pxRecStop();
});
document.addEventListener('change', e => {
  const t = e.target; if (!t.closest('#v-practice')) return;
  if (t.id === 'pxDocIn') return pxDocUpload([...t.files]);
  if (t.matches('[data-pxdev]')) { const k = t.dataset.pxdev; if (k === 'out') { S.settings.pxSpeaker = t.value; save(); $$('#pxTiles .pxtile:not(.me) video').forEach(v => v.setSinkId && v.setSinkId(t.value).catch(() => { })); return; } return pxSwitch(k, t.value); }
  if (t.matches('[data-pxname]')) { S.settings.shareName = t.value.trim(); save(); pxMe(false); pxTiles(); }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'pxChatF') { e.preventDefault(); const x = e.target.x.value.trim(); if (!x || !pxChatOK()) return;
    shareSend(pxShare(PX.code), { t: 'pxchat', x }); (PX.chat = PX.chat || []).push({ by: shareName(), x, at: Date.now(), me: true }); e.target.x.value = ''; return pxPanelPaint(); } if (e.target.id === 'pxSchedF') { e.preventDefault(); pxSchedule(e.target); } });
// a link from an invite (podium://practice/CODE in the app, join.html → app/#practice=CODE in the browser): open the room's
// code on the Join card, ready to pick a role and join
function pxFromLink(h) {
  const m = /^#practice=([A-Za-z0-9-]{3,12})(?:&as=([WJP]))?$/.exec(typeof h === 'string' ? h : location.hash); if (!m) return false;
  const code = shareNorm(m[1]).replace(/^PR/, '');
  history.replaceState(null, '', '#practice');
  if (m[2] && !PX.code) { PX.guest = { code, as: m[2] }; document.body.classList.add('pxguest'); go('practice'); setTimeout(() => $('#pxName')?.focus(), 80); return true; }
  if (PX.code === code) { go('practice'); return true; }
  go('practice');
  setTimeout(() => { const i = $('#pxCode'); if (!i) return; i.value = pxFmtCode(code); i.closest('.dyp').classList.add('pxhl'); i.focus(); toast('Pick your role, then press Join', 6000); }, 60);
  return true;
}
const PX_LINK_AT_START = /^#practice=/.test(location.hash) ? location.hash : ''; // read now: the app sets its own #page once it loads
addEventListener('hashchange', pxFromLink);
addEventListener('keydown', e => { if (pxG() && PX.guest && e.key === 'Enter' && e.target.id === 'pxName') { e.preventDefault(); return pxGuestJoin(); }
  if (pxG() && !e.target.closest('input,textarea,select,[contenteditable]')) { e.stopImmediatePropagation(); if (e.key === ' ' && !pxGW() && PX.st) { e.preventDefault(); pxAct('go'); } } }, true);
document.addEventListener('fullscreenchange', () => { if (ui.view === 'practice' && PX.code) renderPractice(); });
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

// a share link: open the join card as soon as the app has loaded (it sets its own #page then), not after 2.5 seconds
if (window.PX_GUEST && /&as=/.test(PX_LINK_AT_START)) { const t0 = Date.now(), w = () => location.hash !== PX_LINK_AT_START || Date.now() - t0 > 2400 ? pxFromLink(PX_LINK_AT_START) : setTimeout(w, 50); setTimeout(w, 50); }
// back in the room after Podium reloads (an update, a crash), if it was in the last few hours
setTimeout(() => {
  try {
    const k = JSON.parse(localStorage.getItem(PX_KEEP) || 'null');
    if (PX_LINK_AT_START && (PX.guest || PX.code || pxFromLink(PX_LINK_AT_START))) return;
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
