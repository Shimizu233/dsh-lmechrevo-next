import { GcuController } from "./gcu-controller.js";

const SHARED_KEY = Symbol.for("dsh-lmechrevo-next.gcu-controller-pool");

/**
 * Share one broker connection across every mount and HMR generation. The last
 * owner to release tears it down; no second PluginClient_0 competes for a slot.
 * @param {() => GcuController} [factory]
 * @param {symbol} [key]
 * @returns {import('./types.js').ControllerLease}
 */
export function acquireSharedController(factory = () => new GcuController(), key = SHARED_KEY) {
  const globals = /** @type {Record<symbol, unknown>} */ (/** @type {unknown} */ (globalThis));
  let shared = /** @type {{ controller: GcuController, references: number } | undefined} */ (globals[key]);
  if (!shared) {
    shared = { controller: factory(), references: 0 };
    globals[key] = shared;
  }
  shared.references += 1;
  let released = false;
  return {
    controller: shared.controller,
    release() {
      if (released) return;
      released = true;
      /** @type {{ references: number }} */ (shared).references -= 1;
      if (/** @type {{ references: number }} */ (shared).references > 0) return;
      shared?.controller.stop();
      if (globals[key] === shared) delete globals[key];
    },
  };
}
