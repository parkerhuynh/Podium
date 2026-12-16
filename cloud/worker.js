/* Podium Cloud: one small server for every Podium user. No AI, no accounts.
   - A "room" is named by 64 hex characters. Each room keeps a list of key → value pairs, each with a sequence
     number, and passes changes to everyone connected over a WebSocket.
   - Values are encrypted in the app before they leave the computer (AES-GCM, with a key made from the team code or
     kept in the live link's # part, which browsers never send), so this server only ever stores scrambled bytes.
   - Who may write: whoever sends ?auth=X where sha256(X) is the room's name. Everyone else may only read (a live
     link's viewers) and still can't decrypt anything without the key.
   Used by public/workspaces.js (team workspaces, live links, squad dashboard) and share.js (Team sync, shared flows). */
import { DurableObject } from 'cloudflare:workers';
import VIEWER from './viewer.html';

const MAX_VAL = 6 * 1024 * 1024;       // one value (SQLite rows stop at 8 MB)
const MAX_ROOM = 900 * 1024 * 1024;    // one room (the free plan stops a room at 1 GB)
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/v' || u.pathname === '/v/') return new Response(VIEWER, {
      headers: {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data: https:; base-uri 'none'; form-action 'none'",
      },
    });
    const m = u.pathname.match(/^\/r\/([0-9a-f]{64})$/);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    if (u.pathname === '/') return new Response('Podium Cloud is running.', { headers: { 'content-type': 'text/plain' } });
    return new Response('Not found', { status: 404 });
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT, seq INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS kv_seq ON kv(seq)');
    // the app pings every 30 s to keep its connection; answered without waking the room
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  seq() { return this.sql.exec('SELECT MAX(seq) AS s FROM kv').one().s || 0; }
  async fetch(req) {
    const u = new URL(req.url), room = u.pathname.slice(3);
    const auth = u.searchParams.get('auth') || '';
    const rw = !!auth && (await sha(auth)) === room;
    const since = Math.max(0, parseInt(u.searchParams.get('since') || '0', 10) || 0);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ rw });
    // everything changed since the copy the app already has, in pieces of about 4 MB
    let batch = [], size = 0;
    const out = () => { if (batch.length) server.send(JSON.stringify({ t: 'puts', items: batch })); batch = []; size = 0; };
    for (const r of this.sql.exec('SELECT k, v, seq FROM kv WHERE seq > ? ORDER BY seq', since)) {
      batch.push([r.k, r.v, r.seq]); size += (r.v || '').length; if (size > 4e6) out();
    }
    out();
    server.send(JSON.stringify({ t: 'ready', seq: this.seq(), rw }));
    this.peers();
    return new Response(null, { status: 101, webSocket: client });
  }
  others(ws, msg) { for (const o of this.ctx.getWebSockets()) if (o !== ws) try { o.send(msg); } catch { } }
  async webSocketMessage(ws, msg) {
    if (typeof msg !== 'string') return;
    let m; try { m = JSON.parse(msg); } catch { return; }
    if (!m || !(ws.deserializeAttachment() || {}).rw) return;
    if (m.t === 'put' && typeof m.k === 'string' && m.k.length > 0 && m.k.length <= 128) {
      const v = typeof m.v === 'string' ? m.v : null;
      if (v && v.length > MAX_VAL) return ws.send(JSON.stringify({ t: 'err', k: m.k, error: 'too-big' }));
      if (v && this.ctx.storage.sql.databaseSize > MAX_ROOM) return ws.send(JSON.stringify({ t: 'err', k: m.k, error: 'full' }));
      const seq = this.seq() + 1;
      this.sql.exec('INSERT INTO kv (k, v, seq) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, seq = excluded.seq', m.k, v, seq);
      this.others(ws, JSON.stringify({ t: 'put', k: m.k, v, seq }));
      ws.send(JSON.stringify({ t: 'ack', k: m.k, seq }));
    } else if (m.t === 'say' && typeof m.v === 'string' && m.v.length <= 1e6) {
      this.others(ws, JSON.stringify({ t: 'say', v: m.v })); // passed on, never stored (Team sync, cursors)
    }
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch { } this.peers(ws); }
  webSocketError(ws) { this.peers(ws); }
  // how many can write (teammates) and how many only watch (live link viewers)
  peers(gone) {
    const all = this.ctx.getWebSockets().filter(w => w !== gone);
    let rw = 0; for (const w of all) if ((w.deserializeAttachment() || {}).rw) rw++;
    const msg = JSON.stringify({ t: 'peers', rw, ro: all.length - rw });
    for (const w of all) try { w.send(msg); } catch { }
  }
}
