/**
 * Environment-driven settings, resolved once per process.
 *
 * Everything has a working default: the base URL is discovered from the tailnet interface,
 * so a fresh install needs no configuration.
 */

import { networkInterfaces } from "node:os";

export interface Config {
  /** flux3 base URL, e.g. http://100.64.235.68:3333 */
  baseUrl: string;
  /** Wall-clock ceiling for one operation, including a server-side weight swap. */
  timeoutMs: number;
  /** How long a catalog stays fresh before a background refresh. */
  catalogTtlMs: number;
}

const DEFAULT_PORT = 3333;
const DEFAULT_TIMEOUT_MS = 930_000; // flux3 core switches allow 900s; leave slack
const DEFAULT_CATALOG_TTL_MS = 30_000;

function positiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Tailscale's CGNAT range, 100.64.0.0/10. */
function tailscaleIpv4(): string | undefined {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family !== "IPv4") continue;
      const parts = address.address.split(".").map(Number);
      if (parts.length === 4 && parts[0] === 100 && parts[1]! >= 64 && parts[1]! <= 127) {
        return address.address;
      }
    }
  }
  return undefined;
}

export interface BaseUrlOptions {
  env?: NodeJS.ProcessEnv;
  port?: number;
  /** Tailnet IPv4 to use. Pass null to skip discovery and fall back to loopback. */
  discovered?: string | null;
}

export function baseUrl(options: BaseUrlOptions = {}): string {
  const env = options.env ?? process.env;
  const explicit = env.PI_KIT_FLUX3_BASE?.trim() || env.FLUX3_BASE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const port = options.port ?? positiveInt(env.PI_KIT_FLUX3_PORT, DEFAULT_PORT);
  const host =
    options.discovered === null
      ? undefined
      : (options.discovered ?? tailscaleIpv4());
  return `http://${host ?? `127.0.0.1`}:${port}`;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    baseUrl: baseUrl({ env }),
    timeoutMs: positiveInt(env.PI_KIT_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    catalogTtlMs: positiveInt(env.PI_KIT_CATALOG_TTL_MS, DEFAULT_CATALOG_TTL_MS),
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