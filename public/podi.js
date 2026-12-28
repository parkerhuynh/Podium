/* ================= Podi, the mascot =================
   The logo's P with a face. It shows up in a few chosen places only: empty pages (Tasks, Tournaments, RFDs, Notes,
   tournament day), Home when nothing is due, next to error messages, and a cheer when the daily drill goal is met.
   Never on empty Flow pages. Clicking him plays a small sound, made in the browser (no files).
   Settings → Look turns him off (html.nopodi, set in applyA11y) or just mutes him. Motion is all in podi.css. */
const podiSVG = mood => {
  const line = (d, cls = '') => `<path class="pl ${cls}" d="${d}"/>`;
  const eyes = (cls, d) => `<g class="${cls}">${d}</g>`;
  return `<svg class="podi ${mood}" viewBox="40 0 250 285" aria-hidden="true"><g class="pd-all">
    ${line('M112 250v20h-20M138 250v20h20')}
    <g class="pd-body">${line('M104 170q-26 10 -28 38', 'pd-arm pd-l')}${line('M212 170q30 0 36 -34', 'pd-arm pd-r')}
      ${line('M104 170q-30 -8 -34 -52', 'pd-up pd-l')}${line('M212 170q30 -8 34 -52', 'pd-up pd-r')}
      <path class="pd-ink" d="M100 92L224 74V176L150 187V254H100Z"/><path class="pd-cap" d="M92 72L232 52V74L92 94Z"/>
      ${eyes('pd-open', '<circle cx="134" cy="122" r="9"/><circle cx="186" cy="122" r="9"/>' + line('M146 146q14 13 28 0'))}
      ${eyes('pd-happy', line('M123 126q11 -16 22 0M175 126q11 -16 22 0') + '<path d="M141 142h38q-3 27 -19 27t-19 -27z"/>')}
      ${eyes('pd-oh', '<circle cx="134" cy="120" r="11"/><circle cx="186" cy="120" r="11"/>' + line('M140 154q10 -12 20 0t20 0'))}
      ${eyes('pd-shut', line('M123 122q11 9 22 0M175 122q11 9 22 0') + '<circle cx="160" cy="149" r="6"/>')}
    </g></g>
    <path class="pd-sweat" d="M248 104q18 26 0 34q-18 -8 0 -34z"/>
    <g class="pd-sparks">${line('M72 34l14 14M162 12v20M252 34l-14 14')}</g>
    <g class="pd-zz"><text x="244" y="60" font-size="34">z</text><text x="268" y="36" font-size="24">z</text></g>
  </svg>`;
};

// Little synth sounds, one per move: [from Hz, to Hz, start s, length s].
const PODI_SOUNDS = {
  hop: [[260, 620, 0, .16], [320, 760, .22, .16]],
  jump: [[523, 523, 0, .1], [659, 659, .1, .1], [784, 784, .2, .1], [1047, 1047, .3, .25]],
  spin: [[300, 1200, 0, .35], [1200, 500, .35, .3]],
  wave: [[660, 660, 0, .12], [880, 880, .15, .18]],
  nap: [[420, 180, 0, .6]],
  oh: [[440, 370, 0, .18], [330, 240, .22, .3]],
};
let podiAudio;
function podiSound(name) {
  if (typeof S !== 'undefined' && S.settings && (S.settings.podi === false || S.settings.podi === 'quiet')) return;
  try {
    podiAudio = podiAudio || new (window.AudioContext || window.webkitAudioContext)();
    podiAudio.resume();
    for (const [a, b, at, len] of PODI_SOUNDS[name]) {
      const o = podiAudio.createOscillator(), g = podiAudio.createGain(), t = podiAudio.currentTime + at;
      o.type = 'triangle'; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len);
      g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(.12, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + len);
      o.connect(g).connect(podiAudio.destination); o.start(t); o.stop(t + len);
    }
  } catch { /* no sound on this device */ }
}

(function () {
  // Error messages get a worried Podi: any of these boxes, and toasts that read like something went wrong.
  const ERR_BOXES = '#crashBar, #srvDown, .accterr:not(:empty):not(.wait), .egerr, p.err, .drawer .err';
  const ERR_TEXT = /\([A-Z]+-\d+\)|couldn’t|can’t|failed|didn’t|not saved|went wrong/i;
  const PAGES = { 'v-tasks': 1, 'v-tourn': 1, 'v-rfds': 1, 'v-notes': 1, 'v-day': 1, 'v-home': 1 };
  const make = (mood, cls) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'podibtn ' + cls; b.dataset.rest = mood;
    b.title = 'Podi'; b.setAttribute('aria-label', 'Podi, the mascot'); b.innerHTML = podiSVG(mood);
    return b;
  };
  function place() {
    for (const el of document.querySelectorAll('.view .emptyx:not([data-podi])')) {
      const view = el.closest('.view').id, sm = el.classList.contains('sm');
      if (!PAGES[view] || (sm && view !== 'v-home')) continue; // on Home only the small "nothing due" line
      el.dataset.podi = '1'; el.classList.add('haspodi');
      el.prepend(make(sm ? 'hi' : /all done/i.test(el.textContent) ? 'cheer' : 'nap', sm ? 'small' : ''));
    }
    const errs = [...document.querySelectorAll(ERR_BOXES), ...[...document.querySelectorAll('.toast.on')].filter(t => ui.view !== 'flow' && ERR_TEXT.test(t.textContent))];
    for (const el of errs) if (!el.querySelector('.podibtn')) el.prepend(make('oh', 'podierr'));
  }
  let raf = 0;
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; place(); }); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  place();

  // Click Podi: one of a few moves, then back to what it was doing.
  const TRICKS = [['hi', 'hop'], ['cheer', 'jump'], ['hi', 'spin'], ['hi', 'wave']];
  let n = 0;
  document.addEventListener('click', e => {
    const b = e.target.closest('.podibtn'); if (!b) return;
    const rest = b.dataset.rest; // asleep: a yawn first; worried: always "uh-oh"
    const [mood, move] = rest === 'oh' ? ['oh', 'hop'] : TRICKS[n++ % TRICKS.length];
    podiSound(rest === 'oh' ? 'oh' : rest === 'nap' && !b.dataset.woke ? 'nap' : move);
    b.dataset.woke = '1';
    b.innerHTML = podiSVG(mood + ' ' + move);
    clearTimeout(b.t); b.t = setTimeout(() => { b.innerHTML = podiSVG(b.dataset.rest); }, 1600);
  });

  // Drill goal met: Podi jumps up in the corner for a few seconds.
  window.podiCheer = function (text) {
    if (S.settings.podi === false) return;
    document.querySelector('.podiparty')?.remove();
    const d = document.createElement('div'); d.className = 'podiparty'; d.setAttribute('role', 'status');
    d.innerHTML = podiSVG('cheer jump') + `<b>${esc(text)}</b>`;
    d.onclick = () => { podiSound('jump'); setTimeout(() => d.remove(), 600); }; document.body.appendChild(d);
    setTimeout(() => d.remove(), 6000);
  };
  // Watches the goal from outside: cheers when today's goal turns from not met to met while you're on Drills.
  let day = '', met = false;
  setInterval(() => {
    if (!S.settings || typeof pkGoal !== 'function' || !pkGoal()) return;
    const t = today(), now = pkMet(t);
    if (t === day && now && !met && ui.view === 'drills') podiCheer('Goal met. Nice work!');
    day = t; met = now;
  }, 2000);
})();
