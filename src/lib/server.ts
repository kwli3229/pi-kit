/**
 * The one client this process talks flux3 through.
 *
 * Every command file is its own extension module, so each would otherwise build its own client
 * and each could resolve a different base. Sharing one keeps the resolved base — the address
 * that actually answered the chain — the same everywhere, which matters because a provider
 * registered for pi has to point at the base that works, not the preferred one.
 */

import { createCache, type Cache } from "./cache.ts";
import { createClient, type Client } from "./client.ts";
import { config, type Config } from "./config.ts";
import type { StackRow } from "./stacks.ts";

export interface Server {
  config: Config;
  client: Client;
  /** Catalog cache; invalidated after a swap changes residency. */
  catalog: Cache<StackRow[]>;
}

let shared: Server | undefined;

export function server(): Server {
  return (shared ??= (() => {
    const settings = config();
    const client = createClient(settings);
    return { config: settings, client, catalog: createCache(() => client.models(), { ttlMs: settings.catalogTtlMs }) };
  })());
}

/** Test hook: drop the shared client so the next call resolves the environment afresh. */
export function resetServer(): void {
  shared = undefined;
}