import { GcuController } from './gcu-controller.js';
import type { ControllerLease } from './types.js';

const SHARED_KEY = Symbol.for('dsh-lmechrevo-next.gcu-controller-pool');

/**
 * Share one broker connection across every mount and HMR generation. The last
 * owner to release tears it down; no second PluginClient_0 competes for a slot.
 */
export function acquireSharedController(
  factory: () => GcuController = () => new GcuController(),
  key: symbol = SHARED_KEY,
): ControllerLease {
  const globals = globalThis as unknown as Record<symbol, unknown>;
  let shared = globals[key] as { controller: GcuController; references: number } | undefined;
  if (!shared) {
    shared = { controller: factory(), references: 0 };
    globals[key] = shared;
  }
  const entry = shared;
  entry.references += 1;
  let released = false;
  return {
    controller: entry.controller,
    release() {
      if (released) return;
      released = true;
      entry.references -= 1;
      if (entry.references > 0) return;
      entry.controller.stop();
      if (globals[key] === entry) delete globals[key];
    },
  };
}
