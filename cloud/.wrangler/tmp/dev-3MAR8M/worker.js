var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
import { DurableObject } from "cloudflare:workers";
import VIEWER from "./7c21aad2dafc4bbcdcc430db9b93f434aba589b8-viewer.html";
var MAX_VAL = 6 * 1024 * 1024;
var MAX_ROOM = 900 * 1024 * 1024;
var hex = /* @__PURE__ */ __name((b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""), "hex");
var sha = /* @__PURE__ */ __name(async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), "sha");
var worker_default = {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/v" || u.pathname === "/v/") return new Response(VIEWER, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-cache",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data: https:; base-uri 'none'; form-action 'none'"
      }
    });
    const m = u.pathname.match(/^\/r\/([0-9a-f]{64})$/);
    if (m) {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("WebSocket only", { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    if (u.pathname.startsWith("/auth/")) return auth(req, env, u);
    if (u.pathname === "/") return new Response("Podium Cloud is running.", { headers: { "content-type": "text/plain" } });
    return new Response("Not found", { status: 404 });
  }
};
var NONCE = /^[0-9a-f]{32,64}$/;
var page = /* @__PURE__ */ __name((title, body, status = 200) => new Response(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;max-width:30rem;margin:18vh auto;padding:0 1rem;text-align:center"><h1 style="font-size:1.4rem">${title}</h1><p>${body}</p>`, { status, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'", "referrer-policy": "no-referrer" } }), "page");
async function auth(req, env, u) {
  const accounts = /* @__PURE__ */ __name(() => env.ACCOUNTS.get(env.ACCOUNTS.idFromName("accounts")), "accounts");
  const cb = u.origin + "/auth/callback", n = u.searchParams.get("n") || u.searchParams.get("state") || "";
  if (u.pathname === "/auth/poll") {
    const r = NONCE.test(n) ? await accounts().take(n) : null;
    return new Response(JSON.stringify(r || { wait: true }), { headers: { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" } });
  }
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return page("Sign-in isn\u2019t set up yet", "This Podium Cloud has no Google sign-in keys yet.", 503);
  if (!NONCE.test(n)) return page("That sign-in link is broken", "Go back to Podium and press Sign in again.", 400);
  if (u.pathname === "/auth/start") {
    const g = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    g.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: cb, response_type: "code", scope: "openid email profile", state: n, prompt: "select_account" });
    return Response.redirect(g.toString(), 302);
  }
  if (u.pathname === "/auth/callback") {
    if (u.searchParams.get("error")) return page("Sign-in cancelled", "Go back to Podium and try again if you meant to sign in.");
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code: u.searchParams.get("code") || "", client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: cb, grant_type: "authorization_code" }) });
    const j = await r.json().catch(() => ({}));
    let id = null;
    try {
      id = JSON.parse(atob(String(j.id_token || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    } catch {
    }
    if (!r.ok || !id || id.aud !== env.GOOGLE_CLIENT_ID || !id.sub) return page("Sign-in didn\u2019t work", "Google didn\u2019t confirm who you are. Go back to Podium and try again.", 400);
    await accounts().signIn(n, String(id.sub), String(id.email || ""), String(id.name || ""));
    return page("You\u2019re signed in to Podium", `Signed in as ${String(id.email || "").replace(/[<>&"]/g, "")}. You can close this tab and go back to Podium.`);
  }
  return page("Not found", "", 404);
}
__name(auth, "auth");
var CODE_CH = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
var Accounts = class extends DurableObject {
  static {
    __name(this, "Accounts");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS users (sub TEXT PRIMARY KEY, email TEXT, name TEXT, code TEXT NOT NULL, made INTEGER, seen INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS pending (n TEXT PRIMARY KEY, sub TEXT NOT NULL, at INTEGER NOT NULL)");
  }
  signIn(n, sub, email, name) {
    const now = Date.now();
    let u = this.sql.exec("SELECT code FROM users WHERE sub = ?", sub).toArray()[0];
    if (!u) {
      u = { code: [...crypto.getRandomValues(new Uint8Array(20))].map((x) => CODE_CH[x % CODE_CH.length]).join("") };
      this.sql.exec("INSERT INTO users (sub, email, name, code, made, seen) VALUES (?, ?, ?, ?, ?, ?)", sub, email, name, u.code, now, now);
    } else this.sql.exec("UPDATE users SET email = ?, name = ?, seen = ? WHERE sub = ?", email, name, now, sub);
    this.sql.exec("DELETE FROM pending WHERE at < ?", now - 6e5);
    this.sql.exec("INSERT OR REPLACE INTO pending (n, sub, at) VALUES (?, ?, ?)", n, sub, now);
  }
  take(n) {
    const p = this.sql.exec("SELECT sub, at FROM pending WHERE n = ?", n).toArray()[0];
    if (!p) return null;
    this.sql.exec("DELETE FROM pending WHERE n = ?", n);
    if (Date.now() - p.at > 6e5) return null;
    const u = this.sql.exec("SELECT email, name, code FROM users WHERE sub = ?", p.sub).toArray()[0];
    return u ? { email: u.email, name: u.name, code: u.code } : null;
  }
};
var Room = class extends DurableObject {
  static {
    __name(this, "Room");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT, seq INTEGER NOT NULL)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS kv_seq ON kv(seq)");
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  seq() {
    return this.sql.exec("SELECT MAX(seq) AS s FROM kv").one().s || 0;
  }
  async fetch(req) {
    const u = new URL(req.url), room = u.pathname.slice(3);
    const auth2 = u.searchParams.get("auth") || "";
    const rw = !!auth2 && await sha(auth2) === room;
    const since = Math.max(0, parseInt(u.searchParams.get("since") || "0", 10) || 0);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ rw });
    let batch = [], size = 0;
    const out = /* @__PURE__ */ __name(() => {
      if (batch.length) server.send(JSON.stringify({ t: "puts", items: batch }));
      batch = [];
      size = 0;
    }, "out");
    for (const r of this.sql.exec("SELECT k, v, seq FROM kv WHERE seq > ? ORDER BY seq", since)) {
      batch.push([r.k, r.v, r.seq]);
      size += (r.v || "").length;
      if (size > 4e6) out();
    }
    out();
    server.send(JSON.stringify({ t: "ready", seq: this.seq(), rw }));
    this.peers();
    return new Response(null, { status: 101, webSocket: client });
  }
  others(ws, msg) {
    for (const o of this.ctx.getWebSockets()) if (o !== ws) try {
      o.send(msg);
    } catch {
    }
  }
  async webSocketMessage(ws, msg) {
    if (typeof msg !== "string") return;
    let m;
    try {
      m = JSON.parse(msg);
    } catch {
      return;
    }
    if (!m || !(ws.deserializeAttachment() || {}).rw) return;
    if (m.t === "put" && typeof m.k === "string" && m.k.length > 0 && m.k.length <= 128) {
      const v = typeof m.v === "string" ? m.v : null;
      if (v && v.length > MAX_VAL) return ws.send(JSON.stringify({ t: "err", k: m.k, error: "too-big" }));
      if (v && this.ctx.storage.sql.databaseSize > MAX_ROOM) return ws.send(JSON.stringify({ t: "err", k: m.k, error: "full" }));
      const seq = this.seq() + 1;
      this.sql.exec("INSERT INTO kv (k, v, seq) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, seq = excluded.seq", m.k, v, seq);
      this.others(ws, JSON.stringify({ t: "put", k: m.k, v, seq }));
      ws.send(JSON.stringify({ t: "ack", k: m.k, seq }));
    } else if (m.t === "say" && typeof m.v === "string" && m.v.length <= 1e6) {
      this.others(ws, JSON.stringify({ t: "say", v: m.v }));
    }
  }
  webSocketClose(ws, code) {
    try {
      ws.close(code === 1005 ? 1e3 : code, "bye");
    } catch {
    }
    this.peers(ws);
  }
  webSocketError(ws) {
    this.peers(ws);
  }
  // how many can write (teammates) and how many only watch (live link viewers)
  peers(gone) {
    const all = this.ctx.getWebSockets().filter((w) => w !== gone);
    let rw = 0;
    for (const w of all) if ((w.deserializeAttachment() || {}).rw) rw++;
    const msg = JSON.stringify({ t: "peers", rw, ro: all.length - rw });
    for (const w of all) try {
      w.send(msg);
    } catch {
    }
  }
};

// ../../../../tmp/claude-0/-home-user/11262031-e6af-59be-b9ac-e43955f02a3f/scratchpad/wr/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../../tmp/claude-0/-home-user/11262031-e6af-59be-b9ac-e43955f02a3f/scratchpad/wr/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-J4Fvvb/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// ../../../../tmp/claude-0/-home-user/11262031-e6af-59be-b9ac-e43955f02a3f/scratchpad/wr/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-J4Fvvb/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  Accounts,
  Room,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=worker.js.map
