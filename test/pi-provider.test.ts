import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { PI_MODEL_ID, PI_PROVIDER_ID, adoptBinding, catalog, clearCurrent, currentBinding, buildPiProvider } from "../src/lib/pi-provider.ts";
import type { StackRow } from "../src/lib/stacks.ts";

const CORE: StackRow = {
  id: "qwen4-35b-a3b-uncensored-nvfp4-basalt",
  kind: "chat",
  role: "core",
  loaded: true,
  input_modalities: ["text", "image", "video"],
  context_length: 786_432,
};

afterEach(() => clearCurrent());

describe("buildPiProvider", () => {
  it("publishes the stack under pi's own model id, not the stack id", () => {
    const swap = buildPiProvider("http://ymarch.taildec51.ts.net:3333", CORE);
    assert.equal(swap.model.id, PI_MODEL_ID);
    assert.equal(swap.modelId, "core");
    assert.equal(PI_PROVIDER_ID, "flux3-maya");
  });

  it("carries the stack's context window and pi-acceptable inputs", () => {
    const swap = buildPiProvider("http://base:3333", CORE);
    assert.equal(swap.model.contextWindow, 786_432);
    assert.deepEqual(swap.model.input, ["text", "image"]);
  });

  it("points pi at the base that answered, with the /v1 the API needs", () => {
    assert.equal(buildPiProvider("http://base:3333/", CORE).provider.baseUrl, "http://base:3333/v1");
  });

  it("offers exactly one model, so /model keeps reading core", () => {
    const swap = buildPiProvider("http://base:3333", CORE);
    assert.equal(swap.provider.models?.length, 1);
    assert.equal((swap.provider.models?.[0] as { id: string }).id, PI_MODEL_ID);
  });
});

describe("adoptBinding / catalog / currentBinding", () => {
  it("publishes nothing before a swap is installed", () => {
    assert.equal(currentBinding(), undefined);
    assert.deepEqual(catalog(), []);
  });

  it("publishes the swap once adopted, so a refresh keeps it", () => {
    adoptBinding(buildPiProvider("http://base:3333", CORE));
    const published = catalog();
    assert.equal(published.length, 1);
    assert.equal(published[0]?.id, PI_MODEL_ID);
    assert.equal(published[0]?.contextWindow, 786_432);
  });

  it("republishes whatever was adopted last", () => {
    adoptBinding(buildPiProvider("http://base:3333", CORE));
    adoptBinding(buildPiProvider("http://base:3333", { ...CORE, id: "inkling-2-mini-uncensored-nvfp4-basalt", context_length: 262_144 }));
    const published = catalog();
    assert.equal(published.length, 1);
    assert.equal(published[0]?.contextWindow, 262_144);
    assert.equal(currentBinding()?.model.id, PI_MODEL_ID);
  });

  it("forgets on clear, leaving pi to fall back to its own configuration", () => {
    adoptBinding(buildPiProvider("http://base:3333", CORE));
    clearCurrent();
    assert.deepEqual(catalog(), []);
    assert.equal(currentBinding(), undefined);
  });
});