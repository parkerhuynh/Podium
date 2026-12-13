/* ================= Focus timer =================
   A full-screen speech timer you can read from across the room: huge numbers, the speech's name, the side's colour,
   amber in the last 30 seconds and a red flash at zero. With a flow open it is the round's own timer (the same one as
   the Flow page, the pop-out timer and day mode), so Start, Next and prep all stay in step. With no flow it's a plain
   countdown with the usual speech lengths. Keys: Space start/stop, → next speech, ← previous, A and N prep, R reset,
   F full screen, Esc to leave. The screen stays awake while it's open. */
const FC = { on: false, el: null, lock: null, solo: { len: 300, left: 300, running: false, last: 0, warned: false }, int: null };

const fcFlow = () => (typeof curFlow === 'function' ? curFlow() : null);
// The side whose speech it is ('A', 'N' or '' for cross-ex).
function fcSide(f) {
  const sp = fmt(f).speeches[f.cur || 0]; if (!sp || sp[2] === 'cx') return '';
  const c = colOf(fmt(f), sp[0]); return c > -1 ? fmt(f).cols[c][1] : '';
}

function fcOpen() {
  if (FC.on) return;
  FC.on = true;
  const el = FC.el = document.createElement('div');
  el.id = 'focusT'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Focus timer');
  el.innerHTML = `<div class="fctop"><span class="fcwhat" id="fcWhat"></span><span class="grow"></span>
      <button class="fcb" data-fc="full" title="Full screen (F)">⛶</button><button class="fcb" data-fc="exit" title="Leave (Esc)" aria-label="Leave the focus timer">✕</button></div>
    <div class="fcmid"><div class="fclbl" id="fcLbl"></div><div class="fcclock" id="fcClock" role="timer" aria-live="off"></div><div class="fcprog"><i id="fcProg"></i></div><div class="fcnext" id="fcNext"></div></div>
    <div class="fcbot" id="fcBot"></div>`;
  document.body.append(el);
  el.addEventListener('click', fcClick);
  document.addEventListener('keydown', fcKey, true);
  fcFull(true);
  try { navigator.wakeLock && navigator.wakeLock.request('screen').then(l => { FC.lock = l; }).catch(() => { }); } catch { }
  fcPaint();
  requestAnimationFrame(() => el.classList.add('on'));
}
function fcClose() {
  if (!FC.on) return;
  FC.on = false; document.removeEventListener('keydown', fcKey, true);
  if (FC.el) FC.el.remove(); FC.el = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
  try { FC.lock && FC.lock.release(); } catch { } FC.lock = null;
}
function fcFull(on) {
  try {
    if (on === undefined) on = !document.fullscreenElement;
    if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => { });
    else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => { });
  } catch { }
}

// The buttons along the bottom: the round's timer, or the plain countdown's lengths.
function fcButtons() {
  const bot = $('#fcBot'); if (!bot) return;
  const f = fcFlow();
  if (f) {
    const P = fmt(f).prep, SN = sideNames(f);
    bot.innerHTML = `<button class="fcb" data-fc="prev" title="Previous speech (←)">‹</button><button class="fcb solid" data-fc="go" id="fcGo">Start</button><button class="fcb" data-fc="reset" title="Reset (R)">Reset</button><button class="fcb" data-fc="next" title="Next speech (→)">Next ›</button>
      ${P ? `<span class="fcsep"></span><button class="fcb fcprep" data-fc="prepA" id="fcPA" title="${esc(SN[0])} prep (A)"></button><button class="fcb fcprep" data-fc="prepN" id="fcPN" title="${esc(SN[1])} prep (N)"></button>` : ''}`;
  } else {
    const lens = [...new Set(Object.values(FLOW_FORMATS).flatMap(x => x.speeches.map(s => s[1])))].sort((a, b) => a - b);
    bot.innerHTML = `<button class="fcb solid" data-fc="go" id="fcGo">Start</button><button class="fcb" data-fc="reset" title="Reset (R)">Reset</button><span class="fcsep"></span>
      ${lens.map(m => `<button class="fcb fclen ${FC.solo.len === m * 60 ? 'on' : ''}" data-fclen="${m}">${m} min</button>`).join('')}`;
  }
}

function fcPaint() {
  if (!FC.on || !FC.el) return;
  const f = fcFlow(), q = id => document.getElementById(id); if (!q('fcClock')) return;
  const mode = f ? 'flow' : 'solo'; if (FC.el.dataset.mode !== mode) { FC.el.dataset.mode = mode; fcButtons(); }
  let left, total, label, what, next = '', running, side = '', prep = false;
  if (f) {
    const t = ui.ft && ui.ft.flowId === f.id ? ui.ft : null, F = fmt(f), SN = sideNames(f);
    prep = !!t && t.kind !== 'speech';
    left = prep ? t.left : ftLeft(f); total = prep ? F.prep * 60 : speechLen(f);
    label = prep ? SN[t.kind === 'A' ? 0 : 1] + ' prep' : ((F.speeches[f.cur || 0] || ['Round over'])[0]);
    side = prep ? t.kind : fcSide(f);
    what = flowTitle(f);
    const nx = F.speeches[(f.cur || 0) + 1]; next = !prep && nx ? `Next: ${nx[0]} · ${nx[1]} min` : '';
    running = !!t && t.running;
    const P = F.prep * 60, pr = f.prep || {};
    if (q('fcPA')) { q('fcPA').innerHTML = `${esc(SN[0])} prep <b>${mmss(pr.A ?? P)}</b>`; q('fcPN').innerHTML = `${esc(SN[1])} prep <b>${mmss(pr.N ?? P)}</b>`; q('fcPA').classList.toggle('on', running && t.kind === 'A'); q('fcPN').classList.toggle('on', running && t.kind === 'N'); }
    q('fcGo').textContent = running && !prep ? 'Pause' : 'Start';
  } else {
    const s = FC.solo; left = s.left; total = s.len; label = 'Timer'; what = 'No round open: a plain countdown'; running = s.running;
    q('fcGo').textContent = running ? 'Pause' : 'Start';
  }
  q('fcClock').textContent = mmss(left);
  q('fcLbl').textContent = label; q('fcWhat').textContent = what; q('fcNext').textContent = next;
  q('fcProg').style.width = (total ? Math.max(0, Math.min(100, 100 * (1 - left / total))) : 0) + '%';
  FC.el.dataset.side = side; FC.el.classList.toggle('prep', prep);
  FC.el.classList.toggle('low', left > 0 && left <= 30); FC.el.classList.toggle('zero', left <= 0 && total > 0);
  FC.el.classList.toggle('running', !!running);
}

/* --- the plain countdown (no flow open) --- */
function fcSoloTick() {
  const s = FC.solo; if (!s.running) return;
  const now = performance.now(); s.left -= (now - s.last) / 1000; s.last = now;
  if (!s.warned && s.left <= 60 && s.left > 0) { s.warned = true; if (typeof beep === 'function') beep(1); }
  if (s.left <= 0) { s.left = 0; s.running = false; clearInterval(FC.int); if (typeof beep === 'function') beep(3); }
  fcPaint();
}
function fcSolo(a, m) {
  const s = FC.solo;
  if (a === 'len') { s.len = s.left = m * 60; s.running = false; s.warned = s.left <= 60; clearInterval(FC.int); fcButtons(); return fcPaint(); }
  if (a === 'go') {
    if (s.running) { fcSoloTick(); s.running = false; clearInterval(FC.int); }
    else { if (s.left <= 0) s.left = s.len; s.running = true; s.last = performance.now(); s.warned = s.left <= 60; clearInterval(FC.int); FC.int = setInterval(fcSoloTick, 200); }
  }
  if (a === 'reset') { s.running = false; clearInterval(FC.int); s.left = s.len; s.warned = s.left <= 60; }
  fcPaint();
}

function fcAct(a) {
  if (a === 'exit') return fcClose();
  if (a === 'full') return fcFull();
  const f = fcFlow();
  if (!f) return fcSolo(a);
  if (a === 'prev') { setSpeech((f.cur || 0) - 1); if (typeof ftPaint === 'function') ftPaint(); return fcPaint(); }
  timerAction(a); fcPaint();
}
function fcClick(e) {
  const l = e.target.closest('[data-fclen]'); if (l) return fcSolo('len', +l.dataset.fclen);
  const b = e.target.closest('[data-fc]'); if (b) fcAct(b.dataset.fc);
}
function fcKey(e) {
  if (!FC.on || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key, map = { ' ': 'go', ArrowRight: 'next', ArrowLeft: 'prev', r: 'reset', R: 'reset', a: 'prepA', A: 'prepA', n: 'prepN', N: 'prepN', f: 'full', F: 'full', Escape: 'exit' };
  const a = map[k]; if (!a) return;
  e.preventDefault(); e.stopPropagation();
  if (!fcFlow() && ['next', 'prev', 'prepA', 'prepN'].includes(a)) return;
  fcAct(a);
}

// The round's timer repaints the pop-out window on every tick (popPaint in flow.js); the focus timer follows it.
const fcPopPaintBase = popPaint;
popPaint = function () { fcPopPaintBase.apply(this, arguments); if (FC.on) fcPaint(); };

// Ways in: the Flow page's timer bar, day mode's timer, and ⌘K.
document.addEventListener('click', e => { if (e.target.closest('[data-focus]')) { e.preventDefault(); fcOpen(); } });
if (typeof dyTimerHTML === 'function') {
  const fcDyBase = dyTimerHTML;
  dyTimerHTML = function () { return fcDyBase.apply(this, arguments).replace('<span class="lbl" id="dyLbl"></span>', '<span class="lbl" id="dyLbl"></span><button class="link" data-focus title="A full-screen timer you can read from across the room">Focus timer</button>'); };
}
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => add('Do', 'Focus timer', 'A full-screen speech timer you can read across the room', () => fcOpen(), '', 'timer full screen big clock speech prep countdown focus'));
