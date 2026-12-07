# Changelog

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
