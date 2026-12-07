import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterRows, formatLabel, parseCatalog, toCompletions } from "../src/lib/catalog.ts";

const LIVE = [
  "10eros-max-turbo-beta7\tvideo\ton_demand\t",
  "flux-3-klein\timage\ton_demand\t",
  "inkling-2-mini-uncensored-nvfp4-basalt\tchat\tcore\t",
  "qwen4-35b-a3b-uncensored-nvfp4-basalt\tchat\tcore\tloaded",
  "core\tchat\tcore\tloaded",
].join("\n");

describe("parseCatalog", () => {
  it("parses tab-separated rows", () => {
    assert.deepEqual(parseCatalog(LIVE)[3], {
      id: "qwen4-35b-a3b-uncensored-nvfp4-basalt",
      kind: "chat",
      role: "core",
      loaded: true,
    });
  });

  it("drops prose from a failed command instead of inventing an id", () => {
    const text = "'ink' is ambiguous: a, b\nstart flux3 serve\nflux-3-klein\timage\ton_demand\t";
    assert.deepEqual(
      parseCatalog(text).map((row) => row.id),
      ["flux-3-klein"],
    );
  });

  it("keeps the first row when an id repeats", () => {
    const text = "dup\tchat\tcore\tloaded\ndup\timage\ton_demand\t";
    assert.equal(parseCatalog(text).length, 1);
    assert.equal(parseCatalog(text)[0]?.role, "core");
  });

  it("filters by role", () => {
    assert.deepEqual(
      parseCatalog(LIVE, { role: "core" }).map((row) => row.id),
      [
        "inkling-2-mini-uncensored-nvfp4-basalt",
        "qwen4-35b-a3b-uncensored-nvfp4-basalt",
        "core",
      ],
    );
  });

  it("tolerates blank lines and CRLF", () => {
    assert.equal(parseCatalog("a\timage\tcore\t\r\n\r\n").length, 1);
  });
});

describe("filterRows / toCompletions", () => {
  it("matches a prefix and honours the limit", () => {
    const rows = parseCatalog(LIVE);
    assert.deepEqual(
      filterRows(rows, { prefix: "ink" }).map((row) => row.id),
      ["inkling-2-mini-uncensored-nvfp4-basalt"],
    );
    assert.equal(filterRows(rows, { limit: 2 }).length, 2);
  });

  it("returns bare ids as values so a pick inserts a usable argument", () => {
    const items = toCompletions(parseCatalog(LIVE), { prefix: "q", role: "core" });
    assert.deepEqual(items, [
      {
        value: "qwen4-35b-a3b-uncensored-nvfp4-basalt",
        label: "qwen4-35b-a3b-uncensored-nvfp4-basalt — chat/core (loaded)",
      },
    ]);
  });

  it("returns nothing for an unmatched prefix", () => {
    assert.deepEqual(toCompletions(parseCatalog(LIVE), { prefix: "zz" }), []);
  });

  it("labels loaded rows and omits the marker otherwise", () => {
    assert.equal(formatLabel(parseCatalog("a\timage\tcore\tloaded")[0]!), "a — image/core (loaded)");
    assert.equal(formatLabel(parseCatalog("a\timage\tcore\t")[0]!), "a — image/core");
  });
});