/* Podium Cloud: one small server for every Podium user. No AI. Accounts (Google or email + password) only hold
   each person's sync code.
   - A "room" is named by 64 hex characters. Each room keeps a list of key → value pairs, each with a sequence
     number, and passes changes to everyone connected over a WebSocket.
   - Values are encrypted in the app before they leave the computer (AES-GCM, with a key made from the team code or
     kept in the live link's # part, which browsers never send), so this server only ever stores scrambled bytes.
   - Who may write: whoever sends ?auth=X where sha256(X) is the room's name. Everyone else may only read (a live
     link's viewers) and still can't decrypt anything without the key.
   Used by public/workspaces.js (team workspaces, live links, squad dashboard) and share.js (Team sync, shared flows). */
import { DurableObject } from 'cloudflare:workers';
import VIEWER from './viewer.html';
import { Pushes } from './push.js';
import { tabRoundsParse, tabRoundParse } from './tabroom.js';
import { Drop, drop } from './drop.js';
import { Reports, report } from './reports.js';
import { mailReady, sendMail, resetMail } from './mail.js';
export { Pushes, Drop, Reports };

const MAX_VAL = 6 * 1024 * 1024;       // one value (SQLite rows stop at 8 MB)
const MAX_ROOM = 900 * 1024 * 1024;    // one room (the free plan stops a room at 1 GB)
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export default {
  // When something here breaks, or the free plan's daily limit is used up (storage then throws until midnight UTC), say
  // so in an answer the app can read. Cloudflare's own error page can't be read by it and looks like no internet.
  async fetch(req, env) {
    try { return await route(req, env); } catch (e) {
      console.error(e && e.stack || e);
      const full = /free tier|exceeded/i.test(String(e && e.message)); // "err" is the app's code for it (public/errors.js)
      return gjson({ err: full ? 'CLOUD-1' : 'CLOUD-2', error: full ? 'Podium Cloud has reached its limit for today. It works again after midnight UTC. Your work is still saved on this device.' : 'Podium Cloud is having trouble right now. Try again in a few minutes.' }, 503);
    }
  },
};
async function route(req, env) {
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
  if (u.pathname.startsWith('/push/')) return push(req, env, u);
  if (u.pathname.startsWith('/tab/')) return tab(u);
  if (/^\/d(rop)?(\/|$)/.test(u.pathname)) return drop(req, env, u); // speech doc drop (drop.js)
  if (/^\/reports?$/.test(u.pathname)) return report(req, env, u); // problem reports (reports.js)
  if (u.pathname === '/') return new Response('Podium Cloud is running.', { headers: { 'content-type': 'text/plain' } });
  return new Response('Not found', { status: 404 });
}

/* ---------- Sign in with Google: your personal Podium on every device ----------
   The app makes a secret n, opens /auth/start?n=… in a browser, and asks /auth/poll?n=… until it answers. Google sends
   the browser back to /auth/callback with n as its state; there the Google account gets its sync code (made once, kept
   in Accounts), and the code waits for /auth/poll for 10 minutes, and 2 once it's been
   answered, in case that answer got lost. The app syncs your personal workspace with that code exactly like a team workspace. Needs the GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET secrets (see the workflow). */
const NONCE = /^[0-9a-f]{32,64}$/;
const page = (title, body, status = 200) => new Response(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;max-width:30rem;margin:18vh auto;padding:0 1rem;text-align:center"><h1 style="font-size:1.4rem">${title}</h1><p>${body}</p>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'referrer-policy': 'no-referrer' } });
async function auth(req, env, u) {
  const accounts = () => env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts'));
  const cb = u.origin + '/auth/callback', n = u.searchParams.get('n') || u.searchParams.get('state') || '';
  if (u.pathname === '/auth/password') return password(req, accounts);
  if (u.pathname === '/auth/reset') return reset(req, env, accounts);
  if (u.pathname === '/auth/setpw') return setpw(req, accounts);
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
/* ---------- Phone alerts (push.js) and Tabroom for the browser version ----------
   GET /push/key = this server's push key; POST /push/watch {sub, watches, lead, tz, test} starts or updates what a
   phone is told about; POST /push/stop {endpoint} ends it. GET /tab/rounds?tid= and /tab/round?tid=&rid= read
   Tabroom's public pairings pages for the browser version (browsers can't read tabroom.com themselves). */
const GCORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
const gjson = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...GCORS, ...extra } });
async function push(req, env, u) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: GCORS });
  const box = env.PUSHES.get(env.PUSHES.idFromName('push'));
  if (u.pathname === '/push/key') return gjson({ key: await box.publicKey() });
  if (req.method !== 'POST') return gjson({ error: 'POST only' }, 405);
  const b = await req.text().then(t => t.length < 20000 ? JSON.parse(t) : null).catch(() => null);
  if (!b) return gjson({ error: 'Bad request' }, 400);
  if (u.pathname === '/push/watch') { const r = await box.watch(b); return gjson(r, r.error ? 400 : 200); }
  if (u.pathname === '/push/stop') return gjson(await box.stop(b.endpoint));
  return gjson({ error: 'Not found' }, 404);
}
async function tab(u) {
  const tid = u.searchParams.get('tid') || '', rid = u.searchParams.get('rid') || '';
  if (!/^\d{1,9}$/.test(tid) || (u.pathname === '/tab/round' && !/^\d{1,9}$/.test(rid))) return gjson({ error: 'Bad tournament' }, 400);
  const path = u.pathname === '/tab/round' ? `/index/tourn/postings/round.mhtml?tourn_id=${tid}&round_id=${rid}` : u.pathname === '/tab/rounds' ? `/index/tourn/postings/index.mhtml?tourn_id=${tid}` : '';
  if (!path) return gjson({ error: 'Not found' }, 404);
  let h = '';
  try {
    const r = await fetch('https://www.tabroom.com' + path, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36 Podium', Accept: 'text/html' }, signal: AbortSignal.timeout(15000), cf: { cacheTtl: 60 } });
    if (!r.ok) return gjson({ error: `Tabroom answered ${r.status}.` }, 502);
    h = await r.text();
  } catch { return gjson({ error: 'Couldn’t reach Tabroom.' }, 502); }
  if (u.pathname === '/tab/round') return gjson(tabRoundParse(h), 200, { 'cache-control': 'public, max-age=60' });
  const { name, rounds, eventIds } = tabRoundsParse(h);
  if (!rounds.length) return gjson({ error: 'No rounds are posted on Tabroom for that tournament yet.', id: tid, name });
  return gjson({ id: tid, name, rounds, events: [...new Set(rounds.map(r => r.event))], eventIds, signedIn: false }, 200, { 'cache-control': 'public, max-age=60' });
}

/* ---------- Email + password accounts ----------
   POST /auth/password {mode: 'signup'|'signin', email, password, name} answers {email, name, code} or {error}.
   Passwords are kept only as a salted PBKDF2 hash (100,000 rounds, the most Workers allow). Ten wrong passwords
   lock that email for 15 minutes. A password account is its own account, never joined to a Google one with the same
   email, because a password sign-up doesn't prove anyone owns the address. */
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
// What a new password needs (sign-up, reset, first password), and what's wrong with one that doesn't have it. Signing in
// never checks this, so passwords made before these rules keep working. public/workspaces.js has the same function.
const COMMON_PW = /^(password\d{1,4}|passw0rd\d*|qwerty\d+|abc12345\d*|1q2w3e4r\w*|iloveyou\d+|welcome\d+|letmein\d+|debate\d+|podium\d+)[!.]*$/i;
export function pwProblem(pw, email) {
  if (pw.length < 8 || pw.length > 200) return 'Passwords need at least 8 characters.';
  if (!/\p{L}/u.test(pw) || !/\d/.test(pw)) return 'Passwords need at least one letter and one number.';
  const name = String(email || '').split('@')[0].toLowerCase();
  if (name.length >= 4 && pw.toLowerCase().includes(name)) return 'Don’t put your email name in your password.';
  if (COMMON_PW.test(pw)) return 'That password is too easy to guess. Pick another.';
  return '';
}
async function password(req, accounts) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: 'Something went wrong. Try again.' }, 400); }
  const email = String((b && b.email) || '').trim().toLowerCase(), pw = String((b && b.password) || ''), name = String((b && b.name) || '').trim().slice(0, 80);
  if (!EMAIL.test(email) || email.length > 254) return json({ error: 'That email address doesn’t look right.' }, 400);
  if (pw.length < 8 || pw.length > 200) return json({ error: 'Passwords need at least 8 characters.' }, 400);
  const weak = b.mode === 'signup' && pwProblem(pw, email);
  if (weak) return json({ error: weak }, 400);
  const r = b.mode === 'signup' ? await accounts().pwSignUp(email, pw, name) : await accounts().pwSignIn(email, pw);
  const { status, ...out } = r;
  return json(out, r.error ? (status || 400) : 200);
}
/* POST /auth/reset {email} emails a code; {email, code, password, fresh} sets the new password with it and signs in.
   A code works once, for 30 minutes. The password has nothing to do with how synced data is encrypted (that's the
   account's sync code), so a reset keeps everything readable. It also means a reset alone doesn't cut off devices that
   are already signed in, or whoever signed up with someone else's address: fresh gives the account a new sync code, so
   it starts empty and theirs stops working for it. Says when there's no such account, as signing up already does. */
async function reset(req, env, accounts) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!(await env.RESET_LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || '' })).success) return json({ error: 'Too many tries. Wait a minute and try again.', err: 'SIGN-10' }, 429);
  const b = await req.json().catch(() => null) || {};
  const email = String(b.email || '').trim().toLowerCase(), pw = String(b.password || '');
  if (!EMAIL.test(email) || email.length > 254) return json({ error: 'That email address doesn’t look right.' }, 400);
  if (b.code !== undefined) {
    const weak = pwProblem(pw, email);
    if (weak) return json({ error: weak }, 400);
    const { status, ...out } = await accounts().resetFinish(email, String(b.code).toUpperCase().replace(/[^A-Z0-9]/g, ''), pw, b.fresh === true);
    return json(out, status || 200);
  }
  if (!mailReady(env)) return json({ error: 'Resetting a password by email isn’t switched on yet.', err: 'SIGN-7' }, 503);
  const r = await accounts().resetStart(email);
  if (r.error) return json({ error: r.error, err: r.err }, r.status);
  try {
    const m = resetMail(email, `${r.code.slice(0, 4)}-${r.code.slice(4)}`, r.made, r.first);
    await sendMail(env, email, r.first ? 'Your Podium password code' : 'Your Podium password reset code', m.text, m.html);
  } catch (e) { console.error(e && e.message); return json({ error: 'The email couldn’t be sent. Try again in a few minutes.', err: 'SIGN-11' }, 502); }
  return json({ sent: true });
}
/* POST /auth/setpw {code} says whether this account has a password: {has}. With {password} too, an account made with
   Google that has none gets one. The code is the account's sync code, which only a signed-in device has. */
async function setpw(req, accounts) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const b = await req.json().catch(() => null) || {}, pw = b.password === undefined ? undefined : String(b.password);
  const weak = pw !== undefined && pwProblem(pw); // setPw checks it again against the account's email
  if (weak) return json({ error: weak }, 400);
  const { status, ...out } = await accounts().setPw(String(b.code || ''), pw);
  return json(out, status || 200);
}
async function pwHash(pw, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100000, hash: 'SHA-256' }, k, 256));
}
const RESET_MS = 30 * 60000;
const CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = (n = 20) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => CODE_CH[x % CODE_CH.length]).join('');
export class Accounts extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS users (sub TEXT PRIMARY KEY, email TEXT, name TEXT, code TEXT NOT NULL, made INTEGER, seen INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS pending (n TEXT PRIMARY KEY, sub TEXT NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS pw (email TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, fails INTEGER DEFAULT 0, locked INTEGER DEFAULT 0)');
    // hash: of the emailed code; at: when it was sent; n: how many were sent since "since"
    this.sql.exec('CREATE TABLE IF NOT EXISTS resets (email TEXT PRIMARY KEY, hash TEXT NOT NULL, at INTEGER NOT NULL, n INTEGER NOT NULL, since INTEGER NOT NULL)');
  }
  async pwSignUp(email, pw, name) {
    if (this.sql.exec('SELECT 1 FROM pw WHERE email = ?', email).toArray().length) return { error: 'There’s already an account with this email. Choose Sign in instead.', err: 'SIGN-3', status: 409 };
    if (this.sql.exec("SELECT 1 FROM users WHERE lower(email) = ? AND sub NOT LIKE 'pw:%'", email).toArray().length) return { error: 'This email already signs in with Google. Use Continue with Google.', err: 'SIGN-4', status: 409 };
    const salt = hex(crypto.getRandomValues(new Uint8Array(16))), hash = await pwHash(pw, salt), now = Date.now(), code = newCode();
    this.sql.exec('INSERT INTO pw (email, salt, hash) VALUES (?, ?, ?)', email, salt, hash);
    this.sql.exec('INSERT OR REPLACE INTO users (sub, email, name, code, made, seen) VALUES (?, ?, ?, ?, ?, ?)', 'pw:' + email, email, name, code, now, now);
    return { email, name, code };
  }
  async pwSignIn(email, pw) {
    const row = this.sql.exec('SELECT salt, hash, fails, locked FROM pw WHERE email = ?', email).toArray()[0];
    if (!row && this.googleUser(email)) return { error: 'This account doesn’t have a password yet. Use Continue with Google, or “Forgot your password?” to make one.', err: 'SIGN-13', status: 409 };
    const now = Date.now();
    if (row && row.locked > now) return { error: 'Too many wrong passwords. Wait 15 minutes and try again.', err: 'SIGN-2', status: 429 };
    // hash even when there's no such account, so the answer takes the same time either way
    const h = await pwHash(pw, row ? row.salt : 'none');
    const ok = !!row && crypto.subtle.timingSafeEqual(new TextEncoder().encode(h), new TextEncoder().encode(row.hash));
    if (!ok) {
      if (row) { const f = (row.fails || 0) + 1; this.sql.exec('UPDATE pw SET fails = ?, locked = ? WHERE email = ?', f >= 10 ? 0 : f, f >= 10 ? now + 15 * 60000 : 0, email); }
      return { error: 'Wrong email or password.', err: 'SIGN-1', status: 401 };
    }
    this.sql.exec('UPDATE pw SET fails = 0, locked = 0 WHERE email = ?', email);
    this.sql.exec('UPDATE users SET seen = ? WHERE sub = ?', now, 'pw:' + email);
    const u = this.sql.exec('SELECT email, name, code FROM users WHERE sub = ?', 'pw:' + email).toArray()[0];
    return u ? { email: u.email, name: u.name, code: u.code } : { error: 'Something went wrong. Try again.', status: 500 };
  }
  // a new reset code for this email: one a minute and 5 a day each, 400 a day in all (Gmail stops at 500)
  async resetStart(email) {
    // an account made with Google has no password yet: the emailed code is how it gets one
    const u = this.sql.exec('SELECT u.made FROM pw JOIN users u ON u.sub = ? WHERE pw.email = ?', 'pw:' + email, email).toArray()[0] || this.googleUser(email);
    if (!u) return { error: 'There’s no Podium account with this email. Check the spelling, or make an account.', err: 'SIGN-8', status: 404 };
    const code = newCode(8), hash = await sha(email + ' ' + code), now = Date.now();
    this.sql.exec('DELETE FROM resets WHERE since < ? AND at < ?', now - 86400000, now - RESET_MS);
    const old = this.sql.exec('SELECT at, n FROM resets WHERE email = ?', email).toArray()[0];
    if (old && now - old.at < 60000) return { error: 'Too many tries. Wait a minute and try again.', err: 'SIGN-10', status: 429 };
    if ((old && old.n >= 5) || this.sql.exec('SELECT SUM(n) AS n FROM resets').one().n >= 400) return { error: 'Podium can’t send more reset emails today. Try again tomorrow.', err: 'SIGN-12', status: 429 };
    this.sql.exec('INSERT INTO resets (email, hash, at, n, since) VALUES (?, ?, ?, 1, ?) ON CONFLICT(email) DO UPDATE SET hash = excluded.hash, at = excluded.at, n = n + 1', email, hash, now, now);
    return { code, made: u.made, first: !this.sql.exec('SELECT 1 FROM pw WHERE email = ?', email).toArray().length };
  }
  googleUser(email) { return this.sql.exec("SELECT name, code, made FROM users WHERE lower(email) = ? AND sub NOT LIKE 'pw:%' ORDER BY seen DESC", email).toArray()[0]; }
  // a Google account's first password: the same sync code, so it's the same Podium
  addPw(email, salt, hash, g) {
    this.sql.exec('INSERT OR REPLACE INTO users (sub, email, name, code, made, seen) VALUES (?, ?, ?, ?, ?, ?)', 'pw:' + email, email, g.name, g.code, g.made, Date.now());
    this.sql.exec('INSERT OR REPLACE INTO pw (email, salt, hash) VALUES (?, ?, ?)', email, salt, hash);
  }
  async setPw(code, pw) {
    const g = this.sql.exec("SELECT email, name, code, made FROM users WHERE code = ? AND sub NOT LIKE 'pw:%'", code).toArray()[0];
    const email = g && String(g.email).toLowerCase(), has = () => !g || !email || this.sql.exec('SELECT 1 FROM pw WHERE email = ?', email).toArray().length > 0;
    if (has()) return { has: true };
    if (pw === undefined) return { has: false };
    const weak = pwProblem(pw, email);
    if (weak) return { error: weak, status: 400 };
    const salt = hex(crypto.getRandomValues(new Uint8Array(16))), hash = await pwHash(pw, salt);
    if (!has()) this.addPw(email, salt, hash, g); // one could have been made while this one was being scrambled
    return { has: true };
  }
  async resetFinish(email, code, pw, fresh) {
    const hash = await sha(email + ' ' + code), now = Date.now();
    // used up in the same step as it's checked, so it can't work twice; the row stays to keep counting emails
    if (!this.sql.exec("UPDATE resets SET hash = '' WHERE email = ? AND hash = ? AND at > ? RETURNING email", email, hash, now - RESET_MS).toArray().length) return { error: 'That code is wrong or has run out. Check it, or get a new one.', err: 'SIGN-9', status: 401 };
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const hashed = await pwHash(pw, salt);
    if (!this.sql.exec('SELECT 1 FROM pw WHERE email = ?', email).toArray().length) this.addPw(email, salt, hashed, this.googleUser(email));
    else this.sql.exec('UPDATE pw SET salt = ?, hash = ?, fails = 0, locked = 0 WHERE email = ?', salt, hashed, email);
    // every way into this account moves to the new code, or Google sign-in would still open the old one
    if (fresh) this.sql.exec('UPDATE users SET code = ? WHERE code = (SELECT code FROM users WHERE sub = ?)', newCode(), 'pw:' + email);
    this.sql.exec('UPDATE users SET seen = ? WHERE sub = ?', now, 'pw:' + email);
    return this.sql.exec('SELECT email, name, code FROM users WHERE sub = ?', 'pw:' + email).one();
  }
  signIn(n, sub, email, name) {
    const now = Date.now();
    let u = this.sql.exec('SELECT code FROM users WHERE sub = ?', sub).toArray()[0];
    if (!u) { u = { code: newCode() }; this.sql.exec('INSERT INTO users (sub, email, name, code, made, seen) VALUES (?, ?, ?, ?, ?, ?)', sub, email, name, u.code, now, now); }
    else this.sql.exec('UPDATE users SET email = ?, name = ?, seen = ? WHERE sub = ?', email, name, now, sub);
    this.sql.exec('DELETE FROM pending WHERE at < ?', now - 600000);
    this.sql.exec('INSERT OR REPLACE INTO pending (n, sub, at) VALUES (?, ?, ?)', n, sub, now);
  }
  take(n) {
    const p = this.sql.exec('SELECT sub, at FROM pending WHERE n = ?', n).toArray()[0];
    if (!p) return null;
    const now = Date.now();
    if (now - p.at > 600000) { this.sql.exec('DELETE FROM pending WHERE n = ?', n); return null; }
    // answered once: good for 2 minutes from the first answer, in case the answer never reached the app (a phone puts it to sleep mid-request)
    this.sql.exec('UPDATE pending SET at = ? WHERE n = ?', Math.min(p.at, now - 480000), n);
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
