import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

/** Strip the leading "./" and any glob tail, so a directory or a file both resolve. */
function resourcePath(entry: string): string {
  const tail = entry.replace(/^\.\//, "").split(/[*?]/)[0] ?? "";
  return join(root, tail.replace(/\/$/, ""));
}

describe("package manifest", () => {
  it("declares every bundled extension and every dependency behind one", () => {
    const entries: string[] = [...(manifest.pi?.extensions ?? []), ...(manifest.pi?.skills ?? [])];
    const missing = entries.filter((entry) => !existsSync(resourcePath(entry)));
    assert.deepEqual(missing, [], "pi.errors on a declared path that is not on disk");
  });

  it("bundles the extensions it re-exports from node_modules", () => {
    const bundled = (manifest.pi?.extensions ?? []).filter((e: string) => e.includes("/node_modules/"));
    const names = bundled.map((entry: string) => {
      const rest = (entry.split("/node_modules/")[1] ?? "").split("/");
      return rest[0]?.startsWith("@") ? [rest[0], rest[1]].join("/") : (rest[0] ?? "");
    });
    for (const name of names) {
      assert.ok(manifest.dependencies?.[name], `${name} is loaded from node_modules but not a dependency`);
    }
    assert.ok(names.length >= 8, `expected the kit to bundle its extensions, found ${names.length}`);
  });

  it("keeps host-provided packages out of dependencies", () => {
    const host = ["@earendil-works/pi-ai", "@earendil-works/pi-agent-core", "@earendil-works/pi-coding-agent", "@earendil-works/pi-tui", "typebox"];
    for (const name of host) {
      assert.ok(!manifest.dependencies?.[name], `${name} is supplied by pi and must not be bundled`);
    }
    for (const [name, range] of Object.entries(manifest.peerDependencies ?? {})) {
      assert.equal(range, "*", `${name} should peer at "*"`);
    }
  });
});