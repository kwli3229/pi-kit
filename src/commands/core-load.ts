/**
 * /core-load — make the resident flux3 core a model pi can select.
 *
 *   /core-load          register the resident core and switch this session to it
 *   /core-load <t>      register that stack instead (id, alias, or unique prefix)
 *   /core-load forget   remove the registration
 *   /core-load help     usage
 *
 * pi's provider registration takes effect without a reload, so the model appears in /model
 * straight away. The registration lives in this process only: models.json still decides what
 * new sessions start on, and this command does not touch it.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { defineCommand } from "../define.ts";
import { server } from "../lib/server.ts";
import {
  CORE_PROVIDER_ID,
  loadedLine,
  residentRow,
  toProviderConfig,
  type ModelOptions,
} from "../lib/pi-model.ts";
import { resolveTarget, type StackRow } from "../lib/stacks.ts";

const USAGE = `flux3 core as a pi model

  /core-load          register the resident core, then select it for this session
  /core-load <target>  register that stack instead: id, alias, or unique prefix
  /core-load forget    drop the registration
  /core-load help      this text

The registration is per pi process; it does not edit models.json.`;

type ModelLike = { id: string; provider?: string };

export default function coreLoadCommand(pi: ExtensionAPI): void {
  const { client, catalog } = server();

  /** Positive integers from the environment, for the two knobs a stack may need. */
  const options = (): ModelOptions => ({
    maxTokens: positiveInt(process.env.PI_KIT_CORE_MAX_TOKENS),
    name: process.env.PI_KIT_CORE_MODEL_NAME,
  });

  function register(row: StackRow): string {
    pi.registerProvider(CORE_PROVIDER_ID, toProviderConfig(client.baseUrl(), row, options()));
    return loadedLine(CORE_PROVIDER_ID, row, options());
  }

  defineCommand(pi, {
    name: "core-load",
    description: "register the resident flux3 core as a pi model, then select it",
    complete: async (prefix) => {
      const rows: StackRow[] = await catalog.get();
      const items = rows
        .filter((row) => row.id.startsWith(prefix) && row.role === "core")
        .map((row) => ({ value: row.id, label: `${row.id}${row.loaded ? " (loaded)" : ""}` }));
      const keywords = ["forget", "help"].filter((word) => word.startsWith(prefix)).map((word) => ({
        value: word,
        label: word === "forget" ? "drop the registration" : "usage",
      }));
      const all = [...keywords, ...items];
      return all.length > 0 ? all : null;
    },
    handler: async (target, ctx) => {
      if (target === "help" || target === "-h") {
        ctx.ui.notify(USAGE, "info");
        return;
      }

      if (target === "forget") {
        pi.unregisterProvider(CORE_PROVIDER_ID);
        ctx.ui.notify(`dropped ${CORE_PROVIDER_ID}`, "info");
        return;
      }

      const rows = await client.models();
      const runtime = await client.runtime();

      // No argument: the resident core, which is what "the current endpoint" means here.
      const row = target === "" ? residentRow(rows, runtime) : resolveTarget(rows, target, runtime.core);
      if (!row) {
        ctx.ui.notify(`no resident core to load (${runtime.mode ?? "unknown mode"})`, "error");
        return;
      }

      const line = register(row);
      catalog.invalidate();

      const model = ctx.modelRegistry?.find(CORE_PROVIDER_ID, row.id) as ModelLike | undefined;
      if (!model) {
        ctx.ui.notify(`registered ${line}, but pi has not published it yet — try /model`, "warning");
        return;
      }

      const selected = await pi.setModel(model as Parameters<ExtensionAPI["setModel"]>[0]);
      ctx.ui.notify(
        selected
          ? `${line} — selected for this session`
          : `${line} — registered; select it with /model (no auth configured?)`,
        selected ? "info" : "warning",
      );
    },
  });

  // Registered once per session so the provider is there before the first /model, without
  // switching anything: /core-load with no argument is the one that selects.
  pi.on("session_start", async (_event, ctx) => {
    try {
      const rows = await client.models();
      const runtime = await client.runtime();
      const row = residentRow(rows, runtime);
      if (row) register(row);
    } catch {
      // A server that is not up yet is normal at startup; the command reports it on demand.
      void ctx;
    }
  });
}

function positiveInt(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}