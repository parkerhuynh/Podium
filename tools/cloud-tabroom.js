// Writes cloud/tabroom.js: the Tabroom page readers Podium Cloud needs for phone alerts, copied from server.js by name
// (like tools/build-web.js does for the browser version). Run `node tools/cloud-tabroom.js` after changing them in
// server.js; test/push.test.js fails while the copy is out of date.
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'cloud', 'tabroom.js');
const NAMES = ['ENT', 'decodeEnt', 'stripTags', 'tabRoundsParse', 'tabRoundParse', 'tabStartTime'];
const TOP = /^(?:async function|function|const|let|var|class)\b|^\/\/|^\/\*/;
function build() {
  const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8').split(/\r?\n/);
  const take = name => {
    const start = SERVER.findIndex(l => new RegExp(`^(?:async function|function|const|let)\\s+${name}\\b`).test(l));
    if (start < 0) throw new Error(`server.js has no top-level ${name} any more: update tools/cloud-tabroom.js`);
    let end = start + 1; while (end < SERVER.length && !TOP.test(SERVER[end])) end++;
    return SERVER.slice(start, end).join('\n').replace(/\s+$/, '');
  };
  return '// Copied from server.js by tools/cloud-tabroom.js: edit them there, then run `node tools/cloud-tabroom.js`.\n'
    + NAMES.map(take).join('\n') + '\nexport { tabRoundsParse, tabRoundParse };\n';
}
if (require.main === module) { fs.writeFileSync(OUT, build()); console.log('wrote', path.relative(ROOT, OUT)); }
module.exports = { build, OUT };
