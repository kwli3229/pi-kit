/**
 * Environment-driven settings, resolved once per process.
 *
 * Every knob has a working default so a fresh install needs no configuration; the env
 * vars exist for people who launch pi from outside the repo that owns the venv.
 */

export interface Config {
  /** Directory holding the tool's venv, where commands are spawned. */
  repo: string;
  /** Wall-clock ceiling for one command, including any long server-side swap. */
  timeoutMs: number;
  /** How long a catalog stays fresh before a background refresh. */
  /** How long a catalog stays fresh before a background refresh. */
  catalogTtlMs: number;
  /** Full path to the uv binary. Empty means: find it on PATH or in the usual places. */
  uvBin: string;
}

const DEFAULT_TIMEOUT_MS = 930_000; // flux3 core switches allow 900s; leave slack
const DEFAULT_CATALOG_TTL_MS = 30_000;

function positiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    repo: env.PI_KIT_FLUX3_REPO?.trim() || process.cwd(),
    timeoutMs: positiveInt(env.PI_KIT_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    catalogTtlMs: positiveInt(env.PI_KIT_CATALOG_TTL_MS, DEFAULT_CATALOG_TTL_MS),
    uvBin: env.PI_KIT_UV?.trim() ?? "",
  };
}

let cached: Config | undefined;

/** Process-wide config; tests call loadConfig() directly instead. */
export function config(): Config {
  return (cached ??= loadConfig());
}

/** Test and reload hook. */
export function resetConfig(): void {
  cached = undefined;
}