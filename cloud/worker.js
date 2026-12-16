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
    if (u.pathname.startsWith('/auth/')) return auth(req, env, u);
    if (u.pathname === '/') return new Response('Podium Cloud is running.', { headers: { 'content-type': 'text/plain' } });
    return new Response('Not found', { status: 404 });
  },
};

/* ---------- Sign in with Google: your personal Podium on every device ----------
   The app makes a secret n, opens /auth/start?n=… in a browser, and asks /auth/poll?n=… until it answers. Google sends
   the browser back to /auth/callback with n as its state; there the Google account gets its sync code (made once, kept
   in Accounts), and the code waits for /auth/poll for 10 minutes. The app syncs your personal workspace with that code
   exactly like a team workspace. Needs the GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET secrets (see the workflow). */
const NONCE = /^[0-9a-f]{32,64}$/;
const page = (title, body, status = 200) => new Response(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;max-width:30rem;margin:18vh auto;padding:0 1rem;text-align:center"><h1 style="font-size:1.4rem">${title}</h1><p>${body}</p>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'referrer-policy': 'no-referrer' } });
async function auth(req, env, u) {
  const accounts = () => env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts'));
  const cb = u.origin + '/auth/callback', n = u.searchParams.get('n') || u.searchParams.get('state') || '';
  if (u.pathname === '/auth/poll') {
    const r = NONCE.test(n) ? await accounts().take(n) : null;
    return new Response(JSON.stringify(r || { wait: true }), { headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
  }
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return page('Sign-in isn’t set up yet', 'This Podium Cloud has no Google sign-in keys yet.', 503);
  if (!NONCE.test(n)) return page('That sign-in link is broken', 'Go back to Podium and press Sign in again.', 400);
  if (u.pathname === '/auth/start') {
    const g = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    g.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: cb, response_type: 'code', scope: 'openid email profile', state: n, prompt: 'select_account' });
    return Response.redirect(g.toString(), 302);
  }
  if (u.pathname === '/auth/callback') {
    if (u.searchParams.get('error')) return page('Sign-in cancelled', 'Go back to Podium and try again if you meant to sign in.');
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: u.searchParams.get('code') || '', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: cb, grant_type: 'authorization_code' }) });
    const j = await r.json().catch(() => ({}));
    // The ID token comes straight from Google over HTTPS (not from the browser), so its contents can be trusted as is.
    let id = null; try { id = JSON.parse(atob(String(j.id_token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { }
    if (!r.ok || !id || id.aud !== env.GOOGLE_CLIENT_ID || !id.sub) return page('Sign-in didn’t work', 'Google didn’t confirm who you are. Go back to Podium and try again.', 400);
    await accounts().signIn(n, String(id.sub), String(id.email || ''), String(id.name || ''));
    return page('You’re signed in to Podium', `Signed in as ${String(id.email || '').replace(/[<>&"]/g, '')}. You can close this tab and go back to Podium.`);
  }
  return page('Not found', '', 404);
}
const CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export class Accounts extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS users (sub TEXT PRIMARY KEY, email TEXT, name TEXT, code TEXT NOT NULL, made INTEGER, seen INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS pending (n TEXT PRIMARY KEY, sub TEXT NOT NULL, at INTEGER NOT NULL)');
  }
  signIn(n, sub, email, name) {
    const now = Date.now();
    let u = this.sql.exec('SELECT code FROM users WHERE sub = ?', sub).toArray()[0];
    if (!u) { u = { code: [...crypto.getRandomValues(new Uint8Array(20))].map(x => CODE_CH[x % CODE_CH.length]).join('') }; this.sql.exec('INSERT INTO users (sub, email, name, code, made, seen) VALUES (?, ?, ?, ?, ?, ?)', sub, email, name, u.code, now, now); }
    else this.sql.exec('UPDATE users SET email = ?, name = ?, seen = ? WHERE sub = ?', email, name, now, sub);
    this.sql.exec('DELETE FROM pending WHERE at < ?', now - 600000);
    this.sql.exec('INSERT OR REPLACE INTO pending (n, sub, at) VALUES (?, ?, ?)', n, sub, now);
  }
  take(n) {
    const p = this.sql.exec('SELECT sub, at FROM pending WHERE n = ?', n).toArray()[0];
    if (!p) return null;
    this.sql.exec('DELETE FROM pending WHERE n = ?', n);
    if (Date.now() - p.at > 600000) return null;
    const u = this.sql.exec('SELECT email, name, code FROM users WHERE sub = ?', p.sub).toArray()[0];
    return u ? { email: u.email, name: u.name, code: u.code } : null;
  }
}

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
