/**
 * HTTP client for the flux3 stack server. Replaces shelling out to `uv run flux3`: pi is a
 * node process, so a fetch beats spawning a python interpreter and hunting for its binary.
 */

import type { Config } from "./config.ts";
import type { Runtime, StackRow } from "./stacks.ts";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface Client {
  runtime(): Promise<Runtime>;
  models(): Promise<StackRow[]>;
  /** Ask the server to make a stack resident. Returns once the request completes. */
  swap(endpoint: string, id: string): Promise<void>;
  /** Any other GET endpoint, decoded. For commands beyond the ones modelled here. */
  get<T = unknown>(path: string): Promise<T>;
}

export interface ClientOptions {
  fetchImpl?: Fetch;
}

export class Flux3Error extends Error {}

async function jsonOrThrow(response: Response, what: string): Promise<unknown> {
  const text = await response.text();
  if (!response.ok) {
    let message = text;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } | string };
      const error = parsed.error;
      message =
        typeof error === "string" ? error : error?.message || text;
    } catch {
      /* keep the raw body */
    }
    throw new Flux3Error(`${what}: HTTP ${response.status} ${message}`.trim());
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Flux3Error(`${what}: unexpected non-JSON response`);
  }
}

export function createClient(config: Config, options: ClientOptions = {}): Client {
  const doFetch: Fetch = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const signal = (): AbortSignal => AbortSignal.timeout(config.timeoutMs);
  const url = (path: string): string => `${config.baseUrl}${path}`;

  return {
    async runtime(): Promise<Runtime> {
      return (await jsonOrThrow(await doFetch(url("/v1/runtime"), { signal: signal() }), "runtime")) as Runtime;
    },
    async models(): Promise<StackRow[]> {
      const body = (await jsonOrThrow(
        await doFetch(url("/v1/models"), { signal: signal() }),
        "models",
      )) as { data?: StackRow[] };
      return body.data ?? [];
    },
    async get<T>(path: string): Promise<T> {
      return (await jsonOrThrow(await doFetch(url(path), { signal: signal() }), path)) as T;
    },
    async swap(endpoint: string, id: string): Promise<void> {
      await jsonOrThrow(
        await doFetch(url(endpoint), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id }),
          signal: signal(),
        }),
        endpoint,
      );
    },
  };
}