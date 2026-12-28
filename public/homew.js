/* ================= Home widgets =================
   Every box on Home is a widget you can move, resize (half or full width), remove and add back, like a phone's
   home screen. The layout is S.settings.homeW: [{id, at: 'l' | 'r' | 'w', off}] in order. Loaded last, so it
   arranges whatever the earlier files drew. */
(function () {
  const WIDGETS = [ // id, name, default place, off until added
    ['stats', 'This week', 'w'], ['countdown', 'Countdowns', 'w'],
    ['tasks', 'Tasks', 'l'], ['tourn', 'Tournaments', 'l'], ['files', 'File checklists', 'l'],
    ['recent', 'Pick up where you left off', 'r'], ['speak', 'Speaking', 'r'],
    ['team', 'My team', 'w'], ['notes', 'Recent notes', 'r', true], ['quick', 'Shortcuts', 'l', true],
  ];
  let editing = false, drag = null;

  // What's saved, plus anything it doesn't know about yet (a widget added in a later version).
  function layout() {
    const known = new Map(WIDGETS.map(w => [w[0], w])), seen = new Set();
    const out = (Array.isArray(S.settings.homeW) ? S.settings.homeW : []).filter(x => x && known.has(x.id) && !seen.has(x.id) && seen.add(x.id))
      .map(x => ({ id: x.id, at: ['l', 'r', 'w'].includes(x.at) ? x.at : known.get(x.id)[2], off: !!x.off }));
    for (const [id, , at, off] of WIDGETS) if (!seen.has(id)) out.push({ id, at, off: !!off });
    return out;
  }
  const keep = list => { S.settings.homeW = list; save(); };

  function extra(id) {
    const t = document.createElement('template');
    if (id === 'notes') {
      const ns = (S.notes || []).slice().sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0)).slice(0, 5);
      t.innerHTML = `<section class="homep"><div class="hph"><b>Recent notes</b><button class="link" data-h="notes">Open</button></div>
        ${ns.length ? ns.map(n => `<button class="homelist" data-hr="note|${esc(n.id)}"><span>${esc(typeof ntTitle === 'function' ? ntTitle(n) : 'Note')}</span></button>`).join('') : '<p class="note">No notes yet.</p>'}</section>`;
    }
    if (id === 'quick') t.innerHTML = `<section class="homep"><div class="hph"><b>Shortcuts</b></div>
      <div class="actions"><button class="btn" data-h="newround">New round</button><button class="btn" data-h="cut">Cut a card</button><button class="btn" data-h="cards">Card search</button><button class="btn" data-h="files">Files</button><button class="btn" data-h="drills">Drills</button></div></section>`;
    return t.content.firstElementChild;
  }

  // Puts the widgets on the page in order: full-width ones on their own row, half-width runs in two columns.
  function place(area, nodes) {
    const rows = []; let cols = null;
    for (const { id, at, off } of layout()) {
      const el = nodes.get(id); if (!el || off) continue;
      const wb = $('[data-hwsize]', el); if (wb) wb.textContent = at === 'w' ? 'Half width' : 'Full width';
      if (at === 'w') { rows.push(el); cols = null; continue; }
      if (!cols) { cols = document.createElement('div'); cols.className = 'homecols'; cols.innerHTML = '<div class="hcmain" data-col="l"></div><div class="hcside" data-col="r"></div>'; rows.push(cols); }
      cols.children[at === 'r' ? 1 : 0].append(el);
    }
    if (editing && !cols) { cols = document.createElement('div'); cols.className = 'homecols'; cols.innerHTML = '<div class="hcmain" data-col="l"></div><div class="hcside" data-col="r"></div>'; rows.push(cols); }
    area.replaceChildren(...rows);
  }

  let nodes = new Map();
  function arrange() {
    const v = $('#v-home'), old = $('.homecols', v) || $('.homegrid', v); if (!old) return;
    const area = document.createElement('div'); area.className = 'homew'; old.before(area);
    const box = n => [...$$('.homep', old)].find(x => $('.hph b', x)?.textContent === n);
    const found = {
      stats: $('.homestats', v), countdown: $('.homecd', v), tasks: $('.homet', old), tourn: box('Tournaments'), files: box('File checklists'),
      recent: $('.homerecent', old), speak: box('Speaking'), team: $('#homeTeam', v),
    };
    nodes = new Map();
    for (const [id, name] of WIDGETS) {
      const el = found[id] || extra(id); if (!el) continue;
      const w = document.createElement('div'); w.className = 'hw'; w.dataset.w = id;
      w.append(el);
      if (editing) {
        el.inert = true;
        w.insertAdjacentHTML('afterbegin', `<div class="hwbar"><button type="button" class="hwgrip" title="Drag to move, or use the arrow keys" aria-label="Move ${esc(name)}: drag, or use the arrow keys">⠿ ${esc(name)}</button>
          <button type="button" class="link" data-hwsize></button><button type="button" class="link" data-hwoff aria-label="Remove ${esc(name)}">Remove</button></div>`);
      }
      nodes.set(id, w);
    }
    old.remove(); // anything not listed above goes with it, so a new Home box needs a line in WIDGETS
    place(area, nodes);
    const tools = $('.homehero>.tools', v);
    if (tools && !window.PX_GUEST) tools.insertAdjacentHTML('beforeend', `<button class="btn ${editing ? 'solid' : ''}" data-hwedit>${editing ? 'Done' : 'Edit widgets'}</button>`);
    v.classList.toggle('hwediting', editing);
    if (editing) {
      const off = layout().filter(x => x.off);
      area.insertAdjacentHTML('beforebegin', `<div class="hwtray"><span class="lbl">${off.length ? 'Add a widget' : 'Drag widgets to move them'}</span>${off.map(x => `<button class="btn" data-hwadd="${x.id}">${ic('plus')} ${esc(WIDGETS.find(w => w[0] === x.id)[1])}</button>`).join('')}<button class="link" data-hwreset>Reset layout</button></div>`);
    }
  }

  const prev = RENDERERS.home;
  RENDERERS.home = renderHome = function () {
    if (drag) return; // a background refresh mustn't pull the widget out of your hand
    const r = prev.apply(this, arguments); arrange(); return r;
  };

  function change(id, fn) {
    const list = layout(), x = list.find(y => y.id === id); if (!x) return;
    fn(x, list); keep(list);
  }
  // Moves widget id next to widget `to` (after it when `after`), in column `at`.
  function move(id, to, after, at) {
    change(id, (x, list) => {
      if (x.at !== 'w' && at) x.at = at;
      list.splice(list.indexOf(x), 1);
      const i = to ? list.findIndex(y => y.id === to) : -1;
      list.splice(i < 0 ? list.length : i + (after ? 1 : 0), 0, x);
    });
  }

  const v = $('#v-home');
  // Edit mode lasts only while you're on Home: coming back shows the normal page.
  new MutationObserver(() => { if (editing && !v.classList.contains('on')) { editing = false; drag = null; renderHome(); } }).observe(v, { attributes: true, attributeFilter: ['class'] });
  v.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-hwedit')) { editing = !editing; return renderHome(); }
    if (b.dataset.hwadd) { change(b.dataset.hwadd, x => { x.off = false; }); return renderHome(); }
    if (b.hasAttribute('data-hwreset')) { delete S.settings.homeW; save(); return renderHome(); }
    const id = b.closest('.hw')?.dataset.w; if (!id) return;
    if (b.hasAttribute('data-hwoff')) { change(id, x => { x.off = true; }); return renderHome(); }
    if (b.hasAttribute('data-hwsize')) { change(id, x => { x.at = x.at === 'w' ? 'l' : 'w'; }); renderHome(); $(`.hw[data-w=${id}] [data-hwsize]`, v)?.focus(); }
  });
  v.addEventListener('keydown', e => {
    if (!editing) return;
    if (e.key === 'Escape') { editing = false; return renderHome(); }
    const id = e.target.closest('.hwgrip')?.closest('.hw').dataset.w; if (!id || !e.key.startsWith('Arrow')) return;
    e.preventDefault(); e.stopPropagation();
    const list = layout().filter(x => !x.off && nodes.has(x.id)), x = list.find(y => y.id === id);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { if (x.at !== 'w') change(id, y => { y.at = e.key === 'ArrowLeft' ? 'l' : 'r'; }); }
    else {
      const down = e.key === 'ArrowDown', peers = list.filter(y => y === x || y.at === x.at || y.at === 'w' || x.at === 'w'), to = peers[peers.indexOf(x) + (down ? 1 : -1)];
      if (to) move(id, to.id, down);
    }
    renderHome(); $(`.hw[data-w=${id}] .hwgrip`, v)?.focus();
  });

  v.addEventListener('pointerdown', e => {
    if (!editing || e.button) return;
    const w = e.target.closest('.hw'); if (!w || e.target.closest('.hwbar .link')) return;
    if (e.pointerType === 'touch' && !e.target.closest('.hwbar')) return; // elsewhere, a finger scrolls
    e.preventDefault(); e.target.closest('.hwgrip')?.focus();
    drag = { id: w.dataset.w, el: w, last: '' }; w.classList.add('hwdrag');
  });
  addEventListener('pointermove', e => {
    if (!drag) return;
    if (e.clientY < 70) scroller().scrollBy(0, -14); else if (e.clientY > innerHeight - 70) scroller().scrollBy(0, 14);
    const hit = document.elementFromPoint(e.clientX, e.clientY), over = hit?.closest('#v-home .hw'), col = hit?.closest('#v-home [data-col]');
    if (over === drag.el) return;
    const half = e.clientX < v.getBoundingClientRect().left + v.clientWidth / 2 ? 'l' : 'r';
    let to = null, after = true, at = half;
    if (over) {
      const box = over.getBoundingClientRect(), t = layout().find(y => y.id === over.dataset.w);
      to = over.dataset.w; after = e.clientY > box.top + box.height / 2; if (t.at !== 'w') at = t.at;
    } else if (col) { // empty space under a column: go to the bottom of it
      at = col.dataset.col; const last = [...col.children].filter(c => c !== drag.el).pop(); if (last) to = last.dataset.w; else { const c = col.parentElement.querySelector('.hw:not(.hwdrag)'); to = c ? c.dataset.w : null; }
    } else return;
    const key = [to, after, at].join(); if (key === drag.last) return; drag.last = key;
    move(drag.id, to, after, at); place($('.homew', v), nodes);
  });
  const drop = () => { if (!drag) return; drag.el.classList.remove('hwdrag'); drag = null; renderHome(); };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  function scroller() {
    for (let n = v; n && n !== document.body; n = n.parentElement) if (n.scrollHeight > n.clientHeight && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
    return window;
  }
  if (ui.view === 'home') renderHome();
})();
