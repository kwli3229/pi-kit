/**
 * /core — flux3 core status and switch.
 *
 *   /core          show the resident core
 *   /core <t>      switch by stack id, alias, or unique prefix
 *   /core help     usage
 *
 * All decisions belong to `flux3 core`; this file only runs it and shows the result.
 * No model call happens: pi dispatches extension commands before the agent sees input.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { defineCommand } from "../define.ts";
import { createCache } from "../lib/cache.ts";
import { parseCatalog, toCompletions } from "../lib/catalog.ts";
import { config } from "../lib/config.ts";
import { createRunner } from "../lib/runner.ts";

const CORE_ROLE = "core";
const MAX_COMPLETIONS = 50;

export default function coreCommand(pi: ExtensionAPI): void {
  const settings = config();
  const runner = createRunner(settings);
  const catalog = createCache(
    async () => parseCatalog(await runner.run(["flux3", "core", "--list"]), { role: CORE_ROLE }),
    { ttlMs: settings.catalogTtlMs },
  );

  defineCommand(pi, {
    name: "core",
    description: "flux3 core: /core status, /core <stack-or-prefix> switch, /core help",
    complete: async (prefix) => {
      const items = toCompletions(await catalog.get(), { prefix, limit: MAX_COMPLETIONS });
      return items.length > 0 ? items : null;
    },
    handler: async (target, ctx) => {
      // A swap reloads weights and takes minutes; say so before blocking on it.
      ctx.ui.notify(target ? `switching to ${target} …` : "reading core …", "info");
      const output = await runner.run(["flux3", "core", ...(target ? [target] : [])]);
      if (target) catalog.invalidate(); // residency changed; re-read the catalog
      ctx.ui.notify(output || "(no output)", "info");
    },
  });
}