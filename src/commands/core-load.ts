/**
 * /core-load — put a flux3 stack behind pi's own model id, hot, with no models.json edit.
 *
 *   /core-load          hot-swap: the id pi already uses (core) now means the resident core
 *   /core-load <t>      hot-swap that stack under the id pi already uses
 *   /core-load new <t>  add it as its own provider entry instead (default provider id)
 *   /core-load forget   drop any registration this command made
 *   /core-load help     usage
 *
 * The swap registers one provider whose single model carries the id pi is already selecting, so
 * `/model`, Ctrl+P, and the status line keep reading `core` while the endpoint behind it changes.
 * A provider registration takes effect without a reload and dies with the process; models.json is
 * never touched, so the configured default survives untouched.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { defineCommand } from "../define.ts";
import { server } from "../lib/server.ts";
import {
  CORE_PROVIDER_ID,
  loadedLine,
  residentRow,
  toChatModel,
  toProviderConfig,
  type ModelOptions,
} from "../lib/pi-model.ts";
import { resolveTarget, type StackRow } from "../lib/stacks.ts";

const USAGE = `flux3 stack as a pi model, hot

  /core-load           the id pi uses now (core) means the resident core
  /core-load <target>  that stack instead: id, alias, or unique prefix
  /core-load new <t>   add it as its own entry instead of taking the id
  /core-load forget    drop what this command registered
  /core-load help      this text

Nothing is written to models.json; the swap lives in this pi process.`;

/** Providers this command may register or replace, in preference order. */
/**
 * Provider ids this command may place a model under. `flux3-maya` is where the configured
 * `core` lives; taking it over is the point of the hot swap, and a registration replaces that
 * provider's model list for this process only.
 */
const SWAP_TARGETS = ["flux3-maya", CORE_PROVIDER_ID];

type ModelLike = { id: string; provider?: string };

export default function coreLoadCommand(pi: ExtensionAPI): void {
  const { client, catalog } = server();

  const options = (): ModelOptions => ({
    maxTokens: positiveInt(process.env.PI_KIT_CORE_MAX_TOKENS),
    name: process.env.PI_KIT_CORE_MODEL_NAME,
  });

  /** The model id to hand out: what pi is selecting now, else `core`. */
  /** The model id to hand out: what pi is selecting now, else `core`. */
  const swapId = (modelId: string | undefined): string => modelId?.trim() || "core";

  function registerAt(providerId: string, modelId: string, row: StackRow, baseUrl: string): string {
    pi.registerProvider(providerId, {
      ...toProviderConfig(baseUrl, row, options()),
      models: [{ ...toChatModel(row, options()), id: modelId }],
    });
    return loadedLine(providerId, { ...row, id: modelId }, options());
  }

  defineCommand(pi, {
    name: "core-load",
    description: "hot-swap the flux3 stack behind pi's model id, no models.json edit",
    complete: async (prefix) => {
      const rows: StackRow[] = await catalog.get();
      const items = rows
        .filter((row) => row.id.startsWith(prefix) && row.role === "core")
        .map((row) => ({ value: row.id, label: `${row.id}${row.loaded ? " (loaded)" : ""}` }));
      const keywords = ["forget", "help", "new"]
        .filter((word) => word.startsWith(prefix))
        .map((word) => ({ value: word, label: word === "forget" ? "drop the registration" : word }));
      const all = [...keywords, ...items];
      return all.length > 0 ? all : null;
    },
    handler: async (args, ctx) => {
      if (args === "help" || args === "-h") {
        ctx.ui.notify(USAGE, "info");
        return;
      }

      if (args === "forget") {
        for (const providerId of SWAP_TARGETS) pi.unregisterProvider(providerId);
        ctx.ui.notify(`dropped ${SWAP_TARGETS.join(" and ")}`, "info");
        return;
      }

      const asNew = args.startsWith("new ") || args.startsWith("new\t");
      const target = asNew ? args.slice(3).trim() : args.trim();

      const rows = await client.models();
      const runtime = await client.runtime();
      const row = target === "" || target === "core"
        ? residentRow(rows, runtime)
        : resolveTarget(rows, target, runtime.core);
      if (!row) {
        ctx.ui.notify(`no resident core to load (${runtime.mode ?? "unknown mode"})`, "error");
        return;
      }

      const baseUrl = client.baseUrl();

      // `new` keeps the stack's own id under the kit's provider, leaving pi's id alone.
      if (asNew) {
        const line = registerAt(CORE_PROVIDER_ID, row.id, row, baseUrl);
        catalog.invalidate();
        const model = ctx.modelRegistry?.find(CORE_PROVIDER_ID, row.id) as ModelLike | undefined;
        ctx.ui.notify(
          model
            ? `${line} — select it with /model`
            : `${line} — registered; pi has not published it yet, try /model`,
          model ? "info" : "warning",
        );
        return;
      }

      // Hot swap: take the id pi is already selecting, so nothing visible changes but the endpoint.
      const modelId = swapId(ctx.model?.id);
      for (const providerId of SWAP_TARGETS) registerAt(providerId, modelId, row, baseUrl);
      catalog.invalidate();

      const line = loadedLine(SWAP_TARGETS[0]!, { ...row, id: modelId }, options());
      ctx.ui.notify(
        `${line} — ${modelId} now means ${row.id} (hot, this pi process only)`,
        "info",
      );
    },
  });

  // Put the resident core behind pi's own id at startup, so `/model` reads `core` and it means
  // whatever is resident. Quiet on failure: a server that is down at boot is normal.
  pi.on("session_start", async (_event, ctx) => {
    try {
      const rows = await client.models();
      const runtime = await client.runtime();
      const row = residentRow(rows, runtime);
      if (!row) return;
      const modelId = swapId(ctx.model?.id);
      const baseUrl = client.baseUrl();
      for (const providerId of SWAP_TARGETS) registerAt(providerId, modelId, row, baseUrl);
    } catch {
      // A server that is not up yet is normal at startup; the command reports it on demand.
    }
  });
}

function positiveInt(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}