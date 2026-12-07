import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  FALLBACK_CONTEXT_WINDOW,
  PI_MODEL_ID,
  PI_PROVIDER_ID,
  buildPiProvider,
  clearInstalled,
  installProvider,
  installedProvider,
  publishedModels,
} from "../src/lib/pi-provider.ts";

const BASE = "http://ymarch.taildec51.ts.net:3333";

afterEach(() => clearInstalled());

describe("buildPiProvider", () => {
  it("publishes one chat model named core, needing no stack row", () => {
    // The point of the design: the server proxies `core`, so nothing has to be resident-aware.
    const { modelId, provider } = buildPiProvider(BASE);
    assert.equal(modelId, PI_MODEL_ID);
    assert.equal(provider.models?.length, 1);
    const model = provider.models?.[0] as { id: string; name: string; contextWindow: number };
    assert.equal(model.id, "core");
    assert.equal(model.name, "core");
    assert.equal(model.contextWindow, FALLBACK_CONTEXT_WINDOW);
  });

  it("points pi at the base that answered, with the /v1 the API needs", () => {
    assert.equal(buildPiProvider(`${BASE}/`).provider.baseUrl, `${BASE}/v1`);
  });

  it("carries the server's compatibility shape and a dummy key", () => {
    const model = buildPiProvider(BASE).provider.models?.[0] as { compat: Record<string, unknown>; };
    const provider = buildPiProvider(BASE).provider;
    assert.equal(provider.api, "openai-completions");
    assert.equal(provider.apiKey, "flux3-local");
    assert.equal(model.compat.maxTokensField, "max_tokens");
  });

  it("takes the context window and label from options when given", () => {
    const model = buildPiProvider(BASE, { contextWindow: 786_432, name: " core ", maxTokens: 8_192 })
      .provider.models?.[0] as { contextWindow: number; name: string; maxTokens: number };
    assert.equal(model.contextWindow, 786_432);
    assert.equal(model.name, "core");
    assert.equal(model.maxTokens, 8_192);
  });

  it("advertises only what a pi model can take", () => {
    const model = buildPiProvider(BASE, { inputModalities: ["text", "image", "video", "audio"] })
      .provider.models?.[0] as { input: string[] };
    assert.deepEqual(model.input, ["text", "image"]);
  });

  it("is text-only when told the stack serves no image", () => {
    const model = buildPiProvider(BASE, { inputModalities: ["text"] }).provider.models?.[0] as { input: string[] };
    assert.deepEqual(model.input, ["text"]);
  });

  it("registers under the provider pi is configured with", () => {
    assert.equal(PI_PROVIDER_ID, "flux3-maya");
  });
});

describe("installProvider / publishedModels", () => {
  it("publishes nothing before a provider is installed", () => {
    assert.equal(installedProvider(), undefined);
    assert.deepEqual(publishedModels(), []);
  });

  it("republishes the installed model on every refresh", () => {
    installProvider(buildPiProvider(BASE, { contextWindow: 786_432 }));
    const published = publishedModels();
    assert.equal(published.length, 1);
    const model = published[0] as { id: string; name: string; contextWindow: number };
    assert.equal(model.id, "core");
    assert.equal(model.name, "core");
    assert.equal(model.contextWindow, 786_432);
  });

  it("republishes whatever was installed last", () => {
    installProvider(buildPiProvider(BASE, { contextWindow: 262_144 }));
    installProvider(buildPiProvider(BASE, { contextWindow: 786_432 }));
    const model = publishedModels()[0] as { contextWindow: number };
    assert.equal(model.contextWindow, 786_432);
  });

  it("forgets on clear, leaving pi to its own configuration", () => {
    installProvider(buildPiProvider(BASE));
    clearInstalled();
    assert.deepEqual(publishedModels(), []);
    assert.equal(installedProvider(), undefined);
  });
});