// Draws the menu bar panel from the state the main window sends; its buttons send commands back.
(() => {
  const A = window.podiumApp && window.podiumApp.mac; if (!A) return;
  let st = null, drawn = '';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const btn = (c, t, cls = '') => `<button class="${cls}" data-c="${c}">${esc(t)}</button>`;
  const when = at => {
    const ms = new Date(at).getTime() - Date.now(), m = Math.round(Math.abs(ms) / 60000), t = m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '');
    return ms > 0 ? 'in ' + t : m < 1 ? 'starting now' : 'started ' + t + ' ago';
  };
  function draw() {
    if (!st) return;
    document.documentElement.toggleAttribute('data-dark', !!st.dark);
    const n = st.next, t = st.timer;
    let h = `<header><img alt="" src="/${st.logo === 'blue' ? 'icon-blue.svg' : 'icon.svg'}"><b>Podium</b>${btn('open', 'Open', 'first')}${btn('settings', 'Settings')}</header>`;
    if (n) {
      const time = n.at ? new Date(n.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
      h += `<section><small>${n.done ? 'Last round' : 'Next round'} · ${esc(n.tourn)}</small><h1>${esc(n.name)}${time ? ' · ' + esc(time) : ''}</h1>
        ${n.at && !n.done ? `<div class="cd">${esc(when(n.at))}</div>` : ''}
        <p><span class="${n.side === 'A' ? 'aff' : 'neg'}">${esc(n.sideName)}</span> vs ${esc(n.opp)}${n.room ? ' · Room ' + esc(n.room) : ''}</p>
        ${n.judge ? `<p class="mut">Judge: ${esc(n.judge)}${n.pref ? ' · your pref ' + esc(n.pref) : ''}</p>` : ''}
        <div class="btns">${n.done ? '' : btn('prep', 'Prep sheet', 'solid')}${n.flow ? btn('flow', 'Open the flow') : n.done ? '' : btn('flow', 'Start a flow')}${btn('day', 'Day mode')}</div></section>`;
    }
    if (t) {
      h += `<section class="timer"><small>${t.kind === 'speech' ? 'Speech timer' : 'Prep timer'}</small><div><span class="time">${mmss(t.left)}</span><small>${esc(t.label)} · of ${mmss(t.total)}</small></div>
        <progress max="${t.total || 1}" value="${Math.max(0, t.total - t.left)}"></progress>
        <div class="btns">${btn(t.kind === 'speech' ? 'go' : 'prep' + t.kind, t.running ? 'Pause' : 'Start', 'solid')}${t.kind === 'speech' ? btn('reset', 'Reset') : btn('go', 'Speech timer')}${t.prep.map(([k, name, left]) => btn('prep' + k, name + ' prep ' + mmss(left))).join('')}</div></section>`;
    } else if (st.hasFlow) h += `<section class="timer"><small>Speech timer</small><div class="btns">${btn('go', 'Start the speech timer', 'solid')}</div></section>`;
    h += `<div class="quick">${btn('drill', 'Start a drill')}${btn('newflow', 'New flow')}${btn('cards', 'Card search')}</div>`;
    // only redraw on a change, so a button never vanishes under the pointer
    if (h !== drawn) { drawn = h; document.getElementById('m').innerHTML = h; A.height(document.getElementById('m').offsetHeight); }
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) A.command(b.dataset.c); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') window.blur(); });
  A.onState(s => { st = s; draw(); });
  setInterval(draw, 15000);
})();
