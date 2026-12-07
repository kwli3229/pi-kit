import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createClient, Flux3Error } from "../src/lib/client.ts";
import type { Fetch } from "../src/lib/client.ts";
import { loadConfig } from "../src/lib/config.ts";

const BASE = "http://flux.test:3333";
const CONFIG = { ...loadConfig({ PI_KIT_FLUX3_BASE: BASE }), baseUrl: BASE, bases: [BASE], timeoutMs: 5000 };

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

  it("walks to the next base when an address refuses, then stays there", async () => {
    const bases = ["http://gone.test:3333", "http://ymarch.taildec51.ts.net:3333", "http://127.0.0.1:3333"];
    const calls: string[] = [];
    const refused = (code: string): Fetch => async (url) => {
      calls.push(url);
      if (url.startsWith(bases[1]!)) {
        return new Response(JSON.stringify({ core: "abc" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(code), { code }) });
    };
    const client = createClient({ ...CONFIG, bases }, { fetchImpl: refused("ECONNREFUSED") });

    assert.deepEqual(await client.runtime(), { core: "abc" });
    assert.deepEqual(calls, [
      "http://gone.test:3333/v1/runtime",
      "http://ymarch.taildec51.ts.net:3333/v1/runtime",
    ]);

    // The winner is cached: a second call does not re-walk the chain.
    await client.runtime();
    assert.equal(calls.length, 3);
    assert.equal(calls[2], "http://ymarch.taildec51.ts.net:3333/v1/runtime");
  });

  it("names every address tried when none answers", async () => {
    const bases = ["http://ymarch.taildec51.ts.net:3333", "http://100.64.235.68:3333"];
    const fetchImpl: Fetch = async (url) => {
      throw Object.assign(new TypeError("fetch failed"), {
        cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
      });
    };
    await assert.rejects(
      createClient({ ...CONFIG, bases }, { fetchImpl }).runtime(),
      (error: unknown) =>
        error instanceof Flux3Error &&
        /no flux3 server answered/.test(error.message) &&
        error.message.includes("http://ymarch.taildec51.ts.net:3333/v1/runtime") &&
        error.message.includes("http://100.64.235.68:3333/v1/runtime") &&
        /ECONNREFUSED/.test(error.message),
    );
  });

  it("does not walk the chain on a timeout, so a slow server is not mistaken for a missing one", async () => {
    let calls = 0;
    const fetchImpl: Fetch = async () => {
      calls += 1;
      const error = new Error("The operation was aborted due to timeout");
      error.name = "TimeoutError";
      throw error;
    };
    await assert.rejects(
      createClient({ ...CONFIG, bases: ["http://a.test:3333", "http://b.test:3333"] }, { fetchImpl }).runtime(),
      (error: unknown) => error instanceof Flux3Error && /http:\/\/a\.test:3333\/v1\/runtime/.test(error.message),
    );
    assert.equal(calls, 1);
  });
});