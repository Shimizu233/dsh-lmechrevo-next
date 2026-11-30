import test from "node:test";
import assert from "node:assert/strict";
import { attentionOf, subagentTracker, QUESTION_TOOL } from "../lib/attention.js";

test("a pending question asks for a human", () => {
  assert.deepEqual(attentionOf({ type: "tool/call", data: { name: QUESTION_TOOL, callId: "c1" } }), {
    kind: "question",
    detail: QUESTION_TOOL,
  });
  assert.equal(attentionOf({ type: "tool/call", data: { name: "bash" } }), null);
});

test("an approval request asks for a human", () => {
  assert.deepEqual(attentionOf({ type: "approval/asked", data: { id: "a1" } }), { kind: "approval", detail: "a1" });
  assert.equal(attentionOf({ type: "approval/granted", data: { id: "a1" } }), null);
});

test("finished turns alert, while user-cancelled and seed turns stay quiet", () => {
  for (const reason of ["completed", "error", "max-tokens", "blocked", "interrupted"]) {
    const attention = attentionOf({ type: "turn/end", data: { turn: 1, reason: { kind: reason } } });
    assert.ok(attention, reason);
    assert.equal(attention.kind, "turn-end", reason);
    assert.equal(attention.detail, reason);
  }
  for (const reason of ["aborted", "forked"]) {
    assert.equal(attentionOf({ type: "turn/end", data: { turn: 1, reason: { kind: reason } } }), null, reason);
  }
});

test("a failed turn keeps the error code as the detail", () => {
  const attention = attentionOf({
    type: "turn/end",
    data: { turn: 2, reason: { kind: "error", error: { code: "TOOL_ACTIVATION_FAILED", message: "boom" } } },
  });
  assert.ok(attention);
  assert.equal(attention.detail, "TOOL_ACTIVATION_FAILED");
});

test("malformed events are ignored", () => {
  assert.equal(attentionOf(null), null);
  assert.equal(attentionOf({}), null);
  assert.equal(attentionOf({ type: "turn/end" }), null);
  assert.equal(attentionOf({ type: "session/title", data: { title: "x" } }), null);
});

test("subagent sessions are tracked and capped", () => {
  const tracker = subagentTracker(4);
  tracker.remember({ id: "s1" });
  tracker.remember({ id: "s1" });
  assert.equal(tracker.size, 1);
  assert.equal(tracker.has("s1"), true);
  assert.equal(tracker.has("other"), false);
  for (let index = 0; index < 10; index += 1) tracker.remember({ id: `x${index}` });
  assert.ok(tracker.size <= 4);
});
