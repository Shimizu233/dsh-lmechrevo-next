import test from "node:test";
import assert from "node:assert/strict";
import { registerAttentionAlerts } from "../index.js";

function fakeContext() {
  const listeners = new Map<string, Array<(...args: any[]) => void>>();
  return {
    listeners,
    on(name: string, fn: (...args: any[]) => void) {
      const list = listeners.get(name) ?? [];
      list.push(fn);
      listeners.set(name, list);
      return () => {};
    },
    effect(callback: () => void | (() => void)) {
      const disposer = callback();
      return typeof disposer === "function" ? disposer : () => {};
    },
    emit(name: string, ...args: any[]) {
      for (const fn of listeners.get(name) ?? []) fn(...args);
    },
  };
}

function stubController() {
  const calls: { attention: import('../lib/types.js').Attention; sessionId: string }[] = [];
  return {
    calls,
    noteAttention(attention: import('../lib/types.js').Attention, sessionId: string) {
      calls.push({ attention, sessionId });
    },
    async flashKeyboard() {
      return { ok: true, code: "flashed" };
    },
  };
}

test("a session question triggers one blink", async () => {
  const ctx = fakeContext();
  const controller = stubController();
  registerAttentionAlerts(ctx, controller, { flashMinIntervalMs: 0 });
  ctx.emit("session/event", { id: "s1" }, { type: "tool/call", data: { name: "ask_user_question" } });
  assert.equal(controller.calls.length, 1);
  assert.equal(controller.calls[0].attention.kind, "question");
  assert.equal(controller.calls[0].sessionId, "s1");
});

test("a finished turn triggers one blink", async () => {
  const ctx = fakeContext();
  const controller = stubController();
  registerAttentionAlerts(ctx, controller, { flashMinIntervalMs: 0 });
  ctx.emit("session/event", { id: "s2" }, { type: "turn/end", data: { turn: 1, reason: { kind: "completed" } } });
  assert.equal(controller.calls.length, 1);
  assert.equal(controller.calls[0].attention.detail, "completed");
});

test("subagent sessions never ring", async () => {
  const ctx = fakeContext();
  const controller = stubController();
  registerAttentionAlerts(ctx, controller, { flashMinIntervalMs: 0 });
  ctx.emit("subagent/start", { id: "sub-1" });
  ctx.emit("session/event", { id: "sub-1" }, { type: "turn/end", data: { turn: 1, reason: { kind: "completed" } } });
  assert.equal(controller.calls.length, 0);
});

test("rapid events are throttled to one blink", async () => {
  const ctx = fakeContext();
  const controller = stubController();
  registerAttentionAlerts(ctx, controller, { flashMinIntervalMs: 5000 });
  ctx.emit("session/event", { id: "s3" }, { type: "approval/asked", data: { id: "a1" } });
  ctx.emit("session/event", { id: "s3" }, { type: "turn/end", data: { turn: 1, reason: { kind: "completed" } } });
  assert.equal(controller.calls.length, 1);
});

test("alerts can be disabled by config", async () => {
  const ctx = fakeContext();
  const controller = stubController();
  registerAttentionAlerts(ctx, controller, { alerts: false });
  ctx.emit("session/event", { id: "s4" }, { type: "tool/call", data: { name: "ask_user_question" } });
  assert.equal(controller.calls.length, 0);
});
