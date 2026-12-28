/* ---------------- My team: your team code's season on Home and Team profile, and a picture of it to share ----------------
   The team code (school and initials, like "Northfield AB") is picked when you make an account or on Home, and
   syncs with your account (S.settings.myTeam). Record and rounds come from your Tournaments and RFDs (stats.js),
   practice time from your drill days (streak.js), and the Extinction.GG season record if the team is ranked. No AI. */
const MT = { edit: false, top: {}, rec: {} };
const mtTeam = () => (S.settings.myTeam && S.settings.myTeam.code ? S.settings.myTeam : null);
function mtKeep(code, fmt) {
  code = String(code || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!code) return;
  S.settings.myTeam = { code, fmt: fmt || (mtTeam() || {}).fmt || 'HSPolicy' }; save();
}
const mtFieldHTML = (val = '') => `<label><span class="lbl">Debate team code (optional)</span><input name="team" list="mtTeams" maxlength="60" autocomplete="off" spellcheck="false" placeholder="School and initials, like Northfield AB" value="${esc(val)}"></label><datalist id="mtTeams"></datalist>`;

// Extinction.GG's ranked teams (desktop app only), for suggestions and the public record.
async function mtTop(fmt) {
  if (!MT.top[fmt] || MT.top[fmt].error) MT.top[fmt] = await api('GET', './api/caselist/top?fmt=' + fmt).catch(e => ({ error: e.message }));
  return MT.top[fmt];
}
async function mtSuggest(fmt = 'HSPolicy') {
  const t = await mtTop(fmt), d = $('#mtTeams');
  if (d && t.teams) d.innerHTML = t.teams.map(x => `<option value="${esc(x.team)}">${esc(x.names)}</option>`).join('');
}

// The season starts July 1. Anything without a date counts.
const mtSeasonStart = (d = today()) => `${+d.slice(0, 4) - (d.slice(5) < '07-01' ? 1 : 0)}-07-01`;
function mtStats(code) {
  const from = mtSeasonStart(), rows = stRounds(code).filter(r => !r.date || r.date >= from);
  const secs = Object.entries((S.drill && S.drill.days) || {}).reduce((n, [day, s]) => n + (day >= from ? s : 0), 0);
  return {
    season: `${from.slice(0, 4)}–${String(+from.slice(2, 4) + 1).padStart(2, '0')}`,
    all: stRec(rows), aff: stRec(rows.filter(r => r.side === 'aff')), neg: stRec(rows.filter(r => r.side === 'neg')), elims: stRec(rows.filter(r => r.elim)),
    tourns: new Set(rows.map(r => stNorm(r.tourn)).filter(Boolean)).size, hours: Math.round(secs / 360) / 10,
  };
}
const mtCells = s => [
  [`${s.all.w}–${s.all.l}`, `record · ${stPct(s.all)}`], [`${s.aff.w}–${s.aff.l}`, `aff · ${stPct(s.aff)}`], [`${s.neg.w}–${s.neg.l}`, `neg · ${stPct(s.neg)}`],
  [`${s.elims.w}–${s.elims.l}`, 'elims'], [String(s.all.n), s.all.n === 1 ? 'round' : 'rounds'], [String(s.tourns), s.tourns === 1 ? 'tournament' : 'tournaments'], [String(s.hours), 'practice hours'],
];
const mtTiles = cells => `<div class="tnhead">${cells.map(([v, l]) => `<div class="tnstat"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>`;

// Extinction.GG's season record for a ranked team; fetched once, then the page repaints.
function mtPublicHTML(team) {
  const top = MT.top[team.fmt];
  const later = p => p.then(() => { if (!MT.edit) mtPaint(); });
  if (!top) { later(mtTop(team.fmt)); return '<p class="note">Getting Extinction.GG’s rankings…</p>'; }
  if (top.error) return `<p class="note">${esc(top.error)}</p>`;
  const row = top.teams.find(x => stNorm(x.team) === stNorm(team.code));
  if (!row) return `<p class="note">${esc(team.code)} isn’t in Extinction.GG’s top ${top.teams.length} this season.</p>`;
  const r = MT.rec[row.url];
  if (!r) { MT.rec[row.url] = { busy: true }; later(api('GET', './api/caselist/record?url=' + encodeURIComponent(row.url)).catch(e => ({ error: e.message })).then(x => { MT.rec[row.url] = x; })); }
  if (!r || r.busy) return '<p class="note">Getting your season from Extinction.GG…</p>';
  if (r.error) return `<p class="note">${esc(r.error)}</p>`;
  const card = (l, [w, lo]) => [`${w}–${lo}`, `${l} · ${stPct({ w, n: w + lo })}`];
  return mtTiles([card('record', r.all), card('aff', r.aff), card('neg', r.neg), card('elims', r.elims), [`#${row.rank}`, `Elo ${row.elo}`]])
    + `<p class="note">From <a href="${esc(row.url)}" target="_blank" rel="noopener">Extinction.GG</a> (bid tournaments).</p>`;
}

function mtHTML() {
  const team = mtTeam();
  const head = `<div class="hph"><b>${team ? esc(team.code) : 'My team'}</b>${team && !MT.edit ? '<span><button class="link" data-mt="share">Share picture</button> <button class="link" data-mt="edit">Change team</button></span>' : ''}</div>`;
  if (MT.edit) return `${head}<form class="mtform">${mtFieldHTML(team ? team.code : '')}
      <label><span class="lbl">Event</span><select name="fmt">${[['HSPolicy', 'Policy (HS)'], ['HSLD', 'LD (HS)'], ['HSPF', 'PF (HS)'], ['CollegePolicy', 'Policy (college)']].map(([k, n]) => `<option value="${k}" ${team && team.fmt === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <p class="note">Use the code Tabroom shows for you, so your rounds in Tournaments match.</p>
      <div class="actions"><button class="btn solid">Save team</button><button type="button" class="btn" data-mt="cancel">Cancel</button></div></form>`;
  if (!team) return `${head}<p class="note">Pick your debate team code to see your season here.</p><div class="actions"><button class="btn" data-mt="edit">Pick your team</button></div>`;
  const s = mtStats(team.code);
  return `${head}<div class="lbl h">Your ${esc(s.season)} season</div>${mtTiles(mtCells(s))}
    <p class="note">From your rounds in Tournaments and your RFDs, and your time on Drills.${s.all.n ? '' : ' No results yet: log an RFD with Won or Lost, or click winners on a tournament.'}</p>
    <div class="lbl h">Public record</div>${mtPublicHTML(team)}
    <p class="note">What the team has disclosed: ${teamLink(team.code)}</p>`;
}
// The section is on Home and on Team profile. Only it repaints, so whatever is being typed elsewhere stays.
function mtPaint() { for (const el of $$('.hometeam')) el.innerHTML = mtHTML(); }
// redesign.js wraps Home after this and reshapes the cards above; the team stays under them.
const mtHome = RENDERERS.home;
RENDERERS.home = renderHome = function () {
  const r = mtHome.apply(this, arguments);
  if (!window.PX_GUEST) $('#v-home').insertAdjacentHTML('beforeend', `<section class="hometeam" id="homeTeam" aria-label="My team">${mtHTML()}</section>`);
  return r;
};

// The season on a square picture: your own numbers only.
function mtPicture(team, s) {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 1080;
  const font = (px, w = 400) => { x.font = `${w} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`; };
  const text = (t, at, y, px, color, w, max) => { font(px, w); x.fillStyle = color; x.fillText(t, at, y, max); };
  x.fillStyle = '#111418'; x.fillRect(0, 0, 1080, 1080);
  text(`${s.season} SEASON`, 80, 130, 34, '#9aa4b2', 600);
  text(team.code, 80, 240, 96, '#ffffff', 700, 920);
  const cells = mtCells(s);
  text(cells[0][0], 80, 470, 190, '#ffffff', 700, 920);
  text(cells[0][1].toUpperCase(), 80, 530, 34, '#9aa4b2', 600);
  cells.slice(1).forEach(([v, l], i) => { const at = 80 + (i % 3) * 320, y = 690 + Math.floor(i / 3) * 190; text(v, at, y, 80, '#ffffff', 700, 290); text(l.toUpperCase(), at, y + 46, 26, '#9aa4b2', 600, 290); });
  text('Podium', 80, 1030, 34, '#4c9bff', 700);
  return c;
}
async function mtShare() {
  const team = mtTeam(); if (!team) return;
  const blob = await new Promise(r => mtPicture(team, mtStats(team.code)).toBlob(r, 'image/png'));
  if (!blob) return toast('Couldn’t make the picture');
  const name = `${team.code.replace(/[^\w -]/g, '')} season.png`, file = new File([blob], name, { type: 'image/png' });
  // phones get the share sheet; computers save the file
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file] }).catch(() => { });
  tplSave(blob, name); toast('Picture saved to your downloads');
}
document.addEventListener('click', e => {
  const a = e.target.closest('.hometeam [data-mt]')?.dataset.mt; if (!a) return;
  const box = e.target.closest('.hometeam');
  if (a === 'share') return mtShare();
  MT.edit = a === 'edit'; mtPaint();
  if (MT.edit) { mtSuggest((mtTeam() || {}).fmt); $('[name=team]', box).focus(); }
});
document.addEventListener('submit', e => {
  if (!e.target.matches('.mtform')) return;
  e.preventDefault();
  if (!e.target.team.value.trim()) return toast('Type your team code');
  mtKeep(e.target.team.value, e.target.fmt.value); MT.edit = false; mtPaint();
});
