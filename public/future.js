/* Futuristic style: the clock on Home. Every other part of the style is in future.css, which also hides this in the other styles. */
(function () {
  const arc = (r, a, b) => { const p = d => { const t = (d - 90) * Math.PI / 180; return `${(100 + r * Math.cos(t)).toFixed(2)} ${(100 + r * Math.sin(t)).toFixed(2)}`; }; return `M${p(a)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${p(b)}`; };
  function dial() {
    const now = new Date(), td = today(), h = now.getHours();
    const mine = S.tasks.filter(t => t.date === td), done = mine.filter(t => t.done).length;
    const time = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/\s*[AP]M$/i, '');
    const said = mine.length ? `${done} of ${mine.length} done` : 'No tasks today';
    return `<svg viewBox="0 0 200 200" aria-hidden="true">${Array.from({ length: 24 }, (_, i) => `<path class="h ${i <= h ? 'on' : ''}" d="${arc(92, i * 15 + 2, i * 15 + 13)}"/>`).join('')}
      <circle class="tk" cx="100" cy="100" r="78"/>${!done ? '' : done === mine.length ? '<circle class="td" cx="100" cy="100" r="78"/>' : `<path class="td" d="${arc(78, 0, done / mine.length * 360)}"/>`}
      <path class="sec" style="animation-delay:-${now.getSeconds()}s" d="M100 16V28"/></svg><b>${esc(time)}</b><span>${esc(said)}</span>`;
  }
  const home0 = RENDERERS.home;
  RENDERERS.home = renderHome = function () {
    const r = home0.apply(this, arguments), tools = $('#v-home .homehero>.tools');
    if (tools) tools.insertAdjacentHTML('beforebegin', `<div class="futdial" title="The time, the hours gone today, and today’s tasks">${dial()}</div>`);
    return r;
  };
  setInterval(() => { const d = $('#v-home.on .futdial'); if (d && document.documentElement.classList.contains('future')) d.innerHTML = dial(); }, 15000);
})();
