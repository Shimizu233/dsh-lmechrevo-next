export const MODES = Object.freeze({
  OFFICE: "office",
  BALANCED: "balanced",
  TURBO_SILENT: "turbo_silent",
  TURBO_EXTREME: "turbo_extreme",
});

export const MODE_IDS = Object.freeze(Object.values(MODES));

const MAIN = Object.freeze({
  [MODES.OFFICE]: { action: "OPERATING_OFFICE_MODE", operatingMode: 0, normalRun: 0 },
  [MODES.BALANCED]: { action: "OPERATING_GAMING_MODE", operatingMode: 1, normalRun: 1 },
  [MODES.TURBO_SILENT]: { action: "OPERATING_TURBO_MODE", operatingMode: 2, normalRun: 2 },
  [MODES.TURBO_EXTREME]: { action: "OPERATING_TURBO_MODE", operatingMode: 2, normalRun: 2 },
});

/**
 * @param {unknown} value
 * @returns {import('./types.js').ModeId}
 */
export function assertMode(value) {
  if (typeof value !== "string" || !/** @type {readonly string[]} */ (MODE_IDS).includes(value)) {
    const error = new Error("Unsupported mode; custom and arbitrary profiles are not available");
    /** @type {import('./types.js').PluginError} */ (error).code = "invalid_mode";
    throw error;
  }
  return /** @type {import('./types.js').ModeId} */ (value);
}

/** @param {unknown} value */
export function asInteger(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

/** @param {import('./types.js').UnknownRecord} [raw] */
export function silentFromStatus(raw = {}) {
  const profileSilent = asInteger(raw.Silent);
  if (profileSilent !== null) return profileSilent === 1;
  const registryStyle = asInteger(raw.SilentPerformanceModeSwitch);
  if (registryStyle !== null) return registryStyle === 0;
  return null;
}

/**
 * @param {import('./types.js').UnknownRecord} [raw]
 * @returns {import('./types.js').ModeStatus}
 */
export function statusView(raw = {}) {
  const operatingMode = asInteger(raw.OperatingMode);
  const silent = silentFromStatus(raw);
  /** @type {import('./types.js').ModeView} */
  let mode = "unknown";
  if (operatingMode === 0) mode = MODES.OFFICE;
  else if (operatingMode === 1) mode = MODES.BALANCED;
  else if (operatingMode === 2 && silent === true) mode = MODES.TURBO_SILENT;
  else if (operatingMode === 2 && silent === false) mode = MODES.TURBO_EXTREME;
  else if (operatingMode === 2) mode = "turbo_unknown";
  else if (operatingMode === 3) mode = "custom";
  return { mode, operatingMode, silent };
}

/**
 * @param {import('./types.js').UnknownRecord} raw
 * @param {import('./types.js').ModeId} target
 */
export function isTargetStatus(raw, target) {
  assertMode(target);
  return statusView(raw).mode === target;
}

/** @param {import('./types.js').ModeId} target */
export function mainPayloads(target) {
  assertMode(target);
  const main = MAIN[target];
  return [
    { topic: "Fan/Control", payload: { Action: main.action, ProfileIndex: 0 } },
    { topic: "LCHWOC/Control", payload: { IsNormalRun: main.normalRun } },
  ];
}

/** @param {import('./types.js').ModeId} target */
export function subModePayload(target) {
  if (target === MODES.TURBO_SILENT) {
    return { topic: "Fan/Control", payload: { Action: "SET_CPU_CORE_OFFSET_SILENT", SILENT: 1 } };
  }
  if (target === MODES.TURBO_EXTREME) {
    return { topic: "Fan/Control", payload: { Action: "SET_CPU_CORE_OFFSET_EXTREME", EXTREME: 1 } };
  }
  return null;
}

/** @param {import('./types.js').ModeId} target */
export function operatingModeForTarget(target) {
  assertMode(target);
  return MAIN[target].operatingMode;
}
