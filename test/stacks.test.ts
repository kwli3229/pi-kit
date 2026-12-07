import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isConfirmed,
  resolveTarget,
  runtimeLine,
  stackLabel,
  swapEndpoint,
  TargetError,
  toCompletions,
  type StackRow,
} from "../src/lib/stacks.ts";

const ROWS: StackRow[] = [
  { id: "10eros-max-turbo-beta7", kind: "video", role: "on_demand", loaded: false },
  { id: "flux-3-klein", kind: "image", role: "on_demand", loaded: true },
  {
    id: "inkling-2-mini-abliterated-ud-q4-xl-maya",
    kind: "chat",
    role: "on_demand",
    loaded: false,
  },
  {
    id: "inkling-2-mini-uncensored-nvfp4-basalt",
    kind: "chat",
    role: "core",
    loaded: false,
    aliases: ["inkling-core"],
  },
  {
    id: "qwen4-35b-a3b-uncensored-nvfp4-basalt",
    kind: "chat",
    role: "core",
    loaded: true,
    aliases: ["qwen4-core"],
  },
];

const CURRENT = "qwen4-35b-a3b-uncensored-nvfp4-basalt";

describe("runtimeLine", () => {
  it("formats the status line", () => {
    assert.equal(
      runtimeLine({
        core: CURRENT,
        mode: "core_ready",
        core_residency: "awake",
        leases: 0,
      }),
      "core=qwen4-35b-a3b-uncensored-nvfp4-basalt mode=core_ready residency=awake leases=0",
    );
  });

  it("falls back to active and to dashes", () => {
    assert.equal(runtimeLine({ active: "x" }), "core=x mode=- residency=- leases=-");
    assert.equal(runtimeLine({}), "core=- mode=- residency=- leases=-");
  });
});

describe("resolveTarget", () => {
  it("matches an exact id", () => {
    assert.equal(resolveTarget(ROWS, "flux-3-klein").role, "on_demand");
  });

  it("matches a server alias", () => {
    assert.equal(resolveTarget(ROWS, "qwen4-core").id, CURRENT);
    assert.equal(resolveTarget(ROWS, "inkling-core").role, "core");
  });

  it("maps the core alias to the resident core", () => {
    assert.equal(resolveTarget(ROWS, "core", CURRENT).id, CURRENT);
  });

  it("matches a unique prefix", () => {
    assert.equal(resolveTarget(ROWS, "flux").id, "flux-3-klein");
    assert.equal(resolveTarget(ROWS, "10eros").role, "on_demand");
  });

  it("reports an ambiguous prefix with its candidates", () => {
    assert.throws(
      () => resolveTarget(ROWS, "ink"),
      (error: unknown) =>
        error instanceof TargetError &&
        /ambiguous/.test(error.message) &&
        /inkling-2-mini-abliterated/.test(error.message),
    );
  });

  it("reports no match", () => {
    assert.throws(() => resolveTarget(ROWS, "nope"), /no stack matches 'nope'/);
  });
});

describe("swapEndpoint / isConfirmed", () => {
  it("picks the endpoint by role", () => {
    assert.equal(swapEndpoint(resolveTarget(ROWS, "qwen4-core")), "/v1/core/switch");
    assert.equal(swapEndpoint(resolveTarget(ROWS, "flux-3-klein")), "/v1/stacks/load");
  });

  it("confirms a core by the resident core, not by HTTP status", () => {
    const row = resolveTarget(ROWS, "inkling-core");
    assert.equal(isConfirmed(row, { core: CURRENT }, ROWS), false);
    assert.equal(isConfirmed(row, { core: row.id }, ROWS), true);
  });

  it("confirms an on_demand stack by its loaded flag", () => {
    const row = resolveTarget(ROWS, "flux-3-klein");
    assert.equal(isConfirmed(row, { core: CURRENT }, ROWS), true);
    const unloaded: StackRow = { id: "10eros-max-turbo-beta7", role: "on_demand", loaded: false };
    assert.equal(
      isConfirmed(unloaded, { core: CURRENT }, [{ ...unloaded, loaded: false }]),
      false,
    );
  });
});

describe("toCompletions", () => {
  it("lists core candidates only, labelled with kind/role and residency", () => {
    assert.deepEqual(toCompletions(ROWS, { role: "core" }), [
      {
        value: "inkling-2-mini-uncensored-nvfp4-basalt",
        label: "inkling-2-mini-uncensored-nvfp4-basalt — chat/core",
      },
      {
        value: CURRENT,
        label: "qwen4-35b-a3b-uncensored-nvfp4-basalt — chat/core (loaded)",
      },
    ]);
  });

  it("filters by prefix and honours the limit", () => {
    assert.deepEqual(
      toCompletions(ROWS, { prefix: "ink", role: "core" }).map((item) => item.value),
      ["inkling-2-mini-uncensored-nvfp4-basalt"],
    );
    assert.equal(toCompletions(ROWS, { limit: 2 }).length, 2);
    assert.deepEqual(toCompletions(ROWS, { prefix: "zz" }), []);
  });

  it("labels rows without optional fields", () => {
    assert.equal(stackLabel({ id: "a" }), "a — -/-");
  });
});