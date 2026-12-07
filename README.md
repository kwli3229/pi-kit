# pi-kit

A collection of pi slash commands. Each command is deterministic: it runs a CLI, shows the
result, and involves no model call. pi dispatches extension commands before the agent sees
input, so `/core` costs nothing to run.

## Commands

| Command | What it does |
|---|---|
| `/core` | Show the resident flux3 core: `core=<id> mode=… residency=… leases=…` |
| `/core <target>` | Switch by stack id, alias (`core`, `qwen4-core`, `inkling-core`), or unique prefix. Blocks while weights reload, then prints the confirmed line. |
| `/core help` | Usage for the underlying CLI |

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

Everything has a working default: the tailnet address is discovered, so no setup is needed.

| Variable | Default | Meaning |
|---|---|---|
| `PI_KIT_FLUX3_BASE` (or `FLUX3_BASE_URL`) | `http://<tailnet ip>:3333` | Stack server. Set it when discovery picks the wrong interface or the server is elsewhere |
| `PI_KIT_FLUX3_PORT` | `3333` | Port used when no base URL is set |
| `PI_KIT_TIMEOUT_MS` | `930000` | Ceiling for one operation, including a server-side swap |
| `PI_KIT_CATALOG_TTL_MS` | `30000` | How long completions stay fresh before a background refresh |

No subprocesses: the kit is node `fetch` against the same HTTP API `flux3 core` uses.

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