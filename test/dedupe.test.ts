import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { conflictingCopies, npmPackageName, planDedupe } from "../src/lib/dedupe.ts";

const BUNDLED = ["pi-intercom", "pi-better-edit", "pi-web-access"];

describe("npmPackageName", () => {
  it("reads an npm spec and refuses the rest", () => {
    assert.equal(npmPackageName("npm:pi-intercom"), "pi-intercom");
    assert.equal(npmPackageName("npm:@tintinweb/pi-subagents"), "@tintinweb/pi-subagents");
    assert.equal(npmPackageName("../pi-kit"), null);
    assert.equal(npmPackageName("git:github.com/kwli3229/pi-kit"), null);
  });
});

describe("planDedupe", () => {
  it("retires what the kit bundles and keeps what it does not", () => {
    const plan = planDedupe(
      ["npm:pi-intercom", "npm:pi-ocr", "npm:pi-better-edit", "../pi-kit", "git:github.com/kwli3229/pi-kit"],
      BUNDLED,
    );
    assert.deepEqual(plan.remove, ["npm:pi-intercom", "npm:pi-better-edit"]);
    // pi-ocr is outside the kit on purpose, so a personal install of it stands.
    assert.deepEqual(plan.keep, ["npm:pi-ocr"]);
  });

  it("plans nothing when the machine has no duplicates", () => {
    const plan = planDedupe(["npm:pi-ocr", "../pi-kit"], BUNDLED);
    assert.deepEqual(plan.remove, []);
    assert.deepEqual(plan.keep, ["npm:pi-ocr"]);
  });

  it("is empty-handed when the kit bundles nothing", () => {
    assert.deepEqual(planDedupe(["npm:pi-intercom"], []), { remove: [], keep: ["npm:pi-intercom"] });
  });
});

describe("conflictingCopies", () => {
  /** A resolver over a fake disk: declaration → package name, null when unreadable. */
  const names = new Map<string, string | null>([
    ["../../pods/pi-kit", "pi-kit"],
    ["git:github.com/kwli3229/pi-kit", "pi-kit"],
    ["npm:pi-intercom", "pi-intercom"],
    ["npm:pi-ocr", null],
  ]);
  const nameOf = (source: string) => names.get(source) ?? null;

  it("groups a local kit beside a git kit — both load, and every tool collides", () => {
    const copies = conflictingCopies(
      ["../../pods/pi-kit", "git:github.com/kwli3229/pi-kit", "npm:pi-intercom"],
      nameOf,
    );
    assert.deepEqual(copies, [
      { name: "pi-kit", sources: ["../../pods/pi-kit", "git:github.com/kwli3229/pi-kit"] },
    ]);
  });

  it("says nothing when each package has one owner", () => {
    assert.deepEqual(conflictingCopies(["npm:pi-intercom", "npm:pi-ocr", "../pi-kit"], nameOf), []);
  });

  it("skips a declaration whose package cannot be read", () => {
    assert.deepEqual(conflictingCopies(["npm:pi-ocr", "../pi-kit"], nameOf), []);
  });
});