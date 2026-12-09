import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { HOME_SCAN_KEY, planFffDefaults } from "../src/lib/fff-defaults.ts";
import { ensureFffDefaults, fffConfigPath } from "../src/extensions/fff-defaults.ts";

const dirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-kit-fff-"));
  dirs.push(dir);
  return dir;
}

after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("planFffDefaults", () => {
  it("creates the config when there is none", () => {
    const plan = planFffDefaults(undefined);
    assert.equal(plan.changed, true);
    assert.equal(plan.reason, "created");
    assert.deepEqual(JSON.parse(plan.contents ?? ""), { [HOME_SCAN_KEY]: false });
  });

  it("adds the default and keeps every other key", () => {
    const plan = planFffDefaults('{"mode": "tools-only", "followSymlinks": true}\n');
    assert.equal(plan.reason, "defaulted");
    assert.deepEqual(JSON.parse(plan.contents ?? ""), {
      mode: "tools-only",
      followSymlinks: true,
      [HOME_SCAN_KEY]: false,
    });
  });

  it("never rewrites a value the user set, either way", () => {
    for (const value of ["true", "false"]) {
      const plan = planFffDefaults(`{"${HOME_SCAN_KEY}": ${value}}`);
      assert.equal(plan.changed, false, `${value} is the user's`);
      assert.match(plan.reason, /^user-set/);
    }
  });

  it("leaves a config it cannot read alone rather than hiding the error", () => {
    // fff throws on bad JSON and on an unknown key; rewriting would bury both.
    for (const existing of ["{", "[]", '"text"', "null"]) {
      const plan = planFffDefaults(existing);
      assert.equal(plan.changed, false, existing);
      assert.match(plan.reason, /^left-alone/);
    }
  });

  it("writes two-space JSON with a trailing newline", () => {
    assert.equal(planFffDefaults(undefined).contents, '{\n  "enableHomeDirScanning": false\n}\n');
  });
});

describe("ensureFffDefaults", () => {
  it("writes once and then holds", () => {
    const dir = tempDir();
    assert.deepEqual(ensureFffDefaults(dir), { written: true, file: fffConfigPath(dir), reason: "created" });
    const second = ensureFffDefaults(dir);
    assert.equal(second.written, false);
    assert.match(second.reason, /^user-set/);
    assert.equal(fs.readFileSync(fffConfigPath(dir), "utf8"), '{\n  "enableHomeDirScanning": false\n}\n');
  });

  it("merges into a config that already exists", () => {
    const dir = tempDir();
    const file = fffConfigPath(dir);
    fs.writeFileSync(file, '{"mode": "tools-only"}\n');
    assert.equal(ensureFffDefaults(dir).reason, "defaulted");
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
      mode: "tools-only",
      [HOME_SCAN_KEY]: false,
    });
  });

  it("leaves no temporary file behind", () => {
    const dir = tempDir();
    ensureFffDefaults(dir);
    assert.deepEqual(fs.readdirSync(dir), ["pi-fff.json"]);
  });
});