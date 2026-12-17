/* ================= 4.3: a cleaner Home, grouped Settings, and ⌘K actions on every page =================
   Home: "Pick up where you left off" (flows, docs, notes) instead of one
   last flow. Settings: the tabs become a side list in groups, each with an icon. ⌘K: a "This page" group with what
   you can do on the page you're on (its menus, header buttons and tabs, plus Flow's keys and timers). No AI. */
(function () {
  const has = f => typeof window[f] === 'function';
  const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };

  /* ---------- Home ---------- */
  function recent() {
    const out = [];
    for (const f of S.flows || []) out.push({ k: 'flow', id: f.id, t: f.updated || f.created || 0, name: flowTitle(f), sub: 'Flow', ic: 'doc' });
    for (const d of S.cutDocs || []) if (pageOn('cut')) out.push({ k: 'doc', id: d.id, t: d.updated || d.created || 0, name: d.name || 'Doc', sub: d.id === S.cutSpeech ? 'Speech doc' : 'Docs', ic: 'cut' });
    for (const n of S.notes || []) out.push({ k: 'note', id: n.id, t: n.updated || n.created || 0, name: typeof ntTitle === 'function' ? ntTitle(n) : 'Note', sub: 'Note', ic: 'note' });
    return out.sort((a, b) => b.t - a.t).slice(0, 6);
  }
  function openRecent(k, id) {
    if (k === 'flow') { ui.flowId = id; ui.sheetId = null; go('flow'); }
    else if (k === 'doc') { S.cutDocId = id; go('cut'); }
    else if (k === 'note') { nu.id = id; nu.open = true; go('notes'); }
  }
  const home0 = RENDERERS.home;
  RENDERERS.home = renderHome = function () {
    const r = home0.apply(this, arguments), v = $('#v-home'); if (!v) return r;
    const fl = [...$$('.homep', v)].find(s => $('.hph b', s)?.textContent === 'Flow');
    if (fl) {
      const rs = recent();
      fl.outerHTML = `<section class="homep homerecent"><div class="hph"><b>Pick up where you left off</b></div>
        ${rs.length ? `<div class="hrlist">${rs.map(x => `<button class="homelist hr" data-hr="${x.k}|${esc(x.id)}"><span class="hri">${ic(x.ic)}</span><span class="hrn">${esc(x.name)}</span><span class="lbl">${esc(x.sub)} · ${esc(ago(x.t))}</span></button>`).join('')}</div>` : '<p class="note">Your flows, docs and notes show up here.</p>'}
        <div class="actions"><button class="btn" data-h="newround">${ic('plus')} New round</button></div></section>`;
    }
    // two columns instead of a wall of boxes: your day on the left, what you were doing on the right
    const grid = $('.homegrid', v);
    if (grid) {
      const box = n => [...$$('.homep', grid)].find(x => $('.hph b', x)?.textContent === n);
      const main = [$('.homet', grid), box('Tournaments'), box('File checklists')], side = [$('.homerecent', grid), box('Speaking')];
      const cols = document.createElement('div'); cols.className = 'homecols';
      cols.innerHTML = '<div class="hcmain"></div><div class="hcside"></div>';
      main.filter(Boolean).forEach(x => cols.firstChild.append(x)); side.filter(Boolean).forEach(x => cols.lastChild.append(x));
      [...grid.children].forEach(x => { if (!x.classList.contains('homeq')) cols.lastChild.append(x); }); // anything a later file added
      grid.replaceWith(cols);
    }
    v.classList.add('home43');
    return r;
  };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-hr]'); if (!b || !b.closest('#v-home')) return;
    const [k, id] = b.dataset.hr.split('|'); openRecent(k, id);
  });

  /* ---------- Settings: grouped, with icons ---------- */
  ICONS.look = ICONS.look || '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.4-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.3A4.7 4.7 0 0 0 21 9.7C21 6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>';
  ICONS.pages = ICONS.pages || '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>';
  ICONS.update = ICONS.update || '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>';
  ICONS.info = ICONS.info || '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>';
  ICONS.flowic = ICONS.flowic || '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="16" rx="1"/><rect x="17" y="4" width="4" height="16" rx="1"/>';
  const SET_GROUPS = [['Podium', [['look', 'look'], ['pages', 'pages']]], ['Your work', [['cards', 'card'], ['tasks', 'tasks'], ['flow', 'flowic']]], ['App', [['updates', 'update'], ['about', 'info']]]];
  if (has('openAppSettings')) {
    const os0 = openAppSettings;
    window.openAppSettings = openAppSettings = function () {
      const r = os0.apply(this, arguments);
      const seg = $('[data-seg=settab]', drawer); if (!seg || seg.dataset.g) return r;
      seg.dataset.g = 1;
      const btns = Object.fromEntries($$('button', seg).map(b => [b.dataset.v, b])), done = new Set();
      const frag = document.createDocumentFragment();
      for (const [g, items] of SET_GROUPS) {
        const h = document.createElement('div'); h.className = 'setgrp lbl'; h.textContent = g; frag.append(h);
        for (const [k, i] of items) { const b = btns[k]; if (!b) continue; done.add(k); b.innerHTML = ic(i) + '<span>' + b.textContent + '</span>'; frag.append(b); }
      }
      for (const [k, b] of Object.entries(btns)) if (!done.has(k)) { b.innerHTML = ic('settings') + '<span>' + b.textContent + '</span>'; frag.append(b); } // tabs added later keep a place
      seg.replaceChildren(frag);
      return r;
    };
  }

  /* ---------- ⌘K: "This page" ---------- */
  const clean = t => String(t || '').replace(/\s+/g, ' ').replace(/[▾▴⌄◉]/g, '').replace(/^[✓☆★]\s*/, '').trim();
  // a menu item's own words (not its key), else the button's tip, else its words; "(Ctrl+O)" at the end becomes the key
  const label = el => { const t = el.getAttribute('role') === 'menuitem' ? (() => { const c = el.cloneNode(true); c.querySelectorAll('kbd,.fmside').forEach(x => x.remove()); return c.textContent; })() : (el.title || el.getAttribute('aria-label') || el.textContent); const m = clean(t).match(/^(.*?)\s*\(([^()]*)\)$/); return m && m[2].length < 14 ? [m[1], m[2]] : [clean(t), el.querySelector('kbd')?.textContent || '']; };
  function pageActions(add) {
    const v = ui.view, root = $('#v-' + v); if (!root) return;
    const page = $(`.nav .v[data-view="${v}"] span`)?.textContent || 'This page', seen = new Set();
    const put = (name, run, also, key) => { const k = (name || '').toLowerCase(); if (!name || name.length < 2 || name.length > 80 || seen.has(k)) return; seen.add(k); add('This page', name, page, run, key || '', also || ''); };
    // Flow: the timers and every Flow key
    if (v === 'flow' && typeof curFlow === 'function' && curFlow()) {
      const running = ui.ft && ui.ft.running;
      put(running && ui.ft.kind === 'speech' ? 'Pause the speech timer' : 'Start the speech timer', () => timerAction('go'), 'clock time');
      put('Next speech', () => timerAction('next'), 'timer');
      put('Aff prep timer', () => timerAction('prepA'), 'clock');
      put('Neg prep timer', () => timerAction('prepN'), 'clock');
      if (typeof FLOW_KEYS !== 'undefined') for (const [id, n] of FLOW_KEYS) put(n, () => runFlowKey(id), 'flow key');
    }
    if (v === 'cut' && has('ldComment')) put('Comment on this card', () => ldComment(), 'note partner');
    if (v === 'cut') put('Send this card to Flow', () => $('[data-pw="flow"]')?.click(), 'tag flow');
    // the page's own menus, header buttons and tabs
    for (const el of $$('[role=menuitem], header button, .vh button, .tools button, .cxribbon button[title], #cxBar button', root)) {
      if (el.disabled || el.closest('.drawer')) continue;
      const sm = el.closest('details')?.querySelector('summary'), menu = sm && (clean(sm.textContent).replace(/^\+\s*/, '').length >= 3 ? clean(sm.textContent).replace(/^\+\s*/, '') : clean(sm.title || sm.getAttribute('aria-label'))), segTab = el.closest('.seg');
      let [n, key] = label(el); if (!n) continue;
      if (segTab) { if (el.classList.contains('on')) continue; n = 'Show ' + n; }
      if (menu && !n.toLowerCase().startsWith(menu.toLowerCase())) n = `${menu} → ${n}`;
      put(n, () => { const d = el.closest('details'); el.click(); if (d) d.removeAttribute('open'); }, el.title || '', key);
    }
  }
  (window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => { try { pageActions(add); } catch (e) { console.warn(e); } });
  if (has('cmdkFilter')) {
    const f0 = cmdkFilter;
    window.cmdkFilter = cmdkFilter = function (q) {
      const r = f0.apply(this, arguments);
      if (String(q || '').trim()) return r;
      // nothing typed: what you can do here comes first
      const mine = cmdkItems().filter(x => x.kind === 'This page').slice(0, 8);
      return mine.concat(r.filter(x => x.kind !== 'This page'));
    };
  }
  if (has('openCmdk')) {
    const oc0 = openCmdk;
    window.openCmdk = openCmdk = function () { const r = oc0.apply(this, arguments); const q = $('#cmdkQ'); if (q) q.placeholder = 'Do something on this page, go to a page, or find anything'; return r; };
  }

  /* ---------- the tour covers what's new here ---------- */
  if (typeof TOUR !== 'undefined') {
    const at = t => TOUR.findIndex(x => x.title === t), put = (after, step) => { const i = at(after); TOUR.splice(i < 0 ? TOUR.length - 1 : i + 1, 0, step); };
    const fa = TOUR.find(x => x.title === 'Find anything'); if (fa) fa.body += ' With nothing typed, it starts with what you can do on the page you’re on: on Flow, start the speech timer or any Flow key; in Docs, every menu item, like sending the card to Flow.';
    put('Cards go everywhere', { view: 'cut', el: '.cxstatus', title: 'Edit docs together', body: 'In a team workspace, teammates who open the same doc edit it with you live: you see their cursors with their names, and their typing shows up as they type. Comment on a card (the card bar’s Comment button) to leave notes for your team; a bubble beside the tag shows how many.' });
  }
})();

/* Docs ribbon: always one band, two buttons tall. Groups that don't fit the window move, in order from the right,
   into a More menu next to Doc / Card / Check (the ribbon's clicks are handled for the whole page, so the moved copies work). */
(function () {
  if (typeof renderCut !== 'function') return;
  function fit() {
    const rib = document.querySelector('#v-cut .cxribbon'), nav = rib && rib.querySelector('.cxmenus'); if (!rib || !nav) return;
    rib.querySelector('.cxmore')?.remove();
    const items = [...rib.children].filter(x => x !== nav && x.id !== 'cxImgIn');
    items.forEach(x => { x.style.display = ''; });
    if (rib.scrollWidth <= rib.clientWidth + 1) return;
    nav.insertAdjacentHTML('beforeend', '<details class="cxmenu cxmore"><summary title="More ribbon buttons">More</summary><div class="cxmenuin cxmorein" role="menu"></div></details>');
    const box = nav.querySelector('.cxmorein'), moved = [];
    for (let i = items.length - 1; i > 0 && rib.scrollWidth > rib.clientWidth + 1; i--) { items[i].style.display = 'none'; moved.unshift(items[i]); }
    moved.forEach(x => { const c = x.cloneNode(true); c.style.display = ''; box.appendChild(c); });
  }
  const rc0 = renderCut;
  window.renderCut = renderCut = function () { const r = rc0.apply(this, arguments); try { fit(); } catch (e) { console.error(e); } return r; };
  if (RENDERERS.cut) RENDERERS.cut = renderCut;
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { try { fit(); } catch { } }, 120); });
  window.cxRibbonFit = fit;
})();
