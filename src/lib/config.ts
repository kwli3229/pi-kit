/**
 * Environment-driven settings, resolved once per process.
 *
 * Everything has a working default. The base URL is a candidate chain, tried in order: an
 * explicit env URL, then PI_KIT_FLUX3_HOST, then the server's MagicDNS name, then the server's
 * tailnet address, then this machine's tailnet address, then loopback. The name is what makes a
 * clone on another tailnet machine work with nothing set — see DEFAULT_SERVER_HOST — and the
 * address behind it is what works when that machine's Tailscale is not handling DNS.
 */

import { networkInterfaces } from "node:os";

export interface Config {
  /** Base URL to try first, e.g. http://ymarch.taildec51.ts.net:3333 */
  baseUrl: string;
  /** Bases to try in order until one answers; the client caches the winner. */
  bases: string[];
  /** Wall-clock ceiling for one operation, including a server-side weight swap. */
  timeoutMs: number;
  /** How long a catalog stays fresh before a background refresh. */
  catalogTtlMs: number;
}

const DEFAULT_PORT = 3333;

/**
 * The flux3 server's MagicDNS name. Tailscale resolves it on every tailnet machine, so a
 * clone elsewhere reaches the server with no configuration, and an IP change does not break
 * it. Prefer it over a bare short name: /etc/hosts shadows DNS, and the server's own
 * /etc/hosts maps its short name to loopback. Override with PI_KIT_FLUX3_BASE.
 */
export const DEFAULT_SERVER_HOST = "ymarch.taildec51.ts.net";

/**
 * The server's tailnet address, as a default rather than a discovery result.
 *
 * The MagicDNS name above leads, so an address change recovers on its own — but a peer whose
 * Tailscale is not handling DNS cannot resolve the name at all, and the two candidates behind it
 * are dead there: the server binds its tailnet address, so loopback refuses even on the server
 * itself, and `tailscaleIpv4()` reports the *local* machine, which on a peer is not the server.
 * Naming the address is what makes such a peer work with nothing set. Override with
 * PI_KIT_FLUX3_BASE, or fix DNS; this goes stale if the server's tailnet address changes.
 */
export const DEFAULT_SERVER_IP = "100.64.235.68";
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

/** Host (with or without a port) to a base URL. */
function hostBase(host: string, port: number): string {
  const bare = host.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return `http://${bare.includes(":") ? bare : `${bare}:${port}`}`;
}

/**
 * Base URLs to try, best first, deduplicated. The first is the preferred one; the rest are
 * fallbacks the client walks when an address refuses the connection.
 */
export function baseCandidates(options: BaseUrlOptions = {}): string[] {
  const env = options.env ?? process.env;
  const port = options.port ?? positiveInt(env.PI_KIT_FLUX3_PORT, DEFAULT_PORT);
  const out: string[] = [];
  const push = (base: string): void => {
    const trimmed = base.replace(/\/+$/, "");
    if (!out.includes(trimmed)) out.push(trimmed);
  };

  const explicit = env.PI_KIT_FLUX3_BASE?.trim() || env.FLUX3_BASE_URL?.trim();
  if (explicit) push(explicit);

  const host = env.PI_KIT_FLUX3_HOST?.trim();
  if (host) push(hostBase(host, port));

  push(hostBase(DEFAULT_SERVER_HOST, port));

  push(hostBase(DEFAULT_SERVER_IP, port));

  const discovered = options.discovered === null ? undefined : (options.discovered ?? tailscaleIpv4());
  if (discovered) push(`http://${discovered}:${port}`);

  push(`http://127.0.0.1:${port}`);
  return out;
}

/** The preferred base URL: the first candidate. */
export function baseUrl(options: BaseUrlOptions = {}): string {
  return baseCandidates(options)[0]!;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const bases = baseCandidates({ env });
  return {
    baseUrl: bases[0]!,
    bases,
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