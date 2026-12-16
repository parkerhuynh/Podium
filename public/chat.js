/* ================= Partner chat =================
   Quick messages to your partner (or coach) during prep, through Team sync's encrypted relay. Each message is kept with
   the round it was sent in (the flow you had open, or your next round on a tournament day), so you can read a round's
   chat again later. Needs a team code (Team sync); nothing goes anywhere else. No AI. */
const chats = () => (S.chat = S.chat || []);
const CH = { round: '', all: false, seen: +localStorage.getItem('podium-chat-seen') || 0 };
if (typeof TEAM_COLS !== 'undefined') {
  TEAM_COLS.push({ k: 'chat', name: 'Partner chat', get: chats, set: a => S.chat = a, keep: () => true, local: [], label: () => 'a message', group: 'chat', quiet: true });
  TEAM_GROUPS.push(['chat', 'Partner chat']);
}
// The round a message belongs to: the flow on screen, then today's tournament round.
function chRound() {
  if (ui.view === 'flow' && typeof curFlow === 'function') { const f = curFlow(); if (f) return { key: 'f:' + f.id, label: flowTitle(f) }; }
  if (typeof dyNow === 'function') { const n = dyNow(); if (n && n.nx) return { key: 'r:' + n.t.id + ':' + n.nx.r.name, label: `${n.t.name} ${n.nx.r.name}${n.nx.opp ? ' vs ' + n.nx.opp : ''}` }; }
  return { key: '', label: '' };
}
const chMine = m => m.by === shareName();
const chUnread = () => chats().filter(m => !chMine(m) && (m.at || 0) > CH.seen).length;
function chSeen() { CH.seen = Date.now(); try { localStorage.setItem('podium-chat-seen', String(CH.seen)); } catch { } }
function chSend(text, rd) {
  text = String(text || '').trim().slice(0, 2000); if (!text) return;
  rd = rd || chRound();
  chats().push({ id: uid(), text, at: Date.now(), by: shareName(), rk: rd.key, rl: rd.label });
  if (chats().length > 1000) S.chat = chats().slice(-1000);
  save(); chSeen(); chPaint();
}
const chTime = t => { const d = new Date(t), td = new Date().toDateString() === d.toDateString(); return (td ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ') + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
function chListHTML(rk, all) {
  const list = chats().filter(m => all || !rk || m.rk === rk).slice().sort((a, b) => a.at - b.at).slice(-200);
  let last = '';
  return list.map(m => { const head = all && m.rl && m.rl !== last ? `<div class="chround lbl">${esc(m.rl)}</div>` : ''; last = m.rl || last;
    return `${head}<div class="chmsg ${chMine(m) ? 'me' : ''}"><div class="chmeta lbl">${esc(chMine(m) ? 'You' : m.by || 'Partner')} · ${esc(chTime(m.at))}</div><div class="chtext">${esc(m.text)}</div></div>`; }).join('')
    || `<p class="note">${rk && !all ? 'No messages for this round yet.' : 'No messages yet.'}</p>`;
}
const CH_QUICK = ['Prep?', 'Read the CP', 'Go for T', 'Extend the DA', 'Kick the K', 'Need a card on…', 'Got it', 'Time check'];
// The chat box: in the drawer, or inside Tournament day mode (id prefix keeps them apart).
function chBoxHTML(px, rd) {
  const on = typeof teamCode === 'function' && teamCode();
  if (!on) return `<p class="note">Partner chat goes through Team sync. Make a team code and give it to your partner (or join theirs), and you can message each other here.</p><div class="actions"><button class="btn solid" data-chteam>Set up Team sync</button></div>`;
  const all = px === 'dr' && CH.all;
  return `${px === 'dr' ? `<div class="chhead">${rd.label ? `<span class="lbl">${all ? 'Every round' : esc(rd.label)}</span>` : '<span class="lbl">Not in a round: messages are kept without one</span>'}${rd.key ? `<button class="link" data-ch="all">${all ? 'This round' : 'Every round'}</button>` : ''}</div>` : ''}
    <div class="chlist" id="${px}ChList" aria-live="polite">${chListHTML(rd.key, all || !rd.key)}</div>
    <div class="chquick">${CH_QUICK.map(q => `<button type="button" class="btn" data-chq="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form class="chform" data-chform="${px}" autocomplete="off"><input placeholder="Message your partner — Enter sends" aria-label="Message your partner" maxlength="2000"><button class="btn solid">Send</button></form>`;
}
function openChat() {
  const rd = chRound(); CH.rd = rd;
  openDrawer(`<div class="lbl">Team</div><h2>Partner chat</h2>${chBoxHTML('dr', rd)}`, 'chat');
  chSeen(); chScroll(); paintTeam();
  const i = $('#drawer .chform input'); if (i) setTimeout(() => i.focus(), 30);
  drawer.onclick = e => { if (e.target.closest('[data-ch=all]')) { CH.all = !CH.all; openChat(); } };
}
function chScroll() { for (const el of $$('.chlist')) el.scrollTop = el.scrollHeight; }
function chPaint() {
  if (ui.drawer === 'chat') { const l = $('#drChList'); if (l) { l.innerHTML = chListHTML(CH.rd.key, CH.all || !CH.rd.key); chSeen(); } }
  const dl = $('#dyChList'); if (dl && typeof dyNow === 'function') { const n = dyRoundKey(); dl.innerHTML = chListHTML(n.key, !n.key); if (ui.view === 'day') chSeen(); }
  chScroll(); paintTeam();
}
// Sending: from the drawer or from day mode; quick buttons fill the box (Enter sends).
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-chform]'); if (!f) return; e.preventDefault();
  const i = $('input', f); chSend(i.value, f.dataset.chform === 'dy' && typeof dyRoundKey === 'function' ? dyRoundKey() : CH.rd); i.value = ''; i.focus();
});
document.addEventListener('click', e => {
  const q = e.target.closest('[data-chq]'); if (!q) return;
  const f = q.closest('.chquick').nextElementSibling, i = f && $('input', f); if (!i) return;
  i.value = q.dataset.chq.endsWith('…') ? q.dataset.chq.slice(0, -1) + ' ' : q.dataset.chq; i.focus();
});
// New messages from your partner: a note at the bottom, the list redrawn, and a count on the Team badge.
if (typeof teamRepaint === 'function') {
  const chTeamRepaint = teamRepaint;
  let had = new Set(chats().map(m => m.id));
  teamRepaint = function () {
    chTeamRepaint.apply(this, arguments);
    const fresh = chats().filter(m => !had.has(m.id) && !chMine(m) && Date.now() - (m.at || 0) < 10 * 60000); had = new Set(chats().map(m => m.id));
    if (fresh.length && ui.drawer !== 'chat') chPop(fresh[fresh.length - 1], fresh.length);
    chPaint();
  };
}
// A new message pops up in the corner on any page (Flow and Docs included); the bar under it runs down to the left, then it goes.
function chPop(m, n) {
  $('#chPop')?.remove();
  const p = document.createElement('div'); p.id = 'chPop'; p.className = 'chpop'; p.setAttribute('role', 'status');
  p.innerHTML = `<button class="chpopx" aria-label="Dismiss">×</button><div class="lbl">${esc(m.by || 'Partner')}${n > 1 ? ` · ${n} new` : ''}</div><div class="chpopt">${esc(m.text.length > 160 ? m.text.slice(0, 160) + '…' : m.text)}</div><button class="link" data-chopen>Reply</button><i class="chpopbar"></i>`;
  document.body.append(p);
  const bye = () => { p.classList.add('out'); setTimeout(() => p.remove(), 300); };
  let t = setTimeout(bye, 7000);
  p.onmouseenter = () => { clearTimeout(t); p.classList.add('hold'); };
  p.onmouseleave = () => { p.classList.remove('hold'); t = setTimeout(bye, 2500); };
  p.onclick = e => { if (e.target.closest('.chpopx, [data-chopen]')) bye(); };
}
// Sidebar: a chat button with the unread count (only with a team code).
ICONS.chat = '<path d="M3 5h12v8H8l-4 3V5z"/><path d="M15 9h6v8l-3-2h-6v-2"/>';
function chNavPaint() {
  const foot = $('.navfoot'); if (!foot) return;
  let b = $('#chNav');
  if (!b) { foot.insertAdjacentHTML('afterbegin', `<button id="chNav" class="iconbtn" data-chopen title="Partner chat" aria-label="Partner chat">${ic('chat')}<b class="chnavn" hidden></b></button>`); b = $('#chNav'); }
  const on = typeof teamCode === 'function' && !!teamCode(), n = on ? chUnread() : 0;
  b.hidden = !on; const c = $('.chnavn', b); c.hidden = !n; c.textContent = n > 9 ? '9+' : n;
  b.setAttribute('aria-label', n ? `Partner chat, ${n} unread` : 'Partner chat');
}
if (typeof paintTeam === 'function') {
  const chPaintTeam = paintTeam;
  paintTeam = function () {
    chPaintTeam.apply(this, arguments); chNavPaint();
    const el = $('#teamBox'); if (!el || !teamCode()) return;
    const n = chUnread();
    el.insertAdjacentHTML('beforeend', `<button class="link chbadge" data-chopen title="Partner chat">Chat${n ? ` <b class="chn">${n}</b>` : ''}</button>`);
  };
}
document.addEventListener('click', e => { if (e.target.closest('[data-chopen]')) openChat(); if (e.target.closest('[data-chteam]')) openTeam(); });
(window.CMDK_EXTRA = window.CMDK_EXTRA || []).push(add => add('Do', 'Partner chat', 'Message your partner', openChat, '', 'message team partner talk send text'));
chNavPaint();
