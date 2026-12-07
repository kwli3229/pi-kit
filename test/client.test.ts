import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createClient, Flux3Error } from "../src/lib/client.ts";
import type { Fetch } from "../src/lib/client.ts";
import { loadConfig } from "../src/lib/config.ts";

const CONFIG = { ...loadConfig({}), baseUrl: "http://flux.test:3333", timeoutMs: 5000 };

function stub(routes: Record<string, { status?: number; body?: unknown }>): {
  fetchImpl: Fetch;
  calls: Array<{ url: string; method: string; body?: string }>;
} {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  const fetchImpl: Fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });
    const path = url.replace(CONFIG.baseUrl, "");
    const route = routes[path];
    const status = route?.status ?? 200;
    const body = JSON.stringify(route?.body ?? {});
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  };
  return { fetchImpl, calls };
}

describe("createClient", () => {
  it("reads runtime and models from the configured base", async () => {
    const { fetchImpl, calls } = stub({
      "/v1/runtime": { body: { core: "abc", mode: "core_ready" } },
      "/v1/models": { body: { data: [{ id: "abc", role: "core" }] } },
    });
    const client = createClient(CONFIG, { fetchImpl });

    assert.deepEqual(await client.runtime(), { core: "abc", mode: "core_ready" });
    assert.deepEqual(await client.models(), [{ id: "abc", role: "core" }]);
    assert.deepEqual(
      calls.map((call) => call.url),
      ["http://flux.test:3333/v1/runtime", "http://flux.test:3333/v1/models"],
    );
  });

  it("returns an empty catalog when data is missing", async () => {
    const { fetchImpl } = stub({ "/v1/models": { body: {} } });
    assert.deepEqual(await createClient(CONFIG, { fetchImpl }).models(), []);
  });

  it("gets any other endpoint", async () => {
    const { fetchImpl, calls } = stub({ "/v1/jobs": { body: { jobs: [1, 2] } } });
    assert.deepEqual(await createClient(CONFIG, { fetchImpl }).get("/v1/jobs"), { jobs: [1, 2] });
    assert.equal(calls[0]!.url, "http://flux.test:3333/v1/jobs");
  });

  it("posts a swap with the id as JSON", async () => {
    const { fetchImpl, calls } = stub({ "/v1/core/switch": { body: { id: "abc", status: "ready" } } });
    await createClient(CONFIG, { fetchImpl }).swap("/v1/core/switch", "abc");

    assert.equal(calls[0]!.method, "POST");
    assert.equal(calls[0]!.body, JSON.stringify({ id: "abc" }));
  });

  it("surfaces the server error message on a failed response", async () => {
    const { fetchImpl } = stub({
      "/v1/core/switch": {
        status: 400,
        body: { error: { message: "not a core candidate", param: "id" } },
      },
    });
    await assert.rejects(
      createClient(CONFIG, { fetchImpl }).swap("/v1/core/switch", "flux-3-klein"),
      (error: unknown) => error instanceof Flux3Error && /not a core candidate/.test(error.message),
    );
  });

  it("keeps a non-JSON error body readable", async () => {
    const fetchImpl: Fetch = async () =>
      new Response("Bad Gateway", { status: 502, headers: { "content-type": "text/plain" } });
    await assert.rejects(
      createClient(CONFIG, { fetchImpl }).runtime(),
      /runtime: HTTP 502 Bad Gateway/,
    );
  });

  it("names a truncated JSON response", async () => {
    const fetchImpl: Fetch = async () =>
      new Response("{\"core\":", { status: 200, headers: { "content-type": "application/json" } });
    await assert.rejects(createClient(CONFIG, { fetchImpl }).runtime(), /non-JSON/);
  });
});