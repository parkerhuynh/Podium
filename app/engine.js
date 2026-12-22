/* ================= Engine: chat with Claude and the debate-engine skill =================
   Runs Claude Code on this computer (see server.js). Chats are kept in S.engine.
   Each reply stores the Claude Code session id it ended with. Every turn forks, so that id is a
   snapshot of the conversation up to that reply: editing an earlier message branches from it, and
   the old branch is kept as another version of that message (‹ 1/2 ›), like the Claude app. */
VIEWS.push('engine');
const EG = { status: null, run: null, usage: null, q: '' };
const eng = () => (S.engine = S.engine || { chats: [], cur: null });
const egChat = () => { const e = eng(); return e.chats.find(c => c.id === e.cur) || null; };
const EG_STARTERS = [
  ['Cut a card', 'Cut a card that says: '],
  ['2AC blocks', 'Build 2AC blocks against '],
  ['1NC shell', 'Build a 1NC shell for '],
  ['Theory', 'Write theory: '],
  ['Prep a team', 'Prep me against '],
  ['Explain', 'Explain how to answer '],
];
const EG_MODELS = [['', 'Default model'], ['opus', 'Opus (best for cutting)'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku (quick questions)']];

/* ---------- a small, safe Markdown renderer ---------- */
function egInline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
}
const egCells = ln => ln.trim().replace(/^\||\|$/g, '').split('|').map(x => x.trim());
function egMd(src) {
  const lines = String(src || '').replace(/\r/g, '').split('\n'), out = [];
  let list = null, code = null, para = [];
  const flushPara = () => { if (para.length) { out.push('<p>' + para.map(egInline).join('<br>') + '</p>'); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.t}>` + list.items.map(i => '<li>' + egInline(i) + '</li>').join('') + `</${list.t}>`); list = null; } };
  const codeHtml = c => `<div class="egcode"><button class="link egcopy" data-ecc>Copy</button><pre><code>${esc(c.join('\n'))}</code></pre></div>`;
  for (let n = 0; n < lines.length; n++) {
    const ln = lines[n];
    if (code) { if (/^\s*```/.test(ln)) { out.push(codeHtml(code)); code = null; } else code.push(ln); continue; }
    if (/^\s*```/.test(ln)) { flushPara(); flushList(); code = []; continue; }
    // tables: a header row, a --- row, then rows
    if (/^\s*\|.*\|\s*$/.test(ln) && /^\s*\|?\s*:?-{2,}/.test(lines[n + 1] || '')) {
      flushPara(); flushList();
      const head = egCells(ln), rows = []; n += 2;
      while (n < lines.length && /^\s*\|.*\|\s*$/.test(lines[n])) rows.push(egCells(lines[n++]));
      n--;
      out.push(`<div class="egtable"><table><thead><tr>${head.map(h => `<th>${egInline(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${egInline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    let m;
    if ((m = ln.match(/^(#{1,4})\s+(.*)/))) { flushPara(); flushList(); const h = Math.min(6, m[1].length + 2); out.push(`<h${h}>${egInline(m[2])}</h${h}>`); continue; }
    if ((m = ln.match(/^\s*[-*•]\s+(.*)/)) || (m = ln.match(/^\s*\d+[.)]\s+(.*)/))) {
      flushPara(); const t = /^\s*\d/.test(ln) ? 'ol' : 'ul';
      if (list && list.t !== t) flushList(); list = list || { t, items: [] }; list.items.push(m[1]); continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(ln)) { flushPara(); flushList(); out.push('<hr>'); continue; }
    if (/^>\s?/.test(ln)) { flushPara(); flushList(); out.push('<blockquote>' + egInline(ln.replace(/^>\s?/, '')) + '</blockquote>'); continue; }
    if (!ln.trim()) { flushPara(); flushList(); continue; }
    flushList(); para.push(ln);
  }
  if (code) out.push(codeHtml(code));
  flushPara(); flushList();
  return out.join('');
}

/* ---------- usage ---------- */
const egPct = u => u == null ? null : Math.max(0, Math.min(100, Math.round(u * 100)));
function egWhen(ms) {
  if (!ms) return '';
  const d = new Date(ms), now = new Date(), t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return t;
  return d.toLocaleDateString([], { weekday: 'short' }) + ' ' + t;
}
const egAgo = ms => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const egFmtTok = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n || 0);
function egUsageHtml() {
  const u = EG.usage, c = egChat();
  const bar = (label, w) => {
    if (!w) return '';
    const p = egPct(w.used), past = w.resetsAt && w.resetsAt < Date.now();
    const shown = past ? 0 : p;
    return `<div class="egbar"><div class="egbl"><span>${label}</span><b>${shown == null ? '—' : shown + '%'}</b></div>
      <div class="egtrack" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${shown || 0}"><i style="width:${shown || 0}%" class="${shown >= 90 ? 'hi' : shown >= 70 ? 'mid' : ''}"></i></div>
      <div class="note">${past ? 'Reset' : w.resetsAt ? 'Resets ' + esc(egWhen(w.resetsAt)) : ''}</div></div>`;
  };
  const chatTok = c ? c.msgs.reduce((a, m) => a + (m.tokens || 0), 0) : 0;
  return `<div class="egusage"><div class="lbl">Claude plan usage</div>
    ${u && (u.five || u.week) ? bar('Current session (5 h)', u.five) + bar('This week', u.week) + `<div class="note">Updated ${esc(egAgo(u.at))}</div>` : '<div class="note">Shows after your first reply.</div>'}
    ${chatTok ? `<div class="note egchtok">This chat: ${egFmtTok(chatTok)} tokens</div>` : ''}</div>`;
}
async function egLoadUsage() { try { const u = await api('GET', './api/engine/usage'); if (u && u.at) EG.usage = u; } catch { } }
function egPaintUsage() { const el = $('#egUsage'); if (el) el.innerHTML = egUsageHtml(); }

/* ---------- messages ---------- */
const TOOL_WORDS = { WebSearch: 'Searching', WebFetch: 'Reading', Read: 'Reading', Write: 'Writing', Edit: 'Editing', Bash: 'Running', Skill: 'Using skill', Grep: 'Searching files', Glob: 'Looking for files', TodoWrite: 'Planning', Task: 'Working' };
function egMsgHtml(m, i, c) {
  const busy = !!EG.run;
  if (m.role === 'user') {
    if (ui.egEdit === i) return `<div class="egm user editing" data-i="${i}"><div class="egb"><textarea id="egEditIn" rows="3">${esc(m.text)}</textarea>
      <div class="egeditbar"><span class="note">Editing makes a new version; the old one stays (‹ ›).</span><button class="btn" data-ea="editcancel">Cancel</button><button class="btn solid" data-ea="editsave">Send</button></div></div></div>`;
    const n = (m.alts || []).length;
    return `<div class="egm user" data-i="${i}"><div class="egb">${egInline(m.text).replace(/\n/g, '<br>')}${(m.files || []).map(f => `<div class="egatt">${ic('plus')} ${esc(f)}</div>`).join('')}</div>
      <div class="egacts">${n > 1 ? `<span class="egver"><button class="link" data-ev="${i}:-1" ${m.altIdx > 0 && !busy ? '' : 'disabled'} aria-label="Previous version">‹</button>${m.altIdx + 1}/${n}<button class="link" data-ev="${i}:1" ${m.altIdx < n - 1 && !busy ? '' : 'disabled'} aria-label="Next version">›</button></span>` : ''}
        ${busy ? '' : `<button class="link" data-ee="${i}">Edit</button>`}<button class="link" data-ecopy="${i}">Copy</button></div></div>`;
  }
  const tools = m.tools || [], last = i === c.msgs.length - 1;
  return `<div class="egm bot" data-i="${i}">
    ${tools.length ? `<details class="egtools" ${m.live ? 'open' : ''}><summary>${m.live ? '<span class="egspin"></span>' : ''}${tools.length} ${tools.length === 1 ? 'step' : 'steps'}${m.live && tools.length ? ' · ' + esc(TOOL_WORDS[tools[tools.length - 1].name] || tools[tools.length - 1].name) : ''}</summary><ol>${tools.map(t => `<li><b>${esc(TOOL_WORDS[t.name] || t.name)}</b> ${esc(t.detail || '')}</li>`).join('')}</ol></details>` : ''}
    <div class="egtext">${egMd(m.text || '')}${m.live && !m.text ? '<p class="egwait"><span class="egspin"></span>Thinking…</p>' : ''}</div>
    ${m.error ? `<div class="egerr">${esc(m.error)}</div>` : ''}
    ${(m.denied || []).length ? `<details class="egdenied"><summary>${m.denied.length} ${m.denied.length === 1 ? 'step was' : 'steps were'} blocked</summary><ul>${m.denied.map(d => `<li><code>${esc(d)}</code></li>`).join('')}</ul><p class="note">Podium only lets the Engine run file and Python commands, never deletes. If that stopped a file from being made, try again; if it keeps happening, report the list on Podium's GitHub Issues page.</p></details>` : ''}
    ${(m.out || []).length ? `<div class="egfiles">${m.out.map(f => `<div class="egfile"><span>${esc(f.name)}</span><button class="link" data-eo="${esc(f.name)}">Open</button><button class="link" data-er="${esc(f.name)}">Show in folder</button></div>`).join('')}</div>` : ''}
    ${m.live ? '' : `<div class="egacts">${m.text ? `<button class="link" data-ecopy="${i}">Copy</button>` : ''}${busy ? '' : `<button class="link" data-eretry="${i}">${last ? 'Retry' : 'Retry from here'}</button>`}
      ${m.tokens || m.model ? `<span class="note egmeta">${esc((m.model || '').replace(/^claude-/, ''))}${m.tokens ? ' · ' + egFmtTok(m.tokens) + ' tokens' : ''}</span>` : ''}</div>`}
  </div>`;
}

/* ---------- branches (versions of an edited message) ---------- */
const egStrip = tail => tail.map((m, k) => { if (k) return m; const h = { ...m }; delete h.alts; delete h.altIdx; return h; });
// Replace messages from i on with a new user message, keeping the old ones as a version of it.
function egBranch(c, i, userMsg) {
  const head = c.msgs[i], alts = head.alts ? head.alts.slice() : [], cur = head.altIdx || 0;
  alts[cur] = egStrip(c.msgs.slice(i));
  c.msgs = c.msgs.slice(0, i).concat([{ ...userMsg, alts: [...alts, null], altIdx: alts.length }]);
}
function egSwitch(c, i, k) {
  const head = c.msgs[i], alts = head.alts.slice();
  alts[head.altIdx] = egStrip(c.msgs.slice(i));
  const t = alts[k]; if (!t) return;
  c.msgs = c.msgs.slice(0, i).concat([{ ...t[0], alts, altIdx: k }], t.slice(1));
}
// The session to continue from for a message at index i: the last reply before it that has one.
function egBase(c, i) { for (let k = i - 1; k >= 0; k--) if (c.msgs[k].role === 'bot' && c.msgs[k].session) return c.msgs[k].session; return null; }

/* ---------- render ---------- */
function egGroups(chats) {
  const day = 864e5, now = Date.now(), groups = [['Today', []], ['Previous 7 days', []], ['Older', []]];
  for (const c of chats) { const t = c.updated || c.created || 0; groups[now - t < day && new Date(t).toDateString() === new Date().toDateString() ? 0 : now - t < 7 * day ? 1 : 2][1].push(c); }
  return groups.filter(g => g[1].length);
}
function egListHtml() {
  const e = eng(), c = egChat(), q = EG.q.trim().toLowerCase();
  const chats = e.chats.filter(x => !q || (x.title || '').toLowerCase().includes(q) || x.msgs.some(m => (m.text || '').toLowerCase().includes(q)))
    .sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
  if (!chats.length) return `<p class="note">${q ? 'No chats match.' : 'No chats yet.'}</p>`;
  return egGroups(chats).map(([g, list]) => `<div class="eggrp">${g}</div>` + list.map(x => ui.egRename === x.id
    ? `<input class="egren" id="egRen" value="${esc(x.title || '')}" aria-label="Chat name">`
    : `<button class="egc ${c && x.id === c.id ? 'on' : ''}" data-ec="${x.id}" title="Double-click to rename"><span>${esc(x.title || 'New chat')}</span><span class="egdel" data-en="${x.id}" title="Rename" aria-label="Rename chat">✎</span><span class="egdel" data-ed="${x.id}" title="Delete chat" aria-label="Delete chat">×</span></button>`).join('')).join('');
}
function renderEngine() {
  const el = $('#v-engine'), c = egChat(), busy = !!EG.run;
  if (!EG.status) egCheck();
  if (!EG.usageLoaded) { EG.usageLoaded = true; egLoadUsage().then(egPaintUsage); }
  const keepSearch = document.activeElement && document.activeElement.id === 'egSearch';
  el.innerHTML = `<div class="eg">
    <aside class="eglist">
      <button class="btn solid" data-ea="new">${ic('plus')} New chat</button>
      <input id="egSearch" class="egsearch" type="search" placeholder="Search chats" value="${esc(EG.q)}" aria-label="Search chats">
      <div class="egchats" id="egChats">${egListHtml()}</div>
      <div id="egUsage">${egUsageHtml()}</div>
      <button class="link" data-ea="folder">Open the Engine folder</button>
      <button class="link" data-ea="settings">Engine settings</button>
      <button class="link" data-ea="guide">Setup guide</button>
    </aside>
    <section class="egmain">
      <header class="vh"><div><div class="lbl">Debate engine</div><h1 ${c ? 'data-ea="rename" title="Click to rename"' : ''}>${esc((c && c.title) || 'Engine')}</h1></div></header>
      ${egStatusHtml()}
      <div class="egmsgs" id="egMsgs" aria-live="polite">${c && c.msgs.length ? c.msgs.map((m, i) => egMsgHtml(m, i, c)).join('') : `<div class="egempty"><p>Ask the debate engine to cut cards, build blocks and files, write theory, prep for a team, or just ask a question.</p><div class="egstart">${EG_STARTERS.map(([n, t]) => `<button class="btn" data-es="${esc(t)}">${esc(n)}</button>`).join('')}</div></div>`}</div>
      <button class="egdown" id="egDown" data-ea="down" hidden aria-label="Scroll to the newest message">↓</button>
      <div class="egatts" id="egAtts">${(ui.egAtt || []).map((f, i) => `<span class="egatt">${esc(f.name)} <button class="link" data-ex="${i}" aria-label="Remove">×</button></span>`).join('')}</div>
      <form class="egform" id="egForm">
        <label class="sr" for="egIn">Message the engine</label>
        <textarea id="egIn" rows="2" placeholder="Message the engine…  (Enter to send, Shift+Enter for a new line)"></textarea>
        <div class="egbtns">
          <label class="btn" title="Attach an article, PDF or .docx (or paste or drop a file)">${ic('plus')}<span class="sr">Attach</span><input type="file" id="egFile" multiple hidden></label>
          <select id="egModel" aria-label="Model" title="Model">${EG_MODELS.map(([v, n]) => `<option value="${v}" ${(S.settings.engineModel || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
          ${busy ? '<button type="button" class="btn solid" data-ea="stop">Stop</button>' : '<button class="btn solid" type="submit">Send</button>'}
        </div>
      </form>
    </section></div>`;
  const box = $('#egMsgs'); box.scrollTop = box.scrollHeight;
  box.addEventListener('scroll', () => { $('#egDown').hidden = box.scrollHeight - box.scrollTop - box.clientHeight < 120; });
  const inp = $('#egIn');
  inp.value = ui.egDraft || ''; inp.addEventListener('input', () => { ui.egDraft = inp.value; });
  inp.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); $('#egForm').requestSubmit(); } });
  inp.addEventListener('paste', ev => { const fs = [...(ev.clipboardData && ev.clipboardData.files || [])]; if (fs.length) { ev.preventDefault(); egAttach(fs); } });
  $('#egForm').addEventListener('submit', ev => { ev.preventDefault(); egSend(inp.value); });
  $('#egFile').addEventListener('change', ev => egAttach([...ev.target.files]));
  $('#egModel').addEventListener('change', ev => { S.settings.engineModel = ev.target.value; save(); });
  const se = $('#egSearch');
  se.addEventListener('input', () => { EG.q = se.value; $('#egChats').innerHTML = egListHtml(); });
  if (keepSearch) { se.focus(); se.setSelectionRange(se.value.length, se.value.length); }
  const ren = $('#egRen');
  if (ren) {
    ren.focus(); ren.select();
    const done = ok => { const x = eng().chats.find(z => z.id === ui.egRename); if (ok && x && ren.value.trim()) x.title = ren.value.trim().slice(0, 80); ui.egRename = null; save(); renderEngine(); };
    ren.addEventListener('keydown', ev => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') { ev.stopPropagation(); done(false); } });
    ren.addEventListener('blur', () => ui.egRename && done(true));
  }
  const ed = $('#egEditIn');
  if (ed) {
    ed.focus(); ed.setSelectionRange(ed.value.length, ed.value.length);
    ed.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); egEditSave(); } if (ev.key === 'Escape') { ev.stopPropagation(); ui.egEdit = null; renderEngine(); } });
  }
  el.ondragover = ev => { ev.preventDefault(); };
  el.ondrop = ev => { ev.preventDefault(); egAttach([...ev.dataTransfer.files]); };
  el.onclick = egClick;
  el.ondblclick = ev => { const b = ev.target.closest('[data-ec]'); if (b) { ui.egRename = b.dataset.ec; renderEngine(); } };
  if (!busy && !ui.drawer && !ren && !ed && !keepSearch) inp.focus({ preventScroll: true });
}
RENDERERS.engine = renderEngine;
function egPaintLive() {
  // repaint only the reply being written, so scrolling and typing aren't disturbed
  if (ui.view !== 'engine') return;
  const c = egChat(), box = $('#egMsgs'); if (!c || !box || !EG.run || EG.run.chat !== c.id) return;
  const i = c.msgs.length - 1, node = box.querySelector(`.egm.bot[data-i="${i}"]`);
  const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  if (node) node.outerHTML = egMsgHtml(c.msgs[i], i, c); else return renderEngine();
  if (atEnd) box.scrollTop = box.scrollHeight;
}

/* ---------- actions ---------- */
async function egCheck() {
  try { EG.status = await api('GET', './api/engine/status'); } catch { EG.status = { claude: false }; }
  if (ui.view === 'engine') renderEngine();
}
// Runs one setup step on this computer, then keeps checking until it finishes.
async function egSetup(step) {
  let r; try { r = await api('POST', './api/engine/setup', { step }); } catch (e) { r = { error: e.message }; }
  if (r && r.error) return toast(r.error, 5000);
  if (/terminal/.test(step)) toast('Opened ' + ((EG.status || {}).platform === 'win32' ? 'PowerShell' : 'Terminal') + '. Finish there; Podium notices by itself.', 5000);
  egPoll(step === 'python' || /terminal/.test(step) ? 200 : 0);
}
async function egPoll(extra) {
  clearTimeout(EG.pollT);
  try { EG.status = await api('GET', './api/engine/status'); } catch { return; }
  egRepaintSetup();
  const s = EG.status, running = Object.values(s.setup || {}).some(j => j.running), done = s.claude && s.engine && s.python && s.signedIn !== false;
  // keep looking while a step runs, and for a while after one that finishes outside Podium (Apple's installer, Terminal)
  if (!done && (running || extra > 0)) EG.pollT = setTimeout(() => egPoll(running ? extra : extra - 1), running ? 1500 : 4000);
}
function egRepaintSetup() {
  if (ui.view === 'engine') renderEngine();
  if (ui.drawer === 'engineguide' && drawer.classList.contains('on')) { const y = drawer.scrollTop; openEngineGuide(); drawer.scrollTop = y; }
}
async function egAttach(files) {
  ui.egAtt = ui.egAtt || [];
  for (const f of files) {
    if (f.size > 18e6) { toast(`${f.name} is too big (18 MB at most)`); continue; }
    const name = f.name && f.name !== 'image.png' ? f.name : `pasted-${Date.now()}.${(f.type.split('/')[1] || 'bin').replace('jpeg', 'jpg')}`;
    const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(f); });
    try { const res = await api('POST', './api/engine/upload', { name, data }); ui.egAtt.push({ name, rel: res.rel }); } catch { toast('Couldn’t attach ' + name); }
  }
  renderEngine();
}
function egCopy(text) { navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toast('Couldn’t copy')); }
function egClick(ev) {
  const cc = ev.target.closest('[data-ecc]');
  if (cc) return egCopy(cc.parentElement.querySelector('code').textContent);
  const t = ev.target.closest('[data-ea],[data-ec],[data-ed],[data-en],[data-es],[data-eo],[data-er],[data-ex],[data-ee],[data-ecopy],[data-eretry],[data-ev],[data-esetup]'); if (!t) return;
  const e = eng(), d = t.dataset, c = egChat();
  if (d.ed) { ev.stopPropagation(); return undoable('Deleted the chat', ['engine'], () => { e.chats = e.chats.filter(x => x.id !== d.ed); if (e.cur === d.ed) e.cur = null; renderEngine(); }); }
  if (d.en) { ev.stopPropagation(); ui.egRename = d.en; return renderEngine(); }
  if (d.ec) { if (EG.run) return toast('Wait for the reply to finish, or press Stop'); e.cur = d.ec; ui.egEdit = null; save(); return renderEngine(); }
  if (d.es != null) { const i = $('#egIn'); i.value = d.es; ui.egDraft = d.es; i.focus(); i.setSelectionRange(i.value.length, i.value.length); return; }
  if (d.eo) return api('POST', './api/engine/open', { file: d.eo }).catch(() => toast('Couldn’t open that file'));
  if (d.er) return api('POST', './api/engine/open', { file: d.er, reveal: true }).catch(() => toast('Couldn’t show that file'));
  if (d.ex != null) { ui.egAtt.splice(+d.ex, 1); return renderEngine(); }
  if (d.ecopy != null) return egCopy(c.msgs[+d.ecopy].text || '');
  if (d.ee != null) { ui.egEdit = +d.ee; return renderEngine(); }
  if (d.eretry != null) { const i = +d.eretry - 1; const u = c.msgs[i]; if (u && u.role === 'user') egRun(c, i, { ...u }); return; }
  if (d.ev) { const [i, step] = d.ev.split(':').map(Number); egSwitch(c, i, c.msgs[i].altIdx + step); save(); return renderEngine(); }
  const a = d.ea;
  if (t.dataset.esetup) return egSetup(t.dataset.esetup);
  if (a === 'new') { if (EG.run) return toast('Wait for the reply to finish, or press Stop'); e.cur = null; ui.egDraft = ''; ui.egEdit = null; return renderEngine(); }
  if (a === 'stop') return EG.run && api('POST', './api/engine/stop', { runId: EG.run.id }).catch(() => { });
  if (a === 'recheck') { EG.status = null; return renderEngine(); }
  if (a === 'folder') return api('POST', './api/engine/open', {}).catch(() => toast('Couldn’t open the folder'));
  if (a === 'settings') return openEngineSettings();
  if (a === 'guide') return openEngineGuide();
  if (a === 'hidesetup') { ui.egHideSetup = true; return renderEngine(); }
  if (a === 'rename' && c) { ui.egRename = c.id; return renderEngine(); }
  if (a === 'editcancel') { ui.egEdit = null; return renderEngine(); }
  if (a === 'editsave') return egEditSave();
  if (a === 'down') { const b = $('#egMsgs'); b.scrollTo({ top: b.scrollHeight, behavior: 'smooth' }); }
}
function egEditSave() {
  const c = egChat(), i = ui.egEdit, inp = $('#egEditIn'); if (!c || i == null || !inp) return;
  const text = inp.value.trim(); if (!text) return;
  ui.egEdit = null;
  egRun(c, i, { ...c.msgs[i], text });
}
function egSend(text) {
  text = String(text || '').trim();
  const atts = ui.egAtt || [];
  if ((!text && !atts.length) || EG.run) return;
  if (EG.status && !EG.status.claude) return toast('Set up Claude Code first (steps above)');
  const e = eng(); let c = egChat();
  if (!c) { c = { id: uid(), title: (text || atts[0].name).replace(/\s+/g, ' ').slice(0, 60), created: Date.now(), msgs: [] }; e.chats.unshift(c); e.cur = c.id; }
  ui.egAtt = []; ui.egDraft = '';
  egRun(c, c.msgs.length, { role: 'user', text, files: atts.map(a => a.name), rels: atts.map(a => a.rel) });
}
// Ask for a reply to user message `u` placed at index i (replacing what's there as a new version).
async function egRun(c, i, u) {
  if (EG.run) return;
  delete u.alts; delete u.altIdx;
  const legacy = i === c.msgs.length ? c.session : null; // chats from before versions kept one session per chat
  if (i < c.msgs.length) egBranch(c, i, u); else c.msgs.push(u);
  const session = egBase(c, i) || legacy;
  const prompt = u.text + ((u.rels || []).length ? '\n\nAttached files (in this folder): ' + u.rels.join(', ') : '');
  const bot = { role: 'bot', text: '', tools: [], live: true };
  c.msgs.push(bot); c.updated = Date.now();
  EG.run = { id: uid(), chat: c.id };
  save(); renderEngine();
  let paintT = null; const paint = () => { if (!paintT) paintT = setTimeout(() => { paintT = null; egPaintLive(); }, 60); };
  try {
    const r = await fetch('./api/engine/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: prompt, session, runId: EG.run.id, model: S.settings.engineModel || '' }) });
    if (!r.ok || !r.body) throw new Error('Podium couldn’t start the engine');
    const rd = r.body.getReader(), td = new TextDecoder(); let buf = '', newBlock = false;
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += td.decode(value, { stream: true }); let k;
      while ((k = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, k); buf = buf.slice(k + 1); if (!line.trim()) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.error === 'no-claude') { bot.error = 'Claude Code isn’t installed on this computer. See the steps above.'; EG.status = null; }
        if (ev.type === 'session') bot.session = ev.id;
        if (ev.type === 'block') newBlock = true;
        if (ev.type === 'text') { if (newBlock && bot.text && !bot.text.endsWith('\n')) bot.text += '\n\n'; newBlock = false; bot.text += ev.text; }
        if (ev.type === 'tool') bot.tools.push({ name: ev.name, detail: ev.detail });
        if (ev.type === 'limits') { EG.usage = ev; egPaintUsage(); }
        if (ev.type === 'done' || ev.type === 'error') {
          if (ev.session) bot.session = ev.session;
          bot.out = ev.files || []; bot.tokens = ev.tokens || 0; bot.model = ev.model || ''; bot.denied = ev.denied || [];
          if (ev.type === 'error') bot.error = ev.stopped ? 'Stopped.' : ev.message;
        }
        paint();
      }
    }
  } catch (err) { bot.error = err.message || 'Lost the connection to the engine'; }
  bot.live = false; EG.run = null; clearTimeout(paintT); c.updated = Date.now();
  save();
  if (ui.view === 'engine') renderEngine();
  else toast(bot.error ? 'The engine stopped: ' + bot.error : 'The engine replied', 4000);
}

// Setup steps, each ticked off as Podium finds it. Each has a button that does the step for you;
// "Do it yourself" shows the command for anyone who'd rather use Terminal.
function egSetupSteps(s) {
  const mac = s.platform === 'darwin', win = s.platform === 'win32';
  const term = win ? 'PowerShell' : 'Terminal';
  return [
    { step: 'claude', done: s.claude, title: 'Install Claude Code', why: 'The Engine runs Claude Code, Anthropic’s app, on this computer.', btn: 'Install Claude Code', busy: 'Installing Claude Code… (about a minute)',
      manual: `Open ${term} and run:<pre><code>${win ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash'}</code></pre>` },
    { step: 'login', done: s.signedIn === true, title: 'Sign in to Claude', why: 'Use your Claude account (Pro or Max). The Engine uses that plan’s usage, with no extra cost.', btn: 'Sign in', need: s.claude ? null : 'Install Claude Code first.',
      busy: 'Your browser opened to sign in. Finish there, and this step ticks by itself.',
      manual: `In ${term}, run <code>claude</code> and sign in. Type <code>/exit</code> to leave.` },
    { step: 'python', done: s.python, title: mac ? 'Install Apple’s Command Line Tools' : 'Install Python', why: mac ? 'They include Python, which builds the Word files, and git, which gets the plugin.' : 'The Engine builds Word files with Python.', btn: mac ? 'Install the tools' : 'Install Python', busy: 'Installing Python…',
      manual: mac ? `In Terminal run:<pre><code>xcode-select --install</code></pre>Then click <b>Install</b> and <b>Agree</b> in the window that opens.` : `Install it from <a href="https://www.python.org/downloads/" target="_blank" rel="noopener">python.org</a> and tick “Add python.exe to PATH”.` },
    { step: 'plugin', done: !!s.engine, title: 'Get the debate-engine plugin', why: 'It teaches Claude to cut cards and build files in the house style. It’s private: ask the person who shared Podium with you to give your GitHub account access to the <b>Debate-Engine</b> repository. Without it the Engine still answers as plain Claude.', btn: 'Get the plugin', busy: 'Downloading the plugin…',
      need: !s.claude ? 'Install Claude Code first.' : mac && !s.python ? 'Install the Command Line Tools first (they include git).' : null,
      manual: `Run <code>claude</code> and ask it:<pre><code>Clone parkerhuynh/Debate-Engine into ~/Documents/Debate-Engine</code></pre>It helps you sign in to GitHub if needed.` },
  ];
}
// The button (or progress, or what went wrong) for one step.
function egStepAction(st, s) {
  const j = (s.setup || {})[st.step];
  if (st.done) return '';
  if (j && j.running) return `<div class="egrun"><span class="egspin" aria-hidden="true"></span>${st.busy}${st.step === 'login' ? `${j.url ? ` <a href="${esc(j.url)}" target="_blank" rel="noopener">Open the sign-in page</a>` : ''}<br><button class="link" data-esetup="login-terminal">Sign in with ${s.platform === 'win32' ? 'PowerShell' : 'Terminal'} instead</button>` : ''}</div>`;
  let msg = '';
  if (j && j.note) msg = `<p class="note egok">${esc(j.note)}</p>`;
  else if (j && j.error === 'needs-github') msg = `<p class="note egbad">Your computer isn’t signed in to GitHub yet, or your account doesn’t have access. Claude Code can sign you in: the button opens ${s.platform === 'win32' ? 'PowerShell' : 'Terminal'} with Claude Code, already asked to get the plugin. Answer its questions there.</p><div class="actions"><button class="btn solid" data-esetup="plugin-terminal">Get it with Claude Code</button></div>`;
  else if (j && j.error) msg = `<p class="note egbad">That didn’t work: ${esc(j.error)}</p>${j.log ? `<details class="eglog"><summary>Details</summary><pre>${esc(j.log.slice(-800))}</pre></details>` : ''}`;
  if (j && j.error === 'needs-github') return msg;
  return `${msg}<div class="actions">${st.need ? `<span class="note">${st.need}</span>` : `<button class="btn solid" data-esetup="${st.step}">${j && j.error ? 'Try again' : st.btn}</button>`}</div>`;
}
function egSetupHtml(s, full) {
  const steps = egSetupSteps(s);
  return `<ol class="egsteps">${steps.map(st => `<li class="${st.done ? 'ok' : ''}"><div class="egst"><span class="egchk" aria-hidden="true">${st.done ? '✓' : ''}</span><b>${st.title}</b>${st.done ? ' <span class="note">· done</span>' : ''}</div>${st.done && !full ? '' : `<div class="egsb"><p class="note">${st.why}</p>${egStepAction(st, s)}<details class="egman"${full ? ' open' : ''}><summary>Do it yourself instead</summary>${st.manual}</details></div>`}</li>`).join('')}</ol>`;
}
function egStatusHtml() {
  const s = EG.status;
  if (!s) return '<p class="note">Checking for Claude Code…</p>';
  if (s.claude && s.engine && s.python && s.signedIn !== false) return '';
  if (ui.egHideSetup && s.claude) return `<p class="note egwarn">Setup isn’t finished: ${s.signedIn === false ? 'Claude Code isn’t signed in' : !s.engine ? 'the debate-engine plugin isn’t found' : 'Python isn’t installed'}. <button class="link" data-ea="guide">Setup guide</button></p>`;
  return `<div class="egsetup"><div class="egsh"><h3>Set up the Engine (once per computer)</h3>${s.claude ? '<button class="link" data-ea="hidesetup">Hide</button>' : ''}</div>
    <p class="note">The Engine is Claude with the debate-engine skill: it cuts cards, builds blocks and files, writes theory and preps for teams. It runs Claude Code on this computer, so it needs a few things set up. Click each button in turn; steps turn green as they finish.</p>
    ${egSetupHtml(s)}
    <div class="actions"><button class="btn" data-ea="recheck">Check again</button></div></div>`;
}
function openEngineGuide() {
  const s = EG.status || {};
  openDrawer(`<div class="lbl">Engine</div><h2>Setup guide</h2>
    <p class="note">Everyone who uses the Engine sets it up once on their own computer.</p>${egSetupHtml(s, true)}
    <div><div class="lbl h">Good to know</div><ul class="note">
      <li>Files it makes go in <b>Documents/Podium Engine</b> (change it in Engine settings).</li>
      <li>It can search the web, read and write files in that folder, and run Python. Nothing else on your computer.</li>
      <li>If replies say Claude Code isn’t signed in, use <b>Sign in</b> above again.</li></ul></div>
    <div class="actions"><button class="btn" data-ea="recheck">Check again</button></div>`, 'engineguide');
  drawer.onclick = e => {
    const st = e.target.closest('[data-esetup]'); if (st) return egSetup(st.dataset.esetup);
    if (e.target.closest('[data-ea=recheck]')) { EG.status = null; closeDrawer(); egCheck(); }
  };
}
function openEngineSettings() {
  const st = S.settings, s = EG.status || {};
  openDrawer(`<div class="lbl">Engine</div><h2>Engine settings</h2>
    <p class="note">${s.claude ? 'Claude Code: ' + esc(s.claudePath || 'found') : 'Claude Code isn’t installed yet.'}<br>${s.engine ? 'debate-engine: ' + esc(s.engine.dir) + (s.engine.installed ? ' (installed in Claude Code)' : '') : 'debate-engine plugin not found.'}</p>
    <label><span class="lbl">Folder for the files it makes</span><input id="egDir" value="${esc(st.engineDir || '')}" placeholder="${esc(s.dir || '~/Documents/Podium Engine')}"></label>
    <p class="note">Tip: point this at a Dropbox folder to have files land there.</p>
    <label><span class="lbl">debate-engine plugin folder (only if it isn’t installed in Claude Code)</span><input id="egPlug" value="${esc(st.enginePath || '')}" placeholder="Found automatically"></label>
    <label><span class="lbl">Model</span>${seg('egmodel', [['', 'Default'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']], st.engineModel || '')}</label>
    <p class="note">The engine can search the web, read and write files in its folder, and run Python (to build Word files). It uses your Claude plan’s usage.</p>`, 'engine');
  const recheck = () => { save(); EG.status = null; egCheck(); };
  $('#egDir').addEventListener('change', ev => { st.engineDir = ev.target.value.trim(); recheck(); });
  $('#egPlug').addEventListener('change', ev => { st.enginePath = ev.target.value.trim(); recheck(); });
  $('[data-seg=egmodel]', drawer).addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { st.engineModel = b.dataset.v; save(); } });
}
