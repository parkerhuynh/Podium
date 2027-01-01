// Docs keyboard shortcuts you choose: Settings → Cards → Docs keyboard shortcuts. A key you set runs that action
// on the Docs page before the built-in keys; the built-in keys keep working unless you give one of them to another action.
const DK_ACTIONS = [
  ['pocket', 'Pocket', 'F6', () => cxHeading(1)], ['hat', 'Hat', 'F5', () => cxHeading(2)], ['block', 'Block', 'F4', () => cxHeading(3)],
  ['tag', 'Tag', 'F7', () => cxHeading(4)], ['analytic', 'Analytic', 'Ctrl+]', () => cxHeading(4, true)], ['undertag', 'Undertag', 'Ctrl+F8', () => cxHeading(5)],
  ['cite', 'Cite', 'F1', () => cxMark('c')], ['underline', 'Underline', 'F9', () => cxMark('u')], ['emphasis', 'Emphasis', 'F10', () => cxMark('e')],
  ['highlight', 'Highlight', 'F8', () => cxMark('h')], ['clear', 'Clear formatting', 'F12', () => cxMark('x')], ['bold', 'Bold', 'Ctrl+B', () => cxMark('b')],
  ['paste', 'Paste as plain text', 'F2', () => cxPastePlain()], ['condense', 'Condense', 'F3', () => cxCondense((S.settings || {}).cutPilcrows)],
  ['shrink', 'Shrink what isn’t underlined', 'Ctrl+/', () => cxShrink()], ['speech', 'Send the card to your speech doc', '`', () => cxToSpeech(false)],
  ['comment', 'Comment', 'Ctrl+Shift+M', () => cxComment()], ['find', 'Find and replace', 'Ctrl+H', () => typeof openFind === 'function' && openFind()],
  ['read', 'Read mode', 'Alt+R', () => cxView('read')], ['save', 'Save as Word', 'Ctrl+S', () => cxDocx()], ['new', 'New doc', 'Ctrl+N', () => cxNewDoc()],
  ['history', 'Version history', '', () => typeof dhOpen === 'function' && dhOpen()], ['cardmirror', 'Send the card to CardMirror', '', () => $('.cxribbon [data-cx="cm"]')?.click()],
];
const DK_MAC = /Mac/.test(navigator.platform);
const dkKeys = () => (S.settings.cutKeys = S.settings.cutKeys && typeof S.settings.cutKeys === 'object' ? S.settings.cutKeys : {});
// a key press as text, like "Ctrl+Shift+A" (letters and digits by position, so Shift and Alt don't change them)
function dkCombo(e) {
  const c = e.code || '', k = /^Key[A-Z]$/.test(c) ? c.slice(3) : /^Digit\d$/.test(c) ? c.slice(5) : /^F\d{1,2}$/.test(e.key) ? e.key : e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (['Control', 'Meta', 'Alt', 'Shift'].includes(k)) return '';
  return [e.ctrlKey && 'Ctrl', e.metaKey && (DK_MAC ? '⌘' : 'Win'), e.altKey && (DK_MAC ? '⌥' : 'Alt'), e.shiftKey && 'Shift', k].filter(Boolean).join('+');
}
const dkLabel = s => DK_MAC ? s.replace(/^Ctrl\+/, '⌘') : s;

window.addEventListener('keydown', e => {
  if (DK.rec || typeof cutHere !== 'function' || !cutHere() || drawer.classList.contains('on')) return;
  const map = dkKeys(); if (!Object.keys(map).length) return;
  const typing = e.target.closest && e.target.closest('input,textarea,select'); if (typing) return;
  const combo = dkCombo(e), id = combo && Object.keys(map).find(a => map[a] === combo); if (!id) return;
  const a = DK_ACTIONS.find(x => x[0] === id); if (!a) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!['read', 'save', 'new', 'history', 'find'].includes(id) && document.activeElement !== cxEd()) cxEd()?.focus();
  a[3]();
}, true);

const DK = { rec: '' };
function dkOpen() {
  const map = dkKeys();
  openDrawer(`<div class="lbl">Settings · Cards</div><h2>Docs keyboard shortcuts</h2>
    <p class="note">Click a key to change it, then press the keys you want. Esc cancels, Backspace removes it. The built-in key keeps working too unless you give it to something else.</p>
    <div class="dklist">${DK_ACTIONS.map(([id, name, def]) => `<div class="dkrow"><span>${esc(name)}</span><span class="lbl">${def ? 'Built in: ' + esc(dkLabel(def)) : ''}</span><button class="btn dkbtn ${map[id] ? 'dkon' : ''}" data-dk="${id}">${map[id] ? esc(map[id]) : 'Add a key'}</button></div>`).join('')}</div>
    <div class="actions"><button class="btn" id="dkReset">Clear all my keys</button><button class="btn solid" data-close>Done</button></div>`, 'dkeys');
  $('#dkReset').onclick = () => { S.settings.cutKeys = {}; save(); dkOpen(); };
  $$('[data-dk]', drawer).forEach(b => b.addEventListener('click', () => { DK.rec = b.dataset.dk; $$('[data-dk]', drawer).forEach(x => x.classList.remove('rec')); b.classList.add('rec'); b.textContent = 'Press keys…'; }));
}
window.addEventListener('keydown', e => {
  if (!DK.rec || ui.drawer !== 'dkeys') { DK.rec = ''; return; }
  e.preventDefault(); e.stopImmediatePropagation();
  const id = DK.rec, map = dkKeys();
  if (e.key === 'Escape') { DK.rec = ''; return dkOpen(); }
  if (e.key === 'Backspace' || e.key === 'Delete') { delete map[id]; DK.rec = ''; save(); return dkOpen(); }
  const combo = dkCombo(e); if (!combo) return;
  for (const k of Object.keys(map)) if (map[k] === combo) delete map[k]; // one key, one action
  map[id] = combo; DK.rec = ''; save(); dkOpen();
  toast(`${DK_ACTIONS.find(x => x[0] === id)[1]}: ${combo}`);
}, true);

(function () {
  const os0 = openAppSettings;
  window.openAppSettings = openAppSettings = function () {
    const r = os0.apply(this, arguments);
    const after = [...drawer.querySelectorAll('[data-st="cards"]')].pop(); if (!after || $('#dkSet', drawer)) return r;
    const n = Object.keys(dkKeys()).length;
    after.insertAdjacentHTML('afterend', `<div data-st="cards" id="dkSet"><div class="lbl h">Docs keyboard shortcuts</div><p class="note">Give any Docs action a key: Pocket, Hat, Block, Tag, Analytic, Undertag, Cite, highlight, Condense, send to speech doc and more.${n ? ` You’ve set ${n}.` : ''}</p><div class="actions"><button class="btn" data-dkopen>Change keys…</button></div></div>`);
    const el = $('#dkSet', drawer); el.hidden = after.hidden;
    $('[data-dkopen]', el).addEventListener('click', e => { e.stopPropagation(); dkOpen(); });
    return r;
  };
  if (typeof cutCheckDo === 'function') { const cc0 = cutCheckDo; window.cutCheckDo = cutCheckDo = function (a) { if (a === 'keys') return dkOpen(); return cc0.apply(this, arguments); }; }
  (window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => { add('Do', 'Docs keyboard shortcuts', 'Settings', dkOpen, '', 'keybind keys shortcut hotkey analytic pocket hat block tag'); });
})();
