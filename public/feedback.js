/* ---------- Send feedback: a box anyone can fill in, then post it on GitHub or send it with no account ----------
   Reached from the sidebar's speech-bubble button, Settings → About, and ⌘K ("feedback", "bug", "idea").
   Nothing is sent by Podium itself: each button opens the user's browser with the text filled in. */
// The no-account route: a Google Form with one paragraph question, opened with the text prefilled.
// FB_FORM = the form's ".../viewform" address, FB_FIELD = the question's "entry.123456" name from a prefilled link.
// Left empty, the "Send without an account" button is hidden.
const FB_FORM = 'https://docs.google.com/forms/d/e/1FAIpQLScjwRfFO8CAtzsXD3ybPUbKGS4Ps5cUSyE4yUWnowitNOlU-g/viewform';
const FB_FIELD = 'entry.721115207';
const FB_REPO = 'https://github.com/parkerhuynh/Podium';
ICONS.feedback = '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>';

function fbInfo() {
  const ua = navigator.userAgent, os = /Mac/.test(navigator.platform) ? 'Mac' : /Win/.test(navigator.platform) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : navigator.platform || 'unknown';
  const where = window.PODIUM_WEB ? 'browser version' : /Electron/.test(ua) ? 'desktop app' : 'browser';
  return `Podium ${(G.update && G.update.current) || '?'} · ${os} · ${where} · page: ${ui.view || 'home'}`;
}
function openFeedback(kind) {
  if ($('#fbBox')) return;
  const draft = JSON.parse(localStorage.getItem('dd-feedback') || '{}');
  kind = kind || draft.kind || 'bug';
  const box = document.createElement('div');
  box.id = 'fbBox'; box.className = 'terms-gate fbbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'fbH');
  box.innerHTML = `<div class="terms-card">
    <h2 id="fbH">Send feedback</h2>
    <p class="note">Found a problem, or have an idea? Tell us here. Anyone can read what's posted on GitHub, so leave out anything private.</p>
    ${seg('fbkind', [['bug', 'Something’s wrong'], ['idea', 'An idea'], ['q', 'A question']], kind)}
    <input id="fbTitle" placeholder="In a few words" maxlength="120" value="${esc(draft.title || '')}" aria-label="Title">
    <textarea id="fbText" rows="6" placeholder="What happened, or what would help? If something broke, what did you click just before?" aria-label="Details">${esc(draft.text || '')}</textarea>
    <label class="chk"><input type="checkbox" id="fbInfo" ${draft.info === false ? '' : 'checked'}><span>Add my Podium version and computer type <span class="note">(${esc(fbInfo())})</span></span></label>
    <div class="actions">
      ${FB_FORM ? '<button class="btn solid" data-fb="form">Send without an account</button>' : ''}
      <button class="btn ${FB_FORM ? '' : 'solid'}" data-fb="gh">Post on GitHub</button>
      <button class="btn" data-fb="copy">Copy</button>
      <button class="link" data-fb="close">Close</button>
    </div>
    <p class="note">${FB_FORM ? 'Sending without an account opens a short form in your browser. ' : ''}Posting on GitHub needs a free GitHub account. Each button opens your browser with your words filled in; nothing is sent until you press send there.</p>
  </div>`;
  document.body.appendChild(box);
  const v = () => {
    const k = segVal($('[data-seg=fbkind]', box)) || 'bug';
    return { kind: k, title: $('#fbTitle', box).value.trim(), text: $('#fbText', box).value.trim(), info: $('#fbInfo', box).checked };
  };
  const keep = () => localStorage.setItem('dd-feedback', JSON.stringify(v()));
  const body = d => (d.text || '(no details)') + (d.info ? '\n\n---\n' + fbInfo() : '');
  const label = { bug: 'Problem', idea: 'Idea', q: 'Question' };
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') { keep(); close(); } };
  document.addEventListener('keydown', onKey);
  box.addEventListener('input', keep);
  box.addEventListener('click', e => {
    if (e.target === box) { keep(); close(); return; }
    const a = e.target.closest('[data-fb]')?.dataset.fb; if (!a) return;
    const d = v();
    if (a === 'close') { keep(); close(); return; }
    if (a !== 'copy' && !d.title && !d.text) { toast('Write a few words first'); $('#fbTitle', box).focus(); return; }
    const full = `${label[d.kind]}: ${d.title || '(no title)'}\n\n${body(d)}`;
    if (a === 'copy') { navigator.clipboard.writeText(full).then(() => toast('Copied'), () => toast('Couldn’t copy')); return; }
    let url;
    // GitHub refuses very long addresses, so the text is cut at about 6,000 characters
    if (a === 'gh') url = `${FB_REPO}/issues/new?title=${encodeURIComponent(`${label[d.kind]}: ${d.title || d.text.slice(0, 60)}`)}&body=${encodeURIComponent(body(d).slice(0, 6000))}`;
    if (a === 'form') url = `${FB_FORM}?usp=pp_url&${FB_FIELD}=${encodeURIComponent(full.slice(0, 6000))}`;
    window.open(url, '_blank', 'noopener');
    localStorage.removeItem('dd-feedback');
    close();
    toast('Opened in your browser. Thanks!', 4000);
  });
  ($('#fbTitle', box).value ? $('#fbText', box) : $('#fbTitle', box)).focus();
}
(function () {
  // sidebar: a speech-bubble button next to Settings
  const foot = $('.navfoot'), set = $('#appSettings');
  if (foot && set) set.insertAdjacentHTML('beforebegin', `<button id="fbNav" class="iconbtn" title="Send feedback" aria-label="Send feedback">${ic('feedback')}</button>`);
  $('#fbNav')?.addEventListener('click', () => openFeedback());
  document.addEventListener('click', e => { const b = e.target.closest('[data-feedback]'); if (b) { e.preventDefault(); openFeedback(b.dataset.feedback || ''); } });
  const items0 = cmdkItems;
  cmdkItems = function () {
    const out = items0.apply(this, arguments);
    out.push({ kind: 'Do', name: 'Send feedback', sub: 'Report a problem or share an idea', run: () => openFeedback(), key: '', also: 'bug report issue idea suggestion help contact problem broken' });
    return out;
  };
})();
