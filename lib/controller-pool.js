import { GcuController } from "./gcu-controller.js";

const SHARED_KEY = Symbol.for("dsh-lmechrevo-next.gcu-controller-pool");

/**
 * Share one broker connection across every mount and HMR generation. The last
 * owner to release tears it down; no second PluginClient_0 competes for a slot.
 */
export function acquireSharedController(factory = () => new GcuController(), key = SHARED_KEY) {
  let shared = globalThis[key];
  if (!shared) {
    shared = { controller: factory(), references: 0 };
    globalThis[key] = shared;
  }
  shared.references += 1;
  let released = false;
  return {
    controller: shared.controller,
    release() {
      if (released) return;
      released = true;
      shared.references -= 1;
      if (shared.references > 0) return;
      shared.controller.stop();
      if (globalThis[key] === shared) delete globalThis[key];
    },
  };
}
