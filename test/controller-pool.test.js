import test from "node:test";
import assert from "node:assert/strict";
import { acquireSharedController } from "../lib/controller-pool.js";

test("all mounts share one controller and only the last release stops it", () => {
  let created = 0;
  let started = 0;
  let stopped = 0;
  const controller = /** @type {import('../lib/gcu-controller.js').GcuController} */ (/** @type {unknown} */ ({
    start() { started += 1; },
    stop() { stopped += 1; },
  }));
  const key = Symbol("pool-test");
  const factory = () => {
    created += 1;
    return controller;
  };
  const first = acquireSharedController(factory, key);
  const second = acquireSharedController(factory, key);
  assert.equal(created, 1);
  assert.equal(first.controller, second.controller);
  assert.equal(started, 0);
  first.release();
  assert.equal(stopped, 0);
  second.release();
  assert.equal(stopped, 1);
  first.release();
  assert.equal(stopped, 1);
  const third = acquireSharedController(factory, key);
  assert.equal(created, 2);
  third.release();
  assert.equal(stopped, 2);
});
