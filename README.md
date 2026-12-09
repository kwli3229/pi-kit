# pi-kit

A collection of pi slash commands. Each command is deterministic: it reads state, acts, and shows
the result, with no model call. pi dispatches extension commands before the agent sees input, so
`/core` costs nothing to run: pi dispatches it before the agent sees input.

## Commands

| Command | What it does |
|---|---|
| `/core` | Show the resident flux3 core: `core=<id> mode=… residency=… leases=…` |
| `/core <model>` | Switch: make that stack resident, by id, alias (`qwen4-core`, `inkling-core`), or unique prefix. Blocks while weights reload, then prints the confirmed line. |
| `/core use` | Probe the server, point pi's inference at the core endpoint, and select it for the session. Quick fire, no argument, nothing written to disk. |
| `/core help` | Usage for the underlying CLI |
| `/copy-block` | Copy a code block out of pi's recent replies to the clipboard — from our `@joelazar/pi-copy-block` dependency, not a local implementation. Reads the last ten replies and grabs every fenced code block and every `bash` tool-call argument. One match goes straight to the clipboard; several open a picker with a preview pane. |

Tab-completion lists core candidates as `id — kind/role (loaded)`.

`/copy-block` is provided by the pinned `@joelazar/pi-copy-block` dependency, not by pi-kit itself.

## Bundled extensions

The kit is the setup: one `pi install` and the machine has every extension and skill it runs on.
Pi pulls the `dependencies` below and loads each one from its `node_modules` resource path, so
nothing is installed one package at a time.

| Package | What arrives | Declared as |
|---|---|---|
| `@joelazar/pi-copy-block` | `/copy-block` | extension |
| `pi-herdr-bridge` | Herdr waiting-for-user state for pi's blocking prompts | extension |
| `pi-herdr-agents` | asynchronous subagents in Herdr, optional git worktrees | extension + skill |
| `pi-better-edit` | hash-anchored `read` / `edit` / `undo_last_edit` | extension |
| `pi-linter` | inline input linter above the editor | extension |
| `pi-btw` | `/btw` side conversations | extension + skill |
| `pi-intercom` | session-to-session messaging | extension + skill |
| `@tintinweb/pi-subagents` | `Agent` / `SubagentWorkflow` / result + steer tools | extension + skill |
| `@lucascardozo/pi-edit-guard` | guards malformed edits before they land | extension |
| `pi-web-access` | `web_search` / `fetch_content` / `source_check` and friends | extension |
| `pi-context-view` | `/context` usage map and `/context injections` | extension |
| `@ff-labs/pi-fff` | `ffgrep` / `fffind`, frecency-ranked search | extension |

Skills are declared too, so a bundled package keeps the skills it shipped with — a `node_modules`
resource path loads exactly the file it names, and nothing else.

**One owner per tool.** Pi refuses a second extension that registers a tool name already taken, and
the loser is skipped with an error at startup. So a package the kit bundles must not also be a
personal or project install: drop it from `~/.pi/agent/settings.json` (or `.pi/settings.json`), and
let the kit be the single source. Check with `pi --help`, which loads every extension and prints
each conflict; a clean run means one owner each. `test/manifest.test.ts` fails when a declared
resource path is missing or when a bundled extension has no dependency behind it.

A machine that installed extensions one at a time and then installed the kit is in exactly that
state, and the dedupe script finds the wreckage:

```bash
npm run dedupe           # plan: what to retire, from personal and project settings
npm run dedupe:apply     # pi remove each one
npm run dedupe -- --agent-dir ~/.config/pi
```

It reports two shapes. An `npm:` install the kit also bundles is retired — the kit's copy owns the
tool. And a package declared twice through sources pi treats as distinct — a local path beside a git
source for the same kit — is *reported, not removed*, because which copy to keep is your call; it
exits non-zero so a script can gate on it. `pi remove` matches on the resolved path, so the script
hands it absolute forms. The plan itself is `src/lib/dedupe.ts`, tested without pi or a disk.

Packages outside the kit are left alone: `pi-ocr` and `pi-rtk-optimizer` are
deliberately not bundled, so a personal install of them stands.

**Peer ranges.** Host-provided packages — `@earendil-works/pi-ai`, `pi-agent-core`,
`pi-coding-agent`, `pi-tui`, `typebox` — stay in `peerDependencies` at `"*"` and out of
`dependencies`. A physical copy of one can bypass pi's module mapping and create duplicate classes
and registries.

## What the kit owns

The kit keeps the parts of a setup that are yours, not a vendor's, next to the code that uses them:

```text
src/commands/    slash commands, including /core
src/extensions/  extensions written for this setup — taskpad (the taskpad tool, /tasks),
                  fff-defaults (no home-directory scan; see below)
```

`src/` is declared in the manifest, so it loads wherever the kit is installed and travels with it.
Two things stay outside on purpose:

- `~/.pi/agent/extensions/herdr-agent-state.ts` — Herdr installs it and overwrites it on update.
- `~/.pi/agent/skills/ax` — a symlink into `~/.agents/skills/ax`, shared with other agents. Copying
  it here would fork a skill that is meant to have one copy.

### No home-directory scan

`src/extensions/fff-defaults.ts` writes `enableHomeDirScanning: false` into `pi-fff.json` in the
agent dir, so a session launched from `$HOME` does not index everything under it. fff's own default
for that key is `true`, and it warns about the consequence and offers three ways out; the kit takes
one of them instead of leaving the warning as the setup's answer.

It is a default, not an override:

- A value you set is never rewritten, `true` or `false`.
- Every other key in the file is preserved — fff rejects an unknown key outright, so the merge only
  ever adds the one.
- A file that is not valid JSON is left alone rather than rewritten, because fff refuses it anyway
  and a silent fix would bury the error.

The write happens when the extension loads, so it lands on the session after the first.
`PI_CODING_AGENT_DIR` is honoured, matching how fff resolves its own data dir. The plan is
`src/lib/fff-defaults.ts`, pure, so `test/fff-defaults.test.ts` covers it without a disk.

## Install

The bundled extensions in the table above are `dependencies`, so they arrive with the source and
need no second command.
```bash
pi install git:github.com/kwli3229/pi-kit     # personal
pi install git:github.com/kwli3229/pi-kit -l  # this project only, after trust
pi install ../pi-kit                     # local path, no copy — the dev loop
pi -e git:github.com/kwli3229/pi-kit          # one-shot, nothing saved
```

Take a subset by naming the files in settings:

```json
{ "packages": [ { "source": "git:github.com/kwli3229/pi-kit",
                  "extensions": ["src/commands/core.ts"] } ] }
```

## Configuration

Everything has a working default, so no setup is needed on the server or on another machine of
the tailnet. The kit keeps a **chain of base URLs** and tries them in order until one answers:

1. `PI_KIT_FLUX3_BASE` (or `FLUX3_BASE_URL`), when set
2. `PI_KIT_FLUX3_HOST`, when set
3. the server's MagicDNS name, `http://ymarch.taildec51.ts.net:3333` — the default that makes a
   clone anywhere on the tailnet work untouched
4. the server's tailnet address, `http://100.64.235.68:3333` — `DEFAULT_SERVER_IP`, for a machine
   whose Tailscale is not handling DNS, so the name above cannot resolve
5. this machine's own tailnet address, discovered from its interfaces
6. `http://127.0.0.1:3333`

The first that answers is cached for the process. Only a refused or unresolvable connection moves
the chain on; a slow server is reported as a timeout instead of being walked past. When nothing
answers, the error names every address tried.

| Variable | Default | Meaning |
|---|---|---|
| `PI_KIT_FLUX3_BASE` (or `FLUX3_BASE_URL`) | — | Full stack server URL. Overrides the chain's head; the rest stay as fallbacks |
| `PI_KIT_FLUX3_HOST` | `ymarch.taildec51.ts.net` | Server host, with or without a port. Use the MagicDNS name, not a short name: `/etc/hosts` shadows DNS, and the server maps its own short name to loopback |
| `PI_KIT_FLUX3_PORT` | `3333` | Port when neither of the above carries one |
| `PI_KIT_TIMEOUT_MS` | `930000` | Ceiling for one operation, including a server-side swap |
| `PI_KIT_CATALOG_TTL_MS` | `30000` | How long completions stay fresh before a background refresh |

No subprocesses: the kit is node `fetch` against the same HTTP API `flux3 core` uses.

## Using pi from another machine

The server binds its tailnet address, not loopback, so `127.0.0.1` never answers — not from a peer,
and not on the server itself. The chain therefore leads with the MagicDNS name: a clone on any
tailnet machine resolves it with nothing set, and it follows the server if the address changes.

The address behind it, `DEFAULT_SERVER_IP`, is for the peer whose Tailscale is not handling DNS and
so cannot resolve that name. The two candidates further back are weak there by construction —
`tailscaleIpv4()` reports the *local* machine, which on a peer is not the server, and loopback is
dead as above — so naming the address is what makes such a machine work. It goes stale if the
server's tailnet address changes; fix DNS, or set `PI_KIT_FLUX3_BASE`, rather than editing it. When
nothing answers, the failure message names every address tried.

## Loading the core on a machine with no `models.json`

A pi on another machine may have no `flux3` provider configured at all. `/core use` fixes that
without touching a file: it registers the provider behind the model id pi already uses (`core`),
pointing at the server the kit reached, and republishes it on every model refresh.

`/core use` probes the server once, then registers. The probe is what makes the confirmation true:
the base URL is known to answer before pi is pointed at it, and the resident core's advertised
`context_length` sizes the model. If nothing answers within five seconds it still installs — so a
machine can queue work — but the line says the address is **unverified** rather than implying it was
reached.

Nothing is stack-specific. The server proxies `model: "core"` to whatever stack is resident, so pi
sends the same id before and after a `/core <model>` switch and **displays `core`** rather than the
stack's long id. The registration takes effect at once, is republished on every model refresh, and
is not written to disk; a `/core <model>` switch re-probes so the new core sizes it.
`PI_KIT_CORE_MODEL_NAME` and `PI_KIT_CORE_MAX_TOKENS` override the label and the output ceiling.

It also selects the model, so the session is inference-ready rather than merely configured. When pi
will not take the selection — no configured credentials for the provider, or the catalogue has not
published the registration yet — the line says which, and `/model` is the fallback. A refresh of the
catalogue is attempted first, under a five-second ceiling, so a registration made moments ago still
lands.

```text
/core          quick lookup — core=<id> mode=… residency=… leases=…
/core <model>  switch: make that stack resident (id, alias, or unique prefix)
/core use      probe, point pi at the core endpoint, and select it
/core help     usage
```

`/core use` also runs on `session_start`, so a machine that opens pi with the server up has `core`
already wired. `models.json`, when there is one, still sets the default a new session starts on. Context window comes from the stack's advertised `context_length`; pi models
take text and image, so a stack serving video or audio loses those.

`PI_KIT_CORE_MAX_TOKENS` and `PI_KIT_CORE_MODEL_NAME` override the output ceiling and display name.

## Layout

```text
src/commands/   one file per slash command; each default-exports a register function
src/extensions/ extensions written for this setup — taskpad, fff-defaults
src/lib/        client (HTTP), stacks (pure), cache (TTL), config (env), dedupe, fff-defaults
src/define.ts   defineCommand(): registration boilerplate and error handling
scripts/        kit-dedupe.mjs: retire the installs the kit supersedes
test/           node:test; lib modules are pure, so no pi runtime or server needed
```

The split keeps the testable parts free of I/O: `stacks.ts` and `cache.ts` are pure and
covered by fixtures; `client.ts` takes an injected fetch; only `commands/*.ts` touch pi.

## Develop

```bash
npm install
npm test              # node --test, type stripping, no build step
npm run typecheck     # tsc --noEmit
pi install ../pi-kit  # then /reload in a running pi
```

See [docs/authoring.md](docs/authoring.md) for adding a command.