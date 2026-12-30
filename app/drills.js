/* ================= Drills (page 11): speaking drills for speed and clarity ================= */
// Speed words flashes a text one word at a time at a set pace. The drills use the same text (a doc in read mode,
// pasted text, or the built-in sample). A drill timer, a WPM test with your average, and focus mode.
VIEWS.push('drills');
ICONS.drill = '<path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>';

const DR_PASSAGES = [{
  title: 'Speed and clarity',
  items: [
    { k: 'tag', t: 'Practice text: read it at your top clear speed.' },
    { k: 'read', t: 'Every speech in a round is a race against the clock, so the debater who can say more in the same time, clearly, has more room to answer arguments, extend evidence and explain why their impacts outweigh. Speed is not a gimmick; it is a skill built the same way runners build endurance, with short daily sessions that push a little past comfort and then return to control.' },
    { k: 'tag', t: 'Clarity comes first, then pace.' },
    { k: 'read', t: 'A judge who cannot hear the words cannot flow them, and an argument that is not on the flow does not exist at the end of the round. That is why every drill starts slow, with each consonant finished and each vowel full, and only then speeds up. When the words start to blur, slow down for a sentence, find the rhythm again, and build back up instead of pushing through the mumble.' },
    { k: 'tag', t: 'Breathing sets the ceiling on speed.' },
    { k: 'read', t: 'Most speakers run out of air long before they run out of words. Breathe from the stomach, take quick breaths at natural pauses such as the end of a tag or the start of a new card, and never wait until the lungs are empty. A steady breathing pattern lets the voice stay even across a whole speech, which keeps the end of the rebuttal as clear as the beginning.' },
    { k: 'tag', t: 'Analytics should sound as fast as cards.' },
    { k: 'read', t: 'Reading evidence is easier than speaking in your own words, because the words are already on the page. Practice blocks and analytics out loud until they flow without filler, so the jump from a card to an argument you make yourself does not cost time. The goal is one smooth voice from the first word of the speech to the last.' },
  ],
}, {
  title: 'Deterrence',
  items: [
    { k: 'tag', t: 'Deterrence holds when the costs of attack clearly exceed the gains.' },
    { k: 'read', t: 'Deterrence is a relationship, not a weapon. It depends on what an adversary believes about capability, resolve and the consequences of acting, and every one of those beliefs can shift. When signals are inconsistent, when commitments look negotiable, or when a rival thinks it can win quickly and present the world with a finished outcome, the calculation changes. That is why credibility, communicated clearly and backed by visible preparation, matters as much as raw military strength.' },
    { k: 'tag', t: 'Miscalculation is the most likely path to escalation.' },
    { k: 'read', t: 'Most wars that scholars study did not begin with a deliberate decision to fight a long and costly conflict. They began with leaders who misread the other side, expected a short campaign, or believed that the window for action was closing. Overconfidence, incomplete information and domestic pressure to appear strong compound one another, and once forces are in contact, the room for careful judgment narrows quickly.' },
  ],
}, {
  title: 'Economic growth',
  items: [
    { k: 'tag', t: 'Productivity growth drives long-run prosperity.' },
    { k: 'read', t: 'Over decades, the biggest differences in living standards come from productivity: how much value an hour of work can create. Productivity rises when workers have better tools, better training and better ideas, and when capital flows toward the firms that use it well. Policies that discourage investment, distort prices or lock resources into declining industries slow that process, and the costs compound quietly year after year.' },
    { k: 'tag', t: 'Uncertainty freezes investment.' },
    { k: 'read', t: 'Businesses make long-term commitments based on what they expect the future to look like. When the rules governing taxes, trade or regulation might change sharply, the rational response is to wait. Delayed investment means slower hiring, fewer new products and weaker wage growth, which is why economists track policy uncertainty as closely as they track interest rates.' },
  ],
}, {
  title: 'Health care access',
  items: [
    { k: 'tag', t: 'Coverage alone does not guarantee access.' },
    { k: 'read', t: 'Having insurance and being able to see a doctor are not the same thing. Patients in rural areas may live hours from the nearest specialist, clinics may not accept every plan, and waiting lists for appointments can stretch for months. Expanding coverage without expanding the supply of providers risks turning a financial barrier into a scheduling barrier, leaving outcomes largely unchanged for the people who need care most.' },
    { k: 'tag', t: 'Preventive care reduces long-term costs.' },
    { k: 'read', t: 'Conditions caught early are usually cheaper and easier to treat. Regular screenings, vaccinations and management of chronic illnesses such as diabetes and hypertension keep patients out of emergency rooms and hospital beds. The savings take years to appear, which is why budget forecasts often understate the value of prevention and overstate its upfront price.' },
  ],
}, {
  title: 'Philosophy (long words)',
  items: [
    { k: 'tag', t: 'Epistemological humility should shape policymaking.' },
    { k: 'read', t: 'Institutional decision-makers routinely overestimate the reliability of their predictive models, mistaking methodological sophistication for genuine understanding. Unanticipated consequences proliferate precisely because complex sociotechnical systems resist comprehensive characterization. Acknowledging indeterminacy does not counsel paralysis; rather, it recommends incrementalism, reversibility and continuous reevaluation as preconditions for responsible governance.' },
    { k: 'tag', t: 'Representations structure what counts as a solution.' },
    { k: 'read', t: 'The vocabulary through which problems are articulated predetermines the range of conceivable responses. Securitizing discourses transform contestable political questions into existential emergencies, legitimizing extraordinary measures and marginalizing deliberation. Interrogating those representational practices is therefore not a distraction from substantive analysis but a prerequisite for it.' },
  ],
}, {
  title: 'Climate and energy',
  items: [
    { k: 'tag', t: 'Grid reliability is the bottleneck for clean energy.' },
    { k: 'read', t: 'Building new solar and wind capacity has become fast and inexpensive, but connecting it to the grid has not. Transmission lines take years to permit and construct, interconnection queues are backed up with thousands of projects, and storage is still scaling. Until the grid can move power from where it is generated to where it is used, new capacity will sit idle at exactly the moments it is most needed.' },
    { k: 'tag', t: 'Warming impacts are nonlinear.' },
    { k: 'read', t: 'Each additional increment of warming does more damage than the last. Heat waves become more frequent and more intense, crop yields fall faster at higher temperatures, and natural systems such as ice sheets and forests can cross thresholds beyond which change accelerates on its own. That is why small differences in emissions today translate into large differences in risk later.' },
  ],
}];
const drSample = () => DR_PASSAGES[(((S.drill || {}).pi || 0) % DR_PASSAGES.length + DR_PASSAGES.length) % DR_PASSAGES.length];

const DR_TWISTERS = [
  'Red leather, yellow leather, red leather, yellow leather.',
  'Unique New York, unique New York, you know you need unique New York.',
  'Six slippery snails slid slowly seaward.',
  'Truly rural, truly rural, truly rural.',
  'Toy boat, toy boat, toy boat, toy boat.',
  'Irish wristwatch, Swiss wristwatch, Irish wristwatch.',
  'Fresh French fried fish, fresh French fried fish.',
  'The sixth sick sheikh’s sixth sheep’s sick.',
  'Which wristwatches are Swiss wristwatches?',
  'Peggy Babcock, Peggy Babcock, Peggy Babcock.',
  'A proper copper coffee pot, a proper copper coffee pot.',
  'Specific Pacific, specific Pacific, specific Pacific.',
  'Thin sticks, thick bricks, thin sticks, thick bricks.',
  'Statistical analysis of the deterrence literature substantially undermines the probability calculus.',
  'Ontological insecurity epistemologically overdetermines securitization discourse.',
  'Counterplan competitiveness requires mutual exclusivity or net benefits, not mere textual distinction.',
  'She sells seashells by the seashore, and the shells she sells are surely seashells.',
  'Lesser leather never weathered wetter weather better.',
  'Eleven benevolent elephants, eleven benevolent elephants.',
  'Rubber baby buggy bumpers, rubber baby buggy bumpers.',
  'Greek grapes, Greek grapes, Greek grapes.',
  'Freshly fried flying fish, freshly fried flesh.',
  'A big black bug bit a big black bear.',
  'Six thick thistle sticks, six thick thistles stick.',
  'Imagine an imaginary menagerie manager managing an imaginary menagerie.',
  'Brisk brave brigadiers brandished broad bright blades.',
  'Pad kid poured curd pulled cod.',
  'Mixed biscuits, mixed biscuits, mixed biscuits.',
  'Biopolitical governmentality instrumentalizes populations through statistical normalization.',
  'Hegemonic stability theory presupposes unipolar preponderance and institutional entrenchment.',
  'Multilateral nonproliferation verification regimes require unprecedented transparency.',
  'Probabilistic extinction-level existential risk analysis overdetermines catastrophic magnitude.',
];
// The drills, after a routine many fast debaters use: a warmup, card drills, analytics, then stamina.
const DR_DRILLS = [
  { id: 'over', name: 'Overenunciation', mins: 3.5, how: 'Read slowly and exaggerate every sound: finish each consonant, open your mouth wide on every vowel. It should feel too careful. This builds the clarity you keep at full speed.' },
  { id: 'pen', name: 'Pen drill', mins: 3.5, how: 'Hold a pen sideways between your teeth and read as clearly as you can. Your mouth has to work harder to be understood. Then take the pen out and read the same text at speed: notice how much crisper it is.' },
  { id: 'crutch', name: 'Filler word', mins: 3.5, how: 'Say the filler word between every word of the text. It trains your mouth to move fast and keeps you from slurring words together. Change the word to switch it up.' },
  { id: 'back', name: 'Backwards', mins: 3.5, how: 'Start at the last word of each paragraph (the ▸) and read toward the first. With no sentences to lean on, your eyes have to take in every word, which builds the visual processing that lets you read ahead.' },
  { id: 'normal', name: 'Normal speed', mins: 3.5, how: 'Real evidence cards. Read the tag and cite, then the highlighted words at your top clear speed. If you start to blur, slow down for a sentence, then build back up.' },
  { id: 'cards', name: 'Card drills', mins: 3.5, how: 'Real cards, each its own exercise: the line on top says what it trains, and the highlighting is part of the drill (read only the green, then only the yellow, and so on). Read the highlighted words clearly at speed.' },
  { id: 'line', name: 'Line by line', mins: 3, how: 'Think while you spread. Their arguments land on the flow one at a time: answer each out loud, numbered, before the next one. Then check yourself against the sample answers.' },
  { id: 'rebut', name: 'Rebuttal', mins: 1.5, how: 'The whole list is in front of you and one clock is running, like a real rebuttal. Answer every argument, budgeting your time. When time is up, compare with the sample answers.' },
  { id: 'twist', name: 'Tongue twisters', mins: 3, how: 'Say each one until it is perfect three times in a row, then speed up. Long, many-syllable words train you for K and theory blocks.' },
  { id: 'stamina', name: 'Stamina', mins: 8, how: 'Spread through the whole text without stopping, and time it. No breaks: the point is to stay clear when you are tired, like the end of a 2NR.' },
  { id: 'ac', name: '1AC stamina', mins: 9, how: 'Spread the whole 1AC and keep going into the extra cards: tags and highlighted words only. When you stop or the time runs out, click the word you stopped on. It is marked and your speed is saved.' },
];
const DR_ROUTINE = ['over', 'crutch', 'back', 'normal'];
// Each drill's time: the one you set, or its usual one.
const drDur = id => ((S && S.drill && S.drill.secs) || {})[id] || DR_DRILLS.find(x => x.id === id).mins * 60;
const drRoutineMins = () => Math.round(drWarm().reduce((a, id) => a + drDur(id), 0) / 60);
const DR_IC = {
  ac: '<path d="M6 3h9l4 4v14H6z M9 10h7 M9 14h7 M9 18h4"/>',
  line: '<path d="M4 6h7M4 12h7M4 18h7M15 6h5M15 12h5M15 18h5"/>',
  rebut: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4"/>',
  over: '<path d="M4 12c2.5-4 5.5-6 8-6s5.5 2 8 6c-2.5 4-5.5 6-8 6s-5.5-2-8-6z"/><path d="M7 12h10"/>',
  pen: '<path d="M4 20l1.5-5L16 4.5a2.1 2.1 0 0 1 3 3L8.5 18z"/><path d="M14 6.5l3 3"/>',
  crutch: '<path d="M3 9a9 9 0 0 0 18 0z"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><circle cx="9" cy="13" r=".6"/><circle cx="12" cy="14.5" r=".6"/><circle cx="15" cy="13" r=".6"/>',
  back: '<path d="M11 6l-7 6 7 6zM20 6l-7 6 7 6z"/>',
  normal: '<path d="M7 5l12 7-12 7z"/>',
  cards: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M7.5 9h9M7.5 12.5h5"/><path d="M7.5 16h7" stroke-width="3" opacity=".45"/>',
  twist: '<path d="M4 5h16v11H9l-5 4z"/><path d="M7.5 10.5c1-1.5 2-1.5 3 0s2 1.5 3 0 2-1.5 3 0"/>',
  stamina: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M5 12h4l1.5-3 2.5 6 1.5-3H19"/>',
};
const drIc = id => `<svg class="ic dric" viewBox="0 0 24 24" aria-hidden="true">${DR_IC[id] || ''}</svg>`;

const DR = ui.drill = ui.drill || { tab: 'speed', i: 0, playing: false, drill: 'over', timer: { total: 210, left: 210, run: false, at: 0 }, test: null, routine: null };
const drS = () => { S.drill = S.drill || {}; const d = S.drill; d.wpm = d.wpm || 300; d.chunk = d.chunk || 1; d.tests = d.tests || []; d.crutch = d.crutch || 'watermelon'; if (d.focus === undefined) d.focus = true; return d; };
const drDoc = () => (S.drill && S.drill.doc && S.drill.doc.items && S.drill.doc.items.length ? S.drill.doc : drSample());
// The words, in order, each with whether it's in a tag.
function drWords() {
  const doc = drDoc(); if (DR._w && DR._wdoc === doc) return DR._w;
  const w = [];
  for (const it of doc.items) for (const x of String(it.t).split(/\s+/).filter(Boolean)) w.push({ t: x, tag: it.k === 'tag' });
  DR._w = w; DR._wdoc = doc; return w;
}
const drFmt = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function renderDrills() {
  const d = drS(), v = $('#v-drills'), doc = drDoc(), words = drWords();
  document.documentElement.classList.toggle('drillfocus', !!d.focus && !document.body.classList.contains('touring'));
  v.innerHTML = `<header class="vh"><div><div class="lbl">Speed, clarity, card reading and speech recordings</div><h1>Drills</h1></div>
      <div class="tools"><button class="btn" data-dr="focus">${d.focus ? 'Leave focus' : 'Focus'} <kbd>Esc</kbd></button></div></header>
    <div class="drsrc">
      <span class="lbl">Text</span>${DR.tab === 'drills' && !(S.drill && S.drill.doc) ? '<b>Each drill has its own passages</b><span class="lbl">load a doc to use your own</span>' : `<b>${esc(doc.title)}</b><span class="lbl">${words.length.toLocaleString()} words${doc.mode ? ' · ' + esc(doc.mode) : ''}</span>`}
      <span class="grow"></span>
      <label class="btn">Load a doc<input type="file" id="drFile" accept=".docx,.txt,.md,.pdf" hidden></label>
      <button class="btn" data-dr="paste">Paste text</button>
      <button class="btn" data-dr="mine">My cards</button>
      ${S.drill && S.drill.doc ? '<button class="btn" data-dr="sample" title="Clear the doc and go back to the practice passages">Clear doc ×</button>' : DR.tab === 'drills' ? '' : '<button class="btn" data-dr="pnext" title="Next practice passage">Next passage ›</button>'}
    </div>
    ${seg('drtab', [['speed', 'Speed words'], ['drills', 'Drills'], ['test', 'WPM test'], ['timer', 'Timer'], ['rec', 'Record'], ['progress', 'Progress']], DR.tab)}
    <div id="drBody" class="drbody"></div>`;
  drBody();
}
function drBody() {
  const el = $('#drBody'); if (!el) return;
  const t = DR.tab;
  if (t !== 'rec' && typeof recOff === 'function') recOff(); // the camera is only on in Record
  el.innerHTML = t === 'speed' ? drSpeedHTML() : t === 'drills' ? drDrillsHTML() : t === 'test' ? drTestHTML() : t === 'rec' ? recHTML() : t === 'progress' ? drProgressHTML() : drTimerHTML();
  if (t === 'speed') drShow();
  if (t === 'rec') recMount();
}

/* --- A: Speed words --- */
function drSpeedHTML() {
  const d = drS(), n = drWords().length;
  return `<div class="drflash" id="drFlash" aria-live="off"><div class="drctx" id="drCtx"></div><div class="drword" id="drWord"></div><div class="drguide" aria-hidden="true"></div></div>
    <div class="drprog"><i id="drProg"></i></div>
    <div class="drctl">
      <button class="btn" data-dr="back" title="Back 10 words (←)">‹ 10</button>
      <button class="btn solid drplay" data-dr="play">${DR.playing ? 'Pause' : 'Play'} <kbd>Space</kbd></button>
      <button class="btn" data-dr="fwd" title="Forward 10 words (→)">10 ›</button>
      <button class="btn" data-dr="restart">Start over</button>
      <span class="grow"></span>
      <span class="lbl" id="drPos"></span>
    </div>
    <div class="drset">
      <label><span class="lbl">Speed: <b id="drWpmV">${d.wpm}</b> words a minute</span><input type="range" id="drWpm" min="100" max="900" step="10" value="${d.wpm}"></label>
      <label><span class="lbl">Words at a time</span>${seg('drchunk', [['1', '1'], ['2', '2'], ['3', '3']], String(d.chunk))}</label>
      <label><span class="lbl">Ramp up</span>${seg('drramp', [['off', 'Off'], ['on', '+10 every 10 seconds']], d.ramp ? 'on' : 'off')}</label>
    </div>
    <p class="note">Read each word aloud as it flashes. Start where you’re clear and push up 10–20 words a minute at a time. ↑ ↓ change speed. The whole text at this speed takes ${drFmt(n / d.wpm * 60)}.</p>`;
}
function drShow() {
  const w = drWords(), d = drS(), el = $('#drWord'); if (!el) return;
  DR.i = Math.min(Math.max(0, DR.i), Math.max(0, w.length - 1));
  const chunk = w.slice(DR.i, DR.i + d.chunk);
  if (d.chunk === 1 && chunk[0]) {
    // a pivot letter in red so the eye stays put
    const x = chunk[0].t, p = Math.min(x.length - 1, Math.max(0, Math.floor((x.length - 1) * 0.35)));
    el.innerHTML = `<span class="drl">${esc(x.slice(0, p))}</span><span class="drp">${esc(x[p] || '')}</span><span class="drr">${esc(x.slice(p + 1))}</span>`;
  } else el.innerHTML = `<span class="drc">${esc(chunk.map(c => c.t).join(' '))}</span>`;
  el.classList.toggle('tag', !!(chunk[0] && chunk[0].tag));
  $('#drCtx').textContent = chunk[0] && chunk[0].tag ? 'Tag' : '';
  $('#drProg').style.width = (w.length ? (DR.i / w.length) * 100 : 0) + '%';
  $('#drPos').textContent = `${DR.i.toLocaleString()} of ${w.length.toLocaleString()} · ${drFmt((w.length - DR.i) / d.wpm * 60)} left`;
  const pb = $('[data-dr=play]'); if (pb) pb.innerHTML = `${DR.playing ? 'Pause' : 'Play'} <kbd>Space</kbd>`;
}
function drTick() {
  clearTimeout(DR.to); if (!DR.playing) return;
  const w = drWords(), d = drS();
  if (DR.i + d.chunk >= w.length) { DR.playing = false; DR.i = w.length - 1; drShow(); toast('Done: the whole text at ' + d.wpm + ' wpm'); return; }
  const cur = w[DR.i]; let ms = 60000 / d.wpm * d.chunk;
  if (cur && /[.!?;:]$/.test(cur.t)) ms *= 1.6; else if (cur && /,$/.test(cur.t)) ms *= 1.25;
  DR.i += d.chunk;
  drShow(); DR.to = setTimeout(drTick, ms);
}
function drSetWpm(n) { const d = drS(); d.wpm = Math.max(100, Math.min(900, n)); const r = $('#drWpm'); if (r) { r.value = d.wpm; $('#drWpmV').textContent = d.wpm; } if (DR.playing) { d.top = d.top || {}; d.top[today()] = Math.max(d.top[today()] || 0, d.wpm); } }
// Ramp up: +10 words a minute for every 10 seconds of playing. The speed slider shows it climbing.
function drRampStep(ms) {
  if (!drS().ramp) return;
  DR.rampMs = (DR.rampMs || 0) + ms;
  while (DR.rampMs >= 10000) { DR.rampMs -= 10000; drSetWpm(drS().wpm + 10); }
}
function drPlay(on) {
  DR.playing = on === undefined ? !DR.playing : on;
  if (DR.playing) { const d = drS(); d.top = d.top || {}; d.top[today()] = Math.max(d.top[today()] || 0, d.wpm); }
  if (DR.playing && DR.i >= drWords().length - 1) DR.i = 0;
  clearInterval(DR.riv);
  if (DR.playing) { DR.from = DR.from || drS().wpm; let at = Date.now(); DR.riv = setInterval(() => { if (!DR.playing) return clearInterval(DR.riv); const now = Date.now(); drRampStep(now - at); at = now; }, 100); }
  drShow(); if (DR.playing) DR.to = setTimeout(drTick, 250); else { clearTimeout(DR.to); save(); }
}
// Back to the first word, at the speed you started from.
function drRestart() { DR.i = 0; DR.rampMs = 0; if (DR.from) drSetWpm(DR.from); DR.from = DR.playing ? drS().wpm : 0; drShow(); save(); }

/* --- B: Drills from the doc --- */
function drDrillText(id) {
  const d = drS();
  if (id === 'cards') {
    const n = DR_CARDS.length, i = ((DR.ci || 0) % n + n) % n, c = DR_CARDS[i];
    return `<div class="drcyc"><button class="btn" data-dr="cprev" aria-label="Previous card">‹</button><span><span class="lbl">Card ${i + 1} of ${n}</span></span><button class="btn" data-dr="cnext" aria-label="Next card">›</button></div>
      <div class="drcard"><p class="drtag">${c.tag}</p>${c.paras.map(x => x.trim() ? `<p>${x}</p>` : '<p class="drgap"></p>').join('')}</div>
      <p class="note">← → also move between cards.</p>`;
  }
  if (id === 'line' || id === 'rebut') return drArgHTML(id);
  if (id === 'twist') {
    const n = DR_TWISTERS.length, i = ((DR.tw || 0) % n + n) % n, reps = DR.twr || 0;
    return `<div class="drtwone"><div class="lbl">Tongue twister ${i + 1} of ${n}</div><p class="drtwbig">${esc(DR_TWISTERS[i])}</p>
      <div class="drtwreps" aria-label="Perfect in a row">${[0, 1, 2].map(k => `<i class="${k < reps ? 'on' : ''}"></i>`).join('')}<span class="lbl">${reps >= 3 ? 'Perfect three times. Next one!' : 'Perfect in a row'}</span></div>
      <div class="actions"><button class="btn" data-dr="twprev">‹ Back</button><button class="btn solid" data-dr="twgood">Perfect ✓</button><button class="btn" data-dr="twmiss">Slipped</button><button class="btn" data-dr="twnext">Next ›</button><button class="btn" data-dr="twrand">Shuffle</button></div>
      <p class="note">Say it until it’s perfect three times in a row, then speed up. ← → also move between them.</p></div>`;
  }
  if (id === 'ac') return drAcHTML();
  const own = S.drill && S.drill.doc;
  if (id === 'normal' && !own) {
    const c = DR_EVIDENCE[drAt(id)];
    return `<div class="drcard"><p class="drtag">${esc(c.tag)}</p><p>${c.cite}</p>${c.body.map(x => `<p>${drHl(x)}</p>`).join('')}</div>`;
  }
  const paras = own ? drDoc().items : DR_SETS[id][drAt(id)].items;
  const p = it => `<p class="${it.k === 'tag' ? 'drtag' : ''}">${it.t}</p>`;
  if (id === 'crutch') return paras.map(it => p({ k: it.k, t: esc(it.t).split(/\s+/).filter(Boolean).join(` <i class="drfill">${esc(d.crutch)}</i> `) })).join('');
  if (id === 'back') return paras.map(it => p({ k: it.k, t: esc(it.t) + ' <i class="drstart" title="Start here">▸</i>' })).join('');
  return paras.map(it => p({ k: it.k, t: esc(it.t) })).join('');
}
function drDrillsHTML() {
  const d = drS(), dr = DR_DRILLS.find(x => x.id === DR.drill) || DR_DRILLS[0], ro = DR.routine;
  return `<div class="drdrills">
    <div class="drlist">${DR_DRILLS.map(x => `<button class="drli ${x.id === dr.id ? 'on' : ''}" data-drill="${x.id}">${drIc(x.id)}<b>${esc(x.name)}</b><span class="lbl">${x.id === 'line' ? '' : drFmt(drDur(x.id))}</span></button>`).join('')}
      <div class="drroutine"><div class="lbl h">Daily warmup · ${drRoutineMins()} min</div><p class="note">${drWarm().map(id => esc(DR_DRILLS.find(x => x.id === id).name)).join(', ')}. The timer moves you to the next one.</p><details ${DR.pick ? 'open' : ''}><summary>Choose drills</summary>${drPickHTML()}</details>
        <button class="btn ${ro ? '' : 'solid'}" data-dr="routine">${ro ? 'Stop the warmup' : 'Start the warmup'}</button></div>
      <p class="note">Do 15 minutes a day, 30 in the weeks before a tournament. Card drills, analytics and stamina work best at different times of day.</p></div>
    <div class="drmain">
      <div class="drhead"><div><div class="lbl">${ro ? `Warmup · ${ro.step + 1} of ${drWarm().length}` : 'Drill'}</div><h2>${drIc(dr.id)}${esc(dr.name)}</h2></div>${dr.id === 'line' ? '' : drMiniTimer(dr.id)}</div>
      <p class="drhow">${esc(dr.how)}</p>
      ${['over', 'pen', 'crutch', 'back', 'normal', 'stamina'].includes(dr.id) ? '<p style="margin:0 0 10px"><button class="btn" data-dr="fin">Finished reading (saves your speed)</button></p>' : ''}
      ${dr.id === 'crutch' ? `<div class="drcrutch"><span class="lbl">Filler word</span>${seg('drcrutch', ['watermelon', 'and', 'now', 'especially', 'ad hoc'].map(x => [x, x]), d.crutch)}</div>` : ''}
      ${!['twist', 'cards', 'ac'].includes(dr.id) ? drCycler(dr.id) : ''}
      ${dr.id === 'ac' ? `<p class="note" id="drAcNote" role="status">${drAcNote()}</p>` : ''}
      <div class="drtext ${dr.id}">${drDrillText(dr.id)}</div>
    </div></div>`;
}
// The warmup's drills: the picked ones first, in the order they run, with arrows to move them.
function drPickHTML() {
  const w = drWarm(), all = DR_DRILLS.filter(x => x.id !== 'line' && x.id !== 'ac');
  const arrow = (x, by, off) => `<button class="btn" data-drmove="${x.id}" data-by="${by}" ${off ? 'disabled' : ''} aria-label="Move ${esc(x.name)} ${by < 0 ? 'earlier' : 'later'}">${by < 0 ? '↑' : '↓'}</button>`;
  return [...w.map(id => all.find(x => x.id === id)), ...all.filter(x => !w.includes(x.id))].map((x, i) => `<div class="drpick"><label><input type="checkbox" data-drwarm="${x.id}" ${i < w.length ? 'checked' : ''}> ${esc(x.name)}</label>${i < w.length ? arrow(x, -1, !i) + arrow(x, 1, i === w.length - 1) : ''}</div>`).join('') + '<button class="btn" data-dr="wreset">Reset to default</button>';
}
function drMove(id, by) {
  const d = drS(), w = [...drWarm()], i = w.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= w.length) return;
  [w[i], w[j]] = [w[j], w[i]]; d.warm = w; save(); DR.pick = true; drBody();
}
// The 1AC: every word that gets read is numbered, so a click marks where you stopped.
const DR_AC = [...DR_1AC, ...DR_EVIDENCE.filter(c => c.title === 'Antimicrobial resistance').flatMap(c => [['t', c.tag], ['c', c.cite.replace(/<\/?b>/g, '')], ...c.body.map(x => ['p', x])])];
let drAcWords = 0;
function drAcHTML() {
  let n = 0;
  const words = s => s.replace(/\S+/g, w => { n++; return `<span class="drw${DR.ac && DR.ac.n === n ? ' stop' : ''}" data-drw="${n}">${esc(w)}</span>`; });
  const html = DR_AC.map(([k, t]) => k === 't' ? `<p class="drtag">${words(t)}</p>`
    : `<p class="${k === 'c' ? 'drcite' : ''}">${t.split(/\[\[(.*?)\]\]/g).map((x, i) => i % 2 ? `<mark class="dhc"><u>${words(x)}</u></mark>` : esc(x)).join('')}</p>`).join('');
  drAcWords = n;
  return `<div class="drcard">${html}</div>`;
}
const drAcNote = () => DR.ac ? `Stopped at word ${DR.ac.n} of ${DR.ac.of}: ${DR.ac.wpm} words a minute. Saved to Progress.` : 'Press Start, read, then click the word you stopped on.';
function drAcStop(el) {
  const tm = DR.timer, secs = DR.tfor === 'ac' ? tm.total - tm.left : 0, n = +el.dataset.drw;
  if (secs < 5) return toast('Press Start and read first, then click the word you stopped on');
  const wpm = Math.round(n / (secs / 60));
  if (wpm > 600) return toast('That would be ' + wpm + ' words a minute. Click the last word you actually read.');
  drTimerGo(false);
  const d = drS(), at = DR.ac ? DR.ac.at : Date.now(); // clicking another word fixes this attempt's mark
  d.reads = (d.reads || []).filter(r => !(r.id === 'ac' && r.at === at)).concat({ at, id: 'ac', wpm }).slice(-400); save();
  DR.ac = { at, n, wpm, of: drAcWords };
  $$('.drw.stop').forEach(x => x.classList.remove('stop')); el.classList.add('stop'); $('#drAcNote').textContent = drAcNote();
}
// With no doc loaded, step through this drill's own passages.
const drList = id => ({ normal: DR_EVIDENCE, line: DR_LINE, rebut: DR_REBUT })[id] || DR_SETS[id];
const drAt = id => { const n = drList(id).length; return ((((drS().at || {})[id] || 0) % n) + n) % n; };
function drCycler(id) {
  if (S.drill && S.drill.doc && id !== 'line' && id !== 'rebut') return '';
  const list = drList(id), i = drAt(id);
  return `<div class="drcyc"><button class="btn" data-dr="sprev" aria-label="Previous passage">‹</button><span><span class="lbl">${{ normal: 'Card', line: 'Flow', rebut: 'Flow' }[id] || 'Passage'} ${i + 1} of ${list.length}</span> <b>${esc(list[i].title)}</b></span><button class="btn" data-dr="snext" aria-label="Next passage">›</button></div>`;
}
function drPass(n) { const d = drS(); d.pi = ((d.pi || 0) + n + DR_PASSAGES.length) % DR_PASSAGES.length; DR.i = 0; DR.pass = null; DR._w = null; save(); renderDrills(); }
function drTw(n) { DR.tw = ((DR.tw || 0) + n + DR_TWISTERS.length) % DR_TWISTERS.length; DR.twr = 0; drBody(); }
function drMiniTimer(id) {
  const tm = DR.timer;
  if (!tm.run && DR.tfor !== id) { tm.total = tm.left = drDur(id); DR.tfor = id; }
  return `<div class="drmini"><button class="btn" data-dr="tless" title="30 seconds less" aria-label="30 seconds less">−30s</button><b id="drMiniT">${drFmt(tm.left)}</b><button class="btn" data-dr="tmore" title="30 seconds more" aria-label="30 seconds more">+30s</button><button class="btn solid" data-dr="tgo">${tm.run ? 'Pause' : 'Start'}</button><button class="btn" data-dr="treset">Stop</button><button class="btn" data-dr="trestart">Restart <kbd>R</kbd></button></div>`;
}
function drPickDrill(id, keepTimer) {
  drLineReset(); DRL.key = ''; DR.drill = id; const dr = DR_DRILLS.find(x => x.id === id);
  if (!keepTimer && dr) { drSetTimer(drDur(id)); DR.tfor = id; }
  drBody();
}

/* --- C: Timer (on this page only) --- */
// Change the current drill's time, keeping it for next time. A running timer carries on.
function drAdjust(by) {
  const d = drS(), tm = DR.timer, run = tm.run, next = Math.max(30, Math.min(3600, drDur(DR.drill) + by)), diff = next - drDur(DR.drill);
  d.secs = d.secs || {}; d.secs[DR.drill] = next; save();
  if (run) drTimerGo(false);
  const used = DR.tfor === DR.drill ? tm.total - tm.left : 0;
  tm.total = next; tm.left = Math.max(0, next - used); DR.tfor = DR.drill;
  if (run) drTimerGo(true);
  drBody();
}
function drSetTimer(secs) { DR.tfor = null; DR.ac = null; const tm = DR.timer; tm.total = tm.left = secs; tm.run = false; clearInterval(DR.tiv); drPaintTimer(); }
function drTimerGo(on) {
  const tm = DR.timer; tm.run = on === undefined ? !tm.run : on;
  clearInterval(DR.tiv);
  if (tm.run) { if (tm.left <= 0) { tm.left = tm.total; DR.ac = null; } const start = tm.left; tm.at = Date.now() + (start === tm.total ? 3000 : 0); /* a fresh start counts down 3-2-1 first */ DR.tiv = setInterval(() => { const was = tm.left; tm.left = start - Math.max(0, Date.now() - tm.at) / 1000; if (was > 60 && tm.left <= 60 && tm.left > 0) drBeep([0]); if (tm.left <= 0) { tm.left = 0; tm.run = false; clearInterval(DR.tiv); drBeep(); drTimerDone(); } drPaintTimer(); }, 200); }
  drPaintTimer();
}
function drTimerDone() {
  if (!DR.routine && DR.tab === 'drills' && DR.drill === 'rebut') { DRL.done = true; drBody(); }
  const ro = DR.routine;
  if (ro && DR.tab === 'drills') {
    ro.step++;
    if (ro.step >= drWarm().length) { DR.routine = null; S.drill.routines = (S.drill.routines || 0) + 1; save(); toast('Warmup done. Nice work.'); drBody(); return; }
    drPickDrill(drWarm()[ro.step]); toast('Next: ' + DR_DRILLS.find(x => x.id === drWarm()[ro.step]).name); drTimerGo(true); return;
  }
  toast(DR.tab === 'drills' && DR.drill === 'ac' ? 'Time. Click the last word you read.' : 'Time');
}
function drPaintTimer() {
  const tm = DR.timer, a = $('#drMiniT'), b = $('#drBigT');
  const wait = tm.run ? Math.ceil((tm.at - Date.now()) / 1000) : 0, t = wait > 0 ? String(wait) : drFmt(tm.left);
  if (a) a.textContent = t;
  if (b) b.textContent = t;
  $$('[data-dr=tgo]').forEach(x => x.textContent = tm.run ? 'Pause' : tm.left < tm.total && tm.left > 0 ? 'Resume' : 'Start');
  const ring = $('#drRing'); if (ring) ring.style.setProperty('--p', tm.total ? (1 - tm.left / tm.total) : 0);
  const big = $('.drbig'); if (big) big.classList.toggle('low', tm.run && tm.left <= 10);
}
function drBeep(at = [0, .25, .5]) {
  try { const A = window.AudioContext || window.webkitAudioContext, c = new A(); at.forEach(t => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.18, c.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + t + .2); o.connect(g).connect(c.destination); o.start(c.currentTime + t); o.stop(c.currentTime + t + .22); }); } catch { }
}
function drTimerHTML() {
  const tm = DR.timer;
  return `<div class="drtimer">
    <div class="drbig" id="drRing"><b id="drBigT">${drFmt(tm.left)}</b></div>
    <div class="drctl"><button class="btn solid" data-dr="tgo">${tm.run ? 'Pause' : 'Start'} <kbd>Space</kbd></button><button class="btn" data-dr="treset">Stop</button><button class="btn" data-dr="trestart">Restart <kbd>R</kbd></button></div>
    <div class="drpre">${[[60, '1:00'], [120, '2:00'], [180, '3:00'], [210, '3:30'], [300, '5:00'], [480, '8:00'], [900, '15:00']].map(([s, l]) => `<button class="chip ${tm.total === s ? 'on' : ''}" data-drt="${s}">${l}</button>`).join('')}
      <form id="drCustom" class="drcustom" autocomplete="off"><input placeholder="m:ss" aria-label="Custom time" size="5"><button class="btn">Set</button></form></div>
    <p class="note">This timer is just for drills: it doesn’t touch your speech timer or the Tracker. It beeps when time is up.</p></div>`;
}

/* --- E: WPM test --- */
function drPassage() {
  // about 250 words from the text, starting at a paragraph
  const items = drDoc().items.filter(it => it.k !== 'tag'), all = [];
  for (const it of items) all.push(...String(it.t).split(/\s+/).filter(Boolean));
  if (!DR.pass || DR.passDoc !== drDoc()) { const start = all.length > 300 ? Math.floor(Math.random() * (all.length - 260)) : 0; DR.pass = all.slice(start, start + 250); DR.passDoc = drDoc(); }
  return DR.pass;
}
function drTestHTML() {
  const d = drS(), t = DR.test, words = drPassage(), tests = d.tests.slice(-30);
  const avg = tests.length ? Math.round(tests.slice(-10).reduce((a, x) => a + x.wpm, 0) / Math.min(10, tests.length)) : 0;
  const best = tests.length ? Math.max(...tests.map(x => x.wpm)) : 0, max = Math.max(best, 100);
  const state = !t || t.result ? 'ready' : t.end ? 'pick' : 'run';
  return `<div class="drtest">
    <div class="drstats">
      <div class="tnstat"><b>${avg || '—'}</b><span>average wpm (last ${Math.min(10, tests.length) || 10})</span></div>
      <div class="tnstat"><b>${best || '—'}</b><span>best</span></div>
      <div class="tnstat"><b>${tests.length ? tests[tests.length - 1].wpm : '—'}</b><span>last</span></div>
      <div class="tnstat"><b>${d.tests.length}</b><span>tests</span></div>
      <div class="drbars" aria-label="Your last tests">${tests.map(x => `<i style="height:${Math.round(x.wpm / max * 100)}%" title="${x.wpm} wpm · ${new Date(x.at).toLocaleDateString()}"></i>`).join('')}</div>
    </div>
    <div class="drctl">
      ${state === 'ready' ? `<button class="btn solid" data-dr="tstart">Start reading <kbd>Space</kbd></button><button class="btn" data-dr="tnew">Another passage</button>` : ''}
      ${state === 'run' ? `<button class="btn solid" data-dr="tstop">Stop <kbd>Space</kbd></button><b class="drclock" id="drClock">0:00</b>` : ''}
      ${state === 'pick' ? `<span>Click the last word you read${t.all ? '' : ''}.</span><button class="btn" data-dr="tall">I read it all</button><button class="link" data-dr="tcancel">Cancel</button>` : ''}
      ${t && t.result ? `<span class="drres"><b>${t.result.wpm}</b> wpm · ${t.result.words} words in ${drFmt(t.result.secs)}</span>` : ''}
    </div>
    <div class="drpass ${state}">${words.map((w, i) => `<span data-dw="${i}" class="${t && t.result && i < t.result.words ? 'read' : ''}">${esc(w)}</span>`).join(' ')}</div>
    <p class="note">Read the passage aloud at your top clear speed. Stop when you reach the end or want to stop, then click the last word you read. Your average is of your last 10 tests.${d.tests.length ? ' <button class="link" data-dr="tclear">Clear history</button>' : ''}</p>
  </div>`;
}
function drTestStart() { DR.test = { start: Date.now() }; drBody(); DR.civ = setInterval(() => { const c = $('#drClock'); if (c && DR.test && !DR.test.end) c.textContent = drFmt((Date.now() - DR.test.start) / 1000); }, 250); }
function drTestStop() { clearInterval(DR.civ); if (DR.test) DR.test.end = Date.now(); drBody(); }
function drTestPick(n) {
  const t = DR.test; if (!t || !t.end) return;
  const secs = (t.end - t.start) / 1000; if (secs < 3) { toast('That was under 3 seconds: try again'); DR.test = null; return drBody(); }
  const wpm = Math.round(n / (secs / 60)), d = drS();
  t.result = { wpm, words: n, secs }; d.tests.push({ at: Date.now(), wpm, words: n, secs: Math.round(secs) }); if (d.tests.length > 200) d.tests = d.tests.slice(-200);
  save(); const keep = t.result; DR.test = { result: keep }; drBody(); DR.test = null; DR.pass = null;
}

/* --- Load a doc in read mode, or paste text --- */
async function drLoadFile(file) {
  if (!file) return;
  if (file.size > 25e6) return toast('That file is over 25 MB');
  toast('Reading ' + file.name + '…');
  const b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(file); }).catch(() => '');
  const r = await api('POST', './api/drill/doc', { name: file.name, data: b64 }).catch(e => ({ error: e.message }));
  if (r.error || !r.items || !r.items.length) return toast(r.error || 'Couldn’t find any text in that file');
  drSetDoc({ title: r.title || file.name, items: r.items, mode: r.mode });
  toast(r.mode === 'read mode' ? 'Loaded in read mode: tags and highlighted words' : 'Loaded');
}
function drSetDoc(doc) { drS().doc = doc; DR.i = 0; DR.pass = null; DR._w = null; DR.playing = false; clearTimeout(DR.to); save(); renderDrills(); }
function drPaste() {
  openDrawer(`<div class="lbl">Drills</div><h2>Paste text</h2>
    <form id="drPasteF"><label><span class="lbl">Title</span><input name="title" placeholder="e.g. Politics DA 1NC"></label>
    <label><span class="lbl">Text (a blank line starts a new paragraph)</span><textarea name="text" rows="14" placeholder="Paste a card, a block or anything to read"></textarea></label>
    <div class="actions"><button class="btn solid">Use this text</button></div></form>`, 'drill');
  $('#drPasteF').onsubmit = e => {
    e.preventDefault(); const f = e.target, text = f.text.value.trim(); if (!text) return;
    const items = text.split(/\n\s*\n/).map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean).map(t => ({ k: 'read', t: t.slice(0, 20000) }));
    closeDrawer(); drSetDoc({ title: f.title.value.trim() || 'Pasted text', items: items.slice(0, 2000) });
  };
}

/* --- Focus: the drills are the only thing on screen --- */
const _drGo = go;
go = function (v) { if (v !== 'drills') { document.documentElement.classList.remove('drillfocus'); if (DR.playing) drPlay(false); if (typeof recOff === 'function') recOff(); } return _drGo(v); };
RENDERERS.drills = renderDrills;

(function bindDrills() {
  const v = $('#v-drills');
  v.addEventListener('click', e => {
    const sb = e.target.closest('[data-seg] button');
    if (sb) {
      const k = sb.parentElement.dataset.seg, val = sb.dataset.v, d = drS();
      if (k === 'drtab') { if (DR.playing) drPlay(false); DR.tab = val; return renderDrills(); }
      if (k === 'drchunk') { d.chunk = +val; save(); return drBody(); }
      if (k === 'drramp') { d.ramp = val === 'on'; save(); return drBody(); }
      if (k === 'drpace') { d.pace = +val; save(); drLineReset(); return drBody(); }
      if (k === 'drcrutch') { d.crutch = val; save(); return drBody(); }
    }
    const dl = e.target.closest('[data-drill]'); if (dl) { DR.routine = null; return drPickDrill(dl.dataset.drill); }
    const wd = e.target.closest('[data-drw]'); if (wd) return drAcStop(wd);
    const mv = e.target.closest('[data-drmove]'); if (mv) return drMove(mv.dataset.drmove, +mv.dataset.by);
    const mk = e.target.closest('[data-drmark]'); if (mk) { DRL.mark[mk.dataset.drmark] = !DRL.mark[mk.dataset.drmark]; DRL.saved = false; return drBody(); }
    const dt = e.target.closest('[data-drt]'); if (dt) { drSetTimer(+dt.dataset.drt); return drBody(); }
    const dw = e.target.closest('[data-dw]'); if (dw && DR.test && DR.test.end) return drTestPick(+dw.dataset.dw + 1);
    const a = e.target.closest('[data-dr]')?.dataset.dr; if (!a) return;
    if (a === 'focus') { const d = drS(); d.focus = !d.focus; save(); return renderDrills(); }
    if (a === 'paste') return drPaste();
    if (a === 'mine') return drMine();
    if (a === 'fin') return drFinished();
    if (a === 'lgo') { DRL.saved = false; return drLineGo(); }
    if (a === 'ldone') { drTimerGo(false); DRL.done = true; return drBody(); }
    if (a === 'lsave') { const set = drList(DR.drill)[drAt(DR.drill)]; drScore(DR.drill, Object.values(DRL.mark).filter(Boolean).length, set.args.length); DRL.saved = true; toast('Saved to Progress'); return drBody(); }
    if (a === 'sample') { delete S.drill.doc; DR.i = 0; DR.pass = null; DR._w = null; save(); return renderDrills(); }
    if (a === 'pnext') return drPass(1);
    if (a === 'snext' || a === 'sprev') { const s = drS(); s.at = s.at || {}; s.at[DR.drill] = drAt(DR.drill) + (a === 'snext' ? 1 : -1); save(); return drBody(); }
    if (a === 'tmore' || a === 'tless') return drAdjust(a === 'tmore' ? 30 : -30);
    if (a === 'cnext' || a === 'cprev') { DR.ci = ((DR.ci || 0) + (a === 'cnext' ? 1 : -1) + DR_CARDS.length) % DR_CARDS.length; drBody(); const t = $('.drtext'); if (t) t.scrollTop = 0; return; }
    if (a === 'twnext') return drTw(1);
    if (a === 'twprev') return drTw(-1);
    if (a === 'twrand') { DR.tw = Math.floor(Math.random() * DR_TWISTERS.length); DR.twr = 0; return drBody(); }
    if (a === 'twgood') { DR.twr = (DR.twr || 0) + 1; if (DR.twr > 3) return drTw(1); drBody(); if (DR.twr === 3) setTimeout(() => { if (DR.twr === 3 && DR.drill === 'twist') drTw(1); }, 900); return; }
    if (a === 'twmiss') { DR.twr = 0; return drBody(); }
    if (a === 'play') return drPlay();
    if (a === 'back') { DR.i -= 10; return drShow(); }
    if (a === 'fwd') { DR.i += 10; return drShow(); }
    if (a === 'restart') return drRestart();
    if (a === 'wreset') { delete drS().warm; save(); DR.pick = true; return drBody(); }
    if (a === 'tgo') return drTimerGo();
    if (a === 'trestart') { drSetTimer(DR.timer.total); if (DR.tab === 'drills') DR.tfor = DR.drill; return drTimerGo(true); } // from the full time, running; a warmup carries on
    if (a === 'treset') { DR.routine = null; drSetTimer(DR.timer.total); if (DR.tab === 'drills') { DR.tfor = DR.drill; drBody(); } return; } // Stop: back to the full time
    if (a === 'routine') { if (DR.routine) { DR.routine = null; drSetTimer(DR.timer.total); return drBody(); } DR.routine = { step: 0 }; drPickDrill(drWarm()[0]); return drTimerGo(true); }
    if (a === 'tstart') return drTestStart();
    if (a === 'tstop') return drTestStop();
    if (a === 'tall') return drTestPick(drPassage().length);
    if (a === 'tcancel') { DR.test = null; return drBody(); }
    if (a === 'tnew') { DR.pass = null; return drBody(); }
    if (a === 'tclear') return undoable('Cleared your speed test history', ['drill'], () => { drS().tests = []; drBody(); });
  });
  v.addEventListener('input', e => { if (e.target.id === 'drWpm') { DR.from = 0; DR.rampMs = 0; drSetWpm(+e.target.value); drShow(); } });
  v.addEventListener('change', e => { const w = e.target.dataset.drwarm; if (w) { const d = drS(); d.warm = e.target.checked ? [...drWarm(), w] : drWarm().filter(id => id !== w); save(); DR.pick = true; return drBody(); } if (e.target.id === 'drWpm') save(); if (e.target.id === 'drFile') drLoadFile(e.target.files[0]); });
  v.addEventListener('submit', e => {
    if (e.target.id !== 'drCustom') return; e.preventDefault();
    const s = $('input', e.target).value.trim(), m = s.match(/^(\d+)(?::(\d{1,2}))?$/); if (!m) return toast('Type minutes, or m:ss');
    drSetTimer(m[2] !== undefined ? +m[1] * 60 + +m[2] : +m[1] * 60); drBody();
  });
  // drag a file onto the page
  v.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  v.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) { e.preventDefault(); drLoadFile(f); } });
  document.addEventListener('keydown', e => {
    if (ui.view !== 'drills' || e.metaKey || e.ctrlKey || e.altKey || drawer.classList.contains('on')) return;
    if (e.target.closest('input,textarea,select,[contenteditable]')) return;
    if (e.key === 'Escape') { const d = drS(); if (d.focus) { d.focus = false; save(); renderDrills(); } return; }
    if (e.key.toLowerCase() === 'r' && (DR.tab === 'timer' || DR.tab === 'drills' && DR.drill !== 'line')) { e.preventDefault(); e.stopImmediatePropagation(); return $('[data-dr=trestart]')?.click(); }
    if (e.key === ' ') {
      e.preventDefault();
      if (DR.tab === 'speed') return drPlay();
      if (DR.tab === 'drills' && DR.drill === 'line') { DRL.saved = false; return drLineGo(); }
      if (DR.tab === 'timer' || DR.tab === 'drills') return drTimerGo();
      if (DR.tab === 'test') return DR.test && !DR.test.end ? drTestStop() : !DR.test ? drTestStart() : null;
      if (DR.tab === 'rec') { if (REC.sel) { const p = $('#recPlay'); if (p) p.paused ? p.play() : p.pause(); return; } return recGo(); }
    }
    if (DR.tab === 'drills' && DR.drill === 'cards' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); return $(`[data-dr=${e.key === 'ArrowRight' ? 'cnext' : 'cprev'}]`)?.click(); }
    if (DR.tab === 'drills' && DR.drill === 'twist' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); return drTw(e.key === 'ArrowRight' ? 1 : -1); }
    if (DR.tab === 'speed') {
      if (e.key === 'ArrowLeft') { e.preventDefault(); DR.i -= 10; drShow(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); DR.i += 10; drShow(); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); DR.from = 0; DR.rampMs = 0; drSetWpm(drS().wpm + (e.key === 'ArrowUp' ? 10 : -10)); drShow(); }
    }
  }, true);
})();
