/**
 * Pure catalog handling: parse the tab-separated rows a CLI prints, then filter and
 * label them for autocomplete. No I/O here, so every rule is a fixture test.
 */

export interface CatalogRow {
  id: string;
  kind: string;
  role: string;
  loaded: boolean;
}

export interface ParseOptions {
  /** Keep only rows whose role matches. Omit to keep every role. */
  role?: string;
}

/**
 * Parse `id<TAB>kind<TAB>role<TAB>loaded` lines.
 *
 * Lines without a tab are dropped: a failed command returns prose ("'ink' is ambiguous: …")
 * and prose must never become a fake completion entry.
 */
export function parseCatalog(text: string, options: ParseOptions = {}): CatalogRow[] {
  const seen = new Set<string>();
  const rows: CatalogRow[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.includes("\t")) continue;
    const [id = "", kind = "-", role = "-", loaded = ""] = trimmed.split("\t");
    if (!id || seen.has(id)) continue;
    if (options.role !== undefined && role !== options.role) continue;
    seen.add(id);
    rows.push({ id, kind, role, loaded: loaded.trim() === "loaded" });
  }
  return rows;
}

export interface FilterOptions {
  prefix?: string;
  role?: string;
  limit?: number;
}

export function filterRows(rows: CatalogRow[], options: FilterOptions = {}): CatalogRow[] {
  const prefix = options.prefix ?? "";
  const filtered = rows.filter(
    (row) =>
      row.id.startsWith(prefix) && (options.role === undefined || row.role === options.role),
  );
  return options.limit === undefined ? filtered : filtered.slice(0, options.limit);
}

/** `qwen4-35b-a3b-uncensored-nvfp4-basalt — chat/core (loaded)` */
export function formatLabel(row: CatalogRow): string {
  return `${row.id} — ${row.kind}/${row.role}${row.loaded ? " (loaded)" : ""}`;
}

export interface CompletionItem {
  value: string;
  label: string;
}

export function toCompletions(rows: CatalogRow[], options: FilterOptions = {}): CompletionItem[] {
  return filterRows(rows, options).map((row) => ({ value: row.id, label: formatLabel(row) }));
}