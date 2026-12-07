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
  /** The base in use: the one that answered, or the preferred one before the first call. */
  baseUrl(): string;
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

/** Addresses that refused the connection, as reported by the fetch cause. */
const CONNECT_FAILURE_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EAI_AGAIN",
  "ECONNRESET",
  "EPIPE",
]);

/**
 * True when nothing is answering at that address, so the next candidate is worth trying.
 * A timeout is not one: the address answered slowly, so moving on would hide the cause.
 */
function isConnectFailure(error: unknown): boolean {
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) return false;
  const cause = (error as { cause?: { code?: unknown } }).cause;
  if (typeof cause === "object" && cause !== null && "code" in cause && typeof cause.code === "string") {
    return CONNECT_FAILURE_CODES.has(cause.code);
  }
  return /fetch failed|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|EAI_AGAIN/.test(String((error as Error)?.message ?? ""));
}

function causeText(error: unknown): string {
  const cause = (error as { cause?: { message?: string } }).cause;
  return cause?.message || (error as Error)?.message || String(error);
}

export function createClient(config: Config, options: ClientOptions = {}): Client {
  const doFetch: Fetch = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const signal = (): AbortSignal => AbortSignal.timeout(config.timeoutMs);
  /** The base that answered, once found. Later calls go straight to it. */
  let chosen: string | undefined;

  const candidates = (): string[] => (chosen ? [chosen] : config.bases?.length ? config.bases : [config.baseUrl]);

  /** One request, walking the base chain until an address answers at all. */
  async function request(path: string, init?: RequestInit): Promise<Response> {
    const tried: string[] = [];
    for (const base of candidates()) {
      const url = `${base}${path}`;
      try {
        const response = await doFetch(url, init);
        chosen ??= base; // any HTTP answer, 404 included, means this is the server
        return response;
      } catch (error) {
        if (!isConnectFailure(error)) throw new Flux3Error(`${url}: ${causeText(error)}`);
        tried.push(`${url} — ${causeText(error)}`);
      }
    }
    throw new Flux3Error(`no flux3 server answered:\n  ${tried.join("\n  ")}`);
  }

  return {
    async runtime(): Promise<Runtime> {
      return (await jsonOrThrow(await request("/v1/runtime", { signal: signal() }), "runtime")) as Runtime;
    },
    async models(): Promise<StackRow[]> {
      const body = (await jsonOrThrow(await request("/v1/models", { signal: signal() }), "models")) as {
        data?: StackRow[];
      };
      return body.data ?? [];
    },
    async get<T>(path: string): Promise<T> {
      return (await jsonOrThrow(await request(path, { signal: signal() }), path)) as T;
    },
    async swap(endpoint: string, id: string): Promise<void> {
      await jsonOrThrow(
        await request(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id }),
          signal: signal(),
        }),
        endpoint,
      );
    },
    baseUrl(): string {
      return chosen ?? config.bases?.[0] ?? config.baseUrl;
    },
  };
}