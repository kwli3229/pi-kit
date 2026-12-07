# Changelog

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
