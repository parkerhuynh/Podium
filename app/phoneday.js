/* ---------------- Tournament mode on a phone ----------------
   On a phone (under 700px) the tournament day screen becomes one phone screen: your next round (side, opponent, room,
   judge) and the timer stay at the top, and Round, Judge, Opponent, Rounds and Chat are tabs under them. Tap the clock to
   start or pause. The judge tab shows the judge's paradigm as text, fetched once from Tabroom by the desktop app and kept
   in your data, so it's there on the phone (through Team sync) and offline. During a tournament, the phone's tab bar
   gets a Today tab. No Claude. */
(function () {
'use strict';
const phone = () => matchMedia('(max-width:700px)').matches;
const pd = () => (S.paradigms = S.paradigms && typeof S.paradigms === 'object' ? S.paradigms : {});
const TABS = [['round', 'Round', '.dyround'], ['judge', 'Judge', '.dyjudge'], ['opp', 'Opponent', '.dyopp'], ['rounds', 'Rounds', '.dyrounds'], ['chat', 'Chat', '.dychat']];

// the paradigm, as text, under each judge in day mode
function paradigmHTML(name) {
  const k = jdKey(name), p = pd()[k], web = !!window.PODIUM_WEB;
  const body = p && p.text ? `<details class="pdpar" ${phone() ? 'open' : ''}><summary>Paradigm <span class="lbl">from Tabroom, ${esc(new Date(p.at).toLocaleDateString())}</span></summary><div class="pdtext">${esc(p.text)}</div></details>` : '';
  const btn = web ? (p ? '' : '<p class="note">Get the paradigm in the desktop app (Judge → Get paradigm) and Team sync brings it here.</p>')
    : `<button class="btn" data-pdget="${esc(name)}">${p ? 'Update paradigm' : 'Get paradigm as text'}</button>`;
  return `<div class="pdwrap">${body}${btn}</div>`;
}
async function getParadigm(name, btn) {
  const w = String(name).trim().split(/\s+/), e = typeof jdFind === 'function' ? jdFind(jdIndex(), name) : null, url = e ? (jdNotes(e).url || '') : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Getting it from Tabroom…'; }
  let r; try { r = await api('GET', './api/tabroom/paradigm?' + new URLSearchParams({ first: w.length > 1 ? w.slice(0, -1).join(' ') : '', last: w[w.length - 1], url })); } catch (err) { r = { error: err.message }; }
  if (r.error) { toast(r.error, 7000); if (btn) { btn.disabled = false; btn.textContent = 'Get paradigm as text'; } return; }
  pd()[jdKey(name)] = { name, text: r.text, url: r.url || '', at: Date.now() }; save();
  if (ui.view === 'day') renderDay();
}
if (typeof dyJudgeHTML === 'function') {
  const j0 = dyJudgeHTML;
  window.dyJudgeHTML = dyJudgeHTML = function (t, nx) {
    const h = j0.apply(this, arguments), names = nx && nx.p.judge ? jdSplit(nx.p.judge) : [];
    return h + names.map(n => `<div class="pdjudge">${names.length > 1 ? `<div class="lbl">${esc(n)}</div>` : ''}${paradigmHTML(n)}</div>`).join('');
  };
}

// the phone layout of day mode
if (typeof renderDay === 'function') {
  const r0 = renderDay;
  window.renderDay = renderDay = function () {
    const out = r0.apply(this, arguments), v = $('#v-day');
    if (!v || !phone() || !$('.dygrid', v)) { v && v.classList.remove('dyphone'); return out; }
    v.classList.add('dyphone');
    const tab = DY.ptab || 'round', grid = $('.dygrid', v), timer = $('.dytimer', v);
    grid.insertAdjacentHTML('beforebegin', `<div class="pdtabs seg" role="tablist" aria-label="Tournament day">${TABS.map(([k, n]) => `<button type="button" role="tab" data-pdtab="${k}" class="${k === tab ? 'on' : ''}" aria-selected="${k === tab}">${n}</button>`).join('')}</div>`);
    if (timer) $('.pdtabs', v).before(timer); // the timer stays on top, whatever tab is open
    TABS.forEach(([k, , sel]) => { const s = $(sel, v); if (s) s.classList.toggle('pdon', k === tab); });
    // in the browser there's no Tabroom: pairings come from the desktop app through Team sync, or by pasting them
    if (window.PODIUM_WEB) { const b = $('[data-dy="sync"]', v); if (b) { b.dataset.dy = 'paste'; b.textContent = 'Paste pairings'; } }
    $('[data-dy="full"]', v)?.remove();
    if (typeof dyTick === 'function') dyTick();
    return out;
  };
  RENDERERS.day = renderDay;
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-pdtab],[data-pdget],#v-day.dyphone #dyClock'); if (!t) return;
  if (t.id === 'dyClock') return dyTimer('go');
  if (t.dataset.pdtab) { DY.ptab = t.dataset.pdtab; return renderDay(); }
  if (t.dataset.pdget) return getParadigm(t.dataset.pdget, t);
});
// turning the phone or resizing the window switches layouts
matchMedia('(max-width:700px)').addEventListener('change', () => { if (ui.view === 'day') renderDay(); });

// During a tournament (today is one of its days), the phone tab bar gets a Today tab that opens this screen.
window.pdLiveTourn = () => { try { return typeof tourns === 'function' && tourns().some(t => tLive(t)); } catch { return false; } };
})();
