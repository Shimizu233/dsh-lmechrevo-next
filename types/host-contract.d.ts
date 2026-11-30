import type { IncomingMessage, ServerResponse } from 'node:http';
import type { GcuController } from '../lib/gcu-controller.js';

export type PluginRequest = IncomingMessage;
export type PluginResponse = ServerResponse;
export type RouteHandler = (req: PluginRequest, res: PluginResponse) => void | Promise<void>;
export type RequestFenceRequest = Pick<IncomingMessage, 'headers'>;

export interface WebRoute {
  kind: 'exact';
  path: string;
  auth: 'anonymous';
  handler: RouteHandler;
}

export interface HostContext {
  webServer: {
    register(route: WebRoute): () => void;
  };
  effect(callback: () => void | (() => void), label?: string): () => void;
  on(name: string, listener: (...args: any[]) => void): () => void;
}

export type RouteContext = Pick<HostContext, 'webServer' | 'effect'>;
export type AttentionContext = Pick<HostContext, 'on' | 'effect'>;

export interface AttentionController {
  noteAttention(attention: import('../lib/types.js').Attention, sessionId: string): void;
  flashKeyboard(options: import('../lib/types.js').FlashOptions): Promise<unknown>;
}

export type RouteResult = import('../lib/types.js').UnknownRecord & {
  ok?: boolean;
  code?: string;
};

export interface RouteController {
  snapshot(): RouteResult;
  setMode(mode: import('../lib/types.js').ModeId): Promise<RouteResult>;
  setKeyboardBrightness(enabled: boolean): Promise<RouteResult>;
}

export interface AlertConfig {
  alerts?: boolean;
  flashCycles?: number;
  flashOnMs?: number;
  flashOffMs?: number;
  flashMinIntervalMs?: number;
}

export interface SessionLike {
  id?: unknown;
}

export type PluginController = GcuController;
