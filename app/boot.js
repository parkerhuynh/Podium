/* ================= First launch: a card about Podium cuts itself, then Start and a boot sequence =================
   Shown once, on the very first launch after download, before the opening animation,
   the beta notice and the terms. index.html holds the opening animation (body.boothold)
   until app.js has loaded the data and calls pdBootGate(). Anyone who already used
   Podium (terms accepted, or the boot already seen) skips straight to the usual intro.
   Everything here runs locally: no network, no Claude. */
(function () {
  const RM = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
  const LOGO = `<svg viewBox="0 0 1024 1024" aria-hidden="true"><rect x="100" y="100" width="824" height="824" rx="185" class="bt-lb"/><path d="M372 354 680 313 680 508 452 538 452 720 372 720Z M426 393 626 366 626 464 426 491Z M312 720 512 720 512 754 312 754Z" class="bt-lf" fill-rule="evenodd"/><path d="M332 320 712 270 712 304 332 354Z" class="bt-ac"/></svg>`;
  const LINES = [
    ['Mounting data folder', 'OK'],
    ['Loading flows', 'OK'],
    ['Loading research map', 'OK'],
    ['Tuning speech timers', 'OK'],
    ['Shuffling drill cards', 'OK'],
    ['Opening card search', 'OK'],
    ['Aff', 'READY'],
    ['Neg', 'READY'],
  ];
  // The card: 0 = shrinks, 1 = underlined, 2 = highlighted, 3 = emphasized. The highlights read on their own:
  // "puts your whole season in one place / everything stays on your computer / anyone on your team can use it".
  const CARD = [
    [0, 'Podium is built for debaters who are tired of juggling ten tabs and three apps. '],
    [1, 'It '], [2, 'puts your '], [3, 'whole season'], [2, ' in one place'], [1, ': '],
    [0, 'tasks, a calendar and a work tracker for the week; tournaments, pairings and judge prefs for the weekend; research maps, card search, '],
    [1, 'and a card cutter that underlines, shrinks, highlights and emphasizes'], [0, ', just like this. It flows rounds, runs drills and records your speeches so you can watch them back. '],
    [2, 'Everything stays'], [1, ' in a data folder '], [3, 'on your computer'], [1, ', and nothing is sent to its maker. '],
    [0, 'The tools that aren’t AI never need a Claude account, so '], [2, 'anyone on your team can '], [3, 'use it'], [0, '.'],
  ];
  const escH = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // nest runs: underline wraps highlight wraps emphasis, like a real card
  function cardHtml() {
    let out = '', lv = 0;
    const open = ['', '<span class="u">', '<span class="h">', '<b class="e">'], close = ['', '</span>', '</span>', '</b>'];
    for (const [l, t] of CARD) {
      while (lv > l) out += close[lv--];
      if (l === 0) { out += `<span class="x">${escH(t)}</span>`; continue; }
      while (lv < l) out += open[++lv];
      out += escH(t);
    }
    while (lv > 0) out += close[lv--];
    return out;
  }
  const CSS = `
#boot{position:fixed;inset:0;z-index:1100;background:#000;color:#fff;display:grid;place-items:center;overflow:hidden;font-family:var(--mono);-webkit-font-smoothing:antialiased;transition:opacity .45s ease}
#boot.out{opacity:0;pointer-events:none}
#boot .bt-grid{position:absolute;inset:-40px;background-image:radial-gradient(rgba(255,255,255,.16) 1px,transparent 1.4px);background-size:26px 26px;opacity:0;animation:btGrid 2.4s .3s ease forwards;mask-image:radial-gradient(ellipse at center,#000 0%,transparent 70%);-webkit-mask-image:radial-gradient(ellipse at center,#000 0%,transparent 70%)}
#boot.go .bt-grid{animation:btGridGo 3.4s linear forwards}
@keyframes btGrid{to{opacity:.55}}
@keyframes btGridGo{from{opacity:.55;transform:scale(1)}to{opacity:0;transform:scale(1.5)}}
#boot .bt-stage{position:relative;display:grid;justify-items:center;padding:40px 56px 34px}
#boot .bt-stage::before,#boot .bt-stage::after{content:"";position:absolute;width:22px;height:22px;border:1px solid rgba(255,255,255,.5);opacity:0;animation:btFade .6s 1.1s ease forwards}
#boot .bt-stage::before{top:0;left:0;border-right:0;border-bottom:0}
#boot .bt-stage::after{bottom:0;right:0;border-left:0;border-top:0}
#boot .bt-logo{position:relative;width:132px;height:132px;margin:-26px 0;transform:scale(.6);transition:transform .8s cubic-bezier(.7,0,.2,1)}
#boot .bt-logo>svg:first-child{width:100%;height:100%;display:block;overflow:visible;animation:btLogo 1.1s cubic-bezier(.2,.8,.2,1) both}
#boot .bt-lb{fill:#000;stroke:rgba(255,255,255,.22);stroke-width:6}
#boot .bt-lf{fill:#fff}
html[data-logo=blue] #boot .bt-lb{fill:#0a84ff}html[data-logo=blue] #boot .bt-ac{fill:#000}
#boot .bt-ac{fill:#0a84ff;animation:btAc .7s .55s cubic-bezier(.2,1.4,.4,1) both}
@keyframes btLogo{from{opacity:0;transform:scale(.6);filter:blur(14px)}to{opacity:1;transform:none;filter:none}}
@keyframes btAc{from{transform:translateY(-120px);opacity:0}to{transform:none;opacity:1}}
#boot .bt-ring{position:absolute;left:-26px;top:-26px;width:calc(100% + 52px);height:calc(100% + 52px);opacity:0;transition:opacity .4s}
#boot .bt-ring circle{fill:none;stroke:#fff;stroke-width:1.2;stroke-dasharray:2 7;transform-box:fill-box;transform-origin:center}
#boot .bt-ring .r2{transform:rotate(-90deg);stroke:#0a84ff;stroke-width:2;stroke-dasharray:0 600;stroke-linecap:round}
#boot h1{margin:14px 0 0;font:600 12px var(--mono);letter-spacing:.62em;text-indent:.62em;text-transform:uppercase}
#boot h1 span{display:inline-block;opacity:0;animation:btLetter .5s cubic-bezier(.2,.8,.2,1) both}
@keyframes btLetter{from{opacity:0;transform:translateY(8px);filter:blur(6px)}to{opacity:1;transform:none;filter:none}}
#boot .bt-sub{margin:10px 0 0;font-size:10.5px;letter-spacing:.3em;text-transform:uppercase;opacity:0;animation:btFadeTo .8s 1.05s ease forwards;--to:.5}
@keyframes btFade{to{opacity:1}}
@keyframes btFadeTo{to{opacity:var(--to,1)}}
#boot .bt-start{position:relative;margin-top:26px;width:230px;height:54px;border:0;border-radius:999px;background:transparent;color:#fff;font:600 13px var(--mono);letter-spacing:.42em;text-indent:.42em;text-transform:uppercase;cursor:pointer;opacity:0;pointer-events:none;transform:translateY(10px);isolation:isolate;display:flex;align-items:center;justify-content:center;gap:14px;transition:opacity .5s,color .25s,transform .35s cubic-bezier(.2,.8,.2,1)}
#boot.ready .bt-start{opacity:1;pointer-events:auto;transform:none;animation:btPulse 2.6s .6s ease-in-out infinite}
#boot .bt-start::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;background:conic-gradient(from var(--a,0deg),rgba(255,255,255,.25) 0deg,#fff 50deg,#0a84ff 90deg,rgba(255,255,255,.25) 140deg,rgba(255,255,255,.25) 360deg);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:btSpin 2.8s linear infinite;z-index:-1}
#boot .bt-start::after{content:"";position:absolute;inset:0;border-radius:inherit;background:#fff;transform:scaleX(0);transition:transform .35s cubic-bezier(.2,.8,.2,1);z-index:-2}
#boot .bt-start:hover,#boot .bt-start:focus-visible{color:#000;transform:scale(1.04);outline:none}
#boot .bt-start:hover::after,#boot .bt-start:focus-visible::after{transform:scaleX(1)}
#boot .bt-start kbd{font:10px var(--mono);letter-spacing:0;text-indent:0;opacity:.55;border:1px solid currentColor;border-radius:4px;padding:1px 5px}
@property --a{syntax:"<angle>";inherits:false;initial-value:0deg}
@keyframes btSpin{to{--a:360deg}}
@keyframes btPulse{0%,100%{box-shadow:0 0 0 0 rgba(255,255,255,0)}50%{box-shadow:0 0 34px 2px rgba(10,132,255,.28)}}
#boot .bt-hint{position:absolute;bottom:22px;font-size:10px;letter-spacing:.24em;text-transform:uppercase;opacity:0;animation:btFadeTo .6s 2s ease forwards;--to:.35}
#boot .bt-hint.l{left:26px}#boot .bt-hint.r{right:26px}
#boot .bt-log{position:absolute;left:50%;top:calc(50% + 40px);width:min(420px,86vw);transform:translateX(-50%);margin:0;font:11.5px/1.9 var(--mono);letter-spacing:.06em;white-space:pre;text-transform:uppercase;pointer-events:none}
#boot .bt-log div{display:flex;gap:8px;opacity:0;transform:translateX(-10px);transition:opacity .18s,transform .25s cubic-bezier(.2,.8,.2,1)}
#boot .bt-log div.in{opacity:.82;transform:none}
#boot .bt-log .dots{flex:1;overflow:hidden;opacity:.3}
#boot .bt-log .dots::after{content:"................................................................................"}
#boot .bt-log .st{opacity:0;transition:opacity .12s}
#boot .bt-log .st.in{opacity:1}
#boot .bt-log .st.rd{color:#0a84ff}
#boot .bt-log .hx{opacity:.35}
#boot .bt-bar{position:absolute;left:50%;bottom:64px;width:min(420px,86vw);height:2px;transform:translateX(-50%);background:rgba(255,255,255,.14);opacity:0;transition:opacity .3s}
#boot .bt-bar i{display:block;height:100%;width:0;background:#fff;box-shadow:0 0 12px #fff}
#boot .bt-pct{position:absolute;left:50%;bottom:76px;width:min(420px,86vw);transform:translateX(-50%);display:flex;justify-content:space-between;font-size:10px;letter-spacing:.24em;opacity:0;transition:opacity .3s}
#boot .bt-scan{position:absolute;left:0;right:0;top:50%;height:2px;background:#fff;box-shadow:0 0 18px 3px rgba(255,255,255,.8),0 0 60px 10px rgba(10,132,255,.4);transform:scaleX(0);opacity:0;pointer-events:none}
#boot .bt-crt{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(255,255,255,.035) 0 1px,transparent 1px 3px);opacity:0;transition:opacity .4s}
#boot .bt-skip{position:absolute;top:18px;right:22px;background:none;border:0;color:#fff;font:10px var(--mono);letter-spacing:.24em;text-transform:uppercase;opacity:0;cursor:pointer;padding:6px}
#boot.go .bt-skip{opacity:.4}#boot .bt-skip:hover,#boot .bt-skip:focus-visible{opacity:1;outline:none;text-decoration:underline;text-underline-offset:4px}
#boot .bt-burst{position:absolute;left:50%;top:50%;width:132px;height:132px;margin:-66px 0 0 -66px;border-radius:38px;border:2px solid #fff;opacity:0;pointer-events:none}
/* the card that cuts itself */
#boot .bt-steps{display:flex;gap:22px;margin:26px 0 12px;font-size:10px;letter-spacing:.24em;text-transform:uppercase;opacity:0;animation:btFade .6s .7s ease forwards}
#boot .bt-steps span{opacity:.28;transition:opacity .3s;position:relative}
#boot .bt-steps span.on{opacity:1}
#boot .bt-steps span::after{content:"";position:absolute;left:0;right:.24em;bottom:-6px;height:1.5px;background:#0a84ff;transform:scaleX(0);transform-origin:left;transition:transform .5s cubic-bezier(.2,.8,.2,1)}
#boot .bt-steps span.on::after{transform:scaleX(1)}
#boot .bt-card{width:min(580px,90vw);box-sizing:border-box;padding:18px 24px 20px;background:#fff;color:#111;border-radius:3px;text-align:left;cursor:pointer;font-family:var(--cardfont,Calibri,Carlito,Arial,sans-serif);box-shadow:0 30px 90px rgba(255,255,255,.07),0 0 0 1px rgba(255,255,255,.2);opacity:0;animation:btCard .8s .5s cubic-bezier(.2,.8,.2,1) forwards;outline:none}
#boot.kb .bt-card:focus-visible{box-shadow:0 0 0 3px #0a84ff}
@keyframes btCard{from{opacity:0;transform:translateY(24px) rotateX(12deg)}to{opacity:1;transform:none}}
#boot .bt-tag{font-weight:700;font-size:15.5px;line-height:1.3}
#boot .bt-cite{margin:6px 0 8px;font-size:11.5px;color:#444}
#boot .bt-cite b{color:#000;font-size:13px}
#boot .bt-body{margin:0;font-size:13.5px;line-height:1.55;min-height:0}
#boot .bt-card .x{font-size:13.5px;transition:font-size .8s cubic-bezier(.7,0,.2,1),opacity .8s}
#boot .bt-card.cut2 .x{font-size:8px;opacity:.55}
#boot .bt-card .u{background:linear-gradient(#111,#111) 0 100%/0% 1.5px no-repeat;transition:background-size .55s ease var(--d,0s)}
#boot .bt-card.cut1 .u{background-size:100% 1.5px}
#boot .bt-card .h{color:#000;background:linear-gradient(#0ff,#0ff) 0 0/0% calc(100% - 2px) no-repeat;transition:background-size .5s cubic-bezier(.5,0,.3,1) var(--d,0s)}
#boot .bt-card.cut3 .h{background-size:100% calc(100% - 2px)}
#boot .bt-card .e{display:inline-block;outline:1px solid transparent;outline-offset:0;transition:outline-color .3s var(--d,0s)}
#boot .bt-card.cut4 .e{font-weight:700;outline-color:#000;animation:btEm .45s var(--d,0s) cubic-bezier(.2,1.6,.4,1) both}
@keyframes btEm{0%{transform:scale(1)}45%{transform:scale(1.16)}100%{transform:scale(1)}}
#boot .bt-card.ff *{transition-delay:0s!important;transition-duration:.25s!important;animation-delay:0s!important;animation-duration:.2s!important}
#boot .bt-card.reset *{transition:none!important;animation:none!important}
#boot.replay .bt-card,#boot.replay .bt-steps,#boot.replay .bt-note,#boot.replay .bt-start,#boot.replay .bt-hint.l{display:none}
#boot .bt-note{margin-top:12px;font-size:10px;letter-spacing:.2em;text-transform:uppercase;opacity:0;transition:opacity .5s}
#boot.ready .bt-note{opacity:.35}
/* Start pressed */
#boot.go .bt-start{animation:btPress .5s cubic-bezier(.7,0,.2,1) forwards}
@keyframes btPress{0%{opacity:1}30%{transform:scale(.92);opacity:1}100%{transform:scaleX(2.2) scaleY(.04);opacity:0}}
#boot.go .bt-scan{animation:btScan 1s .18s cubic-bezier(.7,0,.2,1) forwards}
@keyframes btScan{0%{transform:scaleX(0);opacity:1;top:var(--sy,50%)}35%{transform:scaleX(1);opacity:1;top:var(--sy,50%)}100%{transform:scaleX(1);opacity:0;top:-4px}}
#boot.go h1,#boot.go .bt-steps,#boot.go .bt-card,#boot.go .bt-note,#boot.go .bt-hint,#boot.go .bt-stage::before,#boot.go .bt-stage::after{animation:btGone .35s ease forwards}
@keyframes btGone{to{opacity:0;filter:blur(4px)}}
#boot.go .bt-crt{opacity:1}
#boot.go .bt-ring{opacity:1}
#boot.go .bt-ring .r1{animation:btRot 6s linear infinite;will-change:transform}
@keyframes btRot{to{transform:rotate(360deg)}}
#boot.go .bt-bar,#boot.go .bt-pct{opacity:1}
/* finish: everything clears, the logo settles where the opening animation starts */
#boot.done .bt-log,#boot.done .bt-bar,#boot.done .bt-pct,#boot.done .bt-ring,#boot.done .bt-crt,#boot.done .bt-skip{opacity:0;transition:opacity .3s}
#boot.done .bt-logo{transition-duration:.55s;transition-timing-function:cubic-bezier(.2,.8,.2,1)}
#boot.done .bt-burst{animation:btBurst .9s .35s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes btBurst{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(4.5)}}
#boot.done .bt-lb{stroke:rgba(255,255,255,0);transition:stroke .4s}
/* phones: everything sits in the middle of the screen, and the card, the steps and Start all fit on it */
@media (max-width:700px),(max-height:600px){
  #boot{grid-template-columns:100%;overflow:clip}
  #boot .bt-stage{width:100%;box-sizing:border-box;padding:12px}
  #boot .bt-stage::before,#boot .bt-stage::after,#boot .bt-hint,#boot .bt-start kbd{display:none}
  #boot .bt-logo{margin:-28px 0}
  #boot h1{margin-top:8px}
  #boot .bt-steps{gap:14px;margin:16px 0 14px;letter-spacing:.1em}
  #boot .bt-card{width:min(580px,100%);padding:14px 16px 16px}
  #boot .bt-start{margin-top:18px;height:48px;flex:none}
}
@media (max-width:700px) and (max-height:600px){
  #boot .bt-cite{display:none}
  #boot .bt-tag{margin-bottom:6px;font-size:14px}
  #boot .bt-body,#boot .bt-card .x{font-size:12.5px}
  #boot .bt-body{line-height:1.45}
  #boot .bt-log{top:calc(50% + 4px);line-height:1.7}
}
@media (max-height:480px){
  #boot h1,#boot .bt-cite,#boot .bt-note{display:none}
  #boot .bt-logo{margin:-34px 0 -38px}
  #boot .bt-steps{margin:10px 0 12px}
  #boot .bt-card{width:min(720px,100%);padding:10px 16px 12px}
  #boot .bt-body,#boot .bt-card .x{font-size:12.5px}
  #boot .bt-body{line-height:1.4}
  #boot .bt-start{margin-top:12px;height:42px}
  #boot .bt-log{font-size:10px;line-height:1.6;top:calc(50% - 10px)}
  #boot .bt-pct{bottom:36px}#boot .bt-bar{bottom:26px}
}
@media (prefers-reduced-motion: reduce){
  #boot *,#boot *::before,#boot *::after{animation:none!important;transition:none!important}
  #boot .bt-grid{opacity:.35}#boot .bt-steps,#boot .bt-card,#boot .bt-hint,#boot h1 span,#boot .bt-stage::before,#boot .bt-stage::after{opacity:1}
  #boot .bt-hint{opacity:.35}#boot .bt-steps span{opacity:1}
  #boot.go .bt-stage>*:not(.bt-logo),#boot.go .bt-hint,#boot.go .bt-stage::before,#boot.go .bt-stage::after{visibility:hidden}
  #boot .bt-log div,#boot .bt-log .st{opacity:.82;transform:none}
}
`;

  let active = null;
  function chime() {
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      const ctx = new A(), t = ctx.currentTime, out = ctx.createGain();
      out.gain.value = .07; out.connect(ctx.destination);
      [[220, 0, .9], [330, .12, .8], [440, .24, 1.1], [660, .36, 1.4]].forEach(([f, d, len]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(f, t + d);
        g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(1, t + d + .03); g.gain.exponentialRampToValueAtTime(.001, t + d + len);
        o.connect(g); g.connect(out); o.start(t + d); o.stop(t + d + len + .05);
      });
      setTimeout(() => ctx.close && ctx.close(), 2500);
    } catch { }
  }

  // opts.replay: a replay (Settings › About, or every launch): the boot sequence only, without the card being cut
  function show(version, finish, opts) {
    const replay = !!(opts && opts.replay);
    if (!document.getElementById('bootCss')) { const st = document.createElement('style'); st.id = 'bootCss'; st.textContent = CSS; document.head.appendChild(st); }
    const box = document.createElement('div');
    box.id = 'boot'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'bootH');
    const word = 'Podium'.split('').map((c, i) => `<span style="animation-delay:${.6 + i * .07}s">${c}</span>`).join('');
    box.innerHTML = `<div class="bt-grid"></div><div class="bt-crt"></div><div class="bt-scan"></div><div class="bt-burst"></div>
      <div class="bt-stage">
        <div class="bt-logo">${LOGO}<svg class="bt-ring" viewBox="0 0 184 184" aria-hidden="true"><circle class="r1" cx="92" cy="92" r="90"/><circle class="r2" cx="92" cy="92" r="90"/></svg></div>
        <h1 id="bootH" aria-label="Podium">${word}</h1>
        <div class="bt-steps" aria-hidden="true"><span>Underline</span><span>Shrink</span><span>Highlight</span><span>Emphasize</span></div>
        <div class="bt-card" tabindex="0" role="button" aria-label="A card about Podium. Click to finish or replay the cut.">
          <div class="bt-tag">Podium is the whole prep room in one app, and it runs on your computer, so your work stays yours</div>
          <div class="bt-cite"><b>Podium ’${String(new Date().getFullYear()).slice(2)}</b> (Podium, a debate app${version ? ', v' + version : ''}, “Read me first,” first launch)</div>
          <p class="bt-body">${cardHtml()}</p>
        </div>
        <button class="bt-start" type="button"><span>Start</span><kbd aria-hidden="true">↵</kbd></button>
        <div class="bt-note" aria-hidden="true">Click the card to cut it again</div>
      </div>
      <div class="bt-log" aria-live="polite"></div>
      <div class="bt-pct" aria-hidden="true"><span>Booting</span><span class="n">000%</span></div><div class="bt-bar" aria-hidden="true"><i></i></div>
      <button class="bt-skip" type="button" tabindex="-1">Skip ›</button>
      <div class="bt-hint l" aria-hidden="true">Podium${version ? ' ' + version : ''} · first launch</div><div class="bt-hint r" aria-hidden="true">Press Enter</div>`;
    if (replay) box.classList.add('replay');
    document.body.appendChild(box);
    const $b = s => box.querySelector(s);
    const start = $b('.bt-start'), log = $b('.bt-log'), bar = $b('.bt-bar i'), pct = $b('.bt-pct .n'), ring = $b('.r2'), logo = $b('.bt-logo'), skip = $b('.bt-skip');
    const card = $b('.bt-card'), steps = [...box.querySelectorAll('.bt-steps span')];
    const timers = []; let raf = 0, ended = false, going = false, ready = false, cutT = [];
    // stagger each sweep so the cut moves through the card in reading order
    [['.u', .22], ['.h', .3], ['.e', .16]].forEach(([sel, gap]) => card.querySelectorAll(sel).forEach((el, i) => el.style.setProperty('--d', (i * gap).toFixed(2) + 's')));
    const PH = [['cut1', 0], ['cut2', 1], ['cut3', 2], ['cut4', 3]];
    function showReady() {
      if (ready) return; ready = true; box.classList.add('ready');
      if (!going && (document.activeElement === card || document.activeElement === document.body || !box.contains(document.activeElement))) setTimeout(() => !going && start.focus({ preventScroll: true }), 120);
    }
    function cut(fast) {
      cutT.forEach(clearTimeout); cutT = [];
      if (fast || RM()) { card.classList.add('ff', 'cut1', 'cut2', 'cut3', 'cut4'); steps.forEach(s => s.classList.add('on')); return showReady(); }
      card.classList.remove('ff');
      const at = [1300, 3200, 4200, 5900];
      PH.forEach(([c, i]) => cutT.push(setTimeout(() => { card.classList.add(c); steps.forEach((s, j) => s.classList.toggle('on', j === i)); }, at[i])));
      cutT.push(setTimeout(() => { steps.forEach(s => s.classList.add('on')); showReady(); }, 6900));
    }
    function recut() {
      card.classList.add('reset'); card.classList.remove('ff', 'cut1', 'cut2', 'cut3', 'cut4'); steps.forEach(s => s.classList.remove('on'));
      void card.offsetWidth; card.classList.remove('reset');
      cutT.push(setTimeout(() => cut(false), 0));
    }
    card.onclick = () => { if (going) return; if (!ready || cutT.length && !card.classList.contains('cut4')) cut(true); else recut(); };
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    // keep the app's page keys (H, 1-9, Cmd+K) quiet while this is up
    const keys = e => {
      if (!box.isConnected) return;
      if (e.key === 'Tab') { e.preventDefault(); box.classList.add('kb'); (going ? skip : ready && document.activeElement !== start ? start : card).focus(); return; }
      e.stopPropagation();
      if (e.key === 'Escape' && going) { e.preventDefault(); end(true); }
      else if (e.key === 'Escape' && !ready) { e.preventDefault(); cut(true); }
      else if ((e.key === 'Enter' || e.key === ' ') && !going && e.target === card) { e.preventDefault(); card.onclick(); }
      else if ((e.key === 'Enter' || e.key === ' ') && !going && e.target !== start) { e.preventDefault(); ready ? go() : cut(true); }
    };
    window.addEventListener('keydown', keys, true);

    function end(skipped) {
      if (ended) return; ended = true;
      timers.forEach(clearTimeout); cancelAnimationFrame(raf);
      window.removeEventListener('keydown', keys, true);
      finish(!skipped);
      // a full run ends with the logo exactly where the opening animation holds it, so hand over without a fade
      if (!skipped) return box.remove();
      box.classList.add('out');
      setTimeout(() => box.remove(), 450);
    }
    function go() {
      if (going) return; going = true;
      const reduce = RM();
      cutT.forEach(clearTimeout);
      // lift the logo above the boot log now, and bring it to the centre at the end, where the opening animation holds it
      const r = logo.getBoundingClientRect(), cy = r.top + r.height / 2, home = innerHeight / 2 - cy;
      const sr = start.getBoundingClientRect(); box.style.setProperty('--sy', Math.round(sr.top + sr.height / 2) + 'px');
      logo.style.transform = `translateY(${Math.round(home - 110)}px) scale(.72)`;
      const settle = () => { box.classList.add('done'); logo.style.transform = `translateY(${Math.round(home)}px) scale(1)`; };
      box.classList.add('go');
      if (!reduce) chime();
      skip.tabIndex = 0; skip.onclick = () => end(true);
      setTimeout(() => skip.focus({ preventScroll: true }), 60);
      const hex = () => '0x' + Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0').toUpperCase();
      log.innerHTML = LINES.map(([a, b]) => `<div><span class="hx">${hex()}</span><span>${a}</span><span class="dots"></span><span class="st${b === 'READY' ? ' rd' : ''}">${b}</span></div>`).join('');
      const rows = [...log.children];
      if (reduce) {
        rows.forEach(r => { r.classList.add('in'); r.lastChild.classList.add('in'); });
        bar.style.width = '100%'; pct.textContent = '100%'; ring.style.strokeDasharray = '566 600';
        later(settle, 900);
        return later(() => end(false), 1500);
      }
      const T0 = 450, STEP = 260, DUR = T0 + rows.length * STEP + 300;
      rows.forEach((r, i) => {
        later(() => r.classList.add('in'), T0 + i * STEP);
        later(() => { r.lastChild.classList.add('in'); }, T0 + i * STEP + 150);
      });
      const t0 = performance.now();
      const tick = now => {
        const p = Math.min(1, Math.max(0, (now - t0 - T0 + 200) / (DUR - T0 + 200)));
        const e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        bar.style.width = (e * 100).toFixed(1) + '%';
        pct.textContent = String(Math.round(e * 100)).padStart(3, '0') + '%';
        ring.style.strokeDasharray = `${(e * 566).toFixed(1)} 600`;
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      later(() => { $b('.bt-pct span').textContent = 'All systems go'; }, DUR);
      later(settle, DUR + 350);
      later(() => end(false), DUR + 1250);
    }
    start.onclick = go;
    if (replay) { later(go, RM() ? 0 : 900); active = box; return; }
    cut(false);
    setTimeout(() => !ready && card.focus({ preventScroll: true }), 80);
    active = box;
  }

  // First launch: pick how Podium looks (light or dark, and a style). Everything can be changed later in Settings › Look.
  function pickLook() {
    return new Promise(done => {
      if (typeof UI_PACKS === 'undefined' || typeof S === 'undefined') return done();
      const mode = () => (typeof themeMode === 'function' ? themeMode() : 'system'), pack = () => (typeof uiPack === 'function' ? uiPack() : 'modern');
      const box = document.createElement('div'); box.id = 'lookpick'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'lookH');
      const paint = () => {
        box.innerHTML = `<div class="lp-card"><div class="lbl">Welcome to Podium</div><h2 id="lookH">How should it look?</h2>
          <p class="note">Pick a background and a style. You can change both any time in Settings › Look.</p>
          <div class="lbl">Background</div><div class="seg lp-mode">${[['light', 'Light'], ['dark', 'Dark'], ['system', 'Match my computer']].map(([k, n]) => `<button type="button" data-lpm="${k}" class="${mode() === k ? 'on' : ''}">${n}</button>`).join('')}</div>
          <div class="lbl">Style</div><div class="uipacks">${UI_PACKS.map(([k, n]) => `<button type="button" class="uipack ${pack() === k ? 'on' : ''}" data-lpp="${k}"><span class="uiprev uip-${k}"><i></i><b></b></span>${n}</button>`).join('')}</div>
          <div class="actions"><button type="button" class="btn solid" data-lpgo>Continue</button></div></div>`;
      };
      paint(); document.body.appendChild(box); requestAnimationFrame(() => box.classList.add('on'));
      const focusGo = () => { const b = box.querySelector('[data-lpgo]'); b && b.focus({ preventScroll: true }); };
      setTimeout(focusGo, 60);
      const keys = e => { if (!box.isConnected) return; e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && !e.target.closest('[data-lpm],[data-lpp]'))) { e.preventDefault(); close(); } };
      window.addEventListener('keydown', keys, true);
      const close = () => { window.removeEventListener('keydown', keys, true); try { save(); } catch { } box.classList.remove('on'); setTimeout(() => { box.remove(); done(); }, 250); };
      box.onclick = e => {
        const m = e.target.closest('[data-lpm]'), pk = e.target.closest('[data-lpp]');
        if (m && typeof setTheme === 'function') { setTheme(m.dataset.lpm); paint(); return box.querySelector(`[data-lpm="${m.dataset.lpm}"]`).focus(); }
        if (pk) { const v = pk.dataset.lpp; S.settings.uiPack = v; if (typeof applyA11y === 'function') applyA11y(); paint(); return box.querySelector(`[data-lpp="${v}"]`).focus(); }
        if (e.target.closest('[data-lpgo]')) close();
      };
    });
  }
  window.pdPickLook = pickLook;

  // Called by app.js once the data has loaded. Resolves when the beta notice may show.
  window.pdBootGate = function (wasUser) {
    return new Promise(resolve => {
      const held = document.body.classList.contains('boothold');
      const release = () => {
        try { localStorage.setItem('pd-booted', '1'); } catch { }
        document.body.classList.remove('boothold');
        if (held && typeof window.pdIntro === 'function') window.pdIntro();
      };
      const st = (typeof S !== 'undefined' && S.settings) || {};
      try { st.introAlways ? localStorage.setItem('pd-boot-always', '1') : localStorage.removeItem('pd-boot-always'); } catch { }
      if (window.PX_GUEST) { document.body.classList.remove('boothold'); return resolve(); } // a practice round guest
      const seen = st.booted || wasUser;
      if (seen && !(st.introAlways && held)) { release(); return resolve(); }
      if (!held) return resolve(); // opening animation already ran (another window, or a reload): don't interrupt
      let version = '';
      fetch('./changelog.json', { cache: 'no-store' }).then(r => r.json()).then(l => { version = (l && l[0] && l[0].v) || ''; }).catch(() => { }).finally(() => {
        show(version, seamless => {
          try { S.settings.booted = true; save(); } catch { }
          if (seamless) document.body.classList.add('fromboot');
          release();
          // the opening animation runs about two seconds; then, on the very first launch, pick a look; then the beta notice
          setTimeout(() => (seen ? Promise.resolve() : pickLook()).then(resolve), RM() ? 0 : 1700);
        }, { replay: seen });
      });
    });
  };

  // Settings > About > Replay first-launch intro. Plays it again, then the opening animation; no beta notice or terms.
  const INTRO = `<div id="intro" aria-hidden="true"><svg viewBox="0 0 1024 1024" aria-hidden="true"><rect x="100" y="100" width="824" height="824" rx="185" class="lb"/><path d="M372 354 680 313 680 508 452 538 452 720 372 720Z M426 393 626 366 626 464 426 491Z M312 720 512 720 512 754 312 754Z" class="lf" fill-rule="evenodd"/><path d="M332 320 712 270 712 304 332 354Z" fill="#0a84ff"/></svg></div>`;
  window.pdBootReplay = function () {
    if (document.getElementById('boot')) return;
    let version = '';
    fetch('./changelog.json', { cache: 'no-store' }).then(r => r.json()).then(l => { version = (l && l[0] && l[0].v) || ''; }).catch(() => { }).finally(() => {
      show(version, seamless => {
        if (!seamless || RM()) return;
        document.getElementById('intro')?.remove();
        document.body.insertAdjacentHTML('afterbegin', INTRO);
        document.body.classList.add('intro', 'fromboot');
        setTimeout(() => { document.getElementById('intro')?.remove(); document.body.classList.remove('intro'); }, 2000);
      }, { replay: true });
    });
  };
})();
