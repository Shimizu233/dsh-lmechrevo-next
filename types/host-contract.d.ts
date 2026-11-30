import type { IncomingMessage, ServerResponse } from 'node:http';
import type { GcuController } from '../lib/gcu-controller.js';

export type PluginRequest = IncomingMessage;
export type PluginResponse = ServerResponse;
export type RouteHandler = (req: PluginRequest, res: PluginResponse) => void | Promise<void>;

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
