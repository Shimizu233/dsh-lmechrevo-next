import test from "node:test";
import assert from "node:assert/strict";
import { createFetch, loadBundle, mountClient } from "dsh-plugin-toolkit/testkit";

const SLOT = "conversation.session.header.utilities";
const CLIENT_FILE = "dist/client.js";

test("Chinese labels move the preset prefix with the reported mode", () => {
  const face = loadBundle(CLIENT_FILE);
  const t = (key: string) => key === "mode.preset" ? "预设" : key;
  const { MODES, modeButtonText } = face.__test;
  assert.deepEqual(MODES.map((item) => modeButtonText(t, item, item.id === "office")), ["预设W", "B", "J", "M"]);
  assert.deepEqual(MODES.map((item) => modeButtonText(t, item, item.id === "balanced")), ["W", "预设B", "J", "M"]);
  assert.deepEqual(MODES.map((item) => modeButtonText(t, item, item.id === "turbo_silent")), ["W", "B", "预设J", "M"]);
  assert.deepEqual(MODES.map((item) => modeButtonText(t, item, item.id === "turbo_extreme")), ["W", "B", "J", "预设M"]);
});

test("client mounts four persistent buttons and highlights reported silent turbo", async () => {
  const stub = createFetch({
    "/lmechrevo/status": { body: { ok: true, connected: true, busy: false, mode: "turbo_silent" } },
  });
  const panel = await mountClient({ file: CLIENT_FILE, slot: SLOT, fetch: stub });
  try {
    const buttons = panel.queryAll("button.lmr-button");
    assert.equal(buttons.length, 5);
    assert.deepEqual(buttons.map((button) => button.textContent), ["W", "B", "Preset J", "M", "L"]);
    panel.expectAria('[data-testid="lmechrevo-turbo_silent"]', { pressed: "true" });
    panel.expectAria('[data-testid="lmechrevo-turbo_extreme"]', { pressed: "false" });
    assert.equal(panel.must('[data-testid="lmechrevo-turbo_silent"]').getAttribute("data-active"), "true");
    assert.equal(panel.must('[data-testid="lmechrevo-turbo_extreme"]').getAttribute("data-active"), "false");
    assert.equal(panel.host.slot(SLOT).definition.id, "lmechrevo-modes");
    assert.equal(panel.host.slot(SLOT).definition.order, -1000);
  } finally {
    await panel.unmount();
  }
});

test("clicking office posts only office and updates the active highlight", async () => {
  let current = "turbo_silent";
  const stub = createFetch({
    "/lmechrevo/status": () => ({ body: { ok: true, connected: true, busy: false, mode: current } }),
    "/lmechrevo/mode": ({ requests }) => {
      const request = requests.at(-1);
      assert.ok(request);
      const body = JSON.parse(request.body);
      assert.equal(body.mode, "office");
      current = "office";
      return { body: { ok: true, code: "switched", connected: true, busy: false, mode: "office" } };
    },
  });
  const panel = await mountClient({ file: CLIENT_FILE, slot: SLOT, fetch: stub });
  try {
    await panel.click('[data-testid="lmechrevo-office"]');
    assert.equal(stub.calls("/lmechrevo/mode").length, 1);
    panel.expectAria('[data-testid="lmechrevo-office"]', { pressed: "true" });
    panel.expectAria('[data-testid="lmechrevo-turbo_silent"]', { pressed: "false" });
    assert.deepEqual(panel.queryAll("button.lmr-button").map((button) => button.textContent), ["Preset W", "B", "J", "M", "L"]);
  } finally {
    await panel.unmount();
  }
});

test("busy state is visible and blocks duplicate POST requests", async () => {
  const stub = createFetch({
    "/lmechrevo/status": { body: { ok: true, connected: true, busy: true, mode: "balanced" } },
    "/lmechrevo/mode": { body: { ok: true, connected: true, busy: false, mode: "office" } },
  });
  const panel = await mountClient({ file: CLIENT_FILE, slot: SLOT, fetch: stub });
  try {
    assert.equal(panel.must('[data-testid="lmechrevo-visible-state"]').textContent, "Switching");
    assert.equal(panel.queryAll("button.lmr-button").every((button) => button.disabled), true);
    await panel.click('[data-testid="lmechrevo-office"]');
    assert.equal(stub.calls("/lmechrevo/mode").length, 0);
  } finally {
    await panel.unmount();
  }
});

test("unconfirmed result is visible without claiming a new active mode", async () => {
  const stub = createFetch({
    "/lmechrevo/status": { body: { ok: true, connected: true, busy: false, mode: "balanced" } },
    "/lmechrevo/mode": { body: { ok: false, code: "unconfirmed", connected: true, busy: false, mode: "balanced" } },
  });
  const panel = await mountClient({ file: CLIENT_FILE, slot: SLOT, fetch: stub });
  try {
    await panel.click('[data-testid="lmechrevo-office"]');
    assert.equal(panel.must('[data-testid="lmechrevo-visible-state"]').textContent, "Unconfirmed");
    panel.expectAria('[data-testid="lmechrevo-balanced"]', { pressed: "true" });
    panel.expectAria('[data-testid="lmechrevo-office"]', { pressed: "false" });
    assert.equal(stub.calls("/lmechrevo/mode").length, 1);
  } finally {
    await panel.unmount();
  }
});

test("root header shows the same four buttons with no session", async () => {
  const stub = createFetch({
    "/lmechrevo/status": { body: { ok: true, connected: true, busy: false, mode: "balanced" } },
  });
  const panel = await mountClient({ file: CLIENT_FILE, slot: "conversation.header.leading", fetch: stub });
  try {
    assert.equal(panel.queryAll("button.lmr-button").length, 5);
    assert.equal(panel.must('[data-testid="lmechrevo-global-anchor"]').getAttribute("data-position"), "before-existing-controls");
    assert.match(panel.html(), /\.lmr-global-anchor\{position:absolute;top:10px;right:64px;/);
    assert.doesNotMatch(panel.html(), /lmr-conversation-header/);
    panel.expectAria('[data-testid="lmechrevo-balanced"]', { pressed: "true" });
  } finally {
    await panel.unmount();
  }
});

test("root header also covers a blank new-session draft", async () => {
  const stub = createFetch({
    "/lmechrevo/status": { body: { ok: true, connected: true, busy: false, mode: "turbo_silent" } },
  });
  const panel = await mountClient({
    file: CLIENT_FILE,
    slot: "conversation.header.leading",
    fetch: stub,
    props: { sessionId: "draft", useSessions: (selector) => selector({ byId: { draft: { blank: true, retainedBy: { mainView: 1 } } } }) },
  });
  try {
    assert.equal(panel.queryAll("button.lmr-button").length, 5);
  } finally {
    await panel.unmount();
  }
});

test("root header does not duplicate buttons for an active session", async () => {
  const stub = createFetch({
    "/lmechrevo/status": { body: { ok: true, connected: true, busy: false, mode: "balanced" } },
  });
  const panel = await mountClient({
    file: CLIENT_FILE,
    slot: "conversation.header.leading",
    fetch: stub,
    props: { sessionId: "active", useSessions: (selector) => selector({ byId: { active: { blank: false, retainedBy: { mainView: 1 } } } }) },
  });
  try {
    assert.equal(panel.queryAll("button.lmr-button").length, 0);
  } finally {
    await panel.unmount();
  }
});

test("L toggles only keyboard brightness and keeps the performance highlight", async () => {
  let brightness = 0;
  const stub = createFetch({
    "/lmechrevo/status": () => ({ body: { ok: true, connected: true, busy: false, mode: "turbo_silent", keyboard: { supported: true, brightness, maximum: 4 } } }),
    "/lmechrevo/lighting": ({ requests }) => {
      const request = requests.at(-1);
      assert.ok(request);
      const body = JSON.parse(request.body);
      brightness = body.enabled ? 4 : 0;
      return { body: { ok: true, code: "keyboard_switched", connected: true, busy: false, mode: "turbo_silent", keyboard: { supported: true, brightness, maximum: 4 } } };
    },
  });
  const panel = await mountClient({ file: CLIENT_FILE, slot: SLOT, fetch: stub });
  try {
    panel.expectAria('[data-testid="lmechrevo-lighting"]', { pressed: "false" });
    await panel.click('[data-testid="lmechrevo-lighting"]');
    assert.equal(JSON.parse(stub.calls("/lmechrevo/lighting")[0].body).enabled, true);
    panel.expectAria('[data-testid="lmechrevo-lighting"]', { pressed: "true" });
    panel.expectAria('[data-testid="lmechrevo-turbo_silent"]', { pressed: "true" });
    await panel.click('[data-testid="lmechrevo-lighting"]');
    assert.equal(JSON.parse(stub.calls("/lmechrevo/lighting")[1].body).enabled, false);
    panel.expectAria('[data-testid="lmechrevo-lighting"]', { pressed: "false" });
    assert.equal(stub.calls("/lmechrevo/lighting").length, 2);
  } finally {
    await panel.unmount();
  }
});

test("unknown mode is visible instead of looking silently inactive", async () => {
  const stub = createFetch({
    "/lmechrevo/status": { body: { ok: true, connected: true, busy: false, mode: "unknown", operatingMode: null } },
  });
  const panel = await mountClient({ file: CLIENT_FILE, slot: SLOT, fetch: stub });
  try {
    assert.equal(panel.must('[data-testid="lmechrevo-visible-state"]').textContent, "Mode unknown");
    assert.equal(panel.queryAll("button.lmr-button").every((button) => button.getAttribute("data-active") === "false"), true);
  } finally {
    await panel.unmount();
  }
});

test("offline keeps all five controls visible and disabled", async () => {
  const stub = createFetch({
    "/lmechrevo/status": { body: { ok: true, connected: false, busy: false, mode: "turbo_silent", lastCode: "offline" } },
  });
  const panel = await mountClient({ file: CLIENT_FILE, slot: SLOT, fetch: stub });
  try {
    const buttons = panel.queryAll("button.lmr-button");
    assert.equal(buttons.length, 5);
    assert.equal(buttons.every((button) => button.disabled), true);
    assert.equal(buttons.every((button) => button.getAttribute("aria-pressed") === "false"), true);
    assert.deepEqual(buttons.map((button) => button.textContent), ["W", "B", "J", "M", "L"]);
  } finally {
    await panel.unmount();
  }
});
