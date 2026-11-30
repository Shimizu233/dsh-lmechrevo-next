import type * as React from 'react';

export type Translator = (key: string) => string;

export interface ClientSnapshot {
  connected: boolean;
  busy: boolean;
  mode: import('../lib/types.js').ModeView;
  operatingMode?: number | null;
  silent?: boolean | null;
  lastStatusAt?: number | null;
  lastKeyboardAt?: number | null;
  keyboard?: {
    supported?: boolean;
    type?: unknown;
    solution?: unknown;
    brightness?: number | null;
    maximum?: number;
    powerStatus?: unknown;
  };
  lastError?: string | null;
  lastCode: string;
  pending?: unknown;
}

export type ClientResponse = Partial<ClientSnapshot> & {
  ok?: boolean;
  code?: string;
};

export interface ClientNotice {
  ok: boolean;
  code?: string;
  text: string;
}

export interface ClientRequestOptions extends RequestInit {
  timeoutMs?: number;
}

export interface ClientSessionSummary {
  blank?: boolean;
  retainedBy?: { mainView?: number };
}

export interface ClientSessionsState {
  byId?: Record<string, ClientSessionSummary | undefined>;
}

export interface GlobalHeaderProps {
  useSessions?<T>(selector: (state: ClientSessionsState | undefined) => T): T | undefined;
}

export interface ClientContext {
  effect(callback: () => void | (() => void), label?: string): () => void;
  locale: {
    register(ns: string, dicts: Record<string, Record<string, string>>): () => void;
    bind(ns: string): Translator;
  };
  slots: {
    inject(name: string, callback: () => unknown): () => void;
    register(definition: Record<string, unknown>, component: unknown): () => void;
  };
}

export interface ClientExports {
  apply(ctx: ClientContext): void;
  inject: string[];
  __test: Record<string, unknown>;
}

declare global {
  interface Window {
    __ModuleLoader__: {
      load(input: {
        id: string;
        factory: (require: (name: 'react') => typeof React) => ClientExports;
      }): void;
    };
  }
}
