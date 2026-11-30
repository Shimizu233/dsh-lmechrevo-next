import test from "node:test";
import assert from "node:assert/strict";
import { keyboardBrightness, keyboardBrightnessPayload, keyboardView } from "../lib/keyboard-lighting.js";

test("keyboard snapshot exposes support and brightness", () => {
  const view = keyboardView({ type: "SingleZone", solution: "EC", SingleZonePowerSupport: true, brightNess: "4", ACBrightness: "0" });
  assert.equal(view.supported, true);
  assert.equal(view.brightness, 4);
  assert.equal(view.maximum, 4);
  assert.equal(keyboardBrightness({ brightNess: "0" }), 0);
});

test("brightness payload is always Rainbow with the vendor palette", () => {
  /** @type {import('../lib/types.js').KeyboardBrightnessLevel[]} */
  const levels = [0, 4];
  for (const level of levels) {
    const payload = keyboardBrightnessPayload(level);
    assert.equal(payload.function, "SetLightingLevel");
    assert.equal(payload.effect, "Rainbow");
    assert.equal(payload.light, String(level));
    assert.equal(payload.color.isCircular, true);
    assert.equal(payload.color.ColorBlocks, 7);
    assert.equal(payload.color.ColorBuffer.length, 7);
    assert.deepEqual(payload.color.ColorBuffer.map((item) => item.ID), [0, 1, 2, 3, 4, 5, 6]);
  }
});

test("intermediate brightness is rejected", () => {
  for (const level of [-1, 1, 2, 3, 5, 100, null, "4"]) {
    assert.throws(() => keyboardBrightnessPayload(level), { code: "invalid_brightness" });
  }
});
