import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_SERVER_HOST, baseCandidates, baseUrl, loadConfig } from "../src/lib/config.ts";

describe("baseUrl", () => {
  it("prefers PI_KIT_FLUX3_BASE, then FLUX3_BASE_URL", () => {
    assert.equal(
      baseUrl({ env: { PI_KIT_FLUX3_BASE: "http://a:1/" , FLUX3_BASE_URL: "http://b:2" } }),
      "http://a:1",
    );
    assert.equal(baseUrl({ env: { FLUX3_BASE_URL: "http://b:2/" } }), "http://b:2");
  });

  it("defaults to the server's MagicDNS name so a clone elsewhere needs no setup", () => {
    assert.equal(baseUrl({ env: {}, discovered: null }), `http://${DEFAULT_SERVER_HOST}:3333`);
    assert.equal(DEFAULT_SERVER_HOST, "ymarch.taildec51.ts.net");
  });

  it("honours a port override and falls back to loopback", () => {
    assert.equal(
      baseUrl({ env: { PI_KIT_FLUX3_PORT: "9999", PI_KIT_FLUX3_HOST: "other.ts.net" }, discovered: null }),
      "http://other.ts.net:9999",
    );
  });
});

describe("baseCandidates", () => {
  it("orders env URL, host, MagicDNS name, tailnet address, loopback", () => {
    assert.deepEqual(
      baseCandidates({
        env: { PI_KIT_FLUX3_BASE: "http://first:1", PI_KIT_FLUX3_HOST: "second.ts.net" },
        discovered: "100.64.235.68",
      }),
      [
        "http://first:1",
        "http://second.ts.net:3333",
        `http://${DEFAULT_SERVER_HOST}:3333`,
        "http://100.64.235.68:3333",
        "http://127.0.0.1:3333",
      ],
    );
  });

  it("keeps the tailnet address as a fallback behind the MagicDNS name", () => {
    assert.deepEqual(baseCandidates({ env: {}, discovered: "100.64.235.68" }), [
      `http://${DEFAULT_SERVER_HOST}:3333`,
      "http://100.64.235.68:3333",
      "http://127.0.0.1:3333",
    ]);
  });

  it("accepts a host with its own port and drops duplicates", () => {
    assert.deepEqual(baseCandidates({ env: { PI_KIT_FLUX3_HOST: "flux.test:4000" }, discovered: null }), [
      "http://flux.test:4000",
      `http://${DEFAULT_SERVER_HOST}:3333`,
      "http://127.0.0.1:3333",
    ]);
    assert.deepEqual(
      baseCandidates({
        env: { PI_KIT_FLUX3_HOST: DEFAULT_SERVER_HOST },
        port: 3333,
        discovered: DEFAULT_SERVER_HOST,
      }),
      [`http://${DEFAULT_SERVER_HOST}:3333`, "http://127.0.0.1:3333"],
    );
  });

  it("skips discovery when asked and still ends at loopback", () => {
    assert.deepEqual(baseCandidates({ env: {}, discovered: null }), [
      `http://${DEFAULT_SERVER_HOST}:3333`,
      "http://127.0.0.1:3333",
    ]);
  });
});

describe("loadConfig", () => {
  it("carries defaults through and lists the bases", () => {
    const config = loadConfig({ PI_KIT_FLUX3_BASE: "http://flux:3333" });
    assert.equal(config.baseUrl, "http://flux:3333");
    // An explicit URL leads; the discovered fallbacks stay behind it in case it stops answering.
    assert.equal(config.bases[0], "http://flux:3333");
    assert.ok(config.bases.includes(`http://${DEFAULT_SERVER_HOST}:3333`));
    assert.equal(config.bases.at(-1), "http://127.0.0.1:3333");
    assert.equal(config.timeoutMs, 930_000);
    assert.equal(config.catalogTtlMs, 30_000);
  });

  it("leads with the same base it lists first", () => {
    const config = loadConfig({});
    assert.equal(config.baseUrl, config.bases[0]);
    assert.ok(config.bases.length > 1, "a remote clone needs fallbacks to walk");
  });

  it("ignores junk numbers", () => {
    const config = loadConfig({ PI_KIT_TIMEOUT_MS: "abc", PI_KIT_CATALOG_TTL_MS: "-1" });
    assert.equal(config.timeoutMs, 930_000);
    assert.equal(config.catalogTtlMs, 30_000);
  });
});
