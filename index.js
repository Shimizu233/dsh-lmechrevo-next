import { acquireSharedController } from "./lib/controller-pool.js";
import { MODE_IDS } from "./lib/modes.js";
import { attentionOf, subagentTracker } from "./lib/attention.js";

/**
 * Only `webServer` is required. Earlier versions also injected `connection` to
 * borrow its request fence, but DSH 0.2.3 removed `connection.requestRejection`
 * and made web routes authentication-required by default. Every route here
 * declares `auth: 'anonymous'` and performs its own loopback + same-origin
 * check, so no version-specific host service can break it again.
 */
export const inject = ["webServer"];

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/**
 * @param {import('./types/host-contract.d.ts').PluginResponse} res
 * @param {number} status
 * @param {unknown} body
 */
function sendJson(res, status, body) {
  res.writeHead(status, JSON_HEADERS);
  res.end(JSON.stringify(body));
}

/**
 * @param {import('./types/host-contract.d.ts').PluginRequest} req
 * @param {number} [limit]
 */
function readJsonBody(req, limit = 8192) {
  return new Promise((/** @type {(value: any) => void} */ resolve, reject) => {
    let size = 0;
    /** @type {Buffer[]} */
    const chunks = [];
    req.on("data", (/** @type {Buffer} */ chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

/**
 * `host:port` → hostname, tolerating bracketed IPv6 and a missing port.
 * @param {unknown} hostHeader
 */
function hostnameOf(hostHeader) {
  const text = String(hostHeader ?? "").trim().toLowerCase();
  if (text === "") return "";
  if (text.startsWith("[")) return text.slice(0, text.indexOf("]") + 1);
  const colon = text.lastIndexOf(":");
  return colon === -1 ? text : text.slice(0, colon);
}

/**
 * Local-only, same-origin fence that needs no host service: the listener is
 * loopback, and a cross-site page cannot forge Host while its Origin differs.
 * Non-browser callers send no Origin, which is still local-only.
 * @param {import('./types/host-contract.d.ts').RequestFenceRequest} req
 */
export function requestRejection(req) {
  const hostHeader = String(req.headers?.host ?? "").toLowerCase();
  if (hostHeader === "") return 403;
  if (!LOOPBACK.has(hostnameOf(hostHeader))) return 403;
  const origin = req.headers?.origin;
  if (origin === undefined || origin === null || origin === "") return false;
  try {
    return new URL(String(origin)).host.toLowerCase() === hostHeader ? false : 403;
  } catch {
    return 403;
  }
}

/**
 * @param {import('./types/host-contract.d.ts').HostContext} ctx
 * @param {import('./types/host-contract.d.ts').AlertConfig} [config]
 */
export function apply(ctx, config = {}) {
  const lease = acquireSharedController();
  registerRoutes(ctx, lease.controller);
  registerAttentionAlerts(ctx, lease.controller, config);

  ctx.effect(() => {
    lease.controller.start();
    return lease.release;
  }, "lmechrevo: shared controller lifecycle");
}

/**
 * Blink the keyboard when a session needs a human: a pending question, an
 * approval request, or a finished turn (including failures). Subagent sessions
 * are ignored, following the whale pet's rule, because they cannot ask.
 * @param {import('./types/host-contract.d.ts').AttentionContext} ctx
 * @param {import('./types/host-contract.d.ts').AttentionController} controller
 * @param {import('./types/host-contract.d.ts').AlertConfig} [config]
 */
export function registerAttentionAlerts(ctx, controller, config = {}) {
  const settings = {
    enabled: config.alerts !== false,
    cycles: Number.isInteger(config.flashCycles) ? Number(config.flashCycles) : 5,
    onMs: Number.isFinite(config.flashOnMs) ? Number(config.flashOnMs) : 280,
    offMs: Number.isFinite(config.flashOffMs) ? Number(config.flashOffMs) : 240,
    minIntervalMs: Number.isFinite(config.flashMinIntervalMs) ? Number(config.flashMinIntervalMs) : 2500,
  };
  if (!settings.enabled) return;
  const subagents = subagentTracker();
  let lastAt = 0;

  const track = (/** @type {import('./lib/types.js').SubagentInfo | undefined} */ info) => subagents.remember(info);
  for (const name of ["subagent/start", "subagent/end"]) {
    try {
      ctx.effect(() => ctx.on(name, track), `lmechrevo: ${name}`);
    } catch {}
  }

  ctx.effect(() => ctx.on("session/event", (/** @type {import('./types/host-contract.d.ts').SessionLike | undefined} */ session, /** @type {unknown} */ event) => {
    try {
      const sessionId = String(session?.id ?? "");
      if (sessionId !== "" && subagents.has(sessionId)) return;
      const attention = attentionOf(event);
      if (attention === null) return;
      const now = Date.now();
      if (now - lastAt < settings.minIntervalMs) return;
      lastAt = now;
      controller.noteAttention(attention, sessionId);
      controller.flashKeyboard({ cycles: settings.cycles, onMs: settings.onMs, offMs: settings.offMs })
        .catch(() => {});
    } catch {}
  }), "lmechrevo: attention alerts");
}

/**
 * Register the HTTP surface for one controller. Split out from `apply` so the
 * route contract can be tested without opening a broker connection.
 * @param {import('./types/host-contract.d.ts').RouteContext} ctx
 * @param {import('./types/host-contract.d.ts').RouteController} controller
 */
export function registerRoutes(ctx, controller) {
  /**
   * @param {import('./types/host-contract.d.ts').PluginRequest} req
   * @param {import('./types/host-contract.d.ts').PluginResponse} res
   */
  const fence = (req, res) => {
    const code = requestRejection(req);
    if (code === false) return false;
    sendJson(res, code, { ok: false, code: "forbidden" });
    return true;
  };

  /**
   * @param {string} path
   * @param {string} label
   * @param {import('./types/host-contract.d.ts').RouteHandler} handler
   */
  const route = (path, label, handler) => ctx.effect(
    () => ctx.webServer.register({ kind: "exact", path, auth: "anonymous", handler }),
    label,
  );

  route("/lmechrevo/status", "lmechrevo: status route", async (req, res) => {
    if (fence(req, res)) return;
    if (req.method !== "GET") {
      sendJson(res, 405, { ok: false, code: "method_not_allowed" });
      return;
    }
    sendJson(res, 200, controller.snapshot());
  });

  route("/lmechrevo/mode", "lmechrevo: mode route", async (req, res) => {
    if (fence(req, res)) return;
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, code: "method_not_allowed" });
      return;
    }
    try {
      const body = await readJsonBody(req);
      if (!MODE_IDS.includes(body?.mode)) {
        sendJson(res, 400, { ...controller.snapshot(), ok: false, code: "invalid_mode" });
        return;
      }
      const result = await controller.setMode(body.mode);
      sendJson(res, result.ok || result.code === "unconfirmed" ? 200 : result.code === "busy" ? 409 : 400, result);
    } catch (error) {
      sendJson(res, 400, { ok: false, code: "bad_request", error: String(/** @type {{message?: unknown}} */ (error)?.message ?? error) });
    }
  });

  route("/lmechrevo/lighting", "lmechrevo: keyboard lighting route", async (req, res) => {
    if (fence(req, res)) return;
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, code: "method_not_allowed" });
      return;
    }
    try {
      const body = await readJsonBody(req);
      if (typeof body?.enabled !== "boolean") {
        sendJson(res, 400, { ...controller.snapshot(), ok: false, code: "invalid_brightness" });
        return;
      }
      const result = await controller.setKeyboardBrightness(body.enabled);
      sendJson(res, result.ok || result.code === "unconfirmed" ? 200 : result.code === "busy" ? 409 : 400, result);
    } catch (error) {
      sendJson(res, 400, { ok: false, code: "bad_request", error: String(/** @type {{message?: unknown}} */ (error)?.message ?? error) });
    }
  });
}
