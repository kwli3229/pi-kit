# Changelog


## [0.20.0] - 2026-12-09

A peer on the tailnet can only ever be reached by the MagicDNS name, and that is one candidate out
of five. Measured on the server: it binds `100.64.235.68:3333` and nothing else, so
`http://127.0.0.1:3333` refuses **there too**, and `tailscaleIpv4()` reports the local machine — on
a peer, the peer. So if that machine's Tailscale is not handling DNS, the chain has nothing left to
walk and `/core` fails with three dead addresses behind it.

- `DEFAULT_SERVER_IP = "100.64.235.68"`, pushed fourth: behind the MagicDNS name, so an address
  change still recovers by itself, and ahead of discovery and loopback, both of which are weak on a
  peer. A peer whose DNS is off now works with nothing set.
- Deduplicated against discovery, so the server itself does not list the address twice — two tests
  cover that, one for a peer's address and one for its own.
- The name still leads, and the constant is documented as what it is: a default that goes stale if
  the server's tailnet address changes. Fix DNS or set `PI_KIT_FLUX3_BASE` rather than editing it.
- README: the chain is six entries, and "Using pi from another machine" no longer claims the
  fallbacks rescue a peer without DNS — they do not.

## [0.19.0] - 2026-12-09

fff warns when pi starts from the home directory: indexing there means indexing everything under
`$HOME`, and it offers three ways to stop. The kit now picks one, so the answer is the setup's
rather than a per-session decision.

- `src/extensions/fff-defaults.ts` writes `enableHomeDirScanning: false` into `pi-fff.json` in the
  agent dir when the key is absent. fff's own schema default for that key is `true`.
- It is a default, not an override: a value the user set is never rewritten either way, every other
  key is preserved (fff rejects an unknown key outright), and a config that is not valid JSON is
  left alone rather than rewritten, since fff refuses it and a silent fix would bury the error.
- The plan is `src/lib/fff-defaults.ts` — pure, like `dedupe.ts` — so `test/fff-defaults.test.ts`
  covers creation, merge, user-set and unreadable without a disk. The extension does the I/O and
  never throws: a config it cannot write is one warning, not a failed registration.
- `PI_CODING_AGENT_DIR` is honoured, matching how fff resolves its own data dir, and the write is
  a rename so an interrupted one leaves the old file rather than a half config.

## [0.18.0] - 2026-12-09

The kit called itself the setup and left the second-most-used tools outside it. Across 170 sessions
`ffgrep` took 1544 calls and `fffind` 252 — behind only `bash`, `read` and `edit` — and both came
from a personal `npm:@ff-labs/pi-fff` install the kit never mentioned. A fresh machine got the kit
and lost them.

- Added as a dependency and loaded as an extension: `@ff-labs/pi-fff`. It ships no skills, so the
  `skills` list is untouched.
- `npm:@ff-labs/pi-fff` left `~/.pi/agent/settings.json` in the same step, through
  `npm run dedupe:apply`. Both copies register `ffgrep` and `fffind`, and a tool name has one owner:
  pi would have skipped one with an error at startup.
- The version is pinned by the kit now. `@ff-labs/fff-node` declares nine platform binaries as
  `optionalDependencies`, so a peer on another architecture pulls its own — 11 MiB for
  `fff-bin-linux-x64-gnu` here — and nothing is baked into the lockfile.

## [0.17.0] - 2026-12-09

`skills/orgwriter` described a delegation that never arrived: it fires "when orgagent delegates
writing craft to it", and `orgagent` is nowhere — not in the kit, not in a personal install, not in
any project. The skill was a description line in every session's skill list pointing at nothing.

- Removed `skills/orgwriter/` and the `./skills` declaration. `src/` is the kit's own resource now;
  the four `node_modules` skill paths are untouched, so bundled packages still keep the skills they
  shipped with.
- The manifest test only checks declared paths that exist, so a dangling `./skills` would have kept
  passing here and failed on a fresh clone, where git has no empty directory to carry. Removing the
  declaration is what makes the two agree.
- Re-add a `skills/` declaration when the kit ships a skill of its own again.

## [0.16.0] - 2026-12-09

The kit bundles ten extensions and nothing says what they cost. `pi-context-view` is the measuring
stick: it shows the context window by category and the injections — base prompt, tool definitions,
each extension's contributions — that are otherwise invisible.

- Added as a dependency and loaded as an extension: `pi-context-view`. `/context usage` draws the
  map, `/context injections` shows what each bundled package actually adds, `/context config`
  writes `~/.pi/agent/extensions/pi-context-view.json`.
- It adds nothing to the model context and registers no tool, so it competes with nothing. Its four
  peers are the `@earendil-works` packages the kit already declares; npm hoists them to one copy at
  1.8.0 and the lockfile shrinks.
- Nothing to dedupe: no personal or project install of it predates this, so the kit is the single
  source from the start.

## [0.15.0] - 2026-12-08

A bundled kit and the installs it supersedes collide: pi gives a tool name one owner and skips the
loser with an error at startup. `kit-dedupe` retires the superseded ones in one command, so a second
machine of the tailnet does not have to be fixed by hand.

- `scripts/kit-dedupe.mjs` plans and applies: `npm run dedupe` to see it, `npm run dedupe:apply` to
  run `pi remove`. Reads personal and project settings, and takes `--agent-dir` for a machine whose
  agent dir is not `~/.pi/agent` — `~/.config/pi` on macOS.
- Retires an `npm:` install the kit also bundles. Reports a package declared twice through sources
  pi treats as distinct — a local path beside a git source for one kit — and leaves the choice, with
  a non-zero exit for a script to gate on.
- The plan is `src/lib/dedupe.ts`: `planDedupe`, `conflictingCopies`, `npmPackageName`. Pure, with
  the name resolver injected, so seven tests cover it without pi or a disk.
- Packages outside the kit are untouched: `pi-ocr`, `@ff-labs/pi-fff` and `pi-rtk-optimizer` are not
  bundled, so a personal install of them stands.

## [0.14.0] - 2026-12-08

The kit now carries the whole setup, so `pi install` of one package replaces a list of personal
installs.

- Added as dependencies and loaded as extensions: `@lucascardozo/pi-edit-guard` and `pi-web-access`.
- They left `~/.pi/agent/settings.json` in the same step. Keeping both copies means pi skips one of
  them: a tool name has one owner.
- `pi-rtk-optimizer`, `@ff-labs/pi-fff` and `pi-ocr` are not part of the kit, and are not installed
  anywhere else either. Their tools — output compaction and command rewriting, `ffgrep`/`fffind`,
  `pi_ocr` — are simply gone; install them yourself if a project needs them.
- The kit's own pieces moved in with it: `src/extensions/taskpad.ts` (the `taskpad` tool and
  `/tasks`) and `skills/orgwriter`, both declared in the manifest. `taskpad.ts` gained the three
  guards its host project's `tsconfig.json` now demands — `noUncheckedIndexedAccess` on the org
  parse, and a result for an unknown tool action.
- Herdr's `herdr-agent-state.ts` and the `ax` skill symlink stay in `~/.pi/agent/`: Herdr overwrites
  the first, and the second is shared with other agents through `~/.agents/skills/`.

## [0.13.0] - 2026-12-08

The kit is a bundle: seven more extensions install with it and load from their `node_modules`
resource paths, so one `pi install` covers the set instead of seven.

- Added as dependencies and loaded as extensions: `pi-herdr-bridge`, `pi-herdr-agents`,
  `pi-better-edit`, `pi-linter`, `pi-btw`, `pi-intercom`, `@tintinweb/pi-subagents`.
- Their skills are declared too — `pi-herdr-agents`, `pi-btw`, `pi-intercom` and
  `@tintinweb/pi-subagents` — because a `node_modules` resource path loads only the file it names.
- One owner per tool: pi skips a second extension that registers a taken tool name. A package the
  kit bundles must therefore stop being a personal or project install, or the other copy is the one
  that fails to load.
- `test/manifest.test.ts` guards the manifest: every declared extension and skill path exists, every
  `node_modules` extension has a dependency behind it, and host-provided packages stay out of
  `dependencies`.

## [0.12.0] - 2026-12-08

`/copy-block` is now provided by the `@joelazar/pi-copy-block` dependency instead of a local
implementation.

- pi-kit declares `@joelazar/pi-copy-block` in `dependencies` and loads its extension from the
  `node_modules` resource path.
- `/copy-block` scans the last ten assistant replies and grabs every fenced code block and every
  `bash` tool-call argument. One match copies at once; several open a picker with a preview pane.
- The local `/copy-part` command is removed; `/copy-block` replaces it.

## [0.11.0] - 2026-12-08

`/core use` selects the model too, so a fresh pi is inference-ready in one command.

- After installing, `/core use` calls `pi.setModel()` on the model it registered. When the
  catalogue has not published it yet, one `modelRegistry.refresh()` is attempted first.
- The confirmation says how far it got: selected, registered-but-refused (pi found no configured
  credentials), or registered-but-unpublished. `/model` is the fallback in both cases.
- Selection happens only on the explicit command, not on `session_start`, so a session that already
  chose another provider keeps its choice.

## [0.10.0] - 2026-12-08

`/core use` is quick fire: probe once, then pi is inference-ready.

- One probe reads the catalog and runtime, so the base URL is verified before pi is pointed at it
  and the resident core's `context_length` sizes the model. Five-second ceiling.
- A probe that fails still installs, so a machine can queue work, but the confirmation says the
  address is unverified instead of implying it was reached.
- The registration needs no stack row: pi sends `core`, the server proxies it, and pi displays
  `core`. `/core <model>` re-probes after switching so the new core sizes pi's model.
- `probeCore()` is exported and total — it never throws, which is what makes the install unconditional.
- Startup installs the same way, quietly.

## [0.9.0] - 2026-12-08

The model pi displays is `core`, not the stack behind it.

- The registration's display name followed the resident stack's id, so pi drew a long stack name
  for a model it calls `core`. Both id and name are now pi's proxy name; `PI_KIT_CORE_MODEL_NAME`
  still overrides the label.
- `toModelName()` takes the id it labels rather than a stack row, so the label cannot drift from it.
- The `/core use` confirmation reports what pi shows and what it reaches:
  `flux3-maya/core — 786432 ctx, shown as core, proxied to <stack>`.

## [0.8.0] - 2026-12-08

`/core use` needs no per-stack naming: pi sends `core` and the server proxies it.

- The server already treats `model: "core"` as the resident stack — a completion asked for `core`
  comes back labelled with the resident stack's own id — so the registration keeps the id `core`
  whatever is loaded, and the row only supplies context window and modalities.
- Usage text and the confirmation now say what happens: pi sends `core`, the server proxies it.

## [0.7.0] - 2026-12-08

Renamed away from "hot": the kit loads a provider, nothing more.

- `lib/hot-swap.ts` is `lib/pi-provider.ts`; `hotSwap()` is `buildPiProvider()`, `HotSwap` is
  `PiProviderBinding`, `adopt()`/`currentSwap()` are `adoptBinding()`/`currentBinding()`.
- User-facing wording drops "hot" and "this pi process only": `/core use` loads the resident stack
  behind pi's model id at once, and the usage text says the load is not written to disk.
- "Swap" now means only a server-side residency switch; the pi-side act is a load.

## [0.6.0] - 2026-12-08

`/core use` loads the core, and `/core-load` is gone.

- `/core` keeps its three shapes in one command: lookup (no argument), switch (`/core <model>`),
  and `/core use`, which puts the resident stack behind pi's model id without editing `models.json`.
- The registration republishes on every model refresh (`refreshModels`), so a later `/core <model>`
  switch is visible to pi and `core` keeps meaning the resident stack.
- Works on a machine with no flux3 provider configured: the provider appears from the registration
  alone, so `/model` reads `core` with nothing in `models.json`.
- `lib/hot-swap.ts` holds the mapping and the swap in force; tested without a pi runtime.
- `src/commands/core-load.ts` removed — `/core use` covers it.

## [0.5.0] - 2026-12-08

`/core-load` hot-swaps the model behind pi's own id, with no `models.json` edit and no restart.

- Registers the provider that the session's model id lives under (`flux3-maya`) with a single
  model carrying that same id, so `/model`, Ctrl+P, and the status line keep reading `core` while
  the endpoint behind it changes. `/core-load <target>` swaps in another stack the same way.
- `/core-load new <target>` keeps the old behaviour as an opt-in: its own `flux3-core/<id>` entry.
- `/core-load forget` drops both registrations.
- `CommandContext` now carries the session's `model`, so the command can take over the id already
  in use instead of inventing one.

## [0.4.0] - 2026-12-08

`/core-load` makes the resident flux3 core a model pi can select.

- Reads the resident core, registers it with `pi.registerProvider()` as `flux3-core` from the
  stack's own advertised `context_length` and modalities, then selects it for the session. No
  reload, no `models.json` edit; the registration lives in the pi process.
- Also registers on `session_start`, so `/model` lists the resident core whenever the server was
  up. A server down at startup stays quiet.
- New `lib/pi-model.ts` holds the mapping (pure, fixture-tested) and `lib/server.ts` the shared
  client, so the provider points at the base that actually answered the chain.
- `PI_KIT_CORE_MAX_TOKENS` and `PI_KIT_CORE_MODEL_NAME` override the output ceiling and name.
- Pi models take text and image only, so video and audio modalities are dropped at registration.

## [0.3.0] - 2026-12-08

Zero-config from any machine on the tailnet. The base URL is now a chain the client walks,
instead of one address guessed from this machine's interfaces.

- Default is the server's MagicDNS name (`ymarch.taildec51.ts.net`), so a clone on a peer resolves
  the same server with nothing set and survives a tailnet IP change. Discovery of the local tailnet
  address stays behind it, then loopback.
- New `PI_KIT_FLUX3_HOST` sets the host with or without a port; `PI_KIT_FLUX3_BASE` still leads.
- `client.ts` tries bases in order and caches the one that answers. A refused or unresolvable
  connection moves on; a timeout does not, so a slow server is not mistaken for a missing one.
- Connection failures were bare `fetch failed` with no address. They now name every base tried and
  the cause behind it.
- `config.bases` exposes the chain; `baseUrl()` remains the preferred (first) entry.

## [0.2.0] - 2026-12-07

Breaking: the kit no longer spawns anything. It talks to the flux3 stack server over HTTP
from node, so `uv`, python and the venv are gone from the path.

- Removed `lib/runner.ts` and `PI_KIT_FLUX3_REPO`, `PI_KIT_UV`, `PI_KIT_TIMEOUT_MS`-as-spawn-timeout.
- `PI_KIT_FLUX3_BASE` (or `FLUX3_BASE_URL`) sets the server; otherwise the tailnet IPv4 in
  100.64.0.0/10 is discovered and port `PI_KIT_FLUX3_PORT` (default 3333) is used.
- New `lib/client.ts` (fetch, injected for tests) and `lib/stacks.ts` (pure: status line,
  target resolution by id/alias/prefix, endpoint choice, confirmation, completion labels).
- `/core help` prints usage from the kit instead of the CLI's help text.

## [0.1.1] - 2026-12-07

- Resolve the `uv` binary instead of assuming PATH. (Superseded by 0.2.0.)

## [0.1.0] - 2026-12-07

- `/core`: flux3 core status and switch. Completions list core candidates through a 30s
  stale-while-revalidate cache.
