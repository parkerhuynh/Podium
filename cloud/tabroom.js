// Copied from server.js by tools/cloud-tabroom.js: edit them there, then run `node tools/cloud-tabroom.js`.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•', shy: '', thinsp: ' ', ensp: ' ', emsp: ' ' };
const decodeEnt = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? (() => { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); try { return String.fromCodePoint(n); } catch { return ''; } })() : ENT[e.toLowerCase()] ?? m);
const stripTags = s => decodeEnt(String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/[\s ]+/g, ' ').trim();
function tabRoundsParse(h) {
  const seen = new Set(), rounds = [];
  for (const m of h.matchAll(/<a\b[^>]*round_id=(\d+)[^>]*>([\s\S]*?)<\/a>/g)) {
    const label = stripTags(m[2]); if (!label || seen.has(m[1])) continue; seen.add(m[1]);
    rounds.push({ id: m[1], label, event: label.split(' ')[0] });
  }
  const name = stripTags((h.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1]) || '';
  // Each event's links sit in a block whose id is the event's id: entries pages need it.
  const eventIds = {};
  for (const m of h.matchAll(/<div\b[^>]*\beventListing\b[^>]*\bid="(\d+)"[^>]*>([\s\S]*?)<\/div>/g)) {
    const r = m[2].match(/round_id=\d+[^>]*>([\s\S]*?)<\/a>/); if (r) eventIds[stripTags(r[1]).split(' ')[0]] = m[1];
  }
  return { name, rounds, eventIds };
}
function tabRoundParse(h) {
  const tb = (h.match(/<table\b[\s\S]*?<\/table>/) || [''])[0];
  const head = [...tb.matchAll(/<th\b[\s\S]*?<\/th>/g)].map(m => stripTags(m[0]).toLowerCase());
  const col = re => head.findIndex(c => re.test(c));
  let ai = col(/^(aff|pro|gov|prop)/), ni = col(/^(neg|con|opp)/); const ri = col(/^room/), ji = col(/judg/);
  const flip = ai < 0 || ni < 0; // sides decided by a coin flip: the two entry columns have no names
  if (flip) { const e = head.map((c, i) => i).filter(i => i !== ri && i !== ji && !/bracket|seed/.test(head[i])); ai = e[0]; ni = e[1]; }
  const pairs = [];
  for (const tr of (tb.match(/<tbody[\s\S]*?<\/tbody>/) || [''])[0].match(/<tr\b[\s\S]*?<\/tr>/g) || []) {
    const td = [...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
    const cell = i => i >= 0 && td[i] != null ? stripTags(td[i]) : '';
    const aff = cell(ai), neg = cell(ni), room = cell(ri);
    if (!aff || !neg || /^bye$/i.test(room)) continue;
    const judges = ji >= 0 && td[ji] ? [...td[ji].matchAll(/<(?:div|span|a)\b[^>]*>([^<]+)</g)].map(m => m[1].replace(/\s+/g, ' ').trim()).filter(x => x && !/^no code$/i.test(x)) : [];
    pairs.push({ aff, neg, room, judge: [...new Set(judges)].join(', ') || (cell(ji) === 'No Code' ? '' : cell(ji)) });
  }
  return { pairs, flip, elim: /elimination round|this round is the final/i.test(h), start: tabStartTime(h) };
}
function tabStartTime(h) {
  // Tabroom writes the tournament's own time zone after the time ("12:45 PM CST"); keep it so an online
  // tournament in another zone lands at the right local time (tAtFrom in tourn.js)
  const m = String(h || '').match(/Rounds?\s+Start[\s\S]{0,600}?\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*\.?\s+(\d{1,2}):(\d{2})\s*([AP])\.?M\.?(?:\s+(AK[SD]T|H[SD]T|[ECMP][SD]T))?/i);
  if (!m) return null;
  let hh = +m[2] % 12; if (m[4].toUpperCase() === 'P') hh += 12;
  return { dow: m[1].slice(0, 1).toUpperCase() + m[1].slice(1, 3).toLowerCase(), time: String(hh).padStart(2, '0') + ':' + m[3], tz: m[5] ? m[5].toUpperCase() : '' };
}
export { tabRoundsParse, tabRoundParse };
