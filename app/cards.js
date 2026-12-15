/* ---------------- Cards in house format: how CardMirror and Verbatim show them ---------------- */
// A card is { tag, cite, citeRuns: [[flags, text]], runs: [[flags, text]] }; flags 1 underlined, 2 bold
// (emphasis when underlined), 4 highlighted; "\n" in a run's text starts a new paragraph.
// cardBox() draws it in a white box you can select and copy; cardClipboard() is what Copy card puts on the clipboard.
const CARD_PT = { tag: 13, cite: 13, citeRest: 11, under: 11, small: 8 };
// The font cards show and copy in (Settings → Card font). Calibri by default, like most debaters' Verbatim.
const CARD_FONTS = {
  calibri: ['Calibri', "Calibri,Carlito,'Segoe UI',Arial,sans-serif"],
  times: ['Times New Roman', "'Times New Roman',Times,serif"],
  arial: ['Arial', 'Arial,Helvetica,sans-serif'],
  cambria: ['Cambria', 'Cambria,Georgia,serif'],
  georgia: ['Georgia', 'Georgia,serif'],
  garamond: ['Garamond', "Garamond,'EB Garamond',Georgia,serif"],
};
const cardFontKey = () => CARD_FONTS[(S.settings || {}).cardFont] ? S.settings.cardFont : 'calibri';
const cardFontStack = () => CARD_FONTS[cardFontKey()][1];
function applyCardFont() { document.documentElement.style.setProperty('--cardfont', cardFontStack()); }

function cardParas(runs) {
  const paras = [[]];
  for (const [f, t] of runs || []) String(t).split('\n').forEach((p, i) => { if (i) paras.push([]); if (p) paras[paras.length - 1].push([f, p]); });
  return paras.filter(p => p.length);
}
// One run as HTML. inline: styles written out (for the clipboard), otherwise classes.
function cardRun([f, t], inline) {
  const x = esc(t);
  if (!inline) return `<span class="${f & 1 ? (f & 2 ? 'cm-emph' : 'cm-u') : f & 2 ? 'cm-b' : 'cm-sm'}${f & 4 ? ' cm-hl' : ''}">${x}</span>`;
  let st = f & 1 ? `font-size:${CARD_PT.under}pt;text-decoration:underline;` : f & 2 ? `font-size:${CARD_PT.under}pt;` : `font-size:${CARD_PT.small}pt;`;
  if (f & 2) st += 'font-weight:bold;';
  if ((f & 3) === 3) st += 'border:1pt solid #000;';
  // mso-highlight makes Word (and Verbatim) paste a real highlight, not just shading
  if (f & 4) { const h = (typeof HL_COLORS !== 'undefined' && HL_COLORS[hlName()] && HL_COLORS[hlName()][0]) ? HL_COLORS[hlName()] : ['#00ffff', 'aqua']; st += `background:${h[0]};mso-highlight:${h[1]};`; }
  return `<span style="${st}">${x}</span>`;
}
function citeRunsOf(card) {
  if (card.citeRuns && card.citeRuns.length) return card.citeRuns;
  const c = card.cite || '', a = card.author || '';
  return a && c.startsWith(a) ? [[2, a], [0, c.slice(a.length)]] : c ? [[0, c]] : [];
}
function cardCiteHTML(card, inline) {
  return citeRunsOf(card).map(([f, t]) => f & 2
    ? (inline ? `<b style="font-size:${CARD_PT.cite}pt">${esc(t)}</b>` : `<b class="cm-cite">${esc(t)}</b>`)
    : (inline ? `<span style="font-size:${CARD_PT.citeRest}pt">${esc(t)}</span>` : `<span class="cm-citerest">${esc(t)}</span>`)).join('');
}
// Old index entries only know the highlighting (\u0001…\u0002): treat highlighted text as underlined and highlighted.
function runsFromMarked(text) {
  const runs = []; let hl = false;
  for (const part of String(text || '').split(/([\u0001\u0002])/)) {
    if (part === '\u0001') hl = true; else if (part === '\u0002') hl = false; else if (part) runs.push([hl ? 5 : 1, part]);
  }
  return runs;
}
function cardBox(card, opts = {}) {
  const runs = card.runs && card.runs.length ? card.runs : runsFromMarked(card.text);
  return `<div class="cmcard" ${opts.id ? `id="${opts.id}"` : ''}>
    ${opts.noTag ? '' : `<h4 class="cm-tag">${esc(card.tag || '')}</h4>`}
    ${citeRunsOf(card).length ? `<p class="cm-citep">${cardCiteHTML(card)}</p>` : ''}
    ${cardParas(runs).map(p => `<p class="cm-body">${p.map(r => cardRun(r)).join('')}</p>`).join('')}
  </div>`;
}
function cardClipboard(card) {
  const runs = card.runs && card.runs.length ? card.runs : runsFromMarked(card.text);
  const font = 'font-family:' + cardFontStack().replace(/'/g, '"').replace(/"/g, "'") + ';';
  const html = `<div style="${font}"><h4 style="${font}font-size:${CARD_PT.tag}pt;font-weight:bold;margin:0">${esc(card.tag || '')}</h4>`
    + (citeRunsOf(card).length ? `<p style="${font}margin:0">${cardCiteHTML(card, true)}</p>` : '')
    + cardParas(runs).map(p => `<p style="${font}margin:0">${p.map(r => cardRun(r, true)).join('')}</p>`).join('') + '</div>';
  const text = [card.tag, card.cite, cardParas(runs).map(p => p.map(r => r[1]).join('')).join('\n')].filter(Boolean).join('\n');
  return { html, text };
}
// Selecting part of a card and pressing Copy: the browser's own copy writes the highlight as a long "background:" shorthand
// that Word and the Card cutter drop, and the emphasis box as an outline. Write the same styles Copy card uses instead.
function cardSelHTML(frag, readOnly) {
  const box = document.createElement('div'); box.append(frag);
  const font = 'font-family:' + cardFontStack().replace(/"/g, "'") + ';';
  box.querySelectorAll('.cm-tag').forEach(h => h.setAttribute('style', `${font}font-size:${CARD_PT.tag}pt;font-weight:bold;margin:0`));
  box.querySelectorAll('.cm-citep,.cm-body').forEach(p => p.setAttribute('style', font + 'margin:0'));
  box.querySelectorAll('.cm-cite').forEach(b => b.setAttribute('style', `font-size:${CARD_PT.cite}pt`));
  box.querySelectorAll('.cm-citerest').forEach(b => b.setAttribute('style', `font-size:${CARD_PT.citeRest}pt`));
  box.querySelectorAll('.cm-sm,.cm-u,.cm-b,.cm-emph').forEach(sp => {
    const c = sp.classList, f = (c.contains('cm-u') ? 1 : 0) | (c.contains('cm-b') ? 2 : 0) | (c.contains('cm-emph') ? 3 : 0) | (c.contains('cm-hl') ? 4 : 0);
    if (readOnly && !(f & 4)) return sp.remove(); // Read mode shows only the highlighted words
    sp.outerHTML = cardRun([f, sp.textContent], true);
  });
  box.querySelectorAll('[class]').forEach(n => n.removeAttribute('class'));
  return `<div style="${font}">${box.innerHTML}</div>`;
}
document.addEventListener('copy', e => {
  const sel = getSelection(); if (!sel || !sel.rangeCount || sel.isCollapsed || !e.clipboardData) return;
  const r = sel.getRangeAt(0), n = r.commonAncestorContainer, el = n.nodeType === 1 ? n : n.parentElement;
  const card = el && el.closest('.cmcard');
  if (!card && !(el && el.querySelector('.cmcard'))) return;
  if (el.closest('[contenteditable="true"]')) return; // editors (the Card cutter) copy their own way
  e.preventDefault();
  e.clipboardData.setData('text/html', cardSelHTML(r.cloneContents(), !!(card && card.closest('.cmro'))));
  e.clipboardData.setData('text/plain', sel.toString());
});
async function copyCard(card) {
  const { html, text } = cardClipboard(card);
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); }
  catch { try { await navigator.clipboard.writeText(text); } catch { toast('Couldn’t copy'); return false; } }
  return true;
}
