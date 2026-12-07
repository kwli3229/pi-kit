# Changelog

## [0.1.0] - 2026-12-07

- `/core`: flux3 core status and switch, backed by `flux3 core`. Completions list core
  candidates from `flux3 core --list` through a 30s stale-while-revalidate cache.
- Library: config, runner, catalog parsing, cache, and `defineCommand`.
