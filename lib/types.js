/** Shared protocol and state types, kept as JSDoc during the JS -> TS migration. */

/** @typedef {'office' | 'balanced' | 'turbo_silent' | 'turbo_extreme'} ModeId */

/** @typedef {ModeId | 'unknown' | 'turbo_unknown' | 'custom'} ModeView */

/** @typedef {{ [key: string]: unknown }} UnknownRecord */

/**
 * @typedef {Object} ModeStatus
 * @property {ModeView} mode
 * @property {number | null} operatingMode
 * @property {boolean | null} silent
 */

/** @typedef {0 | 4} KeyboardBrightnessLevel */

/**
 * @typedef {Object} KeyboardStatusView
 * @property {boolean} supported
 * @property {unknown} type
 * @property {unknown} solution
 * @property {number | null} brightness
 * @property {number} maximum
 * @property {unknown} powerStatus
 */

/**
 * @typedef {Object} Attention
 * @property {'question' | 'approval' | 'turn-end'} kind
 * @property {string} detail
 */

/** @typedef {{ id?: unknown }} SubagentInfo */

/** @typedef {Error & { code?: string }} PluginError */

/**
 * @typedef {Object} ControllerLease
 * @property {import('./gcu-controller.js').GcuController} controller
 * @property {() => void} release
 */

export {};
