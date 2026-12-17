/* Podium in the browser: keeps a copy of the app so it opens without internet (in a round with bad Wi-Fi).
   Online, every file comes fresh from the website (so updates show up right away) and the copy is refreshed. */
'use strict';
const CACHE = 'podium-4.3.2';
const ASSETS = ["./app.css","./app.js","./backup.js","./boot.js","./cards.js","./caselist-signin.html","./changelog.json","./chat.js","./checklist.js","./coach.js","./cutcheck.js","./cutter.css","./cutter.js","./day.js","./debate.js","./drillcards.js","./drills.js","./engine.js","./feedback.js","./files.js","./find.js","./flow.js","./focus.js","./fonts/carlito-400-italic.woff2","./fonts/carlito-400.woff2","./fonts/carlito-700.woff2","./fonts/tinos-400-italic.woff2","./fonts/tinos-400.woff2","./fonts/tinos-700.woff2","./icon-192.png","./icon-512.png","./icon-blue-512.png","./icon-blue.svg","./icon.svg","./index.html","./judges.css","./judges.js","./legal.html","./livedoc.js","./look.css","./manifest.json","./mobile.css","./mobile.js","./notes.css","./notes.js","./office.js","./opp.js","./phoneday.js","./polish.css","./polish.js","./power.css","./power.js","./prefs.js","./recap.js","./recorder.js","./redesign.css","./redesign.js","./remind.js","./rfds.css","./rfds.js","./rounds.css","./scorer.js","./scout.css","./scout.js","./share.js","./signin.js","./split.css","./split.js","./stats.js","./streak.js","./stt-worker.js","./team.js","./teamday.css","./tour.js","./tourn.js","./ui21.js","./web-after.js","./web.css","./web.js","./whatsnew/docs.webp","./whatsnew/phone.webp","./whatsnew/sources.webp","./whatsnew/workspaces.webp","./workspaces.css","./workspaces.js"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).catch(() => { }).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('podium-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\/api\//.test(u.pathname)) return;
  const scope = new URL('./', self.registration.scope).pathname; if (!u.pathname.startsWith(scope)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
