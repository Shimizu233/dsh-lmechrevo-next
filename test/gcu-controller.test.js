import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { GcuController } from "../lib/gcu-controller.js";

/**
 * @typedef {Object} FakeClientOptions
 * @property {import('../lib/types.js').UnknownRecord} [keyboardStatus]
 * @property {boolean} [acceptCommands]
 * @property {number} [commandDelay]
 * @property {number} [statusTimeoutMs]
 */

/** @typedef {{ topic: string, payload: any }} PublishedFrame */

class FakeClient extends EventEmitter {
  /**
   * @param {import('../lib/types.js').UnknownRecord} status
   * @param {FakeClientOptions} [options]
   */
  constructor(status, options = {}) {
    super();
    this.status = { ...status };
    this.options = options;
    this.keyboardStatus = options.keyboardStatus ?? {
      type: "SingleZone",
      solution: "EC",
      SingleZonePowerSupport: true,
      powerStatus: "On",
      brightNess: "0",
      ACBrightness: "0",
    };
    /** @type {PublishedFrame[]} */
    this.published = [];
  }

  connect() {
    this.emit("connect");
  }

  /**
   * @param {string | string[]} topic
   * @param {{ qos: 2 }} options
   * @param {(error?: Error | null) => void} callback
   */
  subscribe(topic, options, callback) {
    callback(null);
  }

  /**
   * @param {string} topic
   * @param {string} text
   * @param {{ qos: 2, retain: false }} options
   * @param {(error?: Error | null) => void} callback
   */
  publish(topic, text, options, callback) {
    const payload = JSON.parse(text);
    this.published.push({ topic, payload });
    callback(null);
    const delay = this.options.commandDelay ?? 0;
    setTimeout(() => this.respond(payload, topic), delay);
  }

  /** @param {any} payload @param {string} topic */
  respond(payload, topic) {
    const action = payload.Action;
    if (action === "GETSTATUS") {
      if (topic === "Keyboard/Ctrl") this.emitKeyboardStatus();
      else this.emitStatus();
      return;
    }
    if (topic === "Keyboard/Ctrl" && payload.function === "SetLightingLevel") {
      if (this.options.acceptCommands === false) return;
      this.keyboardStatus = { ...this.keyboardStatus, brightNess: payload.light, ACBrightness: payload.light };
      this.emitKeyboardStatus();
      return;
    }
    if (this.options.acceptCommands === false) return;
    if (action === "OPERATING_OFFICE_MODE") this.status = { ...this.status, OperatingMode: "0" };
    if (action === "OPERATING_GAMING_MODE") this.status = { ...this.status, OperatingMode: "1" };
    if (action === "OPERATING_TURBO_MODE") this.status = { ...this.status, OperatingMode: "2", Silent: "0" };
    if (action === "SET_CPU_CORE_OFFSET_SILENT") this.status = { ...this.status, OperatingMode: "2", Silent: "1" };
    if (action === "SET_CPU_CORE_OFFSET_EXTREME") this.status = { ...this.status, OperatingMode: "2", Silent: "0" };
    if (action?.startsWith("OPERATING_") || action?.startsWith("SET_CPU_CORE_OFFSET_")) this.emitStatus();
  }

  emitStatus() {
    this.emit("message", "Fan/Status", Buffer.from(JSON.stringify(this.status)));
  }

  emitKeyboardStatus() {
    this.emit("message", "Keyboard/Status", Buffer.from(JSON.stringify(this.keyboardStatus)));
  }

  end() {}
}

/**
 * @param {import('../lib/types.js').UnknownRecord} [status]
 * @param {FakeClientOptions} [options]
 */
function fixture(status = { OperatingMode: "1" }, options = {}) {
  const client = new FakeClient(status, options);
  const controller = new GcuController({
    client,
    statusTimeoutMs: options.statusTimeoutMs ?? 80,
    firstQueryMs: 2,
    queryIntervalMs: 8,
    publishTimeoutMs: 30,
  });
  controller.start();
  client.connect();
  return { client, controller };
}

/** @param {FakeClient} client */
const actions = (client) => client.published.map((item) => item.payload.Action).filter(Boolean);

test("balanced to silent turbo sends main pair followed by one silent command", async () => {
  const { client, controller } = fixture();
  const result = await controller.setMode("turbo_silent");
  assert.equal(result.ok, true);
  assert.equal(result.mode, "turbo_silent");
  assert.equal(result.busy, false);
  const sent = actions(client);
  assert.equal(sent.filter((action) => action === "OPERATING_TURBO_MODE").length, 1);
  assert.equal(sent.filter((action) => action === "SET_CPU_CORE_OFFSET_SILENT").length, 1);
  assert.ok(sent.indexOf("OPERATING_TURBO_MODE") < sent.indexOf("SET_CPU_CORE_OFFSET_SILENT"));
  assert.equal(sent.includes("OPERATING_CUSTOM_MODE"), false);
  assert.equal(sent.includes("SET_OPERATING_MODE_DETAIL"), false);
  assert.equal(client.published.some((item) => item.topic === "LCHWOC/Control" && item.payload.IsNormalRun === 2), true);
  controller.stop();
});

test("extreme to silent turbo skips main mode and only changes submode", async () => {
  const { client, controller } = fixture({ OperatingMode: "2", Silent: "0" });
  const result = await controller.setMode("turbo_silent");
  assert.equal(result.ok, true);
  const sent = actions(client);
  assert.equal(sent.includes("OPERATING_TURBO_MODE"), false);
  assert.equal(sent.filter((action) => action === "SET_CPU_CORE_OFFSET_SILENT").length, 1);
  controller.stop();
});

test("current target returns unchanged without a mode write", async () => {
  const { client, controller } = fixture({ OperatingMode: "2", Silent: "1" });
  const result = await controller.setMode("turbo_silent");
  assert.equal(result.code, "unchanged");
  assert.equal(actions(client).includes("OPERATING_TURBO_MODE"), false);
  assert.equal(actions(client).includes("SET_CPU_CORE_OFFSET_SILENT"), false);
  controller.stop();
});

test("unconfirmed timeout never repeats a mode write", async () => {
  const { client, controller } = fixture({ OperatingMode: "1" }, { acceptCommands: false, statusTimeoutMs: 35 });
  const result = await controller.setMode("turbo_silent");
  assert.equal(result.ok, false);
  assert.equal(result.code, "unconfirmed");
  assert.equal(actions(client).filter((action) => action === "OPERATING_TURBO_MODE").length, 1);
  assert.equal(actions(client).includes("SET_CPU_CORE_OFFSET_SILENT"), false);
  controller.stop();
});

test("the same client recovers after a disconnect without duplicate listeners", async () => {
  const { client, controller } = fixture({ OperatingMode: "2", Silent: "1" });
  assert.equal(controller.snapshot().connected, true);
  const listenersBefore = client.listenerCount("message");
  client.emit("error", new Error("read ECONNRESET"));
  client.emit("close");
  assert.equal(controller.snapshot().connected, false);
  assert.equal(controller.snapshot().lastCode, "reconnecting");
  client.emit("reconnect");
  client.connect();
  assert.equal(controller.snapshot().connected, true);
  assert.equal(controller.snapshot().lastCode, "connected");
  assert.equal(client.listenerCount("message"), listenersBefore);
  assert.ok(controller.snapshot().reconnects >= 2);
  controller.stop();
});

test("keyboard off to max sends one Rainbow SetLightingLevel frame", async () => {
  const { client, controller } = fixture({ OperatingMode: "2", Silent: "1" });
  const result = await controller.setKeyboardBrightness(true);
  assert.equal(result.ok, true);
  assert.equal(result.keyboard.brightness, 4);
  const frames = client.published.filter((item) => item.topic === "Keyboard/Ctrl" && item.payload.function === "SetLightingLevel");
  assert.equal(frames.length, 1);
  assert.equal(frames[0].payload.effect, "Rainbow");
  assert.equal(frames[0].payload.light, "4");
  assert.equal(frames[0].payload.color.ColorBlocks, 7);
  assert.equal(frames[0].payload.effect.includes("Single"), false);
  controller.stop();
});

test("keyboard max to off writes only brightness zero", async () => {
  const { client, controller } = fixture(
    { OperatingMode: "2", Silent: "1" },
    { keyboardStatus: { type: "SingleZone", solution: "EC", SingleZonePowerSupport: true, brightNess: "4", ACBrightness: "4" } },
  );
  const result = await controller.setKeyboardBrightness(false);
  assert.equal(result.ok, true);
  assert.equal(result.keyboard.brightness, 0);
  const frames = client.published.filter((item) => item.topic === "Keyboard/Ctrl" && item.payload.function === "SetLightingLevel");
  assert.equal(frames.length, 1);
  assert.equal(frames[0].payload.effect, "Rainbow");
  assert.equal(frames[0].payload.light, "0");
  controller.stop();
});

test("current keyboard target returns unchanged without a brightness write", async () => {
  const { client, controller } = fixture(
    { OperatingMode: "2", Silent: "1" },
    { keyboardStatus: { type: "SingleZone", solution: "EC", SingleZonePowerSupport: true, brightNess: "4", ACBrightness: "4" } },
  );
  const result = await controller.setKeyboardBrightness(true);
  assert.equal(result.code, "unchanged");
  assert.equal(client.published.some((item) => item.payload.function === "SetLightingLevel"), false);
  controller.stop();
});

test("unconfirmed keyboard brightness is never repeated", async () => {
  const { client, controller } = fixture({ OperatingMode: "1" }, { acceptCommands: false, statusTimeoutMs: 35 });
  const result = await controller.setKeyboardBrightness(true);
  assert.equal(result.ok, false);
  assert.equal(result.code, "unconfirmed");
  assert.equal(client.published.filter((item) => item.payload.function === "SetLightingLevel").length, 1);
  controller.stop();
});

test("an incomplete fan frame keeps the last known mode and asks for a repair", async () => {
  const { client, controller } = fixture({ OperatingMode: "1" });
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(controller.snapshot().mode, "balanced");
  const before = actions(client).filter((action) => action === "GETSTATUS").length;
  client.emit("message", "Fan/Status", Buffer.from(JSON.stringify({ Silent: "1" })));
  assert.equal(controller.snapshot().mode, "balanced");
  assert.equal(controller.snapshot().operatingMode, 1);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(actions(client).filter((action) => action === "GETSTATUS").length > before);
  const anomaly = controller.snapshot().lastAnomaly;
  assert.ok(anomaly);
  assert.equal(anomaly.hasOperatingMode, false);
  assert.equal(anomaly.keptPreviousMode, true);
  assert.equal(anomaly.keyCount, 1);
  controller.stop();
});

test("a null operating mode is treated as anomalous and does not blank the mode", async () => {
  const { client, controller } = fixture({ OperatingMode: "1" });
  await new Promise((resolve) => setTimeout(resolve, 15));
  client.emit("message", "Fan/Status", Buffer.from(JSON.stringify({ OperatingMode: null, Silent: "1" })));
  assert.equal(controller.snapshot().mode, "balanced");
  const anomaly = controller.snapshot().lastAnomaly;
  assert.ok(anomaly);
  assert.equal(anomaly.hasOperatingMode, true);
  assert.equal(anomaly.operatingModeValue, null);
  controller.stop();
});

test("a flash blinks the keyboard and restores the previous brightness", async () => {
  const { client, controller } = fixture(
    { OperatingMode: "1" },
    { keyboardStatus: { type: "SingleZone", solution: "EC", SingleZonePowerSupport: true, brightNess: "0", ACBrightness: "0" } },
  );
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(controller.snapshot().keyboard.brightness, 0);
  /** @type {string[]} */
  const levels = [];
  const originalPublish = client.publish.bind(client);
  client.publish = (topic, text, options, callback) => {
    const payload = JSON.parse(text);
    if (payload.function === "SetLightingLevel") levels.push(payload.light);
    return originalPublish(topic, text, options, callback);
  };
  const result = await controller.flashKeyboard({ cycles: 2, onMs: 40, offMs: 40 });
  assert.equal(result.ok, true);
  assert.deepEqual(levels, ["4", "0", "4", "0", "0"]);
  assert.equal(controller.snapshot().flashCount, 1);
  assert.equal(controller.snapshot().flashing, false);
  controller.stop();
});

test("a flash restores a previously lit keyboard instead of turning it off", async () => {
  const { client, controller } = fixture(
    { OperatingMode: "1" },
    { keyboardStatus: { type: "SingleZone", solution: "EC", SingleZonePowerSupport: true, brightNess: "4", ACBrightness: "4" } },
  );
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(controller.snapshot().keyboard.brightness, 4);
  /** @type {string[]} */
  const levels = [];
  const originalPublish = client.publish.bind(client);
  client.publish = (topic, text, options, callback) => {
    const payload = JSON.parse(text);
    if (payload.function === "SetLightingLevel") levels.push(payload.light);
    return originalPublish(topic, text, options, callback);
  };
  await controller.flashKeyboard({ cycles: 1, onMs: 40, offMs: 40 });
  assert.deepEqual(levels, ["4", "0", "4"]);
  controller.stop();
});

test("a flash records why it happened", async () => {
  const { controller } = fixture({ OperatingMode: "1" });
  controller.noteAttention({ kind: "question", detail: "ask_user_question" }, "session-1");
  const recorded = controller.snapshot().lastAttention;
  assert.ok(recorded);
  assert.equal(recorded.kind, "question");
  assert.equal(recorded.sessionId, "session-1");
  controller.stop();
});

test("a flash does not run while another write is in flight", async () => {
  const { controller } = fixture({ OperatingMode: "1" }, { commandDelay: 25 });
  const first = controller.setMode("turbo_silent");
  await new Promise((resolve) => setTimeout(resolve, 3));
  const flashed = await controller.flashKeyboard({ cycles: 1, onMs: 30, offMs: 30 });
  assert.equal(flashed.code, "busy");
  await first;
  controller.stop();
});

test("teardown during a flash restores full brightness before closing", async () => {
  const { client, controller } = fixture(
    { OperatingMode: "1" },
    { keyboardStatus: { type: "SingleZone", solution: "EC", SingleZonePowerSupport: true, brightNess: "4", ACBrightness: "4" } },
  );
  await new Promise((resolve) => setTimeout(resolve, 15));
  /** @type {string[]} */
  const levels = [];
  const originalPublish = client.publish.bind(client);
  client.publish = (topic, text, options, callback) => {
    const payload = JSON.parse(text);
    if (payload.function === "SetLightingLevel") levels.push(payload.light);
    return originalPublish(topic, text, options, callback);
  };
  const flashing = controller.flashKeyboard({ cycles: 3, onMs: 200, offMs: 200 });
  await new Promise((resolve) => setTimeout(resolve, 60));
  controller.stop();
  await flashing.catch(() => {});
  assert.equal(levels.at(-1), "4");
});

test("concurrent request is rejected instead of interleaving writes", async () => {
  const { client, controller } = fixture({ OperatingMode: "1" }, { commandDelay: 25 });
  const first = controller.setMode("turbo_silent");
  await new Promise((resolve) => setTimeout(resolve, 3));
  const second = await controller.setMode("office");
  assert.equal(second.code, "busy");
  assert.equal((await first).ok, true);
  assert.equal(actions(client).filter((action) => action === "OPERATING_TURBO_MODE").length, 1);
  assert.equal(actions(client).includes("OPERATING_OFFICE_MODE"), false);
  controller.stop();
});
