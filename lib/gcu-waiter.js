/**
 * Internal status waiter type, shared with gcu-controller through JSDoc.
 * @typedef {Object} StatusWaiter
 * @property {(data: import('./types.js').UnknownRecord) => boolean} predicate
 * @property {string} topic
 * @property {ReturnType<typeof setTimeout>} [timeout]
 * @property {ReturnType<typeof setTimeout>} [firstQuery]
 * @property {ReturnType<typeof setInterval>} [queryInterval]
 * @property {(data: import('./types.js').UnknownRecord) => void} [resolve]
 * @property {(error: unknown) => void} [reject]
 */

export {};
