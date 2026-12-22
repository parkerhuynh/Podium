/* ================= UI polish =================
   Page changes that fade and slide, friendlier empty pages, pinned pages at the top of the sidebar, a text size
   slider, stacked toast messages, phone swipes between Flow sheets, a "get set up" checklist on Home, and a
   shortcut cheat sheet while you hold ⌘ (Ctrl). Loads after app.js, ui21.js and mobile.js; works in every style. */
(function () {
  const H = document.documentElement;
  const reduced = () => H.classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- toasts: a small stack at the bottom; each one fades out on its own ---------- */
  const stack = document.createElement('div');
  stack.id = 'toasts'; stack.setAttribute('role', 'status'); stack.setAttribute('aria-live', 'polite');
  document.body.appendChild(stack);
  const old = $('#toast'); if (old) old.remove();
  const OK = /^(saved|copied|sent|exported|imported|added|done|put back|pinned|unpinned|joined|changes saved|code copied|card copied)\b|\b(saved|copied|sent|added|exported|imported|pinned)\b/i;
  const BAD = /\b(fail|failed|couldn’t|couldn't|can’t|can't|error|isn’t|not found|no one)\b/i;
  const TIC = { ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', bad: '<path d="M12 7v6M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>' };
  function dismiss(t) {
    if (!t || t.classList.contains('out')) return;
    clearTimeout(t._t); t.classList.add('out'); t.classList.remove('on');
    setTimeout(() => t.remove(), reduced() ? 0 : 220);
  }
  function arm(t, ms) { clearTimeout(t._t); t._left = ms; t._at = Date.now(); t._t = setTimeout(() => dismiss(t), ms); }
  window.toast = function (msg, ms, undo) {
    msg = String(msg ?? '');
    // the same message again: restart it instead of stacking a copy
    for (const t of stack.children) if (t._msg === msg && !t.classList.contains('out') && !undo) { t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump'); arm(t, ms || 2600); return; }
    const kind = undo ? 'undo' : BAD.test(msg) ? 'bad' : OK.test(msg) ? 'ok' : 'info';
    const t = document.createElement('div');
    t.className = `toast t-${kind}${undo ? ' hasundo' : ''}`; t._msg = msg;
    t.innerHTML = `${kind === 'undo' ? '' : `<svg class="ic tic" viewBox="0 0 24 24" aria-hidden="true">${TIC[kind]}</svg>`}<span class="tmsg"></span>`;
    $('.tmsg', t).textContent = msg;
    const life = ms || (undo ? 8000 : 2600);
    if (undo) {
      const b = document.createElement('button'); b.className = 'tundo'; b.textContent = 'Undo';
      b.onclick = e => { e.stopPropagation(); const f = undo; undo = null; dismiss(t); if (f) f(); };
      t.append(b);
      const bar = document.createElement('i'); bar.className = 'tbar'; bar.style.animationDuration = life + 'ms'; t.append(bar);
    }
    t.addEventListener('click', e => { if (!e.target.closest('button')) dismiss(t); });
    // pointing at a toast holds it
    t.addEventListener('mouseenter', () => { clearTimeout(t._t); t._left = Math.max(1200, t._left - (Date.now() - t._at)); t.classList.add('held'); });
    t.addEventListener('mouseleave', () => { t.classList.remove('held'); arm(t, t._left); });
    // swipe a toast away on a phone
    let sx = null; t.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    t.addEventListener('touchend', e => { if (sx != null && Math.abs(e.changedTouches[0].clientX - sx) > 50) dismiss(t); sx = null; });
    stack.append(t);
    while (stack.querySelectorAll('.toast:not(.out)').length > 3) dismiss(stack.querySelector('.toast:not(.out)'));
    requestAnimationFrame(() => t.classList.add('on'));
    arm(t, life);
  };

  /* ---------- page changes: the old page fades out while the new one slides in from the side you're heading ---------- */
  // (two tabs of one page, like Files' Search and Card library, just switch)
  const order = v => { v = navOf(v); if (v === 'home') return -1; const i = [...document.querySelectorAll('.nav .v[data-view]')].findIndex(b => b.dataset.view === v); return i < 0 ? 99 : i; };
  const go0 = go;
  go = function (v) {
    const from = ui.view, fromEl = $('.view.on');
    const r = go0.apply(this, arguments);
    const to = ui.view;
    const tab = navOf(from) === navOf(to);
    if (from !== to) H.classList.toggle('navtab', tab);
    if (from !== to && fromEl && !tab && !reduced()) {
      H.dataset.navdir = order(to) >= order(from) ? 'fwd' : 'back';
      $$('.view.leaving').forEach(x => x.classList.remove('leaving'));
      fromEl.classList.add('leaving');
      clearTimeout(go.t); go.t = setTimeout(() => $$('.view.leaving').forEach(x => x.classList.remove('leaving')), 260);
    }
    if (to !== from) seenPage(to);
    return r;
  };

  /* ---------- empty pages: an icon from the page's own sidebar button over every "nothing here yet" ---------- */
  function decorateEmpty() {
    const v = $('.view.on'); if (!v) return;
    for (const el of $$('.emptyx:not(.sm):not([data-dec])', v)) {
      el.dataset.dec = '1';
      if ($('.emptyic', el)) continue;
      const icon = $(`.nav .v[data-view="${v.id.slice(2)}"] svg`) || $('.nav .v.on svg');
      if (!icon) continue;
      const s = document.createElement('span'); s.className = 'emptyic'; s.innerHTML = icon.outerHTML; el.prepend(s);
    }
  }
  let decRaf = 0;
  new MutationObserver(() => { if (!decRaf) decRaf = requestAnimationFrame(() => { decRaf = 0; decorateEmpty(); }); }).observe($('#main'), { childList: true, subtree: true });

  /* ---------- pinned pages: ☆ on a sidebar page (or ⌘K, or Settings → Pages) puts it in "Pinned" at the top ---------- */
  const nav = $('.nav');
  const ORIG = [...nav.children]; // the sidebar as it ships: unpinning puts a page back where it was
  ORIG.forEach((el, i) => { if (el.dataset && el.dataset.view) el.dataset.ord = i; });
  const GROUP = new Map(); { let g = -1; for (const el of ORIG) { if (el.classList.contains('navgrp')) g++; else if (el.classList.contains('v')) GROUP.set(el, g); } }
  const pinHead = document.createElement('div'); pinHead.className = 'navgrp navpinned'; pinHead.textContent = 'Pinned';
  const pins = () => { const p = (S.settings || {}).pins; return Array.isArray(p) ? p : []; };
  const pinName = v => $(`.nav .v[data-view="${v}"] span`)?.textContent || v;
  window.isPinned = v => pins().includes(v);
  window.togglePin = function (v, quiet) {
    if (!v || v === 'home' || !$(`.nav .v[data-view="${v}"]`)) return;
    const was = isPinned(v);
    S.settings.pins = was ? pins().filter(x => x !== v) : [...pins(), v];
    save(); applyA11y(); renderNav();
    if (!quiet) toast(was ? `${pinName(v)} unpinned` : `${pinName(v)} pinned to the top`, 0, () => togglePin(v, true));
  };
  for (const b of $$('.nav .v[data-view]')) {
    if (b.dataset.view === 'home') continue;
    const s = document.createElement('span'); s.className = 'vpin'; s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/></svg>';
    b.insertBefore(s, $('kbd', b));
  }
  // capture: runs before the page button's own click, so the star doesn't also open the page
  document.addEventListener('click', e => {
    const s = e.target.closest('.nav .vpin'); if (!s) return;
    e.preventDefault(); e.stopPropagation();
    togglePin(s.closest('[data-view]').dataset.view);
  }, true);
  function applyPins() {
    const p = pins().map(v => $(`.nav .v[data-view="${v}"]`)).filter(Boolean);
    const home = $('.nav .v[data-view="home"]');
    // put every page back in its shipped place, then lift the pinned ones under Home
    for (const el of ORIG) nav.appendChild(el);
    pinHead.remove();
    if (p.length) { home.after(pinHead); let at = pinHead; for (const b of p) { at.after(b); at = b; } }
    for (const b of $$('.nav .v[data-view]')) { b.classList.toggle('pinned', p.includes(b)); const s = $('.vpin', b); if (s) s.title = p.includes(b) ? 'Unpin' : 'Pin to the top'; }
  }
  const applyPages0 = applyPages;
  applyPages = function () {
    applyPins();
    const r = applyPages0.apply(this, arguments);
    // keep each page's group color, wherever it sits now
    for (const [b, g] of GROUP) b.dataset.g = g;
    // a group whose pages are all pinned or turned off loses its heading
    for (const h of $$('.nav .navgrp')) {
      if (h === pinHead) { h.hidden = !pinHead.isConnected; continue; }
      let n = h.nextElementSibling, any = false;
      while (n && !n.classList.contains('navgrp')) { if (n.matches('.v[data-view]') && !n.hidden) any = true; n = n.nextElementSibling; }
      h.hidden = !any;
    }
    pinHead.hidden = !pins().length;
    if (typeof refreshMobileTabs === 'function') refreshMobileTabs();
    return r;
  };

  /* ---------- the bits of Settings this adds: a text size slider and pinned pages ---------- */
  const TS_MIN = 80, TS_MAX = 160;
  const tsPct = () => Math.round((Number(S.settings.textSize) || 1) * 100);
  window.setTextSize = function (pct, quiet) {
    pct = clamp(Math.round(pct / 5) * 5, TS_MIN, TS_MAX);
    S.settings.textSize = pct / 100; if (pct === 100) delete S.settings.textSize;
    save(); applyA11y();
    const r = $('#tsRange'), o = $('#tsOut'); if (r) r.value = pct; if (o) o.textContent = pct + '%';
    if (!quiet) toast(`Text size ${pct}%`, 1400);
  };
  /* ---------- Settings search: type and every matching setting shows, from all tabs at once ---------- */
  function setFind() {
    const tabs = $('.settabs', drawer); if (!tabs || $('#setFind', drawer)) return;
    tabs.insertAdjacentHTML('afterbegin', '<input type="search" id="setFind" class="setfind" placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck="false">');
    tabs.insertAdjacentHTML('afterend', '<p class="note setnone" hidden>No settings match that. Try another word.</p>');
    const inp = $('#setFind', drawer), none = $('.setnone', drawer), seg = $('[data-seg=settab]', drawer);
    const hit = (el, words) => { const t = (el.textContent + ' ' + $$('[title],[aria-label],[placeholder]', el).map(x => x.title + ' ' + (x.getAttribute('aria-label') || '') + ' ' + (x.placeholder || '')).join(' ')).toLowerCase(); return words.every(w => t.includes(w)); };
    const run = () => {
      const words = inp.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      $$('[data-sfh]', drawer).forEach(el => { el.hidden = false; el.removeAttribute('data-sfh'); });
      seg.classList.toggle('dim', !!words.length);
      let any = false;
      for (const blk of $$('[data-st]', drawer)) {
        if (!words.length) { blk.hidden = blk.dataset.st !== (ui.setTab || 'look'); continue; }
        const head = $(':scope > .lbl.h', blk);
        let show = hit(blk, words);
        if (show && head && !hit(head, words)) {
          // only the rows inside this section that match; the section heading stays for context
          show = false;
          for (const row of [...blk.children].filter(c => c !== head)) { if (hit(row, words)) show = true; else { row.hidden = true; row.setAttribute('data-sfh', ''); } }
        }
        blk.hidden = !show; any = any || show;
      }
      none.hidden = !words.length || any;
    };
    inp.addEventListener('input', run);
    inp.addEventListener('keydown', e => { if (e.key === 'Escape' && inp.value) { e.stopPropagation(); inp.value = ''; run(); } });
    seg.addEventListener('click', e => { if (e.target.closest('button') && inp.value) { inp.value = ''; run(); } });
  }
  const openSettings0 = openAppSettings;
  openAppSettings = function () {
    const r = openSettings0.apply(this, arguments);
    const seg = $('[data-seg=tsize]', drawer), lab = seg && seg.closest('label');
    if (lab) {
      lab.outerHTML = `<div class="tsrow" data-st="look"><span class="lbl">Text size <output id="tsOut">${tsPct()}%</output></span>
        <div class="tsctl"><button type="button" class="iconbtn tsbtn" data-ts="-5" aria-label="Smaller text" title="Smaller">A</button>
        <input type="range" id="tsRange" min="${TS_MIN}" max="${TS_MAX}" step="5" value="${tsPct()}" aria-label="Text size, percent" list="tsTicks">
        <datalist id="tsTicks"><option value="100"></option><option value="125"></option><option value="150"></option></datalist>
        <button type="button" class="iconbtn tsbtn big" data-ts="5" aria-label="Bigger text" title="Bigger">A</button>
        <button type="button" class="link" data-ts="reset">Reset</button></div>
        <p class="note">For a small laptop or a projector. The whole app scales; ${MODK}K → “Bigger text” works too.</p></div>`;
      const rg = $('#tsRange');
      // while dragging, only the number moves; the app scales when you let go, so the slider stays under your finger
      rg.addEventListener('input', () => { $('#tsOut').textContent = rg.value + '%'; });
      rg.addEventListener('change', () => setTextSize(+rg.value, true));
      $('.tsctl', drawer).addEventListener('click', e => { const b = e.target.closest('[data-ts]'); if (!b) return; setTextSize(b.dataset.ts === 'reset' ? 100 : tsPct() + Number(b.dataset.ts), true); });
      if (ui.setTab && ui.setTab !== 'look') $('.tsrow', drawer).hidden = true;
    }
    const pg = $('[data-st=pages]', drawer);
    if (pg) {
      const all = $$('.nav .v[data-view]').filter(b => b.dataset.view !== 'home');
      pg.insertAdjacentHTML('beforeend', `<div class="lbl h" style="margin-top:22px">Pinned pages</div>
        <p class="note">Pinned pages sit at the top of the sidebar, under Home, and come first on a phone’s bottom bar. You can also point at a page in the sidebar and press its ☆.</p>
        <div class="pinpick">${all.map(b => `<button type="button" class="chip ${isPinned(b.dataset.view) ? 'on' : ''}" data-pinv="${b.dataset.view}" aria-pressed="${isPinned(b.dataset.view)}"${b.hidden ? ' disabled title="This page is turned off"' : ''}>${esc($('span', b)?.textContent || '')}</button>`).join('')}</div>`);
      $('.pinpick', pg).addEventListener('click', e => { const b = e.target.closest('[data-pinv]'); if (!b) return; togglePin(b.dataset.pinv, true); b.classList.toggle('on', isPinned(b.dataset.pinv)); b.setAttribute('aria-pressed', isPinned(b.dataset.pinv)); });
    }
    setFind();
    return r;
  };
  // ⌘K: pin the page you're on, and change the text size
  const items0 = cmdkItems;
  cmdkItems = function () {
    const out = items0.apply(this, arguments);
    const add = (name, sub, run, also) => out.push({ kind: 'Do', name, sub, run, key: '', also });
    if (ui.view !== 'home' && $(`.nav .v[data-view="${ui.view}"]`)) add(isPinned(ui.view) ? `Unpin ${pinName(ui.view)}` : `Pin ${pinName(ui.view)} to the top`, 'Sidebar', () => togglePin(ui.view), 'star favorite pinned sidebar');
    add('Bigger text', `Text size ${tsPct()}%`, () => setTextSize(tsPct() + 10), 'zoom larger font size projector');
    add('Smaller text', `Text size ${tsPct()}%`, () => setTextSize(tsPct() - 10), 'zoom font size');
    if (tsPct() !== 100) add('Normal text size', 'Back to 100%', () => setTextSize(100), 'zoom reset');
    if (S.settings.setupHide) add('Show the “Get set up” list', 'Home', () => { delete S.settings.setupHide; save(); go('home'); }, 'onboarding checklist start');
    return out;
  };

  /* ---------- Home: a "Get set up" checklist until you've done the basics ---------- */
  function seenPage(v) {
    if (!['cut', 'cards', 'files', 'drills'].includes(v) || !S.settings) return;
    const s = S.settings.setupSeen = Array.isArray(S.settings.setupSeen) ? S.settings.setupSeen : [];
    if (!s.includes(v)) { s.push(v); save(); }
  }
  const seen = v => (S.settings.setupSeen || []).includes(v);
  const SETUP = [
    ['name', 'Tell Podium your name', () => !!(S.settings.userName || '').trim(), () => typeof askName === 'function' ? askName() : openAppSettings()],
    ['tourn', 'Add a tournament you’re going to', () => (S.tourns || []).length > 0, () => { tu.id = 'upcoming'; go('tourn'); }],
    ['task', 'Add a task', () => S.tasks.length > 0, () => { go('tasks'); setTimeout(() => $('#addTitle')?.focus(), 60); }],
    ['flow', 'Flow a round (a practice one counts)', () => (S.flows || []).length > 0, () => { go('flow'); typeof openRoundForm === 'function' && openRoundForm(); }],
    ['cards', 'Cut or find a card', () => seen('cut') || seen('cards') || seen('files'), () => go(pageOn('cut') ? 'cut' : 'cards')],
    ['drill', 'Try a speaking drill', () => seen('drills'), () => go('drills')],
    ['pin', 'Pin the pages you use most', () => pins().length > 0, () => { ui.setTab = 'pages'; openAppSettings(); }],
  ];
  function setupHTML() {
    if (S.settings.setupHide) return '';
    const st = SETUP.map(([k, t, done]) => [k, t, !!done()]), n = st.filter(x => x[2]).length;
    if (n === st.length) return '';
    return `<section class="homesetup" aria-label="Get set up"><div class="hph"><b>Get set up</b><span class="lbl">${n} of ${st.length}</span><button class="link" data-setup="hide">Hide</button></div>
      <div class="setupbar" aria-hidden="true"><i style="width:${Math.round(n / st.length * 100)}%"></i></div>
      <ul class="setuplist">${st.map(([k, t, d]) => `<li class="${d ? 'done' : ''}"><button type="button" data-setup="${k}" ${d ? 'tabindex="-1"' : ''}><span class="setupck" aria-hidden="true">${d ? '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}</span><span>${esc(t)}</span>${d ? '<span class="sr">done</span>' : '<span class="setupgo" aria-hidden="true">→</span>'}</button></li>`).join('')}</ul></section>`;
  }
  const home0 = RENDERERS.home;
  RENDERERS.home = renderHome = function () {
    const r = home0.apply(this, arguments);
    const v = $('#v-home'), grid = $('.homegrid', v), html = setupHTML();
    if (html && grid) {
      grid.insertAdjacentHTML('beforebegin', html);
      $('.homesetup', v).addEventListener('click', e => {
        const b = e.target.closest('[data-setup]'); if (!b) return;
        const k = b.dataset.setup;
        if (k === 'hide') { S.settings.setupHide = true; save(); renderHome(); return toast('Hid “Get set up”. ⌘K brings it back', 0, () => { delete S.settings.setupHide; save(); renderHome(); }); }
        const s = SETUP.find(x => x[0] === k); if (s && !s[2]()) s[3]();
      });
    }
    return r;
  };

  /* ---------- hold ⌘ (Ctrl) for a moment: every shortcut for the page you're on ---------- */
  const MAC = /Mac/.test(navigator.platform), MODKEY = MAC ? 'Meta' : 'Control';
  let holdT = 0, sheet = null;
  const kb = t => `<kbd>${esc(t)}</kbd>`;
  function pageKeys(v) {
    if (v === 'flow' && typeof FLOW_KEYS !== 'undefined') {
      return ['Flow', [['Type', 'Write in the box'], ['Enter', 'Next line'], ['Tab / ⇧Tab', 'Next / previous speech'], ['Esc', 'Undo the box you’re typing in'], [MODK + 'Enter', 'Another response to the same argument'], [MODK + 'Z', 'Undo']]
        .concat(FLOW_KEYS.map(([id, label]) => [fkey(id), label]).filter(x => x[0]))];
    }
    if (v === 'cut') return ['Docs', [['F4 F5 F6 F7', 'Block, Hat, Pocket, Tag'], ['F1', 'Cite'], ['F8 F9 F10', 'Highlight, underline, emphasis'], ['F12', 'Clear formatting'], ['F2 / F3', 'Paste plain / condense'], [MODK + '/', 'Shrink what isn’t underlined'], ['`', 'Send the card to your speech doc'], [MODK + 'H', 'Find and replace'], [MODK + '⇧M', 'Comment'], ['Alt R', 'Read mode (Tab marks where you stopped)'], [MODK + 'C X V', 'Copy, cut, paste a picked heading']]];
    if (v === 'prefs') return ['Judge prefs', [['1–9', 'Put the judge in that tier'], ['S', 'Strike'], ['0', 'Take out of their tier'], ['↑ ↓', 'Judge above or below'], ['Alt ↑ ↓', 'Move the judge'], ['Enter', 'Open the judge']]];
    if (v === 'drills') return ['Drills', [['Space', 'Start or stop'], ['← →', 'Back or ahead'], ['↑ ↓', 'Faster or slower'], ['Esc', 'Leave focus mode']]];
    if (v === 'tasks' || v === 'home') return ['Tasks', [['N', 'New task'], ['Enter', 'Add the task you typed']]];
    return null;
  }
  function showSheet() {
    if (sheet || document.querySelector('body.touring, #cmdk.on, .terms-gate')) return;
    const pages = [['H', 'Home']].concat(navPages().map(b => [navKeyFor(b.dataset.view), $('span', b)?.textContent || ''])).filter(x => x[0]);
    const pk = pageKeys(ui.view);
    const col = (title, rows) => `<div class="kcol"><div class="lbl">${esc(title)}</div><dl>${rows.map(([k, t]) => `<dt>${kb(k)}</dt><dd>${esc(t)}</dd>`).join('')}</dl></div>`;
    sheet = document.createElement('div'); sheet.className = 'keysheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Keyboard shortcuts');
    sheet.innerHTML = `<div class="kscard"><div class="kshead"><b>Shortcuts</b><span class="lbl">Let go of ${MAC ? '⌘' : 'Ctrl'} to close · <kbd>?</kbd> for the full list</span></div>
      <div class="kscols">${col('Anywhere', [[MODK + 'K', 'Find anything'], [MODK + 'F', 'Find on the page'], ['N', 'New task'], ['F', 'Full view'], ['?', 'Every shortcut'], [MODK + 'P', 'Print'], ['Esc', 'Close a panel']])}
      ${col('Pages', pages)}${pk ? col(pk[0], pk[1]) : ''}</div></div>`;
    document.body.appendChild(sheet);
    requestAnimationFrame(() => sheet && sheet.classList.add('on'));
  }
  function hideSheet() {
    clearTimeout(holdT); holdT = 0;
    if (!sheet) return; const s = sheet; sheet = null; s.classList.remove('on'); setTimeout(() => s.remove(), 160);
  }
  addEventListener('keydown', e => {
    if (e.key === MODKEY && !e.repeat && !e.shiftKey && !e.altKey) { clearTimeout(holdT); holdT = setTimeout(showSheet, 700); return; }
    if (e.key !== MODKEY) hideSheet(); // ⌘ plus another key is a shortcut, not a hold
  }, true);
  addEventListener('keyup', e => { if (e.key === MODKEY || !(e.metaKey || e.ctrlKey)) hideSheet(); }, true);
  addEventListener('blur', hideSheet);
  addEventListener('mousedown', hideSheet, true);
  addEventListener('wheel', () => { if (holdT && !sheet) hideSheet(); }, { passive: true, capture: true }); // ⌘+scroll zooms the map

  /* ---------- Flow on a phone: swipe sideways past the edge of the sheet to go to the next or previous sheet ---------- */
  let sw = null;
  document.addEventListener('touchstart', e => {
    if (ui.view !== 'flow' || e.touches.length !== 1) return;
    const g = $('#gridScroll'), t = e.target;
    if (!g || t.closest('input,textarea,[contenteditable=true],.ftop,.ftools,.speechbar,.sheettabs')) { sw = null; return; }
    const inGrid = g.contains(t);
    if (!inGrid && !t.closest('.flowwrap')) { sw = null; return; }
    sw = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now(), g, left: g.scrollLeft <= 2, right: g.scrollLeft + g.clientWidth >= g.scrollWidth - 2 };
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!sw) return; const s = sw; sw = null;
    const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
    if (Date.now() - s.at > 600 || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    const f = typeof curFlow === 'function' && curFlow(); if (!f || f.sheets.length < 2) return;
    const next = dx < 0; if (next ? !s.right : !s.left) return; // the grid scrolls sideways first; the swipe only counts at its edge
    const i = f.sheets.findIndex(x => x.id === (curSheet(f) || {}).id), n = f.sheets.length, to = f.sheets[(i + (next ? 1 : -1) + n) % n];
    ui.sheetId = to.id; H.dataset.sheetdir = next ? 'next' : 'prev'; renderFlow();
    const g = $('#gridScroll'); if (g) { g.classList.remove('swin'); void g.offsetWidth; g.classList.add('swin'); g.scrollLeft = next ? 0 : g.scrollWidth; }
    toast(`${to.name} · sheet ${(i + (next ? 1 : -1) + n) % n + 1} of ${n}`, 1400);
  }, { passive: true });

  // the first page and Home's checklist, once the data is in
  if (typeof S !== 'undefined' && S.settings) { try { applyA11y(); } catch { } }

  // Zoom bubble, like a browser's: when the window is zoomed (⌘− / ⌘=), show the level with −, + and Reset.
  // Newer installers change the window zoom (podium:zoom); older ones fall back to CSS zoom on the page.
  (() => {
    const A = window.podiumApp; if (!A) return;
    const LV = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
    const mac = /Mac/.test(navigator.platform), key = k => (mac ? '⌘' : 'Ctrl+') + k;
    const near = r => LV.reduce((a, b) => Math.abs(b - r) < Math.abs(a - r) ? b : a);
    const win = () => near(outerWidth / innerWidth); // the window's own zoom, guessed from its size
    // Installers without the zoom bridge (3.1.7 and older): the buttons zoom the page with CSS on top of the
    // window's zoom, so Reset still lands at 100%. Kept only while the window zoom it was made for holds.
    // shortcut: CSS zoom, not the real window zoom; drop it once every install has the podium:zoom bridge.
    const CK = 'pz-css', H = document.documentElement;
    let css = 1;
    if (!A.zoom) { try { const v = JSON.parse(localStorage.getItem(CK) || 'null'); if (v && Math.abs(v.w - win()) < 0.005) css = v.css; } catch { } }
    const applyCss = c => { css = c; H.style.zoom = Math.abs(c - 1) < 0.005 ? '' : String(c); try { if (H.style.zoom) localStorage.setItem(CK, JSON.stringify({ css: c, w: win() })); else localStorage.removeItem(CK); } catch { } };
    if (css !== 1) applyCss(css);
    const get = async () => { if (A.zoom) { try { return await A.zoom.get(); } catch { } } return near(win() * css); };
    let box, hideT, last = null;
    const set = async f => { if (A.zoom) return A.zoom.set(f); applyCss(f / win()); show(f); };
    const step = d => async () => { const f = await get(), i = LV.reduce((b, x, j) => Math.abs(x - f) < Math.abs(LV[b] - f) ? j : b, 0); await set(LV[Math.max(0, Math.min(LV.length - 1, i + d))]); };
    function show(f, stay) {
      if (!box) {
        box = document.createElement('div'); box.id = 'zoomBub'; box.setAttribute('role', 'status');
        box.addEventListener('mouseenter', () => clearTimeout(hideT)); box.addEventListener('mouseleave', () => { hideT = setTimeout(fade, 2500); });
        document.body.appendChild(box);
      }
      const off = Math.abs(f - 1) > 0.005;
      box.innerHTML = `<button class="zbpct" title="Zoom">${Math.round(f * 100)}%</button><button data-z="-" title="Zoom out">−</button><button data-z="+" title="Zoom in">+</button><button class="zbreset" data-z="0" ${off ? '' : 'disabled'} title="Back to 100% (${key('0')})">Reset</button>`;
      box.querySelector('[data-z="0"]').onclick = () => set(1);
      box.querySelector('[data-z="-"]')?.addEventListener('click', step(-1)); box.querySelector('[data-z="+"]')?.addEventListener('click', step(1));
      box.querySelector('.zbpct').onclick = () => box.classList.remove('small');
      box.hidden = !off && !!stay; box.classList.toggle('small', !!stay && off); box.classList.remove('fade');
      clearTimeout(hideT); hideT = setTimeout(fade, 3000); // fades away; ⌘− / ⌘= / ⌘0 bring it back
    }
    function fade() {
      box.classList.add('fade'); hideT = setTimeout(() => { box.hidden = true; box.classList.remove('fade'); }, 600);
    }
    let lastW = win();
    addEventListener('resize', async () => {
      if (!A.zoom) { const w = win(); if (Math.abs(w - lastW) > 0.001 && css !== 1) applyCss(1); lastW = w; } // ⌘0/⌘−/⌘= take over again
      const f = await get(); if (last !== null && Math.abs(f - last) > 0.001) show(f); last = f;
    });
    get().then(f => { last = f; if (Math.abs(f - 1) > 0.005) show(f, true); });
  })();
})();

/* Segmented pills slide: pick another option and the highlight glides over from the old one (Aff → Judge, Bars → Circle…).
   Works with pills that redraw on click too: it finds the new highlighted button where you clicked. Off with Calm or
   reduced motion. */
(() => {
  const calm = () => document.documentElement.classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // drawn frame by frame, finding the pill again each time (by its data-seg name, else under the click), so it
  // survives the pill being redrawn or moved
  const slide = (from, key, x, y) => {
    const g = document.createElement('span'), t0 = performance.now(), D = 260;
    g.className = 'segghost'; let s = null;
    const step = now => {
      const ns = key ? document.querySelector(`.seg[data-seg="${CSS.escape(key)}"]`) : document.elementFromPoint(x, y)?.closest('.seg');
      const nb = ns && ns.querySelector(':scope > button.on'), k = Math.min(1, (now - t0) / D);
      if (nb) {
        if (ns !== s) {
          if (s) s.classList.remove('segslide');
          s = ns; const cs = getComputedStyle(nb);
          Object.assign(g.style, { background: cs.backgroundColor, borderRadius: cs.borderRadius, boxShadow: cs.boxShadow });
          if (getComputedStyle(s).position === 'static') s.style.position = 'relative';
          s.classList.add('segslide'); s.appendChild(g);
        }
        const sr = s.getBoundingClientRect(), nr = nb.getBoundingClientRect(), e = 1 - Math.pow(1 - k, 3), z = uiZoom(), m = (a, b) => a + (b / z - a) * e;
        Object.assign(g.style, { left: m(from.left, nr.left - sr.left) - s.clientLeft + 'px', top: m(from.top, nr.top - sr.top) - s.clientTop + 'px', width: m(from.width, nr.width) + 'px', height: m(from.height, nr.height) + 'px' });
      }
      if (k < 1 && (nb || now - t0 < 150)) requestAnimationFrame(step); else { g.remove(); s && s.classList.remove('segslide'); }
    };
    requestAnimationFrame(step);
  };
  document.addEventListener('click', e => {
    const b = e.target.closest?.('.seg button'); if (!b || calm()) return;
    const sg = b.closest('.seg'), old = sg.querySelector(':scope > button.on'); if (!old || old === b) return;
    const o = old.getBoundingClientRect(), r = sg.getBoundingClientRect(), to = b.getBoundingClientRect(), z = uiZoom();
    // where the highlight starts, measured from the pill's corner
    slide({ left: (o.left - r.left) / z, top: (o.top - r.top) / z, width: o.width / z, height: o.height / z }, sg.dataset.seg, to.left + to.width / 2, to.top + to.height / 2);
  }, true);
})();
