/* Speech doc drop: a page anyone can open (no account) to put up and download speech docs, which closes by itself.
   - GET /d and /d/CODE = the page (drop.html). POST /drop {name, hours, key} starts one and answers {code, name, ends}.
   - GET /drop/CODE = its name, closing time and files; with a WebSocket upgrade, the same again after every change.
   - POST /drop/CODE/file?name=&by=&key= (the file as the body), GET /drop/CODE/file/ID, POST /drop/CODE/remove {id, key},
     POST /drop/CODE/close {key}.
   `key` is a secret each browser makes for itself: it lets you remove what you put up, and whoever started the drop
   remove anything or close it early. Not end-to-end encrypted: anyone with the code can read the docs, which is the point.
   At closing time the alarm deletes the files and everything else about the drop.
   shortcut: nothing caps the total size of all drops together, add a shared counter if the free plan's 5 GB gets close. */
import { DurableObject } from 'cloudflare:workers';
import PAGE from './drop.html';

const CHUNK = 1024 * 1024;            // SQLite-backed storage takes at most 2 MB per value
const MAX_FILE = 10 * CHUNK, MAX_DROP = 50 * CHUNK, MAX_FILES = 40;
const HOURS = [2, 4, 24];
const EXT = /\.(docx?|pdf|rtf|txt|odt)$/i;
const KEY = /^[0-9a-f]{32}$/;
const CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code6 = () => [...crypto.getRandomValues(new Uint8Array(6))].map(x => CODE_CH[x % CODE_CH.length]).join('');
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
const body = req => req.text().then(t => t.length < 5000 ? JSON.parse(t) : null).catch(() => null);
const CLOSED = 'This drop has closed, or the code is wrong.';

export async function drop(req, env, u) {
  if (/^\/d(\/|$)/.test(u.pathname)) return new Response(PAGE, {
    headers: {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
      'content-security-policy': `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' ws://${u.host} wss://${u.host}; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    },
  });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (u.pathname === '/drop') {
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
    const b = await body(req);
    if (!b || !KEY.test(b.key) || !HOURS.includes(b.hours)) return json({ error: 'Bad request' }, 400);
    const { success } = await env.DROP_LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || 'local' });
    if (!success) return json({ error: 'Too many drops were just started from this network. Wait a minute and try again.' }, 429);
    for (let i = 0; i < 5; i++) {
      const code = code6(), r = await env.DROPS.get(env.DROPS.idFromName(code)).start(clean(b.name, 80) || 'Speech docs', b.hours, b.key);
      if (r) return json({ code, ...r });
    }
    return json({ error: 'Couldn’t start a drop. Try again.' }, 500);
  }
  const m = u.pathname.match(/^\/drop\/([A-Z2-9]{6})(?:\/|$)/);
  return m ? env.DROPS.get(env.DROPS.idFromName(m[1])).fetch(req) : json({ error: CLOSED }, 404);
}

export class Drop extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.st = ctx.storage;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // answered without waking the drop
  }
  async start(name, hours, key) {
    if (await this.st.get('meta')) return null; // that code is in use
    const ends = Date.now() + hours * 3600000;
    await this.st.put('meta', { name, ends, key });
    await this.st.setAlarm(ends);
    return { name, ends };
  }
  async files() { return [...(await this.st.list({ prefix: 'file:' })).values()].sort((a, b) => a.at - b.at); }
  async state(meta) { return { name: meta.name, ends: meta.ends, files: (await this.files()).map(({ key, ...f }) => f) }; }
  async tell(meta) { const s = JSON.stringify(await this.state(meta)); for (const w of this.ctx.getWebSockets()) try { w.send(s); } catch { } }
  async fetch(req) {
    const u = new URL(req.url), [, , , what, id] = u.pathname.split('/'), post = req.method === 'POST';
    const meta = await this.st.get('meta');
    if (!meta || meta.ends <= Date.now()) return json({ error: CLOSED }, 404);
    if (!what && req.headers.get('Upgrade') === 'websocket') {
      const { 0: client, 1: server } = new WebSocketPair();
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify(await this.state(meta)));
      return new Response(null, { status: 101, webSocket: client });
    }
    if (!what && req.method === 'GET') return json(await this.state(meta));
    if (what === 'file' && post) return this.add(req, u);
    if (what === 'file' && req.method === 'GET') return this.get(id);
    const b = post ? await body(req) : null;
    if (!b || !KEY.test(b.key)) return json({ error: 'Bad request' }, 400);
    if (what === 'close') {
      if (b.key !== meta.key) return json({ error: 'Only whoever started this drop can close it.' }, 403);
      await this.alarm(); return json({ ok: true });
    }
    if (what === 'remove') {
      const f = await this.st.get('file:' + b.id);
      if (f && b.key !== f.key && b.key !== meta.key) return json({ error: 'Only whoever put that doc up can remove it.' }, 403);
      if (f) { await this.st.delete(['file:' + f.id, ...parts(f)]); await this.tell(meta); }
      return json({ ok: true });
    }
    return json({ error: 'Not found' }, 404);
  }
  async add(req, u) {
    const name = clean(u.searchParams.get('name'), 150).replace(/[\\/:*?"<>|]/g, '-'), key = u.searchParams.get('key') || '';
    if (!KEY.test(key)) return json({ error: 'Bad request' }, 400);
    if (!EXT.test(name)) return json({ error: 'Only Word, PDF, RTF, ODT and text files can go in a drop.' }, 400);
    const big = () => json({ error: 'That file is over 10 MB.' }, 413);
    if (+req.headers.get('content-length') > MAX_FILE) return big();
    const data = await req.arrayBuffer();
    if (data.byteLength > MAX_FILE) return big();
    if (!data.byteLength) return json({ error: 'That file is empty.' }, 400);
    // read again: the drop may have closed, or filled up, while the file was on its way
    const meta = await this.st.get('meta'), files = await this.files();
    if (!meta || meta.ends <= Date.now()) return json({ error: CLOSED }, 404);
    if (files.length >= MAX_FILES || files.reduce((n, f) => n + f.size, data.byteLength) > MAX_DROP) return json({ error: 'This drop is full (40 files or 50 MB). Remove something or start another.' }, 413);
    const f = { id: crypto.randomUUID(), name, by: clean(u.searchParams.get('by'), 40), size: data.byteLength, at: Date.now(), key };
    await this.st.put(Object.fromEntries([['file:' + f.id, f], ...parts(f).map((k, i) => [k, new Uint8Array(data.slice(i * CHUNK, (i + 1) * CHUNK))])]));
    await this.tell(meta);
    return json({ id: f.id });
  }
  async get(id) {
    const f = await this.st.get('file:' + id);
    if (!f) return json({ error: 'That doc was removed.' }, 404);
    const got = await this.st.get(parts(f));
    const enc = encodeURIComponent(f.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
    // always a download and never a page, so a file can't run anything on this address
    return new Response(new Blob(parts(f).map(k => got.get(k))), { headers: { ...CORS, 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${enc}`, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; sandbox" } });
  }
  async alarm() {
    for (const w of this.ctx.getWebSockets()) try { w.send('{"closed":true}'); w.close(1000, 'closed'); } catch { }
    await this.st.deleteAlarm(); await this.st.deleteAll();
  }
  webSocketMessage() { }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code); } catch { } }
}
const parts = f => Array.from({ length: Math.ceil(f.size / CHUNK) }, (_, i) => `data:${f.id}:${i}`);
