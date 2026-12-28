/* ================= Introduction tour =================
   Walks a new user through every part of Podium: it opens each page and points at it.
   Starts after the terms on first open; Settings → "Take the tour" runs it again. */
const TOUR = [
  { title: 'Welcome to Podium', body: 'Your debate workspace: plan your week, research, prep, flow rounds, and get help from the debate engine. This quick tour shows you every part. It takes about a minute: → or Next moves on, Esc skips it.' },
  { view: 'home', el: '.nav [data-view=home]', title: 'Home', body: 'Where Podium opens: today’s tasks, countdowns to your tournaments, prep steps coming due, your checklists and last flow. On a tournament day your next round is on top, with a button that starts its flow already filled in. The strip on top shows your debate hours, tasks done, your streak and your speaking speed. Press Edit widgets to move, resize, remove or add the boxes. Press H to come back here.' },
  { view: 'home', el: '#v-home [data-h=cmdk]', title: 'Find anything', body: '⌘K (Ctrl+K) finds any page, action, tournament, flow, checklist or task: type a few letters and press Enter. Each page and action shows its shortcut key there. ⌘F (Ctrl+F) finds words on the page you’re on, and ? lists every shortcut.' },
  { view: 'home', el: '#v-home .homesetup', title: 'Get set up', body: 'New to Podium? This list on Home walks you through the basics: your name, a tournament, a task, a first flow, a card and a drill. Each one ticks itself off when you do it, and the list goes away once it’s done (or press Hide).' },
  { view: 'tasks', el: '.nav [data-view=tasks]', title: 'Tasks', body: 'Your to-do list. Type a task and press Enter, and pick a category: Debate, School, Work or Personal. ▶ times how long a task takes. Tasks with a date can show up on your Google Calendar. Under the list, the file checklist tracks the parts of a file you’re making, with a due date. In a team workspace you can give the file to a teammate: it shows on their Home, and the Squad dashboard lists what’s late.' },
  { view: 'calendar', el: '.nav [data-view=calendar]', title: 'Calendar', body: 'Your tasks by month or week, with your Google Calendar events once you connect it (Connect Google, at the top of this page). Click a day to see it or add a task to it. Your tournaments show on their days with a countdown, and Tabroom’s upcoming ones can be switched on. Each tournament’s prep steps show on their due dates.' },
  { view: 'tracker', el: '.nav [data-view=tracker]', title: 'Tracker', body: 'Times your work: daily and weekly totals, a 14-day chart by category, and a weekly debate-hours goal.' },
  { view: 'notes', el: '.nav [data-view=notes]', title: 'Notes', body: 'Debate notes, one document each, a little like Google Docs: titles and headings, bold, underlining, highlighting and lists. They save as you type. The search bar looks through every note and suggests the words your notes use most. Import a Google Doc by its link or a Word file, and download any note as Word. No AI.' },
  { view: 'tourn', el: '.nav [data-view=tourn]', title: 'Tournaments', body: 'Upcoming lists the tournaments on Tabroom, with an icon for online or in person: press I’m going and Calendar counts down the days. Each one gets a prep checklist, and on the day your next round sits on top. For yours, paste a Tabroom link and pairings come in as they’re posted; sign in to Tabroom (optional) to get results and schools too, or click who won. You get every team’s record, the top teams, the elim bracket, who you might hit next, and a Stats tab with every team’s chance to break (from their record and Extinction.GG Elo), win odds for the round, teams that are out, what the field reads and trends like aff and neg win rates. Season follows your team across tournaments. Click any judge’s name for their profile, and Prep sheet gives you one printable page for a round. Podium reminds you 15 minutes before each round.' },
  { view: 'judge', el: '#v-judge', title: 'Judge profiles and prep sheets', body: 'Everything on one judge on one page: your rounds in front of them, what they said in their RFDs, how they vote, where you’ve preffed them and your notes. A round prep sheet puts an opponent and a judge on one printable page, with your history against both and your blocks for what they run. Open them from Tournaments, Judge prefs, RFDs or ⌘K.' },
  { view: 'prefs', el: '.nav [data-view=prefs]', title: 'Judge prefs', body: 'One pref sheet per tournament. Paste the judge list from Tabroom or a spreadsheet, then put each judge in a tier (with the tournament’s limits checked as you go) or rank them all in order for ordinals. All judges keeps every judge you’ve preffed, where you put them each time, and your notes and tags, and Fill from past prefs starts a new sheet from it.' },
  { view: 'rfds', el: '.nav [data-view=rfds]', title: 'Team profile', body: 'Your team’s season is on the Profile tab. On the RFDs tab, write down each judge’s reasons for decision, round by round, with who won. The page counts the words and phrases that come up most in your wins (green) and your losses (red), so you can see what keeps winning and losing you rounds. Import a feedback doc you already keep, and export everything as a Word file in the same layout. Common judging words like dropped or winning are left out of the counts, and you can edit that list. The Season stats tab shows your win rate by side, argument, judge and tournament. No AI. The Opponents tab keeps a page for each team you’ve faced: their arguments, judges and results.' },
  { view: 'scout', el: '.nav [data-view=scout]', title: 'Scouting', body: 'Scouting sheets track what the teams at a tournament have read, Neg and Aff, with teams filled in from Tabroom and stats on repeats. The Teams tab looks up any school or team on openCaselist: their disclosed rounds, round reports and cites, filtered by side, with open-source files a click away.' },
  { view: 'home', el: '#homeTeam', title: 'My team', body: 'Pick your debate team code and see your team’s season: record by side and in elims, rounds, tournaments and practice hours, with a picture you can share.' },
  { view: 'cut', el: '.nav [data-view=cut]', title: 'Docs', body: 'A document editor for cutting cards, laid out like the debate editors: a ribbon with Pocket, Hat, Block, Tag, Analytic and Undertag styles, a navigation pane, and a page view under Doc, where Doc settings change the font, size, spacing, pocket box, hat underline and colors. Zoom from the status bar (⌥− ⌥=), and Read mode (⌥R) shows just tags, cites and highlighted words. The keys follow the team formatting guide: F1 cite, F2 paste, F3 condense, F4 Block, F5 Hat, F6 Pocket, F7 Tag, F8 highlight (blue by default), F9 underline, F10 emphasis, F12 clear, ⌘/Ctrl+/ shrink. Paste a link and the article comes in with its cite written in the team format. No AI, so it uses none of your Claude plan.' },
  { view: 'cut', el: '#cxBar', title: 'Cards go everywhere', body: 'Click in a card to copy it, send it to your speech doc (` key) or CardMirror, copy it to a note, or save it into a Word file in your Files folders. Doc → Save as Word saves the whole doc, and Flow it puts every tag on the round you’re flowing. Doc → Doc drop… makes a page where the whole round can share docs, and it closes by itself. Card search and Files can add cards here too. Settings → Pages turns Docs off, or turns on the Research map.' },
  { view: 'cards', el: '.nav [data-view=cards]', title: 'Card search', body: 'Search cards other debaters disclosed on openCaselist: download seasons once and search them offline, sign in with Tabroom to search live, or search Logos and Haku. Opponent disclosures shows what schools at your upcoming tournaments just disclosed. No AI, so it uses none of your Claude plan. Open one to see it in Calibri, switch to Read mode, or copy it with the highlighting kept. Always read the source and recut a card yourself before you use it.' },
  { view: 'files', el: '.nav [data-view=files]', title: 'Files', body: 'Search your own folders. Add your Dropbox or backfile folders, then find any file or card by name, tag, cite or text, and filter by position: Aff, DA, CP, K, T and more. Copy a card straight into your speech doc. Podium keeps its index of your folders up to date in the background, so search is ready the moment you open it.' },
  { view: 'engine', el: '.nav [data-view=engine]', title: 'Engine', body: 'Chat with Claude and the debate-engine skill: cut cards, build blocks and files, write theory, prep for a team, or ask anything. Edit any message, retry a reply, and watch your Claude plan usage. It walks you through setup the first time.' },
  { view: 'flow', el: '.nav [data-view=flow]', title: 'Flow', body: 'Flow rounds in any event, with a speech timer and prep time. Doc on the top bar (Alt+D) shows a doc beside the flow. Sheets for each position, marks for dropped and extended arguments, Flow a doc to drop a speech doc straight in, Import Excel flows (under More) to bring in old rounds, and ~ to send boxes to your CardMirror speech doc. Right-click a box to cut, copy, paste or add lines above or below. Drag a sheet’s tab to move it, + after the tabs adds a sheet in one click, right-click a tab to duplicate or rename it, and + Sheet adds kinds like Off-case. One bar on top holds the round, the speech and the clocks. Reset size puts the columns back to their original width. Flow settings (under More) lets you change every key, the colors, the font and the style: Classic, Modern, Spreadsheet, Legal pad, Compact, Terminal or High contrast. Keys move 5 boxes, add 5 lines, switch sheets (⌘[ ⌘]), group several responses to one argument (⌘G), answer an argument (⌘⇧G; press it again for another response, and an argument with subpoints gets a response line for each) and suggest blocks from your Files (⌘⇧B). Save a sheet to reuse it, show another sheet beside yours, take cross-ex notes, and at Round over see what was dropped and log the decision. Focus shows a full-screen speech timer you can read across the room, and when a round is over its recap (flow, summary and RFD) is saved to RFDs.' },
  { view: 'flow', el: '[data-fa=share]', title: 'Share with your partner', body: 'Press Share for a code. Your partner enters it to flow the same round with you live, or to flow their own round that you both see.' },
  { view: 'drills', el: '.nav [data-view=drills]', title: 'Drills', body: 'Speaking drills, with everything else out of the way (Esc leaves focus). Load a doc and it comes in read mode (Clear doc goes back to the practice passages). Speed words flashes it one word at a time at a pace you set; Each drill has its own passages; Line by line and Rebuttal make you answer arguments at speed, with sample answers; the daily warmup runs the drills you pick; Progress charts your speeds and scores; Card drills are real cards where the highlighting is the exercise; a drill timer; WPM test keeps your average speed.' },
  { view: 'drills', el: '#v-drills [data-seg=drtab] [data-v=rec]', title: 'Record', body: 'In Drills, the Record tab records a practice speech with camera and mic (or mic only), with a speech timer for your format. Watch it back, mark moments with notes (M, or one tap for Dropped arg or Unclear), see them on a timeline and track your words a minute. Beeps count you in and mark the start, stop and time warnings (the Sounds box turns them off). Tick Live transcript and your words are written out as you speak and saved with the recording (it runs on your computer, no Claude). Each recording saves to disk while you record, so a crash can’t lose it. Attach a recording to a drill or round, or share it with your team through a shared folder.' },
  { el: '#teamBox', title: 'Team sync', body: 'One code keeps your debate tasks, file checklists, research maps, tournaments, judge prefs and RFDs in sync with your partner, encrypted. You see who checked off what.' },
  { view: 'home', el: '.nav [data-view=tasks]', title: 'Pin your pages', body: 'Point at any page in the sidebar and press its ☆ to pin it under Home, at the top. Pinned pages also come first on a phone’s bottom bar. ⌘K → “Pin” does the same for the page you’re on, and Settings → Pages lists them all.' },
  { el: '#appSettings', title: 'Settings', body: 'In tabs: your name, font, colors and background, compact mode, a text size slider (for a small laptop or a projector), card font, full view, updates, Google Calendar, and the Mac app. The moon next to it switches light and dark mode.' },
  { el: '#appSettings', title: 'What’s new', body: 'Podium updates itself. After each update it shows what changed; Settings → Updates → What’s new lists every change.' },
  { title: 'You’re set', body: 'The sidebar groups pages under Plan, Tournaments, Research, Flow and Practice, numbered from the top; the number row jumps between them: 1 to 9, then 0, -, = and [ (point at a page to see its key; Settings → Pages turns pages on or off, and the keys follow). H goes Home, ⌘K finds any page or action, ⌘F finds on the page, F hides the sidebar (Settings → Look can put it across the top, hide it until you point at it on every page, or keep it showing on Flow), and ? lists every shortcut. Hold ⌘ (Ctrl) for a second to see the shortcuts for the page you’re on. Deleted something by mistake? Press Undo on the message at the bottom. Settings → Look changes the whole app’s style (Modern, the default, or Classic, Soft, Paper, Terminal, Bold, Futuristic). Run this tour again any time from Settings → About (a replayed intro skips the card cut).' },
];
let tourAt = -1, tourBox = null;
function startTour() {
  if (tourBox) tourBox.remove();
  tourBox = document.createElement('div');
  tourBox.className = 'tour'; tourBox.setAttribute('role', 'dialog'); tourBox.setAttribute('aria-modal', 'true'); tourBox.setAttribute('aria-labelledby', 'tourH');
  tourBox.innerHTML = '<div class="tourhole"></div><div class="tourcard"></div>';
  document.body.appendChild(tourBox);
  document.body.classList.add('touring');
  tourBox.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); endTour(); }
    if (e.key === 'ArrowRight') { e.stopPropagation(); tourGo(tourAt + 1); }
    if (e.key === 'ArrowLeft') { e.stopPropagation(); tourGo(tourAt - 1); }
  }, true);
  tourBox.addEventListener('click', e => {
    const a = e.target.closest('[data-tour]'); if (!a) return;
    const v = a.dataset.tour;
    if (v === 'next') tourGo(tourAt + 1); else if (v === 'back') tourGo(tourAt - 1); else endTour();
  });
  addEventListener('resize', tourPlace);
  tourGo(0);
}
function endTour() {
  if (!tourBox) return;
  tourBox.remove(); tourBox = null; tourAt = -1;
  document.body.classList.remove('touring');
  removeEventListener('resize', tourPlace);
  S.settings.tourDone = true; save();
}
function tourGo(i) {
  if (i < 0) return;
  if (i >= TOUR.length) return endTour();
  tourAt = i;
  const st = TOUR[i];
  if (ui.drawer) closeDrawer();
  if (st.view && ui.view !== st.view && (typeof pageOn !== 'function' || pageOn(st.view))) go(st.view);
  const last = i === TOUR.length - 1;
  $('.tourcard', tourBox).innerHTML = `
    <div class="lbl">${i === 0 ? 'Introduction' : last ? 'Done' : `${i} of ${TOUR.length - 2}`}</div>
    <h2 id="tourH">${esc(st.title)}</h2>
    <p>${esc(st.body)}</p>
    <div class="tourbar" aria-hidden="true"><i style="width:${Math.round(i / (TOUR.length - 1) * 100)}%"></i></div>
    <div class="actions">${i && !last ? '<button class="link" data-tour="skip">Skip tour</button>' : ''}<span class="grow"></span>
      ${i ? '<button class="btn" data-tour="back">Back</button>' : '<button class="link" data-tour="skip">Not now</button>'}
      <button class="btn solid" data-tour="next">${i === 0 ? 'Show me' : last ? 'Start using Podium' : 'Next'}</button></div>`;
  // let the page render (and the sidebar slide in) before measuring
  // and again once a new page has finished sliding in, or the highlight lands beside its button
  setTimeout(() => { const pg = $('.view.on'); if (pg) Promise.allSettled(pg.getAnimations().map(a => a.finished)).then(tourPlace); tourPlace(); const n = $('[data-tour=next]', tourBox); n && n.focus(); }, 60);
}
function tourPlace() {
  if (!tourBox) return;
  const st = TOUR[tourAt], hole = $('.tourhole', tourBox), card = $('.tourcard', tourBox);
  const el = st.el && document.querySelector(st.el);
  if (el) navShow(el);
  const r = el && el.getClientRects().length ? el.getBoundingClientRect() : null;
  tourBox.classList.toggle('center', !r || !r.width);
  if (!r || !r.width) { hole.style.cssText = 'opacity:0;left:50%;top:50%;width:0;height:0'; card.style.cssText = 'left:50%;top:50%;transform:translate(-50%,-50%)'; return; }
  const pad = 6, z = uiZoom(); // positions are measured on screen, then divided by the text size
  hole.style.cssText = `opacity:1;left:${(r.left - pad) / z}px;top:${(r.top - pad) / z}px;width:${(r.width + pad * 2) / z}px;height:${(r.height + pad * 2) / z}px`;
  const cw = card.offsetWidth * z, ch = card.offsetHeight * z, W = innerWidth, H = innerHeight;
  let x = r.right + 18, y = r.top + r.height / 2 - ch / 2;
  if (x + cw > W - 12) { x = Math.max(12, Math.min(W - cw - 12, r.left + r.width / 2 - cw / 2)); y = r.bottom + 16; if (y + ch > H - 12) y = r.top - ch - 16; }
  card.style.cssText = `left:${Math.round(x / z)}px;top:${Math.round(Math.max(12, Math.min(H - ch - 12, y)) / z)}px;transform:none`;
}
