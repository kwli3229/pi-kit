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
  buildPiProvider,
  installProvider,
  installedProvider,
  publishedModels,
} from "../lib/pi-provider.ts";
import { server } from "../lib/server.ts";
import { residentRow } from "../lib/pi-model.ts";
import type { Client } from "../lib/client.ts";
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
/** How long `/core use` waits for the probe before installing unverified. */
const PROBE_MS = 5_000;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolve, or undefined once `ms` elapses — never reject, so a slow server only costs time. */
async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** What one probe tells the install: the resident core's size and what it accepts. */
export interface CoreProbe {
  /** Resident stack id, for the confirmation line. */
  stack: string;
  contextWindow?: number;
  inputModalities?: string[];
}

/**
 * One read of the catalog and the runtime: it proves the base answers, and reports the resident
 * core so pi's model is sized from what the server actually serves. Never throws — the caller
 * installs unverified when it comes back undefined.
 */
export async function probeCore(client: Client): Promise<CoreProbe | undefined> {
  try {
    const [rows, runtime] = await Promise.all([client.models(), client.runtime()]);
    const row = residentRow(rows, runtime);
    return {
      stack: row?.id ?? runtime.core ?? "core",
      contextWindow: row?.context_length ?? row?.form?.context_length,
      inputModalities: row?.input_modalities,
    };
  } catch {
    return undefined;
  }
}

export default function coreCommand(pi: ExtensionAPI): void {
  // One client for the process, so the base that answered is the one pi is pointed at.
  const { client, catalog, config: settings } = server();

  /** Options for the model pi publishes: the label and output ceiling, from the environment. */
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

  /**
   * Install the provider behind pi's model id: one probe, then the registration.
   *
   * The probe is what makes the confirmation true. It reads the catalog once, so the base URL is
   * known to answer before pi is pointed at it, and the resident stack's advertised context length
   * sizes the model. Registration itself touches no disk and no server: pi sends `core`, and the
   * server proxies that to whatever is resident.
   *
   * A probe that fails still installs — a machine should be able to queue work — but the line says
   * the address is unverified rather than implying it was reached.
   */
  async function install(): Promise<string> {
    const probe = await withTimeout(probeCore(client), PROBE_MS);
    const built = installProvider(
      buildPiProvider(client.baseUrl(), {
        ...modelOptions(),
        contextWindow: probe?.contextWindow,
        inputModalities: probe?.inputModalities,
      }),
    );
    const model = built.provider.models?.[0] as { contextWindow: number; name: string };
    pi.registerProvider(PI_PROVIDER_ID, {
      ...built.provider,
      refreshModels: async () => publishedModels(),
    });
    catalog.invalidate();

    const reached = probe
      ? `${probe.stack} resident`
      : `unverified — nothing answered ${client.baseUrl()}`;
    return `${PI_PROVIDER_ID}/${PI_MODEL_ID} — ${model.contextWindow} ctx, shown as ${model.name}, ${reached}`;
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

      // /core use — probe once, then install. Quick fire: no argument, no switch, no wait on a
      // weight load. pi's inference then goes to the core endpoint whatever stack is resident.
      if (target === USE) {
        ctx.ui.notify(`probing ${client.baseUrl()} …`, "info");
        ctx.ui.notify(await install(), "info");
        return;
      }

      // /core — the quick lookup.
      if (target === "") {
        const runtime = await client.runtime();
        const binding = installedProvider();
        const model = binding?.provider.models?.[0] as { contextWindow?: number } | undefined;
        const behind = model?.contextWindow ? ` pi=${PI_MODEL_ID}(${model.contextWindow}ctx)` : "";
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

      // pi's model is already pointed at the server, so re-probe: the new resident core sizes it.
      if (installedProvider()) ctx.ui.notify(await install(), "info");
    },
  });

  // Install at startup so a fresh pi is inference-ready without asking. Quiet on failure: a
  // server that is down when pi starts is normal, and /core use reports it on demand.
  pi.on("session_start", async (_event, ctx) => {
    try {
      await install();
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
