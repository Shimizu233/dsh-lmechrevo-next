import mqtt from "mqtt";
import {
  assertMode,
  asInteger,
  isTargetStatus,
  mainPayloads,
  operatingModeForTarget,
  statusView,
  subModePayload,
  MODES,
} from "./modes.js";
import {
  keyboardBrightness,
  keyboardBrightnessPayload,
  keyboardView,
  KEYBOARD_BRIGHTNESS_MAX,
  KEYBOARD_BRIGHTNESS_OFF,
} from "./keyboard-lighting.js";

/**
 * The vendor broker does not accept arbitrary client ids: it pre-registers a
 * fixed family (`<base>_<n>`, `<base>_User_<n>`, `<base>_Pwd…<n>`) and rejects
 * anything else. These values are that published scheme's slot 0, not a user
 * credential — slot 4/5 belong to the official console and the community
 * control panel, so this plugin stays on 0 to avoid displacing them.
 */
const VENDOR_CLIENT_BASE = "PluginClient";
const VENDOR_CLIENT_SLOT = 0;

/**
 * @typedef {Object} ControllerDefaults
 * @property {string} host
 * @property {number} port
 * @property {string} clientId
 * @property {string} username
 * @property {string} password
 * @property {number} statusTimeoutMs
 * @property {number} firstQueryMs
 * @property {number} queryIntervalMs
 * @property {number} publishTimeoutMs
 * @property {number} reconnectPeriodMs
 * @property {number} statusRefreshMs
 * @property {number} repairThrottleMs
 */

/** @type {Readonly<ControllerDefaults>} */
const DEFAULTS = Object.freeze({
  host: "127.0.0.1",
  port: 13688,
  clientId: `${VENDOR_CLIENT_BASE}_${VENDOR_CLIENT_SLOT}`,
  username: `${VENDOR_CLIENT_BASE}_User_${VENDOR_CLIENT_SLOT}`,
  password: `${VENDOR_CLIENT_BASE}_Pwd888881772688_${VENDOR_CLIENT_SLOT}`,
  statusTimeoutMs: 3500,
  firstQueryMs: 180,
  queryIntervalMs: 700,
  publishTimeoutMs: 5000,
  reconnectPeriodMs: 5000,
  statusRefreshMs: 15000,
  repairThrottleMs: 2000,
});

/**
 * @param {string} message
 * @param {string} code
 */
function errorWithCode(message, code) {
  const error = new Error(message);
  /** @type {import('./types.js').PluginError} */ (error).code = code;
  return error;
}

/** One serialized writer for the vendor GCU broker. No direct EC/WMI/NVAPI calls. */
export class GcuController {
  /**
   * @param {Partial<typeof DEFAULTS> & { client?: import('./types.js').GcuClient }} [options]
   */
  constructor(options = {}) {
    this.options = { ...DEFAULTS, ...options };
    /** @type {import('./types.js').GcuClient | null} */
    this.client = options.client ?? null;
    this.connected = false;
    this.started = false;
    this.stopped = false;
    this.busy = false;
    this.pending = null;
    /** @type {import('./types.js').UnknownRecord} */
    this.raw = {};
    /** @type {import('./types.js').UnknownRecord} */
    this.keyboardRaw = {};
    /** @type {number | null} */
    this.lastStatusAt = null;
    /** @type {number | null} */
    this.lastKeyboardAt = null;
    /** @type {string | null} */
    this.lastError = null;
    this.lastCode = "starting";
    this.reconnects = 0;
    /** @type {Set<import('./gcu-waiter.js').StatusWaiter>} */
    this.waiters = new Set();
    /** @type {ReturnType<typeof setInterval> | null} */
    this.refreshTimer = null;
    this.lastRepairAt = 0;
    /** @type {import('./types.js').StatusAnomaly | null} */
    this.lastAnomaly = null;
    this.flashing = false;
    /** @type {number | null} */
    this.lastFlashAt = null;
    this.flashCount = 0;
    /** @type {import('./types.js').AttentionRecord | null} */
    this.lastAttention = null;
  }

  snapshot() {
    return {
      ok: true,
      connected: this.connected,
      busy: this.busy,
      pending: this.pending,
      ...statusView(this.raw),
      lastStatusAt: this.lastStatusAt,
      lastKeyboardAt: this.lastKeyboardAt,
      keyboard: keyboardView(this.keyboardRaw),
      lastError: this.lastError,
      lastCode: this.lastCode,
      clientId: this.options.clientId,
      reconnects: this.reconnects,
      lastAnomaly: this.lastAnomaly,
      flashing: this.flashing,
      lastFlashAt: this.lastFlashAt,
      flashCount: this.flashCount,
      lastAttention: this.lastAttention,
    };
  }

  start() {
    if (this.started || this.stopped) return;
    this.started = true;
    try {
      if (!this.client) {
        this.client = /** @type {import('./types.js').GcuClient} */ (/** @type {unknown} */ (mqtt.connect({
          host: this.options.host,
          port: this.options.port,
          clientId: this.options.clientId,
          username: this.options.username,
          password: this.options.password,
          protocolVersion: 4,
          clean: true,
          keepalive: 15,
          connectTimeout: 5000,
          reconnectPeriod: this.options.reconnectPeriodMs,
          resubscribe: true,
        })));
      }
      const client = /** @type {import('./types.js').GcuClient} */ (this.client);
      client.on("connect", () => this.onConnect());
      client.on("message", (/** @type {string} */ topic, /** @type {Buffer} */ payload) => this.onMessage(topic, payload));
      client.on("reconnect", () => {
        if (this.stopped) return;
        this.connected = false;
        this.lastCode = "reconnecting";
      });
      client.on("offline", () => {
        this.connected = false;
        if (!this.stopped) this.lastCode = "offline";
      });
      client.on("error", (/** @type {unknown} */ error) => {
        this.lastError = String(/** @type {{message?: unknown}} */ (error)?.message ?? error);
        if (!this.stopped) this.lastCode = "reconnecting";
      });
      client.on("close", () => {
        this.connected = false;
        if (!this.stopped) this.lastCode = "reconnecting";
        this.rejectWaiters(errorWithCode("MQTT connection closed; reconnecting", "offline"));
      });
    } catch (/** @type {unknown} */ error) {
      this.lastError = String(/** @type {{message?: unknown}} */ (error)?.message ?? error);
      this.lastCode = "mqtt_error";
    }
  }

  onConnect() {
    if (this.stopped) return;
    const wasConnected = this.connected;
    this.connected = true;
    this.lastError = null;
    this.lastCode = "connected";
    if (!wasConnected && this.started) this.reconnects += 1;
    try {
      this.client?.subscribe(["Fan/Status", "Keyboard/Status"], { qos: 2 }, (/** @type {Error | null | undefined} */ error) => {
        if (error) {
          this.lastError = String(error?.message ?? error);
          this.lastCode = "subscribe_failed";
          return;
        }
        this.publish("Fan/Control", { Action: "GETSTATUS" }).catch(() => {});
        this.publish("Keyboard/Ctrl", { Action: "GETSTATUS" }).catch(() => {});
        this.startStatusRefresh();
      });
    } catch (/** @type {unknown} */ error) {
      this.connected = false;
      this.lastError = String(/** @type {{message?: unknown}} */ (error)?.message ?? error);
      this.lastCode = "reconnecting";
    }
  }

  /**
   * A full frame is the only source of truth, but the broker can deliver an
   * incomplete one (a racing duplicate client, a partial publish). Keeping the
   * last known values and asking again heals the display instead of blanking it.
   */
  startStatusRefresh() {
    if (this.refreshTimer !== null || this.stopped) return;
    const period = this.options.statusRefreshMs;
    if (!Number.isFinite(period) || period <= 0) return;
    this.refreshTimer = setInterval(() => {
      if (!this.connected || this.stopped) return;
      this.publish("Fan/Control", { Action: "GETSTATUS" }).catch(() => {});
      this.publish("Keyboard/Ctrl", { Action: "GETSTATUS" }).catch(() => {});
    }, period);
    this.refreshTimer.unref?.();
  }

  stopStatusRefresh() {
    if (this.refreshTimer === null) return;
    clearInterval(this.refreshTimer);
    this.refreshTimer = null;
  }

  /** Ask for a complete frame, at most once per throttle window. */
  requestRepair() {
    const now = Date.now();
    if (now - this.lastRepairAt < this.options.repairThrottleMs) return;
    this.lastRepairAt = now;
    this.publish("Fan/Control", { Action: "GETSTATUS" }).catch(() => {});
  }

  /**
   * @param {string} topic
   * @param {Buffer} payload
   */
  onMessage(topic, payload) {
    if (topic !== "Fan/Status" && topic !== "Keyboard/Status") return;
    /** @type {import('./types.js').UnknownRecord} */
    let data;
    try {
      data = /** @type {import('./types.js').UnknownRecord} */ (JSON.parse(Buffer.from(payload).toString("utf8")));
    } catch {
      return;
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    const now = Date.now();
    if (topic === "Fan/Status") {
      const known = asInteger(this.raw.OperatingMode) !== null;
      // A frame that omits the mode — or carries it as null/empty during a
      // transition — cannot disprove the last one: merge it and repair.
      const complete = asInteger(data.OperatingMode) !== null;
      if (known && !complete) {
        const merged = { ...this.raw, ...data };
        // A null/absent mode in the newer frame must not overwrite a known one.
        if (asInteger(merged.OperatingMode) === null) merged.OperatingMode = this.raw?.OperatingMode;
        this.raw = merged;
      } else {
        this.raw = data;
      }
      this.lastStatusAt = now;
      if (!complete) {
        // Keep the evidence, so a future occurrence can be diagnosed from the
        // snapshot instead of being reconstructed after the fact.
        this.lastAnomaly = {
          at: now,
          hasOperatingMode: "OperatingMode" in data,
          operatingModeValue: data.OperatingMode ?? null,
          keyCount: Object.keys(data).length,
          keptPreviousMode: known,
        };
        this.requestRepair();
      }
    } else {
      this.keyboardRaw = { ...this.keyboardRaw, ...data };
      this.lastKeyboardAt = now;
    }
    for (const waiter of [...this.waiters]) {
      if (waiter.topic !== topic) continue;
      try {
        if (waiter.predicate(data)) waiter.resolve?.(data);
      } catch (error) {
        waiter.reject?.(error);
      }
    }
  }

  /**
   * @param {string} topic
   * @param {Record<string, unknown>} payload
   */
  async publish(topic, payload) {
    if (!this.connected || !this.client) throw errorWithCode("GCU is not connected", "offline");
    await new Promise((/** @type {(value?: unknown) => void} */ resolve, reject) => {
      let settled = false;
      /** @param {Error | null | undefined} error */
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        error ? reject(error) : resolve();
      };
      const timer = setTimeout(() => finish(errorWithCode("MQTT publish timed out", "publish_timeout")), this.options.publishTimeoutMs);
      try {
        this.client?.publish(topic, JSON.stringify(payload), { qos: 2, retain: false }, finish);
      } catch (error) {
        finish(/** @type {Error} */ (error));
      }
    });
  }

  /**
   * @param {(data: import('./types.js').UnknownRecord) => boolean} predicate
   * @param {number} [timeoutMs]
   * @param {string} [topic]
   */
  async waitForStatus(predicate, timeoutMs = this.options.statusTimeoutMs, topic = "Fan/Status") {
    return new Promise((/** @type {(value: import('./types.js').UnknownRecord) => void} */ resolve, reject) => {
      const controlTopic = topic === "Keyboard/Status" ? "Keyboard/Ctrl" : "Fan/Control";
      /** @type {import('./gcu-waiter.js').StatusWaiter} */
      const waiter = { predicate, topic };
      const cleanup = () => {
        clearTimeout(waiter.timeout);
        clearTimeout(waiter.firstQuery);
        clearInterval(waiter.queryInterval);
        this.waiters.delete(waiter);
      };
      waiter.resolve = (data) => {
        cleanup();
        resolve(data);
      };
      waiter.reject = (error) => {
        cleanup();
        reject(error);
      };
      waiter.timeout = setTimeout(() => waiter.reject?.(errorWithCode("Target status was not confirmed", "unconfirmed")), timeoutMs);
      waiter.firstQuery = setTimeout(() => this.publish(controlTopic, { Action: "GETSTATUS" }).catch(() => {}), this.options.firstQueryMs);
      waiter.queryInterval = setInterval(() => this.publish(controlTopic, { Action: "GETSTATUS" }).catch(() => {}), this.options.queryIntervalMs);
      this.waiters.add(waiter);
    });
  }

  /** @param {Error} error */
  rejectWaiters(error) {
    for (const waiter of [...this.waiters]) waiter.reject?.(error);
  }

  async refreshAndWait() {
    const waiting = this.waitForStatus(() => true);
    await this.publish("Fan/Control", { Action: "GETSTATUS" });
    return waiting;
  }

  async refreshKeyboardAndWait() {
    const waiting = this.waitForStatus(() => true, this.options.statusTimeoutMs, "Keyboard/Status");
    await this.publish("Keyboard/Ctrl", { Action: "GETSTATUS" });
    return waiting;
  }

  /**
   * Blink the keyboard to draw attention, then restore the brightness it had.
   * Publishes the level frames directly (no readback wait), so a blink costs
   * milliseconds instead of the ~1 s a confirmed switch takes.
   */
  /**
   * @param {import('./types.js').FlashOptions} [options]
   * @returns {Promise<{ ok: boolean, code?: string, restored?: number | null }>}
   */
  async flashKeyboard(options = {}) {
    const cycles = Number.isInteger(options.cycles) ? Math.max(1, Math.min(30, /** @type {number} */ (options.cycles))) : 5;
    const onMs = Number.isFinite(options.onMs) ? Math.max(40, /** @type {number} */ (options.onMs)) : 280;
    const offMs = Number.isFinite(options.offMs) ? Math.max(40, /** @type {number} */ (options.offMs)) : 240;
    if (!this.connected) return { ok: false, code: "offline" };
    if (this.busy || this.flashing) return { ok: false, code: "busy" };
    this.flashing = true;
    const original = keyboardBrightness(this.keyboardRaw);
    try {
      for (let index = 0; index < cycles; index += 1) {
        await this.publish("Keyboard/Ctrl", keyboardBrightnessPayload(KEYBOARD_BRIGHTNESS_MAX));
        await new Promise((resolve) => setTimeout(resolve, onMs));
        await this.publish("Keyboard/Ctrl", keyboardBrightnessPayload(KEYBOARD_BRIGHTNESS_OFF));
        await new Promise((resolve) => setTimeout(resolve, offMs));
      }
      return { ok: true, code: "flashed", restored: original };
    } catch (/** @type {unknown} */ error) {
      this.lastError = String(/** @type {{message?: unknown}} */ (error)?.message ?? error);
      return { ok: false, code: /** @type {{code?: string}} */ (error)?.code ?? "flash_failed" };
    } finally {
      // Always put the keyboard back, even after a publish failure midway.
      const restore = original === KEYBOARD_BRIGHTNESS_OFF ? KEYBOARD_BRIGHTNESS_OFF : KEYBOARD_BRIGHTNESS_MAX;
      try {
        await this.publish("Keyboard/Ctrl", keyboardBrightnessPayload(restore));
        this.keyboardRaw = { ...this.keyboardRaw, brightNess: String(restore), ACBrightness: String(restore) };
      } catch {}
      this.flashing = false;
      this.lastFlashAt = Date.now();
      this.flashCount += 1;
    }
  }

  /**
   * Record why a blink happened; the snapshot keeps it for diagnostics.
   * @param {import('./types.js').Attention | undefined} attention
   * @param {unknown} sessionId
   */
  noteAttention(attention, sessionId) {
    this.lastAttention = {
      at: Date.now(),
      kind: attention?.kind ?? "unknown",
      detail: attention?.detail ?? "",
      sessionId: String(sessionId ?? ""),
    };
  }

  /** @param {unknown} enabled */
  async setKeyboardBrightness(enabled) {
    if (typeof enabled !== "boolean") {
      const error = new Error("Keyboard lighting expects a boolean enabled value");
      /** @type {import('./types.js').PluginError} */ (error).code = "invalid_brightness";
      throw error;
    }
    if (this.busy || this.flashing) return { ...this.snapshot(), ok: false, code: "busy" };
    if (!this.connected) return { ...this.snapshot(), ok: false, code: "offline" };
    this.busy = true;
    this.pending = enabled ? "keyboard:on" : "keyboard:off";
    this.lastCode = "keyboard_switching";
    this.lastError = null;
    const target = enabled ? KEYBOARD_BRIGHTNESS_MAX : KEYBOARD_BRIGHTNESS_OFF;
    let result;
    try {
      await this.refreshKeyboardAndWait();
      if (keyboardBrightness(this.keyboardRaw) === target) {
        this.lastCode = "unchanged";
        result = { ...this.snapshot(), ok: true, code: "unchanged" };
      } else {
        await this.publish("Keyboard/Ctrl", keyboardBrightnessPayload(target));
        if (keyboardBrightness(this.keyboardRaw) !== target) {
          await this.waitForStatus((raw) => keyboardBrightness(raw) === target, this.options.statusTimeoutMs, "Keyboard/Status");
        }
        this.lastCode = "keyboard_switched";
        result = { ...this.snapshot(), ok: true, code: "keyboard_switched" };
      }
    } catch (/** @type {unknown} */ error) {
      const code = /** @type {{code?: string}} */ (error)?.code ?? "error";
      this.lastCode = code;
      this.lastError = String(/** @type {{message?: unknown}} */ (error)?.message ?? error);
      result = { ...this.snapshot(), ok: false, code };
    } finally {
      this.busy = false;
      this.pending = null;
      if (this.connected) this.publish("Keyboard/Ctrl", { Action: "GETSTATUS" }).catch(() => {});
    }
    return { ...result, busy: false, pending: null };
  }

  /** @param {import('./types.js').ModeId} target */
  async setMode(target) {
    assertMode(target);
    if (this.busy || this.flashing) return { ...this.snapshot(), ok: false, code: "busy" };
    if (!this.connected) return { ...this.snapshot(), ok: false, code: "offline" };
    this.busy = true;
    this.pending = target;
    this.lastCode = "switching";
    this.lastError = null;
    let result;
    try {
      await this.refreshAndWait();
      if (isTargetStatus(this.raw, target)) {
        this.lastCode = "unchanged";
        result = { ...this.snapshot(), ok: true, code: "unchanged" };
      } else {
        const mainOperatingMode = operatingModeForTarget(target);
        if (asInteger(this.raw.OperatingMode) !== mainOperatingMode) {
          for (const item of mainPayloads(target)) await this.publish(item.topic, item.payload);
          await this.waitForStatus((raw) => asInteger(raw.OperatingMode) === mainOperatingMode);
        }

        if (!isTargetStatus(this.raw, target)) {
          const sub = subModePayload(target);
          if (sub) await this.publish(sub.topic, sub.payload);
        }
        if (!isTargetStatus(this.raw, target)) {
          await this.waitForStatus((raw) => isTargetStatus(raw, target));
        }
        this.lastCode = "switched";
        result = { ...this.snapshot(), ok: true, code: "switched" };
      }
    } catch (/** @type {unknown} */ error) {
      const code = /** @type {{code?: string}} */ (error)?.code ?? "error";
      this.lastCode = code;
      this.lastError = String(/** @type {{message?: unknown}} */ (error)?.message ?? error);
      result = { ...this.snapshot(), ok: false, code };
    } finally {
      this.busy = false;
      this.pending = null;
      if (this.connected) this.publish("Fan/Control", { Action: "GETSTATUS" }).catch(() => {});
    }
    return { ...result, busy: false, pending: null };
  }

  stop() {
    this.stopped = true;
    this.connected = false;
    this.stopStatusRefresh();
    // A blink interrupted by teardown would leave the keyboard dark: put it
    // back before the socket closes, best effort, without waiting.
    if (this.flashing) {
      try {
        this.client?.publish(
          "Keyboard/Ctrl",
          JSON.stringify(keyboardBrightnessPayload(KEYBOARD_BRIGHTNESS_MAX)),
          { qos: 2, retain: false },
          () => {},
        );
      } catch {}
    }
    this.rejectWaiters(errorWithCode("Controller stopped", "stopped"));
    try {
      this.client?.end(true);
    } catch {}
  }
}

export { DEFAULTS as GCU_DEFAULTS, MODES };
