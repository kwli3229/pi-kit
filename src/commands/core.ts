/**
 * /core — flux3 core status and switch.
 *
 *   /core          show the resident core
 *   /core <t>      switch by stack id, alias, or unique prefix
 *   /core help     usage
 *
 * Talks to the stack server over HTTP; no subprocess, no python, no model call. pi
 * dispatches extension commands before the agent sees input, so this costs nothing to run.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { defineCommand } from "../define.ts";
import { createCache } from "../lib/cache.ts";
import { createClient } from "../lib/client.ts";
import { config } from "../lib/config.ts";
import {
  isConfirmed,
  resolveTarget,
  runtimeLine,
  swapEndpoint,
  toCompletions,
  USAGE,
  type StackRow,
} from "../lib/stacks.ts";

const CORE_ROLE = "core";
const MAX_COMPLETIONS = 50;
const CONFIRM_POLL_MS = 2_000;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export default function coreCommand(pi: ExtensionAPI): void {
  const settings = config();
  const client = createClient(settings);
  const catalog = createCache(() => client.models(), { ttlMs: settings.catalogTtlMs });

  /** Poll until the server confirms the swap, or the budget runs out. */
  async function confirm(row: StackRow): Promise<string> {
    const deadline = Date.now() + settings.timeoutMs;
    for (;;) {
      const runtime = await client.runtime();
      if (isConfirmed(row, runtime, await client.models())) {
        return row.role === CORE_ROLE ? runtimeLine(runtime) : `loaded=${row.id}`;
      }
      if (Date.now() >= deadline) {
        throw new Error(`${row.id} not confirmed after ${Math.round(settings.timeoutMs / 1000)}s`);
      }
      await sleep(CONFIRM_POLL_MS);
    }
  }

  defineCommand(pi, {
    name: "core",
    description: "flux3 core: /core status, /core <stack-or-prefix> switch, /core help",
    complete: async (prefix) => {
      const rows: StackRow[] = await catalog.get();
      const items = toCompletions(rows, { prefix, role: CORE_ROLE, limit: MAX_COMPLETIONS });
      return items.length > 0 ? items : null;
    },
    handler: async (target, ctx) => {
      if (target === "" || target === "help" || target === "-h") {
        if (target === "") {
          ctx.ui.notify(runtimeLine(await client.runtime()), "info");
          return;
        }
        ctx.ui.notify(USAGE, "info");
        return;
      }

      const rows = await client.models();
      const runtime = await client.runtime();
      const row = resolveTarget(rows, target, runtime.core);

      // A swap reloads weights and takes minutes; say so before blocking on it.
      ctx.ui.notify(`switching to ${row.id} …`, "info");
      await client.swap(swapEndpoint(row), row.id);
      catalog.invalidate(); // residency changed; next completion re-reads the catalog
      ctx.ui.notify(await confirm(row), "info");
    },
  });
}