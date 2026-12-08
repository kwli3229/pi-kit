/**
 * Which configured packages a kit install supersedes.
 *
 * Pi gives a tool name one owner: a second extension that registers a taken tool or flag is
 * skipped with an error at startup. A kit that bundles an extension therefore cannot share a
 * machine with a personal or project install of the same package. This module decides which
 * declarations to remove; the CLI in `scripts/kit-dedupe.mjs` only carries that out.
 *
 * Pure on purpose — a resolver is injected, so the plan can be tested without pi or a disk.
 */

/** The npm name a package declaration points at, or null when it is not an npm one. */
export function npmPackageName(source: string): string | null {
  return source.startsWith("npm:") ? source.slice("npm:".length) : null;
}

export interface DedupePlan {
  /** Declarations to remove: a personal or project install of something the kit bundles. */
  remove: string[];
  /** npm installs left alone, because the kit does not bundle them. */
  keep: string[];
}

/**
 * Split configured packages into those the kit supersedes and those it does not. Only npm
 * declarations count: a local or git path is another kit, and `duplicateKits` handles that.
 */
export function planDedupe(packages: string[], bundled: Iterable<string>): DedupePlan {
  const names = new Set(bundled);
  const remove: string[] = [];
  const keep: string[] = [];
  for (const source of packages) {
    const name = npmPackageName(source);
    if (name === null) continue;
    (names.has(name) ? remove : keep).push(source);
  }
  return { remove, keep };
}

/**
 * Declarations that name the same package twice, through sources pi treats as distinct: an npm
 * spec beside a local path or a git source for one package. Pi keys a local package by resolved
 * path and a git package by repo URL, so both load and every tool they register collides — a
 * local kit next to a git kit, or an npm package next to the kit that bundles it. `nameOf` maps a
 * declaration to the package name found on disk; null when it cannot be read.
 */
export function conflictingCopies(
  packages: string[],
  nameOf: (source: string) => string | null,
): Array<{ name: string; sources: string[] }> {
  const groups = new Map<string, string[]>();
  for (const source of packages) {
    const name = nameOf(source);
    if (name === null) continue;
    const group = groups.get(name) ?? [];
    group.push(source);
    groups.set(name, group);
  }
  return [...groups.entries()]
    .filter(([, sources]) => sources.length > 1)
    .map(([name, sources]) => ({ name, sources }));
}