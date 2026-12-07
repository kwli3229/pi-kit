/**
 * Pure flux3 domain logic: turn API payloads into what a user reads, and a target string
 * into the stack row it means. No I/O, so every rule is a fixture test.
 */

export interface Runtime {
  core?: string;
  active?: string;
  mode?: string;
  core_residency?: string;
  leases?: number;
  [key: string]: unknown;
}

export interface StackForm {
  family?: string;
  context_length?: number;
}

export interface StackRow {
  id: string;
  kind?: string;
  role?: string;
  loaded?: boolean;
  aliases?: string[];
  /** Modalities the stack serves; pi models can only take text and image. */
  input_modalities?: string[];
  /** Tokens the stack accepts, as advertised by the server. */
  context_length?: number;
  form?: StackForm;
  [key: string]: unknown;
}

/** `core=<id> mode=core_ready residency=awake leases=0` */
export function runtimeLine(snapshot: Runtime): string {
  const core = snapshot.core || snapshot.active || "-";
  const mode = snapshot.mode ?? "-";
  const residency = snapshot.core_residency ?? "-";
  const leases = snapshot.leases ?? "-";
  return `core=${core} mode=${mode} residency=${residency} leases=${leases}`;
}

export class TargetError extends Error {}

/**
 * Match a stack by exact id, alias, or unique prefix. `core` means the resident core.
 * The server does no prefix matching, so this happens client-side.
 */
export function resolveTarget(
  rows: StackRow[],
  target: string,
  currentCore?: string,
): StackRow {
  const wanted = target === "core" && currentCore ? currentCore : target;
  const exact = rows.find(
    (row) => row.id === wanted || (row.aliases ?? []).includes(wanted),
  );
  if (exact) return exact;

  const prefix = rows.filter((row) => row.id.startsWith(wanted));
  if (prefix.length === 0) throw new TargetError(`no stack matches '${target}'`);
  if (prefix.length > 1) {
    const ids = prefix.map((row) => row.id).join(", ");
    throw new TargetError(`'${target}' is ambiguous: ${ids}`);
  }
  return prefix[0]!;
}

/** Endpoint for a stack: core candidates swap residency, everything else loads on demand. */
export function swapEndpoint(row: StackRow): "/v1/core/switch" | "/v1/stacks/load" {
  return row.role === "core" ? "/v1/core/switch" : "/v1/stacks/load";
}

/** Has the server confirmed the swap? Never trust the HTTP status alone. */
export function isConfirmed(
  row: StackRow,
  runtime: Runtime,
  rows: StackRow[],
): boolean {
  if (row.role === "core") {
    const active = runtime.core || runtime.active;
    return active === row.id;
  }
  return rows.some((item) => item.id === row.id && item.loaded === true);
}

/** `qwen4-35b-a3b-uncensored-nvfp4-basalt — chat/core (loaded)` */
export function stackLabel(row: StackRow): string {
  const kind = row.kind ?? "-";
  const role = row.role ?? "-";
  return `${row.id} — ${kind}/${role}${row.loaded ? " (loaded)" : ""}`;
}

export interface CompletionItem {
  value: string;
  label: string;
}

export interface CompleteOptions {
  prefix?: string;
  role?: string;
  limit?: number;
}

export function toCompletions(rows: StackRow[], options: CompleteOptions = {}): CompletionItem[] {
  const prefix = options.prefix ?? "";
  const filtered = rows.filter(
    (row) =>
      row.id.startsWith(prefix) &&
      (options.role === undefined || row.role === options.role) &&
      row.id.length > 0,
  );
  const limited = options.limit === undefined ? filtered : filtered.slice(0, options.limit);
  return limited.map((row) => ({ value: row.id, label: stackLabel(row) }));
}

export const USAGE = [
  "flux3 core — what is resident, what to switch to, what pi uses",
  "",
  "  /core          quick lookup: core=<id> mode=… residency=… leases=…",
  "  /core <model>  switch: make that stack resident, by id, alias (qwen4-core, inkling-core),",
  "                 or unique prefix",
  "  /core use      probe the server, point pi's inference at the core endpoint, and select it",
  "  /core help     this text",
  "",
  "A switch reloads weights and takes minutes; the command confirms by reading state back.",
  "Load takes effect at once and is not written to disk; models.json, when there is one, still",
  "sets the default a new pi session starts on.",
].join("\n");