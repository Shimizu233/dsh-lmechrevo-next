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

/**
 * @typedef {Object} StatusAnomaly
 * @property {number} at
 * @property {boolean} hasOperatingMode
 * @property {unknown} operatingModeValue
 * @property {number} keyCount
 * @property {boolean} keptPreviousMode
 */

/**
 * @typedef {Object} AttentionRecord
 * @property {number} at
 * @property {string} kind
 * @property {string} detail
 * @property {string} sessionId
 */

/**
 * @typedef {Object} FlashOptions
 * @property {number} [cycles]
 * @property {number} [onMs]
 * @property {number} [offMs]
 */

/**
 * @typedef {Object} ControllerSnapshot
 * @property {boolean} ok
 * @property {boolean} connected
 * @property {boolean} busy
 * @property {unknown} pending
 * @property {ModeView} mode
 * @property {number | null} operatingMode
 * @property {boolean | null} silent
 * @property {number | null} lastStatusAt
 * @property {number | null} lastKeyboardAt
 * @property {KeyboardStatusView} keyboard
 * @property {string | null} lastError
 * @property {string} lastCode
 * @property {string} clientId
 * @property {number} reconnects
 * @property {StatusAnomaly | null} lastAnomaly
 * @property {boolean} flashing
 * @property {number | null} lastFlashAt
 * @property {number} flashCount
 * @property {AttentionRecord | null} lastAttention
 */

/** @typedef {ControllerSnapshot & { code?: string, restored?: number | null }} ControllerResult */

/**
 * Minimal MQTT contract used by the controller and by its test doubles.
 * The real mqtt.js client satisfies it through its broader overloads.
 * @typedef {Object} GcuClient
 * @property {(event: string, listener: (...args: any[]) => void) => unknown} on
 * @property {(topic: string | string[], options: { qos: 2 }, callback: (error?: Error | null) => void) => unknown} subscribe
 * @property {(topic: string, payload: string, options: { qos: 2, retain: false }, callback: (error?: Error | null) => void) => unknown} publish
 * @property {(force?: boolean) => unknown} end
 */

export {};
