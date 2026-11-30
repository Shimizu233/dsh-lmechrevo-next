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

function sendJson(res, status, body) {
  res.writeHead(status, JSON_HEADERS);
  res.end(JSON.stringify(body));
}

function readJsonBody(req, limit = 8192) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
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

/** `host:port` → hostname, tolerating bracketed IPv6 and a missing port. */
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
 */
export function registerAttentionAlerts(ctx, controller, config = {}) {
  const settings = {
    enabled: config.alerts !== false,
    cycles: Number.isInteger(config.flashCycles) ? config.flashCycles : 5,
    onMs: Number.isFinite(config.flashOnMs) ? config.flashOnMs : 280,
    offMs: Number.isFinite(config.flashOffMs) ? config.flashOffMs : 240,
    minIntervalMs: Number.isFinite(config.flashMinIntervalMs) ? config.flashMinIntervalMs : 2500,
  };
  if (!settings.enabled) return;
  const subagents = subagentTracker();
  let lastAt = 0;

  const track = (info) => subagents.remember(info);
  for (const name of ["subagent/start", "subagent/end"]) {
    try {
      ctx.effect(() => ctx.on(name, track), `lmechrevo: ${name}`);
    } catch {}
  }

  ctx.effect(() => ctx.on("session/event", (session, event) => {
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
 */
export function registerRoutes(ctx, controller) {
  const fence = (req, res) => {
    const code = requestRejection(req);
    if (code === false) return false;
    sendJson(res, code, { ok: false, code: "forbidden" });
    return true;
  };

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
      sendJson(res, 400, { ok: false, code: "bad_request", error: String(error?.message ?? error) });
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
      sendJson(res, 400, { ok: false, code: "bad_request", error: String(error?.message ?? error) });
    }
  });
}