# Changelog

## [0.1.1] - 2026-12-07

- Resolve the `uv` binary instead of assuming PATH: `PI_KIT_UV` override, then `~/.local/bin`,
  `~/.cargo/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`, and a PATH extended with
  those directories. Fixes `spawn uv ENOENT` when pi is launched from a minimal environment.
- A spawn that never starts now reports "uv not found on PATH; set PI_KIT_UV to its full path".

## [0.1.0] - 2026-12-07

- `/core`: flux3 core status and switch, backed by `flux3 core`. Completions list core
  candidates from `flux3 core --list` through a 30s stale-while-revalidate cache.
- Library: config, runner, catalog parsing, cache, and `defineCommand`.
