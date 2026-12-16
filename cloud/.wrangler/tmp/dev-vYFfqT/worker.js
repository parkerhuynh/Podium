var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
import { DurableObject } from "cloudflare:workers";
import VIEWER from "./1540e48b8ab9b3b0851b5948258ff7ccc93aa7a5-viewer.html";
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
    if (u.pathname === "/") return new Response("Podium Cloud is running.", { headers: { "content-type": "text/plain" } });
    return new Response("Not found", { status: 404 });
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
    const auth = u.searchParams.get("auth") || "";
    const rw = !!auth && await sha(auth) === room;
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

// .wrangler/tmp/bundle-4ZvVQ9/middleware-insertion-facade.js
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

// .wrangler/tmp/bundle-4ZvVQ9/middleware-loader.entry.ts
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
  Room,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=worker.js.map
