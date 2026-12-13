/* ---------------- Flow + doc side by side ---------------- */
// The Doc button on Flow's top bar opens a Card cutter doc beside the round, so you can flow while you read
// from your speech doc, or cut and send cards between speeches. It is the real Card cutter (same doc, same keys,
// same speech doc), docked to one side: its keys work while your cursor is in it, Flow's while you're on the grid.
// Drag the line between them to resize; ⇄ swaps sides. S.settings.flowDoc keeps it open on Flow between launches,
// flowDocW is the doc's share of the width, flowDocLeft puts it on the left. Plain code on this computer: no Claude.
(function () {
  const st = () => (S.settings = S.settings || {});
  const mainEl = () => $('#main'), cutEl = () => $('#v-cut');
  const want = () => ui.view === 'flow' && !!st().flowDoc && pageOn('cut');
  const share = () => Math.min(0.75, Math.max(0.25, +st().flowDocW || 0.42));

  function fdApply() {
    const m = mainEl(), v = cutEl(); if (!m || !v) return;
    const on = want();
    m.classList.toggle('fdsplit', on);
    m.classList.toggle('fdleft', on && !!st().flowDocLeft);
    m.style.setProperty('--fdw', (share() * 100).toFixed(2) + '%');
    v.classList.toggle('side', on);
    let g = $('#fdGrip');
    if (on && !g) {
      g = document.createElement('div'); g.id = 'fdGrip'; g.setAttribute('role', 'separator'); g.setAttribute('aria-orientation', 'vertical');
      g.title = 'Drag to resize. Double-click to even them out.'; m.appendChild(g); grip(g);
    }
    if (g) g.hidden = !on;
    if (on) renderCut(); else fdBar();
    fdButton();
  }

  // the bar on top of the docked doc: pick a doc, jump to the speech doc, swap sides, open full size, close
  function fdBar() {
    const v = cutEl(), app = v && $('.cxapp', v), old = v && $('.fdbar', v);
    if (!v || !v.classList.contains('side') || !app) { if (old) old.remove(); return; }
    const docs = typeof cutDocs === 'function' ? cutDocs() : [], d = cutCur(), sp = docs.find(x => x.id === S.cutSpeech);
    const html = `<label class="sr" for="fdDoc">Doc beside the flow</label>
      <select id="fdDoc" title="Which doc sits beside the flow">${docs.map(x => `<option value="${esc(x.id)}" ${x.id === d.id ? 'selected' : ''}>${x.id === S.cutSpeech ? '★ ' : ''}${esc(x.name)}</option>`).join('')}</select>
      ${sp && sp.id !== d.id ? `<button class="btn" data-fdk="speech" title="Show your speech doc">★ Speech doc</button>` : ''}
      <span class="grow"></span>
      <button class="btn fdic" data-fdk="swap" title="Swap sides" aria-label="Swap sides">⇄</button>
      <button class="btn fdic" data-fdk="full" title="Open it full size in Card cutter" aria-label="Open in Card cutter">↗</button>
      <button class="btn fdic" data-fdk="close" title="Close the doc" aria-label="Close the doc">×</button>`;
    const bar = old || document.createElement('div');
    bar.className = 'fdbar'; bar.innerHTML = html;
    if (!old) app.prepend(bar);
  }

  // Flow's top bar: a Doc toggle next to Share
  function fdButton() {
    const top = $('#v-flow .ftop'); if (!top) return;
    let b = $('[data-fdoc]', top);
    if (!pageOn('cut')) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement('button'); b.className = 'btn fdbtn'; b.dataset.fdoc = '';
      b.innerHTML = `${ic('cut')} Doc`;
      const at = $('[data-fa=share]', top); at ? top.insertBefore(b, at) : top.appendChild(b);
    }
    const on = !!st().flowDoc;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    b.title = on ? 'Hide the doc beside the flow' : 'Show a Card cutter doc beside the flow, like your speech doc';
  }

  function fdToggle(on) {
    on = on === undefined ? !st().flowDoc : !!on;
    if (on && !pageOn('cut')) return toast('Turn on the Card cutter in Settings → Pages first');
    st().flowDoc = on;
    if (on && S.cutSpeech && cutDocs().some(x => x.id === S.cutSpeech)) S.cutDocId = S.cutSpeech; // the speech doc first
    save();
    if (ui.view !== 'flow') return go('flow');
    fdApply(); renderFlow();
  }

  function grip(g) {
    g.addEventListener('dblclick', () => { st().flowDocW = 0.5; save(); fdApply(); });
    g.addEventListener('pointerdown', e => {
      e.preventDefault(); g.setPointerCapture(e.pointerId);
      const m = mainEl(), r = m.getBoundingClientRect(); m.classList.add('fddrag');
      const move = ev => {
        const x = Math.min(r.right, Math.max(r.left, ev.clientX));
        st().flowDocW = Math.min(0.75, Math.max(0.25, st().flowDocLeft ? (x - r.left) / r.width : (r.right - x) / r.width));
        m.style.setProperty('--fdw', (share() * 100).toFixed(2) + '%');
      };
      const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); m.classList.remove('fddrag'); save(); };
      g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    });
  }

  document.addEventListener('click', e => {
    if (e.target.closest('[data-fdoc]')) return fdToggle();
    const k = e.target.closest('[data-fdk]')?.dataset.fdk; if (!k) return;
    if (k === 'close') return fdToggle(false);
    if (k === 'swap') { st().flowDocLeft = !st().flowDocLeft; save(); return fdApply(); }
    if (k === 'full') return go('cut');
    if (k === 'speech') { S.cutDocId = S.cutSpeech; save(); return renderCut(); }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'fdDoc') { S.cutDocId = e.target.value; save(); renderCut(); }
  });
  // Alt+D (⌥D on a Mac) shows or hides the doc on Flow; Alt+` moves the cursor between the flow and the doc
  document.addEventListener('keydown', e => {
    if (ui.view !== 'flow' || !e.altKey || e.metaKey || e.ctrlKey || drawer.classList.contains('on')) return;
    if (e.code === 'KeyD') { e.preventDefault(); return fdToggle(); }
    if (e.code === 'Backquote' && cutEl().classList.contains('side')) {
      e.preventDefault();
      if (cutEl().contains(document.activeElement)) { const g = $('#gridScroll'); if (g) g.focus({ preventScroll: true }); }
      else { const ed = $('#cxEd'); if (ed) ed.focus({ preventScroll: true }); }
    }
  }, true);

  // hook in: after every page change, Flow render and Card cutter render
  const go0 = go;
  go = function () { const r = go0.apply(this, arguments); fdApply(); return r; };
  const rf0 = renderFlow;
  renderFlow = function () { const r = rf0.apply(this, arguments); fdButton(); return r; };
  RENDERERS.flow = renderFlow;
  const rc0 = renderCut;
  renderCut = function () { const r = rc0.apply(this, arguments); fdBar(); return r; };
  RENDERERS.cut = renderCut;
  const items0 = cmdkItems;
  cmdkItems = function () {
    const out = items0.apply(this, arguments);
    if (pageOn('cut')) out.push({ kind: 'Do', name: st().flowDoc ? 'Hide the doc beside the flow' : 'Show a doc beside the flow', sub: 'Flow', run: () => fdToggle(), key: 'Alt+D', also: 'split side by side speech doc card cutter flow' });
    return out;
  };
  window.fdToggle = fdToggle;
  setTimeout(fdApply);
})();
