/* ================= Drills, more: line by line, rebuttal, warmup picks, progress and your own cards. No AI. =================
   Sample answers ship with the app (drilltexts.js). */
const drWarm = () => { const w = (((S && S.drill) || {}).warm || []).filter(id => id !== 'line' && id !== 'ac' && DR_DRILLS.some(x => x.id === id)); return w.length ? w : DR_ROUTINE; };
const drDay = o => (o[today()] = o[today()] || {});
function drScore(id, done, total) { const d = drS(); d.scores = (d.scores || []).concat({ at: Date.now(), id, done, total }).slice(-200); save(); }

/* --- Line by line and Rebuttal --- */
const DRL = { n: 0, run: false, done: false, mark: {}, iv: 0, key: '' };
const drPace = () => drS().pace || 10;
function drLineReset() { clearInterval(DRL.iv); Object.assign(DRL, { n: 0, run: false, done: false, mark: {} }); }
function drLineGo() {
  if (DRL.run) { drLineReset(); return drBody(); }
  drLineReset(); DRL.run = true; DRL.n = 1;
  const len = drList('line')[drAt('line')].args.length;
  DRL.iv = setInterval(() => {
    if (ui.view !== 'drills' || DR.tab !== 'drills' || DR.drill !== 'line') return drLineReset();
    if (DRL.n < len) DRL.n++; else { clearInterval(DRL.iv); DRL.run = false; DRL.done = true; drBeep(); }
    drBody();
  }, drPace() * 1000);
  drBody();
}
function drArgHTML(id) {
  const i = drAt(id), set = drList(id)[i], line = id === 'line';
  if (DRL.key !== id + i) { drLineReset(); DRL.key = id + i; }
  const shown = line && !DRL.done ? set.args.slice(0, DRL.n) : set.args;
  const got = Object.values(DRL.mark).filter(Boolean).length;
  return `<div class="drflow">
    <div class="drfhead"><span class="grow"></span>${line ? `<span class="lbl">New argument every</span>${seg('drpace', [['6', '6s'], ['10', '10s'], ['15', '15s'], ['20', '20s']], String(drPace()))}<button class="btn solid" data-dr="lgo">${DRL.run ? 'Stop' : DRL.done ? 'Again' : 'Start'}</button>` : ''}${DRL.done ? '' : line ? '' : '<button class="btn" data-dr="ldone">Done: show sample answers</button>'}</div>
    ${line && !shown.length ? '<p class="note">Their arguments appear one at a time. Answer each out loud before the next one lands. Sample answers show when you finish.</p>' : ''}
    <table><thead><tr><th>They say</th>${DRL.done ? '<th>Sample answer</th><th>Got it?</th>' : ''}</tr></thead><tbody>
    ${shown.map((a, k) => `<tr class="${line && DRL.run && k === DRL.n - 1 ? 'now' : ''}"><td>${k + 1}. ${esc(a[0])}</td>${DRL.done ? `<td>${esc(a[1])}</td><td><button class="btn ${DRL.mark[k] ? 'solid' : ''}" data-drmark="${k}" aria-pressed="${!!DRL.mark[k]}" aria-label="I answered number ${k + 1}">✓</button></td>` : ''}</tr>`).join('')}
    </tbody></table>
    ${DRL.done ? `<p class="actions"><span><b>${got}</b> of ${set.args.length} answered</span> <button class="btn solid" data-dr="lsave" ${DRL.saved ? 'disabled' : ''}>Save score</button></p>` : ''}</div>`;
}

/* --- Speed on a passage drill: read it all, then Finished --- */
function drFinished() {
  const tm = DR.timer, secs = DR.tfor === DR.drill ? tm.total - tm.left : 0;
  if (secs < 5) return toast('Press Start, read the whole text, then press Finished');
  const id = DR.drill, own = S.drill && S.drill.doc, items = own ? drDoc().items : id === 'normal' ? null : DR_SETS[id][drAt(id)].items;
  const text = items ? items.map(x => x.t).join(' ') : (c => c.tag + ' ' + c.body.join(' '))(DR_EVIDENCE[drAt(id)]);
  const wpm = Math.round(text.split(/\s+/).filter(Boolean).length / (secs / 60));
  if (wpm > 600) return toast('That would be ' + wpm + ' words a minute. Press Finished once you’ve read all of it.');
  drTimerGo(false); const d = drS(); d.reads = (d.reads || []).concat({ at: Date.now(), id, wpm }).slice(-400); save();
  drSetTimer(drDur(id)); DR.tfor = id; drBody();
  toast(`${wpm} words a minute. Saved to Progress.`);
}

/* --- Progress --- */
function drBarsHTML(list, unit) {
  if (!list.length) return '<p class="note">Nothing yet.</p>';
  const max = Math.max(...list.map(x => x.v), 1);
  return `<div class="drbars">${list.map(x => `<i style="height:${Math.round(x.v / max * 100)}%" title="${x.v} ${unit} · ${esc(x.when)}"></i>`).join('')}</div>`;
}
function drProgressHTML() {
  const d = drS(), when = at => new Date(at).toLocaleDateString(), days = [...Array(14)].map((_, i) => addDays(today(), i - 13));
  const top = Object.entries(d.top || {}).sort().slice(-30).map(([day, v]) => ({ v, when: fmtDate(day) }));
  const rows = [{ id: 'speed', name: 'Speed words' }, ...DR_DRILLS].map(x => {
    const reads = (d.reads || []).filter(r => r.id === x.id), sc = (d.scores || []).filter(r => r.id === x.id);
    const mins = days.map(day => ({ v: Math.round((((d.by || {})[day] || {})[x.id] || 0) / 60), when: fmtDate(day) }));
    const total = mins.reduce((a, m) => a + m.v, 0);
    const best = x.id === 'speed' ? (top.length ? Math.max(...top.map(t => t.v)) + ' wpm' : '')
      : reads.length ? Math.max(...reads.map(r => r.wpm)) + ' wpm' : sc.length ? Math.max(...sc.map(r => Math.round(r.done / r.total * 100))) + '%' : '';
    const last = x.id === 'speed' ? (top.length ? top[top.length - 1].v + ' wpm' : '')
      : reads.length ? reads[reads.length - 1].wpm + ' wpm' : sc.length ? `${sc[sc.length - 1].done} of ${sc[sc.length - 1].total}` : '';
    const chart = x.id === 'speed' ? drBarsHTML(top, 'wpm top speed') : reads.length ? drBarsHTML(reads.slice(-30).map(r => ({ v: r.wpm, when: when(r.at) })), 'wpm')
      : sc.length ? drBarsHTML(sc.slice(-30).map(r => ({ v: Math.round(r.done / r.total * 100), when: when(r.at) })), '% answered') : drBarsHTML(total ? mins : [], 'min');
    return `<div class="drpcard"><b>${esc(x.name)}</b><span class="lbl">${best ? `best ${best} · last ${last}` : 'no score yet'} · ${total} min in 14 days</span>${chart}</div>`;
  }).join('');
  return `<p class="note">Speeds come from “Finished” on a drill, from the WPM test and from Speed words. Line by line and Rebuttal score what you marked as answered.</p>
    <div class="drpgrid"><div class="drpcard"><b>WPM test</b><span class="lbl">your last 30 tests</span>${drBarsHTML(d.tests.slice(-30).map(t => ({ v: t.wpm, when: when(t.at) })), 'wpm')}</div>${rows}</div>`;
}

/* --- Your own cards: from a Docs document, or from a card in Card search --- */
function drDocItems(html) {
  const els = [...new DOMParser().parseFromString(html || '', 'text/html').body.querySelectorAll('h1,h2,h3,h4,h5,p')];
  const hl = el => cxRuns(el).filter(r => r[0] & 4).map(r => r[1]).join(' ').replace(/\s+/g, ' ').trim();
  const marked = els.some(el => el.tagName === 'P' && hl(el));
  return els.map(el => ({ k: el.tagName === 'P' ? 'read' : 'tag', t: (el.tagName === 'P' && marked ? hl(el) : el.textContent).trim() })).filter(x => x.t).slice(0, 2000);
}
function drMine() {
  const docs = typeof cutDocs === 'function' ? cutDocs().filter(x => x.html) : [];
  openDrawer(`<div class="lbl">Drills</div><h2>Your own cards</h2>
    <p class="note">Drill a document from Docs (your speech doc or any file of cards). Highlighted words are what you read. To drill single cards, open one in Card search and press “Add to Drills”.</p>
    <div class="list">${docs.map(x => `<button class="btn" data-drdoc="${esc(x.id)}">${esc(x.name || 'Untitled')}</button>`).join('') || '<p class="note">No documents in Docs yet.</p>'}</div>
    <div class="actions"><button class="btn" data-drgo="cards">Open Card search</button></div>`, 'drill');
  drawer.onclick = e => {
    if (e.target.closest('[data-drgo]')) { closeDrawer(); return go('cards'); }
    const b = e.target.closest('[data-drdoc]'); if (!b) return;
    const x = docs.find(y => y.id === b.dataset.drdoc), items = x && drDocItems(x.html);
    if (!items || !items.length) return toast('That document has no text to drill');
    closeDrawer(); drSetDoc({ title: x.name || 'Untitled', items });
  };
}
function drAddCard(c) {
  const read = (c.highlighted_text || '').trim() || String(c.body || c.fulltext || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!read) return toast('That card has no text to drill');
  const d = drS(), mine = d.doc && d.doc.mine ? d.doc.items : [];
  const items = mine.concat({ k: 'tag', t: (c.tag || 'Card').trim() }, { k: 'read', t: read.slice(0, 20000) }).slice(-200);
  d.doc = { title: 'My cards', items, mine: true }; DR.i = 0; DR.pass = null; DR._w = null; save();
  toast('Added to Drills · ' + items.filter(x => x.k === 'tag').length + (items.length > 2 ? ' cards' : ' card') + '. “Clear doc” on Drills removes them.');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-cdrill]'); if (b && cardCache[b.dataset.cdrill]) drAddCard(cardCache[b.dataset.cdrill]); });
