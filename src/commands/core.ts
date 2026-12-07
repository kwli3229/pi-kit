/**
 * /core — what is resident, what to switch to, and what pi should use.
 *
 *   /core           quick lookup: the resident core, mode, residency, leases
 *   /core <model>   switch: make that stack resident (id, alias, or unique prefix)
 *   /core use       load the provider behind pi's model id; the server proxies `core` to the
 *                   resident stack
 *   /core help      usage
 *
 * Talks to the stack server over HTTP; no subprocess and no model call. pi dispatches extension
 * commands before the agent sees input, so the lookup costs nothing to run.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { defineCommand } from "../define.ts";
import {
  PI_MODEL_ID,
  PI_PROVIDER_ID,
  adoptBinding,
  buildPiProvider,
  catalog as publishedModels,
  currentBinding,
} from "../lib/pi-provider.ts";
import { server } from "../lib/server.ts";
import { residentRow } from "../lib/pi-model.ts";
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
const USE = "use";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export default function coreCommand(pi: ExtensionAPI): void {
  // One client for the process, so the base that answered is the one pi is pointed at.
  const { client, catalog, config: settings } = server();

  /** Positive integers from the environment, for the two knobs a stack may need. */
  const modelOptions = () => ({
    maxTokens: positiveInt(process.env.PI_KIT_CORE_MAX_TOKENS),
    name: process.env.PI_KIT_CORE_MODEL_NAME,
  });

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

  /** Load the provider behind pi's model id. pi shows `core`; the resident stack is what it routes to. */
  function publish(row: StackRow): string {
    const binding = adoptBinding(buildPiProvider(client.baseUrl(), row, modelOptions()));
    pi.registerProvider(PI_PROVIDER_ID, { ...binding.provider, refreshModels: async () => publishedModels() });
    catalog.invalidate();
    // Report what pi will display and what it will reach, not the stack's long id as a name.
    return `${PI_PROVIDER_ID}/${binding.modelId} — ${binding.model.contextWindow} ctx, shown as ${binding.model.name}, proxied to ${row.id}`;
  }

  defineCommand(pi, {
    name: "core",
    description: "flux3 core: /core status, /core <model> switch, /core use it in pi",
    complete: async (prefix) => {
      const rows: StackRow[] = await catalog.get();
      const items = toCompletions(rows, { prefix, role: CORE_ROLE, limit: MAX_COMPLETIONS });
      const keywords = [USE, "help"]
        .filter((word) => word.startsWith(prefix))
        .map((word) => ({ value: word, label: word === USE ? "use it as pi's model" : "usage" }));
      const all = [...keywords, ...items];
      return all.length > 0 ? all : null;
    },
    handler: async (target, ctx) => {
      if (target === "help" || target === "-h") {
        ctx.ui.notify(USAGE, "info");
        return;
      }

      // /core use — no switch and no wait: the provider exists, pointing at the server, and
      // pi's `core` is proxied to whatever is resident. The row only supplies size and modalities.
      if (target === USE) {
        const rows = await client.models();
        const runtime = await client.runtime();
        const row = residentRow(rows, runtime);
        if (!row) {
          ctx.ui.notify(`nothing resident to use (${runtime.mode ?? "unknown mode"}) — /core <model> first`, "error");
          return;
        }
        const line = publish(row);
        ctx.ui.notify(line, "info");
        return;
      }

      // /core — the quick lookup.
      if (target === "") {
        const runtime = await client.runtime();
        const binding = currentBinding();
        const behind = binding?.model ? ` pi: ${binding.modelId}=${binding.model.contextWindow}ctx` : "";
        ctx.ui.notify(`${runtimeLine(runtime)}${behind}`, "info");
        return;
      }

      // /core <model> — switch, then confirm by reading state back.
      const rows = await client.models();
      const runtime = await client.runtime();
      const row = resolveTarget(rows, target, runtime.core);

      // A swap reloads weights and takes minutes; say so before blocking on it.
      ctx.ui.notify(`switching to ${row.id} …`, "info");
      await client.swap(swapEndpoint(row), row.id);
      ctx.ui.notify(await confirm(row), "info");

      // If pi's model already points at the server, keep it honest about what it now means.
      if (currentBinding()) publish(row);
    },
  });

  // Load the resident core at startup so pi's `core` means whatever is loaded. Quiet on
  // failure: a server that is down when pi starts is normal, and /core reports it on demand.
  pi.on("session_start", async (_event, ctx) => {
    try {
      const rows = await client.models();
      const runtime = await client.runtime();
      const row = residentRow(rows, runtime);
      if (row) publish(row);
    } catch {
      void ctx;
    }
  });
}

function positiveInt(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

