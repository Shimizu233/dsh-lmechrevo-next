declare module 'dsh-plugin-toolkit/testkit' {
  export interface FetchRequest {
    body: string;
    [key: string]: unknown;
  }

  export interface FetchReply {
    body: unknown;
  }

  export type FetchRoute = FetchReply
    | (() => FetchReply)
    | ((context: { requests: FetchRequest[] }) => FetchReply);

  export interface FetchStub {
    (input: string | URL | Request, init?: RequestInit): Promise<Response>;
    calls(path: string): FetchRequest[];
  }

  export function createFetch(routes: Record<string, FetchRoute>): FetchStub;

  export interface BundleFace {
    __test: {
      MODES: Array<{ id: string; label: string; short: string }>;
      modeButtonText(
        t: (key: string) => string,
        item: { short: string },
        active: boolean,
      ): string;
    };
  }

  export function loadBundle(file: string): BundleFace;

  export interface ClientPanel {
    queryAll(selector: string): HTMLButtonElement[];
    must(selector: string): HTMLElement;
    expectAria(selector: string, expected: Record<string, string>): void;
    click(selector: string): Promise<void>;
    unmount(): Promise<void>;
    html(): string;
    host: {
      slot(name: string): {
        definition: { id: string; order?: number };
      };
    };
  }

  export function mountClient(options: {
    file: string;
    slot: string;
    fetch: FetchStub;
    props?: import('./client-globals.d.ts').GlobalHeaderProps & { sessionId?: string };
  }): Promise<ClientPanel>;
}
