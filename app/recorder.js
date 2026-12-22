/* ================= Drills > Record: a speech recorder, like Photo Booth ================= */
// Record yourself with the camera and mic (or the mic only), watch it back, and every recording is saved
// straight to a folder on this computer (Documents/Podium/Drills, or a folder you choose; older copies used Movies/Videos 'Podium Recordings' on
// Windows, or a folder you choose). Nothing is uploaded anywhere and it uses no Claude.
const REC = { mode: null, stream: null, mr: null, chunks: [], t0: 0, civ: 0, list: null, sel: null, count: 0, saving: false, err: null, devs: { cams: [], mics: [] }, meter: null };
const recUA = navigator.userAgent, recMac = /Mac/.test(navigator.platform || recUA), recWin = /Win/.test(navigator.platform || recUA);
const recElectron = /Electron\//.test(recUA);
const recWeb = !!window.PODIUM_WEB; // the browser version keeps recordings in the browser, saved whole at the end
// Podium apps built before the recorder can't ask macOS for the camera, and macOS closes an app that tries.
const recOldApp = recElectron && recMac && !/PodiumMedia\//.test(recUA) && !window.podiumApp;
const recBridge = () => (window.podiumApp && window.podiumApp.media) || null;
// a small line under a problem, so it's clear what the computer said
function recDiag(e) {
  const st = REC.perm, bits = [];
  bits.push(recElectron ? 'Podium app' + (st && st.version ? ' ' + st.version : '') : 'browser');
  if (st) bits.push('camera: ' + st.camera, 'mic: ' + st.microphone);
  if (e && e.name) bits.push(e.name + (e.message ? ': ' + e.message : ''));
  return `<small class="recdiag">${esc(bits.join(' · '))}</small>`;
}
const recS = () => { const d = drS(); if (!d.rec) d.rec = { mode: 'video', countdown: true, mirror: true }; return d.rec; };
const recIc = (p, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const REC_IC = {
  cam: '<rect x="3" y="6" width="13" height="12" rx="1"/><path d="M16 10l5-3v10l-5-3"/>',
  mic: '<path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
};
const recSize = b => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? Math.round(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const recWhen = t => { const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return (today ? 'Today' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
const recUrl = n => { if (n.startsWith('team:')) { const t = teamRecs().find(x => 'team:' + x.id === n); return t ? recTeamUrl(t.file) : ''; } return './api/rec/file?name=' + encodeURIComponent(n); };
const recBase = n => n.replace(/\.[^.]+$/, '');

/* --- sharing recordings with your team --- */
// A recording is tens of megabytes, too much for the team sync relay. So sharing one copies the file into a "team
// folder", a folder you and your partner share in Dropbox, Google Drive or OneDrive, which your cloud app keeps the same
// on both computers. Team sync carries only what the recording is (name, speech, round, who shared it). Nothing is
// uploaded by Podium itself and you choose each recording you share.
const recTeamOn = () => typeof teamCode === 'function' && !!teamCode() && teamOn('recs');
const teamRecs = () => (S.teamRecs = S.teamRecs || []);
const recTeamSel = () => REC.sel && REC.sel.startsWith('team:') ? teamRecs().find(x => x.id === REC.sel.slice(5)) || null : null;
const recTeamUrl = f => './api/rec/file?team=1&name=' + encodeURIComponent(f);
const recTeamHas = r => !!(REC.team && REC.team.items.some(x => x.name === r.file));
const recSharedAs = n => { const id = (recMeta()[n] || {}).team; return id && teamRecs().find(x => x.id === id); };
async function recTeamLoad() {
  if (!recTeamOn() && !teamRecs().length) return;
  try { REC.team = await api('GET', './api/rec/team'); } catch { REC.team = { dir: '', items: [] }; }
}
// Team sync changed the shared list: look in the team folder again, then redraw.
async function recTeamRepaint() {
  await recTeamLoad();
  if (ui.view !== 'drills' || DR.tab !== 'rec' || (REC.mr && REC.mr.state === 'recording')) return;
  if (REC.sel && REC.sel.startsWith('team:')) { const t = recTeamSel(); if (!t || !recTeamHas(t)) return drBody(); }
  recSideRepaint();
}
// Only the list on the side, so a video that's playing keeps playing.
function recSideRepaint() {
  const side = $('.recside'); if (!side) return;
  const tmp = document.createElement('div'); tmp.innerHTML = recHTML(); const ns = $('.recside', tmp); if (ns) side.replaceWith(ns);
  recThPump();
}
function recTeamPick(then) {
  openDrawer(`<div class="lbl">Shared recordings</div><h2>Choose a team folder</h2>
    <p class="note">Recordings are too big to send through team sync, so Podium copies the ones you share into a folder you and your partner both have: a shared folder in Dropbox, Google Drive or OneDrive. Your cloud app moves the file. Team sync tells your partner what it is and who shared it.</p>
    <ol class="recsteps"><li>Make a folder in Dropbox, Google Drive or OneDrive and share it with your partner (or coach).</li><li>Make sure it’s on this computer (Dropbox and Google Drive for desktop do this).</li><li>Choose it here. Your partner chooses the same shared folder in their Podium.</li></ol>
    <div class="actions"><button class="btn solid" data-rtf="pick">Choose the folder…</button></div>`, 'rec');
  drawer.onclick = async e => {
    if (!e.target.closest('[data-rtf=pick]')) return;
    toast('Choose a folder in the window that opens…');
    const r = await api('POST', './api/rec/team-folder', {}).catch(e => ({ error: e.message }));
    if (r.cancelled) return; if (r.error) return toast(r.error);
    REC.team = r; closeDrawer(); toast('Team folder: ' + r.dir); if (then) then(); else if (DR.tab === 'rec') drBody();
  };
}
async function recShare(n) {
  if (!recTeamOn()) return toast('Turn on Team sync first (bottom of the sidebar)');
  if (!REC.team) await recTeamLoad();
  if (!REC.team || !REC.team.dir) return recTeamPick(() => recShare(n));
  if (recSharedAs(n)) return toast('Already shared');
  toast('Copying to the team folder…');
  const r = await api('POST', './api/rec/team-share', { name: n }).catch(e => ({ error: e.message }));
  if (r.error) return toast(r.error);
  const it = (REC.list && REC.list.items.find(x => x.name === n)) || {}, m = recMeta()[n] || {};
  const tr = { id: uid(), file: r.name, title: recBase(n), sp: m.sp || '', forLabel: recTargetLabel(m.for), size: it.size || 0, at: it.at || Date.now(), owner: shareName(), shared: Date.now() };
  teamRecs().unshift(tr); recMeta()[n] = { ...m, team: tr.id }; save();
  toast('Shared with your team. Your partner sees it once their cloud app has the file.');
  await recTeamLoad(); drBody();
}
async function recUnshare(tr) {
  if (!await pdAsk(`Stop sharing “${tr.title}”?`, { body: `It comes out of the team folder for everyone. ${tr.owner === shareName() ? 'Your own copy stays in your recordings.' : 'The copy on ' + tr.owner + '’s computer stays.'}`, ok: 'Stop sharing', danger: true })) return;
  const r = await api('POST', './api/rec/team-unshare', { name: tr.file }).catch(e => ({ error: e.message }));
  if (r.error) toast(r.error);
  S.teamRecs = teamRecs().filter(x => x !== tr);
  for (const v of Object.values(recMeta())) if (v.team === tr.id) delete v.team;
  save(); if (recTeamSel() === null && REC.sel && REC.sel.startsWith('team:')) REC.sel = null;
  await recTeamLoad(); drBody(); toast('No longer shared');
}

/* --- speech timer: the speech lengths of each format (the same ones the Flow uses), each one editable --- */
const recFmts = () => (typeof FLOW_FORMATS !== 'undefined' ? FLOW_FORMATS : { hs: { name: 'Policy', speeches: [['1AC', 8], ['CX', 3, 'cx'], ['1NC', 8], ['2AC', 8], ['2NC', 8], ['1NR', 5], ['1AR', 5], ['2NR', 5], ['2AR', 5]] } });
function recFmtKey() {
  const r = recS(), F = recFmts();
  if (r.fmt && F[r.fmt]) return r.fmt;
  const f = typeof flows === 'function' ? flows()[0] : null; // the format you flow in, to start
  return f && F[f.format] ? f.format : Object.keys(F)[0];
}
// The speech picked for the next recording, with its length in seconds (yours if you changed it).
function recSpeech() {
  const r = recS(), k = recFmtKey(), sp = (recFmts()[k].speeches || []).find(x => x[0] === r.sp);
  if (r.sp === 'custom') return { name: '', secs: r.customSecs || 300 };
  if (!sp) return null;
  const own = (r.lens || {})[k + '|' + sp[0]];
  return { name: sp[0].replace(/^CX of /, 'CX '), secs: own || sp[1] * 60, def: sp[1] * 60 };
}
const recParse = t => { const m = String(t).trim().match(/^(\d+)(?::(\d{1,2}))?$/); return m ? (m[2] !== undefined ? +m[1] * 60 + +m[2] : +m[1] * 60) : 0; };

/* --- attaching a recording to a drill or a round: kept in your saved data, by file name --- */
const recMeta = () => { const r = recS(); return (r.meta = r.meta || {}); };
function recTargets() {
  const out = [['', 'Nothing']];
  out.push(['__d', 'Drills', true], ...DR_DRILLS.map(d => ['d:' + d.id, d.name]));
  const ts = typeof tourns === 'function' ? tourns().slice(0, 12) : [];
  for (const t of ts) if ((t.rounds || []).length) { out.push(['__t' + t.id, t.name || 'Tournament', true]); for (const rd of t.rounds) out.push(['r:' + t.id + ':' + (rd.id || rd.name), rd.name]); }
  const fs = typeof flows === 'function' ? flows().slice(0, 20) : [];
  if (fs.length) { out.push(['__f', 'Flows', true]); for (const f of fs) out.push(['f:' + f.id, typeof flowTitle === 'function' ? flowTitle(f) : 'Flow']); }
  return out;
}
function recTargetLabel(v) {
  if (!v) return '';
  const [k, a, b] = v.split(':');
  if (k === 'd') { const d = DR_DRILLS.find(x => x.id === a); return d ? d.name : ''; }
  if (k === 'r') { const t = typeof tourns === 'function' && tourns().find(x => x.id === a); const rd = t && (t.rounds || []).find(x => (x.id || x.name) === b); return rd ? `${t.name} · ${rd.name}` : 'A deleted round'; }
  if (k === 'f') { const f = typeof flows === 'function' && flows().find(x => x.id === a); return f ? (typeof flowTitle === 'function' ? flowTitle(f) : 'Flow') : 'A deleted flow'; }
  return '';
}
function recTargetSelect(attr, val) {
  let html = '', open = false;
  for (const [v, l, group] of recTargets()) {
    if (group) { if (open) html += '</optgroup>'; html += `<optgroup label="${esc(l)}">`; open = true; continue; }
    html += `<option value="${esc(v)}" ${v === (val || '') ? 'selected' : ''}>${esc(l)}</option>`;
  }
  if (val && !html.includes(`value="${esc(val)}"`)) html += `<option value="${esc(val)}" selected>${esc(recTargetLabel(val))}</option>`;
  return `<select ${attr}>${open ? html + '</optgroup>' : html}</select>`;
}
const recTags = n => { const m = recMeta()[n]; if (!m) return ''; return [m.sp, recTargetLabel(m.for)].filter(Boolean).map(esc).join(' · '); };

// The best format this browser can record: MP4 plays everywhere (QuickTime, Windows, phones), WebM is the fallback.
function recType(video) {
  const tries = video
    ? [['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm']]
    : [['audio/mp4;codecs=mp4a.40.2', 'm4a'], ['audio/mp4', 'm4a'], ['audio/webm;codecs=opus', 'webm'], ['audio/webm', 'webm'], ['audio/ogg;codecs=opus', 'ogg']];
  // after MP4 recording stalled once on this computer, use WebM (it plays in Podium and in browsers)
  for (const [t, ext] of tries) if ((!recS().webm || !/mp4/.test(t)) && window.MediaRecorder && MediaRecorder.isTypeSupported(t)) return { type: t, ext };
  return { type: '', ext: video ? 'webm' : 'webm' };
}

/* --- thumbnails ---
// A still picture of each recording, made one at a time and kept on this computer. A live <video> per recording held one of
// the few connections the browser opens to Podium each, so the recording you'd just made, its playback and saving waited
// behind them and looked stuck. */
const REC_TH_KEY = 'podium-recthumbs';
const recThumbs = (() => { try { return JSON.parse(localStorage.getItem(REC_TH_KEY)) || {}; } catch { return {}; } })();
const recThKey = x => x.name + '|' + x.size;
function recThKeep(k, v) {
  delete recThumbs[k]; recThumbs[k] = v;
  const ks = Object.keys(recThumbs); for (const o of ks.slice(0, Math.max(0, ks.length - 120))) delete recThumbs[o];
  try { localStorage.setItem(REC_TH_KEY, JSON.stringify(recThumbs)); } catch { }
}
function recThHTML(x, i) {
  const th = recThumbs[recThKey(x)];
  if (x.audio || th === 'a') return `<span class="recth">${recIc(REC_IC.mic)}</span>`;
  if (th) return `<span class="recth"><img src="${th}" alt=""></span>`;
  return `<span class="recth" ${i < 60 ? `data-recthk="${esc(recThKey(x))}" data-recthn="${esc(x.name)}"` : ''}>${recIc(REC_IC.cam)}</span>`;
}
function recThGrab(name) {
  return new Promise(done => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.style.cssText = 'position:fixed;left:-9999px;top:0;width:160px;height:90px;opacity:0;pointer-events:none';
    let fin = false;
    const end = val => { if (fin) return; fin = true; clearTimeout(to); v.removeAttribute('src'); try { v.load(); } catch { } v.remove(); done(val); };
    const to = setTimeout(() => end(null), 10000);
    v.addEventListener('loadedmetadata', () => { if (!v.videoWidth) return end('a'); v.currentTime = isFinite(v.duration) && v.duration > 0 ? Math.min(0.5, v.duration / 2) : 0.5; });
    v.addEventListener('seeked', () => {
      try {
        const c = document.createElement('canvas'); c.width = 160; c.height = 90;
        const s = Math.max(160 / v.videoWidth, 90 / v.videoHeight), w = v.videoWidth * s, h = v.videoHeight * s;
        c.getContext('2d').drawImage(v, (160 - w) / 2, (90 - h) / 2, w, h); end(c.toDataURL('image/jpeg', 0.6));
      } catch { end(null); }
    }, { once: true });
    document.body.appendChild(v); v.src = recUrl(name);
  });
}
// Makes the missing ones, one at a time, and waits while you record, save or start watching one.
function recThPump() {
  clearTimeout(REC.thT);
  if (REC.thBusy || ui.view !== 'drills' || DR.tab !== 'rec') return;
  REC.thFail = REC.thFail || new Set();
  const el = $$('.recth[data-recthk]').find(e => !recThumbs[e.dataset.recthk] && !REC.thFail.has(e.dataset.recthk)); if (!el) return;
  const play = $('#recPlay');
  if ((REC.mr && REC.mr.state === 'recording') || REC.saving || REC.count || (REC.sel && play && play.readyState < 3 && !play.error)) { REC.thT = setTimeout(recThPump, 1000); return; }
  const k = el.dataset.recthk, n = el.dataset.recthn; REC.thBusy = true;
  recThGrab(n).then(th => {
    REC.thBusy = false;
    if (th) recThKeep(k, th); else REC.thFail.add(k);
    for (const e of $$('.recth[data-recthk]')) if (e.dataset.recthk === k && th) { e.removeAttribute('data-recthk'); e.innerHTML = th === 'a' ? recIc(REC_IC.mic) : `<img src="${th}" alt="">`; if (th === 'a') e.closest('.recitem')?.classList.add('aud'); }
    REC.thT = setTimeout(recThPump, 50);
  });
}

/* --- the page --- */
function recHTML() {
  const r = recS(), sel = REC.sel, rec = REC.mr && REC.mr.state === 'recording', tsel = recTeamSel(), tmiss = sel && sel.startsWith('team:') && (!tsel || !recTeamHas(tsel));
  const list = REC.list ? REC.list.items.filter(x => !REC.filter || (recMeta()[x.name] || {}).for === REC.filter) : null;
  return `<div class="rec">
    <div class="recmain">
      <div class="recstage ${sel ? 'play' : 'live'} ${r.mode === 'audio' ? 'aud' : ''} ${rec ? 'on' : ''}">
        <video id="recLive" class="${r.mirror ? 'mirror' : ''}" muted playsinline autoplay></video>
        <div class="recaudio" aria-hidden="true">${recIc(REC_IC.mic)}<div class="recmeter"><i id="recLvl"></i></div></div>
        <video id="recPlay" controls playsinline preload="metadata"></video>
        <div class="recmsg" id="recMsg" ${REC.err || tmiss ? '' : 'hidden'}>${!tmiss ? REC.err || '' : (!tsel ? 'This recording isn’t shared any more.' : !REC.team || !REC.team.dir ? `<b>${esc(tsel.owner || 'Your partner')} shared this recording.</b> To watch it, choose the folder you share with them in Dropbox, Google Drive or OneDrive. <br><button class="btn solid" data-rec="teampick">Choose the team folder…</button>` : `<b>${esc(tsel.file)}</b> isn’t in your team folder yet. If ${esc(tsel.owner || 'your partner')} just shared it, your cloud app may still be downloading it. <br><button class="btn" data-rec="teamrefresh">Check again</button><button class="btn" data-rec="teamfolder">Open the team folder</button>`)}</div>
        <div class="reccount" id="recCount" hidden></div>
        <div class="reccap" id="recCap" aria-live="polite" hidden></div>
        <div class="recclock" id="recClock" ${rec || (!sel && recSpeech()) ? '' : 'hidden'}><i></i><b>${!rec && recSpeech() ? drFmt(recSpeech().secs) : '0:00'}</b><span id="recClockOf">${recSpeech() ? esc(recSpeech().name || 'Speech') : ''}</span></div>
      </div>
      ${sel && sel.startsWith('team:') ? `<div class="recbar">
          <button class="btn" data-rec="live">‹ Back to recording</button>
          <b class="recname" title="${esc(tsel ? tsel.file : '')}">${esc(tsel ? tsel.title : 'Shared recording')}</b>
          ${tsel ? `<span class="lbl">Shared by ${esc(tsel.owner || 'your partner')}${tsel.forLabel ? ' · ' + esc(tsel.forLabel) : ''}</span>` : ''}
          <span class="grow"></span>
          ${tsel && recTeamHas(tsel) ? `<button class="btn" data-rec="teamreveal">${recMac ? 'Show in Finder' : recWin ? 'Show in Explorer' : 'Show in folder'}</button>` : ''}
          ${tsel ? '<button class="btn" data-rec="unshare">Stop sharing</button>' : ''}
        </div>` : sel ? `<div class="recbar">
          <button class="btn" data-rec="live">‹ Back to recording</button>
          <b class="recname" title="${esc(sel)}">${esc(recBase(sel))}</b>
          <label class="recfor"><span class="lbl">For</span>${recTargetSelect('data-recfor="sel"', (recMeta()[sel] || {}).for)}</label>
          <span class="grow"></span>
          ${recTeamOn() || recSharedAs(sel) ? (recSharedAs(sel) ? '<button class="btn" data-rec="unshare">Shared ✓ · Stop sharing</button>' : '<button class="btn" data-rec="share" title="Copy it to the folder you share with your team">Share with team</button>') : ''}
          <button class="btn" data-rec="rename">Rename</button>
          <button class="btn" data-rec="reveal">${recMac ? 'Show in Finder' : recWin ? 'Show in Explorer' : 'Show in folder'}</button>
          <button class="btn danger" data-rec="del">Delete</button>
        </div>${recReviewHTML(sel)}` : `<div class="recbar">
          ${seg('recmode', [['video', recIc(REC_IC.cam) + ' Camera + mic'], ['audio', recIc(REC_IC.mic) + ' Mic only']], r.mode)}
          <span class="grow"></span>
          <button class="recbtn ${rec ? 'on' : ''}" data-rec="go" ${recOldApp ? 'disabled' : ''} title="${rec ? 'Stop' : 'Record'} (Space)" aria-label="${rec ? 'Stop recording' : 'Start recording'}"><i></i></button>
          <span class="grow"></span>
          <span class="recopts">
            <label class="chk"><input type="checkbox" data-recopt="countdown" ${r.countdown ? 'checked' : ''}> 3-second countdown</label>
            <label class="chk" title="Beeps for the countdown, start, stop, saved and time warnings"><input type="checkbox" data-recopt="sounds" ${r.sounds !== false ? 'checked' : ''}> Sounds</label>
            ${r.mode === 'video' ? `<label class="chk"><input type="checkbox" data-recopt="mirror" ${r.mirror ? 'checked' : ''}> Mirror</label>` : ''}
            <label class="chk" title="Writes out what you say as you record. Runs on this computer, no Claude."><input type="checkbox" data-recopt="tx" ${r.tx ? 'checked' : ''} ${rec ? 'disabled' : ''}> Live transcript</label>
            ${r.tx ? `<label class="chk" title="Shows what you say as captions over the video while you record"><input type="checkbox" data-recopt="cc" ${r.cc ? 'checked' : ''}> Captions</label>` : ''}
          </span>
        </div>
        <div class="recdevs">
          <label><span class="lbl">Speech</span><select data-recset="fmt">${Object.entries(recFmts()).map(([k, f]) => `<option value="${k}" ${k === recFmtKey() ? 'selected' : ''}>${esc(f.name.replace(/\s*\(.*\)$/, ''))}</option>`).join('')}</select></label>
          <label><span class="lbl">&nbsp;</span><select data-recset="sp"><option value="">No timer</option>${(recFmts()[recFmtKey()].speeches || []).map(([n, m]) => `<option value="${esc(n)}" ${n === r.sp ? 'selected' : ''}>${esc(n.replace(/^CX of /, 'CX '))} · ${drFmt(((r.lens || {})[recFmtKey() + '|' + n]) || m * 60)}</option>`).join('')}<option value="custom" ${r.sp === 'custom' ? 'selected' : ''}>Other length…</option></select></label>
          ${recSpeech() ? `<label><span class="lbl">Length</span><input data-recset="len" value="${drFmt(recSpeech().secs)}" size="5" aria-label="Speech length, m:ss"></label>
            <label class="chk recstopat"><input type="checkbox" data-recopt="stopAt" ${r.stopAt ? 'checked' : ''}> Stop at time</label>` : ''}
          <label><span class="lbl">For</span>${recTargetSelect('data-recfor="next"', r.for)}</label>
        </div>
        <div class="recdevs">
          ${r.mode === 'video' && REC.devs.cams.length > 1 ? `<label><span class="lbl">Camera</span><select data-recdev="cam">${REC.devs.cams.map(d => `<option value="${esc(d.deviceId)}" ${d.deviceId === r.cam ? 'selected' : ''}>${esc(d.label || 'Camera')}</option>`).join('')}</select></label>` : ''}
          ${REC.devs.mics.length > 1 ? `<label><span class="lbl">Microphone</span><select data-recdev="mic">${REC.devs.mics.map(d => `<option value="${esc(d.deviceId)}" ${d.deviceId === r.mic ? 'selected' : ''}>${esc(d.label || 'Microphone')}</option>`).join('')}</select></label>` : ''}
        </div>${r.tx || (rec && REC.tx) ? txHTML() : ''}`}
      <p class="note">${REC.saving ? 'Saving…' : sel ? 'Space plays and pauses, M marks the moment. Recordings are files on your computer, so you can also open them in QuickTime, Photos or any video player.' : 'Press the red button or Space to record, and again to stop. Each recording saves itself to your computer and plays right back. Nothing is uploaded.'}</p>
    </div>
    <aside class="recside">
      ${recTeamOn() || teamRecs().length ? `<div class="lbl h">Shared with your team${teamRecs().length ? ' · ' + teamRecs().length : ''}</div>
      <div class="reclist recteam">${!teamRecs().length ? '<p class="note">Nothing shared yet. Pick one of your recordings and press Share with team.</p>'
        : teamRecs().slice(0, 100).map(x => `<button class="recitem ${'team:' + x.id === sel ? 'on' : ''} ${recTeamHas(x) ? '' : 'miss'}" data-recsel="team:${esc(x.id)}">
            <span class="recth">${recIc(/\.(m4a|ogg)$/i.test(x.file) ? REC_IC.mic : REC_IC.cam)}</span>
            <span class="recmeta"><b>${esc(x.title)}</b><span class="rectag">${[x.owner ? 'by ' + x.owner : '', x.sp, x.forLabel].filter(Boolean).map(esc).join(' · ')}</span><span class="lbl">${recWhen(x.at)}${x.size ? ' · ' + recSize(x.size) : ''}${REC.team && REC.team.dir && !recTeamHas(x) ? ' · not here yet' : ''}</span></span></button>`).join('')}</div>
      <div class="recdir"><span class="lbl">Team folder</span>${REC.team && REC.team.dir ? `<code title="${esc(REC.team.dir)}">${esc(REC.team.dir)}</code>
        <div class="actions"><button class="link" data-rec="teamfolder">Open folder</button><button class="link" data-rec="teampick">Change…</button></div>` : '<div class="actions"><button class="link" data-rec="teampick">Choose a shared folder…</button></div>'}</div>` : ''}
      <div class="lbl h">Recordings${list ? ' · ' + (REC.filter ? list.filter(x => (recMeta()[x.name] || {}).for === REC.filter).length + ' of ' : '') + REC.list.items.length : ''}</div>
      ${REC.list && REC.list.items.some(x => (recMeta()[x.name] || {}).for) ? `<label class="recfilter"><span class="lbl">Show</span><select data-recfilter>${['', ...new Set(REC.list.items.map(x => (recMeta()[x.name] || {}).for).filter(Boolean))].map(v => `<option value="${esc(v)}" ${v === (REC.filter || '') ? 'selected' : ''}>${v ? esc(recTargetLabel(v)) : 'All recordings'}</option>`).join('')}</select></label>` : ''}
      <div class="reclist">${!list ? '<p class="note">Loading…</p>' : REC.listErr ? `<p class="note">Couldn’t list your recordings (${esc(REC.listErr)}). <button class="link" data-rec="relist">Try again</button></p>` : !list.length ? '<p class="note">Nothing yet. Your recordings show up here.</p>'
        : list.slice(0, 200).map((x, i) => `<button class="recitem ${x.name === sel ? 'on' : ''} ${x.audio ? 'aud' : ''}" data-recsel="${esc(x.name)}">
            ${recThHTML(x, i)}
            <span class="recmeta"><b>${esc(recBase(x.name))}</b>${recSharedAs(x.name) ? '<span class="rectag">Shared with team</span>' : ''}${recTags(x.name) ? `<span class="rectag">${recTags(x.name)}</span>` : ''}<span class="lbl">${recWhen(x.at)} · ${recSize(x.size)}</span></span></button>`).join('')}</div>
      ${REC.list ? `<div class="recdir"><span class="lbl">Saved in</span><code title="${esc(REC.list.dir)}">${esc(REC.list.dir)}</code>
        <div class="actions"><button class="link" data-rec="folder">Open folder</button><button class="link" data-rec="pick">Change…</button>${REC.list.custom ? '<button class="link" data-rec="unpick">Use Podium’s Drills folder</button>' : ''}</div></div>` : ''}
      ${recWpmChart()}
    </aside>
  </div>`;
}

/* --- speech review: notes at moments in a recording, and words per minute --- */
const REC_QUICK = ['Dropped arg', 'Unclear', 'Filler words', 'Too slow', 'Lost my place', 'Good'];
const recFmtT = t => drFmt(Math.floor(t || 0));
const recDurOf = n => { const m = recMeta()[n]; return (m && m.dur) || 0; };
// the length of a recording, kept once the player knows it (WebM files only learn it at the end)
function recDur(play) {
  const d = play.duration; if (!REC.sel || !isFinite(d) || !d) return;
  const m = recMeta(), cur = m[REC.sel] || {};
  if (Math.abs((cur.dur || 0) - d) > 0.5) { cur.dur = Math.round(d * 10) / 10; m[REC.sel] = cur; save(); recPaintReview(); }
}
function recReviewHTML(n) {
  const m = recMeta()[n] || {}, marks = (m.marks || []).slice().sort((a, b) => a.t - b.t), dur = m.dur || 0;
  const wpm = m.words && dur ? Math.round(m.words / (dur / 60)) : m.wpm || 0;
  return `<div class="recreview" id="recReview">
    <div class="rectl" aria-label="Marks on the timeline"><i id="recHead"></i>${dur ? marks.map(x => `<button class="rectick" style="left:${Math.min(100, x.t / dur * 100)}%" data-recseek="${x.t}" title="${recFmtT(x.t)} ${esc(x.note || '')}"></button>`).join('') : ''}</div>
    <div class="recmarkbar">
      <button class="btn solid" data-rec="mark" title="Mark this moment (M)">+ Mark <kbd>M</kbd></button>
      ${REC_QUICK.map(q => `<button class="btn" data-recquick="${esc(q)}">${esc(q)}</button>`).join('')}
    </div>
    ${marks.length ? `<ol class="recmarks">${marks.map(x => { const i = (m.marks || []).indexOf(x); return `<li><button class="link" data-recseek="${x.t}">${recFmtT(x.t)}</button><input data-recnote="${i}" value="${esc(x.note || '')}" placeholder="What happened here?" aria-label="Note at ${recFmtT(x.t)}"><button class="link" data-recunmark="${i}" aria-label="Remove this mark">×</button></li>`; }).join('')}</ol>` : '<p class="note">Mark moments to look at again: press M (or a button above) while it plays. M while recording marks the moment too.</p>'}
    ${m.transcript ? `<details class="rectxsaved"><summary><span class="lbl">Transcript · ${txWords(m.transcript)} words</span></summary><p>${esc(m.transcript)}</p><div class="actions"><button class="link" data-rec="txcopy">Copy</button><button class="link" data-rec="txdel">Delete transcript</button></div></details>` : ''}
    <div class="recwpm"><label><span class="lbl">Words in this speech</span><input data-recwords value="${m.words || ''}" inputmode="numeric" placeholder="e.g. 1450" size="7"></label>
      <label><span class="lbl">or words a minute</span><input data-recwpm value="${!m.words && m.wpm ? m.wpm : ''}" inputmode="numeric" placeholder="e.g. 290" size="5"></label>
      <span class="recwpmv">${wpm ? `<b>${wpm}</b> wpm${dur ? ' over ' + recFmtT(dur) : ''}` : dur ? 'Length ' + recFmtT(dur) : ''}</span></div>
  </div>`;
}
function recPaintReview() { const el = $('#recReview'); if (el && REC.sel) { const t = document.createElement('div'); t.innerHTML = recReviewHTML(REC.sel); el.replaceWith(t.firstElementChild); } }
function recMark(note) {
  if (REC.mr && REC.mr.state === 'recording') { REC.liveMarks.push({ t: Math.round((Date.now() - REC.t0) / 100) / 10, note: note || '' }); toast('Marked ' + drFmt((Date.now() - REC.t0) / 1000)); return; }
  const p = $('#recPlay'); if (!REC.sel || !p) return;
  const m = recMeta(), cur = m[REC.sel] || {}; cur.marks = cur.marks || [];
  cur.marks.push({ t: Math.round(p.currentTime * 10) / 10, note: note || '' }); m[REC.sel] = cur; save();
  recPaintReview();
  if (!note) { const ins = $$('#recReview [data-recnote]'), last = ins.find(x => +x.dataset.recnote === cur.marks.length - 1); if (last) last.focus(); }
}
// words a minute over time: your WPM tests and the speeches you've given a word count
function recWpmChart() {
  const tests = (drS().tests || []).map(x => ({ at: x.at, wpm: x.wpm, k: 't' }));
  const items = REC.list ? REC.list.items : [];
  const sp = Object.entries(recMeta()).map(([n, m]) => { const w = m.words && m.dur ? Math.round(m.words / (m.dur / 60)) : m.wpm; const it = items.find(x => x.name === n); return w && it ? { at: it.at, wpm: w, k: 's', n } : null; }).filter(Boolean);
  const pts = [...tests, ...sp].sort((a, b) => a.at - b.at).slice(-40);
  if (pts.length < 2) return pts.length ? '' : '';
  const W = 280, H = 120, P = 22, t0 = pts[0].at, t1 = pts[pts.length - 1].at || t0 + 1, lo = Math.min(...pts.map(x => x.wpm)), hi = Math.max(...pts.map(x => x.wpm));
  const y0 = Math.max(0, Math.floor((lo - 20) / 50) * 50), y1 = Math.ceil((hi + 20) / 50) * 50;
  const X = a => P + (t1 === t0 ? 0.5 : (a - t0) / (t1 - t0)) * (W - P - 6), Y = w => 6 + (1 - (w - y0) / (y1 - y0)) * (H - 24);
  const line = k => { const s = pts.filter(x => x.k === k); return s.length > 1 ? `<polyline points="${s.map(x => X(x.at).toFixed(1) + ',' + Y(x.wpm).toFixed(1)).join(' ')}"/>` : ''; };
  return `<div class="recchart"><div class="lbl h">Words a minute</div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Words a minute over time">
      <line class="ax" x1="${P}" x2="${W - 4}" y1="${Y(y0)}" y2="${Y(y0)}"/><text x="${P - 4}" y="${Y(y1) + 4}" text-anchor="end">${y1}</text><text x="${P - 4}" y="${Y(y0)}" text-anchor="end">${y0}</text>
      <g class="ln t">${line('t')}</g><g class="ln s">${line('s')}</g>
      ${pts.map(x => x.k === 't' ? `<circle class="t" cx="${X(x.at).toFixed(1)}" cy="${Y(x.wpm).toFixed(1)}" r="2.5"><title>WPM test · ${x.wpm} · ${new Date(x.at).toLocaleDateString()}</title></circle>` : `<rect class="s" x="${(X(x.at) - 3).toFixed(1)}" y="${(Y(x.wpm) - 3).toFixed(1)}" width="6" height="6"><title>${esc(recBase(x.n))} · ${x.wpm} wpm</title></rect>`).join('')}
    </svg><div class="reckey"><span><i class="t"></i>WPM tests</span><span><i class="s"></i>Speeches</span></div></div>`;
}

// After the page is drawn (or redrawn): hook the camera and the player back up.
function recMount() {
  const live = $('#recLive'), play = $('#recPlay'); if (!live) return;
  // The player that was there before this redraw lets go of its file, and the same recording carries on where it was.
  const old = REC.playEl; let resume = null;
  if (old && old !== play) { if (REC.sel && old.dataset.n === REC.sel && old.currentTime) resume = { t: old.currentTime, on: !old.paused }; old.pause(); old.removeAttribute('src'); try { old.load(); } catch { } }
  REC.playEl = play;
  if (REC.sel) {
    play.dataset.n = REC.sel; play.src = recUrl(REC.sel);
    play.addEventListener('loadedmetadata', () => { if (!play.videoWidth) play.parentElement.classList.add('paud'); recDur(play); if (resume) { play.currentTime = resume.t; if (resume.on) play.play().catch(() => { }); } }, { once: true });
    play.addEventListener('durationchange', () => recDur(play));
    play.addEventListener('timeupdate', () => { const h = $('#recHead'), d = recDurOf(REC.sel); if (h && d) h.style.left = Math.min(100, play.currentTime / d * 100) + '%'; });
  }
  if (REC.stream) live.srcObject = REC.stream;
  if (!REC.list) recLoad(); else if (!REC.team && recTeamOn()) recTeamLoad().then(recSideRepaint);
  recThPump();
  // Usually the new app is installed but the old one is still running: on a Mac, closing the window doesn't quit it.
  if (recOldApp) {
    // the app's own version is in its user agent ("Podium/2.3.1"), which tells which copy is running
    const v = (recUA.match(/Podium\/(\d+\.\d+\.\d+)/) || [])[1];
    return recMsg(`<b>This window is ${v ? 'Podium app ' + esc(v) : 'an older Podium app'}</b>, which can’t ask macOS for the camera (that needs app 2.3.2 or newer). Your Mac is opening an old copy of Podium:
      <ol class="recsteps"><li>Quit Podium (<kbd>⌘Q</kbd>).</li><li>Eject any Podium disk images in Finder’s sidebar, and drag any other Podium apps (in Downloads or on the Desktop) to the Trash.</li><li><a href="https://github.com/parkerhuynh/Podium/releases/latest" target="_blank" rel="noopener">Download the newest app</a>, drag it into <b>Applications</b>, replace the old one, and open it from Applications. If the Dock icon still opens the old one, remove it from the Dock and add the new one.</li></ol>` + recDiag());
  }
  if (!REC.sel || (REC.mr && REC.mr.state === 'recording')) recPreview();
  recClock();
}
function recMsg(html) { REC.err = html || null; const m = $('#recMsg'); if (m) { m.innerHTML = html || ''; m.hidden = !html; } }

// An API call that gives up after a while instead of leaving the page waiting (and says so).
async function recApiT(method, url, body, ms) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(ms) })
    .catch(e => { throw new Error(e.name === 'TimeoutError' || e.name === 'AbortError' ? 'Podium didn’t answer in time' : e.message); });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j;
}
async function recLoad() {
  try { REC.list = await recApiT('GET', './api/rec/list', null, 15000); REC.listErr = null; } catch (e) { REC.list = { dir: '', items: [] }; REC.listErr = e.message; }
  await recTeamLoad();
  if (DR.tab !== 'rec' || ui.view !== 'drills') return;
  if ($('.recside') && $('#recPlay')) recSideRepaint(); else drBody();
}

/* --- camera and mic --- */
async function recPreview() {
  const r = recS(), want = r.mode + '|' + (r.cam || '') + '|' + (r.mic || '');
  if (REC.stream && REC.mode === want && REC.stream.getTracks().every(t => t.readyState === 'live')) { const v = $('#recLive'); if (v && v.srcObject !== REC.stream) v.srcObject = REC.stream; return; }
  if (REC.mr && REC.mr.state === 'recording') return;
  if (REC.req && REC.req.want === want) return; // already asking for this camera
  recOff();
  // Each request has a ticket: if the page was redrawn, the mode changed or you left while the camera was
  // starting, the late camera is stopped at once instead of staying on in the background.
  const req = REC.req = { want }, stale = () => REC.req !== req || DR.tab !== 'rec' || ui.view !== 'drills' || document.hidden;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return recMsg('This browser can’t record. Open Podium in Chrome, Edge or the Podium app.');
  recMsg('');
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: true, ...(r.mic ? { deviceId: { ideal: r.mic } } : {}) };
  const video = r.mode === 'video' ? { width: { ideal: 1280 }, height: { ideal: 720 }, ...(r.cam ? { deviceId: { ideal: r.cam } } : {}) } : false;
  REC.mode = want;
  // In the Podium app, ask the computer first: on a Mac this is what makes macOS show its question,
  // and it says if the camera or mic was turned off for Podium earlier.
  const br = recBridge(), kinds = r.mode === 'video' ? ['microphone', 'camera'] : ['microphone'];
  if (br) {
    try { REC.perm = await br.ask(kinds); } catch { REC.perm = null; }
    const st = REC.perm, off = st && st.platform === 'darwin' ? kinds.filter(k => st[k] === 'denied' || st[k] === 'restricted') : [];
    if (stale()) { if (REC.req === req) REC.req = null; return; }
    if (off.length) { REC.mode = null; REC.req = null; return recMsg(recDenied(off)); }
  }
  let stream, settled = false;
  const slow = setTimeout(() => { if (!settled && REC.mode === want) recMsg(`Still waiting for the ${r.mode === 'video' ? 'camera' : 'microphone'}. If ${recMac ? 'macOS' : recWin ? 'Windows' : 'your browser'} asked a question, answer it (it may be behind this window). <button class="link" data-rec="retry">Try again</button>` + recDiag()); }, 8000);
  try { stream = await navigator.mediaDevices.getUserMedia({ audio, video }); }
  catch (e) { settled = true; clearTimeout(slow); if (REC.req !== req) return; REC.req = null; REC.mode = null; if (br) { try { REC.perm = await br.status(); } catch { } } return recMsg(recErr(e, r.mode === 'video') + recDiag(e)); }
  settled = true; clearTimeout(slow); if (REC.err) recMsg('');
  if (stale()) { stream.getTracks().forEach(t => t.stop()); if (REC.req === req) { REC.req = null; REC.mode = null; } return; }
  REC.req = null;
  REC.stream = stream;
  const v = $('#recLive'); if (v) v.srcObject = stream;
  recMeter(stream);
  // the device lists have names only once access is allowed
  try {
    const all = await navigator.mediaDevices.enumerateDevices(), had = REC.devs.cams.length + ':' + REC.devs.mics.length;
    REC.devs = { cams: all.filter(d => d.kind === 'videoinput'), mics: all.filter(d => d.kind === 'audioinput') };
    const vt = stream.getVideoTracks()[0], at = stream.getAudioTracks()[0];
    if (vt && !r.cam) r.cam = vt.getSettings().deviceId; if (at && !r.mic) r.mic = at.getSettings().deviceId;
    if (had !== REC.devs.cams.length + ':' + REC.devs.mics.length && !REC.sel) { const d = $('.recdevs'); if (d) { const tmp = document.createElement('div'); tmp.innerHTML = recHTML(); const nd = $('.recdevs', tmp); if (nd) d.replaceWith(nd); } }
  } catch { }
}
function recDenied(off) {
  const cam = off.includes('camera'), what = cam && off.includes('microphone') ? 'camera and microphone are' : cam ? 'camera is' : 'microphone is';
  return `<b>Podium’s ${what} turned off in macOS.</b> Press <b>Ask again</b> and say OK when macOS asks. If nothing appears, open Privacy settings, turn Podium on under ${cam ? 'Camera and Microphone' : 'Microphone'}, then quit Podium (<kbd>⌘Q</kbd>) and open it again.
    <br><button class="btn solid" data-rec="resetperm">Ask again</button><button class="btn" data-recurl="x-apple.systempreferences:com.apple.preference.security?Privacy_${cam ? 'Camera' : 'Microphone'}">Open Privacy settings</button>` + recDiag();
}
function recErr(e, video) {
  const what = video ? 'camera and microphone' : 'microphone', n = e && e.name;
  const btn = (url, label) => recElectron ? ` <button class="btn" data-recurl="${url}">${label}</button>` : '';
  if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') {
    if (recElectron && recMac) return `Podium isn’t allowed to use your ${what}. Open System Settings › Privacy &amp; Security › ${video ? 'Camera (and Microphone)' : 'Microphone'}, turn on Podium, then quit Podium and open it again.` + btn(video ? 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera' : 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone', 'Open Privacy settings');
    if (recElectron && recWin) return `Windows is blocking your ${what}. In Settings › Privacy &amp; security › ${video ? 'Camera' : 'Microphone'}, turn on “Let desktop apps access your ${video ? 'camera' : 'microphone'}”, then try again.` + btn(video ? 'ms-settings:privacy-webcam' : 'ms-settings:privacy-microphone', 'Open Privacy settings') + ' <button class="btn" data-rec="retry">Try again</button>';
    return `Your browser blocked the ${what}. Click the camera icon in the address bar, allow it, then <button class="link" data-rec="retry">try again</button>.`;
  }
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return video ? 'No camera found. Plug one in, or switch to Mic only.' : 'No microphone found. Plug one in and <button class="link" data-rec="retry">try again</button>.';
  if (n === 'NotReadableError' || n === 'AbortError') return `Another app is using your ${video ? 'camera' : 'microphone'} (Zoom, FaceTime, Teams…). Close it, then <button class="link" data-rec="retry">try again</button>.`;
  return 'Couldn’t start recording: ' + esc((e && e.message) || String(e)) + ' <button class="link" data-rec="retry">Try again</button>';
}
// a level bar so you can see the mic hears you
function recMeter(stream) {
  try {
    if (!stream.getAudioTracks().length) return;
    const A = window.AudioContext || window.webkitAudioContext, c = new A(), an = c.createAnalyser(); an.fftSize = 512;
    c.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const tick = () => {
      if (REC.meter !== m) return;
      an.getByteTimeDomainData(buf); let peak = 0; for (const x of buf) peak = Math.max(peak, Math.abs(x - 128));
      const el = $('#recLvl'); if (el) el.style.width = Math.min(100, peak / 90 * 100) + '%';
      requestAnimationFrame(tick);
    };
    const m = REC.meter = { c }; tick();
  } catch { }
}
// Let go of the camera and mic (the light goes off). A recording in progress is stopped and saved first.
function recOff() {
  if (REC.mr && REC.mr.state === 'recording') recStop();
  if (REC.stream) REC.stream.getTracks().forEach(t => t.stop());
  REC.stream = null; REC.mode = null; REC.req = null; // a camera still starting is stopped when it arrives
  const v = $('#recLive'); if (v) v.srcObject = null;
  if (REC.meter) { try { REC.meter.c.close(); } catch { } REC.meter = null; }
  clearInterval(REC.cdi); REC.count = 0;
}

/* --- live transcript: the words you say, written out as you record. No Claude: the browser version uses the browser's
   own speech recognition; the app uses a small speech model (Whisper tiny) that runs on this computer. --- */
const txWebSR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const txEngine = () => recWeb ? (txWebSR() ? 'web' : '') : 'local';
const txWords = t => (String(t || '').match(/[A-Za-z0-9’']+/g) || []).length;
let TXI = null; REC.txS = {}; // whether the speech model is downloaded: null = not asked yet
async function txInfo(force) { if (recWeb) return { ready: !!txWebSR() }; if (!TXI || force) TXI = await api('GET', './api/stt/status').catch(() => ({ ready: false })); return TXI; }
function txHTML() {
  const t = REC.tx, on = REC.mr && REC.mr.state === 'recording';
  const body = t ? esc(t.final.filter(Boolean).join(' ')) + (t.partial ? ` <i>${esc(t.partial)}</i>` : '') : '';
  const st = t && t.status ? `<span class="lbl">${esc(t.status)}</span>` : '';
  return `<div class="rectx" id="recTx" aria-live="polite"><div class="rectxh"><span class="lbl">Live transcript${t && (t.final.length || t.partial) ? ' · ' + txWords(t.final.join(' ') + ' ' + t.partial) + ' words' : ''}</span>${st}</div>
    <p>${body || `<span class="note">${on ? 'Listening…' : 'Your words show up here as you speak. They’re saved with the recording.'}</span>`}</p></div>`;
}
const txUpd = t => { if (t.paint) t.paint(t); if (REC.tx === t) txPaint(); };
const txTail = (t, n = 22) => (t.final.join(' ') + ' ' + t.partial).trim().split(/\s+/).slice(-n).join(' ');
function txPaint() {
  const cap = $('#recCap'); if (cap && REC.tx) { const on = !!recS().cc && !!REC.mr && REC.mr.state === 'recording', tx = on ? txTail(REC.tx) : ''; cap.hidden = !tx; cap.textContent = tx; } const el = $('#recTx'); if (!el) return; const d = document.createElement('div'); d.innerHTML = txHTML(); el.replaceWith(d.firstElementChild); const p = $('#recTx p'); if (p) p.scrollTop = p.scrollHeight; }
function txWorker() {
  if (REC.sttW) return REC.sttW;
  const w = REC.sttW = new Worker('./stt-worker.js', { type: 'module' });
  w.onmessage = e => {
    const d = e.data || {}, t = REC.txS[d.sid]; // the transcript this message belongs to
    if (d.ready) { for (const x of Object.values(REC.txS)) if (x.status === 'Loading the speech model…') { x.status = ''; if (REC.tx === x) txPaint(); } return; }
    if (!t) return;
    if (d.error) { t.status = 'The speech model had a problem: ' + d.error; t.status = t.status.slice(0, 160); txPaint(); }
    if (d.partial !== undefined) { t.partial = d.partial; if (t.status === 'Loading the speech model…') t.status = ''; }
    if (d.final !== undefined) { if (d.final) t.final.push(d.final); t.partial = ''; if (t.status === 'Loading the speech model…') t.status = ''; }
    if (d.done) { delete REC.txS[d.sid]; t.finish(); }
    txUpd(t);
  };
  w.onerror = e => { REC.sttW = null; for (const t of Object.values(REC.txS)) { t.status = 'The speech model couldn’t start' + (e.message ? ': ' + e.message : '') + '.'; t.finish(); txUpd(t); } REC.txS = {}; };
  return w;
}
// Begins a transcript for the recording that just started. Returns it; t.done resolves to the text when it's finished.
// stream/paint: captions for another stream (the practice round call); paint(t) runs on every change
function txStart(stream, paint) {
  const eng = txEngine(), src0 = stream || REC.stream; if (!eng || !src0 || !src0.getAudioTracks().length) return null;
  let finish; const t = { final: [], partial: '', status: '', done: new Promise(ok => finish = ok) };
  t.finish = () => { if (t.ended) return; t.ended = true; finish(t.final.concat(t.partial ? [t.partial] : []).filter(Boolean).join(' ').trim()); };
  if (paint) t.paint = paint; else REC.tx = t;
  if (eng === 'web') {
    const SR = txWebSR(), sr = new SR(); sr.continuous = true; sr.interimResults = true; sr.lang = navigator.language || 'en-US';
    sr.onresult = e => { let p = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) t.final.push(x[0].transcript.trim()); else p += x[0].transcript; } t.partial = p.trim(); txUpd(t); };
    sr.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'network') { t.status = 'This browser won’t do speech recognition here' + (e.error === 'network' ? ' (it needs the internet)' : '') + '.'; t.dead = true; txPaint(); } };
    sr.onend = () => { if (!t.stopping && !t.dead) { try { sr.start(); } catch { } } else t.finish(); };
    t.stop = () => { t.stopping = true; try { sr.stop(); } catch { t.finish(); } setTimeout(t.finish, 3000); };
    try { sr.start(); } catch (e) { t.status = 'Speech recognition didn’t start.'; t.finish(); }
    return t;
  }
  // The app: send the microphone to the speech model in a background worker
  let w; try { w = txWorker(); } catch (e) { t.status = 'The speech model couldn’t start.'; t.finish(); return t; }
  t.sid = (REC.txN = (REC.txN || 0) + 1); REC.txS[t.sid] = t;
  t.status = REC.sttReady ? '' : 'Loading the speech model…'; REC.sttReady = true;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)(), src = ac.createMediaStreamSource(new MediaStream(src0.getAudioTracks()));
    const sp = ac.createScriptProcessor(4096, 1, 1), mute = ac.createGain(); mute.gain.value = 0;
    sp.onaudioprocess = e => { if (!t.stopping) w.postMessage({ audio: new Float32Array(e.inputBuffer.getChannelData(0)) }); };
    src.connect(sp); sp.connect(mute); mute.connect(ac.destination);
    w.postMessage({ start: true, rate: ac.sampleRate, sid: t.sid });
    t.stop = () => { if (t.stopping) return; t.stopping = true; try { sp.disconnect(); src.disconnect(); ac.close(); } catch { } w.postMessage({ flush: true }); setTimeout(t.finish, 45000); };
  } catch (e) { t.status = 'Couldn’t listen to the microphone for the transcript.'; t.finish(); }
  return t;
}
function txStop(t) { if (t && t.stop) t.stop(); else if (t) t.finish(); }
// Turning it on in the app downloads the speech model once (asked first).
async function txToggle(box) {
  if (!box.checked) { recS().tx = false; save(); return drBody(); }
  if (!txEngine()) { box.checked = false; return toast('This browser can’t do live transcripts. Try Chrome or Edge, or the Podium app.'); }
  const i = await txInfo(true);
  if (i.ready) { recS().tx = true; save(); if (!recWeb) txWorker().postMessage({ load: true }); return drBody(); }
  box.checked = false; txSetup();
}
function txSetup() {
  openDrawer(`<div class="lbl">Drills · Record</div><h2>Live transcripts</h2>
    <p>Podium can write out what you say while you record, and keep the words with the recording (handy for word counts and reviewing a speech).</p>
    <p>It uses a small speech model that runs on this computer. It doesn’t use Claude and nothing you say is uploaded. The model is about <b>65 MB</b>, downloaded once from Hugging Face; after that it works offline.</p>
    <p class="note">It understands English. It’s quick, not perfect: fast spreading and debate jargon can come out wrong, so treat the word count as close, not exact.</p>
    <div id="txProg"></div>
    <div class="actions"><button class="btn solid" id="txGet">Download and turn on</button></div>`, 'rec');
  const go = $('#txGet');
  go.onclick = async () => {
    go.disabled = true; await api('POST', './api/stt/install').catch(() => { });
    const poll = async () => {
      const s = await txInfo(true), el = $('#txProg'); if (!el) return;
      if (s.ready) { recS().tx = true; save(); closeDrawer(); toast('Live transcripts are on'); txWorker().postMessage({ load: true }); if (DR.tab === 'rec') drBody(); return; }
      if (s.error) { el.innerHTML = `<p class="note">The download stopped: ${esc(s.error)}. Check your internet and try again.</p>`; go.disabled = false; go.textContent = 'Try again'; return; }
      el.innerHTML = `<div class="lbl">${esc(s.step || 'Downloading')} · ${s.pct || 0}%</div><div class="recmeter"><i style="width:${s.pct || 0}%"></i></div>`;
      setTimeout(poll, 700);
    };
    poll();
  };
}

/* --- sounds: a beep for each second of the countdown, a rising tone as it starts, a falling one when it stops, a
   chime when it's saved, and a soft warning at 30 seconds left and when time's up. Made here (no sound files).
   The start tone finishes before recording begins, so it isn't in the recording. Settings: the Sounds box. --- */
let recAC = null;
function recSfx(kind) {
  if (recS().sounds === false) return;
  const notes = { tick: [[660, 0, .12, .18]], go: [[880, 0, .1, .2], [1320, .11, .16, .2]], stop: [[1320, 0, .1, .16], [880, .11, .16, .16]],
    saved: [[1047, 0, .14, .12], [1568, .12, .3, .1]], warn: [[1000, 0, .12, .08]], over: [[1000, 0, .1, .1], [1000, .16, .1, .1], [1000, .32, .14, .1]] }[kind];
  if (!notes) return;
  try {
    recAC = recAC || new (window.AudioContext || window.webkitAudioContext)(); if (recAC.state === 'suspended') recAC.resume();
    for (const [f, at, len, vol] of notes) {
      const o = recAC.createOscillator(), g = recAC.createGain(), t0 = recAC.currentTime + at;
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(recAC.destination);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.start(t0); o.stop(t0 + len + 0.02);
    }
  } catch { }
}
/* --- recording --- */
function recGo() {
  if (REC.mr && REC.mr.state === 'recording') return recStop();
  if (REC.count) { clearInterval(REC.cdi); REC.count = 0; const c = $('#recCount'); if (c) c.hidden = true; return; } // a second press cancels the countdown
  if (REC.starting || recOldApp) return; // (a recording still saving doesn't stop you starting the next one)
  if (!REC.stream) return recPreview().then(() => REC.stream && recGo());
  // the start tone plays, then recording begins once it has finished
  const begin = () => { recSfx('go'); REC.starting = true; setTimeout(() => { REC.starting = false; recStart(); }, recS().sounds === false ? 0 : 400); };
  if (!recS().countdown) return begin();
  REC.count = 3; const show = () => { const c = $('#recCount'); if (c) { c.hidden = !REC.count; c.textContent = REC.count; } if (REC.count) recSfx('tick'); };
  show(); REC.cdi = setInterval(() => { REC.count--; show(); if (!REC.count) { clearInterval(REC.cdi); begin(); } }, 1000);
}
function recStart() {
  if (!REC.stream) return;
  const video = recS().mode === 'video' && REC.stream.getVideoTracks().length, t = recType(video);
  let mr;
  try { mr = new MediaRecorder(REC.stream, { ...(t.type ? { mimeType: t.type } : {}), ...(video ? { videoBitsPerSecond: 2.5e6 } : {}), audioBitsPerSecond: 128000 }); }
  catch (e) { return recMsg('Couldn’t start recording: ' + esc(e.message)); }
  REC.mr = mr; REC.chunks = []; REC.ext = t.ext; REC.t0 = Date.now(); REC.at = new Date();
  REC.speech = recSpeech(); REC.autoStopped = false; REC.warned30 = REC.warned0 = false; REC.for = recS().for || ''; REC.liveMarks = [];
  // Each second goes to disk while you record (a hidden part file), so a crash or a stuck save can't lose it.
  // If that fails (or in the browser version), the whole recording is saved at the end as before.
  const live = REC.live = { id: Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join(''), ext: t.ext, q: Promise.resolve(), ok: !recWeb, sent: 0 };
  mr.ondataavailable = e => {
    if (!e.data || !e.data.size) return; REC.chunks.push(e.data);
    if (!live.ok) return; const part = e.data;
    live.q = live.q.then(async () => {
      if (!live.ok) return;
      try { const r = await fetch(`./api/rec/part?id=${live.id}&ext=${live.ext}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: part, signal: AbortSignal.timeout(20000) }); const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || r.status); live.sent += part.size; }
      catch { live.ok = false; }
    });
  };
  const speech = REC.speech, target = REC.for, marks = REC.liveMarks, tx = recS().tx ? txStart() : null; if (!tx) REC.tx = null;
  mr.onerror = e => { if (REC.mr !== mr) return; recMsg('The recorder stopped: ' + esc((e.error && e.error.message) || 'unknown error') + '. What was recorded is being saved.'); try { mr.stop(); } catch { } };
  mr.onstop = () => mr.saved || (mr.saved = true, (txStop(tx), recSave(new Blob(REC.chunks, { type: mr.mimeType || t.type || (video ? 'video/webm' : 'audio/webm') }), REC.ext, REC.at, speech, target, marks, tx)));
  mr.start(1000);
  setTimeout(() => { if (REC.mr === mr && !REC.chunks.length && mr.state === 'recording') try { mr.requestData(); } catch { } }, 3000);
  // If nothing has come out of the recorder after 8 seconds, it's stuck (it happens with MP4 on some Macs): start over
  // in WebM, and remember to use WebM on this computer.
  setTimeout(() => {
    if (REC.mr !== mr || mr.saved || REC.chunks.length) return;
    mr.saved = true; try { mr.stop(); } catch { } REC.mr = null; REC.live = null; txStop(tx);
    if (/mp4|m4a/.test(t.ext)) { recS().webm = true; save(); toast('The recorder got stuck, so it started again in a format that works here'); return recStart(); }
    recMsg('The recorder isn’t getting anything from the camera or microphone. <button class="link" data-rec="retry">Try again</button>' + recDiag()); drBody();
  }, 8000);
  drBody();
}
function recStop() {
  const mr = REC.mr; if (!mr || mr.state !== 'recording') return;
  REC.saving = true; clearInterval(REC.civ); recSfx('stop');
  try { mr.stop(); } catch { }
  drBody();
  // If the recorder never says it stopped, save what it gave so far, so the button can't stay stuck on Saving.
  setTimeout(() => { if (mr.saved || REC.mr !== mr) return; mr.onstop && mr.onstop(); }, 4000);
}
function recClock() {
  clearInterval(REC.civ);
  const paint = () => {
    const c = $('#recClock'), b = c && $('b', c); if (!b || !REC.mr || REC.mr.state !== 'recording') return;
    const el = (Date.now() - REC.t0) / 1000, sp = REC.speech;
    if (!sp) { b.textContent = drFmt(el); return; }
    const left = sp.secs - el;
    b.textContent = left >= 0 ? drFmt(Math.ceil(left)) : '+' + drFmt(-left);
    if (left <= 30 && !REC.warned30 && sp.secs > 45) { REC.warned30 = true; recSfx('warn'); }
    if (left <= 0 && !REC.warned0 && !recS().stopAt) { REC.warned0 = true; recSfx('over'); }
    c.classList.toggle('warn', left <= 30 && left > 10); c.classList.toggle('low', left <= 10 && left >= 0); c.classList.toggle('over', left < 0);
    if (left <= 0 && recS().stopAt && !REC.autoStopped) { REC.autoStopped = true; recStop(); toast('Time: ' + (sp.name || 'speech') + ' is over, so the recording stopped'); }
  };
  if (REC.mr && REC.mr.state === 'recording') { paint(); REC.civ = setInterval(paint, 250); }
}
async function recSave(blob, ext, at, speech, target, marks, tx) {
  REC.mr = null; REC.chunks = []; const live = REC.live; REC.live = null;
  const pad = n => String(n).padStart(2, '0'), h = at.getHours() % 12 || 12;
  const lead = String((speech && speech.name) || 'Speech').replace(/[^\w ]+/g, '').trim() || 'Speech';
  const name = `${lead} ${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} at ${h}.${pad(at.getMinutes())}.${pad(at.getSeconds())} ${at.getHours() < 12 ? 'AM' : 'PM'}.${ext}`;
  let r;
  // Never wait forever on the computer: if the pieces or the finish don't answer quickly, save the whole recording instead.
  if (live) { await Promise.race([live.q, new Promise(ok => setTimeout(() => { live.ok = false; ok(); }, 25000))]); if (live.ok && live.sent === blob.size) { try { r = await recApiT('POST', './api/rec/finish', { id: live.id, ext: live.ext, name }, 20000); } catch (e) { r = { error: e.message }; } } }
  if (!r || r.error) { // the whole recording at once
    const ac = new AbortController(), slow = setTimeout(() => ac.abort(), 90000);
    try { const res = await fetch('./api/rec/save?name=' + encodeURIComponent(name), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob, signal: ac.signal }); r = await res.json(); }
    catch (e) { r = { error: e.name === 'AbortError' ? 'saving took too long' : e.message }; }
    clearTimeout(slow);
  }
  REC.saving = false;
  if (!r || r.error) {
    // don't lose it: offer it as a download instead
    const url = URL.createObjectURL(blob);
    recMsg(`Couldn’t save to your recordings folder (${esc((r && r.error) || 'unknown error')}). <a href="${url}" download="${esc(name)}">Download this recording</a> so it isn’t lost.`);
    if (DR.tab === 'rec') drBody();
    return;
  }
  toast('Saved: ' + recBase(r.name)); recSfx('saved');
  if ((speech && speech.name) || target || (marks && marks.length)) { recMeta()[r.name] = { ...(speech && speech.name ? { sp: speech.name } : {}), ...(target ? { for: target } : {}), ...(marks && marks.length ? { marks } : {}) }; save(); }
  // The transcript finishes a moment after the recording (the last few seconds are still being written out).
  if (tx) tx.done.then(text => {
    if (!text) return; const m = recMeta(), name = r.name, cur = m[name] || {};
    cur.transcript = text.slice(0, 200000); cur.words = txWords(text); m[name] = cur; save();
    if (REC.sel === name && DR.tab === 'rec' && ui.view === 'drills') recPaintReview();
  });
  REC.list = null; if (!(REC.mr && REC.mr.state === 'recording')) REC.sel = r.name;
  if (DR.tab === 'rec' && ui.view === 'drills') { drBody(); const p = $('#recPlay'); if (p) p.play().catch(() => { }); }
  await recLoad();
}

/* --- saved recordings --- */
function recSel(name) { REC.sel = name; REC.err = null; drBody(); const p = $('#recPlay'); if (p) p.play().catch(() => { }); }
async function recRename() {
  const n = REC.sel; if (!n || n.startsWith('team:')) return;
  openDrawer(`<div class="lbl">Recording</div><h2>Rename</h2>
    <form id="recRenF"><label><span class="lbl">Name</span><input name="to" value="${esc(recBase(n))}" autocomplete="off"></label>
    <div class="actions"><button class="btn solid">Rename</button></div></form>`, 'rec');
  const f = $('#recRenF'); f.to.select();
  f.onsubmit = async e => {
    e.preventDefault(); const to = f.to.value.trim(); if (!to) return;
    const r = await api('POST', './api/rec/rename', { name: n, to }).catch(e => ({ error: e.message }));
    if (r.error) return toast(r.error);
    const m = recMeta(); if (m[n]) { m[r.name] = m[n]; delete m[n]; save(); }
    closeDrawer(); REC.sel = r.name; REC.list = null; recLoad();
  };
}
async function recDel() {
  const n = REC.sel; if (!n || n.startsWith('team:')) return;
  const r = await api('POST', './api/rec/delete', { name: n }).catch(e => ({ error: e.message }));
  if (r.error) return toast(r.error);
  REC.sel = null; REC.list = null; drBody(); recLoad();
  toast('Deleted ' + recBase(n), 8000, async () => {
    const u = await api('POST', './api/rec/undelete', { name: n }).catch(e => ({ error: e.message }));
    if (u.error) return toast(u.error);
    REC.list = null; REC.sel = n; drBody(); recLoad(); toast('Put back');
  });
}

/* --- clicks --- */
(function bindRec() {
  const v = $('#v-drills');
  v.addEventListener('click', e => {
    if (DR.tab !== 'rec') return;
    const sb = e.target.closest('[data-seg=recmode] button');
    if (sb) { if (REC.mr && REC.mr.state === 'recording') return; recS().mode = sb.dataset.v; save(); recOff(); return drBody(); }
    const sk = e.target.closest('[data-recseek]'); if (sk) { const p = $('#recPlay'); if (p) { p.currentTime = +sk.dataset.recseek; p.play().catch(() => { }); } return; }
    const qk = e.target.closest('[data-recquick]'); if (qk) return recMark(qk.dataset.recquick);
    const um = e.target.closest('[data-recunmark]'); if (um && REC.sel) { const cur = recMeta()[REC.sel]; if (cur && cur.marks) { cur.marks.splice(+um.dataset.recunmark, 1); save(); recPaintReview(); } return; }
    const it = e.target.closest('[data-recsel]'); if (it) return REC.mr && REC.mr.state === 'recording' ? toast('Stop recording first') : recSel(it.dataset.recsel);
    const u = e.target.closest('[data-recurl]'); if (u) return window.open(u.dataset.recurl);
    const a = e.target.closest('[data-rec]')?.dataset.rec; if (!a) return;
    if (a === 'go') return recGo();
    if (a === 'mark') return recMark();
    if (a === 'live') { REC.sel = null; return drBody(); }
    if (a === 'retry') { recMsg(''); recOff(); return recPreview(); }
    if (a === 'resetperm') return api('POST', './api/rec/reset-permission', {}).then(r => { if (r.error) return toast(r.error); recMsg(''); recOff(); return recPreview(); }).catch(e => toast(e.message));
    if (a === 'share') return recShare(REC.sel);
    if (a === 'unshare') { const tr = recTeamSel() || recSharedAs(REC.sel); return tr && recUnshare(tr); }
    if (a === 'teampick') return recTeamPick();
    if (a === 'teamrefresh') return recTeamLoad().then(drBody);
    if (a === 'teamfolder' || a === 'teamreveal') { const tr = a === 'teamreveal' && recTeamSel(); return api('POST', './api/rec/reveal', { team: true, name: tr ? tr.file : '' }).then(r => r.error && toast(r.error)).catch(e => toast(e.message)); }
    if (a === 'rename') return recRename();
    if (a === 'relist') { REC.list = null; REC.listErr = null; drBody(); return; }
    if (a === 'txcopy') { const t = (recMeta()[REC.sel] || {}).transcript; if (t) navigator.clipboard.writeText(t).then(() => toast('Transcript copied')).catch(() => toast('Couldn’t copy')); return; }
    if (a === 'txdel') { const cur = recMeta()[REC.sel]; if (cur) { delete cur.transcript; save(); recPaintReview(); } return; }
    if (a === 'del') return recDel();
    if (a === 'reveal') return api('POST', './api/rec/reveal', { name: REC.sel }).then(r => r.error && toast(r.error)).catch(e => toast(e.message));
    if (a === 'folder') return api('POST', './api/rec/reveal', {}).catch(e => toast(e.message));
    if (a === 'pick' || a === 'unpick') {
      if (a === 'pick') toast('Choose a folder in the window that opens…');
      return api('POST', './api/rec/folder', a === 'unpick' ? { reset: true } : {}).then(r => { if (r.cancelled) return; if (r.error) return toast(r.error); REC.list = r; REC.sel = null; drBody(); toast('Recordings now save to ' + r.dir); }).catch(e => toast(e.message));
    }
  });
  v.addEventListener('change', e => {
    if (DR.tab !== 'rec') return;
    const nt = e.target.dataset.recnote; if (nt !== undefined && REC.sel) { const cur = recMeta()[REC.sel]; if (cur && cur.marks && cur.marks[+nt]) { cur.marks[+nt].note = e.target.value.trim().slice(0, 300); save(); } return; }
    if (e.target.hasAttribute('data-recwords') || e.target.hasAttribute('data-recwpm')) {
      if (!REC.sel) return; const m = recMeta(), cur = m[REC.sel] || {}, n = parseInt(String(e.target.value).replace(/[^\d]/g, ''), 10) || 0;
      if (e.target.hasAttribute('data-recwords')) { if (n) cur.words = n; else delete cur.words; } else { if (n) { cur.wpm = n; delete cur.words; } else delete cur.wpm; }
      m[REC.sel] = cur; save(); recPaintReview(); const ch = $('.recchart'), t = document.createElement('div'); t.innerHTML = recWpmChart(); if (ch) ch.replaceWith(...t.childNodes); else drBody(); return;
    }
    const o = e.target.dataset.recopt; if (o === 'tx') return txToggle(e.target); if (o) { recS()[o] = e.target.checked; save(); if (o === 'mirror') { const l = $('#recLive'); if (l) l.classList.toggle('mirror', e.target.checked); } if (o === 'cc') txPaint(); return; }
    const d = e.target.dataset.recdev; if (d) { recS()[d] = e.target.value; save(); recOff(); return recPreview(); }
    const st = e.target.dataset.recset, r = recS();
    if (st === 'fmt') { r.fmt = e.target.value; if (!(recFmts()[r.fmt].speeches || []).some(x => x[0] === r.sp) && r.sp !== 'custom') r.sp = ''; save(); return drBody(); }
    if (st === 'sp') { r.sp = e.target.value; save(); return drBody(); }
    if (st === 'len') {
      const secs = recParse(e.target.value), sp = recSpeech(); if (!secs || !sp) { toast('Type minutes, or m:ss'); return drBody(); }
      if (r.sp === 'custom') r.customSecs = secs;
      else { r.lens = r.lens || {}; const key = recFmtKey() + '|' + r.sp; if (secs === sp.def) delete r.lens[key]; else r.lens[key] = secs; }
      save(); return drBody();
    }
    const fr = e.target.dataset.recfor;
    if (fr === 'next') { r.for = e.target.value; save(); return; }
    if (fr === 'sel' && REC.sel) { const m = recMeta(), cur = m[REC.sel] || {}; if (e.target.value) cur.for = e.target.value; else delete cur.for; if (Object.keys(cur).length) m[REC.sel] = cur; else delete m[REC.sel]; const tr = recSharedAs(REC.sel); if (tr) tr.forLabel = recTargetLabel(cur.for); save(); return drBody(); }
    if (e.target.hasAttribute('data-recfilter')) { REC.filter = e.target.value; return drBody(); }
  });
  // a safety net: the camera is never on outside Drills › Record unless you're recording
  setInterval(() => { if ((REC.stream || REC.req) && !(REC.mr && REC.mr.state === 'recording') && (ui.view !== 'drills' || DR.tab !== 'rec' || document.hidden)) recOff(); }, 1500);
  document.addEventListener('keydown', e => {
    if (ui.view !== 'drills' || DR.tab !== 'rec' || e.metaKey || e.ctrlKey || e.altKey || (e.key !== 'm' && e.key !== 'M')) return;
    if (e.target.closest('input,textarea,select,[contenteditable]') || drawer.classList.contains('on')) return;
    if (REC.sel || (REC.mr && REC.mr.state === 'recording')) { e.preventDefault(); recMark(); }
  });
  window.addEventListener('beforeunload', e => { if (REC.mr && REC.mr.state === 'recording') { e.preventDefault(); e.returnValue = ''; } });
  // the camera goes off when the window is hidden and back on when you return, unless you're recording
  document.addEventListener('visibilitychange', () => {
    if (REC.mr && REC.mr.state === 'recording') return;
    if (document.hidden) recOff(); else if (ui.view === 'drills' && DR.tab === 'rec' && !REC.sel) recPreview();
  });
})();
