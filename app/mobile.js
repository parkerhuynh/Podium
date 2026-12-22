/* ================= Phones: a tab bar along the bottom =================
   Under 700px wide (a phone, or a very narrow window) the sidebar doesn't fit. A bar along the bottom has the pages you
   use most in a round, and "More" opens the whole sidebar as a full-screen menu (every page, Team sync, light/dark). */
(function () {
  // Home, then your pinned pages (Settings → Pages, or ☆ in the sidebar), then Flow, Drills and Tasks, three in all
  const DEF = ['flow', 'drills', 'tasks'];
  let TABS = [];
  const bar = document.createElement('nav');
  bar.className = 'mtabs'; bar.setAttribute('aria-label', 'Pages');
  document.body.appendChild(bar);
  function build() {
    const pins = (typeof S !== 'undefined' && S.settings && Array.isArray(S.settings.pins)) ? S.settings.pins : [];
    const btn = v => document.querySelector(`.nav .v[data-view="${v}"]`);
    // during a tournament, Today (tournament mode, phoneday.js) comes right after Home
    const live = typeof pdLiveTourn === 'function' && pdLiveTourn();
    const pick = [...new Set([...pins, ...DEF])].filter(v => btn(v) && !btn(v).hidden).slice(0, live ? 2 : 3);
    TABS = [['home', 'Home'], ...(live ? [['day', 'Today']] : []), ...pick.map(v => [v, btn(v).querySelector('span').textContent])];
    bar.innerHTML = TABS.map(([v, l]) => { const svg = btn(v === 'day' ? 'tourn' : v) && btn(v === 'day' ? 'tourn' : v).querySelector('svg.ic, i[data-ic]'); return `<button type="button" data-mt="${v}">${svg ? svg.outerHTML : ''}<span>${l}</span></button>`; }).join('')
      + '<button type="button" data-mt="more" aria-haspopup="true"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>More</span></button>';
    if (typeof paintIcons === 'function') paintIcons(bar);
    sync();
  }
  window.refreshMobileTabs = build;
  const nav = document.querySelector('.nav');
  const open = on => { document.body.classList.toggle('navopen', on); bar.querySelector('[data-mt="more"]')?.setAttribute('aria-expanded', on); sync(); };
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-mt]'); if (!b) return;
    if (b.dataset.mt === 'more') return open(!document.body.classList.contains('navopen'));
    open(false); go(b.dataset.mt);
  });
  // picking a page in the menu closes it
  nav.addEventListener('click', e => { if (e.target.closest('.v[data-view], .brand')) open(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('navopen')) open(false); });
  function sync() {
    const v = typeof ui !== 'undefined' ? navOf(ui.view) : '', menu = document.body.classList.contains('navopen');
    bar.querySelectorAll('[data-mt]').forEach(b => b.classList.toggle('on', menu ? b.dataset.mt === 'more' : b.dataset.mt === v || (b.dataset.mt === 'more' && !TABS.some(t => t[0] === v))));
  }
  if (typeof go === 'function') { const go0 = go; go = function () { const r = go0.apply(this, arguments); build(); return r; }; }
  const paint = () => { build(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint); else paint();
})();
