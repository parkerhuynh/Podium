/* ================= Speech scorer =================
   After you record a speech in Drills › Record: words a minute, words a minute while actually talking, filler words and
   long pauses. No AI and nothing leaves your computer:
   - words come from the recording's transcript when it has one, else the word count you typed, else an estimate from
     the audio itself (Podium counts syllables in the sound, the beats of loudness in speech, and divides by 1.45, the
     average syllables in an English word);
   - filler words are counted in the transcript (speech-to-text often leaves out "um" and "uh", so taps of the Filler
     words button while you watch count too);
   - pauses are stretches of a second or more of quiet between words. */
const SC = { busy: {} };
const SC_FILLERS = [['um', /\b(u+m+|u+h+m+|e+r+m+|hm+)\b/gi], ['uh', /\b(u+h+|e+r+|a+h+)\b/gi], ['like', /\blike\b/gi], ['you know', /\byou know\b/gi], ['I mean', /\bi mean\b/gi], ['basically', /\bbasically\b/gi], ['actually', /\bactually\b/gi], ['literally', /\bliterally\b/gi], ['kind of', /\bkind of\b/gi], ['sort of', /\bsort of\b/gi], ['so yeah', /\bso yeah\b/gi]];
const scWords = s => (String(s || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
function scFillers(text) {
  const out = []; let n = 0;
  for (const [name, re] of SC_FILLERS) { const c = (String(text || '').match(re) || []).length; if (c) { out.push([name, c]); n += c; } }
  return { n, list: out.sort((a, b) => b[1] - a[1]) };
}
// Everything the scorer knows about one recording.
function scScore(n) {
  const m = recMeta()[n] || {}, dur = m.dur || (m.sc && m.sc.dur) || 0, sc = m.sc || null, tr = String(m.transcript || '').trim();
  let words = 0, src = '';
  if (tr) { words = scWords(tr); src = 'transcript'; }
  else if (m.words) { words = +m.words; src = 'your count'; }
  else if (sc && sc.words) { words = sc.words; src = 'estimate'; }
  const wpm = words && dur ? Math.round(words / (dur / 60)) : (!words && m.wpm ? +m.wpm : 0);
  const talk = sc && sc.talk ? sc.talk : 0, twpm = words && talk ? Math.round(words / (talk / 60)) : 0;
  const fl = scFillers(tr), taps = (m.marks || []).filter(x => /filler/i.test(x.note || '')).length;
  const fn = fl.n + taps, per = fn && dur ? (fn / (dur / 60)) : 0;
  return { m, dur, sc, tr, words, src, wpm, twpm, fl, taps, fn, per };
}
function scHTML(n) {
  const x = scScore(n), sc = x.sc, busy = SC.busy[n];
  const tests = (drS().tests || []).slice(-10), avg = tests.length ? Math.round(tests.reduce((a, t) => a + t.wpm, 0) / tests.length) : 0;
  const all = Object.keys(recMeta()).map(scScore).filter(s => s.wpm), aw = all.length > 1 ? Math.round(all.reduce((a, s) => a + s.wpm, 0) / all.length) : 0;
  return `<div class="scbox" id="scBox">
    <div class="hph"><b>Speech scorer</b><span class="lbl">no AI · stays on this computer</span></div>
    <div class="rpfacts scfacts">
      <div><b>${x.wpm || '–'}</b><span>words a minute${x.src ? ` · from ${x.src === 'estimate' ? 'the audio (estimate)' : x.src}` : ''}</span></div>
      <div><b>${x.twpm || '–'}</b><span>while talking${sc ? ` · ${Math.round((sc.talk / Math.max(1, x.dur)) * 100)}% of the time` : ''}</span></div>
      <div><b>${x.tr || x.taps ? x.fn : '–'}</b><span>filler words${x.per ? ` · ${x.per.toFixed(1)} a minute` : ''}</span></div>
      <div><b>${sc ? sc.pauses : '–'}</b><span>pauses over 1 s${sc && sc.longest >= 1 ? ` · longest ${sc.longest.toFixed(1)} s` : ''}</span></div>
    </div>
    ${x.fl.list.length || x.taps ? `<p class="scchips">${x.fl.list.map(([w, c]) => `<span class="pftag">${esc(w)} <b>${c}</b></span>`).join(' ')}${x.taps ? ` <span class="pftag">tapped <b>${x.taps}</b></span>` : ''}</p>` : ''}
    ${x.wpm && (avg || aw) ? `<p class="note">${avg ? `Your WPM tests average ${avg}.` : ''}${aw ? ` Your scored speeches average ${aw}.` : ''}${avg && x.wpm < avg * 0.8 ? ' This one ran well under your test speed: more pauses, or a careful speech?' : ''}</p>` : ''}
    <p class="note">${x.tr ? 'Filler words come from the transcript. Speech-to-text often skips “um” and “uh”, so tap Filler words while you watch to count those.' : 'No transcript for this one, so filler words are the times you tap Filler words while you watch it. Or paste what you said below.'}${!sc ? ' Measure from the audio for talking speed and pauses.' : ''}</p>
    <div class="actions"><button class="btn ${sc ? '' : 'solid'}" data-sc="measure" ${busy ? 'disabled' : ''}>${busy ? 'Listening to the recording…' : sc ? 'Measure again' : 'Measure from the audio'}</button>
      <button class="btn" data-sc="text">${x.tr ? 'Edit the transcript' : 'Paste what you said'}</button></div>
  </div>`;
}
function scPaint() { const el = $('#scBox'); if (el && REC.sel) el.outerHTML = scHTML(REC.sel); }
// The review panel under a recording gets the scorer at its end.
if (typeof recReviewHTML === 'function') {
  const scReview = recReviewHTML;
  recReviewHTML = function (n) {
    const h = scReview.apply(this, arguments); if (!n || String(n).startsWith('team:')) return h;
    const i = h.lastIndexOf('</div>'); return i < 0 ? h + scHTML(n) : h.slice(0, i) + scHTML(n) + h.slice(i);
  };
}

/* --- listening to the recording: loudness every 10 ms, syllable beats, quiet stretches --- */
async function scAnalyze(n) {
  const url = recUrl(n); if (!url) throw new Error('That recording isn’t here');
  const res = await fetch(url); if (!res.ok) throw new Error('Couldn’t open the recording');
  const size = +res.headers.get('Content-Length') || 0; if (size > 400e6) throw new Error('That recording is too long to measure here');
  const buf = await res.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
  let audio; try { audio = await ac.decodeAudioData(buf); } finally { ac.close && ac.close(); }
  const sr = audio.sampleRate, off = new OfflineAudioContext(1, audio.length, sr), src = off.createBufferSource();
  src.buffer = audio;
  const hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 250;
  const lp = off.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3500;
  src.connect(hp); hp.connect(lp); lp.connect(off.destination); src.start();
  const out = (await off.startRendering()).getChannelData(0);
  return scMeasure(out, sr);
}
function scMeasure(x, sr) {
  const F = Math.max(1, Math.round(sr * 0.01)), N = Math.floor(x.length / F), e = new Float32Array(N);
  for (let i = 0; i < N; i++) { let s = 0; for (let j = i * F, k = j + F; j < k; j++) s += x[j] * x[j]; e[i] = 10 * Math.log10(s / F + 1e-10); }
  const sm = new Float32Array(N); for (let i = 0; i < N; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - 2); j <= Math.min(N - 1, i + 2); j++) { s += e[j]; c++; } sm[i] = s / c; }
  const sorted = Array.from(sm).sort((a, b) => a - b), pc = p => sorted[Math.min(N - 1, Math.floor(p * N))] || 0;
  const floor = pc(0.1), top = pc(0.97), dur = x.length / sr;
  if (!N || top - floor < 12) return { dur, syl: 0, words: 0, pauses: 0, longest: 0, talk: 0, quiet: true };
  const thr = floor + 0.35 * (top - floor), voiced = i => sm[i] > thr;
  // syllable beats: a loudness peak above the threshold, at least 70 ms from the last, with a dip of 2.5 dB or more before it
  let syl = 0, last = -100, dip = Infinity;
  for (let i = 1; i < N - 1; i++) {
    dip = Math.min(dip, sm[i]);
    if (!voiced(i) || sm[i] < sm[i - 1] || sm[i] < sm[i + 1]) continue;
    let isMax = true; for (let j = Math.max(0, i - 3); j <= Math.min(N - 1, i + 3); j++) if (sm[j] > sm[i]) { isMax = false; break; }
    if (!isMax || i - last < 7 || sm[i] - dip < 2.5) continue;
    syl++; last = i; dip = sm[i];
  }
  // pauses: quiet runs of 1 s or more between the first and the last sound; talking time leaves out quiet over 0.3 s
  let a = 0, b = N - 1; while (a < N && !voiced(a)) a++; while (b > a && !voiced(b)) b--;
  let pauses = 0, longest = 0, quiet = 0, run = 0;
  for (let i = a; i <= b + 1; i++) {
    if (i <= b && !voiced(i)) { run++; continue; }
    if (run >= 100) { pauses++; longest = Math.max(longest, run / 100); }
    if (run >= 30) quiet += run; run = 0;
  }
  const talk = Math.max(0, (b - a + 1 - quiet) / 100);
  return { dur, syl, words: Math.round(syl / 1.45), pauses, longest, talk };
}
async function scRun(n) {
  if (SC.busy[n]) return; SC.busy[n] = true; scPaint();
  try {
    const r = await scAnalyze(n), m = recMeta(), cur = m[n] || {};
    if (r.quiet) { toast('Couldn’t hear speech in that recording'); }
    cur.sc = { v: 1, at: Date.now(), dur: Math.round(r.dur * 10) / 10, syl: r.syl, words: r.words, pauses: r.pauses, longest: Math.round(r.longest * 10) / 10, talk: Math.round(r.talk * 10) / 10 };
    if (!cur.dur) cur.dur = cur.sc.dur;
    m[n] = cur; save();
  } catch (e) { toast('Couldn’t measure it: ' + (e && e.message || 'this kind of file can’t be read here')); }
  SC.busy[n] = false;
  if (REC.sel === n) { if (typeof recPaintReview === 'function') recPaintReview(); else scPaint(); }
}
function scText(n) {
  const m = recMeta()[n] || {};
  openDrawer(`<div class="lbl">Speech scorer</div><h2>What you said</h2>
    <p class="note">Paste or type the speech (your doc, or a transcript from anywhere). Podium counts its words and filler words. It stays with this recording, on this computer.</p>
    <textarea id="scTr" rows="14" placeholder="Paste the speech here">${esc(m.transcript || '')}</textarea>
    <div class="actions"><button class="btn solid" data-sct="save">Save</button>${m.transcript ? '<button class="btn" data-sct="clear">Remove it</button>' : ''}</div>`, 'sctext');
  drawer.onclick = e => {
    const a = e.target.closest('[data-sct]')?.dataset.sct; if (!a) return;
    const M = recMeta(), cur = M[n] || {}, t = a === 'clear' ? '' : $('#scTr').value.trim();
    if (t) { cur.transcript = t; cur.words = scWords(t); } else { delete cur.transcript; delete cur.words; }
    M[n] = cur; save(); closeDrawer(); if (REC.sel === n && typeof recPaintReview === 'function') recPaintReview();
  };
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sc]'); if (!b || !REC.sel) return;
  e.stopPropagation();
  if (b.dataset.sc === 'measure') scRun(REC.sel);
  if (b.dataset.sc === 'text') scText(REC.sel);
}, true);
