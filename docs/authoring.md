# Adding a command

1. **Decide whether it belongs here.** A command is right for pi-kit when a CLI can answer it
   and the output is worth printing verbatim. If the answer needs judgement, write a prompt
   template or a skill instead — those go through the model, this does not.

2. **Put the logic in the CLI, not the extension.** `src/commands/*.ts` should be argument
   trimming plus `ctx.ui.notify`. Anything reusable goes in `src/lib/` so it can be tested
   without pi or a live server.

3. **Create `src/commands/<name>.ts`:**

   ```ts
   import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
   import { defineCommand } from "../define.ts";
   import { config } from "../lib/config.ts";
   import { createClient } from "../lib/client.ts";

   export default function jobsCommand(pi: ExtensionAPI): void {
     const client = createClient(config());
     defineCommand(pi, {
       name: "jobs",
       description: "flux3 job queue",
       handler: async (args, ctx) => {
         const jobs = await client.get<{ jobs: unknown[] }>("/v1/jobs");
         ctx.ui.notify(`${jobs.jobs.length} jobs`, "info");
       },
     });
   }
   ```

   The default export is what pi calls. The filename does not have to match the command name.

4. **Add completions only if the argument space is enumerable.** Return `null` for no matches;
   pi shows nothing rather than an empty box.

   ```ts
   complete: async (prefix) => {
     const items = toCompletions(await cache.get(), { prefix, limit: 50 });
     return items.length > 0 ? items : null;
   },
   ```

5. **Invalidate the cache when the command changes state.** A switch, a load, a delete — anything
   that makes a cached list wrong should call `cache.invalidate()` before notifying.

6. **Test the pure parts.** Parsing, filtering, cache expiry and config defaults all belong in
   `test/`. Run `npm test` and `npm run typecheck`; CI runs both.

7. **Long operations.** Announce before blocking (`ctx.ui.notify("switching to X …")`) so the
   user knows the command is alive, and never report success from an HTTP status — confirm by
   reading state back.

8. **Bump `version` in `package.json`** and add a `## [x.y.z]` section to `CHANGELOG.md`. Pi only
   re-shows the changelog when the version increases.