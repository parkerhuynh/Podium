'use strict';
/* Speech doc drop in the app: start a drop (a page on Podium Cloud that anyone can open to put up and download docs, and
   that closes by itself; cloud/drop.js), copy its link, and put the open doc in it. Docs → Doc → Doc drop…, or ⌘K.
   S.settings.docDrop = {code, name, ends, key}; key is what lets you remove files and close the drop. */
const ddCur = () => { const d = S.settings.docDrop; return d && d.ends > Date.now() ? d : null; };
async function ddPost(path, body) {
  let r; try { r = await fetch(cloudUrl() + path, { method: 'POST', body, signal: AbortSignal.timeout(60000) }); } catch { throw new Error('Podium can’t reach Podium Cloud right now. Check your internet and try again.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Podium Cloud is having trouble. Try again in a few minutes.'); return j;
}
async function ddOpen() {
  if (!cloudUrl()) await cloudFind();
  if (!cloudUrl()) return openDrawer(`<h2>Doc drop</h2>${wsNoCloud()}`, 'docdrop');
  const d = ddCur(), url = d && `${cloudUrl()}/d/${d.code}`, doc = pageOn('cut') && cutCur();
  openDrawer(`<h2>Doc drop</h2>
    <p class="note">A web page where everyone in the round can put up and download speech docs, with no app and no account. It closes by itself, and its files are deleted then.</p>
    ${d ? `<div class="wscode"><code>${esc(url)}</code><button class="btn" data-dd="copy">Copy link</button></div>
      <p class="note"><b>${esc(d.name)}</b> · code <b>${d.code}</b> · closes ${new Date(d.ends).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</p>
      ${doc ? `<p class="note">Put “${esc(doc.name || 'Untitled')}” in the drop:</p><div class="actions"><button class="btn solid" data-dd="send">Without analytics or comments</button><button class="btn" data-dd="full">The whole doc</button></div>` : ''}
      <div class="actions"><button class="btn" data-dd="open">Open the page</button><button class="btn" data-dd="new">Start another</button></div>`
    : `<form id="ddForm"><label><span class="lbl">Name</span><input name="name" maxlength="80" placeholder="Round 3, Lincoln AB vs Roosevelt CD"></label>
      <label><span class="lbl">Closes after</span><select name="hours"><option value="2">2 hours</option><option value="4" selected>4 hours</option><option value="24">24 hours</option></select></label>
      <div class="actions"><button class="btn solid">Start a drop</button></div></form>`}
    <p class="note" id="ddErr" role="alert"></p>`, 'docdrop');
  // one thing at a time, and errors stay in the panel
  const run = async (b, f) => { b.disabled = true; $('#ddErr').textContent = ''; try { await f(); } catch (e) { const x = $('#ddErr'); if (x) x.textContent = e.message; } b.disabled = false; };
  const form = $('#ddForm');
  if (form) form.onsubmit = e => {
    e.preventDefault();
    run($('.btn', form), async () => { const key = cHex(cRand(16)), r = await ddPost('/drop', JSON.stringify({ name: form.name.value, hours: +form.hours.value, key })); S.settings.docDrop = { ...r, key }; save(); await ddOpen(); });
  };
  $$('[data-dd]', drawer).forEach(b => b.onclick = () => run(b, async () => {
    const a = b.dataset.dd;
    if (a === 'copy') return navigator.clipboard.writeText(url).then(() => toast('Link copied. Send it to everyone in the round.'), () => toast('Couldn’t copy. Select the link and copy it.'));
    if (a === 'open') return window.open(`${url}#k=${d.key}`, '_blank', 'noopener');
    if (a === 'new') { delete S.settings.docDrop; save(); return ddOpen(); }
    const f = await cxDocxFile(doc.id, a === 'send' ? 'send' : ''); if (!f) return;
    await ddPost(`/drop/${d.code}/file?${new URLSearchParams({ name: f.name, by: (S.settings.shareName || '').trim(), key: d.key })}`, f.blob);
    toast(`${f.name} is in the drop`);
  }));
}
if (typeof cutCheckDo === 'function') { const c0 = cutCheckDo; cutCheckDo = function (a) { return a === 'drop' ? ddOpen() : c0.apply(this, arguments); }; }
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => add('Do', 'Speech doc drop', 'A page where the whole round can share docs', ddOpen, '', 'speechdrop share send evidence email chain opponent judge upload'));
