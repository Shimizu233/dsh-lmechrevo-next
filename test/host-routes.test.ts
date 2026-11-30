import test from "node:test";
import assert from "node:assert/strict";
import { inject, registerRoutes, requestRejection } from "../index.js";

function fakeRequest(headers: Record<string, string | undefined> = {}) {
  return { headers, method: "GET" };
}

function fakeContext() {
  const routes: import('../types/host-contract.js').WebRoute[] = [];
  return {
    routes,
    webServer: {
      register(route: import('../types/host-contract.js').WebRoute) {
        routes.push(route);
        return () => {};
      },
    },
    effect(callback: () => void | (() => void)) {
      const disposer = callback();
      return typeof disposer === "function" ? disposer : () => {};
    },
  };
}

const stubController = {
  snapshot: () => ({ ok: true, connected: true }),
  setMode: async () => ({ ok: true, code: "switched" }),
  setKeyboardBrightness: async () => ({ ok: true, code: "keyboard_switched" }),
};

test("the host half never depends on the removed connection service", () => {
  assert.deepEqual(inject, ["webServer"]);
});

test("routes opt out of the 0.2.3 authentication-by-default policy", () => {
  const ctx = fakeContext();
  registerRoutes(ctx, stubController);
  assert.equal(ctx.routes.length, 3);
  for (const route of ctx.routes) {
    assert.equal(route.auth, "anonymous", `${route.path} must declare anonymous auth`);
    assert.equal(route.kind, "exact");
  }
  assert.deepEqual(ctx.routes.map((route) => route.path).sort(), [
    "/lmechrevo/lighting",
    "/lmechrevo/mode",
    "/lmechrevo/status",
  ]);
});

test("the local fence accepts loopback without an Origin", () => {
  assert.equal(requestRejection(fakeRequest({ host: "127.0.0.1:3456" })), false);
  assert.equal(requestRejection(fakeRequest({ host: "localhost:3456" })), false);
  assert.equal(requestRejection(fakeRequest({ host: "[::1]:3456" })), false);
});

test("the local fence accepts a same-origin browser request", () => {
  assert.equal(requestRejection(fakeRequest({ host: "127.0.0.1:3456", origin: "http://127.0.0.1:3456" })), false);
});

test("the local fence rejects a cross-site Origin or a forged Host", () => {
  assert.equal(requestRejection(fakeRequest({ host: "127.0.0.1:3456", origin: "https://evil.example" })), 403);
  assert.equal(requestRejection(fakeRequest({ host: "evil.example:3456" })), 403);
  assert.equal(requestRejection(fakeRequest({ host: "" })), 403);
  assert.equal(requestRejection(fakeRequest({})), 403);
});
