/* ================= openCaselist sign-in, another way =================
   Card search → openCaselist asks for your Tabroom email and password, which openCaselist checks with Tabroom. That
   fails for anyone who signs in to Tabroom with Google (they have no Tabroom password), and the desktop app's
   "Sign in on the openCaselist website" window only exists in newer installers. This adds a third way that works in
   any version: sign in on opencaselist.com in your usual web browser, then click a "Send to Podium" bookmark there.
   It opens Podium's own page (caselist-signin.html) with the sign-in, and one button hands it to Podium. */

// The bookmark: on opencaselist.com it reads the site's sign-in cookie and opens Podium's page with it.
function siBookmarklet() {
  const origin = location.origin.replace(/[^a-zA-Z0-9:/.\-]/g, '');
  const js = `(function(){var m=document.cookie.match(/(?:^|;\\s*)caselist_token=([^;]+)/);if(!/opencaselist\\.com$/.test(location.hostname)){alert('Open opencaselist.com and sign in there first, then click this bookmark.');return;}if(!m){alert('Sign in to openCaselist on this page first, then click this bookmark again.');return;}location.href='${origin}/caselist-signin.html#t='+encodeURIComponent(m[1]);})();`;
  return 'javascript:' + encodeURI(js);
}
function siHelpHTML() {
  return `<details class="sibrowser"><summary>Sign in with your browser (for Google sign-ins, or if the password won’t work)</summary>
    <ol>
      <li>Drag this button to your browser’s bookmarks bar: <a class="btn sibm" href="${esc(siBookmarklet())}" title="Drag me to your bookmarks bar" onclick="event.preventDefault();toast('Drag it to your bookmarks bar instead of clicking it here')">Send to Podium</a> <button type="button" class="link" data-sicopy>or copy it</button> <span class="lbl">(then make a new bookmark and paste it as the address)</span></li>
      <li>Open <a href="https://opencaselist.com/" target="_blank" rel="noopener">opencaselist.com</a> in that browser and sign in there.</li>
      <li>On openCaselist, click the <b>Send to Podium</b> bookmark, then press <b>Use this sign-in in Podium</b>.</li>
    </ol>
    <p class="note">The sign-in goes from your browser straight to Podium on this computer. openCaselist itself only takes a Tabroom email and password: if you use Google on Tabroom, set a Tabroom password first (on tabroom.com, “Forgot password”).</p>
    <form class="sipaste" autocomplete="off"><input name="tok" placeholder="Or paste a sign-in code" aria-label="openCaselist sign-in code" spellcheck="false"><button class="btn">Use it</button></form></details>`;
}

const siClBarBase = clBar;
clBar = function () {
  siClBarBase.apply(this, arguments);
  const f = $('#clSignin'); if (!f || $('.sibrowser', f)) return;
  f.insertAdjacentHTML('beforeend', siHelpHTML());
};

// The pasted code, or a sign-in finished in the browser: check again when Podium gets focus back.
document.addEventListener('submit', async e => {
  if (!e.target.matches || !e.target.matches('.sipaste')) return;
  e.preventDefault(); e.stopPropagation();
  const tok = e.target.tok.value.trim(), msg = $('#clSignin .clmsg'); if (!tok) return;
  if (msg) msg.textContent = 'Signing in…';
  try {
    const r = await api('POST', './api/caselist/token', { token: tok });
    if (r.error) { if (msg) msg.textContent = r.error; return; }
    CL.lists = null; await clLiveRefresh(); toast('Signed in to openCaselist');
  } catch (err) { if (msg) msg.textContent = err.message; }
}, true);
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-sicopy]')) return;
  try { await navigator.clipboard.writeText(siBookmarklet()); toast('Bookmark copied: make a new bookmark and paste it as the address'); } catch { toast('Couldn’t copy. Drag the button to your bookmarks bar instead.'); }
});
window.addEventListener('focus', () => { if (ui.view === 'cards' && typeof CL !== 'undefined' && CL.live && !CL.live.signedIn && $('#clSignin')) clLiveRefresh(); });
