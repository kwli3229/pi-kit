import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadConfig } from "../src/lib/config.ts";
import { createRunner } from "../src/lib/runner.ts";
import type { Spawn } from "../src/lib/runner.ts";

describe("loadConfig", () => {
  it("uses the repo env var and falls back to cwd", () => {
    assert.equal(loadConfig({ PI_KIT_FLUX3_REPO: "/srv/flux3" }).repo, "/srv/flux3");
    assert.equal(loadConfig({ PI_KIT_FLUX3_REPO: "   " }).repo, process.cwd());
    assert.equal(loadConfig({}).repo, process.cwd());
  });

  it("defaults the timeouts and ignores junk", () => {
    const defaults = loadConfig({});
    assert.equal(defaults.timeoutMs, 930_000);
    assert.equal(defaults.catalogTtlMs, 30_000);
    assert.equal(loadConfig({ PI_KIT_TIMEOUT_MS: "abc" }).timeoutMs, 930_000);
    assert.equal(loadConfig({ PI_KIT_TIMEOUT_MS: "-5" }).timeoutMs, 930_000);
    assert.equal(loadConfig({ PI_KIT_CATALOG_TTL_MS: "5000" }).catalogTtlMs, 5000);
  });
});

type Call = [string, string[], { cwd: string; timeout: number; maxBuffer: number }];

function stubSpawn(result: { stdout?: string; error?: Error }): { spawn: Spawn; calls: Call[] } {
  const calls: Call[] = [];
  const spawn: Spawn = async (file, args, options) => {
    calls.push([file, args, options]);
    if (result.error) throw result.error;
    return { stdout: result.stdout ?? "" };
  };
  return { spawn, calls };
}

describe("createRunner", () => {
  it("runs uv with the configured repo, timeout and buffer", async () => {
    const settings = loadConfig({ PI_KIT_FLUX3_REPO: "/srv/flux3", PI_KIT_TIMEOUT_MS: "5000" });
    const { spawn, calls } = stubSpawn({ stdout: "  core=abc\n" });
    const output = await createRunner(settings, { spawn }).run(["flux3", "core"]);

    assert.equal(output, "core=abc"); // trimmed for printing
    assert.deepEqual(calls[0], [
      "uv",
      ["run", "--no-sync", "flux3", "core"],
      { cwd: "/srv/flux3", timeout: 5000, maxBuffer: 4 * 1024 * 1024 },
    ]);
  });

  it("returns stdout+stderr from a failed run instead of throwing", async () => {
    const settings = loadConfig({});
    const failure = Object.assign(new Error("exit 2"), {
      stdout: "'ink' is ambiguous: a, b",
      stderr: "hint",
    });
    const { spawn } = stubSpawn({ error: failure });
    const output = await createRunner(settings, { spawn }).run(["flux3", "core", "ink"]);
    assert.equal(output, "'ink' is ambiguous: a, b\nhint");
  });

  it("names the failure when a command produces nothing", async () => {
    const { spawn } = stubSpawn({ error: new Error("spawn uv ENOENT") });
    const output = await createRunner(loadConfig({}), { spawn }).run(["flux3", "core"]);
    assert.equal(output, "command failed: spawn uv ENOENT");
  });
});