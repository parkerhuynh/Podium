<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/podium-readme-banner.png">
  <img alt="Podium: plan, research, flow your season" src=".github/podium-readme-banner-light.png">
</picture>

# Podium

A complete workspace for all debate related needs.

It runs on your own computer. Your data stays in the `data/` folder.

## Download

Get the app from the [latest release](https://github.com/parkerhuynh/Podium/releases/latest).

- **Mac with an Apple chip (M1 or newer):** [Podium-mac-arm64.dmg](https://github.com/parkerhuynh/Podium/releases/latest/download/Podium-mac-arm64.dmg)
- **Older Intel Mac:** [Podium-mac-x64.dmg](https://github.com/parkerhuynh/Podium/releases/latest/download/Podium-mac-x64.dmg)
- **Windows:** [Podium-Setup.exe](https://github.com/parkerhuynh/Podium/releases/latest/download/Podium-Setup.exe)

Not sure which Mac you have? Apple menu → About This Mac. "Chip: Apple M…" means Apple chip; "Processor: Intel" means Intel.

## 1. Open it

- **Mac:** open the .dmg and drag **Podium** into **Applications**. Open Podium from Applications or Launchpad.
  The app isn't signed by Apple yet, so the first time macOS may say it can't check it. Click **Done**, then go to
  **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to Podium. You only do this once.
- **Windows:** run **Podium-Setup.exe**. If SmartScreen appears, click **More info → Run anyway**. Podium is then in the Start menu and on your desktop.

Podium has its own window and Dock/taskbar icon. On a Mac, closing the window keeps it ready in the Dock; **⌘Q** quits it.
It updates itself, so you only download it once.

**Used Podium before from the downloaded folder?** The app copies your tasks, maps, flows and Google connection over the first time it opens,
and turns off the old launcher so only one Podium runs. Your old folder isn't changed; delete it once you've checked everything is there.

Your data is in Podium's folder (**Help → Show Podium's folder**): `~/Library/Application Support/Podium/app` on a Mac,
`%APPDATA%\Podium\app` on Windows.

### Running from the code instead
You can still run Podium from the source with **Node.js** (https://nodejs.org, LTS): click the green **Code** button → **Download ZIP**, unzip it, then
double-click `start.command` (Mac) or `start.bat` (Windows), or run `npm start` in the folder. It opens Podium for you; to open it yourself, use the address it prints (it carries the secret key that keeps other apps out of your data).
To build the desktop app yourself: `cd electron && npm install && npx electron-builder`.

## 2. Connect Google Calendar (one-time, about 5 minutes)

Google requires every app to have its own "OAuth client". Make yours:

1. Go to https://console.cloud.google.com and create a project (any name).
2. **APIs & Services → Library** → search **Google Calendar API** → **Enable**.
3. **Google Auth Platform → Branding** (the OAuth consent screen): pick **External**, enter an app name and your email.
   Under **Audience**, add your Google account as a **Test user**.
4. **Clients → Create client** → type **Desktop app** → **Create** → **Download JSON**.
5. In Podium, open Calendar → Connect Google and choose the downloaded file. Podium keeps a copy in its data folder (`data/google-credentials.json`). If you run Podium from source, a `google-credentials.json` next to `server.js` still works.
6. Restart Podium and click **Connect** at the top of the Calendar page.

Google will say the app is "unverified". It's your own app, so click **Continue**.
While the app is in "Testing" mode, Google makes you reconnect every 7 days. To stop that, go to **Audience** and click **Publish app**.

### How sync works
- Every calendar on your Google account appears on the Calendar page. You can hide some in **Settings**.
- Tasks with a date are added to your Google Calendar (main calendar by default; change it in Settings).
  Tasks with no time become all-day events. Done tasks get a ✓.
- If you move or rename one of those events in Google, the task changes here too.
- Sync runs on open, every 5 minutes, after each edit, and when you click **Sync now**.

## Updating
Podium updates itself from GitHub. Each time you open it, it installs any newer version first,
and while it's open a banner across the top says when a new version is ready: **What's new** shows its release notes and
**Restart to update** installs it in a few seconds (it also installs on its own after a few idle minutes). Each version's notes are also on the
[releases page](https://github.com/parkerhuynh/Podium/releases).
Your `data` folder and `google-credentials.json` are never touched. Turn this off in Settings → Updates.
A version is only offered once its release is out (after the tests and both installers pass). Each update is
tried on its own before it replaces anything, and the version before it is kept: Settings → Updates → **Go back**
puts it back, and the desktop app does that by itself if a new version keeps crashing.

Coming from version 1.2.0 or older? Quit the app and double-click `update.command` (Mac) or `update.bat` (Windows) once.
After that, updates are automatic.

## Open it without Terminal
Use the desktop app (see **Download** above). If you run Podium from the code folder instead, the older options still work:
**Add to Applications** in the sidebar (Mac), or `Debate Desk.vbs` (Windows). Podium keeps running quietly after you close its window; **Settings → Quit Podium** stops it.

## Using it
- **Your Podium account:** Podium asks you to make a free account when it starts (email and password, or Continue with Google). Sign in with the same account on your phone or another computer and your Podium is there too. Sign in and out from the workspace menu under the logo, Settings → About, or ⌘K. Team workspaces (the same menu) give your team one shared Podium, encrypted before it leaves your computer.
- **Scouting (under Tournaments):** one sheet per tournament with Neg and Aff tabs. Teams come from the tournament's Tabroom entries (or a pasted table), and you fill in positions, affs and advantages, who scouted them and Done. **Stats** counts new positions and affs and groups teams reading the same thing. Import and export Excel, CSV or Google Sheets.
- **Home (H):** where Podium opens, saying good morning (or afternoon, or evening) with your name: it asks once the first time, and you can change it in Settings → Look. A strip on top shows your debate hours against your weekly goal, tasks done this week, your streak of days and your average speaking speed. Under it: Today's and overdue tasks (add one right there), countdowns to your next tournaments, prep steps coming due, your file checklists, your last flow and quick jumps. On a tournament day, your next round comes first with a button that starts its flow already filled in.
- **⌘F (Ctrl+F) finds on this page:** marks every match on the page you're on (and an open side panel); Enter and Shift+Enter step through them, Esc closes it.
- **⌘K (Ctrl+K) finds anything:** pages, actions (new round, cut a card, new task…), tournaments, flows, checklists, boards and open tasks. Type, ↑↓, Enter.
- **Undo:** deleting a task, round, sheet, tournament, checklist, board, box or engine chat shows a toast with **Undo** for 8 seconds instead of asking first.
- **1 Tasks:** type and press Enter. Pick a category: Debate, School, Work or Personal. ▶ starts the timer on a task. Click a task to edit it.
  **File checklist** (under the task list): pick the kind of file you're making (1AC, DA, CP, K, T, theory, case neg, aff answers, impact turn, or your own) and get a checklist of its parts (for neg positions just the basics: a DA's 1NC shell, uniqueness, link, internal link and impact; a CP's 1NC shell, solvency, net benefits and Perms/Theory; a K's 1NC shell, link, impact, alternative and Perms/Theory; T and theory's interpretation, violation, standards and voters). Click a checklist's name or a part's name to rename it. Check each part off as you hand it in, add a note or link to where it is, and add parts of your own. Give a file a due date and it says when it's late. In a team workspace, pick who the file is **For**: they get a message, it shows on their Home (in their own workspace too), and the Squad dashboard's **Assigned prep** lists every open file with the late ones first.
- **2 Calendar:** month or week view of tasks plus Google events. Each tournament's prep steps show on their due dates. Click a day to see it or add a task to it. Your tournaments show on their days, with a countdown on top ("5 days to Glenbrooks"). Switches above the month show or hide **My tournaments** and **Tabroom tournaments** (Tabroom's upcoming list for the state or circuit you picked under Tournaments → Upcoming); click one to add it.
- **3 Research map:** a whiteboard for arguments. Double-click to add a box. Drag the ○ on a box onto another box to connect them,
  or onto empty space to make a new connected box. Click a box to edit its text, source link and research tasks.
  Scroll to move around; pinch or ⌘/Ctrl+scroll to zoom. **+ Board** starts from a template (aff case, DA, CP, K, T, theory, opponent prep) or a map of the topic.
  **+ Board → From a file** maps a file onto a new board. **Autofill (Engine)** has Claude read any file (Word, PDF, an article) and write each argument's claim,
  warrant and key evidence, plus open questions to research. **Headings and tags** is instant and stays on your computer: a Word file's pockets, hats and blocks become boxes, and each tag a card box with its cite.
- **4 Tracker:** start/stop timer, daily and weekly totals, a 14-day chart split by category, a weekly debate-hours goal, and manual entries.
- **Notes** (key 4, under Plan): debate notes, one document each, a little like Google Docs. A list of your notes on the left (newest first) and the open one on the right, with a title, normal text, headings, bold, italic, underline, highlight, bulleted and numbered lists and quotes, from the toolbar, the usual keys (⌘B, ⌘I, ⌘U, ⌘⇧H highlight, ⌘⌥1–3 headings) or Markdown-style shortcuts at the start of a line (`# `, `## `, `- `, `1. `, `> `). Notes save as you type, on your computer. The search bar finds notes that have every word you type and marks them in the open note; as you type (or when it's empty) it suggests the words your notes use most, with how often. **Import a Google Doc or Word file**: paste a Google Docs link (shared so anyone with the link can view) or pick .docx, text or Markdown files; headings, bold, underlining, highlighting and lists come across. ⋯ on a note downloads it as Word or text, copies it, duplicates it or deletes it (with Undo). On a phone, the list and the note take turns on the screen. No AI.
- **5 Debate prep:** a study guide: the 2026–27 topic, how each position works and how to answer it, what each speech does, theory, and how to cut cards.
- **6 Card search:** searches cards other debaters have read on openCaselist, two ways, with no Claude or AI involved. **Archive (offline):** under Manage archive, pick seasons of the free OpenCaselist dataset (Hugging Face, 2013 to 2024) to download once; then searching them works on your computer with no internet. **openCaselist (live):** sign in with your Tabroom account to search this season's caselists (openCaselist allows 4 searches a minute) and download disclosed files. **Logos + Haku:** searches the free Logos card database online, with a link to the same search on Haku. Highlighting shows in yellow, or pick another color in Settings. Results look like Files: the white card box in your card font (Calibri by default). Click one to open it; **Read mode** shows just what gets read aloud. **Copy card** pastes into Word / Verbatim with the highlighting, underlining and emphasis kept. Recut cards yourself and check them against the source.
- **7 Flow:** flow a round with a column for every speech. Pick the event and the speeches change to match: policy (high school, college or middle school times), LD, Public Forum or Parli. Change a round's event any time in **Details**; boxes stay with their speech.
  Every column fits on screen by default. **Settings → Flow** switches to fixed-width columns and sets the width, the flow's text size, the default event and whether the dropped list shows beside the flow.
  **Flow a doc** (or drag a file onto the flow) reads a Word .docx (Verbatim works) or .txt: each tag becomes a box with its author and year, analytics are kept, card text is skipped, and each block heading gets its own sheet.
  **Import Excel flows** (under More, or drag the files onto the flow) brings in old rounds you flowed in Excel (.xlsx or .xlsm), one file per round and as many at once as you like. Each tab becomes a sheet, the columns go to speeches by the names in the header row, and the tournament, round, opponent, side and date come from the file's name. You check it all before anything is added.
  **~ (tilde) sends to CardMirror:** select boxes on the flow and press `~`. They go into the doc you marked as the speech doc in CardMirror: the sheet's name as a block heading, each box under it as an analytic. CardMirror must be open; the first time it asks whether to allow Podium (pick Always Allow). Turn the heading off in Flow settings.
  **⌘/Ctrl+G: several responses to one argument.** Type a response, press ⌘/Ctrl+G, and type the next one: it goes on the line below, bracketed with the first (lettered 1a, 1b, 1c with Number on). Select boxes you have already written and press it to group them. Enter and ⌘/Ctrl+Enter never group. Change the key in Flow settings.
  **New round:** the form asks for the 1AC's advantages (or contentions) first; each gets its own sheet. Leave them empty to start with one Advantage 1 sheet (there are no Case sheets). Add more later with + Advantage.
  **Macros:** your shortcuts for things you write often. Type a shortcut and press space (pdb becomes Perm do both), or press ⌥/Alt+1 to 9 for your first nine. Edit them with **Macros** in the flow toolbar.
  **How to** in the flow toolbar lists every key and trick for flowing.
  **~ to CardMirror:** the selected boxes go into your speech doc as analytics under the sheet's name as a heading, in one piece.
  and if that line already has the next argument, Podium opens a fresh line so every response stays beside the argument it answers. Responses to the same argument join into one tinted block with a bar down its left side.
  **Number** (in the flow toolbar, or Flow settings) numbers each argument in a column 1, 2, 3, and letters several responses to one argument 1a, 1b, 1c. Click it again to turn numbering off.
  **The starred and dropped list** beside the flow: click a heading to fold that list, or **»** to fold the whole panel into a thin strip (click it to open it again).
  **Block column:** in policy, the 2NC and 1NR share one **Block** column. The speech timer still times them separately.
  **Extend** marks an argument and writes it again in the same team's next speech, on the same line. Turn that off in Flow settings.
  **Engine:** the Engine tab (key 8) is a chat with Claude and the debate-engine skill: cut cards, build blocks and files, write theory, prep for a team, or ask anything. Attach articles, PDFs or .docx files; the Word files it makes show up under its reply with Open buttons and are saved in `Documents/Podium Engine` (change it in Engine settings). It runs Claude Code on your computer with your Claude account. The Engine tab sets it up with one button per step: **Install Claude Code**, **Sign in** (your browser opens), **Install the tools** (Python; on a Mac, Apple's Command Line Tools) and **Get the plugin**. The debate-engine plugin is private, so you need access to its GitHub repository; if your computer isn't signed in to GitHub, the plugin button opens Claude Code to help you sign in. Each step also shows the command, if you'd rather use Terminal.
- **9 Files:** search your own folders. Add the folders you keep files in (Dropbox, a team folder, backfiles) with **Folders**. Podium reads the Word files, PDFs and text files in them (and every folder inside) and finds any file or card by its name, tag, cite or text. Put a phrase in "quotes". Filter by position: Aff, DA, CP, K, T, Theory, Case neg, Impact turns. Whole files that match (with T: T---Citizenship and the like) are listed on top, even with **Cards** picked, with Open, Its cards and Show in folder. Click a card to read it as it looks in CardMirror (the same fonts and sizes, in a white box you can select and copy), then **Copy card** to paste it into your speech doc, or open the file. The index stays on your computer and updates when you open the tab.
- **Cut a card** (the Cut a card tab in Debate prep; no AI, nothing leaves your computer but the link you fetch): paste a link and press **Get article**, open a PDF, Word or text file, or **Paste text**. Podium pulls out the article's paragraphs and the cite (authors, date, title, site, link) and builds the cite as `Smith 24 [authors, "title," site, date, link] initials`; fix anything under **Cite details**. Then cut it as in Verbatim: select words and press **F9** or **U** to underline, **F10** or **E** for emphasis, **F11** or **H** to highlight, **F12** or **X** to clear (whole words are picked for you). Unread text shrinks to 8 point, as on a real card. **Trim** drops the paragraphs before your first mark and after your last; the × beside a paragraph takes it out; ⌘/Ctrl+Z undoes. **Copy card** pastes it into Word or CardMirror with the formatting; **Send to CardMirror** puts the whole card in your speech doc; **Save to file** adds it to the end of a Word file in your Files folders (or makes a new one), keeping a copy of the file as it was in `data/cut-backups`. Pick a part of a file checklist to check it off when you save. PDFs need `pdftotext` (on a Mac, `brew install poppler`); sites that need a login can't be fetched, so paste their text instead.
- **11 Drills:** speaking drills for speed and clarity, with the rest of Podium out of the way (focus mode; Esc or Leave focus brings it back). **Load a doc** (or drag one on, or paste text): a Word file comes in read mode, tags and only the highlighted words. **Speed words** flashes the text one word (or two or three) at a time at a pace you set, with a ramp-up option. **Clear doc** goes back to the six built-in practice passages (**Next passage** cycles them). **Drills**: overenunciation, pen drill, a filler word between every word, backwards (start at the end of each paragraph), normal speed, tongue twisters (one at a time, with Next and a Perfect ×3 counter) and stamina, each with a timer, plus a 15-minute daily routine that runs four of them back to back. **WPM test** times you reading a passage aloud and keeps your average. **Timer** is a drill-only timer with presets.
- **10 Tournaments** (key 0): **Upcoming** lists the tournaments posted on Tabroom, soonest first, as a list or a month. Each shows whether it's online or in person (the same icon sits by your tournaments' names). Pick a state or circuit, search by name or city, and press **I'm going** to add one to your tournaments (with its dates and Tabroom link, so its pairings come in once they're posted). The list refreshes every hour while it's open. For your own tournaments, paste the tournament's Tabroom link when you make it (or later in **Details**): Podium fills in the name, you pick your event, and every posted round's pairings come in on their own, checked again every 5 minutes while the page is open (or press **Sync from Tabroom**). Results you've entered stay when it syncs. Tabroom keeps entries and results behind a login: **Sign in to Tabroom** (on the tournament) to get winners, ballots, speaks when Tabroom shows them, and every entry's school too, or click who won yourself. Signing in is optional. Your password goes straight to tabroom.com and is never saved; Podium keeps only Tabroom's sign-in session in its data folder (readable only by you), never sends it through Team sync, only reads pages (it never changes anything on Tabroom), and **Sign out of Tabroom** deletes it. **Manage** (on Tournaments and on the Flow page) lists every tournament and flow to delete one or several at once. Without a link: make a tournament, then paste its entries and each round's pairings from Tabroom (select the table with its header row, copy, paste) or type them. Click who won each debate, and add ballots (2-1) and speaks if you have them. **Standings** ranks every team by wins, ballots, speaks and opponents' wins, with each team's round-by-round record and the break line. **Bracket** seeds the elims from the standings (pick the break size or leave it on auto); click the winner of each elim. **Matchups** shows who a team will likely hit next (same record, not debated yet, not from its school, sides that fit) and its elim path. **Trends** shows aff and neg win rates overall and by round, split panels, how many teams sit on each record and what it takes to break, the top schools, upsets in elims and speaks by round. **Season** follows your team (set its code in **Details**) across tournaments: record by side, in elims, by tournament, against each school, with judges you've had more than once, and against the positions on your flows.
- **RFDs** (key 7): log each round's reasons for decision: tournament, round, your side, opponent, judge, whether you won, and what the judge said. The page counts the words and two-word phrases that come up most in your wins (green) and your losses (red), counting each once per round and leaving out ordinary words, so you can see what keeps winning and losing you rounds; click one to see those rounds. Filter by tournament, side or result. **Import a doc** reads a feedback doc you already keep (Word or text: a heading per tournament, a smaller heading per round like "R1---Aff Team AB vs Team CD", and "Voted neg" for the result). **Export .docx** writes them back out in the same layout. Plain counting on your computer, no AI. If the tournament and round match one on the Tournaments page, the side, opponent, judge and result fill in on their own.
- **Judge profiles:** click a judge's name on Tournaments, RFDs or a judge in Judge prefs (or find them with ⌘K) to see everything on one page: your record in front of them by side, how often they vote aff in the rounds you've seen, the words from their RFDs when you won and lost, every round you've had them (log a missing RFD right there), where you've preffed them, and your notes and tags. ⌘K → **Judge profiles** lists every judge Podium has seen.
- **Round prep sheet:** press **Prep sheet** on a tournament (or on a likely opponent under Matchups, or ⌘K → **Round prep sheet**), and pick an opponent and a judge. The sheet shows your past rounds against them, their record at tournaments you've tracked, what they ran on your flows against them, how the judge decides, and your blocks for each of those arguments from Files and the research map. Add arguments and notes, then **Print** it (only the sheet prints, without the sidebar). Plain matching on your computer, no AI.
- **Team sync** (bottom left of the sidebar): one code keeps your debate tasks, file checklists, research maps and tournaments the same on your computer and your partner's. **Make a team code**, give it to your partner, and they press **Join**. Pick what to sync. Whatever your partner changed last shows their name ("checked by Alex"), and **What your partner did** lists their changes. It uses the same encrypted relay as shared flows; personal, school and work tasks stay on your computer. Both of you need Podium open for changes to travel.
  **What's new:** after each update Podium shows what changed; click the version at the bottom of the sidebar to see the full changelog (`public/changelog.json`). Add an entry there with each version bump.
  **Share with your partner:** press **Share** on the Flow page to get a code for the round. Your partner opens Share, enters the code under **Join a partner** and picks either **Same flow** (you both edit one round, live) or **My own round** (each of you flows your own round; both show up in each other's round list and stay in sync). Changes go through a public relay (HiveMQ's free MQTT broker), encrypted with the code first, so the relay can't read them. Anyone with the code can read and edit, so only give it to your partner. Both of you need Podium open.
  **Flow settings:** Settings → Flow (or More on the Flow page): default event, column width, text size, the dropped list, extending, timer beeps, Dropbox saving and CardMirror.
  **⌘/Ctrl+Shift+V from Verbatim or CardMirror:** copy a block, tags or analytics in your doc, click a box on the flow and press ⌘/Ctrl+Shift+V. The block's heading comes in as a bold header box with each tag (plus author and year) and analytic under it; card text is skipped. The first time, the browser asks to let Podium read the clipboard.
  **Advantages:** each advantage has its own sheet. **+ Advantage** adds one, and flowing a 1AC with **Flow a doc** makes one per advantage. Rename the sheet you're on by typing on its tab (Enter to go back to the flow, Esc to undo); double-click a tab for its other options. Delete any single sheet with the × on its tab.
  **Pop out timer** opens the speech and prep timer in a small window that stays on top of your other windows.
  It works like Google Sheets: click a box and type, Enter goes to the next line, Tab answers in the next speech, arrows move, Enter or F2 edits a box, Shift+Enter adds a line inside a box. Drag across boxes (or Shift+click, Shift+arrows) to select several; drag a selection's blue edge to move it; Delete clears it. ⌘/Ctrl+C and V copy and paste, including to and from Google Sheets or Excel. ⌘/Ctrl+Z undoes. Drag a column's edge to make it wider. The bar above the grid shows the whole box for long arguments. Sheets for case and each off-case position.
  The speech bar times every speech (CX included) and both teams' prep, and beeps at 1:00 and at time.
  Once the other team's next speech is over, any argument with nothing beside it is marked **DROPPED** in red and listed on the right.
  The toolbar marks the selected boxes: **Star** (your key arguments, listed on the right), **Dropped**, **Answered** (not dropped), **Extend**, and inserts or deletes lines. Shortcuts: ⌘/Ctrl+D dropped/answered, ⌘/Ctrl+E extend, ⌘/Ctrl+Shift+8 star.
  **Save to Dropbox** writes the round as an Excel file to `Dropbox/Podium/Flows` (it also saves on its own while you flow). This needs the Dropbox app on your computer; Settings in the save panel lets you pick another folder instead. **Download .xlsx** saves a copy anywhere.
- **Accessibility:** Settings has text size, high contrast, reduced motion, highlight color and timer beeps. Everything works from the keyboard: Tab, Enter or Space, Esc, and 1–9 and 0 for the pages. The sidebar groups pages under Plan, Tournaments, Research, Flow and Practice, numbered 1, 2, 3… from the top; a page's shortcut number shows when you point at it.
- **Card font:** cards show and copy in Calibri (Carlito where Calibri isn't installed). Change it in Settings → Card font: Times New Roman, Arial, Cambria, Georgia or Garamond.
- **Motion:** Podium opens with the same logo animation as the website. On Flow and Card search the sidebar fades away; move the mouse to the left edge to bring it back. The version is at the bottom of the sidebar.
- **Full view:** press `F` (or the button at the bottom right) to hide the sidebar on any page, so Flow, Card search and the rest use the whole window. Press `F` again to bring it back.
- **Dark mode:** the moon button at the bottom left. **Settings** (the gear) also picks the font, accent color and background. **Settings** (next to it) renames, adds or removes categories.
- Shortcuts: `1`–`9` switch pages, `n` new task, `Esc` closes the side panel, `Delete` removes the selected map item.

## Your data
Everything is in `data/state.json`. A backup is kept every day in `data/backups/` (the last 30 days).
`data/google-token.json` holds your Google sign-in. Don't share it, or `google-credentials.json`.

## Terms and privacy
The first time you open Podium (and when the terms change) it asks you to agree to the Terms of Service and Privacy Policy. Read them any time at http://127.0.0.1:4317/legal.html or from Settings. Questions: https://github.com/parkerhuynh/Podium/issues

## Browser version (phones)

`node tools/build-web.js` builds Podium for browsers into `web-dist/`: the same app as `public/`, with `web/web.js`
answering the app's `/api/...` calls inside the browser (data in IndexedDB on that device) instead of `server.js`.
The "Browser version" workflow publishes it to the website's `app/` folder on every update to main. Card search,
Tabroom imports, Google Calendar, Files and Engine stay desktop-only. Team sync works in both, so it moves data
between a phone and a computer.

## Tests

`npm test` runs Podium's tests with Node's built-in test runner (no installs needed): every script parses, the
server's API on a throwaway data folder, the auto-update against a fake GitHub, and (if Playwright is installed)
every page in a real browser with no script errors. The "Tests" workflow runs them on every pull request, and a
release is only built when they pass. Errors the server survives are noted in `data/crash.log`.

## Error codes and problem reports

Messages about sign-in, sync, saving, updates and Files end in a code, such as `(NET-2)`. The whole list, with what each
one means, is `ERRS` at the top of `public/errors.js`. After a crash, or from Settings → About → **Send a problem
report**, Podium shows a report with private things taken out; nothing is sent until you press Send. Reports go to Podium
Cloud (`cloud/reports.js`). To read them, set the `PODIUM_REPORTS_KEY` repository secret to a long password, run the
"Podium Cloud" workflow, and open `<Podium Cloud address>/reports`.

## Password reset emails

"Forgot your password?" emails a code from a Gmail account that belongs to Podium (`cloud/mail.js`, up to 400 a day). To
switch it on, turn on 2-Step Verification for that Gmail account, make an app password at
https://myaccount.google.com/apppasswords, set the `PODIUM_MAIL_USER` (the address) and `PODIUM_MAIL_PASSWORD` (the app
password) repository secrets, and run the "Podium Cloud" workflow. Until then the app says resets aren't switched on.

## License

Copyright © 2026 Parker Huynh. All rights reserved. You may use Podium for free, but you may not copy, change or share
its code without permission. See [LICENSE](LICENSE), which also lists the parts made by other people.
