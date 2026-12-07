import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCache } from "../src/lib/cache.ts";
import type { Clock } from "../src/lib/cache.ts";

function fakeClock(start = 1_000): Clock & { advance(ms: number): void } {
  let now = start;
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
/** Let pending promise chains (fetch → then → finally) settle. Timers, not immediates:
 *  the fetches under test await a timer themselves. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
describe("createCache", () => {
  it("fetches once and serves the rest from cache", async () => {
    const clock = fakeClock();
    let calls = 0;
    const cache = createCache(
      async () => {
        calls += 1;
        return [`row${calls}`];
      },
      { ttlMs: 1_000, clock },
    );

    assert.deepEqual(await cache.get(), ["row1"]);
    for (let i = 0; i < 5; i += 1) await cache.get();
    assert.equal(calls, 1);
  });

  it("serves stale data immediately while refreshing in the background", async () => {
    const clock = fakeClock();
    let calls = 0;
    const cache = createCache(
      async () => {
        calls += 1;
        await tick();
        return [`v${calls}`];
      },
      { ttlMs: 100, clock },
    );

    assert.deepEqual(await cache.get(), ["v1"]);
    clock.advance(150); // expired
    assert.deepEqual(await cache.get(), ["v1"]); // stale wins, no waiting
    await flush();
    assert.equal(calls, 2);
    assert.deepEqual(await cache.get(), ["v2"]); // fresh again
  });

  it("shares one fetch between concurrent callers", async () => {
    const clock = fakeClock();
    let calls = 0;
    const cache = createCache(
      async () => {
        calls += 1;
        await tick();
        return ["only"];
      },
      { ttlMs: 1_000, clock },
    );

    const results = await Promise.all([cache.get(), cache.get(), cache.get()]);
    assert.equal(calls, 1);
    assert.deepEqual(results, [["only"], ["only"], ["only"]]);
  });

  it("keeps the last good value when a refresh fails", async () => {
    const clock = fakeClock();
    let fail = false;
    const cache = createCache(
      async () => {
        if (fail) throw new Error("uv: command not found");
        return ["good"];
      },
      { ttlMs: 100, clock },
    );

    assert.deepEqual(await cache.get(), ["good"]);
    clock.advance(150);
    fail = true;
    assert.deepEqual(await cache.get(), ["good"]); // stale survives the failure
    await flush();
    assert.deepEqual(cache.peek(), ["good"]);
  });

  it("returns undefined on first fetch failure rather than throwing", async () => {
    const clock = fakeClock();
    const cache = createCache(
      async () => {
        throw new Error("boom");
      },
      { ttlMs: 100, clock },
    );
    assert.equal(await cache.get(), undefined);
    assert.equal(cache.peek(), undefined);
  });

  it("invalidate forces a refetch", async () => {
    const clock = fakeClock();
    let calls = 0;
    const cache = createCache(
      async () => {
        calls += 1;
        return [`v${calls}`];
      },
      { ttlMs: 1_000, clock },
    );

    await cache.get();
    cache.invalidate();
    assert.equal(cache.peek(), undefined);
    assert.deepEqual(await cache.get(), ["v2"]);
    assert.equal(calls, 2);
  });
});