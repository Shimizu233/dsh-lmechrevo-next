import type {
  ModeId,
  ModeStatus,
  ModeView,
  PluginError,
  UnknownRecord,
} from './types.js';

export const MODES = Object.freeze({
  OFFICE: 'office',
  BALANCED: 'balanced',
  TURBO_SILENT: 'turbo_silent',
  TURBO_EXTREME: 'turbo_extreme',
} as const);

export const MODE_IDS = Object.freeze(Object.values(MODES));

const MAIN = Object.freeze({
  [MODES.OFFICE]: { action: 'OPERATING_OFFICE_MODE', operatingMode: 0, normalRun: 0 },
  [MODES.BALANCED]: { action: 'OPERATING_GAMING_MODE', operatingMode: 1, normalRun: 1 },
  [MODES.TURBO_SILENT]: { action: 'OPERATING_TURBO_MODE', operatingMode: 2, normalRun: 2 },
  [MODES.TURBO_EXTREME]: { action: 'OPERATING_TURBO_MODE', operatingMode: 2, normalRun: 2 },
});

export function assertMode(value: unknown): ModeId {
  if (typeof value !== 'string' || !(MODE_IDS as readonly string[]).includes(value)) {
    const error = new Error('Unsupported mode; custom and arbitrary profiles are not available') as PluginError;
    error.code = 'invalid_mode';
    throw error;
  }
  return value as ModeId;
}

export function asInteger(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

export function silentFromStatus(raw: UnknownRecord = {}): boolean | null {
  const profileSilent = asInteger(raw.Silent);
  if (profileSilent !== null) return profileSilent === 1;
  const registryStyle = asInteger(raw.SilentPerformanceModeSwitch);
  if (registryStyle !== null) return registryStyle === 0;
  return null;
}

export function statusView(raw: UnknownRecord = {}): ModeStatus {
  const operatingMode = asInteger(raw.OperatingMode);
  const silent = silentFromStatus(raw);
  let mode: ModeView = 'unknown';
  if (operatingMode === 0) mode = MODES.OFFICE;
  else if (operatingMode === 1) mode = MODES.BALANCED;
  else if (operatingMode === 2 && silent === true) mode = MODES.TURBO_SILENT;
  else if (operatingMode === 2 && silent === false) mode = MODES.TURBO_EXTREME;
  else if (operatingMode === 2) mode = 'turbo_unknown';
  else if (operatingMode === 3) mode = 'custom';
  return { mode, operatingMode, silent };
}

export function isTargetStatus(raw: UnknownRecord, target: unknown): boolean {
  const mode = assertMode(target);
  return statusView(raw).mode === mode;
}

export function mainPayloads(target: ModeId) {
  assertMode(target);
  const main = MAIN[target];
  return [
    { topic: 'Fan/Control', payload: { Action: main.action, ProfileIndex: 0 } },
    { topic: 'LCHWOC/Control', payload: { IsNormalRun: main.normalRun } },
  ];
}

export function subModePayload(target: ModeId) {
  if (target === MODES.TURBO_SILENT) {
    return { topic: 'Fan/Control', payload: { Action: 'SET_CPU_CORE_OFFSET_SILENT', SILENT: 1 } };
  }
  if (target === MODES.TURBO_EXTREME) {
    return { topic: 'Fan/Control', payload: { Action: 'SET_CPU_CORE_OFFSET_EXTREME', EXTREME: 1 } };
  }
  return null;
}

export function operatingModeForTarget(target: ModeId): number {
  assertMode(target);
  return MAIN[target].operatingMode;
}
