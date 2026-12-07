import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { baseUrl, loadConfig } from "../src/lib/config.ts";

describe("baseUrl", () => {
  it("prefers PI_KIT_FLUX3_BASE, then FLUX3_BASE_URL", () => {
    assert.equal(
      baseUrl({ env: { PI_KIT_FLUX3_BASE: "http://a:1/" , FLUX3_BASE_URL: "http://b:2" } }),
      "http://a:1",
    );
    assert.equal(baseUrl({ env: { FLUX3_BASE_URL: "http://b:2/" } }), "http://b:2");
  });

  it("uses a discovered tailnet address with the default port", () => {
    assert.equal(
      baseUrl({ env: {}, discovered: "100.64.235.68" }),
      "http://100.64.235.68:3333",
    );
  });

  it("honours a port override and falls back to loopback", () => {
    assert.equal(
      baseUrl({ env: { PI_KIT_FLUX3_PORT: "9999" }, discovered: null }),
      "http://127.0.0.1:9999",
    );
  });
});

describe("loadConfig", () => {
  it("carries defaults through", () => {
    const config = loadConfig({ PI_KIT_FLUX3_BASE: "http://flux:3333" });
    assert.equal(config.baseUrl, "http://flux:3333");
    assert.equal(config.timeoutMs, 930_000);
    assert.equal(config.catalogTtlMs, 30_000);
  });

  it("ignores junk numbers", () => {
    const config = loadConfig({ PI_KIT_TIMEOUT_MS: "abc", PI_KIT_CATALOG_TTL_MS: "-1" });
    assert.equal(config.timeoutMs, 930_000);
    assert.equal(config.catalogTtlMs, 30_000);
  });
});
