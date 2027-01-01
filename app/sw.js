/* Podium in the browser: keeps a copy of the app so it opens without internet (in a round with bad Wi-Fi).
   Online, every file comes fresh from the website (so updates show up right away) and the copy is refreshed. */
'use strict';
const CACHE = 'podium-4.9.1';
const ASSETS = ["./app.css","./app.js","./backup.js","./boot.js","./callpopout.html","./cards.js","./caselist-signin.html","./changelog.json","./chat.js","./checklist.js","./coach.js","./cutcheck.js","./cutter.css","./cutter.js","./day.js","./debate.js","./docdrop.js","./dochist.js","./drill1ac.js","./drillcards.js","./drillplus.js","./drills.js","./drilltexts.js","./engine.js","./errors.js","./feedback.js","./files.js","./find.js","./flow.js","./flowimport.js","./focus.js","./fonts/carlito-400-italic.woff2","./fonts/carlito-400.woff2","./fonts/carlito-700.woff2","./fonts/chakra-petch-500.woff2","./fonts/chakra-petch-600.woff2","./fonts/tinos-400-italic.woff2","./fonts/tinos-400.woff2","./fonts/tinos-700.woff2","./future.css","./future.js","./home.js","./homew.js","./icon-192.png","./icon-512.png","./icon-blue-512.png","./icon-blue.svg","./icon.svg","./index.html","./judges.css","./judges.js","./judging.css","./judging.js","./keys.js","./legal.html","./livedoc.js","./look.css","./macbar.css","./macbar.html","./macbar.js","./macbarpanel.js","./manifest.json","./mobile.css","./mobile.js","./myteam.js","./notes.css","./notes.js","./office.js","./opp.js","./pairalerts.js","./phoneday.js","./podi.css","./podi.js","./polish.css","./polish.js","./power.css","./power.js","./practice.css","./practice.js","./prefs.js","./recap.js","./recorder.js","./redesign.css","./redesign.js","./remind.js","./rfds.css","./rfds.js","./rounds.css","./scorer.js","./scout.css","./scout.js","./share.js","./signin.js","./split.css","./split.js","./stats.js","./streak.js","./stt-worker.js","./team.js","./teamday.css","./tour.js","./tourn.js","./web-after.js","./web.css","./web.js","./whatsnew/docs.webp","./whatsnew/phone.webp","./whatsnew/sources.webp","./whatsnew/workspaces.webp","./workspaces.css","./workspaces.js"];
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

/* Phone alerts (public/pairalerts.js, cloud/push.js): Podium Cloud pushes "Round 3 pairings are out" and the like. */
self.addEventListener('push', e => {
  let m = {}; try { m = e.data ? e.data.json() : {}; } catch { m = { title: 'Podium', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(m.title || 'Podium', { body: m.body || '', tag: m.tag || 'podium', icon: new URL('icon-192.png', self.registration.scope).href, data: { url: m.url || '#tourn' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || '#tourn', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    return c ? c.focus().then(w => (w || c).navigate ? (w || c).navigate(url) : null).catch(() => null) : self.clients.openWindow(url);
  }));
});
