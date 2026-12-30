/* Podium — flow: a spreadsheet-style flow with every speech, a speech and prep
   timer, dropped / starred / extended arguments, and Excel/Dropbox saving.
   Loaded after app.js and uses its helpers ($, $$, esc, uid, save, toast, api, S, ui …). */

const FLOW_FORMATS = {
  hs: {
    name: 'Policy · high school (8-3-5, 8 prep)', prep: 8,
    cols: [['1AC', 'A'], ['1NC', 'N'], ['2AC', 'A'], ['Block', 'N', ['2NC', '1NR']], ['1AR', 'A'], ['2NR', 'N'], ['2AR', 'A']],
    speeches: [['1AC', 8], ['CX of 1AC', 3, 'cx'], ['1NC', 8], ['CX of 1NC', 3, 'cx'], ['2AC', 8], ['CX of 2AC', 3, 'cx'], ['2NC', 8], ['CX of 2NC', 3, 'cx'], ['1NR', 5], ['1AR', 5], ['2NR', 5], ['2AR', 5]],
  },
  college: {
    name: 'Policy · college (9-3-6, 10 prep)', prep: 10,
    cols: [['1AC', 'A'], ['1NC', 'N'], ['2AC', 'A'], ['Block', 'N', ['2NC', '1NR']], ['1AR', 'A'], ['2NR', 'N'], ['2AR', 'A']],
    speeches: [['1AC', 9], ['CX of 1AC', 3, 'cx'], ['1NC', 9], ['CX of 1NC', 3, 'cx'], ['2AC', 9], ['CX of 2AC', 3, 'cx'], ['2NC', 9], ['CX of 2NC', 3, 'cx'], ['1NR', 6], ['1AR', 6], ['2NR', 6], ['2AR', 6]],
  },
  ld: {
    name: 'Lincoln-Douglas (6-3-7-3-4-6-3, 4 prep)', prep: 4,
    cols: [['AC', 'A'], ['NC', 'N'], ['1AR', 'A'], ['NR', 'N'], ['2AR', 'A']],
    speeches: [['AC', 6], ['CX of AC', 3, 'cx'], ['NC', 7], ['CX of NC', 3, 'cx'], ['1AR', 4], ['NR', 6], ['2AR', 3]],
  },
  pf: {
    name: 'Public Forum (4-4-3-4-4-3-3-3-3-2-2, 3 prep)', prep: 3, sides: ['Pro', 'Con'],
    cols: [['Pro Case', 'A'], ['Con Case', 'N'], ['Pro Reb', 'A'], ['Con Reb', 'N'], ['Pro Summ', 'A'], ['Con Summ', 'N'], ['Pro FF', 'A'], ['Con FF', 'N']],
    speeches: [['Pro Case', 4], ['Con Case', 4], ['Crossfire', 3, 'cx'], ['Pro Reb', 4], ['Con Reb', 4], ['Crossfire 2', 3, 'cx'], ['Pro Summ', 3], ['Con Summ', 3], ['Grand CX', 3, 'cx'], ['Pro FF', 2], ['Con FF', 2]],
  },
  parli: {
    name: 'Parliamentary · NPDA (7-8-8-8-4-5)', prep: 0, sides: ['Gov', 'Opp'],
    cols: [['PMC', 'A'], ['LOC', 'N'], ['MG', 'A'], ['MO', 'N'], ['LOR', 'N'], ['PMR', 'A']],
    speeches: [['PMC', 7], ['LOC', 8], ['MG', 8], ['MO', 8], ['LOR', 4], ['PMR', 5]],
  },
  ms: {
    name: 'Policy · middle school (5-2-3, 5 prep)', prep: 5,
    cols: [['1AC', 'A'], ['1NC', 'N'], ['2AC', 'A'], ['Block', 'N', ['2NC', '1NR']], ['1AR', 'A'], ['2NR', 'N'], ['2AR', 'A']],
    speeches: [['1AC', 5], ['CX of 1AC', 2, 'cx'], ['1NC', 5], ['CX of 1NC', 2, 'cx'], ['2AC', 5], ['CX of 2AC', 2, 'cx'], ['2NC', 5], ['CX of 2NC', 2, 'cx'], ['1NR', 3], ['1AR', 3], ['2NR', 3], ['2AR', 3]],
  },
};
const sideNames = f => fmt(f).sides || ['Aff', 'Neg'];
const POLICY = ['hs', 'college', 'ms'];
// The column a speech is flowed in (the 2NC and 1NR share the Block column).
const colOf = (F, name) => F.cols.findIndex(c => c[0] === name || (c[2] || []).includes(name));
// Rounds saved before the Block column had separate 2NC and 1NR columns: merge them.
function migrateBlock(f) {
  if (f.layout === 2 || !POLICY.includes(f.format)) return;
  const to = [0, 1, 2, 3, 3, 4, 5, 6];
  for (const sh of f.sheets) {
    for (const m of ['cells', 'marks', 'star', 'ext', 'head']) {
      if (!sh[m]) continue;
      const out = {};
      for (const [k, v] of Object.entries(sh[m])) {
        const [r, c] = k.split(':').map(Number), k2 = r + ':' + (to[c] ?? c);
        out[k2] = m === 'cells' && out[k2] ? out[k2] + '\n' + v : v;
      }
      sh[m] = out;
    }
    if (sh.widths) { const w = {}; for (const [c, v] of Object.entries(sh.widths)) if (+c !== 4) w[to[c] ?? c] = v; sh.widths = w; }
  }
  f.layout = 2;
}
const SHEET_KINDS = [['Advantage', 'A'], ['T', 'N'], ['DA', 'N'], ['CP', 'N'], ['K', 'N'], ['Theory', 'N'], ['Off-case', 'N']];
const MOD = navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl+';
const ALT = navigator.platform.startsWith('Mac') ? '⌥' : 'Alt+';

/* ---------- macros: your own shortcuts for things you write often ---------- */
// Type a macro's shortcut and a space (or Enter/Tab) and it turns into its text. ⌥/Alt+1–9 drops in the first nine.
const DEFAULT_MACROS = [
  { ab: 'pdb', text: 'Perm do both' }, { ab: 'pdcp', text: 'Perm do the CP' }, { ab: 'nl', text: 'No link' }, { ab: 'nu', text: 'Non-unique' },
  { ab: 'lt', text: 'Link turn' }, { ab: 'it', text: 'Impact turn' }, { ab: 'sd', text: 'Solvency deficit' }, { ab: 'ow', text: 'Outweighs' }, { ab: 'ca', text: 'Cross-apply' },
];
const macros = () => Array.isArray(S.settings.flowMacros) ? S.settings.flowMacros : DEFAULT_MACROS;
const macroFor = w => { w = String(w || '').toLowerCase(); return w ? macros().find(m => m.ab && m.ab.toLowerCase() === w && m.text) : null; };
// ⌥/Alt+1–9 (by key position, since ⌥1 types ¡ on a Mac). undefined: not a macro key; null: a key with no macro yet.
const macroKey = e => e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code || '') ? (macros()[+e.code.slice(5) - 1] || null) : undefined;
// In a box being edited: if the word just before the caret is a shortcut, swap it for the macro's text.
function expandInBox(el, after) {
  const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return false;
  const r = sel.getRangeAt(0), node = r.startContainer; if (node.nodeType !== 3 || !el.contains(node)) return false;
  const before = node.textContent.slice(0, r.startOffset), m = before.match(/(^|\s)(\S+)$/), mac = m && macroFor(m[2]);
  if (!mac) return false;
  const w = document.createRange(); w.setStart(node, r.startOffset - m[2].length); w.setEnd(node, r.startOffset);
  sel.removeAllRanges(); sel.addRange(w);
  document.execCommand('insertText', false, mac.text + (after || ''));
  return true;
}
// Everything about using the flow, in one page (it used to run along the bottom of the flow).
function openFlowHelp() {
  const k = t => `<kbd>${t}</kbd>`;
  const sec = (title, rows) => `<h3 class="fhh">${title}</h3><dl class="fhelp">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
  openDrawer(`<div class="lbl">Flow</div><h2>How to flow</h2>
    ${sec('Writing', [
      [`Just type`, 'Writes in the selected box.'],
      [k('Enter'), 'Saves the box and goes to the next line.'],
      [k('⇧Enter'), 'A new line inside the same box.'],
      [k('Tab') + ' / ' + k('⇧Tab'), 'Next speech / the speech before.'],
      [k('Esc'), 'Stops writing and undoes what you typed in that box.'],
      [k('Enter') + ' or ' + k('F2'), 'Edits the selected box.'],
      [k('Delete'), 'Clears the selected boxes.'],
    ])}
    ${sec('Answering arguments', [
      [fkey('group'), 'Several responses to one argument: type one, press this, type the next. Or select boxes already written and press it. They are bracketed together and, with Number on, lettered 1a, 1b, 1c. Enter never groups.'],
      [k(MOD + 'Enter'), 'Adds an empty line below.'],
      [k(MOD + '⇧Enter'), 'Adds an empty line above.'],
      [k(MOD + '⇧Delete'), 'Deletes the line.'],
      ['Number', 'In the toolbar: numbers each argument 1, 2, 3.'],
    ])}
    ${sec('Macros', [
      ['A shortcut + ' + k('space'), 'Turns into its text: pdb becomes Perm do both.'],
      [k(ALT + '1') + ' to ' + k(ALT + '9'), 'Puts in one of your first nine macros.'],
      ['Macros', 'In the toolbar: add, change or remove your own.'],
    ])}
    ${sec('Moving and selecting', [
      ['Arrows', 'Move. ' + k('⇧') + ' + arrows selects several boxes; ' + k(MOD) + ' + arrows jumps to the end of what’s written.'],
      [k('Home') + ' / ' + k('End'), 'First / last speech.'],
      [k('PgUp') + ' / ' + k('PgDn'), 'Up or down a screen.'],
      [k(MOD + 'A'), 'Selects the whole sheet.'],
      ['Drag', 'Selects boxes. Drag a selection’s edge to move it.'],
      [k(MOD + 'Z') + ' / ' + k(MOD + '⇧Z'), 'Undo / redo.'],
    ])}
    ${sec('Marking arguments', [
      [k(fkey('ext')), 'Extend: copies the argument into the team’s next speech.'],
      [k(fkey('star')), 'Star it.'],
      [k(fkey('down5')) + ' / ' + k(fkey('up5')), 'Move 5 boxes down or up.'],
      [k(fkey('space5')), 'Add 5 empty lines below.'],
      [k(fkey('newsheet')), 'Add a sheet (pick the kind, then Enter).'],
      [k(fkey('drop')), 'Mark it dropped (press again to undo).'],
      ['Dropped list', 'An argument counts as dropped when the other team’s next speech is over and nothing sits beside it (in the 1AC, only impacts). The list beside the flow shows them; use Dropped or Answered there to override. » folds the list away.'],
    ])}
    ${sec('Speech docs', [
      [k(fkey('speech')), 'Sends the selected boxes to your CardMirror speech doc: the sheet name as the heading and the boxes as analytics under it.'],
      [k(MOD + '⇧V'), 'Flows what you copied in Verbatim or CardMirror (tags and analytics).'],
      [k(MOD + 'C') + ' / ' + k(MOD + 'V'), 'Copy and paste, also to and from Google Sheets or Excel.'],
    ])}
    ${sec('Sheets and timer', [
      ['+ Advantage, + DA …', 'Under the flow: adds a sheet. Double-click a sheet’s tab to rename, move or delete it.'],
      ['Speech buttons', 'Above the flow: pick the speech, then Start. Aff / Neg run each side’s prep time.'],
      ['Columns', 'Drag a column’s edge to size it; double-click the edge to reset it.'],
    ])}`, 'flowhelp');
}
function openMacros() {
  const list = macros().map(m => ({ ...m }));
  const paint = () => {
    $('#macList').innerHTML = list.map((m, i) => `<div class="macrow" data-mi="${i}">
      <span class="mackey" title="${i < 9 ? `Press ${ALT}${i + 1} on the flow to put this in` : 'Only the first nine get a key'}">${i < 9 ? ALT + (i + 1) : ''}</span>
      <input class="macab" data-mf="ab" value="${esc(m.ab || '')}" placeholder="pdb" aria-label="Shortcut" spellcheck="false" maxlength="20">
      <input class="mactext" data-mf="text" value="${esc(m.text || '')}" placeholder="Perm do both" aria-label="Text it writes">
      <button class="iconbtn sm" data-mdel="${i}" aria-label="Delete this macro" title="Delete">×</button></div>`).join('')
      || '<p class="note">No macros. Add one below.</p>';
  };
  const store = () => { S.settings.flowMacros = list.map(m => ({ ab: String(m.ab || '').trim().replace(/\s+/g, ''), text: String(m.text || '').trim() })); save(); };
  openDrawer(`<div class="lbl">Flow</div><h2>Macros</h2>
    <p class="note">Shortcuts for things you write often. On the flow, type a shortcut and press space and it turns into its text. Or press <b>${ALT}1</b> to <b>${ALT}9</b> to put in one of the first nine, in this order.</p>
    <div class="machead"><span></span><span class="lbl">Shortcut</span><span class="lbl">Writes</span><span></span></div>
    <div id="macList" class="maclist"></div>
    <div class="actions"><button class="btn solid" data-madd>+ Add macro</button><button class="btn" data-mreset>Back to the starting set</button></div>`, 'macros');
  paint();
  drawer.oninput = e => { const row = e.target.closest('[data-mi]'); if (!row || !e.target.dataset.mf) return; list[+row.dataset.mi][e.target.dataset.mf] = e.target.value; store(); };
  drawer.onclick = e => {
    const t = e.target;
    if (t.closest('[data-madd]')) { list.push({ ab: '', text: '' }); paint(); store(); const r = $$('#macList .macab'); r[r.length - 1].focus(); }
    else if (t.closest('[data-mdel]')) { list.splice(+t.closest('[data-mdel]').dataset.mdel, 1); paint(); store(); }
    else if (t.closest('[data-mreset]')) { list.splice(0, list.length, ...DEFAULT_MACROS.map(m => ({ ...m }))); S.settings.flowMacros = null; save(); paint(); }
  };
}

VIEWS.push('flow');
RENDERERS.flow = renderFlow;
Object.assign(ICONS, {
  flow: '<rect x="3" y="4" width="18" height="16"/><path d="M9 4v16M15 4v16M5 8h2M11 11h2M17 14h2"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  drop: '<path d="M5 5l14 14M19 5L5 19"/>',
  okk: '<path d="M4.5 12.5l5 5 10-11"/>',
  ext: '<path d="M4 12h15M14 7l5 5-5 5"/>',
  eraser: '<path d="M8 20h12M5.5 15.5l9-9 4 4-9 9H7z"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  rowup: '<path d="M4 15h16M4 20h16M12 3v8M8 7l4-4 4 4"/>',
  rowdown: '<path d="M4 4h16M4 9h16M12 13v8M8 17l4 4 4-4"/>',
  rowdel: '<path d="M4 12h16M9 7l6 10M15 7L9 17"/>',
});

const fmt = f => FLOW_FORMATS[f.format] || FLOW_FORMATS.hs;
// Case sheets are gone: drop empty ones, rename ones with writing to an advantage.
function migrateCase(f) {
  if (!f.sheets || !f.sheets.some(s => s.name === 'Case')) return;
  const empty = s => !Object.values(s.cells || {}).some(t => String(t).trim());
  for (const s of [...f.sheets]) {
    if (s.name !== 'Case') continue;
    if (empty(s) && f.sheets.length > 1) { f.sheets.splice(f.sheets.indexOf(s), 1); continue; }
    let n = 'Advantage 1', k = 2; while (f.sheets.some(x => x.name === n)) n = 'Advantage ' + k++;
    s.name = n;
  }
}
const flows = () => { const a = (S.flows = S.flows || []); a.forEach(f => { migrateBlock(f); migrateCase(f); }); return a; };
const curFlow = () => flows().find(f => f.id === ui.flowId) || flows()[0] || null;
const curSheet = f => { const sh = f && (f.sheets.find(s => s.id === ui.sheetId) || f.sheets[0]); return sh && normSheet(sh); };
const visCols = (f, sh) => fmt(f).cols.map((c, i) => i).filter(i => !(sh.start === 'N' && i === 0));
const cellKey = (r, c) => r + ':' + c;
const cellText = (sh, r, c) => (sh.cells[cellKey(r, c)] || '');
const MAPS = ['cells', 'marks', 'star', 'ext', 'head', 'ans']; // ans: this box answers a box in the speech to its left, (value - 1) lines up

function newSheet(name, start) { const f = typeof curFlow === 'function' && curFlow(); return { id: uid(), name, start, rows: 30, cells: {}, marks: {}, star: {}, ext: {}, widths: {}, ...(f && f.share && f.split && typeof shareName === 'function' ? { by: shareName() } : {}) }; }
function normSheet(sh) {
  for (const m of MAPS) sh[m] = sh[m] || {};
  sh.widths = sh.widths || {};
  for (const [k, v] of Object.entries(sh.marks)) if (v === 'ext') { sh.ext[k] = 1; delete sh.marks[k]; } // older saves kept "extended" here
  return sh;
}
function flowTitle(f) {
  const bits = [f.tournament, f.round && (/^\d+$/.test(f.round) ? 'R' + f.round : f.round), f.opp && 'vs ' + f.opp].filter(Boolean);
  return (bits.join(' ') || 'Untitled round') + (f.side ? ` (${sideNames(f)[f.side === 'A' ? 0 : 1]})` : '') + (f.share && f.owner ? ` · ${f.owner}` : '');
}

/* ---------- dropped arguments ---------- */
// A speech is over once the timer has moved past it, or once a later speech has
// something written in it. Until then nothing it hasn't answered counts as dropped.
function givenCols(f) {
  const F = fmt(f), given = new Set(), has = new Set();
  for (const sh of f.sheets) for (const k of Object.keys(sh.cells)) if (sh.cells[k].trim()) has.add(+k.split(':')[1]);
  const last = Math.max(-1, ...has);
  F.cols.forEach(([name, , also], c) => {
    const si = Math.max(...[name, ...(also || [])].map(n => F.speeches.findIndex(s => s[0] === n)));
    if ((si > -1 && si < (f.cur || 0)) || c < last) given.add(c);
  });
  return given;
}
// The opposing speeches that answer column c: the next run of columns from the other side
// (the 2NC and 1NR together answer the 2AC).
function answerCols(f, c) {
  const cols = fmt(f).cols, side = cols[c][1], out = [];
  let i = c + 1;
  while (i < cols.length && cols[i][1] === side) i++;
  while (i < cols.length && cols[i][1] !== side) out.push(i++);
  return out;
}
// In the first speech only an impact nobody answered counts as dropped. It's an impact if it says so (or names one:
// war, extinction, death…) or sits under an "Impact" or "Harms" header box. Dropped (⌘D) still marks anything.
const IMPACT = /\b(impacts?|harms?|mpx|extinction|existential|war(s|fare)?|nuclear|nukes?|deaths?|die[sd]?|dying|kill(s|ed|ing)?|famine|starvation|pandemics?|genocide|violence|suffering|poverty|recession|depression|collapse|catastroph\w*|cris[ie]s|disasters?|loss(es)?)\b/i;
function isImpact(sh, r, c) {
  if (IMPACT.test(cellText(sh, r, c))) return true;
  for (let x = r - 1; x >= 0; x--) if (sh.head[cellKey(x, c)]) return IMPACT.test(cellText(sh, x, c));
  return false;
}
function sheetDrops(f, sh, given = givenCols(f)) {
  normSheet(sh);
  const vis = visCols(f, sh), res = {}, maxR = sheetRows(sh);
  for (const c of vis) {
    const ans = answerCols(f, c).filter(x => vis.includes(x));
    for (let r = 0; r < maxR; r++) {
      const k = cellKey(r, c), mark = sh.marks[k];
      if (!cellText(sh, r, c).trim() || sh.head[k]) continue; // a header box isn’t an argument
      if (mark === 'drop') { res[k] = 'drop'; continue; }
      if (mark === 'ok' || !ans.length || !ans.some(a => given.has(a)) || (c === 0 && !isImpact(sh, r, c))) continue;
      // this argument's rows: down to the next row that starts something new in this column or an earlier one
      let end = r + 1;
      while (end < maxR && !vis.filter(x => x <= c).some(x => cellText(sh, end, x).trim())) end++;
      let answered = false;
      for (let rr = r; rr < end && !answered; rr++) answered = ans.some(a => cellText(sh, rr, a).trim());
      if (!answered) res[k] = 'drop';
    }
  }
  return res;
}
// The little strip on each sheet's tab: a tick per speech (filled once something is written there) and how many arguments are dropped.
function sheetStrip(f, s) {
  normSheet(s);
  const cols = visCols(f, s), has = new Set(Object.keys(s.cells).filter(k => s.cells[k].trim()).map(k => +k.split(':')[1]));
  const drops = Object.keys(sheetDrops(f, s, ui._given || givenCols(f))).length, F = fmt(f);
  return `<span class="sfill" aria-hidden="true">${cols.map(c => `<i class="${has.has(c) ? 'on' : ''} ${F.cols[c][1] === 'A' ? 'a' : 'n'}" title="${esc(F.cols[c][0])}"></i>`).join('')}</span>${drops ? `<span class="sdrop" title="${drops} dropped" aria-label="${drops} dropped">${drops}</span>` : ''}`;
}
function sheetRows(sh) {
  let max = 0; for (const k of Object.keys(sh.cells)) if (sh.cells[k]) max = Math.max(max, +k.split(':')[0] + 1);
  return Math.max(sh.rows || 30, max + 1);
}

/* ---------- render ---------- */
// Selection lives in "visual" coordinates: row r, and vc = index into visCols().
// (ar, ac) is the active cell, (br, bc) the other corner of the selected block.
const fsel = () => (ui.fsel = ui.fsel || { ar: 0, ac: 0, br: 0, bc: 0 });
const fRange = () => { const s = fsel(); return { r0: Math.min(s.ar, s.br), r1: Math.max(s.ar, s.br), c0: Math.min(s.ac, s.bc), c1: Math.max(s.ac, s.bc) }; };

function renderFlow() {
  const el = $('#v-flow'), f = curFlow();
  applyFlowLook();
  if (ui.fedit) commitEdit(true);
  if (f) ui.flowId = f.id;
  const hadFocus = el.contains(document.activeElement) && document.activeElement.id === 'gridScroll';
  if (!f) {
    el.innerHTML = `<header class="vh"><div><div class="lbl">Flow rounds with speech and prep timers, alone or with your partner</div><h1>Flow</h1></div></header>
      <div class="emptyx"><span class="emptyic">${ic('flow')}</span><b>Flow your first round.</b><span>Every speech gets a column; Podium times speeches and prep and catches dropped arguments.</span>
      <div class="actions"><button class="btn solid" data-fa="new">${ic('plus')} New round</button><button class="btn" data-fa="share">${ic('users')} Join a partner’s flow</button><button class="btn" data-fa="upload">Flow a doc</button><button class="btn" data-fa="importxl">Import Excel flows</button><button class="btn" data-fa="fsettings">${ic('settings')} Flow settings</button></div></div>`;
    return;
  }
  const F = fmt(f), sh = curSheet(f);
  setTimeout(() => typeof paintShare === 'function' && paintShare());
  if (ui.fselSheet !== sh.id) { ui.fsel = { ar: 0, ac: 0, br: 0, bc: 0 }; ui.fselSheet = sh.id; }
  el.innerHTML = `
    <div class="fbartop"><div class="ftop">
      <label class="sr" for="flowSel">Round</label>
      <select id="flowSel" title="${esc(F.name)}">${flows().map(x => `<option value="${x.id}" ${x.id === f.id ? 'selected' : ''}>${esc(flowTitle(x))}</option>`).join('')}</select>
      <button class="btn" data-fa="new" title="Start a new round" aria-label="New round">${ic('plus')}<span class="nw"> Round</span></button>
      <span class="grow"></span>
      <button class="btn ${f.share ? 'on' : ''}" data-fa="share" title="Flow with your partner using a share code">${ic('users')}<span class="pw"> Share</span><span class="shstat"></span></button>
      <button class="btn" data-fa="dropbox" title="Save this round to your Flows folder (Documents › Podium › Flows, or the folder you chose)">${ic('cloud')}<span class="pw"> Save</span></button>
      <details class="fmenu"><summary class="btn" title="Round details, Flow a doc, download, manage and settings">More ▾</summary>
        <div class="fmenul" role="menu">
          <button role="menuitem" data-fa="details">Round details…</button>
          <button role="menuitem" data-fa="print">Print or save as PDF…</button>
          <button role="menuitem" data-fa="summary">Round summary…</button>
          <button role="menuitem" data-fa="sample">Open a sample round</button>
          <button role="menuitem" data-fa="beside">Show another sheet beside this one…</button>
          <button role="menuitem" data-fa="upload" title="Flow a speech doc (.docx): tags and analytics go into a column">Flow a doc…</button>
          <button role="menuitem" data-fa="importxl" title="Bring in old rounds you flowed in Excel: one file per round, each tab a sheet">Import Excel flows…</button>
          <button role="menuitem" data-fa="xlsx">Download .xlsx</button>
          <button role="menuitem" data-fa="savefolder">Where flows save…</button>
          <button role="menuitem" data-fa="manage" title="Delete rounds and tournaments">Manage rounds…</button>
          <button role="menuitem" data-fa="live" title="Judges and spectators watch this flow live in a browser, no app needed">Live link…</button>
          <button role="menuitem" data-fa="clearflow" title="Empty every box in this round, keeping its sheets">Clear flow…</button>
          <hr>
          <button role="menuitem" data-fa="fsettings">${ic('settings')} Flow settings…</button>
        </div></details>
    </div>
    <div class="speechbar spshut" role="group" aria-label="Speech timer">
      <div class="spchips" role="list">${F.speeches.map(([n, m, k], i) => `<button class="spc ${k || ''} ${i === (f.cur || 0) ? 'on' : i < (f.cur || 0) ? 'done' : ''}" data-sp="${i}" role="listitem" aria-current="${i === (f.cur || 0) ? 'step' : 'false'}" title="${esc(n)} · ${m} min${i === (f.cur || 0) ? ' · click to jump to another speech' : ''}">${k === 'cx' && n.startsWith('CX of ') ? 'CX' : esc(n)}</button>`).join('')}<button class="spc end ${(f.cur || 0) >= F.speeches.length ? 'on' : ''}" data-sp="${F.speeches.length}" role="listitem" title="After the last speech: shows what the last rebuttal dropped">Round over</button></div>
      <div class="ftimer">
        <div class="fclock" id="fClock" aria-live="off">${mmss(ftLeft(f))}</div>
        <div class="flbl" id="fClockLbl">${esc(ftLabel(f))}</div>
        <button class="btn solid" data-fa="go" id="fGo">${ui.ft && ui.ft.running ? 'Pause' : 'Start'}</button>
        <button class="btn" data-fa="reset">Reset</button>
        <button class="btn" data-fa="next" title="Next speech">Next ›</button>
        <span class="fsep"></span>
        ${F.prep ? `<button class="btn prep ${ui.ft && ui.ft.kind === 'A' ? 'on' : ''}" data-fa="prepA" title="${sideNames(f)[0]} prep time (double-click to correct it)">${sideNames(f)[0]}<span class="pw"> prep</span> <b id="prepA">${mmss((f.prep || {}).A ?? F.prep * 60)}</b></button>
        <button class="btn prep ${ui.ft && ui.ft.kind === 'N' ? 'on' : ''}" data-fa="prepN" title="${sideNames(f)[1]} prep time (double-click to correct it)">${sideNames(f)[1]}<span class="pw"> prep</span> <b id="prepN">${mmss((f.prep || {}).N ?? F.prep * 60)}</b></button>` : ''}
        <span class="grow"></span>
        <button class="btn" data-focus title="A full-screen timer you can read from across the room">⛶<span class="pw"> Focus</span></button>
        <button class="btn" data-fa="popout" title="Open the timer in its own small window that stays on top">${ic('ext')}<span class="pw"> Pop out timer</span></button>
      </div>
      <div class="sr" id="fAnnounce" aria-live="assertive"></div>
    </div></div>
    ${(() => { const sp = F.speeches[f.cur || 0]; if (!S.settings.flowCx || !sp || sp[2] !== 'cx') return ''; f.cx = f.cx || {};
      return `<div class="cxnotes"><label class="lbl" for="cxBox">${esc(sp[0])}: questions and answers</label><textarea id="cxBox" data-cx="${esc(sp[0])}" rows="3" placeholder="Q: Why does the plan solve? A: …">${esc(f.cx[sp[0]] || '')}</textarea></div>`; })()}
    <div class="fhead"><div class="sheettabs" role="tablist" aria-label="Sheets">
      ${(() => { ui._given = givenCols(f); return ''; })()}${f.sheets.map(s => `<${s.id === sh.id ? 'span' : 'button'} role="tab" draggable="true" class="stab ${s.id === sh.id ? 'on' : ''}" aria-selected="${s.id === sh.id}" data-sheet="${s.id}" title="${s.id === sh.id ? 'Type to rename this sheet' : 'Drag to move. Double-click for sheet options'}">${s.id === sh.id ? `<input class="stabname" data-shname value="${esc(s.name)}" size="${Math.max(4, s.name.length)}" aria-label="Sheet name" spellcheck="false" autocomplete="off">` : esc(s.name)}${sheetStrip(f, s)}${f.share && f.split && s.by ? `<span class="sby" title="Flowed by ${esc(s.by)}">${esc(s.by.slice(0, 12))}</span>` : ''}<span class="sside ${s.start === 'A' ? 'aff' : 'neg'}">${s.start === 'A' ? 'aff' : 'neg'}</span>${f.sheets.length > 1 ? `<span class="sdel" data-delsheet="${s.id}" role="button" aria-label="Delete the ${esc(s.name)} sheet" title="Delete this sheet">×</span>` : ''}</${s.id === sh.id ? 'span' : 'button'}>`).join('')}
      <button class="stab stabadd" data-quicksheet title="New sheet: one click, then type its name. Or double-click the empty space here, or right-click a tab" aria-label="New sheet">+</button>
      <details class="fmenu addmenu"><summary class="link" title="Add a sheet, or change this one">+ Sheet ▾</summary>
        <div class="fmenul" role="menu"><div class="fmsep lbl" style="border-top:0;margin-top:0">This sheet: ${esc(sh.name)}</div><button role="menuitem" data-fa="sheetmenu">Rename, side, split and more…</button><button role="menuitem" data-fa="savesheet">Save as a saved sheet</button><button role="menuitem" data-fa="delsheet">Delete this sheet</button><div class="fmsep lbl">Add a sheet</div>${SHEET_KINDS.map(([n, st]) => `<button role="menuitem" data-addsheet="${esc(n)}" data-start="${st}">${esc(n)}<span class="fmside">${st === 'A' ? 'aff' : 'neg'}</span></button>`).join('')}${(S.flowSaved || []).length ? `<div class="fmsep lbl">Saved sheets</div>` + S.flowSaved.map(x => `<button role="menuitem" data-addsaved="${x.id}">${esc(x.name)}<span class="fmside">saved</span></button>`).join('') : ''}</div></details>
    </div>
    <div class="ftools" role="toolbar" aria-label="Flow tools">
      <button class="tb" data-ft="undo" title="Undo (${MOD}Z)" aria-label="Undo">${ic('undo')}</button>
      <button class="tb" data-ft="redo" title="Redo (${MOD}⇧Z)" aria-label="Redo">${ic('redo')}</button>
      <span class="tsep"></span>
      <button class="tb star" data-ft="star" aria-label="Star" title="Star — your key arguments (${MOD}⇧8)">${ic('star')}</button>
      <button class="tb drop" data-ft="drop" aria-label="Dropped" title="Mark dropped (${MOD}D)">${ic('drop')}</button>
      <button class="tb ok" data-ft="ok" aria-label="Answered" title="Mark answered — not dropped">${ic('okk')}</button>
      <button class="tb ext" data-ft="ext" aria-label="Extend" title="Mark extended (${MOD}E)">${ic('ext')}</button>
      <button class="tb" data-ft="clearmarks" aria-label="Clear marks" title="Clear star, dropped and extended marks">${ic('eraser')}</button>
      <button class="tb ${S.settings.flowNumber ? 'on' : ''}" data-ft="number" aria-label="Number arguments" aria-pressed="${!!S.settings.flowNumber}" title="Number each argument 1, 2, 3 and letter responses to the same argument 1a, 1b"><span class="tbnum" aria-hidden="true">1a</span></button>
      <button class="tb" data-ft="macros" aria-label="Macros" title="Your shortcuts: type one and press space, or ${ALT}1–9"><span class="tbnum" aria-hidden="true">${ALT.replace('+', '')}1</span></button>
      <button class="tb" data-ft="help" aria-label="How to flow" title="How to flow: every key and trick"><span class="tbnum" aria-hidden="true">?</span></button>
      <span class="tsep"></span>
      <button class="tb" data-ft="rowabove" title="Insert a line above (${MOD}⇧Enter)" aria-label="Insert line above">${ic('rowup')}</button>
      <button class="tb" data-ft="rowbelow" title="Insert a line below" aria-label="Insert line below">${ic('rowdown')}</button>
      <button class="tb" data-ft="rowdel" title="Delete selected lines (${MOD}⇧Delete)" aria-label="Delete lines">${ic('rowdel')}</button>
      <button class="tb" data-ft="resetsize" aria-label="Reset column sizes" title="Put every column of this sheet back to its original width"><span class="tbnum" aria-hidden="true">↔</span><span>Reset size</span></button>
      <span class="tsep"></span>
      <button class="tb" data-fa="upload" title="Flow a speech doc (.docx): each position gets its own sheet. You can also drag the file onto the flow">${ic('flow')}<span>Flow a doc</span></button>
      <span class="fref" id="fRef" title="Arguments in this speech: boxes with something written in them"></span>
    </div></div>
    <div class="flowwrap ${S.settings.flowPanel === false ? 'nopanel' : ''}" style="--ffs:${S.settings.flowFs || 13}px">
      <div class="gridscroll" id="gridScroll" tabindex="0" aria-label="${esc(sh.name)} flow. Arrow keys move, type to write, Enter to edit.">${gridHtml(f, sh)}</div>
      ${besideHtml()}
      <aside class="droppanel ${S.settings.flowPanelMin ? 'min' : ''}" id="dropPanel" aria-label="Dropped and starred arguments">${dropPanelHtml(f)}</aside>
    </div>`;
  paintSel(false);
  if (hadFocus) $('#gridScroll').focus({ preventScroll: true });
}

// Several responses to one argument (⌘/Ctrl+Enter or Answer this argument) sitting on lines in a row get a
// bracket down their left edge. Only linked boxes group: writing line after line never does.
function cellGroups(f, sh) {
  const vis = visCols(f, sh), rows = sheetRows(sh), out = {};
  for (const c of vis) {
    let run = [], src = null;
    for (let r = 0; r <= rows; r++) {
      const v = r < rows && cellText(sh, r, c).trim() && sh.ans && sh.ans[cellKey(r, c)], s = v ? r - ansUp(v) : null;
      if (s !== src) { if (run.length > 1) run.forEach((x, i) => { out[cellKey(x, c)] = { n: i + 1, pos: i === 0 ? 'top' : i === run.length - 1 ? 'end' : 'mid' }; }); run = []; src = s; }
      if (s !== null) run.push(r);
    }
  }
  return out;
}
// Number arguments (Flow settings or the 1a button): in each column, every argument gets 1, 2, 3 in order.
// Several responses to one argument share its number, lettered 1a, 1b, 1c. Bold header boxes aren't counted.
function cellNumbers(f, sh, groups) {
  if (!S.settings.flowNumber) return {};
  const vis = visCols(f, sh), rows = sheetRows(sh), out = {};
  for (const c of vis) {
    let n = 0;
    for (let r = 0; r < rows; r++) {
      const k = cellKey(r, c);
      if (!cellText(sh, r, c).trim() || sh.head[k]) continue;
      const g = groups[k];
      if (!g || g.pos === 'top') n++;
      out[k] = g ? n + String.fromCharCode(96 + Math.min(g.n, 26)) + '.' : n + '.';
    }
  }
  return out;
}
/* answers: a box can answer a box in the speech before it on its own line or higher up, so one argument (or each
   subpoint of it) can get several responses, numbered 1, 2, 3 */
const ansUp = v => Math.max(0, (+v || 1) - 1);
// the lines in column c that answer the argument on line sr
function ansReplies(sh, sr, c) { const out = []; if (!sh.ans) return out; for (let r = sr; r < sr + 120; r++) { const v = sh.ans[cellKey(r, c)]; if (v && r - ansUp(v) === sr) out.push(r); } return out; }
function cellBadges(sh, k, drops) {
  return (sh.star[k] ? '<b class="bstar" aria-label="starred">★</b>' : '') + (drops[k] ? '<b class="bdrop">Dropped</b>' : '') + (sh.ext[k] ? '<b class="bext">Extended →</b>' : '');
}
function gridHtml(f, sh) {
  const F = fmt(f), vis = visCols(f, sh), drops = sheetDrops(f, sh), rows = sheetRows(sh), groups = cellGroups(f, sh), nums = cellNumbers(f, sh, groups);
  const curName = (F.speeches[f.cur || 0] || [])[0];
  const fit = S.settings.flowColMode !== 'fixed', defW = S.settings.flowColW || 210, SN = sideNames(f);
  let h = `<table class="fgrid ${fit ? 'fit' : ''}" role="grid" aria-rowcount="${rows}"><colgroup><col class="rncol">${vis.map(c => `<col style="${sh.widths[c] ? `width:${sh.widths[c]}px` : fit ? '' : `width:${defW}px`}">`).join('')}</colgroup>
    <thead><tr><th class="corner" data-all title="Select all"></th>${vis.map((c, vc) => `<th scope="col" data-vc="${vc}" class="${F.cols[c][1] === 'A' ? 'aff' : 'neg'} ${colOf(F, curName) === c ? 'cur' : ''}" title="${esc(F.cols[c][0])} · ${F.cols[c][1] === 'A' ? SN[0] : SN[1]}"><span class="hn">${esc(colName(f, c))}</span><span class="rsz" data-rsz="${c}" title="Drag to resize"></span></th>`).join('')}</tr></thead><tbody>`;
  for (let r = 0; r < rows; r++) {
    h += `<tr><th class="rn" data-vr="${r}">${r + 1}</th>` + vis.map((c, vc) => {
      const k = cellKey(r, c), t = cellText(sh, r, c);
      const cls = ['fcell', F.cols[c][1] === 'A' ? 'aff' : 'neg', drops[k] ? 'drop' : '', sh.star[k] ? 'star' : '', sh.ext[k] ? 'ext' : '', sh.head[k] ? 'hd' : '', groups[k] ? 'grp g-' + groups[k].pos : '', nums[k] ? 'num' : ''].join(' ');
      return `<td class="${cls}" data-r="${r}" data-vc="${vc}" role="gridcell"><div class="bd">${cellBadges(sh, k, drops)}</div><div class="ct"${nums[k] ? ` data-num="${nums[k]}"` : ''}>${esc(t)}</div></td>`;
    }).join('') + '</tr>';
  }
  return h + `</tbody></table><div id="fsel" class="fsel" aria-hidden="true"><i class="fe t"></i><i class="fe r"></i><i class="fe b"></i><i class="fe l"></i></div><div id="fghost" class="fghost" hidden></div>`;
}

document.addEventListener('input', e => {
  const t = e.target; if (!t || t.id !== 'cxBox') return;
  const f = curFlow(); if (!f) return; f.cx = f.cx || {}; f.cx[t.dataset.cx] = t.value; clearTimeout(ui.cxT); ui.cxT = setTimeout(() => flowEdited(), 400);
});
/* ---------- block suggestions: word matching against your Files index (no AI) ---------- */
const BLK_STOP = new Set('a an and are as at be but by for from has have in is it its of on or that the their they this to was were will with not no can could would should than then there these those which who what when where why how our your you we i us them do does did done if so into out up down over under more most less very just only also any some all each other such own same about after before because while'.split(' '));
async function suggestBlocks() {
  const f = curFlow(), sh = curSheet(f), s = fsel(), vis = visCols(f, sh), c = vis[s.ac], text = cellText(sh, s.ar, c).trim();
  if (!text) return toast('Pick an argument with writing in it first');
  const words = [...new Set(text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length > 2 && !BLK_STOP.has(w)))].slice(0, 6);
  if (!words.length) return toast('Not enough words in that box to look for a block');
  // every word has to match a card, so start with the first few words and loosen until something matches
  const find = async q => { try { const r = await api('GET', './api/search?' + new URLSearchParams({ q, kind: 'cards' })); return (r && r.results) || []; } catch { return null; } };
  let cards = [], res = true;
  for (const n of [3, 2]) { if (words.length < n) continue; const r = await find(words.slice(0, n).join(' ')); if (r === null) { res = null; break; } if (r.length) { cards = r; break; } }
  if (res && !cards.length) for (const w of words.slice(0, 4)) { const r = await find(w); if (r) cards.push(...r); }
  if (res === null) return toast('Block suggestions use your Files, so they need the desktop app');
  if (!cards.length) return toast('No blocks in your Files match that argument. Add folders on the Files page.');
  const groups = new Map();
  for (const x of cards.filter(x => x.type === 'card')) { const key = x.file + '\u0000' + (x.block || x.hat || x.name); const g = groups.get(key) || { name: x.block || x.hat || x.name.replace(/\.docx$/i, ''), file: x.name, tags: [], score: 0 }; if (g.tags.length < 12 && x.tag) g.tags.push(x.tag); g.score += x.score; groups.set(key, g); }
  const list = [...groups.values()].sort((a, b) => b.score - a.score).slice(0, 8);
  ui.blk = { list, r: s.ar, vc: s.ac };
  openDrawer(`<div class="lbl">Blocks for</div><h2>${esc(text.split('\n')[0].slice(0, 80))}</h2>
    <p class="note">From your Files, matched on: ${esc(words.join(', '))}. Pick one to put its tags into the next speech, as answers to this argument.</p>
    <ul class="blklist">${list.map((g, i) => `<li><button class="btn blkpick" data-blk="${i}"><b>${esc(g.name)}</b><span class="note">${esc(g.file)} · ${g.tags.length} ${g.tags.length === 1 ? 'card' : 'cards'}</span></button></li>`).join('')}</ul>`, 'blocks');
  drawer.onclick = e => { const b = e.target.closest('[data-blk]'); if (b) insertBlock(ui.blk.list[+b.dataset.blk]); };
}
function insertBlock(g) {
  const f = curFlow(), sh = curSheet(f), vis = visCols(f, sh), { r, vc } = ui.blk || {};
  if (!g || vc == null || vc >= vis.length - 1) return toast('There’s no next speech to answer in');
  if (sheetLocked(f, sh)) return;
  const c = vis[vc + 1], lines = S.settings.flowHeads === false && g.tags.length ? g.tags : [g.name, ...g.tags];
  pushUndo(sh);
  lines.forEach((t, i) => {
    const row = r + i;
    if (i > 0 && vis.some(x => cellText(sh, row, x).trim())) insertRows(sh, row, 1);
    sh.cells[cellKey(row, c)] = t; if (i === 0 && S.settings.flowHeads !== false) sh.head[cellKey(row, c)] = 1; sh.ans[cellKey(row, c)] = i === 0 ? 1 : sh.ans[cellKey(row, c)];
  });
  if (!sh.ans[cellKey(r, c)]) sh.ans[cellKey(r, c)] = 1;
  flowEdited(); closeDrawer(); rerenderGrid(); select(r, vc + 1); toast(`Put in ${g.name} (${g.tags.length} ${g.tags.length === 1 ? 'card' : 'cards'})`);
}
/* ---------- a filled-in practice round, to see how flowing works ---------- */
function sampleRound() {
  const sheet = (name, start, rows) => { const sh = newSheet(name, start); rows.forEach((row, r) => row.forEach((t, c) => { if (t) sh.cells[cellKey(r, c)] = t; })); return sh; };
  const adv = sheet('Advantage 1: Water', 'A', [
    ['Inh: aquifers are being drained faster than they refill', 'No inh: states already cap pumping', 'Caps aren’t enforced: 40% of wells go unmetered', '', 'Extend unmetered wells: the 1NC never answered it', '', 'Unmetered wells = inh. Dropped'],
    ['Plan: federal metering of every high-capacity well', '', '', '', '', '', ''],
    ['Harms: crop loss in the Plains', 'Farmers adapt by switching crops', 'Adaptation takes a decade: too slow', 'Adaptation is already happening', 'Too slow: 10 years of losses first', 'They’ll adapt', 'Even if they adapt, a decade of losses outweighs'],
    ['Solvency: metering cut use 20% in pilot states', 'Pilots don’t scale', '', '', '', '', ''],
  ]);
  const da = sheet('Spending DA', 'N', [
    ['', 'Uniqueness: the budget deal holds now', 'Non-unique: deal already fell apart last week', 'Deal still on: vote is next month', 'Vote is uncertain either way', 'Deal holds', ''],
    ['', 'Link: new federal program = new spending fight', 'No link: metering costs are tiny', 'Any new program triggers the fight', '', '', 'No link outweighs: tiny costs'],
    ['', 'Impact: shutdown hurts the economy', 'Shutdowns are short', '', '', '', ''],
  ]);
  da.star[cellKey(1, 2)] = 1; adv.star[cellKey(0, 6)] = 1;
  const f = { id: uid(), created: Date.now(), format: 'hs', layout: 2, cur: 6, prep: {}, tournament: 'Sample', round: 'Practice', opp: 'Sample Team', judge: '', side: 'A', sheets: [adv, da] };
  flows().unshift(f); ui.flowId = f.id; ui.sheetId = adv.id; save(); go('flow'); renderFlow();
  toast('A sample round: click around, mark arguments and try the keys. Delete it from Manage when you’re done.', 9000);
}
/* ---------- another sheet (this round's or any other round's) beside the one you're flowing, read-only ---------- */
function besideHtml() {
  const b = ui.beside; if (!b) return '';
  const f = flows().find(x => x.id === b.flowId), sh = f && f.sheets.find(x => x.id === b.sheetId);
  if (!f || !sh) { ui.beside = null; return ''; }
  normSheet(sh);
  const F = fmt(f), cols = visCols(f, sh), rows = sheetRows(sh); let last = -1;
  for (let r = 0; r < rows; r++) if (cols.some(c => cellText(sh, r, c).trim())) last = r;
  let t = `<table class="bstable"><thead><tr>${cols.map(c => `<th class="${F.cols[c][1] === 'A' ? 'aff' : 'neg'}">${esc(colName(f, c))}</th>`).join('')}</tr></thead><tbody>`;
  for (let r = 0; r <= last; r++) t += '<tr>' + cols.map(c => `<td>${sh.star[cellKey(r, c)] ? '★ ' : ''}${esc(cellText(sh, r, c))}</td>`).join('') + '</tr>';
  t += '</tbody></table>';
  return `<aside class="besidepane" aria-label="Beside: ${esc(sh.name)}"><div class="bshead"><span class="lbl">${esc(f.id === ui.flowId ? sh.name : flowTitle(f) + ' · ' + sh.name)}</span><button class="link" data-fa="beside" title="Pick another sheet">Change</button><button class="link" data-bsclose title="Close" aria-label="Close">×</button></div>${last < 0 ? '<p class="note">Nothing on this sheet yet.</p>' : t}</aside>`;
}
function pickBeside() {
  const list = flows().slice(0, 30);
  openDrawer(`<div class="lbl">Flow</div><h2>Show beside this sheet</h2><p class="note">It stays beside the flow, read-only, so you can compare positions or rounds. Pick a sheet:</p>
    ${list.map(f => `<div class="lbl h">${esc(flowTitle(f))}</div><div class="actions">${f.sheets.map(sh => `<button class="btn" data-bs="${f.id}:${sh.id}">${esc(sh.name)}</button>`).join('')}</div>`).join('')}`, 'beside');
  drawer.onclick = e => { const b = e.target.closest('[data-bs]'); if (!b) return; const [flowId, sheetId] = b.dataset.bs.split(':'); ui.beside = { flowId, sheetId }; closeDrawer(); renderFlow(); };
}
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-bsclose]')) { ui.beside = null; renderFlow(); } });
/* ---------- double-click the prep clock to correct it; double-click a speech's header to rename it in this round ---------- */
function correctPrep(kind) {
  const f = curFlow(); if (!f) return;
  if (ui.ft && ui.ft.kind === kind) { if (ui.ft.running) ftPause(); f.prep = f.prep || {}; f.prep[kind] = Math.max(0, ui.ft.left); ui.ft = null; }
  const left = Math.max(0, Math.round((f.prep || {})[kind] ?? fmt(f).prep * 60)), name = sideNames(f)[kind === 'A' ? 0 : 1];
  openDrawer(`<div class="lbl">Prep time</div><h2>${esc(name)} prep left</h2>
    <form id="prepForm" class="pfform"><div class="row2"><label><span class="lbl">Minutes</span><input name="m" type="number" min="0" max="99" value="${Math.floor(left / 60)}"></label>
    <label><span class="lbl">Seconds</span><input name="s" type="number" min="0" max="59" value="${left % 60}"></label></div>
    <div class="actions"><button class="btn solid">Set</button></div></form>`, 'prep');
  const fm = $('#prepForm'); fm.m.focus(); fm.m.select();
  fm.onsubmit = e => { e.preventDefault(); f.prep = f.prep || {}; f.prep[kind] = Math.max(0, (+fm.m.value || 0) * 60 + Math.min(59, +fm.s.value || 0)); save(); closeDrawer(); renderFlow(); toast(`${name} prep set to ${mmss(f.prep[kind])}`); };
}
const colName = (f, c) => (f.colNames && f.colNames[c]) || fmt(f).cols[c][0];
function renameCol(vc) {
  const f = curFlow(), sh = curSheet(f), c = visCols(f, sh)[vc], F = fmt(f); if (c == null) return;
  openDrawer(`<div class="lbl">Speech column</div><h2>Rename ${esc(colName(f, c))}</h2>
    <form id="colForm" class="pfform"><label><span class="lbl">Name in this round (it was ${esc(F.cols[c][0])})</span><input name="n" value="${esc(colName(f, c))}" maxlength="24"></label>
    <div class="actions"><button class="btn solid">Rename</button>${f.colNames && f.colNames[c] ? '<button type="button" class="btn" id="colReset">Back to ' + esc(F.cols[c][0]) + '</button>' : ''}</div></form>`, 'colname');
  const fm = $('#colForm'); fm.n.focus(); fm.n.select();
  const set = v => { f.colNames = f.colNames || {}; if (v && v !== F.cols[c][0]) f.colNames[c] = v; else delete f.colNames[c]; if (!Object.keys(f.colNames).length) delete f.colNames; flowEdited(); closeDrawer(); rerenderGrid(); };
  fm.onsubmit = e => { e.preventDefault(); set(fm.n.value.trim()); };
  const rb = $('#colReset'); if (rb) rb.onclick = () => set('');
}
/* ---------- Round over: what was dropped, what you starred, and a ballot note for the RFDs page ---------- */
function roundLists(f) {
  const F = fmt(f), given = givenCols(f), byA = [], byN = [], stars = [];
  for (const sh of f.sheets) {
    normSheet(sh);
    const d = sheetDrops(f, sh, given), order = (a, b) => (+a.split(':')[1] - +b.split(':')[1]) || (+a.split(':')[0] - +b.split(':')[0]);
    Object.keys(d).sort(order).forEach(k => { const [r, c] = k.split(':').map(Number); (F.cols[c][1] === 'A' ? byN : byA).push({ sh, r, c, t: cellText(sh, r, c) }); });
    Object.keys(sh.star).filter(k => (sh.cells[k] || '').trim()).sort(order).forEach(k => { const [r, c] = k.split(':').map(Number); stars.push({ sh, r, c, t: cellText(sh, r, c) }); });
  }
  return { F, byA, byN, stars };
}
function openRoundSummary(f) {
  if (!f || ui.view !== 'flow') return;
  const { F, byA, byN, stars } = roundLists(f), SN2 = sideNames(f);
  const li = xs => xs.length ? `<ul class="rsum">${xs.map(x => `<li><span class="lbl">${esc(x.sh.name)} · ${esc(F.cols[x.c][0])}</span> ${esc(x.t.split('\n')[0].slice(0, 120))}</li>`).join('')}</ul>` : '<p class="note">None.</p>';
  openDrawer(`<div class="lbl">Round over</div><h2>${esc(flowTitle(f))}</h2>
    <div class="lbl h">Dropped by the ${esc(SN2[1].toLowerCase())} (${byN.length})</div>${li(byN)}
    <div class="lbl h">Dropped by the ${esc(SN2[0].toLowerCase())} (${byA.length})</div>${li(byA)}
    <div class="lbl h">★ Starred (${stars.length})</div>${li(stars)}
    ${Object.entries(f.cx || {}).filter(([, v]) => v.trim()).map(([k, v]) => `<div class="lbl h">${esc(k)}</div><p class="note" style="white-space:pre-wrap">${esc(v)}</p>`).join('')}
    <div class="actions"><button class="btn solid" id="rsRfd">${typeof rcFind === 'function' && rcFind(f) ? 'Open the round’s RFD' : 'Log the decision on RFDs…'}</button><button class="btn" id="rsPrint">Print or save as PDF</button></div>
    <p class="note">${typeof rcFind === 'function' && rcFind(f) ? 'This recap is saved on Team profile with the round, opponent, judge and your side. Add the result and what the judge said there, and download the flow, recap and RFD as one PDF.' : 'Log the decision writes the round, opponent and your side into a new RFD, so you only add the result and what the judge said.'}</p>`, 'roundsum');
  $('#rsRfd').addEventListener('click', () => {
    if (typeof rfdEdit !== 'function') return toast('The RFDs page isn’t loaded');
    const have = typeof rcFind === 'function' && rcFind(f);
    closeDrawer(); ru.tab = 'rounds'; go('rfds');
    if (have) return rfdEdit(have);
    const side = f.side === 'A' ? 'aff' : f.side === 'N' ? 'neg' : '';
    const ft = (f.tourn && typeof tourns === 'function' && (tourns().find(t => t.id === f.tourn) || {}).name) || f.tournament || '';
    rfdEdit(null, { tourn: ft, round: f.round ? (/^\d+$/.test(f.round) ? 'R' + f.round : f.round) : '', opp: f.opp || '', judge: f.judge || '', side });
  });
  $('#rsPrint').addEventListener('click', () => { closeDrawer(); printFlow(f); });
}

/* ---------- Print or save as PDF: every sheet on its own page ---------- */
// Each sheet as a table (and the cross-ex notes), for printing. The round recap PDF on the RFDs page uses it too.
function flowSheetsHTML(f) {
  const F = fmt(f), given = givenCols(f), SN2 = sideNames(f);
  const sheets = f.sheets.map(sh => {
    normSheet(sh);
    const cols = visCols(f, sh), rows = sheetRows(sh), drops = sheetDrops(f, sh, given);
    let last = -1; for (let r = 0; r < rows; r++) if (cols.some(c => cellText(sh, r, c).trim())) last = r;
    if (last < 0) return '';
    let h = `<section><h2>${esc(sh.name)} <small>${esc(SN2[sh.start === 'A' ? 0 : 1])}</small></h2><table><thead><tr>${cols.map(c => `<th class="${F.cols[c][1] === 'A' ? 'a' : 'n'}">${esc(colName(f, c))}</th>`).join('')}</tr></thead><tbody>`;
    for (let r = 0; r <= last; r++) h += '<tr>' + cols.map(c => { const k = cellKey(r, c); return `<td class="${F.cols[c][1] === 'A' ? 'a' : 'n'}${drops[k] ? ' dr' : ''}${sh.star[k] ? ' st' : ''}">${sh.star[k] ? '★ ' : ''}${esc(cellText(sh, r, c))}</td>`; }).join('') + '</tr>';
    return h + '</tbody></table></section>';
  }).filter(Boolean);
  const cx = Object.entries(f.cx || {}).filter(([, v]) => String(v).trim());
  if (cx.length) sheets.push(`<section><h2>Cross-ex notes</h2>${cx.map(([k, v]) => `<h3 style="font-size:11px;margin:10px 0 2px">${esc(k)}</h3><div style="white-space:pre-wrap">${esc(v)}</div>`).join('')}</section>`);
  return sheets;
}
const FLOW_PRINT_CSS = `h1{font-size:15px;margin:0 0 4px}h2{font-size:13px;margin:0 0 6px}h2 small{font-weight:400;color:#666;font-size:10px;text-transform:uppercase;letter-spacing:.06em}
    section{page-break-after:always;break-after:page}section:last-child{page-break-after:auto;break-after:auto}table{width:100%;border-collapse:collapse;table-layout:fixed}
    th,td{border:1px solid #bbb;padding:3px 5px;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}th{font-size:10px;text-align:left}th.a{color:#1d4ed8}th.n{color:#c81e1e}
    td.dr{box-shadow:inset 3px 0 0 #d93025;font-weight:600}td.st{background:#fff7e0}`;
const flowPrintFont = () => { const v = $('#v-flow'); return (v && getComputedStyle(v).getPropertyValue('--ffont').trim()) || 'system-ui,Arial,sans-serif'; };
function printFlow(f) {
  f = f || curFlow(); if (!f) return;
  const sheets = flowSheetsHTML(f);
  if (!sheets.length) return toast('Nothing on this flow to print yet');
  const css = `body{font:10.5px/1.35 ${flowPrintFont()};margin:0;color:#111}${FLOW_PRINT_CSS}@page{size:landscape;margin:12mm}`;
  printDoc(`<!doctype html><html><head><title>${esc(flowTitle(f))}</title><style>${css}</style></head><body><h1>${esc(flowTitle(f))}</h1>${sheets.join('')}</body></html>`);
}
// Print a whole HTML page (the print window has Save as PDF). It goes through a hidden frame instead of a pop-up
// window: the desktop app sends blank pop-ups to the web browser, and browsers can block pop-ups.
function printDoc(html) {
  const old = $('#printFrame'); if (old) old.remove();
  const fr = document.createElement('iframe'); fr.id = 'printFrame'; fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1;
  fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.append(fr);
  const d = fr.contentWindow.document; d.open(); d.write(html); d.close();
  setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch { toast('Couldn’t open the print window'); } }, 250);
}

function dropPanelHtml(f) {
  const F = fmt(f), given = givenCols(f), byA = [], byN = [], stars = [];
  for (const sh of f.sheets) {
    normSheet(sh);
    const d = sheetDrops(f, sh, given), vis = visCols(f, sh);
    const order = (a, b) => (+a.split(':')[1] - +b.split(':')[1]) || (+a.split(':')[0] - +b.split(':')[0]);
    Object.keys(d).sort(order).forEach(k => {
      const [r, c] = k.split(':').map(Number);
      (F.cols[c][1] === 'A' ? byN : byA).push({ sh, r, vc: vis.indexOf(c), c, t: cellText(sh, r, c) }); // an aff argument dropped by the neg, and vice versa
    });
    Object.keys(sh.star).filter(k => (sh.cells[k] || '').trim()).sort(order).forEach(k => { const [r, c] = k.split(':').map(Number); stars.push({ sh, r, vc: vis.indexOf(c), c, t: cellText(sh, r, c) }); });
  }
  const list = (items, cls) => items.length ? `<ul>${items.slice(0, 40).map(x => `<li><button class="dropitem ${cls}" data-go="${x.sh.id}:${x.r}:${x.vc}"><span class="lbl">${esc(x.sh.name)} · ${esc(F.cols[x.c][0])}</span>${esc(x.t.split('\n')[0].slice(0, 90))}</button></li>`).join('')}${items.length > 40 ? `<li class="note">and ${items.length - 40} more</li>` : ''}</ul>` : '<p class="note">Nothing yet.</p>';
  // Each list folds up when you click its heading, and the whole panel folds to a thin strip (») beside the flow.
  const shut = S.settings.flowPanelShut || {};
  if (S.settings.flowPanelMin) return `<button class="dpstrip" data-dpmin title="Show the starred and dropped list" aria-label="Show the starred and dropped list"><span>«</span><span class="dpv">★ ${stars.length}</span><span class="dpv">Dropped ${byN.length + byA.length}</span></button>`;
  const sec = (id, title, items, cls) => `<button class="dphead lbl h" data-dpsec="${id}" aria-expanded="${!shut[id]}"><span class="dparr" aria-hidden="true">${shut[id] ? '▸' : '▾'}</span>${title}<span class="cnt">${items.length}</span></button>${shut[id] ? '' : list(items, cls)}`;
  return `<div class="dptop"><button class="link dpmin" data-dpmin title="Fold this panel away for more room" aria-label="Fold the panel away">»</button></div>${sec('st', '★ Starred', stars, 'st')}
    ${sec('n', 'Dropped by the neg', byN, 'dr')}
    ${sec('a', 'Dropped by the aff', byA, 'dr')}
`;
}

const setNum = (ct, n) => { if ((ct.getAttribute('data-num') || '') === (n || '')) return; if (n) ct.setAttribute('data-num', n); else ct.removeAttribute('data-num'); };
// the side list, rewritten only when it changes: rewriting it on every key made typing stutter
function paintPanel(f) { const p = $('#dropPanel'); if (!p) return; const h = dropPanelHtml(f); if (p._h !== h) { p.innerHTML = h; p._h = h; } }
// refresh marks without rebuilding the grid (keeps an open edit where it is)
let dropT;
function refreshDrops(now) {
  clearTimeout(dropT);
  const run = () => {
    const f = curFlow(), sh = curSheet(f); if (!f || !sh || ui.view !== 'flow') return;
    const d = sheetDrops(f, sh), vis = visCols(f, sh), groups = cellGroups(f, sh), nums = cellNumbers(f, sh, groups);
    $$('#v-flow td.fcell').forEach(td => {
      const c = vis[+td.dataset.vc], k = cellKey(td.dataset.r, c);
      td.classList.toggle('drop', !!d[k]); td.classList.toggle('star', !!sh.star[k]); td.classList.toggle('ext', !!sh.ext[k]);
      const g = groups[k]; td.classList.toggle('grp', !!g); for (const pos of ['top', 'mid', 'end']) td.classList.toggle('g-' + pos, !!g && g.pos === pos);
      td.classList.toggle('num', !!nums[k]); setNum(td.lastElementChild, nums[k]);
      const bd = td.firstElementChild, html = cellBadges(sh, k, d); if (bd.innerHTML !== html) bd.innerHTML = html;
    });
    paintPanel(f);
  };
  if (now) run(); else dropT = setTimeout(run, 200);
}

/* ---------- selection ---------- */
const tdAt = (r, vc) => $('#v-flow .fgrid')?.tBodies[0].rows[r]?.cells[vc + 1]; // by position: a selector search of a long sheet on every key adds up
function paintSel(scroll = true) {
  const g = $('#gridScroll'); if (!g) return;
  const { r0, r1, c0, c1 } = fRange(), s = fsel();
  // touch only what changes: taking every mark off and putting it back restyled the whole table on each arrow key
  const sel = new Set(), heads = new Set();
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const td = tdAt(r, c); if (td) sel.add(td); }
  $$('#v-flow thead th[data-vc]').forEach(th => { if (+th.dataset.vc >= c0 && +th.dataset.vc <= c1) heads.add(th); });
  for (let r = r0; r <= r1; r++) { const th = tdAt(r, 0)?.parentElement.cells[0]; if (th) heads.add(th); }
  const a = tdAt(s.ar, s.ac);
  $$('#v-flow td.insel').forEach(x => { if (!sel.has(x)) x.classList.remove('insel'); });
  $$('#v-flow td.act').forEach(x => { if (x !== a) x.classList.remove('act'); });
  $$('#v-flow th.hsel').forEach(x => { if (!heads.has(x)) x.classList.remove('hsel'); });
  sel.forEach(x => x.classList.add('insel')); heads.forEach(x => x.classList.add('hsel')); if (a) a.classList.add('act');
  placeBox($('#fsel'), r0, r1, c0, c1);
  fselWatch?.observe(g.querySelector('.fgrid'));
  syncBar();
  if (scroll && a) scrollCell(a);
}
// The outline is placed by measuring the box, so place it again whenever the table's size changes (the window,
// the sidebar folding, a font arriving). Without this it could hang over the line below.
const fselWatch = window.ResizeObserver && new ResizeObserver(() => { const { r0, r1, c0, c1 } = fRange(); placeBox($('#fsel'), r0, r1, c0, c1); });
function boxRect(r0, r1, c0, c1) {
  const A = tdAt(r0, c0), B = tdAt(r1, c1); if (!A || !B) return null;
  const t = A.closest('table');
  return { left: t.offsetLeft + A.offsetLeft, top: t.offsetTop + A.offsetTop, width: B.offsetLeft + B.offsetWidth - A.offsetLeft, height: B.offsetTop + B.offsetHeight - A.offsetTop };
}
function placeBox(el, r0, r1, c0, c1) {
  const b = el && boxRect(r0, r1, c0, c1); if (!b) return;
  Object.assign(el.style, { left: b.left - 1 + 'px', top: b.top - 1 + 'px', width: b.width + 1 + 'px', height: b.height + 1 + 'px' });
}
function scrollCell(td) {
  const g = $('#gridScroll'), t = td.closest('table'), hdr = t.tHead.offsetHeight, rn = t.querySelector('th.rn').offsetWidth;
  const x = t.offsetLeft + td.offsetLeft, y = t.offsetTop + td.offsetTop;
  if (y - hdr < g.scrollTop) g.scrollTop = y - hdr; else if (y + td.offsetHeight > g.scrollTop + g.clientHeight) g.scrollTop = y + td.offsetHeight - g.clientHeight;
  if (x - rn < g.scrollLeft) g.scrollLeft = x - rn; else if (x + td.offsetWidth > g.scrollLeft + g.clientWidth) g.scrollLeft = x + td.offsetWidth - g.clientWidth;
}
function select(r, vc, extend) {
  const f = curFlow(), sh = curSheet(f), s = fsel();
  r = Math.max(0, Math.min(r, sheetRows(sh) - 1)); vc = Math.max(0, Math.min(vc, visCols(f, sh).length - 1));
  if (extend) { s.br = r; s.bc = vc; } else { s.ar = s.br = r; s.ac = s.bc = vc; }
  paintSel();
}
function syncBar() { // the argument counter
  const f = curFlow(), sh = curSheet(f), s = fsel(); if (!$('#fRef')) return;
  const c = visCols(f, sh)[s.ac], { r0, r1, c0, c1 } = fRange();
  // argument counter: boxes with writing in this speech's column (empty lines don't count)
  const args = Object.keys(sh.cells).filter(k => +k.split(':')[1] === c && sh.cells[k].trim()).map(k => +k.split(':')[0]).sort((a, b) => a - b);
  const at = args.indexOf(s.ar), n = args.length;
  $('#fRef').textContent = `${fmt(f).cols[c][0]} · ` + (at > -1 ? `arg ${at + 1} of ${n}` : `${n} ${n === 1 ? 'argument' : 'arguments'}`) + (r1 > r0 || c1 > c0 ? `  (${(r1 - r0 + 1) * (c1 - c0 + 1)} boxes)` : '');
}

/* ---------- undo ---------- */
const undoStacks = {}, redoStacks = {};
function snap(sh) { return JSON.stringify({ cells: sh.cells, marks: sh.marks, star: sh.star, ext: sh.ext, head: sh.head, ans: sh.ans, rows: sh.rows }); }
function pushUndo(sh) {
  const u = (undoStacks[sh.id] = undoStacks[sh.id] || []);
  const s = snap(sh); if (u[u.length - 1] !== s) u.push(s);
  if (u.length > 200) u.shift();
  redoStacks[sh.id] = [];
}
function dropNoopUndo(sh) { const u = undoStacks[sh.id]; if (u && u[u.length - 1] === snap(sh)) u.pop(); }
function undoRedo(redo) {
  const f = curFlow(), sh = curSheet(f); if (ui.fedit) commitEdit();
  const from = (redo ? redoStacks : undoStacks)[sh.id] || [], to = ((redo ? undoStacks : redoStacks)[sh.id] = (redo ? undoStacks : redoStacks)[sh.id] || []);
  if (!from.length) return toast(redo ? 'Nothing to redo' : 'Nothing to undo');
  to.push(snap(sh)); Object.assign(sh, JSON.parse(from.pop()));
  flowEdited(); rerenderGrid();
}

/* ---------- editing ---------- */
function rerenderGrid() {
  const f = curFlow(), sh = curSheet(f), g = $('#gridScroll'), sx = g.scrollLeft, sy = g.scrollTop;
  patchGrid(g, gridHtml(f, sh)); g.scrollLeft = sx; g.scrollTop = sy;
  paintPanel(f);
  paintSel(); if (!ui.fedit) g.focus({ preventScroll: true });
}
// Change only the boxes that differ. Rebuilding the whole table on every new line was what made Enter lag.
function patchGrid(g, html) {
  const t = document.createElement('template'); t.innerHTML = html;
  const next = t.content.querySelector('table'), old = g.querySelector('table.fgrid'), sig = next.className + next.querySelector('colgroup').outerHTML + next.tHead.outerHTML;
  if (!old || old._sig !== sig) { g.innerHTML = html; g.querySelector('table.fgrid')._sig = sig; return; }
  const body = old.tBodies[0], rows = [...next.tBodies[0].rows];
  while (body.rows.length > rows.length) body.deleteRow(-1);
  rows.forEach((tr, i) => {
    const have = body.rows[i]; if (!have) return body.append(tr);
    for (let j = 1; j < tr.cells.length; j++) {
      const a = have.cells[j], b = tr.cells[j], ct = a.lastElementChild, nct = b.lastElementChild;
      if (a.className !== b.className) a.className = b.className;
      if (a.firstElementChild.innerHTML !== b.firstElementChild.innerHTML) a.firstElementChild.innerHTML = b.firstElementChild.innerHTML;
      ct.removeAttribute('contenteditable');
      if (ct.textContent !== nct.textContent) ct.textContent = nct.textContent;
      setNum(ct, nct.getAttribute('data-num'));
    }
  });
}
function flowEdited() { save(); refreshDrops(); queueFlowDropbox(); }
const readCell = el => (el.innerText || '').replace(/\n$/, '');
function setCaretEnd(el) { el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
function caretAt(el, end) {
  const s = getSelection(); if (!s.rangeCount) return false;
  const r = s.getRangeAt(0).cloneRange(), all = document.createRange(); all.selectNodeContents(el);
  if (!s.isCollapsed) return false;
  if (end) { all.setStart(r.endContainer, r.endOffset); return all.toString().replace(/\n$/, '') === ''; }
  all.setEnd(r.startContainer, r.startOffset); return all.toString() === '';
}
// Split sharing: each partner flows their own sheets; the other's sheets are read-only here.
function sheetLocked(f, sh) {
  if (!f || !sh || !f.share || !f.split || !sh.by || typeof shareName !== 'function' || sh.by === shareName()) return false;
  toast(`${sh.by} is flowing this sheet (split flow). Claim it from the sheet’s menu, or turn split off in Share.`); return true;
}
function startEdit(initial) {
  if (sheetLocked(curFlow(), curSheet(curFlow()))) return;
  const f = curFlow(), sh = curSheet(f), s = fsel(), td = tdAt(s.ar, s.ac); if (!td) return;
  if (ui.fedit) commitEdit();
  const c = visCols(f, sh)[s.ac], k = cellKey(s.ar, c), ct = td.querySelector('.ct');
  pushUndo(sh);
  ui.fedit = { r: s.ar, vc: s.ac, k, fid: f.id, sid: sh.id, quick: initial != null, orig: sh.cells[k] || '' };
  s.br = s.ar; s.bc = s.ac; paintSel(false);
  td.classList.add('editing');
  ct.contentEditable = 'plaintext-only';
  if (initial != null) { ct.textContent = initial; storeCell(sh, k, initial); flowEdited(); }
  setCaretEnd(ct);
}
// The sheet the open box belongs to. Switching sheets renders (and so saves the box) after ui.sheetId has already
// moved on, so the current sheet is the wrong place to save it: that wrote the text over the same box on the other sheet.
function editSheet(e = ui.fedit) {
  const f = e && flows().find(x => x.id === e.fid), sh = f && f.sheets.find(x => x.id === e.sid);
  return sh ? normSheet(sh) : null;
}
function storeCell(sh, k, t) {
  if (t) sh.cells[k] = t; else { delete sh.cells[k]; delete sh.marks[k]; delete sh.star[k]; delete sh.ext[k]; delete sh.head[k]; if (sh.ans) delete sh.ans[k]; }
}
function commitEdit(silent) {
  const e = ui.fedit; if (!e) return;
  ui.fedit = null;
  const td = tdAt(e.r, e.vc), ct = td && td.querySelector('.ct');
  if (ct && editSheet(e)) { const sh = editSheet(e), t = readCell(ct); storeCell(sh, e.k, t); if (t === e.orig) dropNoopUndo(sh); ct.contentEditable = 'false'; ct.removeAttribute('contenteditable'); td.classList.remove('editing'); flowEdited(); }
  if (!silent) { refreshDrops(true); const g = $('#gridScroll'); g && g.focus({ preventScroll: true }); syncBar(); }
}
function cancelEdit() {
  const e = ui.fedit; if (!e) return;
  const sh = editSheet(e), td = tdAt(e.r, e.vc);
  if (sh) storeCell(sh, e.k, e.orig); if (td) td.querySelector('.ct').textContent = e.orig;
  commitEdit();
}
// Enter after writing: next line. If that line already has something in this column, open a new line under this one.
function enterDown(sh, s, wrote) {
  const c = visCols(curFlow(), sh)[s.ac];
  if (wrote && cellText(sh, s.ar + 1, c).trim()) { insertRows(sh, s.ar + 1, 1); flowEdited(); rerenderGrid(); select(s.ar + 1, s.ac); return; }
  if (s.ar + 1 >= sheetRows(sh)) { sh.rows = sheetRows(sh) + 10; rerenderGrid(); }
  select(s.ar + 1, s.ac);
}
// Moves down a line in this column, first opening a fresh one if that line already holds the next argument.
function openBelow(sh, s) {
  const mine = visCols(curFlow(), sh).slice(0, s.ac + 1), row = s.ar + 1;
  if (mine.some(x => cellText(sh, row, x).trim())) insertRows(sh, row, 1);
  else if (row >= sheetRows(sh)) sh.rows = sheetRows(sh) + 10;
  return row;
}
// ⌘/Ctrl+Enter: a new line under this box. It groups nothing.
function lineBelow(sh, s) {
  pushUndo(sh); const row = openBelow(sh, s);
  flowEdited(); rerenderGrid(); select(row, s.ac);
}
// ⌘/Ctrl+G: several responses to one argument, in any column and wherever the argument is. On a written box: it and the
// next line you type. On an empty box: it joins the box above. On several selected boxes: groups those.
function groupResponses(sh, s) {
  const vis = visCols(curFlow(), sh), { r0, r1, c0, c1 } = fRange(), c = vis[s.ac], has = r => !!cellText(sh, r, c).trim();
  const top = r => sh.ans[cellKey(r, c)] ? r - ansUp(sh.ans[cellKey(r, c)]) : r;
  const link = (rows, src) => rows.forEach(r => { sh.ans[cellKey(r, c)] = 1 + r - src; });
  if (r1 > r0 && c0 === c1) {
    const rows = []; for (let r = r0; r <= r1; r++) if (has(r)) rows.push(r);
    if (rows.length < 2) return toast('Select two or more written boxes to group them');
    pushUndo(sh); link(rows, top(rows[0])); flowEdited(); rerenderGrid(); return announce('Grouped');
  }
  if (!has(s.ar) && !(s.ar && has(s.ar - 1))) return startEdit();
  pushUndo(sh);
  let row = s.ar;
  if (has(row)) { const src = top(row); row = openBelow(sh, s); link([s.ar, row], src); }
  else link([row - 1, row], top(row - 1));
  flowEdited(); rerenderGrid(); select(row, s.ac); announce('Another response'); startEdit();
}
function shiftMaps(sh, fn) { for (const m of MAPS) { const out = {}; for (const [k, v] of Object.entries(sh[m])) { const [r, c] = k.split(':').map(Number), r2 = fn(r); if (r2 != null) out[cellKey(r2, c)] = v; } sh[m] = out; } }
// An answer remembers how many lines up its argument is, so moving lines moves that count too.
function ansMoved(sh, fn) {
  const out = {};
  for (const [k, v] of Object.entries(sh.ans || {})) {
    const [r, c] = k.split(':').map(Number), nr = fn(r); if (nr == null) continue;
    const ns = fn(r - ansUp(v)); out[cellKey(nr, c)] = 1 + (ns == null ? 0 : Math.max(0, nr - ns));
  }
  return out;
}
function insertRows(sh, at, n) { const fn = r => r >= at ? r + n : r, a = ansMoved(sh, fn); shiftMaps(sh, fn); sh.ans = a; sh.rows = sheetRows(sh) + n; }
function deleteRows(sh, r0, r1) { const n = r1 - r0 + 1, fn = r => r < r0 ? r : r > r1 ? r - n : null, a = ansMoved(sh, fn); shiftMaps(sh, fn); sh.ans = a; sh.rows = Math.max(30, (sh.rows || 30) - n); }

function rangeKeys(filled) {
  const f = curFlow(), sh = curSheet(f), vis = visCols(f, sh), { r0, r1, c0, c1 } = fRange(), out = [];
  for (let r = r0; r <= r1; r++) for (let vc = c0; vc <= c1; vc++) { const k = cellKey(r, vis[vc]); if (!filled || (sh.cells[k] || '').trim()) out.push(k); }
  return out;
}
function tool(name) {
  const f = curFlow(), sh = curSheet(f); if (!sh) return;
  if (ui.fedit) commitEdit();
  if (name === 'undo' || name === 'redo') return undoRedo(name === 'redo');
  if (name === 'macros') return openMacros();
  if (name === 'help') return openFlowHelp();
  if (name === 'resetsize') {
    if (!Object.keys(sh.widths || {}).length) return toast('The columns are already their original size');
    undoable('Columns back to their original size', ['flows'], () => { sh.widths = {}; });
    return rerenderGrid();
  }
  if (name === 'number') {
    S.settings.flowNumber = !S.settings.flowNumber; save();
    const b = $('[data-ft=number]'); if (b) { b.classList.toggle('on', S.settings.flowNumber); b.setAttribute('aria-pressed', S.settings.flowNumber); }
    rerenderGrid(); return announce(S.settings.flowNumber ? 'Numbering arguments' : 'Numbering off');
  }
  if (sheetLocked(f, sh)) return;
  const keys = rangeKeys(true), { r0, r1 } = fRange();
  if (['star', 'ext', 'drop', 'ok', 'clearmarks'].includes(name) && !keys.length) return toast('Select a box with writing in it first');
  pushUndo(sh);
  if (name === 'star' || name === 'ext') {
    const on = !keys.every(k => sh[name][k]);
    keys.forEach(k => { if (on) sh[name][k] = 1; else delete sh[name][k]; });
    if (name === 'ext' && S.settings.extendCopy !== false) { extendCopies(f, sh, keys, on); flowEdited(); rerenderGrid(); announce(on ? 'Extended into the next speech' : 'Unmarked extended'); return; }
    announce((on ? (name === 'star' ? 'Starred' : 'Marked extended') : (name === 'star' ? 'Unstarred' : 'Unmarked extended')));
  } else if (name === 'drop' || name === 'ok') {
    const on = !keys.every(k => sh.marks[k] === name);
    keys.forEach(k => { if (on) sh.marks[k] = name; else delete sh.marks[k]; });
    announce(on ? (name === 'drop' ? 'Marked dropped' : 'Marked answered') : 'Back to automatic');
  } else if (name === 'clearmarks') {
    keys.forEach(k => { delete sh.marks[k]; delete sh.star[k]; delete sh.ext[k]; delete sh.head[k]; delete sh.ans[k]; });
  } else if (name === 'rowabove' || name === 'rowbelow') {
    insertRows(sh, name === 'rowabove' ? r0 : r1 + 1, 1); flowEdited(); rerenderGrid();
    if (name === 'rowbelow') select(r1 + 1, fsel().ac); else select(r0, fsel().ac);
    return;
  } else if (name === 'rowdel') {
    deleteRows(sh, r0, r1); flowEdited(); rerenderGrid(); select(Math.min(r0, sheetRows(sh) - 1), fsel().ac); return;
  }
  flowEdited(); refreshDrops(true);
}
// ⌘D on one box: flip what it shows now (dropped ⇄ answered), or back to automatic if it was set by hand
function toggleDropQuick() {
  const f = curFlow(), sh = curSheet(f), keys = rangeKeys(true); if (!keys.length) return;
  pushUndo(sh); const d = sheetDrops(f, sh);
  keys.forEach(k => { if (sh.marks[k]) delete sh.marks[k]; else sh.marks[k] = d[k] ? 'ok' : 'drop'; });
  flowEdited(); refreshDrops(true); announce(sheetDrops(f, sh)[keys[0]] ? 'Marked dropped' : 'Marked answered');
}
function clearRange() {
  if (sheetLocked(curFlow(), curSheet(curFlow()))) return;
  const sh = curSheet(curFlow()), keys = rangeKeys(true); if (!keys.length) return;
  pushUndo(sh); keys.forEach(k => storeCell(sh, k, '')); flowEdited(); rerenderGrid();
}
function moveRange(dr, dc) {
  if (!dr && !dc) return;
  const f = curFlow(), sh = curSheet(f), vis = visCols(f, sh), { r0, r1, c0, c1 } = fRange();
  dc = Math.max(-c0, Math.min(dc, vis.length - 1 - c1)); dr = Math.max(-r0, dr);
  pushUndo(sh);
  const moved = [];
  for (let r = r0; r <= r1; r++) for (let vc = c0; vc <= c1; vc++) {
    const k = cellKey(r, vis[vc]), item = { r: r + dr, vc: vc + dc }; let any = false;
    for (const m of MAPS) if (k in sh[m]) { item[m] = sh[m][k]; delete sh[m][k]; any = true; }
    if (any) moved.push(item);
  }
  for (const it of moved) { const k = cellKey(it.r, vis[it.vc]); for (const m of MAPS) { if (m in it) sh[m][k] = it[m]; else delete sh[m][k]; } }
  if (r1 + dr >= sheetRows(sh)) sh.rows = r1 + dr + 10;
  const s = fsel(); s.ar += dr; s.br += dr; s.ac += dc; s.bc += dc;
  flowEdited(); rerenderGrid();
}

/* ---------- copy and paste (tab-separated, like Google Sheets) ---------- */
function toTSV() {
  const f = curFlow(), sh = curSheet(f), vis = visCols(f, sh), { r0, r1, c0, c1 } = fRange(), rows = [];
  for (let r = r0; r <= r1; r++) { const row = []; for (let vc = c0; vc <= c1; vc++) { const t = cellText(sh, r, vis[vc]); row.push(/[\t\n"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t); } rows.push(row.join('\t')); }
  return rows.join('\n');
}
function parseTSV(text) {
  const rows = [[]]; let cur = '', q = false;
  text = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"' && cur === '') q = true;
    else if (ch === '\t') { rows[rows.length - 1].push(cur); cur = ''; }
    else if (ch === '\n') { rows[rows.length - 1].push(cur); cur = ''; rows.push([]); }
    else cur += ch;
  }
  rows[rows.length - 1].push(cur);
  return rows;
}
function pasteTSV(text) {
  const f = curFlow(), sh = curSheet(f), vis = visCols(f, sh), s = fsel(), rows = parseTSV(text);
  pushUndo(sh);
  rows.forEach((row, i) => row.forEach((t, j) => { const vc = s.ac + j; if (vc < vis.length) storeCell(sh, cellKey(s.ar + i, vis[vc]), t); }));
  if (s.ar + rows.length >= sheetRows(sh)) sh.rows = s.ar + rows.length + 10;
  s.br = s.ar + rows.length - 1; s.bc = Math.min(vis.length - 1, s.ac + Math.max(...rows.map(r => r.length)) - 1);
  flowEdited(); rerenderGrid();
}
/* ---------- right-click menu on the flow ---------- */
function flowCtxMenu(x, y, given, pick) {
  document.getElementById('fctx')?.remove();
  const { r0, r1 } = fRange(), n = r1 - r0 + 1, lines = n === 1 ? 'line' : n + ' lines';
  const items = given || [['cut', 'Cut', MOD + 'X'], ['copy', 'Copy', MOD + 'C'], ['paste', 'Paste', MOD + 'V'], null,
    ['rowabove', 'Insert line above', MOD + '⇧↵'], ['rowbelow', 'Insert line below', ''], ['space5', 'Insert 5 lines below', fkey('space5')], ['rowdel', 'Delete ' + lines, MOD + '⇧⌫'], ['clear', 'Clear boxes', '⌫'], null,
    ['star', 'Star', fkey('star')], ['drop', 'Mark dropped', fkey('drop')], ['ext', 'Extend', fkey('ext')], ['answer', 'Answer this argument', fkey('answer')], ['blocks', 'Suggest blocks', fkey('blocks')]];
  const m = document.createElement('div'); m.id = 'fctx'; m.className = 'fctx'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map(it => it ? `<button role="menuitem" data-fx="${it[0]}"><span>${esc(it[1])}</span><kbd>${esc(it[2])}</kbd></button>` : '<hr>').join('');
  document.body.appendChild(m);
  placeFixed(m, x, y);
  m.querySelector('button').focus();
  const close = () => { m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc_, true); };
  const away = e => { if (!m.contains(e.target)) close(); };
  const esc_ = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); gridEl() && gridEl().focus({ preventScroll: true }); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const bs = [...m.querySelectorAll('button')], i = bs.indexOf(document.activeElement); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); } };
  addEventListener('pointerdown', away, true); addEventListener('keydown', esc_, true);
  m.onclick = async e => {
    const b = e.target.closest('[data-fx]'); if (!b) return; const a = b.dataset.fx; close();
    if (pick) return pick(a);
    gridEl() && gridEl().focus({ preventScroll: true });
    if (a === 'copy' || a === 'cut') {
      const t = toTSV(); try { await navigator.clipboard.writeText(t); } catch { const c = clipBox(); c.value = t; c.select(); document.execCommand('copy'); gridEl().focus({ preventScroll: true }); }
      if (a === 'cut') clearRange(); return announce(a === 'cut' ? 'Cut' : 'Copied');
    }
    if (a === 'paste') { let t = ''; try { t = await navigator.clipboard.readText(); } catch { return toast(`Press ${MOD}V to paste here`); } if (t) { if (sheetLocked(curFlow(), curSheet(curFlow()))) return; pasteTSV(t); } return; }
    if (a === 'clear') return clearRange();
    if (['rowabove', 'rowbelow', 'rowdel', 'star', 'ext'].includes(a)) return tool(a);
    return runFlowKey(a);
  };
}
// A new sheet in one step: blank (on the same side as the one you're on) or a copy, right after a sheet or at the end.
// Its name box is ready to type in.
function quickSheet(after, copyOf) {
  const f = curFlow(); if (!f) return; const cur = curSheet(f);
  const base = copyOf ? copyOf.name + ' copy' : 'New sheet'; let name = base, k = 2; while (f.sheets.some(x => x.name === name)) name = base + ' ' + k++;
  const sh = newSheet(name, (copyOf || cur || {}).start || 'A');
  if (copyOf) Object.assign(sh, JSON.parse(JSON.stringify({ rows: copyOf.rows || 30, cells: copyOf.cells || {}, marks: copyOf.marks || {}, star: copyOf.star || {}, ext: copyOf.ext || {}, head: copyOf.head || {}, ans: copyOf.ans || {}, widths: copyOf.widths || {} })));
  const i = after ? f.sheets.indexOf(after) : -1; if (i >= 0) f.sheets.splice(i + 1, 0, sh); else f.sheets.push(sh);
  ui.sheetId = sh.id; flowEdited(); save(); renderFlow();
  const inp = $('#v-flow .stabname'); if (inp) { inp.focus(); inp.select(); }
  announce('Added ' + name);
}
function tabCtxMenu(x, y, id) {
  const f = curFlow(); if (!f) return;
  if (ui.sheetId !== id) { ui.sheetId = id; renderFlow(); }
  const sh = curSheet(f);
  flowCtxMenu(x, y, [['new', 'New sheet after this', ''], ['dup', 'Duplicate this sheet', ''], null, ['rename', 'Rename', ''], ['opts', 'Side, split and more…', ''], ['save', 'Save as a saved sheet', ''], null, ['del', 'Delete this sheet', '']], a => {
    if (a === 'new') return quickSheet(sh);
    if (a === 'dup') return quickSheet(sh, sh);
    if (a === 'rename') { const inp = $('#v-flow .stabname'); if (inp) { inp.focus(); inp.select(); } return; }
    if (a === 'opts') return openSheetMenu();
    if (a === 'save') { const b = $('#v-flow [data-fa=savesheet]'); return b && b.click(); }
    if (a === 'del') return deleteSheet(f, sh);
  });
}
function announce(msg) { const a = $('#fAnnounce'); if (a) { a.textContent = ''; setTimeout(() => { a.textContent = msg; }, 30); } }

/* ---------- timer ---------- */
const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function speechLen(f) { const sp = fmt(f).speeches[f.cur || 0]; return sp ? sp[1] * 60 : 0; }
function ftLeft(f) { const t = ui.ft; if (t && t.flowId === f.id && t.kind === 'speech') return t.left; return speechLen(f); }
function ftLabel(f) { const sp = fmt(f).speeches[f.cur || 0]; return sp ? sp[0] + ' · ' + sp[1] + ' min' : 'Round over'; }
let ftInt = null;
function ftStart(kind) {
  const f = curFlow(); if (!f) return;
  if (ui.ft && ui.ft.running) ftPause();
  if (kind === 'speech' && !speechLen(f)) return toast('The round is over');
  if (kind === 'speech') { if (!ui.ft || ui.ft.kind !== 'speech' || ui.ft.flowId !== f.id) ui.ft = { flowId: f.id, kind, left: speechLen(f) }; }
  else { f.prep = f.prep || {}; const left = f.prep[kind] ?? fmt(f).prep * 60; if (left <= 0) return toast('No prep left'); ui.ft = { flowId: f.id, kind, left }; }
  ui.ft.running = true; ui.ft.last = performance.now(); ui.ft.warned = ui.ft.left <= 60;
  clearInterval(ftInt); ftInt = setInterval(ftTick, 200); ftPaint();
}
function ftPause() {
  const t = ui.ft; if (!t || !t.running) return;
  ftTick(); t.running = false; clearInterval(ftInt);
  if (t.kind !== 'speech') { const f = flows().find(x => x.id === t.flowId); if (f) { f.prep = f.prep || {}; f.prep[t.kind] = t.left; save(); } }
  ftPaint();
}
function ftTick() {
  const t = ui.ft; if (!t || !t.running) return;
  const now = performance.now(); t.left -= (now - t.last) / 1000; t.last = now;
  const f = flows().find(x => x.id === t.flowId);
  if (t.kind !== 'speech' && f) { f.prep = f.prep || {}; f.prep[t.kind] = Math.max(0, t.left); }
  if (!t.warned && t.left <= 60 && t.left > 0) { t.warned = true; announce('One minute'); beep(1); }
  if (t.left <= 0) { t.left = 0; t.running = false; clearInterval(ftInt); beep(3); announce(t.kind === 'speech' ? 'Time' : 'Prep is out'); if (t.kind !== 'speech') save(); flashTime(); }
  ftPaint();
}
function ftPaint() {
  popPaint();
  const f = curFlow(); if (!f || ui.view !== 'flow') return;
  const t = ui.ft && ui.ft.flowId === f.id ? ui.ft : null;
  const clock = $('#fClock'); if (!clock) return;
  if (t && t.kind !== 'speech') { clock.textContent = mmss(t.left); $('#fClockLbl').textContent = (t.kind === 'A' ? 'Aff' : 'Neg') + ' prep'; }
  else { clock.textContent = mmss(ftLeft(f)); $('#fClockLbl').textContent = ftLabel(f); }
  clock.classList.toggle('low', !!t && t.left <= 30);
  $('#fGo').textContent = t && t.running && t.kind === 'speech' ? 'Pause' : 'Start';
  const P = fmt(f).prep * 60, pr = f.prep || {};
  if ($('#prepA')) { $('#prepA').textContent = mmss(pr.A ?? P); $('#prepN').textContent = mmss(pr.N ?? P); }
  $$('#v-flow .prep').forEach(b => b.classList.toggle('on', !!t && t.running && b.dataset.fa === 'prep' + t.kind));
}
function flashTime() { const c = $('#fClock'); if (c) { c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 2400); } }
let actx;
function beep(n) {
  if (S.settings.flowSound === false) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < n; i++) {
      const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime + i * 0.28;
      o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.start(t0); o.stop(t0 + 0.22);
    }
  } catch { }
}
function setSpeech(i) {
  const f = curFlow(); if (!f) return;
  if (ui.ft && ui.ft.running && ui.ft.kind === 'speech') ftPause();
  const was = f.cur || 0;
  f.cur = Math.max(0, Math.min(i, fmt(f).speeches.length));
  if (f.cur === fmt(f).speeches.length && was !== f.cur) { if (typeof rcAutoSave === 'function') rcAutoSave(f); setTimeout(() => openRoundSummary(f), 50); } // round over: the recap goes into RFDs (recap.js)
  if (ui.ft && ui.ft.kind === 'speech') ui.ft = null;
  save(); renderFlow();
  const name = (fmt(f).speeches[f.cur] || [''])[0], sh = curSheet(f), c = colOf(fmt(f), name);
  if (c > -1 && sh && visCols(f, sh).includes(c)) { const th = $(`#v-flow thead th[data-vc="${visCols(f, sh).indexOf(c)}"]`); th && th.scrollIntoView({ inline: 'center', block: 'nearest' }); }
}

/* ---------- saving ---------- */
function flowExport(f) {
  const F = fmt(f);
  return {
    name: flowTitle(f) + (f.date ? ' ' + f.date : ''),
    sheets: f.sheets.map(sh => {
      const vis = visCols(f, sh), d = sheetDrops(f, sh), rows = [];
      let last = -1; for (let r = 0; r < sheetRows(sh); r++) if (vis.some(c => cellText(sh, r, c).trim())) last = r;
      for (let r = 0; r <= last; r++) rows.push(vis.map(c => { const k = cellKey(r, c), t = cellText(sh, r, c); return t.trim() ? { t, drop: !!d[k], ext: !!sh.ext[k], star: !!sh.star[k] } : null; }));
      return { name: sh.name, cols: vis.map(c => F.cols[c][0]), rows };
    }),
  };
}
async function saveFlowDropbox(quiet) {
  const f = curFlow(); if (!f) return;
  try {
    const r = await api('POST', './api/flows/save', flowExport(f));
    f.savedAt = Date.now(); save();
    if (!quiet) toast('Saved to ' + r.where);
  } catch (e) {
    if (quiet) return;
    if (/No Dropbox|doesn’t exist/.test(e.message)) openFolderSettings(e.message); else toast('Couldn’t save: ' + e.message);
  }
}
let fdbT;
function queueFlowDropbox() { if (S.settings.flowAutoSave === false) return; clearTimeout(fdbT); fdbT = setTimeout(() => saveFlowDropbox(true), 20000); }
async function downloadXlsx() {
  const f = curFlow(); if (!f) return;
  const r = await fetch('./api/flows/xlsx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(flowExport(f)) });
  if (!r.ok) return toast('Couldn’t make the file');
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob());
  a.download = flowExport(f).name.replace(/[\\\/:*?"<>|]/g, ' ') + '.xlsx'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function openFolderSettings(msg) {
  let info = {}; try { info = await api('GET', './api/flows/folder'); } catch { }
  openDrawer(`<div class="lbl">Saving flows</div><h2>Flows folder</h2>
    ${msg ? `<p class="err">${esc(msg)}.</p>` : ''}
    <p class="note">Podium saves each round as an Excel file into the Flows folder of your Podium folder (Documents › Podium › Flows). Choose another folder to save them anywhere, like Dropbox or Google Drive, so they sync.</p>
    <div><div class="lbl h">Saving to</div><p class="mono">${info.ok ? esc(info.dir) : 'That folder isn’t there any more'}</p></div>
    <div class="actions"><button class="btn" data-a="pickfolder">Choose a folder…</button>${S.settings.flowFolder ? '<button class="btn" data-a="resetfolder">Use Podium’s Flows folder</button>' : ''}</div>
    <label><span class="lbl">Or paste a folder’s full path</span><input id="flowFolderIn" value="${esc(S.settings.flowFolder || '')}" placeholder="${navigator.platform.startsWith('Win') ? 'C:\\Users\\you\\Dropbox\\Debate' : '/Users/you/Dropbox/Debate'}"></label>
    <label><span class="lbl">Save automatically while you flow</span>${seg('fauto', [['on', 'On'], ['off', 'Off']], S.settings.flowAutoSave === false ? 'off' : 'on')}</label>
    <div class="actions"><button class="btn solid" data-a="savefolder">Save setting</button><button class="btn" data-a="retry">Save this round now</button></div>`, 'flowfolder');
  $('[data-seg=fauto]', drawer).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.settings.flowAutoSave = b.dataset.v === 'on'; save(); } });
  drawer.onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'savefolder') { S.settings.flowFolder = $('#flowFolderIn').value.trim(); await settle(); openFolderSettings(); toast('Saved'); }
    if (a === 'retry') { await settle(); closeDrawer(); saveFlowDropbox(); }
    if (a === 'pickfolder') { const r = await api('POST', './api/flows/pick').catch(() => ({})); if (r.dir) { S.settings.flowFolder = r.dir; await settle(); openFolderSettings(); toast('Flows save to ' + r.dir); } }
    if (a === 'resetfolder') { S.settings.flowFolder = ''; await settle(); openFolderSettings(); toast('Flows save to Documents › Podium › Flows'); }
  };
}

/* ---------- rounds and sheets ---------- */
const advInput = n => `<label class="advrow"><span class="advn">${n}</span><input name="adv${n}" placeholder="${n === 1 ? 'e.g. Economy' : n === 2 ? 'e.g. Pandemics' : 'Advantage ' + n}" aria-label="Advantage ${n}"></label>`;
// Makes a round and opens it. Anything left out is blank; Round details can fill it in later.
function addFlow(vals, advs = []) {
  const nf = { id: uid(), created: Date.now(), format: S.settings.flowFormat || 'hs', layout: 2, cur: 0, prep: {}, tournament: '', round: '', opp: '', judge: '', side: 'A', date: today(), ...vals, sheets: (advs.length ? advs : ['Advantage 1']).map(n => newSheet(n, 'A')) };
  flows().unshift(nf); ui.flowId = nf.id; ui.sheetId = nf.sheets[0].id;
}
function openRoundForm(f, pre) {
  const isNew = !f;
  const d = f || { tournament: '', round: '', opp: '', side: 'A', format: S.settings.flowFormat || 'hs', judge: '', date: today(), ...(pre || {}) };
  openDrawer(`<div class="lbl">${isNew ? 'New round' : 'Round details'}</div><h2>${isNew ? 'Start a flow' : esc(flowTitle(f))}</h2>
    <form id="roundForm" autocomplete="off">
      <label><span class="lbl">Tournament</span><input name="tournament" value="${esc(d.tournament)}" placeholder="e.g. Glenbrooks"></label>
      <div class="row2"><label><span class="lbl">Round</span><input name="round" value="${esc(d.round)}" placeholder="e.g. 3 or Octas"></label>
        <label><span class="lbl">Date</span><input type="date" name="date" value="${esc(d.date || '')}"></label></div>
      <div class="row2"><label><span class="lbl">Opponent</span><input name="opp" value="${esc(d.opp)}" placeholder="School and team code"></label>
        <label><span class="lbl">Judge</span><input name="judge" value="${esc(d.judge)}"></label></div>
      ${isNew ? `<div class="advask"><span class="lbl">The 1AC’s advantages (or contentions)</span>
        <p class="note">Each one gets its own sheet. Leave them empty to start with one Advantage 1 sheet; you can add more later with + Advantage.</p>
        <div id="advList">${[1, 2].map(advInput).join('')}</div>
        <button type="button" class="link" data-a="addadv">+ Another advantage</button></div>` : ''}
      <label><span class="lbl">Your side</span>${seg('side', [['A', 'Aff / Pro / Gov'], ['N', 'Neg / Con / Opp']], d.side)}</label>
      <label><span class="lbl">Event and speech times</span><select name="format">${Object.entries(FLOW_FORMATS).map(([k, v]) => `<option value="${k}" ${k === d.format ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
      <div class="actions"><button class="btn solid">${isNew ? 'Start flowing' : 'Save'}</button>${isNew ? '' : '<button type="button" class="btn danger" data-a="delround">Delete round</button>'}</div>
    </form>`, 'round');
  $('#roundForm').addEventListener('submit', e => {
    e.preventDefault(); const fm = e.target, side = segVal($('[data-seg=side]', fm));
    const vals = { tournament: fm.tournament.value.trim(), round: fm.round.value.trim(), opp: fm.opp.value.trim(), judge: fm.judge.value.trim(), date: fm.date.value, side };
    if (isNew) {
      const advs = $$('#advList input', fm).map(i => i.value.trim()).filter(Boolean);
      addFlow({ format: fm.format.value, ...vals }, advs);
    } else { Object.assign(f, vals); if (fm.format.value !== f.format) changeFormat(f, fm.format.value); }
    save(); closeDrawer(); renderFlow();
    if (isNew) setTimeout(() => { select(0, 0); $('#gridScroll').focus(); }, 0);
  });
  if (isNew) setTimeout(() => { const i = $('#advList input'); if (i) i.focus(); }, 0);
  drawer.onclick = e => {
    if (e.target.closest('[data-a=addadv]')) { const l = $('#advList'), n = l.children.length + 1; l.insertAdjacentHTML('beforeend', advInput(n)); l.lastElementChild.querySelector('input').focus(); return; }
    if (e.target.closest('[data-a=delround]')) undoable(`Deleted ${flowTitle(f)}`, ['flows'], () => {
      S.flows = flows().filter(x => x !== f); ui.flowId = null; ui.sheetId = null; save(); closeDrawer(); renderFlow();
    });
  };
}
function openSheetMenu() {
  const f = curFlow(), sh = curSheet(f); if (!sh) return;
  openDrawer(`<div class="lbl">Sheet</div><h2>${esc(sh.name)}</h2>
    <label><span class="lbl">Name</span><input id="shName" value="${esc(sh.name)}"></label>
    <label><span class="lbl">Starts in</span>${seg('start', [['A', fmt(f).cols[0][0] + ' (aff case)'], ['N', fmt(f).cols[1][0] + ' (neg off-case)']], sh.start)}</label>
    <p class="note">Drag a sheet’s tab left or right to move it.</p>
    <div class="actions"><button class="btn danger" data-a="del">Delete sheet</button></div>
    ${f.share && f.split ? `<div class="lbl h">Split flow</div><p class="note">${sh.by ? `Flowed by <b>${esc(sh.by)}</b>.` : 'Nobody has claimed this sheet yet: either of you can edit it.'}</p>
      <div class="actions"><button class="btn" data-a="claim">I’ll flow this sheet</button>${sh.by ? '<button class="btn" data-a="unclaim">Let either of us edit it</button>' : ''}</div>` : ''}
    <div class="lbl h">Saved sheets</div>
    <p class="note">Save this sheet (your 1AC, a shell you run a lot) to add it, already filled in, to any round from + Sheet.</p>
    <div class="actions"><button class="btn" data-a="savesheet">Save as a saved sheet</button></div>
    ${(S.flowSaved || []).length ? `<ul class="rsum">${S.flowSaved.map(x => `<li>${esc(x.name)} <button class="link" data-delsaved="${x.id}">Remove</button></li>`).join('')}</ul>` : ''}`, 'sheet');
  $('#shName').addEventListener('input', e => { sh.name = e.target.value.trim() || sh.name; save(); renderFlow(); });
  $('[data-seg=start]', drawer).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { sh.start = b.dataset.v; save(); renderFlow(); } });
  drawer.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a, i = f.sheets.indexOf(sh);
    if (a === 'left' && i > 0) { f.sheets.splice(i, 1); f.sheets.splice(i - 1, 0, sh); save(); renderFlow(); }
    if (a === 'right' && i < f.sheets.length - 1) { f.sheets.splice(i, 1); f.sheets.splice(i + 1, 0, sh); save(); renderFlow(); }
    if (a === 'del' && deleteSheet(f, sh)) closeDrawer();
    if (a === 'claim') { sh.by = shareName(); flowEdited(); renderFlow(); return openSheetMenu(); }
    if (a === 'unclaim') { delete sh.by; flowEdited(); renderFlow(); return openSheetMenu(); }
    if (a === 'savesheet') {
      const keep = o => JSON.parse(JSON.stringify(o || {}));
      const list = S.flowSaved = S.flowSaved || [], old = list.find(x => x.name === sh.name);
      const item = { id: old ? old.id : uid(), name: sh.name, start: sh.start, rows: sh.rows, cells: keep(sh.cells), star: keep(sh.star), head: keep(sh.head), widths: keep(sh.widths), saved: Date.now() };
      if (old) list[list.indexOf(old)] = item; else list.push(item);
      save(); renderFlow(); openSheetMenu(); toast(old ? `Updated the saved “${sh.name}” sheet` : `Saved “${sh.name}”. Add it from + Sheet.`);
    }
    const ds = e.target.closest('[data-delsaved]');
    if (ds) { undoable('Removed the saved sheet', ['flowSaved'], () => { S.flowSaved = (S.flowSaved || []).filter(x => x.id !== ds.dataset.delsaved); renderFlow(); openSheetMenu(); }); }
  };
}

function deleteSheet(f, sh) {
  if (!sh) return false;
  if (f.sheets.length === 1) { toast('A round needs at least one sheet'); return false; }
  undoable(`Deleted the ${sh.name} sheet`, ['flows'], () => {
    const i = f.sheets.indexOf(sh); f.sheets.splice(i, 1);
    if (ui.sheetId === sh.id || !f.sheets.some(x => x.id === ui.sheetId)) ui.sheetId = f.sheets[Math.max(0, i - 1)].id;
    save(); renderFlow();
  });
  return true;
}

// Extending an argument writes it again in the same team's next speech, on the same line
// (a 1NC argument extended shows up in the Block too). Un-extending takes the copy back out if it wasn't changed.
function extendCopies(f, sh, keys, on) {
  const F = fmt(f), vis = visCols(f, sh);
  for (const k of keys) {
    const [r, c] = k.split(':').map(Number), side = F.cols[c][1];
    const next = vis.find(x => x > c && F.cols[x][1] === side); if (next == null) continue;
    const t = cellText(sh, r, c);
    let rr = r; while (cellText(sh, rr, next).trim() && cellText(sh, rr, next) !== t) rr++;
    const k2 = cellKey(rr, next);
    if (on) { if (!cellText(sh, rr, next).trim()) { sh.cells[k2] = t; sh.rows = Math.max(sheetRows(sh), rr + 2); } }
    else if (cellText(sh, rr, next) === t) storeCell(sh, k2, '');
  }
}

/* ---------- wiring ---------- */
const gridEl = () => $('#gridScroll');
const curRows = () => sheetRows(curSheet(curFlow()));
const curCols = () => { const f = curFlow(); return visCols(f, curSheet(f)).length; };
const cellFromPoint = (x, y) => { for (const el of document.elementsFromPoint(x, y)) { const td = el.closest && el.closest('#v-flow td.fcell'); if (td) return td; } return null; };
// copy/paste through a hidden text box, so the browser's own Cut/Copy/Paste works in every browser
function clipBox() {
  let t = $('#fclip');
  if (!t) { t = document.createElement('textarea'); t.id = 'fclip'; t.className = 'fclip'; t.tabIndex = -1; t.setAttribute('aria-hidden', 'true'); document.body.append(t); }
  return t;
}
// ⌘ + arrow: jump to the edge of the writing, like Sheets
function jump(dr, dc) {
  const f = curFlow(), sh = curSheet(f), vis = visCols(f, sh), s = fsel();
  let r = s.br, c = s.bc; const rows = curRows(), cols = vis.length;
  const filled = (r, c) => !!cellText(sh, r, vis[c]).trim(), ok = (r, c) => r >= 0 && c >= 0 && r < rows && c < cols;
  const startFilled = filled(r, c), nextFilled = ok(r + dr, c + dc) && filled(r + dr, c + dc);
  if (startFilled && nextFilled) { while (ok(r + dr, c + dc) && filled(r + dr, c + dc)) { r += dr; c += dc; } }
  else { r += dr; c += dc; while (ok(r, c) && !filled(r, c)) { r += dr; c += dc; } if (!ok(r, c)) { r -= dr; c -= dc; } }
  return [Math.max(0, r), Math.max(0, c)];
}

/* ---------- Flow keys you can change (Flow settings → Keys) ---------- */
// A key is written like "Mod+Shift+8" (Mod is ⌘ on a Mac, Ctrl elsewhere). Letters and digits come from the key's
// place on the keyboard, so Alt/Option combinations still work on a Mac.
const FLOW_KEYS = [
  ['star', 'Star the selected boxes', 'Mod+Shift+8'],
  ['drop', 'Mark dropped', 'Mod+D'],
  ['ext', 'Extend into the next speech', 'Mod+E'],
  ['down5', 'Move 5 boxes down', 'Alt+ArrowDown'],
  ['up5', 'Move 5 boxes up', 'Alt+ArrowUp'],
  ['space5', 'Add 5 empty lines below', 'Alt+Shift+ArrowDown'],
  ['newsheet', 'Add a sheet', 'Alt+Shift+N'],
  ['prevsheet', 'Previous sheet', 'Mod+['],
  ['nextsheet', 'Next sheet', 'Mod+]'],
  ['group', 'Group several responses to one argument', 'Mod+G'],
  ['answer', 'Answer this argument (again adds another response; on a reply, jumps back)', 'Mod+Shift+G'],
  ['blocks', 'Suggest blocks from your Files for this argument', 'Mod+Shift+B'],
  ['speech', 'Send to your speech doc (CardMirror, or Docs’)', '~'],
];
function keyCombo(e) {
  let key = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.code === 'Backquote' ? '~' : e.key;
  if (['Shift', 'Control', 'Alt', 'Meta', 'OS', 'CapsLock'].includes(key)) return '';
  if (key === ' ') key = 'Space'; else if (key.length === 1) key = key.toUpperCase();
  return [(e.metaKey || e.ctrlKey) && 'Mod', e.altKey && 'Alt', e.shiftKey && key !== '~' && 'Shift', key].filter(Boolean).join('+');
}
const flowKeyMap = () => { const set = S.settings.flowKeys || {}; return Object.fromEntries(FLOW_KEYS.map(([id, , d]) => [id, set[id] === undefined ? d : set[id]])); };
function flowKeyAction(e) {
  const c = keyCombo(e); if (!c) return null;
  const m = flowKeyMap(); return Object.keys(m).find(id => m[id] && m[id] === c) || null;
}
function keyLabel(c) {
  if (!c) return 'none';
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const names = { Mod: mac ? '⌘' : 'Ctrl', Alt: mac ? '⌥' : 'Alt', Shift: '⇧', ArrowDown: '↓', ArrowUp: '↑', ArrowLeft: '←', ArrowRight: '→', Enter: '↵', Space: 'Space' };
  return c.split('+').map(x => names[x] || x).join(mac ? '' : '+');
}
const fkey = id => keyLabel(flowKeyMap()[id]);
function runFlowKey(id) {
  const f = curFlow(), sh = curSheet(f), s = fsel();
  if (id === 'star' || id === 'ext') return tool(id);
  if (id === 'drop') return toggleDropQuick();
  if (id === 'down5' || id === 'up5') return select(s.ar + (id === 'down5' ? 5 : -5), s.ac);
  if (id === 'space5') {
    const { r1 } = fRange(); pushUndo(sh); insertRows(sh, r1 + 1, 5); flowEdited(); rerenderGrid(); select(r1 + 1, s.ac); return announce('Added 5 empty lines');
  }
  if (id === 'newsheet') { const d = $('#v-flow .addmenu'); if (!d) return; d.open = true; const b = d.querySelector('[data-addsheet]'); b && b.focus(); return; }
  if (id === 'prevsheet' || id === 'nextsheet') {
    const i = f.sheets.findIndex(x => x.id === sh.id), n = f.sheets.length, to = f.sheets[(i + (id === 'nextsheet' ? 1 : -1) + n) % n];
    if (!to || to.id === sh.id) return; ui.sheetId = to.id; renderFlow(); gridEl() && gridEl().focus({ preventScroll: true }); return announce(to.name);
  }
  if (id === 'group') return groupResponses(sh, s);
  if (id === 'answer') return answerArg(f, sh, s);
  if (id === 'blocks') return suggestBlocks();
  if (id === 'speech') return sendToSpeech();
}
// Answer the argument you're on in the next speech. Again on the same argument adds another response below the last
// one (a new line, so the next subpoint and its answers move down with it). An argument with subpoints, as lines in one
// box or as several boxes selected down one speech, gets a response line for each.
function answerArg(f, sh, s) {
  const vis = visCols(f, sh), { r0, r1, c0, c1 } = fRange(), c = vis[s.ac], k = cellKey(s.ar, c), has = (r, x) => !!cellText(sh, r, x).trim();
  if (r1 > r0 && c0 === c1) { // several subpoints selected: one response each, on its own line
    if (c0 >= vis.length - 1) return toast('That’s the last speech: nothing comes after it');
    if (sheetLocked(f, sh)) return;
    const nc = vis[c0 + 1], rows = []; for (let r = r0; r <= r1; r++) if (has(r, vis[c0]) && !sh.ans[cellKey(r, nc)]) rows.push(r);
    if (!rows.length) return toast('Those are answered already');
    pushUndo(sh); rows.forEach(r => { sh.ans[cellKey(r, nc)] = 1; }); flowEdited(); rerenderGrid();
    select(rows[0], c0 + 1); announce(`Answering ${rows.length} subpoints`); return startEdit();
  }
  if (sh.ans[k] && s.ac > 0) return select(s.ar - ansUp(sh.ans[k]), s.ac - 1); // a reply: back to what it answers
  if (!has(s.ar, c)) return toast('Pick an argument with writing in it first');
  if (s.ac >= vis.length - 1) return toast('That’s the last speech: nothing comes after it');
  if (sheetLocked(f, sh)) return;
  const nc = vis[s.ac + 1], reps = ansReplies(sh, s.ar, nc), what = cellText(sh, s.ar, c).split('\n')[0].slice(0, 60);
  const subs = cellText(sh, s.ar, c).split('\n').map(x => x.trim()).filter(Boolean);
  pushUndo(sh);
  if (!reps.length && subs.length > 1 && !has(s.ar, nc)) { // subpoints written in one box: a response line for each
    subs.forEach((x, i) => { const row = s.ar + i; if (i && vis.some(v => has(row, v))) insertRows(sh, row, 1); sh.ans[cellKey(row, nc)] = 1 + i; });
    flowEdited(); rerenderGrid(); select(s.ar, s.ac + 1); announce(`${subs.length} responses to ${what}`); return startEdit();
  }
  let row = s.ar;
  if (reps.length) { row = reps[reps.length - 1] + 1; if (vis.some(v => has(row, v))) insertRows(sh, row, 1); }
  sh.ans[cellKey(row, nc)] = 1 + row - s.ar;
  flowEdited(); rerenderGrid(); select(row, s.ac + 1);
  announce(reps.length ? `Response ${reps.length + 1} to ${what}` : 'Answering ' + what);
  return startEdit();
}
/* ---------- Flow look: colors and font (Flow settings → Look) ---------- */
const FLOW_STYLES = [['', 'Classic'], ['modern', 'Modern'], ['excel', 'Spreadsheet (like Excel)'], ['paper', 'Legal pad'], ['compact', 'Compact'], ['terminal', 'Terminal'], ['ink', 'High contrast ink']];
const FLOW_COLORS = [['aff', 'Aff'], ['neg', 'Neg'], ['star', 'Star'], ['drop', 'Dropped'], ['ext', 'Extended']];
const FLOW_FONTS = [['', 'Podium (default)', ''], ['mono', 'Monospace', 'var(--mono)'], ['sans', 'Sans serif', 'system-ui,-apple-system,"Segoe UI",Arial,sans-serif'],
  ['serif', 'Serif', 'Georgia,"Times New Roman",serif'], ['calibri', 'Calibri (like Verbatim)', 'Calibri,Carlito,Arial,sans-serif']];
function flowColorNow(k) {
  const el = $('#v-flow') || document.documentElement, v = getComputedStyle(el).getPropertyValue('--' + k).trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  const m = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i); return m ? '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3] : '#000000';
}
// the Flow's style: yours if you picked one ('plain' = Classic), otherwise the one that matches the app's style
const flowStyleNow = () => { const f = S.settings.flowStyle; if (f) return f === 'plain' ? '' : f; return ({ modern: 'modern', soft: 'modern', future: 'modern', paper: 'paper', terminal: 'terminal' })[typeof uiPack === 'function' ? uiPack() : ''] || ''; };
function applyFlowLook() {
  const el = $('#v-flow'); if (!el) return;
  const c = S.settings.flowColors || {}, dark = document.documentElement.dataset.theme === 'dark';
  for (const [k] of FLOW_COLORS) { const v = c[k] && (c[k][dark ? 'dark' : 'light'] || c[k].light); if (v) el.style.setProperty('--' + k, v); else el.style.removeProperty('--' + k); }
  if (c.drop) el.style.setProperty('--drop-bg', `color-mix(in srgb,${(c.drop[dark ? 'dark' : 'light'] || c.drop.light)} ${dark ? 12 : 7}%,transparent)`); else el.style.removeProperty('--drop-bg');
  el.classList.toggle('noheads', S.settings.flowHeads === false);
  const fst = flowStyleNow();
  for (const [k] of FLOW_STYLES) if (k) el.classList.toggle('fs-' + k, fst === k);
  const font = (FLOW_FONTS.find(x => x[0] === S.settings.flowFont) || FLOW_FONTS[0])[2];
  if (font) el.style.setProperty('--ffont', font); else el.style.removeProperty('--ffont');
}

function onGridKey(e) {
  if (e.target.id !== 'gridScroll' || e.isComposing) return;
  const s = fsel(), mod = e.metaKey || e.ctrlKey, k = e.key;
  const handled = () => { e.preventDefault(); e.stopPropagation(); };
  const mk = macroKey(e);
  if (mk !== undefined) {
    handled(); if (!mk || !mk.text) return toast('No macro on that key yet. Add one under Macros.');
    const f = curFlow(), sh = curSheet(f), cur = sh.cells[cellKey(s.ar, visCols(f, sh)[s.ac])] || '';
    return startEdit((cur ? cur.replace(/\s+$/, '') + ' ' : '') + mk.text);
  }
  const fk = flowKeyAction(e); if (fk) { handled(); return runFlowKey(fk); }
  const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (arrows[k]) {
    handled(); const [dr, dc] = arrows[k];
    if (mod) { const [r, c] = jump(dr, dc); return select(r, c, e.shiftKey); }
    return e.shiftKey ? select(s.br + dr, s.bc + dc, true) : select(s.ar + dr, s.ac + dc);
  }
  if (mod && !e.altKey) {
    const kl = k.toLowerCase();
    if (kl === 'z') { handled(); return undoRedo(e.shiftKey); }
    if (kl === 'y') { handled(); return undoRedo(true); }
    if (kl === 'a') { handled(); Object.assign(s, { ar: 0, ac: 0, br: curRows() - 1, bc: curCols() - 1 }); return paintSel(false); }
    if (k === 'Enter' && e.shiftKey) { handled(); return tool('rowabove'); }
    if (k === 'Enter') { handled(); return lineBelow(curSheet(curFlow()), s); }
    if ((k === 'Backspace' || k === 'Delete') && e.shiftKey) { handled(); return tool('rowdel'); }
    if (kl === 'c' || kl === 'x') {
      e.stopPropagation(); // let the browser copy from the hidden box
      const t = clipBox(); t.value = toTSV(); t.focus(); t.select();
      setTimeout(() => { if (kl === 'x') clearRange(); gridEl() && gridEl().focus({ preventScroll: true }); }, 0);
      return;
    }
    if (kl === 'v' && e.shiftKey) { handled(); return pasteFromDoc(); }
    if (kl === 'v') { e.stopPropagation(); const t = clipBox(); t.value = ''; t.focus(); return; } // the paste lands in the hidden box
    return;
  }
  if (k === 'Enter' || k === 'F2') { handled(); return e.shiftKey && k === 'Enter' ? select(s.ar - 1, s.ac) : startEdit(); }
  if (k === 'Tab') { handled(); return select(s.ar, s.ac + (e.shiftKey ? -1 : 1)); }
  if (k === 'Delete' || k === 'Backspace') { handled(); return clearRange(); }
  if (k === 'Escape') { if (s.ar !== s.br || s.ac !== s.bc) { handled(); select(s.ar, s.ac); } return; }
  if (k === 'Home') { handled(); return select(s.ar, 0, e.shiftKey); }
  if (k === 'End') { handled(); return select(s.ar, curCols() - 1, e.shiftKey); }
  if (k === 'PageDown' || k === 'PageUp') { handled(); return select(s.ar + (k === 'PageDown' ? 15 : -15), s.ac, e.shiftKey); }
  if (k.length === 1 && !e.altKey) { handled(); return startEdit(k); }
  if (k === 'Process' || k === 'Unidentified' || k === 'Dead') { e.stopPropagation(); startEdit(); } // accents and other keyboards: let the browser type into the box
}

function onEditKey(e) {
  const ed = ui.fedit; if (!ed || !e.target.classList.contains('ct') || e.isComposing) return;
  const k = e.key, mod = e.metaKey || e.ctrlKey, sh = curSheet(curFlow()), s = fsel();
  e.stopPropagation();
  const mk = macroKey(e);
  if (mk !== undefined) { e.preventDefault(); if (mk && mk.text) document.execCommand('insertText', false, mk.text); return; }
  const fk = flowKeyAction(e);
  if (fk && /^(Mod|Alt)\+/.test(flowKeyMap()[fk])) { e.preventDefault(); commitEdit(); return runFlowKey(fk); }
  if (k === ' ' && !mod && !e.altKey && expandInBox(e.target, ' ')) { e.preventDefault(); return; }
  if ((k === 'Enter' || k === 'Tab') && !e.shiftKey) expandInBox(e.target);
  if (k === 'Enter' && (e.altKey || e.shiftKey) && !mod) { if (e.altKey) { e.preventDefault(); document.execCommand('insertLineBreak') || document.execCommand('insertText', false, '\n'); } return; }
  if (k === 'Enter' && mod && e.shiftKey) { e.preventDefault(); commitEdit(); return tool('rowabove'); }
  if (k === 'Enter' && mod) { e.preventDefault(); commitEdit(); return lineBelow(sh, s); }
  if (k === 'Enter') { e.preventDefault(); const wrote = !!readCell(e.target).trim(); commitEdit(); return enterDown(sh, s, wrote); }
  if (k === 'Tab') { e.preventDefault(); commitEdit(); return select(s.ar, s.ac + (e.shiftKey ? -1 : 1)); }
  if (k === 'Escape') { e.preventDefault(); return cancelEdit(); }
  if (mod && !e.altKey) {
    const kl = k.toLowerCase();
    return;
  }
  const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (arrows[k] && !e.shiftKey) {
    // typed straight into a box: arrows leave it, like Sheets. Opened with Enter: arrows move the caret until it hits the edge.
    const [dr, dc] = arrows[k], edge = ed.quick || ((dr < 0 || dc < 0) ? caretAt(e.target, false) : caretAt(e.target, true));
    if (!edge || (!ed.quick && dc)) return;
    e.preventDefault(); commitEdit(); return select(s.ar + dr, s.ac + dc);
  }
}

function bindGridPointer(v) {
  let drag = null;
  v.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const g = gridEl(); if (!g || !g.contains(e.target)) return;
    const f = curFlow(), sh = curSheet(f), s = fsel();
    // resize a column
    const rz = e.target.closest('.rsz');
    if (rz) {
      e.preventDefault(); const th = rz.closest('th'), col = th.closest('table').querySelectorAll('col')[+th.dataset.vc + 1];
      const zoom = th.getBoundingClientRect().width / th.offsetWidth || 1;
      drag = { kind: 'rsz', c: +rz.dataset.rsz, col, x: e.clientX, w: th.offsetWidth, zoom }; rz.setPointerCapture(e.pointerId); return;
    }
    // drag a selection's edge to move it
    if (e.target.classList.contains('fe')) {
      e.preventDefault(); const td = cellFromPoint(e.clientX, e.clientY);
      const { r0, r1, c0, c1 } = fRange(), r = td ? +td.dataset.r : r0, c = td ? +td.dataset.vc : c0;
      drag = { kind: 'move', r: Math.min(Math.max(r, r0), r1), c: Math.min(Math.max(c, c0), c1), dr: 0, dc: 0 };
      e.target.setPointerCapture(e.pointerId); g.classList.add('moving'); return;
    }
    if (ui.fedit) { const td = e.target.closest('td.fcell'); if (td && +td.dataset.r === ui.fedit.r && +td.dataset.vc === ui.fedit.vc) return; commitEdit(true); }
    const corner = e.target.closest('th.corner'), colh = e.target.closest('thead th[data-vc]'), rowh = e.target.closest('th.rn'), td = e.target.closest('td.fcell');
    if (!corner && !colh && !rowh && !td) return;
    e.preventDefault(); g.focus({ preventScroll: true });
    if (corner) { Object.assign(s, { ar: 0, ac: 0, br: curRows() - 1, bc: curCols() - 1 }); paintSel(false); return; }
    if (colh) { const vc = +colh.dataset.vc; if (e.shiftKey) Object.assign(s, { ar: 0, br: curRows() - 1, bc: vc }); else Object.assign(s, { ar: 0, br: curRows() - 1, ac: vc, bc: vc }); paintSel(false); drag = { kind: 'cols' }; return; }
    if (rowh) { const r = +rowh.dataset.vr; if (e.shiftKey) Object.assign(s, { ac: 0, bc: curCols() - 1, br: r }); else Object.assign(s, { ar: r, br: r, ac: 0, bc: curCols() - 1 }); paintSel(false); drag = { kind: 'rows' }; return; }
    select(+td.dataset.r, +td.dataset.vc, e.shiftKey); drag = { kind: 'sel' };
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    const g = gridEl(); if (!g) { drag = null; return; }
    if (drag.kind === 'rsz') { const w = Math.max(90, Math.min(700, Math.round(drag.w + (e.clientX - drag.x) / drag.zoom))); drag.col.style.width = w + 'px'; drag.wNow = w; paintSel(false); return; }
    // scroll when dragging past the edge
    const b = g.getBoundingClientRect();
    if (e.clientY > b.bottom - 24) g.scrollTop += 18; else if (e.clientY < b.top + 40) g.scrollTop -= 18;
    if (e.clientX > b.right - 24) g.scrollLeft += 18; else if (e.clientX < b.left + 50) g.scrollLeft -= 18;
    const td = cellFromPoint(Math.min(Math.max(e.clientX, b.left + 50), b.right - 4), Math.min(Math.max(e.clientY, b.top + 40), b.bottom - 4));
    if (!td) return;
    const r = +td.dataset.r, vc = +td.dataset.vc, s = fsel();
    if (drag.kind === 'sel') { if (s.br !== r || s.bc !== vc) select(r, vc, true); }
    else if (drag.kind === 'cols') { if (s.bc !== vc) { s.bc = vc; paintSel(false); } }
    else if (drag.kind === 'rows') { if (s.br !== r) { s.br = r; paintSel(false); } }
    else if (drag.kind === 'move') {
      const { r0, r1, c0, c1 } = fRange();
      drag.dr = Math.max(-r0, r - drag.r); drag.dc = Math.max(-c0, Math.min(vc - drag.c, curCols() - 1 - c1));
      const gh = $('#fghost');
      if (drag.dr || drag.dc) { gh.hidden = false; placeBox(gh, r0 + drag.dr, Math.min(r1 + drag.dr, curRows() - 1), c0 + drag.dc, c1 + drag.dc); } else gh.hidden = true;
    }
  });
  const end = () => {
    if (!drag) return;
    const d = drag; drag = null;
    const g = gridEl(); g && g.classList.remove('moving');
    if (d.kind === 'rsz' && d.wNow) { const sh = curSheet(curFlow()); sh.widths[d.c] = d.wNow; save(); }
    if (d.kind === 'move') { const gh = $('#fghost'); if (gh) gh.hidden = true; if (d.dr || d.dc) moveRange(d.dr, d.dc); }
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  v.addEventListener('dblclick', e => {
    if (e.target.closest('[data-shname]')) return;
    if (e.target.closest('[data-sheet]')) return openSheetMenu();
    if (e.target.classList && e.target.classList.contains('sheettabs')) return quickSheet(); // the empty space after the tabs
    if (e.target.closest('.rsz')) { const th = e.target.closest('th'), sh = curSheet(curFlow()); delete sh.widths[e.target.dataset.rsz]; save(); rerenderGrid(); return; }
    const pb = e.target.closest('[data-fa=prepA],[data-fa=prepN]'); if (pb) return correctPrep(pb.dataset.fa.slice(4));
    const th = e.target.closest('.fgrid thead th[data-vc]'); if (th) return renameCol(+th.dataset.vc);
    const td = e.target.closest('td.fcell'); if (!td || ui.fedit) return;
    select(+td.dataset.r, +td.dataset.vc); startEdit();
  });
}

(function bindFlow() {
  const v = $('#v-flow');
  // the More and Add sheet menus close when you pick something, click elsewhere or press Esc
  document.addEventListener('click', e => { const keep = e.target.closest('details.fmenu'); const picked = e.target.closest('.fmenul button'); $$('details.fmenu[open]').forEach(d => { if (d !== keep || picked) d.open = false; }); }, true);
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const d = $('details.fmenu[open]'); if (d) { e.stopPropagation(); d.open = false; d.querySelector('summary').focus(); } }, true);
  v.addEventListener('click', e => {
    const fa = e.target.closest('[data-fa]')?.dataset.fa;
    if (fa === 'new') return openRoundForm();
    if (fa === 'details') return openRoundForm(curFlow());
    if (fa === 'manage') return openManage('flows');
    if (fa === 'clearflow') return clearFlow(curFlow());
    if (fa === 'live' && typeof liveOpen === 'function') return liveOpen('flow', curFlow()?.id);
    if (fa === 'xlsx') return downloadXlsx();
    if (fa === 'savefolder') return openFolderSettings();
    if (fa === 'dropbox') return saveFlowDropbox();
    if (fa === 'sheetmenu' || fa === 'savesheet' || fa === 'delsheet') {
      e.target.closest('details') && (e.target.closest('details').open = false);
      if (fa === 'delsheet') { const f = curFlow(); return deleteSheet(f, curSheet(f)); }
      openSheetMenu(); if (fa === 'savesheet') { const b = drawer.querySelector('[data-a=savesheet]'); b && b.click(); } return;
    }
    if (fa === 'popout') return popOut();
    if (fa === 'fsettings') return openFlowSettings();
    if (fa === 'share') return openShare();
    if (fa === 'sample') { e.target.closest('details') && (e.target.closest('details').open = false); return sampleRound(); }
    if (fa === 'beside') { e.target.closest('details') && (e.target.closest('details').open = false); return pickBeside(); }
    if (fa === 'print') { e.target.closest('details') && (e.target.closest('details').open = false); return printFlow(); }
    if (fa === 'summary') { e.target.closest('details') && (e.target.closest('details').open = false); return openRoundSummary(curFlow()); }
    if (fa === 'upload') return openDocFlow();
    if (fa === 'importxl') return openFlowImport();
    if (fa === 'go') return ui.ft && ui.ft.running && ui.ft.kind === 'speech' ? ftPause() : ftStart('speech');
    if (fa === 'reset') { if (ui.ft && ui.ft.kind === 'speech') { ftPause(); ui.ft = null; } ftPaint(); return; }
    if (fa === 'next') return setSpeech((curFlow().cur || 0) + 1);
    if (fa === 'prepA' || fa === 'prepN') { const k = fa.slice(4); return ui.ft && ui.ft.running && ui.ft.kind === k ? ftPause() : ftStart(k); }
    const ft = e.target.closest('[data-ft]'); if (ft) { tool(ft.dataset.ft); const g = gridEl(); g && g.focus({ preventScroll: true }); return; }
    const sp = e.target.closest('[data-sp]'); if (sp) { const bar = sp.closest('.speechbar'); if (sp.classList.contains('on')) return void bar.classList.toggle('spshut'); return setSpeech(+sp.dataset.sp); }
    const ds = e.target.closest('[data-delsheet]'); if (ds) { const f = curFlow(); deleteSheet(f, f.sheets.find(x => x.id === ds.dataset.delsheet)); return; }
    if (e.target.closest('[data-shname]')) { if (Date.now() - (ui.tabSwitched || 0) < 500) { ui.tabSwitched = 0; e.target.blur(); openSheetMenu(); } return; } // second click of a double-click that switched tabs
    const st = e.target.closest('[data-sheet]'); if (st) { if (st.dataset.sheet === ui.sheetId && Date.now() - (ui.tabSwitched || 0) < 500) { ui.tabSwitched = 0; return openSheetMenu(); } if (ui.sheetId !== st.dataset.sheet) ui.tabSwitched = Date.now(); ui.sheetId = st.dataset.sheet; renderFlow(); return; }
    const asv = e.target.closest('[data-addsaved]');
    if (asv) {
      const f = curFlow(), x = (S.flowSaved || []).find(y => y.id === asv.dataset.addsaved); if (!x) return;
      let name = x.name, k = 2; while (f.sheets.some(s => s.name === name)) name = x.name + ' ' + k++;
      const sh = Object.assign(newSheet(name, x.start), JSON.parse(JSON.stringify({ rows: x.rows || 30, cells: x.cells || {}, star: x.star || {}, head: x.head || {}, widths: x.widths || {} })));
      f.sheets.push(sh); ui.sheetId = sh.id; flowEdited(); save(); renderFlow(); gridEl().focus(); return;
    }
    if (e.target.closest('[data-quicksheet]')) return quickSheet();
    const as = e.target.closest('[data-addsheet]');
    if (as) {
      const f = curFlow(), base = as.dataset.addsheet; let name = base === 'Advantage' ? 'Advantage 1' : base, k = 2;
      while (f.sheets.some(s => s.name === name)) name = base + ' ' + k++;
      const sh = newSheet(name, as.dataset.start); f.sheets.push(sh); ui.sheetId = sh.id; save(); renderFlow();
      gridEl().focus(); return;
    }
    const sec = e.target.closest('[data-dpsec]'), min = e.target.closest('[data-dpmin]');
    if (sec || min) {
      if (sec) { const shut = S.settings.flowPanelShut = S.settings.flowPanelShut || {}; shut[sec.dataset.dpsec] = !shut[sec.dataset.dpsec]; }
      else S.settings.flowPanelMin = !S.settings.flowPanelMin;
      save(); const p = $('#dropPanel'); paintPanel(curFlow()); p.classList.toggle('min', !!S.settings.flowPanelMin);
      const again = $(sec ? `[data-dpsec="${sec.dataset.dpsec}"]` : '[data-dpmin]', p); if (again) again.focus();
      paintSel(false); return;
    }
    const go = e.target.closest('[data-go]');
    if (go) { const [sid, r, c] = go.dataset.go.split(':'); ui.sheetId = sid; renderFlow(); select(+r, +c); gridEl().focus({ preventScroll: true }); }
  });
  v.addEventListener('change', e => { if (e.target.id === 'flowSel') { ui.flowId = e.target.value; ui.sheetId = null; if (ui.ft && !ui.ft.running) ui.ft = null; renderFlow(); } });
  v.addEventListener('keydown', e => {
    if (e.target.id === 'gridScroll') return onGridKey(e);
    if (e.target.classList.contains('ct')) return onEditKey(e);
    if (e.target.matches('[data-shname]')) {
      if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); const g = gridEl(); g && g.focus({ preventScroll: true }); }
      if (e.key === 'Escape') { const sh = curSheet(curFlow()); e.target.value = sh.name; e.target.blur(); }
      e.stopPropagation();
    }
  });
  v.addEventListener('change', e => {
    if (!e.target.matches('[data-shname]')) return;
    const f = curFlow(), sh = curSheet(f), n = e.target.value.trim();
    if (n && n !== sh.name) { sh.name = n; flowEdited(); }
    renderFlow();
  });
  v.addEventListener('input', e => {
    const el = e.target;
    if (el.matches('[data-shname]')) { el.size = Math.max(4, el.value.length); return; }
    if (el.classList.contains('ct') && ui.fedit) {
      const sh = editSheet(), t = readCell(el);
      if (sh) { if (t) sh.cells[ui.fedit.k] = t; else delete sh.cells[ui.fedit.k]; }
      flowEdited();
    }
  });
  v.addEventListener('focusout', e => {
    // clicking away from a box you're writing in saves it, like Sheets
    if (e.target.classList.contains('ct') && ui.fedit && !v.contains(e.relatedTarget)) setTimeout(() => { if (ui.fedit && !document.activeElement.closest('#v-flow')) commitEdit(true); }, 0);
  });
  v.addEventListener('paste', e => {
    if (e.target.classList && e.target.classList.contains('ct')) { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n')); }
  });
  document.addEventListener('paste', e => {
    if (e.target.id !== 'fclip') return;
    e.preventDefault(); const text = e.clipboardData.getData('text/plain');
    gridEl() && gridEl().focus({ preventScroll: true });
    if (text) pasteTSV(text);
  });
  v.addEventListener('contextmenu', e => {
    const tab = e.target.closest('.stab[data-sheet]');
    if (tab) { e.preventDefault(); if (ui.fedit) commitEdit(); return tabCtxMenu(e.clientX, e.clientY, tab.dataset.sheet); }
    const td = e.target.closest('td.fcell'), rn = e.target.closest('th.rn'); if (!td && !rn) return;
    e.preventDefault(); if (ui.fedit) commitEdit();
    const s = fsel(), { r0, r1, c0, c1 } = fRange();
    if (td) { const r = +td.dataset.r, vc = +td.dataset.vc; if (r < r0 || r > r1 || vc < c0 || vc > c1) select(r, vc); }
    else { const r = +rn.dataset.vr; if (r < r0 || r > r1) { Object.assign(s, { ar: r, ac: 0, br: r, bc: curCols() - 1 }); paintSel(false); } }
    flowCtxMenu(e.clientX, e.clientY);
  });
  // drag a sheet's tab left or right to move it
  v.addEventListener('dragstart', e => { const t = e.target.closest && e.target.closest('.stab[data-sheet]'); if (!t || e.target.closest('input')) return; ui.tabDrag = t.dataset.sheet; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', t.textContent.trim()); } catch { } t.classList.add('dragging'); });
  v.addEventListener('dragover', e => { if (!ui.tabDrag) return; const t = e.target.closest('.stab[data-sheet]'); if (!t) return; e.preventDefault(); const r = t.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2; $$('.stab', v).forEach(x => x.classList.remove('dropl', 'dropr')); if (t.dataset.sheet !== ui.tabDrag) t.classList.add(after ? 'dropr' : 'dropl'); });
  v.addEventListener('drop', e => {
    if (!ui.tabDrag) return; const t = e.target.closest('.stab[data-sheet]'); e.preventDefault();
    const f = curFlow(), from = f.sheets.findIndex(x => x.id === ui.tabDrag); ui.tabDrag = null;
    if (!t || from < 0 || t.dataset.sheet === f.sheets[from].id) return renderFlow();
    const r = t.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2, [moved] = f.sheets.splice(from, 1);
    let to = f.sheets.findIndex(x => x.id === t.dataset.sheet) + (after ? 1 : 0); f.sheets.splice(to, 0, moved); flowEdited(); renderFlow();
  });
  v.addEventListener('dragend', () => { if (ui.tabDrag) { ui.tabDrag = null; } $$('.stab', v).forEach(x => x.classList.remove('dragging', 'dropl', 'dropr')); });
  bindGridPointer(v);
})();

/* ---------- changing the event of a round ---------- */
// Boxes follow their speech by name (1NC stays 1NC); speeches the new event doesn't have keep their place.
function changeFormat(f, nf) {
  const oldCols = fmt(f).cols, newCols = FLOW_FORMATS[nf].cols;
  const to = oldCols.map((c, i) => { let j = newCols.findIndex(x => x[0] === c[0]); if (j < 0) j = newCols.findIndex(x => (x[2] || []).includes(c[0]) || (c[2] || []).includes(x[0])); return j > -1 ? j : Math.min(i, newCols.length - 1); });
  for (const sh of f.sheets) {
    normSheet(sh);
    for (const m of MAPS) {
      const out = {};
      for (const [k, v] of Object.entries(sh[m])) {
        const [r, c] = k.split(':').map(Number), k2 = cellKey(r, to[c] ?? c);
        out[k2] = m === 'cells' && out[k2] ? out[k2] + '\n' + v : v;
      }
      sh[m] = out;
    }
    const w = {}; for (const [c, v] of Object.entries(sh.widths)) w[to[c] ?? c] = v; sh.widths = w;
  }
  const curName = (fmt(f).speeches[f.cur || 0] || [])[0];
  f.format = nf; f.prep = {}; f.layout = 2;
  const ci = FLOW_FORMATS[nf].speeches.findIndex(x => x[0] === curName);
  f.cur = ci > -1 ? ci : Math.min(f.cur || 0, FLOW_FORMATS[nf].speeches.length);
  if (ui.ft && ui.ft.flowId === f.id) { if (ui.ft.running) ftPause(); ui.ft = null; }
}

/* ---------- pop-out timer ---------- */
// A small always-on-top window (Picture-in-Picture in Chrome and Edge; a popup elsewhere)
// that shows and runs the same speech and prep timer.
let popWin = null;
async function popOut() {
  if (popWin && !popWin.closed) { popWin.focus(); return; }
  let w = null;
  try { if (window.documentPictureInPicture) w = await documentPictureInPicture.requestWindow({ width: 320, height: 210 }); } catch { }
  if (!w) w = window.open('', 'podium-timer', 'popup,width=340,height=240');
  if (!w) return toast('Your browser blocked the pop-out window');
  popWin = w;
  const cs = getComputedStyle(document.documentElement), fg = cs.getPropertyValue('--fg').trim() || '#000', bg = cs.getPropertyValue('--bg').trim() || '#fff';
  const d = w.document;
  d.title = 'Podium timer';
  d.head.innerHTML = `<meta charset="utf-8"><style>
    *{box-sizing:border-box}html,body{margin:0;height:100%;background:${bg};color:${fg};font:12px ui-monospace,"SF Mono",Menlo,Consolas,monospace}
    body{display:flex;flex-direction:column;justify-content:center;gap:8px;padding:12px 14px}
    #pc{font:600 54px/1 ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-variant-numeric:tabular-nums;letter-spacing:.02em}
    #pc.low{text-decoration:underline;text-decoration-thickness:4px;text-underline-offset:8px}
    #pc.flash{animation:f .4s steps(2) 6}@keyframes f{50%{background:${fg};color:${bg}}}
    #pl{text-transform:uppercase;letter-spacing:.1em;font-size:10px;opacity:.75}
    .r{display:flex;gap:5px;flex-wrap:wrap}
    button{font:11px inherit;font-family:inherit;border:1px solid ${fg};background:${bg};color:${fg};padding:5px 9px;cursor:pointer}
    button.solid,button.on{background:${fg};color:${bg}}
    button:focus-visible{outline:2px solid #1a73e8;outline-offset:2px}
  </style>`;
  d.body.innerHTML = `<div id="pl"></div><div id="pc" aria-live="off"></div>
    <div class="r"><button class="solid" id="pgo" data-p="go">Start</button><button data-p="reset">Reset</button><button data-p="next">Next ›</button></div>
    <div class="r"><button id="pa" data-p="prepA"></button><button id="pn" data-p="prepN"></button></div>`;
  d.body.addEventListener('click', e => { const a = e.target.closest('[data-p]')?.dataset.p; if (a) timerAction(a); });
  d.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); timerAction('go'); } });
  w.addEventListener('pagehide', () => { popWin = null; });
  popPaint();
}
function timerAction(a) {
  const f = curFlow(); if (!f) return;
  if (a === 'go') return ui.ft && ui.ft.running && ui.ft.kind === 'speech' ? ftPause() : ftStart('speech');
  if (a === 'reset') { if (ui.ft && ui.ft.kind === 'speech') { ftPause(); ui.ft = null; } return ftPaint(); }
  if (a === 'next') { setSpeech((f.cur || 0) + 1); return ftPaint(); }
  if (a === 'prepA' || a === 'prepN') { const k = a.slice(4); return ui.ft && ui.ft.running && ui.ft.kind === k ? ftPause() : ftStart(k); }
}
function popPaint() {
  if (!popWin || popWin.closed) return;
  const d = popWin.document, q = id => d.getElementById(id); if (!q('pc')) return;
  const f = curFlow();
  if (!f) { q('pc').textContent = '–'; q('pl').textContent = 'No round'; return; }
  const t = ui.ft && ui.ft.flowId === f.id ? ui.ft : null, prep = t && t.kind !== 'speech', SN = sideNames(f);
  q('pc').textContent = mmss(prep ? t.left : ftLeft(f));
  q('pl').textContent = (prep ? SN[t.kind === 'A' ? 0 : 1] + ' prep' : ftLabel(f)) + ' · ' + flowTitle(f);
  q('pc').classList.toggle('low', !!t && t.left <= 30);
  if (t && t.left <= 0 && !t.running && !q('pc').dataset.done) { q('pc').dataset.done = 1; q('pc').classList.add('flash'); setTimeout(() => q('pc') && q('pc').classList.remove('flash'), 2400); }
  if (t && t.left > 0) delete q('pc').dataset.done;
  q('pgo').textContent = t && t.running && t.kind === 'speech' ? 'Pause' : 'Start';
  const P = fmt(f).prep * 60, pr = f.prep || {};
  q('pa').hidden = q('pn').hidden = !P;
  q('pa').innerHTML = `${SN[0]} prep <b>${mmss(pr.A ?? P)}</b>`; q('pn').innerHTML = `${SN[1]} prep <b>${mmss(pr.N ?? P)}</b>`;
  q('pa').classList.toggle('on', !!t && t.running && t.kind === 'A'); q('pn').classList.toggle('on', !!t && t.running && t.kind === 'N');
  popWin.document.title = mmss(prep ? t.left : ftLeft(f)) + ' · Podium timer';
}

/* ---------- flowing a speech doc ---------- */
// Reads a .docx (Verbatim or any Word file) in the browser: block headings become sheets,
// tags become one box each (with the author and year from the cite), analytics are kept,
// and card text is skipped.
async function readZip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), td = new TextDecoder();
  let e = buf.byteLength - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That file isn’t a Word .docx');
  const n = dv.getUint16(e + 10, true), files = {}; let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    files[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), at: dv.getUint32(p + 42, true) };
    p += 46 + nl + xl + cl;
  }
  return async name => {
    const x = files[name]; if (!x) return null;
    const start = x.at + 30 + dv.getUint16(x.at + 26, true) + dv.getUint16(x.at + 28, true), data = u8.subarray(start, start + x.size);
    if (x.method === 0) return td.decode(data);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}
const WNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
async function docParagraphs(file) {
  if (/\.(txt|md)$/i.test(file.name)) return (await file.text()).split(/\r?\n/).map(t => ({ text: t.trim(), level: 0, allBold: false, lead: '' }));
  const get = await readZip(await file.arrayBuffer()), xml = await get('word/document.xml');
  if (!xml) throw new Error('That file isn’t a Word .docx');
  const P = new DOMParser(), names = {}, boldStyles = new Set(), outline = {}, sx = await get('word/styles.xml');
  if (sx) for (const st of P.parseFromString(sx, 'application/xml').getElementsByTagNameNS(WNS, 'style')) {
    const nm = st.getElementsByTagNameNS(WNS, 'name')[0];
    const sid = st.getAttributeNS(WNS, 'styleId'), b = st.getElementsByTagNameNS(WNS, 'b')[0], ol = st.getElementsByTagNameNS(WNS, 'outlineLvl')[0];
    names[sid] = (nm ? nm.getAttributeNS(WNS, 'val') : sid).toLowerCase();
    if (b && !/^(0|false)$/.test(b.getAttributeNS(WNS, 'val') || '')) boldStyles.add(sid);
    if (ol) outline[sid] = +ol.getAttributeNS(WNS, 'val');
  }
  const out = [];
  for (const p of P.parseFromString(xml, 'application/xml').getElementsByTagNameNS(WNS, 'p')) {
    const ps = p.getElementsByTagNameNS(WNS, 'pStyle')[0], id = ps ? ps.getAttributeNS(WNS, 'val') : '', sn = (names[id] || id).toLowerCase();
    const ol = p.getElementsByTagNameNS(WNS, 'outlineLvl')[0], deep = ol ? +ol.getAttributeNS(WNS, 'val') : outline[id];
    const hm = sn.match(/heading\s*(\d)/), level = /pocket|^title$/.test(sn) ? 1 : /\bhat\b/.test(sn) ? 2 : /\bblock\b/.test(sn) ? 3 : /\btag\b|analytic/.test(sn) ? 4 : hm ? Math.min(4, +hm[1]) : deep < 4 ? deep + 1 : 0;
    let text = '', lead = '', leading = true, allBold = true, cut = false;
    for (const r of p.getElementsByTagNameNS(WNS, 'r')) {
      let t = ''; for (const c of r.childNodes) t += c.localName === 't' ? c.textContent : (c.localName === 'tab' || c.localName === 'br') ? ' ' : '';
      if (!t) continue;
      const rp = r.getElementsByTagNameNS(WNS, 'rPr')[0], b = rp && rp.getElementsByTagNameNS(WNS, 'b')[0], rs = rp && rp.getElementsByTagNameNS(WNS, 'rStyle')[0];
      const strong = (b && !/^(0|false)$/.test(b.getAttributeNS(WNS, 'val') || '')) || (rs && (boldStyles.has(rs.getAttributeNS(WNS, 'val')) || /cite|strong/.test(names[rs.getAttributeNS(WNS, 'val')] || '')));
      if (!strong && t.trim()) { allBold = false; leading = false; }
      if (strong && leading) lead += t;
      // card text is underlined, highlighted, boxed or shrunk; an analytic is none of these
      if (rp && t.trim()) { const q = n => rp.getElementsByTagNameNS(WNS, n)[0], u = q('u'), sz = q('sz'); if ((u && u.getAttributeNS(WNS, 'val') !== 'none') || q('highlight') || (sz && +sz.getAttributeNS(WNS, 'val') <= 18) || /underline|emphasis/.test(rs ? (names[rs.getAttributeNS(WNS, 'val')] || '') : '')) cut = true; }
      text += t;
    }
    out.push({ text: text.replace(/\s+/g, ' ').trim(), level, allBold: allBold && !!text.trim(), lead: lead.trim(), cut });
  }
  return out;
}
// "<<CONDENSED, NONE OMITTED>>", "[Figure 4 omitted]", "PARAGRAPH BREAKS RESUME": notes about the card, never arguments.
function docNote(t) {
  if (/^<{2,}.*>{2,}$/.test(t)) return true;
  const core = t.replace(/^[\s<\[({*=~_-]+|[\s>\])}*=~_.-]+$/g, '');
  return core.length < 90 && (/^[<\[({*=~]/.test(t) || core === core.toUpperCase()) && /\b(condensed|omitted|paragraph (integrity|breaks?)|(word|line) breaks?|breaks? (resumes?|omitted)|card (ends|continues))\b|^marked$/i.test(core);
}
// a heading that only says which speech or which number: the position's name is elsewhere
const DOC_LABEL = /^([12](nc|ac|nr|ar)|off([- ]?case)?( ?#?\d+)?|\d{1,2})$/i;
// A position named in an ordinary line ("Politics DA", "T - Substantial", "Case", "2") with no heading style.
function docNamed(t) {
  if (t.length > 50 || /[.!?;,]$/.test(t) || t.split(/\s+/).some(w => w.length > 3 && /^[a-z]/.test(w))) return 0;
  if (/^([12]nc|off([- ]?case)?( positions?)?|\d{1,2} ?off|on[- ]?case|case)$/i.test(t)) return 1;
  return DOC_LABEL.test(t) || /^(t|topicality)\s*([-–—:]|$)|\b(da|disad(vantage)?|cp|counterplan|pic|k|kritik)$|^(adv(antage)?|contention)\b/i.test(t) ? 3 : 0;
}
function docArgs(all) {
  const paras = all.map(p => ({ ...p, text: p.text.replace(/<<[^<>]*>>/g, ' ').replace(/\s+/g, ' ').trim() || '' })).filter(p => p.text && !docNote(p.text));
  const tagLike = p => p && (p.level === 4 || p.allBold);
  const styled = paras.some(p => p.level === 4), items = []; let state = 'none', last = null, sawCut = false;
  const link = /https?:|www\./i;
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i], next = paras[i + 1], prev = items[items.length - 1];
    if (!p.level && !p.lead && !p.cut && !p.kind) {
      const after = prev && prev.head >= 3 && DOC_LABEL.test(prev.text) && !/^off[- a-z]*$/i.test(prev.text) && !DOC_LABEL.test(p.text), level = docNamed(p.text);
      // the line right under a "1NC" heading names the position
      if (after && p.text.length <= 50 && !/[.!?]$/.test(p.text) && tagLike(next) && !p.allBold) { prev.text = p.text; continue; }
      if (level && next && (tagLike(next) || next.level || docNamed(next.text))) { items.push({ head: level, text: p.text }); state = 'none'; continue; }
    }
    if (p.level >= 1 && p.level <= 3) { items.push({ head: p.level, text: p.text }); state = 'none'; continue; }
    if (p.level === 4 || (!styled && p.allBold && p.text.length < 400)) { last = { text: p.text }; items.push(last); state = 'tag'; sawCut = false; continue; }
    if (p.kind === 'undertag') continue;
    if (p.kind === 'analytic') { items.push({ text: p.text, analytic: true }); state = 'card'; continue; } // CardMirror analytic (its explanation paragraphs are skipped like card text)
    if (p.kind === 'cite') { if (last && state !== 'none' && !last.cite && p.lead) last.cite = p.lead.slice(0, 80).replace(/[\s,.;:–—-]+$/, ''); state = 'card'; continue; }
    if (p.kind === 'body') { state = 'card'; continue; }
    // a short plain line with nothing that looks like a cite, right under a tag, is an analytic of its own
    const plain = !p.lead && !p.cut && !p.allBold && !link.test(p.text);
    if (state === 'tag') {
      if (plain && p.text.length < 200 && !/\d\d/.test(p.text)) { items.push({ text: p.text, analytic: true }); state = 'none'; continue; }
      if (p.lead && p.lead.length < 80) last.cite = p.lead.replace(/[\s,.;:–—-]+$/, ''); state = 'card'; continue;
    }
    if (state === 'card') { // card text, unless the card was marked up and this line isn't
      if (p.cut) sawCut = true;
      else if (sawCut && plain && p.text.length < 300) items.push({ text: p.text, analytic: true });
      continue;
    }
    items.push({ text: p.text, analytic: true });
  }
  return items;
}

/* ---------- which sheet each part of a doc belongs on ---------- */
// "1NC---OFF---Politics DA" → "Politics DA"
function docTitle(t) {
  let s = String(t).trim(), was;
  do { was = s; s = s.replace(/^(?:[12](?:ac|nc|ar|nr)|off(?:[- ]?case)?|on[- ]?case|case|at|a2)\b\s*(?:[-–—:|]+\s*|$)/i, '').replace(/\s*[-–—|]+\s*(?:[12](?:ac|nc|ar|nr))\s*$/i, ''); } while (s !== was);
  return s.trim();
}
const DOC_OFF = /\b(da|disad\w*|cp|counterplan|pic|k|kritik|topicality|theory)\b|^t\b/i, DOC_CASE = /\b(adv|advantage|solvency|inherency|harms|contention)\b/i;
// Headings become sheets. "Off", "Case", "1NC" and a doc's title only group what's under them. In the first
// speech the plan isn't flowed. Returns [{ name, kind: 'off' | 'case' | '', boxes }].
function docPositions(items, first) {
  const root = { title: '', level: 0, boxes: [], kids: [] }, stack = [root];
  for (const x of items) {
    if (!x.head) { stack[stack.length - 1].boxes.push(x); continue; }
    while (stack[stack.length - 1].level >= x.head) stack.pop();
    const n = { title: x.text, level: x.head, boxes: [], kids: [] };
    stack[stack.length - 1].kids.push(n); stack.push(n);
  }
  const isPlan = t => first && /^(the )?(plan( text)?|advocacy( statement| text)?)$/i.test(docTitle(t));
  const keep = b => !first || !/^(plan( text)?\s*:|the (united states( federal government)?|usfg) should\b|resolved\s*:)/i.test(b.text);
  const collect = n => n.boxes.filter(keep).concat(...n.kids.filter(k => !isPlan(k.title)).map(k => { const inner = collect(k), name = docTitle(k.title); return inner.length && name ? [{ text: name, head: true }, ...inner] : inner; }));
  const out = [];
  const add = (name, kind, boxes) => { if (!boxes.some(b => !b.head)) return; const had = out.find(p => p.name.toLowerCase() === name.toLowerCase()); if (had) had.boxes.push(...boxes); else out.push({ name, kind, boxes }); };
  // "1NC" over a lone tag: name the sheet after what the tag says
  const unnamed = n => { const t = DOC_LABEL.test(n.title) ? (n.boxes.find(b => !b.head) || { text: '' }).text : ''; return /fail(s|ed|ure)? to specify/i.test(t) ? 'Spec' : t.split(/---|[.;:]/)[0].trim(); };
  const walk = (n, ctx) => {
    if (isPlan(n.title)) return;
    const name = docTitle(n.title), raw = n.title.toLowerCase();
    const group = !n.level || /^(|off([- ]?case)?( positions?)?|\d+ ?off|on[- ]?case|case( (neg|defense|answers|attacks))?|neg|negative|aff)$/i.test(name)
      || (!n.boxes.length && n.kids.length && /\b(1nc|2nc|vs\.?)(?![a-z])/i.test(n.title))
      || (n.level === 1 && !n.boxes.length && n.kids.length > 1 && !DOC_OFF.test(name) && !DOC_CASE.test(name));
    if (group && (n.kids.length || !n.level)) {
      const inside = /off/.test(raw) ? 'off' : /case/.test(raw) ? 'case' : ctx;
      add(inside === 'off' ? 'Off' : inside === 'case' ? 'Case' : '', inside, n.boxes.filter(keep));
      n.kids.forEach(k => walk(k, inside));
    } else add((name && !DOC_LABEL.test(name) ? name : unnamed(n) || name || n.title).slice(0, 40), ctx || (DOC_OFF.test(name) ? 'off' : DOC_CASE.test(name) ? 'case' : ''), collect(n));
  };
  walk(root, '');
  return out;
}
// The sheet already made for a position: "Spending DA" is "DA---Spending", "Adv 1: Water" is "Water".
function sheetFor(f, name) {
  const words = t => docTitle(t).toLowerCase().replace(/\badv\b/g, 'advantage').replace(/\bdisad(vantage)?\b/g, 'da').replace(/\bcounterplan\b/g, 'cp').replace(/\bkritik\b/g, 'k').match(/[a-z0-9]+/g) || [];
  const type = w => w.find(x => ['da', 'cp', 'k', 't'].includes(x)), topic = w => w.filter(x => !['da', 'cp', 'k', 'advantage', 'case', 'the', 'of'].includes(x) && !/^\d+$/.test(x));
  const want = words(name), exact = f.sheets.find(s => words(s.name).join(' ') === want.join(' '));
  if (exact) return exact;
  const t = topic(want); if (!t.length) return null;
  return f.sheets.find(s => { const w = words(s.name), o = topic(w); return o.length && !(type(w) && type(want) && type(w) !== type(want)) && (t.every(x => o.includes(x)) || o.every(x => t.includes(x))); }) || null;
}
// Where each position goes: [{ ...position, sheet (one that exists, or null for a new one), side }]
function docPlan(f, items, col) {
  const list = docPositions(items, col === 0), aff = f.sheets.filter(s => s.start === 'A');
  const cases = list.filter(p => p.kind === 'case').length, blank = f.sheets.find(s => /^advantage 1$/i.test(s.name) && !Object.keys(s.cells).length);
  let blankUsed = false;
  return list.map(p => {
    if (!p.name) return { ...p, sheet: curSheet(f) };
    let sheet = sheetFor(f, p.name) || (col > 0 && p.kind === 'case' && cases === 1 && aff.length === 1 ? aff[0] : null), rename = false;
    if (!sheet && blank && !blankUsed && (col === 0 ? p.kind !== 'off' : p.kind === 'case')) { sheet = blank; rename = blankUsed = true; }
    return { ...p, sheet, rename, side: col === 0 || p.kind === 'case' ? 'A' : 'N' };
  });
}
// The speech a doc is for: its file name or a heading says ("1NC"), else the one being given (or just given, in CX).
function docSpeechCol(f, name, items) {
  const F = fmt(f), said = [name || '', ...(items || []).filter(x => x.head).map(x => x.text)];
  for (const t of said) { const m = t.match(/(?:^|[^a-z0-9])([12](?:ac|nc|ar|nr))(?![a-z0-9])/i), c = m ? colOf(F, m[1].toUpperCase()) : -1; if (c > -1) return c; }
  for (let i = Math.min(f.cur || 0, F.speeches.length - 1); i >= 0; i--) { const c = colOf(F, F.speeches[i][0]); if (c > -1) return c; }
  return 0;
}
function openDocFlow(file) {
  const f = curFlow(); if (!f) return toast('Start a round first');
  const F = fmt(f);
  openDrawer(`<div class="lbl">Flow a doc</div><h2>Auto-flow a speech doc</h2>
    <p class="note">Pick a Word file (.docx, Verbatim works) or a .txt. Each off-case position and advantage gets its own sheet. Tags and analytics go in; card text and the aff plan don’t.</p>
    <label><span class="lbl">File</span><input type="file" id="docFile" accept=".docx,.txt,.md"></label>
    <label><span class="lbl">Put it in this speech</span><select id="docCol">${F.cols.map((c, i) => `<option value="${i}" ${i === docSpeechCol(f) ? 'selected' : ''}>${esc(c[0])}</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" id="docSheets" checked> A sheet for each position (uses the sheet you already have when the names match)</label>
    <label class="chk"><input type="checkbox" id="docCite" checked> Add the author and year after each tag</label>
    <div id="docPrev" class="note"></div>
    <div class="actions"><button class="btn solid" id="docGo" disabled>Flow it</button></div>`, 'docflow');
  let items = null;
  const skip = new Set();
  const paint = () => {
    if (!items) return;
    const col = +$('#docCol').value, split = $('#docSheets').checked;
    const plan = split ? docPlan(f, items, col) : [{ name: '', sheet: curSheet(f), boxes: items.filter(x => !x.head) }];
    const n = plan.reduce((a, p) => a + p.boxes.filter(b => !b.head).length, 0);
    $('#docGo').disabled = !n;
    $('#docPrev').innerHTML = !n ? 'Found no tags or analytics in that file.' : `<ul class="docprev">${plan.map((p, i) => `<li class="h"><label class="chk"><input type="checkbox" data-pos="${i}" ${skip.has(i) ? '' : 'checked'}> ${esc(p.sheet && !p.rename ? p.sheet.name : p.name)}${p.sheet && !p.rename ? '' : ' (new sheet)'} · ${p.boxes.filter(b => !b.head).length}</label></li>${p.boxes.slice(0, 40).map(b => `<li>${b.head ? `<b>${esc(b.text)}</b>` : esc(b.text.slice(0, 120))}${b.cite ? ` <i>— ${esc(b.cite)}</i>` : ''}</li>`).join('')}`).join('')}</ul>`;
  };
  const load = async fl => {
    $('#docPrev').textContent = 'Reading…'; $('#docGo').disabled = true; skip.clear();
    try { items = docArgs(await docParagraphs(fl)); } catch (err) { items = null; $('#docPrev').textContent = err.message; return; }
    $('#docCol').value = docSpeechCol(f, fl.name, items); paint();
  };
  $('#docFile').addEventListener('change', e => e.target.files[0] && load(e.target.files[0]));
  $('#docCol').addEventListener('change', () => { skip.clear(); paint(); });
  $('#docSheets').addEventListener('change', () => { skip.clear(); paint(); });
  $('#docPrev').addEventListener('change', e => { const i = e.target.dataset.pos; if (i != null) skip[e.target.checked ? 'delete' : 'add'](+i); });
  if (file) { const dt = new DataTransfer(); dt.items.add(file); $('#docFile').files = dt.files; load(file); }
  $('#docGo').addEventListener('click', () => {
    if (!items) return;
    const n = flowDoc(f, items, +$('#docCol').value, $('#docSheets').checked, $('#docCite').checked, skip);
    closeDrawer(); renderFlow(); toast(`Flowed ${n} boxes`);
  });
}
function flowDoc(f, items, col, split, withCite, skip) {
  const here = curSheet(f), plan = split ? docPlan(f, items, col) : [{ name: '', sheet: here, boxes: items.map(x => x.head ? { text: x.text, head: true } : x) }];
  let n = 0, firstSheet = null;
  plan.forEach((p, i) => {
    if (skip && skip.has(i)) return;
    let s = p.sheet;
    if (!s) { s = newSheet(p.name, p.side); f.sheets.push(s); } else if (p.rename) s.name = p.name;
    normSheet(s); pushUndo(s); firstSheet = firstSheet || s;
    if (col === 0) s.start = 'A';
    let r = 0; for (const k of Object.keys(s.cells)) { const [row, c] = k.split(':').map(Number); if (c === col && s.cells[k].trim()) r = Math.max(r, row + 1); }
    for (const x of p.boxes) {
      if (x.head && S.settings.flowHeads === false) continue;
      s.cells[cellKey(r, col)] = x.text + (withCite && x.cite ? ' — ' + x.cite : '');
      if (x.head) s.head[cellKey(r, col)] = 1; else n++;
      r++;
    }
    s.rows = Math.max(sheetRows(s), r + 5);
  });
  if (firstSheet) { ui.sheetId = firstSheet.id; flowEdited(); }
  return n;
}
(function bindDocDrop() {
  const v = $('#v-flow');
  v.addEventListener('dragover', e => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); v.classList.add('dropping'); } });
  v.addEventListener('dragleave', e => { if (!v.contains(e.relatedTarget)) v.classList.remove('dropping'); });
  v.addEventListener('drop', e => { const fl = e.dataTransfer.files[0]; v.classList.remove('dropping'); if (!fl) return; e.preventDefault(); if (/\.xls[xm]?$/i.test(fl.name)) openFlowImport([...e.dataTransfer.files]); else if (/\.(docx|txt|md)$/i.test(fl.name)) openDocFlow(fl); else toast('Drop a .docx, .txt or Excel file'); });
})();

/* ---------- ~ : flow what you copied in Verbatim or CardMirror ---------- */
// Copy tags, analytics or a whole block in Verbatim (Word) or CardMirror, click a box on the flow and press ~.
// Block headings come in as a bold header box, with each tag (plus author and year) and analytic under it.
function htmlParagraphs(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style,script,head,title,meta').forEach(n => n.remove());
  let blocks = [...doc.body.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li')].filter(el => !el.querySelector('p,li,h1,h2,h3,h4,h5,h6'));
  if (!blocks.length) return (doc.body.innerText || doc.body.textContent || '').split(/\n/).map(t => ({ text: t.trim(), level: 0, allBold: false, lead: '' }));
  const boldy = (n, root) => {
    for (let x = n.parentElement; x && x !== root.parentElement; x = x.parentElement) {
      if (/^(B|STRONG)$/.test(x.tagName)) return true;
      const st = (x.getAttribute('style') || '').toLowerCase(), cl = (x.getAttribute('class') || '').toLowerCase();
      if (/font-weight:\s*(bold|[6-9]00)/.test(st) || /cite|strong|bold/.test(cl)) return true;
    }
    return false;
  };
  return blocks.map(el => {
    const tag = el.tagName, cl = (el.getAttribute('class') || '').toLowerCase(), data = (el.getAttribute('data-style') || el.getAttribute('data-type') || '').toLowerCase(), cls = cl + ' ' + data;
    let level = /^H[1-6]$/.test(tag) ? Math.min(4, +tag[1]) : 0;
    if (/pocket/.test(cls)) level = 1; else if (/\bhat\b/.test(cls)) level = 2; else if (/\bblock\b/.test(cls)) level = 3; else if (/\btag\b|analytic/.test(cls)) level = 4;
    let text = '', lead = '', leading = true, allBold = true;
    const w = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const t = n.nodeValue; if (!t) continue; text += t;
      const b = boldy(n, el);
      if (!b && t.trim()) { allBold = false; leading = false; }
      if (b && leading) lead += t;
    }
    // CardMirror marks every paragraph's role in its class: pmd-tag, pmd-cite-para, pmd-card-body, pmd-analytic, pmd-undertag.
    // Its short cite is the span.pmd-cite inside the cite paragraph.
    const kind = /pmd-cite-para/.test(cl) ? 'cite' : /pmd-card-body/.test(cl) ? 'body' : /pmd-analytic\b/.test(cl) ? 'analytic' : /pmd-undertag/.test(cl) ? 'undertag' : '';
    const pc = kind === 'cite' && [...el.querySelectorAll('.pmd-cite')].map(x => x.textContent).join(' ').replace(/\s+/g, ' ').trim();
    if (kind === 'analytic') level = 0;
    return { text: text.replace(/\s+/g, ' ').trim(), level, kind, allBold: allBold && !!text.trim(), lead: (pc || lead).replace(/\s+/g, ' ').trim() };
  });
}
async function pasteFromDoc() {
  const f = curFlow(), sh = curSheet(f); if (!sh) return;
  let html = '', text = '';
  try {
    for (const it of await navigator.clipboard.read()) {
      if (it.types.includes('text/html')) html = await (await it.getType('text/html')).text();
      if (it.types.includes('text/plain')) text = await (await it.getType('text/plain')).text();
    }
  } catch {
    try { text = await navigator.clipboard.readText(); } catch { return toast('Let Podium read the clipboard (the browser asks once), then press ~ again'); }
  }
  const paras = html ? htmlParagraphs(html) : text.split(/\r?\n/).map(t => ({ text: t.trim(), level: 0, allBold: false, lead: '' }));
  const items = docArgs(paras);
  if (!items.length) return toast('Copy tags or analytics in Verbatim or CardMirror first, then press ' + MOD + '⇧V');
  insertItems(items, 'your doc');
}
// Puts boxes in the selected column from the selected line down (adding lines if those are taken).
function insertItems(items, from) {
  const f = curFlow(), sh = curSheet(f); if (!sh) return;
  if (S.settings.flowHeads === false) items = items.filter(x => !x.head);
  const s = fsel(), vis = visCols(f, sh), col = vis[Math.min(s.ac, vis.length - 1)], r0 = s.ar, n = items.length;
  if (!n) return;
  pushUndo(sh);
  let free = true; for (let r = r0; r < r0 + n; r++) if (cellText(sh, r, col).trim()) free = false;
  if (!free) insertRows(sh, r0, n);
  items.forEach((x, i) => {
    const k = cellKey(r0 + i, col);
    sh.cells[k] = x.text + (x.cite ? ' — ' + x.cite : '');
    if (x.head) sh.head[k] = 1; else delete sh.head[k];
  });
  sh.rows = Math.max(sheetRows(sh), r0 + n + 5);
  flowEdited(); rerenderGrid(); select(r0 + n, s.ac); gridEl() && gridEl().focus({ preventScroll: true });
  announce(`Flowed ${n} boxes`); toast(`Flowed ${n} ${n === 1 ? 'box' : 'boxes'} from ${from}`);
}


/* ---------- flow settings ---------- */
// They're the Flow tab of Settings (app.js); the Flow page's own menu opens it there.
function openFlowSettings() { ui.setTab = 'flow'; openAppSettings(); }
function flowSetHTML() {
  const st = S.settings;
  return `<div data-st="flow"><div class="lbl h">Rounds</div>
    <label><span class="lbl">Default event for new rounds</span><select id="setFmt">${Object.entries(FLOW_FORMATS).map(([k, v]) => `<option value="${k}" ${k === (st.flowFormat || 'hs') ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
    <label><span class="lbl">Columns</span>${seg('fcols', [['fit', 'Fit every speech on screen'], ['fixed', 'Fixed width']], st.flowColMode === 'fixed' ? 'fixed' : 'fit')}</label>
    <label><span class="lbl">Column width (fixed): <b id="fcwV">${st.flowColW || 210}px</b></span><input type="range" id="fcw" min="110" max="420" step="10" value="${st.flowColW || 210}"></label>
    <label><span class="lbl">Flow text size: <b id="ffsV">${st.flowFs || 13}px</b></span><input type="range" id="ffs" min="10" max="20" step="1" value="${st.flowFs || 13}"></label>
    <label><span class="lbl">Number arguments</span><small class="sethint">1, 2, 3, and 1a, 1b for responses to one argument.</small>${seg('fnum', [['on', 'On'], ['off', 'Off']], st.flowNumber ? 'on' : 'off')}</label>
    <label><span class="lbl">Header boxes</span><small class="sethint">The bold headings from docs and blocks. Off hides them and stops adding them.</small>${seg('fheads', [['on', 'On'], ['off', 'Off']], st.flowHeads === false ? 'off' : 'on')}</label>
    <label><span class="lbl">Dropped and starred list beside the flow</span>${seg('fpanel', [['on', 'On'], ['off', 'Off']], st.flowPanel === false ? 'off' : 'on')}</label>
    <label><span class="lbl">Extend copies the argument into the team’s next speech</span>${seg('fextc', [['on', 'On'], ['off', 'Off']], st.extendCopy === false ? 'off' : 'on')}</label>
    <label><span class="lbl">Cross-ex notes</span><small class="sethint">A notes box during each CX, saved with the round.</small>${seg('fcx', [['on', 'On'], ['off', 'Off']], st.flowCx ? 'on' : 'off')}</label>
    <label><span class="lbl">Timer beeps</span>${seg('fsound', [['on', 'On'], ['off', 'Off']], st.flowSound === false ? 'off' : 'on')}</label>
    <label><span class="lbl">Save to Dropbox while you flow</span>${seg('fauto', [['on', 'On'], ['off', 'Off']], st.flowAutoSave === false ? 'off' : 'on')}</label>
    <p class="note">Drag a column’s edge to size just that column; double-click the edge to reset it. Change a round’s event in its Details.</p>
      <div class="actions"><button class="btn" id="fsMacros">Macros: your shortcuts…</button></div></div>
    <div data-st="flow"><div class="lbl h">Look</div>
      <div class="lbl">Style</div><div class="fstyles">${FLOW_STYLES.map(([k, n]) => `<button type="button" class="fstyle ${k === flowStyleNow() ? 'on' : ''}" data-fstyle="${k}"><span class="fsprev fsp-${k || 'default'}"><i></i><i></i><i></i></span>${esc(n)}</button>`).join('')}</div>
      <label><span class="lbl">Flow font</span><select id="fFont">${FLOW_FONTS.map(([k, n]) => `<option value="${k}" ${k === (st.flowFont || '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <div class="fcolors">${FLOW_COLORS.map(([k, n]) => `<label class="fcol"><input type="color" data-fcol="${k}" value="${flowColorNow(k)}"><span>${n}</span></label>`).join('')}</div>
      <p class="note">Colors are kept separately for light and dark mode. <button class="link" id="fLookReset">Back to Podium’s colors and font</button></p></div>
    <div data-st="flow"><div class="lbl h">Keys</div>
      <p class="note">Click a key, then press the keys you want (Esc cancels, Delete turns it off).</p>
      <div class="fkeys">${FLOW_KEYS.map(([id, n]) => `<div class="fkrow"><span>${esc(n)}</span><button class="btn fkbtn" data-fkey="${id}">${esc(keyLabel(flowKeyMap()[id]))}</button></div>`).join('')}</div>
      <p class="note"><button class="link" id="fKeysReset">Put every key back</button></p></div>
    <div data-st="flow"><div class="lbl h">~ sends to your CardMirror speech doc</div>
      <p class="note">Select boxes on the flow and press <b>~</b>: the sheet’s name goes into CardMirror’s speech doc as a block heading, with each box under it as an analytic (header boxes come in as tags). CardMirror must be open with a speech doc marked. The first time, CardMirror asks whether to allow Podium: pick <b>Always Allow</b>.</p>
      <label><span class="lbl">Send a heading</span><small class="sethint">Sheet---Speech #1</small>${seg('fcmhead', [['on', 'On'], ['off', 'Off']], st.cmHeading === false ? 'off' : 'on')}</label>
      <p class="note">To flow what you copied in Verbatim or CardMirror instead, press <b>${MOD}⇧V</b> on the flow.</p></div>`;
}
function bindFlowSet() {
  const st = S.settings;
  const reflow = () => { save(); if (ui.view === 'flow') renderFlow(); };
  const segSet = (name, fn) => $(`[data-seg=${name}]`, drawer).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; fn(b.dataset.v); reflow(); });
  segSet('fcols', v => { st.flowColMode = v; });
  segSet('fpanel', v => { st.flowPanel = v === 'on'; });
  segSet('fheads', v => { st.flowHeads = v === 'on'; applyFlowLook(); });
  segSet('fnum', v => { st.flowNumber = v === 'on'; if (ui.view === 'flow' && $('#gridScroll')) { rerenderGrid(); const b = $('[data-ft=number]'); if (b) { b.classList.toggle('on', st.flowNumber); b.setAttribute('aria-pressed', st.flowNumber); } } });
  segSet('fextc', v => { st.extendCopy = v === 'on'; });
  segSet('fsound', v => { st.flowSound = v === 'on'; });
  segSet('fcx', v => { st.flowCx = v === 'on'; });
  segSet('fauto', v => { st.flowAutoSave = v === 'on'; });
  segSet('fcmhead', v => { st.cmHeading = v === 'on'; });
  $('#fsMacros').addEventListener('click', openMacros);
  $$('[data-fstyle]', drawer).forEach(b => b.addEventListener('click', () => { st.flowStyle = b.dataset.fstyle || (uiPack() !== 'classic' ? 'plain' : undefined); if (!st.flowStyle) delete st.flowStyle; /* 'plain': Podium's own look even with another app style */ save(); applyFlowLook(); $$('[data-fstyle]', drawer).forEach(x => x.classList.toggle('on', x === b)); }));
  $('#fFont').addEventListener('change', e => { st.flowFont = e.target.value; save(); applyFlowLook(); });
  $$('[data-fcol]', drawer).forEach(inp => inp.addEventListener('input', () => {
    const c = st.flowColors = st.flowColors || {}, k = inp.dataset.fcol, mode = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    c[k] = { ...(c[k] || {}), [mode]: inp.value }; save(); applyFlowLook();
  }));
  $('#fLookReset').addEventListener('click', () => { delete st.flowColors; delete st.flowFont; delete st.flowStyle; save(); applyFlowLook(); openFlowSettings(); });
  $('#fKeysReset').addEventListener('click', () => { delete st.flowKeys; save(); openFlowSettings(); });
  $$('[data-fkey]', drawer).forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.fkey, was = b.textContent; b.textContent = 'Press keys…'; b.classList.add('on');
    const done = () => { window.removeEventListener('keydown', grab, true); b.classList.remove('on'); };
    const grab = e => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { b.textContent = was; return done(); }
      let c = (e.key === 'Delete' || e.key === 'Backspace') && !e.metaKey && !e.ctrlKey && !e.altKey ? '' : keyCombo(e);
      if (c === undefined || (c === '' && !['Delete', 'Backspace'].includes(e.key))) return; // a modifier on its own: keep waiting
      const keys = st.flowKeys = { ...flowKeyMap() };
      const other = c && Object.keys(keys).find(x => x !== id && keys[x] === c);
      if (other) keys[other] = ''; // a key does one thing: the other action loses it
      keys[id] = c; save(); done();
      $$('[data-fkey]', drawer).forEach(x => { x.textContent = keyLabel(keys[x.dataset.fkey]); });
      if (other) toast(`${keyLabel(c)} was “${FLOW_KEYS.find(x => x[0] === other)[1]}”. That one has no key now.`);
    };
    window.addEventListener('keydown', grab, true);
  }));
  $('#setFmt').addEventListener('change', e => { st.flowFormat = e.target.value; save(); });
  $('#fcw').addEventListener('input', e => { st.flowColW = +e.target.value; $('#fcwV').textContent = e.target.value + 'px'; if (st.flowColMode !== 'fixed') { st.flowColMode = 'fixed'; $$('[data-seg=fcols] button', drawer).forEach(b => b.classList.toggle('on', b.dataset.v === 'fixed')); } reflow(); });
  $('#ffs').addEventListener('input', e => { st.flowFs = +e.target.value; $('#ffsV').textContent = e.target.value + 'px'; reflow(); });
}

/* ---------- More → Clear flow: empty every box (sheets and names stay), asks once, Undo in the toast ---------- */
async function clearFlow(f) {
  if (!f || !f.sheets.some(sh => Object.keys(sh.cells || {}).length)) return toast('This flow is already empty');
  if (!await pdAsk(`Clear every box in “${flowTitle(f)}”?`, { body: 'The sheets stay. You can undo right after.', ok: 'Clear flow', danger: true })) return;
  const KEYS = ['cells', 'marks', 'star', 'ext', 'head', 'ans', 'cmN'], before = f.sheets.map(sh => JSON.stringify(KEYS.map(k => sh[k])));
  f.sheets.forEach(sh => { KEYS.forEach(k => { sh[k] = {}; }); delete sh.cmN; });
  flowEdited(); renderFlow();
  toast('Flow cleared', 8000, () => { f.sheets.forEach((sh, i) => { if (before[i]) JSON.parse(before[i]).forEach((v, j) => { if (v !== undefined && v !== null) sh[KEYS[j]] = v; }); }); flowEdited(); renderFlow(); toast('Flow is back'); });
}

/* ---------- ~ : send the selected boxes to CardMirror's speech doc ---------- */
async function sendToSpeech() {
  const f = curFlow(), sh = curSheet(f); if (!sh) return;
  const keys = rangeKeys(true).map(k => k.split(':').map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  if (!keys.length) return toast('Select the boxes to send, then press ~');
  const items = [];
  // Heading: "Sheet---Speech #n", n counting each send from this sheet in that speech
  let head = '', sp = '';
  if (S.settings.cmHeading !== false && (sh.name || '').trim()) {
    sp = colName(f, keys[keys.length - 1][1]);
    sh.cmN = sh.cmN || {};
    head = `${sh.name.trim()}---${sp} #${(sh.cmN[sp] || 0) + 1}`;
    items.push({ role: 'block', text: head });
  }
  for (const [r, c] of keys) {
    const k = cellKey(r, c), t = (sh.cells[k] || '').replace(/\s*\n\s*/g, ' ').trim();
    if (!t) continue;
    const vis = visCols(f, sh), vi = vis.indexOf(c), v = sh.ans && sh.ans[k];
    let src = '';
    if (v && vi > 0) { const sr = r - ansUp(v), lines = (sh.cells[cellKey(sr, vis[vi - 1])] || '').split('\n').map(x => x.trim()).filter(Boolean), reps = ansReplies(sh, sr, c), i = reps.indexOf(r); src = (lines.length > 1 && reps.length === lines.length ? lines[i] : lines[0]) || ''; }
    items.push({ role: sh.head && sh.head[k] ? 'tag' : 'analytic', text: src ? `AT: ${src.slice(0, 80)} — ${t}` : t });
  }
  let res; try { res = await api('POST', './api/cardmirror/speech', { items }); } catch { res = { ok: false, error: 'podium' }; }
  const bump = () => { if (head) { sh.cmN[sp] = (sh.cmN[sp] || 0) + 1; flowEdited(); } };
  if (res && res.ok && !res.pending) bump();
  const n = keys.length, what = `${n} ${n === 1 ? 'box' : 'boxes'}`;
  // CardMirror isn't open: Docs' speech doc takes them instead, if you have one
  if (res && !res.ok && res.error === 'not-running' && typeof cutSpeechItems === 'function') { const nm = cutSpeechItems(items); if (nm) { bump(); announce(`Sent ${what} to the speech doc`); return toast(`Sent ${what} to “${nm}” in Docs`); } }
  if (res && res.ok && res.pending) { announce('Waiting for approval in CardMirror'); return toast('CardMirror is asking whether to allow Podium. Pick Always Allow and it goes in'); }
  if (res && res.ok) { announce(`Sent ${what} to the speech doc`); return toast(`Sent ${what} to ${res.title ? '“' + res.title + '”' : 'your speech doc'}`); }
  const msg = {
    'not-running': 'Open CardMirror first, then press ~ again',
    'no-speech': 'Open a doc in CardMirror first, then press ~ again',
    'no-doc': 'Open a doc in CardMirror first, then press ~ again',
    'not-allowed': 'CardMirror is blocking Podium. Allow it in CardMirror: Settings → Plugins → External apps',
    'inserts-disabled': 'CardMirror is set not to accept inserts. Turn on “Accept inserts from external apps” in its Settings → Plugins',
    'doc-readonly': 'Your speech doc is read-only in CardMirror',
    'target-not-found': 'The speech doc closed. Mark one in CardMirror and try again',
  }[res && res.error] || (typeof CM_WHY !== 'undefined' && CM_WHY[res && res.error]) || 'Couldn’t reach CardMirror. Is it open?';
  toast(msg);
}
