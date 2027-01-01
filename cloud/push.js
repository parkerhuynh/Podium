/* Phone alerts: Podium Cloud watches Tabroom for you and sends a notification to your phone, even with Podium closed.
   - The phone (the browser version, added to the Home Screen) subscribes to Web Push and sends POST /push/watch with
     its push address and what to watch: each live tournament's Tabroom id, your event and your entry ("me").
   - Every 2 minutes this Durable Object reads those tournaments' public pairings pages (no Tabroom sign-in) and sends:
     "Round 3 pairings are out" (side, opponent, room, judge) when your pairing appears, "… pairing changed" when its
     room or judge changes, and "Round 3 starts in 15 minutes" from the "Rounds Start" time.
   - Pushes are encrypted for the phone (RFC 8291) and signed with this server's own VAPID key, made on first use and
     kept here, so there's nothing to set up. A watch ends two days after the tournament's last day.
   No AI, no account. Stored: the push address, team code, tournament id and what was already sent. */
import { DurableObject } from 'cloudflare:workers';
import { tabRoundsParse, tabRoundParse } from './tabroom.js';
import { enc, b64u, S, wpEncrypt, vapidHeader, alertsFor, cleanWatch } from './alerts.js';

const TAB_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36 Podium';
const EVERY = 120000;                  // how often Tabroom is checked
const FRESH = 3 * 3600000;             // a round's pairings are re-read for 3 hours after they're posted (room/judge changes)
const FETCHES = 36;                    // Tabroom reads per check (a Worker gets 50 outgoing requests per run)
const sha = async s => b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', enc(s))));

export class Pushes extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS conf (k TEXT PRIMARY KEY, v TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS subs (id TEXT PRIMARY KEY, sub TEXT, watches TEXT, lead INTEGER, tz TEXT, exp INTEGER, tested INTEGER DEFAULT 0)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS seen (id TEXT, k TEXT, v TEXT, PRIMARY KEY (id, k))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS rounds (tid TEXT, rid TEXT, first INTEGER, at INTEGER, data TEXT, PRIMARY KEY (tid, rid))');
  }
  async keys() {
    if (this._keys) return this._keys;
    let row = this.sql.exec("SELECT v FROM conf WHERE k = 'vapid'").toArray()[0], k;
    if (row) k = JSON.parse(row.v);
    else {
      const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      k = { jwk: await crypto.subtle.exportKey('jwk', p.privateKey), pub: b64u(new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey))) };
      this.sql.exec("INSERT INTO conf (k, v) VALUES ('vapid', ?)", JSON.stringify(k));
    }
    return (this._keys = { pub: k.pub, priv: await crypto.subtle.importKey('jwk', k.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) });
  }
  async publicKey() { return (await this.keys()).pub; }
  async watch(b) {
    const c = cleanWatch(b); if (c.error) return c;
    const id = await sha(c.sub.endpoint);
    if (!c.watches.length) { this.forget(id); return { ok: true, watching: 0 }; }
    if (this.sql.exec('SELECT COUNT(*) AS n FROM subs').one().n > 20000 && !this.sql.exec('SELECT id FROM subs WHERE id = ?', id).toArray().length) return { error: 'Podium Cloud is full right now. Try again later.' };
    const last = c.watches.reduce((m, w) => (w.end || w.date) > m ? (w.end || w.date) : m, '');
    const exp = Math.min(Date.now() + 21 * 86400000, last ? Date.parse(last) + 2 * 86400000 : Date.now() + 4 * 86400000);
    this.sql.exec('INSERT INTO subs (id, sub, watches, lead, tz, exp) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET sub = excluded.sub, watches = excluded.watches, lead = excluded.lead, tz = excluded.tz, exp = excluded.exp',
      id, JSON.stringify(c.sub), JSON.stringify(c.watches), c.lead, c.tz, exp);
    let sent = null;
    if (b.test) {
      const row = this.sql.exec('SELECT * FROM subs WHERE id = ?', id).one();
      if (Date.now() - (row.tested || 0) > 60000) {
        this.sql.exec('UPDATE subs SET tested = ? WHERE id = ?', Date.now(), id);
        sent = await this.send(row, { title: 'Phone alerts are on', body: `Podium will tell you when pairings for ${c.watches.map(w => w.me).join(', ')} come out, and ${c.lead} minutes before each round.`, tag: 'podium-test', url: '#tourn' });
      }
    }
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 5000);
    return { ok: true, watching: c.watches.length, sent };
  }
  async stop(endpoint) { this.forget(await sha(S(endpoint, 1000))); return { ok: true }; }
  forget(id) { this.sql.exec('DELETE FROM subs WHERE id = ?', id); this.sql.exec('DELETE FROM seen WHERE id = ?', id); }
  async send(row, msg) {
    try {
      const s = JSON.parse(row.sub), keys = await this.keys();
      const r = await fetch(s.endpoint, { method: 'POST', body: await wpEncrypt(s.keys.p256dh, s.keys.auth, JSON.stringify(msg)), headers: { Authorization: await vapidHeader(s.endpoint, keys), TTL: '3600', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' } });
      if (r.status === 404 || r.status === 410) this.forget(row.id); // the phone turned alerts off or the app was removed
      return r.status;
    } catch { return 0; }
  }
  async alarm() {
    try { await this.check(Date.now()); }
    finally { if (this.sql.exec('SELECT COUNT(*) AS n FROM subs').one().n) await this.ctx.storage.setAlarm(Date.now() + EVERY); }
  }
  async check(now) {
    for (const r of this.sql.exec('SELECT id FROM subs WHERE exp < ?', now).toArray()) this.forget(r.id);
    this.sql.exec('DELETE FROM rounds WHERE first < ?', now - 7 * 86400000);
    const subs = this.sql.exec('SELECT * FROM subs').toArray().map(r => ({ ...r, w: JSON.parse(r.watches) }));
    // only tournaments that start within a day and a half
    const live = w => !w.date || now > Date.parse(w.date) - 36 * 3600000;
    let left = FETCHES;
    const tab = async p => {
      if (left-- <= 0) return null;
      try { const r = await fetch('https://www.tabroom.com' + p, { headers: { 'User-Agent': TAB_UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15000) }); return r.ok ? await r.text() : null; } catch { return null; }
    };
    const posted = new Map();
    for (const s of subs) for (const w of s.w) if (live(w) && !posted.has(w.tid)) { const h = await tab(`/index/tourn/postings/index.mhtml?tourn_id=${w.tid}`); posted.set(w.tid, h ? tabRoundsParse(h).rounds : null); }
    const want = new Map(); // tid|rid → round
    for (const s of subs) for (const w of s.w) for (const r of posted.get(w.tid) || []) if (r.event === w.event) want.set(w.tid + '|' + r.id, { tid: w.tid, ...r });
    const data = new Map();
    for (const [k, r] of want) {
      const row = this.sql.exec('SELECT * FROM rounds WHERE tid = ? AND rid = ?', r.tid, r.id).toArray()[0];
      let d = row && row.data ? JSON.parse(row.data) : null;
      if (!row || (now - row.first < FRESH && now - row.at > EVERY - 20000)) {
        const h = await tab(`/index/tourn/postings/round.mhtml?tourn_id=${r.tid}&round_id=${r.id}`);
        if (h) { const g = tabRoundParse(h); if (g.pairs.length) d = g; }
        this.sql.exec('INSERT INTO rounds (tid, rid, first, at, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT(tid, rid) DO UPDATE SET at = excluded.at, data = excluded.data', r.tid, r.id, row ? row.first : now, now, d ? JSON.stringify(d) : null);
      }
      data.set(k, d);
    }
    for (const s of subs) {
      const seen = k => (this.sql.exec('SELECT v FROM seen WHERE id = ? AND k = ?', s.id, k).toArray()[0] || {}).v;
      const mark = (k, v) => this.sql.exec('INSERT OR REPLACE INTO seen (id, k, v) VALUES (?, ?, ?)', s.id, k, v);
      for (const w of s.w) {
        if (!live(w) || !posted.get(w.tid)) continue;
        const rounds = posted.get(w.tid).filter(r => r.event === w.event).map(r => ({ ...r, data: data.get(w.tid + '|' + r.id) }));
        for (const m of alertsFor(w, rounds, now, s.lead, s.tz, seen, mark)) if ((await this.send(s, m)) === 0) break;
      }
    }
  }
}
