#!/usr/bin/env node
/* Builds the browser version of Podium (the one that works on phones) into web-dist/.
   It is the same app as public/, with three differences:
   - web/web.js answers the app's /api/... calls inside the browser (your data goes in this browser's storage,
     IndexedDB) instead of asking server.js, and says "needs the desktop app" for what only the desktop app can do;
   - the Word and Excel writers come from server.js itself (copied out by name below), so the files match;
   - every path is relative, so it works from any folder of a website (the Podium website serves it at /app/).
   Run: node tools/build-web.js [outDir]. The website workflow (.github/workflows/web.yml) runs it on every update. */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), PUB = path.join(ROOT, 'public'), WEB = path.join(ROOT, 'web');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'web-dist'));
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

// 1. a fresh copy of public/
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(PUB, OUT, { recursive: true });

// 2. the file writers and the Word reader, copied out of server.js by name
const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8').split('\n');
const TOP = /^(?:async function|function|const|let|var|class)\b|^\/\/|^\/\*/;
function take(name) {
  const start = SERVER.findIndex(l => new RegExp(`^(?:async function|function|const|let)\\s+${name.replace('$', '\\$')}\\b`).test(l));
  if (start < 0) throw new Error(`server.js has no top-level ${name} any more: update tools/build-web.js`);
  let end = start + 1; while (end < SERVER.length && !TOP.test(SERVER[end])) end++;
  return SERVER.slice(start, end).join('\n').replace(/\s+$/, '');
}
const NAMES = ['CRC_TABLE', 'crc32', 'zipFiles', 'xmlEsc', 'colName', 'flowXlsx', 'safeFileName', 'zipWrite', 'zipReadAll', 'xesc', 'wrun',
  'cardXML', 'NEW_STYLES', 'newDocx', 'RFD_STYLES', 'rfdDocx', 'xmlText', 'runFlags', 'docxParas', 'drillDoc', 'textParas', 'notesImport', 'NOTE_STYLES', 'notesDocx', 'cutDocx',
  'POSITIONS', 'positionOf', 'indexDocx', 'cardRead', 'runSearch', 'searchCard', 'cardLibrary'];
// 3. relative paths everywhere: "/app.js" → "./app.js", "/api/state" → "./api/state"
const ABS = /(["'`(=]\s*)\/(?=(?:api\/|auth\/|vendor\/|fonts\/)|[\w.-]+\.(?:js|mjs|css|svg|png|json|html|woff2|ico)\b)/g;
function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]); }
const files = walk(OUT);
for (const f of files) {
  if (!/\.(html|js|mjs|css|json)$/.test(f) || /[\\/]vendor[\\/]/.test(f)) continue;
  let s = fs.readFileSync(f, 'utf8'); const was = s;
  s = s.replace(ABS, '$1./');
  if (s !== was) fs.writeFileSync(f, s);
}

// the browser layer itself (after the rewrite above: it uses /api/ paths on purpose)
const office = fs.readFileSync(path.join(WEB, 'office-head.js'), 'utf8')
  + '\n/* ---- copied from server.js by tools/build-web.js: edit them there ---- */\n' + NAMES.map(take).join('\n')
  + '\n' + fs.readFileSync(path.join(WEB, 'office-tail.js'), 'utf8');
fs.writeFileSync(path.join(OUT, 'office.js'), office);
for (const f of ['web.js', 'web-after.js', 'web.css', 'sw.js']) fs.copyFileSync(path.join(WEB, f), path.join(OUT, f));


// 4. index.html: the browser layer goes first, before any of the app's own scripts
const idx = path.join(OUT, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
const first = html.indexOf('<script src="./debate.js">'); if (first < 0) throw new Error('index.html changed: no debate.js script tag');
html = html.slice(0, first) + '<script src="./web.js"></script>\n<script src="./office.js"></script>\n' + html.slice(first);
const last = html.lastIndexOf('</body>'); if (last < 0) throw new Error('index.html has no </body>');
html = html.slice(0, last) + '<script src="./web-after.js"></script>\n' + html.slice(last);
html = html.replace('</head>', '<link rel="stylesheet" href="./web.css">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Podium">\n<meta name="apple-mobile-web-app-status-bar-style" content="default">\n<link rel="apple-touch-icon" href="./icon-192.png">\n</head>')
  .replace('<meta name="viewport" content="width=device-width,initial-scale=1">', '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">');
fs.writeFileSync(idx, html);
const man = path.join(OUT, 'manifest.json'), mj = JSON.parse(fs.readFileSync(man, 'utf8'));
Object.assign(mj, { start_url: './', scope: './', id: './' });
fs.writeFileSync(man, JSON.stringify(mj, null, 2));

// 5. the version, and the offline copy's file list
const assets = walk(OUT).map(f => './' + path.relative(OUT, f).split(path.sep).join('/')).filter(f => !/LICENSE|\.txt$|sw\.js$/.test(f) && !/hyparquet|fzstd/.test(f)).sort();
for (const f of ['web.js', 'sw.js']) {
  const p = path.join(OUT, f);
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/__PODIUM_VERSION__/g, VERSION).replace("'__PODIUM_ASSETS__'", JSON.stringify(assets)));
}
console.log(`Podium ${VERSION} for browsers → ${OUT} (${assets.length} files)`);
