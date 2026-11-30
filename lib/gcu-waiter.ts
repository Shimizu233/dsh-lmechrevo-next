import type { UnknownRecord } from './types.js';

/** Internal status waiter shared with the GCU controller. */
export interface StatusWaiter {
  predicate: (data: UnknownRecord) => boolean;
  topic: string;
  timeout?: ReturnType<typeof setTimeout>;
  firstQuery?: ReturnType<typeof setTimeout>;
  queryInterval?: ReturnType<typeof setInterval>;
  resolve?: (data: UnknownRecord) => void;
  reject?: (error: unknown) => void;
}
