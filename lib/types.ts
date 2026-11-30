/** Shared protocol and state types. */

export type ModeId = 'office' | 'balanced' | 'turbo_silent' | 'turbo_extreme';
export type ModeView = ModeId | 'unknown' | 'turbo_unknown' | 'custom';
export type UnknownRecord = Record<string, unknown>;

export interface ModeStatus {
  mode: ModeView;
  operatingMode: number | null;
  silent: boolean | null;
}

export type KeyboardBrightnessLevel = 0 | 4;

export interface KeyboardStatusView {
  supported: boolean;
  type: unknown;
  solution: unknown;
  brightness: number | null;
  maximum: number;
  powerStatus: unknown;
}

export interface Attention {
  kind: 'question' | 'approval' | 'turn-end';
  detail: string;
}

export interface SubagentInfo {
  id?: unknown;
}

export type PluginError = Error & { code?: string };

export interface ControllerLease {
  controller: import('./gcu-controller.js').GcuController;
  release: () => void;
}

export interface StatusAnomaly {
  at: number;
  hasOperatingMode: boolean;
  operatingModeValue: unknown;
  keyCount: number;
  keptPreviousMode: boolean;
}

export interface AttentionRecord {
  at: number;
  kind: string;
  detail: string;
  sessionId: string;
}

export interface FlashOptions {
  cycles?: number;
  onMs?: number;
  offMs?: number;
}

export interface ControllerSnapshot {
  ok: boolean;
  connected: boolean;
  busy: boolean;
  pending: unknown;
  mode: ModeView;
  operatingMode: number | null;
  silent: boolean | null;
  lastStatusAt: number | null;
  lastKeyboardAt: number | null;
  keyboard: KeyboardStatusView;
  lastError: string | null;
  lastCode: string;
  clientId: string;
  reconnects: number;
  lastAnomaly: StatusAnomaly | null;
  flashing: boolean;
  lastFlashAt: number | null;
  flashCount: number;
  lastAttention: AttentionRecord | null;
}

export type ControllerResult = ControllerSnapshot & {
  code?: string;
  restored?: number | null;
};

/** Minimal MQTT contract used by the controller and by its test doubles. */
export interface GcuClient {
  on(event: string, listener: (...args: any[]) => void): unknown;
  subscribe(
    topic: string | string[],
    options: { qos: 2 },
    callback: (error?: Error | null) => void,
  ): unknown;
  publish(
    topic: string,
    payload: string,
    options: { qos: 2; retain: false },
    callback: (error?: Error | null) => void,
  ): unknown;
  end(force?: boolean): unknown;
}
