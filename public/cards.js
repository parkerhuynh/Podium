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
  if (f & 4) st += `background:${(typeof HL_COLORS !== 'undefined' && HL_COLORS[hlName()] && HL_COLORS[hlName()][0]) || '#00ffff'};`;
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
async function copyCard(card) {
  const { html, text } = cardClipboard(card);
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); }
  catch { try { await navigator.clipboard.writeText(text); } catch { toast('Couldn’t copy'); return false; } }
  return true;
}
