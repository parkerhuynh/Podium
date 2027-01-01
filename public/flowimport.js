/* ---------------- Flow: import old rounds flowed in Excel (.xlsx and .xlsm, one file per round) ---------------- */
// Each tab becomes a sheet. Columns go to speeches by the names in the tab's header row, whatever the event.
// Reads the workbook in the page (scReadXlsx in scout.js), so it works in the browser version too.

// Other ways people write a column's name.
const XF_ALSO = { AC: '1AC', NC: '1NC', NR: '[12]NR', Block: '2NC1NR|2NC|1NR|(?:the |neg )?block', PMC: 'PM', LOC: 'LO' };
const XF_PART = { Case: 'case|constructive|const|c', Reb: 'rebuttal|reb', Summ: 'summary|summ|sum', FF: 'final focus|final|ff' };
const XF_NOTES = /^(cx|cross|info|scout|rfd|decision|notes?|judge|ballot|template|instructions|settings)\b/i;
const XF_OFF = /\b(t|da|cp|pic|k|theory|topicality|disad|counterplan|kritik|off)\b/i;
function xfCol(t, F) {
  t = String(t).trim(); if (!t || t.length > 24) return -1;
  return F.cols.findIndex(([name]) => {
    const [side, part] = name.split(' ');
    const re = part ? `(?:${side === 'Pro' ? 'pro|aff' : 'con|neg'})\\s*(?:${XF_PART[part]})` : [name, XF_ALSO[name]].filter(Boolean).join('|');
    return new RegExp(`^(?:${re})\\b`, 'i').test(t);
  });
}
// The row with the speech names: near the top, naming at least two different speeches.
function xfHead(rows, F) {
  let best = null;
  rows.slice(0, 10).forEach((row, at) => {
    const map = row.map(t => xfCol(t, F)), hits = new Set(map.filter(c => c > -1)).size;
    if (hits > 1 && (!best || hits > best.hits)) best = { at, map, hits };
  });
  return best;
}
// The event whose speeches fit the most columns. On a tie, the one with fewer speeches (LD's 1AC 1NC 1AR 2NR 2AR
// also fits policy), then your usual event.
function xfFormat(tabs) {
  const mine = FLOW_FORMATS[S.settings.flowFormat] ? S.settings.flowFormat : 'hs';
  const fits = Object.entries(FLOW_FORMATS).map(([k, F]) => ({ k, n: F.cols.length, score: tabs.reduce((s, t) => s + (xfHead(t.rows, F) || { hits: 0 }).hits, 0) }));
  if (!fits.some(x => x.score)) return mine;
  return fits.sort((a, b) => b.score - a.score || a.n - b.n || (b.k === mine) - (a.k === mine))[0].k;
}
const xfText = t => String(t).replace(/_x000D_/g, '').replace(/\r\n?/g, '\n').trim();
// One tab as a flow sheet: { name, start, cells, star, marks, ext, rows, n, named }, or null if nothing is written in it.
function xfSheet(tab, F) {
  const h = xfHead(tab.rows, F), body = tab.rows.slice(h ? h.at + 1 : 0).filter(r => r.some(t => xfText(t)));
  if (!body.length) return null;
  const top = h ? tab.rows[h.at].r + 1 : body[0].r, last = F.cols.length - 1;
  const left = h ? h.map.findIndex(c => c > -1) : Math.min(...body.map(r => r.findIndex(t => xfText(t))));
  const off = !h && XF_OFF.test(tab.name) ? 1 : 0;
  // a column with no speech name (a merged header, CX notes) goes with the speech to its left
  const to = i => { if (!h) return Math.max(0, Math.min(last, i - left + off)); let c = -1; for (let j = Math.min(i, h.map.length - 1); j >= 0 && c < 0; j--) c = h.map[j]; return c < 0 ? h.map[left] : c; };
  const out = { name: tab.name.trim().slice(0, 40) || 'Sheet', cells: {}, star: {}, marks: {}, ext: {}, rows: 30, n: 0, named: !!h };
  for (const row of body) {
    row.forEach((v, i) => {
      let t = xfText(v); if (!t || (i < left && /^\d+[.)]?$/.test(t))) return; // line numbers down the side
      const k = cellKey(row.r - top, to(i));
      // the marks Podium writes in its own Excel files
      for (const [re, m, val] of [[/^★ /, 'star', 1], [/^\[DROPPED\] /, 'marks', 'drop'], [/^\[EXTENDED\] /, 'ext', 1]]) if (re.test(t)) { t = t.replace(re, ''); out[m][k] = val; }
      if (out.cells[k]) out.cells[k] += '\n' + t; else { out.cells[k] = t; out.n++; }
    });
    out.rows = Math.max(out.rows, row.r - top + 6);
  }
  out.start = Object.keys(out.cells).some(k => k.endsWith(':0')) ? 'A' : 'N';
  return out;
}
// "Glenbrooks R3 vs Lexington AB (Aff) 2026-11-20" → the round's details. Anything it can't place is left for you to fix.
function xfName(base) {
  const d = { tournament: '', round: '', opp: '', side: '', date: '' }, tidy = s => s.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–—,.;:]+|[\s\-–—,.;:]+$/g, '');
  const ymd = (y, m, day) => +m >= 1 && +m <= 12 && +day >= 1 && +day <= 31 ? `${y.length === 2 ? '20' + y : y}-${m.padStart(2, '0')}-${day.padStart(2, '0')}` : '';
  let s = base.replace(/_/g, ' ');
  s = s.replace(/\b(20\d\d)[-.](\d{1,2})[-.](\d{1,2})\b/, (x, y, m, day) => (d.date = ymd(y, m, day)) ? ' ' : x);
  if (!d.date) s = s.replace(/\b(\d{1,2})[-.](\d{1,2})[-.](20\d\d|\d\d)\b/, (x, m, day, y) => (d.date = ymd(y, m, day)) ? ' ' : x);
  s = s.replace(/\((opp)\)|\b(aff|neg|pro|con|gov)\b/i, (x, o, w) => { d.side = /aff|pro|gov/i.test(w || o) ? 'A' : 'N'; return ' '; });
  let after = null;
  s = s.replace(/\b(?:(?:round|rnd|rd|r)[ .]*(\d{1,2})|((?:(?:quad|triple|double|oct[ao]|quarter|semi|final)\w*\s*)+))(?![\w])/i, (x, n, elim, at, all) => { d.round = n ? String(+n) : elim.trim(); after = all.slice(at + x.length); return ' | '; });
  const vs = s.match(/\b(?:vs?\.?|versus|against)\s+(.+)$/i);
  if (vs) { d.opp = tidy(vs[1].replace('|', ' ')); s = s.slice(0, vs.index).replace('|', ' '); }
  else if (after !== null && tidy(s.split('|')[0])) { d.opp = tidy(after); s = s.split('|')[0]; }
  d.tournament = tidy(s.replace('|', ' '));
  return d;
}

function openFlowImport(files) {
  let list = [];
  openDrawer(`<div class="lbl">Flow</div><h2>Import Excel flows</h2>
    <p class="note">Pick the Excel files you flowed in, one file per round. Each tab becomes a sheet, and Podium matches the columns to speeches by the names at the top (1AC, 1NC…). Your files aren’t changed.</p>
    <div class="pfimp"><div class="pfimprow"><button type="button" class="btn" data-xf="file">Choose Excel files</button><span class="lbl">or drop them here</span><input class="pfimpfile" type="file" accept=".xlsx,.xlsm" multiple hidden aria-label="Excel files"></div>
      <p class="note pfimpmsg" role="status" hidden></p></div>
    <div id="xfList"></div>
    <div class="actions"><button type="button" class="btn solid" data-xf="go" disabled>Import</button></div>`, 'flowimport');
  const box = $('.pfimp', drawer), file = $('.pfimpfile', box), msg = $('.pfimpmsg', box), go_ = $('[data-xf=go]', drawer), out = $('#xfList');
  const say = t => { msg.hidden = !t; msg.textContent = t || ''; };
  const count = () => { const n = list.filter(x => x.on && x.sheets.some(s => s.on)).length; go_.disabled = !n; go_.textContent = n ? `Import ${n} round${n === 1 ? '' : 's'}` : 'Import'; };
  const read = x => {
    x.sheets = x.tabs.map(t => xfSheet(t, FLOW_FORMATS[x.d.format])).filter(Boolean);
    const named = x.sheets.some(s => s.named);
    for (const s of x.sheets) s.on = named ? s.named : !XF_NOTES.test(s.name);
  };
  const have = d => flows().some(f => flowTitle(f) === flowTitle(d) && (f.date || '') === d.date);
  const sheetsHTML = (x, i) => `<div class="lbl">Sheets</div>${x.sheets.map((s, j) => `<label class="chk"><input type="checkbox" data-xfs="${i}:${j}" ${s.on ? 'checked' : ''}><span>${esc(s.name)} <span class="lbl">${s.n} box${s.n === 1 ? '' : 'es'}${s.named ? '' : ' · no speech names, so its columns go in order'}</span></span></label>`).join('')}`;
  const paint = () => {
    out.innerHTML = list.map((x, i) => { const inp = (k, l, more = '') => `<label><span class="lbl">${l}</span><input data-xfd="${i}:${k}" value="${esc(x.d[k])}" ${more}></label>`;
      return `<section class="xfr"><label class="chk"><input type="checkbox" data-xfon="${i}" ${x.on ? 'checked' : ''}><b>${esc(x.file)}</b></label>
        ${x.dup ? '<p class="note">You already have this round, so it’s left out. Tick it to import it again.</p>' : ''}
        <div class="row2">${inp('tournament', 'Tournament')}${inp('round', 'Round', 'placeholder="e.g. 3 or Octas"')}</div>
        <div class="row2">${inp('opp', 'Opponent')}${inp('date', 'Date', 'type="date"')}</div>
        <div class="row2"><label><span class="lbl">Your side</span><select data-xfd="${i}:side">${[['', 'Not sure'], ['A', 'Aff / Pro / Gov'], ['N', 'Neg / Con / Opp']].map(([v, l]) => `<option value="${v}" ${v === x.d.side ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label><span class="lbl">Event</span><select data-xfd="${i}:format">${Object.entries(FLOW_FORMATS).map(([k, v]) => `<option value="${k}" ${k === x.d.format ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label></div>
        <div data-xfsheets="${i}">${sheetsHTML(x, i)}</div></section>`; }).join('');
    count();
  };
  const load = async fs => {
    const bad = [];
    say('Reading…');
    for (const f of fs) {
      const no = why => bad.push(`${f.name}: ${why}`);
      if (/\.xls$/i.test(f.name)) { no('an old Excel file. Open it in Excel and save it as .xlsx first.'); continue; }
      if (!/\.xls[xm]$/i.test(f.name)) { no('not an Excel file.'); continue; }
      if (f.size > 20e6) { no('too big (over 20 MB).'); continue; }
      let tabs; try { tabs = await scReadXlsx(await f.arrayBuffer()); } catch { no('couldn’t be read. If it has a password, take it off first.'); continue; }
      const d = xfName(f.name.replace(/\.[^.]+$/, '')), t = new Date(f.lastModified), pad = n => String(n).padStart(2, '0');
      d.date = d.date || `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; d.format = xfFormat(tabs);
      const x = { file: f.name, tabs, d }; read(x);
      if (!x.sheets.length) { no('nothing is written in it.'); continue; }
      x.dup = have(d); x.on = !x.dup; list.push(x);
    }
    if (!out.isConnected) return; // closed while reading
    say(bad.join(' ')); paint();
  };
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('over'); load([...e.dataTransfer.files]); });
  file.addEventListener('change', () => { load([...file.files]); file.value = ''; });
  out.addEventListener('input', e => {
    const t = e.target, [i, k] = (t.dataset.xfd || t.dataset.xfs || t.dataset.xfon || '').split(':'), x = list[+i]; if (!x) return;
    if (t.dataset.xfon) x.on = t.checked;
    else if (t.dataset.xfs) x.sheets[+k].on = t.checked;
    else { x.d[k] = t.value; if (k === 'format') { read(x); $(`[data-xfsheets="${i}"]`, out).innerHTML = sheetsHTML(x, i); } }
    count();
  });
  drawer.onclick = e => {
    const a = e.target.closest('[data-xf]')?.dataset.xf;
    if (a === 'file') file.click();
    if (a === 'go') { const n = flowImport(list.filter(x => x.on)); if (n) { closeDrawer(); go('flow'); } }
  };
  if (files) load(files);
}
// Adds the picked rounds after the ones you have, so an old round never becomes your current one. Returns how many.
function flowImport(list) {
  const made = list.map(({ d, sheets }) => ({
    id: uid(), created: Date.parse(d.date + 'T12:00') || Date.now(), format: d.format, layout: 2, prep: {}, judge: '', side: d.side, date: d.date,
    cur: FLOW_FORMATS[d.format].speeches.length, // the round is over
    tournament: d.tournament.trim(), round: d.round.trim(), opp: d.opp.trim(),
    sheets: sheets.filter(s => s.on).map(({ name, start, cells, star, marks, ext, rows }) => { const sh = Object.assign(newSheet(name, start), { cells, star, marks, ext, rows }); delete sh.by; return sh; }),
  })).filter(f => f.sheets.length).sort((a, b) => b.created - a.created);
  if (!made.length) return 0;
  undoable(`Imported ${made.length} round${made.length === 1 ? '' : 's'}`, ['flows'], () => { flows().push(...made); ui.flowId = made[0].id; ui.sheetId = made[0].sheets[0].id; });
  return made.length;
}
