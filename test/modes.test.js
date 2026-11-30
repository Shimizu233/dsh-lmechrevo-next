import test from "node:test";
import assert from "node:assert/strict";
import {
  assertMode,
  isTargetStatus,
  mainPayloads,
  operatingModeForTarget,
  silentFromStatus,
  statusView,
  subModePayload,
} from "../lib/modes.js";

test("mode mapping covers office, balanced, and both turbo submodes", () => {
  assert.equal(statusView({ OperatingMode: "0" }).mode, "office");
  assert.equal(statusView({ OperatingMode: "1" }).mode, "balanced");
  assert.equal(statusView({ OperatingMode: "2", Silent: "1" }).mode, "turbo_silent");
  assert.equal(statusView({ OperatingMode: "2", Silent: "0" }).mode, "turbo_extreme");
  assert.equal(statusView({ OperatingMode: "2", SilentPerformanceModeSwitch: "0" }).mode, "turbo_silent");
  assert.equal(statusView({ OperatingMode: "2", SilentPerformanceModeSwitch: "1" }).mode, "turbo_extreme");
  assert.equal(statusView({ OperatingMode: "3" }).mode, "custom");
});

test("main payloads use numeric profile zero and never custom mode", () => {
  assert.deepEqual(mainPayloads("office"), [
    { topic: "Fan/Control", payload: { Action: "OPERATING_OFFICE_MODE", ProfileIndex: 0 } },
    { topic: "LCHWOC/Control", payload: { IsNormalRun: 0 } },
  ]);
  assert.deepEqual(mainPayloads("balanced"), [
    { topic: "Fan/Control", payload: { Action: "OPERATING_GAMING_MODE", ProfileIndex: 0 } },
    { topic: "LCHWOC/Control", payload: { IsNormalRun: 1 } },
  ]);
  /** @type {import('../lib/types.js').ModeId[]} */
  const targets = ["turbo_silent", "turbo_extreme"];
  for (const target of targets) {
    assert.deepEqual(mainPayloads(target), [
      { topic: "Fan/Control", payload: { Action: "OPERATING_TURBO_MODE", ProfileIndex: 0 } },
      { topic: "LCHWOC/Control", payload: { IsNormalRun: 2 } },
    ]);
    assert.equal(operatingModeForTarget(target), 2);
  }
});

test("turbo submode commands are explicit and overclock fields are absent", () => {
  assert.deepEqual(subModePayload("turbo_silent"), {
    topic: "Fan/Control",
    payload: { Action: "SET_CPU_CORE_OFFSET_SILENT", SILENT: 1 },
  });
  assert.deepEqual(subModePayload("turbo_extreme"), {
    topic: "Fan/Control",
    payload: { Action: "SET_CPU_CORE_OFFSET_EXTREME", EXTREME: 1 },
  });
  assert.equal(subModePayload("office"), null);
  assert.equal(subModePayload("balanced"), null);
});

test("custom and arbitrary mode input is rejected", () => {
  for (const value of ["custom", "OPERATING_CUSTOM_MODE", 3, null, undefined, ""]) {
    assert.throws(() => assertMode(value), { code: "invalid_mode" });
    assert.throws(() => isTargetStatus({}, value), { code: "invalid_mode" });
  }
});

test("missing submode evidence stays unknown", () => {
  assert.equal(silentFromStatus({ OperatingMode: "2" }), null);
  assert.equal(statusView({ OperatingMode: "2" }).mode, "turbo_unknown");
});
