/* Problem reports people chose to send (public/errors.js). POST /report {title, version, note, text} keeps one;
   GET /reports is the page for reading them, and POST /reports {key} answers the list when key is the REPORTS_KEY secret.
   Kept: what was sent and when. No name, account or internet address. Deleted after 90 days. */
import { DurableObject } from 'cloudflare:workers';

const DAY = 86400000, KEEP = 90 * DAY, MAX = 2000, PER_DAY = 300, SIZE = 20000;
const HEAD = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'cache-control': 'no-store' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...HEAD } });
const str = (v, n) => String(v ?? '').slice(0, n);
const sha = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export class Reports extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, at INTEGER, title TEXT, version TEXT, note TEXT, text TEXT)');
  }
  async add(r) {
    const now = Date.now();
    if (this.sql.exec('SELECT COUNT(*) AS n FROM reports WHERE at > ?', now - DAY).one().n >= PER_DAY) return false;
    this.sql.exec('INSERT INTO reports (at, title, version, note, text) VALUES (?, ?, ?, ?, ?)', now, r.title, r.version, r.note, r.text);
    this.sql.exec('DELETE FROM reports WHERE id <= (SELECT MAX(id) FROM reports) - ?', MAX);
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(now + KEEP);
    return true;
  }
  // deletes what's 90 days old, even if nobody sends another report
  async alarm() {
    this.sql.exec('DELETE FROM reports WHERE at <= ?', Date.now() - KEEP);
    const first = this.sql.exec('SELECT MIN(at) AS at FROM reports').one().at;
    if (first) await this.ctx.storage.setAlarm(first + KEEP);
  }
  // the same problem together, newest first
  list() {
    const by = new Map();
    for (const r of this.sql.exec('SELECT at, title, version, note, text FROM reports ORDER BY id DESC')) {
      const g = by.get(r.title) || { title: r.title, n: 0, last: r.at, versions: [], reports: [] };
      g.n++; if (!g.versions.includes(r.version)) g.versions.push(r.version);
      if (g.reports.length < 5) g.reports.push({ at: r.at, version: r.version, note: r.note, text: r.text });
      by.set(r.title, g);
    }
    return [...by.values()].slice(0, 200);
  }
}

export async function report(req, env, u) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEAD });
  if (u.pathname === '/reports' && req.method === 'GET') return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" } });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!(await env.REPORT_LIMIT.limit({ key: u.pathname + (req.headers.get('cf-connecting-ip') || '') })).success) return json({ error: 'Too many tries. Wait a minute.' }, 429);
  if (+req.headers.get('content-length') > SIZE * 3) return json({ error: 'That report is too big.' }, 413);
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== 'object') return json({ error: 'Bad request' }, 400);
  const box = env.REPORTS.get(env.REPORTS.idFromName('reports'));
  if (u.pathname === '/reports') {
    if (!env.REPORTS_KEY || env.REPORTS_KEY.trim().length < 12) return json({ error: 'Not set up: add a PODIUM_REPORTS_KEY repository secret of 12 characters or more on GitHub, then run the "Podium Cloud" workflow.' }, 503);
    if (!crypto.subtle.timingSafeEqual(await sha(str(b.key, 500).trim()), await sha(env.REPORTS_KEY.trim()))) return json({ error: 'Wrong key.' }, 401);
    return json({ groups: await box.list() });
  }
  const r = { title: str(b.title, 200).trim() || 'No title', version: str(b.version, 20), note: str(b.note, 1000), text: str(b.text, SIZE) };
  if (!r.text.trim()) return json({ error: 'Bad request' }, 400);
  return (await box.add(r)) ? json({ ok: true }) : json({ error: 'Podium Cloud has all the reports it can take today.' }, 429);
}

// Reports can be sent by anyone, so everything in them is shown as plain text (textContent), never as HTML.
const PAGE = `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Podium problem reports</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;max-width:52rem;margin:3rem auto;padding:0 1rem}h1{font-size:1.5rem}input,button{font:inherit;padding:.5rem .7rem}details{border-top:1px solid #8885;padding:.7rem 0}summary{cursor:pointer;overflow-wrap:anywhere}small{opacity:.7;display:block}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:.8rem;background:#8881;padding:.7rem;border-radius:8px}</style>
<h1>Podium problem reports</h1><form id="f"><label>Key <input id="k" type="password" autocomplete="current-password" required></label> <button>Open</button></form><p id="m" role="status"></p><main id="l"></main>
<script>
const $ = i => document.getElementById(i), el = (t, x) => { const e = document.createElement(t); if (x) e.textContent = x; return e; };
$('f').onsubmit = async e => {
  e.preventDefault(); $('m').textContent = 'Loading…'; $('l').replaceChildren();
  let j; try { j = await (await fetch('/reports', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: $('k').value }) })).json(); } catch { j = { error: 'Couldn’t load the reports.' }; }
  if (j.error) { $('m').textContent = j.error; return; }
  $('f').hidden = true; $('m').textContent = j.groups.length ? j.groups.length + (j.groups.length === 1 ? ' problem' : ' problems') + ', newest first. The last 5 reports of each are shown.' : 'No reports yet.';
  for (const g of j.groups) {
    const d = el('details'), s = el('summary', g.title); s.append(el('small', g.n + (g.n === 1 ? ' report' : ' reports') + ' · last ' + new Date(g.last).toLocaleString() + ' · Podium ' + g.versions.join(', '))); d.append(s);
    for (const r of g.reports) { d.append(el('small', new Date(r.at).toLocaleString() + ' · Podium ' + r.version)); if (r.note) d.append(el('p', '“' + r.note + '”')); d.append(el('pre', r.text)); }
    $('l').append(d);
  }
};
</script></html>`;
