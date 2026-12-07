# pi-kit

A collection of pi slash commands. Each command is deterministic: it reads state, acts, and shows
the result, with no model call. pi dispatches extension commands before the agent sees input, so
`/core` and `/core-load` cost nothing to run.

## Commands

| Command | What it does |
|---|---|
| `/core` | Show the resident flux3 core: `core=<id> mode=… residency=… leases=…` |
| `/core <target>` | Switch by stack id, alias (`core`, `qwen4-core`, `inkling-core`), or unique prefix. Blocks while weights reload, then prints the confirmed line. |
| `/core help` | Usage for the underlying CLI |
| `/core-load` | Hot-swap: the model id pi uses (`core`) now means the resident flux3 core |
| `/core-load <target>` | Hot-swap that stack in instead: id, alias, or unique prefix |
| `/core-load new <target>` | Add it as its own `flux3-core/<id>` entry instead |
| `/core-load forget` | Drop the registrations |

Tab-completion lists core candidates as `id — kind/role (loaded)`.

## Install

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
4. this machine's own tailnet address, discovered from its interfaces
5. `http://127.0.0.1:3333`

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

The server binds its tailnet address, not loopback, so `127.0.0.1` never answers from a peer. That
is why the chain leads with the MagicDNS name rather than an IP: a clone on any tailnet machine
resolves the same name, with nothing set, and keeps working if the server's tailnet IP changes.
If MagicDNS is off on the peer, the chain falls through to the discovered address and loopback,
and the failure message shows what was tried.

## Hot-swapping the model behind `core`

`/core-load` puts a flux3 stack behind **the model id pi is already using** — no `models.json`
edit, no restart. It registers the provider that id lives under (`flux3-maya`) with one model
carrying that same id, so `/model`, Ctrl+P, and the status line keep reading `core` while the
endpoint behind it changes:

```text
/core-load            core now means the resident core
/core-load inkling    core now means that stack, by alias or prefix
/core-load new qwen4  add it as its own flux3-core/<id> entry instead
/core-load forget     drop both registrations
```

The context window comes from the stack's advertised `context_length`, and modalities narrow to
what a pi model takes (text, image) — a stack serving video or audio loses those. The registration
takes effect without a reload and lives in this pi process only, so `models.json` still decides
what new sessions start on. It is applied on `session_start` too, meaning `/model` reads `core`
and it means whatever is resident; a server down at startup stays quiet.

`PI_KIT_CORE_MAX_TOKENS` and `PI_KIT_CORE_MODEL_NAME` override the output ceiling and display name.

## Layout

```text
src/commands/   one file per slash command; each default-exports a register function
src/lib/        client (HTTP), stacks (pure domain logic), cache (TTL), config (env)
src/define.ts   defineCommand(): registration boilerplate and error handling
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