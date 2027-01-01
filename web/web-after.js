/* Podium in the browser: the parts that run after the app's own scripts (tools/build-web.js puts this last). */
(function () {
'use strict';
// Pages that need the desktop app: going to one explains why, and stays where you were.
const DESK = {
  engine: ['Engine', 'Engine runs Claude Code on your computer with your own Claude account.'],
};
const go0 = go;
go = function (v) {
  if (DESK[v]) {
    const [name, why] = DESK[v];
    openDrawer(`<div class="lbl">Desktop app</div><h2>${esc(name)} is in the desktop app</h2>
      <div class="webdesk"><p>${esc(why)}</p>
      <p>Everything else works here, and Team sync (in More) keeps this browser and your computer the same.</p>
      <div class="actions"><a class="btn solid" href="../" target="_blank" rel="noopener">Get the desktop app</a></div></div>`, 'webdesk');
    if (location.hash.slice(1) === v) history.replaceState(null, '', location.pathname + (ui.view ? '#' + ui.view : ''));
    return;
  }
  return go0.apply(this, arguments);
};
// Phones close apps without warning: save the moment Podium goes to the background.
document.addEventListener('visibilitychange', () => { if (document.hidden && (pending || saving)) flush(); });
addEventListener('pagehide', () => { if (pending) flush(); });
})();
