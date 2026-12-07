import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CORE_PROVIDER_ID,
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_MAX_TOKENS,
  loadedLine,
  residentRow,
  toChatModel,
  toContextWindow,
  toModelName,
  toPiInput,
  toProviderConfig,
} from "../src/lib/pi-model.ts";
import type { StackRow } from "../src/lib/stacks.ts";

const CORE: StackRow = {
  id: "qwen4-35b-a3b-uncensored-nvfp4-basalt",
  kind: "chat",
  role: "core",
  loaded: true,
  aliases: ["qwen4-core", "core"],
  input_modalities: ["text", "image", "video", "audio"],
  context_length: 786_432,
};

describe("toPiInput", () => {
  it("keeps text and image, drops what a pi model cannot take", () => {
    assert.deepEqual(toPiInput(CORE), ["text", "image"]);
  });

  it("is text-only when the stack serves no image", () => {
    assert.deepEqual(toPiInput({ id: "tts", input_modalities: ["text", "audio"] }), ["text"]);
    assert.deepEqual(toPiInput({ id: "bare" }), ["text"]);
  });
});

describe("toContextWindow", () => {
  it("reads the advertised context length", () => {
    assert.equal(toContextWindow(CORE), 786_432);
  });

  it("falls back to the form's copy, then to the floor", () => {
    assert.equal(toContextWindow({ id: "a", form: { context_length: 262_144 } }), 262_144);
    assert.equal(toContextWindow({ id: "b", context_length: 0 }), DEFAULT_CONTEXT_WINDOW);
    assert.equal(toContextWindow({ id: "c" }), DEFAULT_CONTEXT_WINDOW);
  });
});

describe("toChatModel", () => {
  it("describes the stack the way pi wants a chat model", () => {
    assert.deepEqual(toChatModel(CORE), {
      type: "chat",
      id: CORE.id,
      name: CORE.id,
      reasoning: true,
      input: ["text", "image"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 786_432,
      maxTokens: DEFAULT_MAX_TOKENS,
      compat: {
        supportsStore: false,
        supportsDeveloperRole: false,
        supportsStrictMode: false,
        requiresToolResultName: false,
        maxTokensField: "max_tokens",
      },
    });
  });

  it("honours the name and output-ceiling overrides", () => {
    const model = toChatModel(CORE, { name: "  Qwen4 35B  ", maxTokens: 8_192 });
    assert.equal(model.name, "Qwen4 35B");
    assert.equal(model.maxTokens, 8_192);
  });

  it("shows the id, not the stack, as the display name", () => {
    // pi's model is `core` whatever is resident, so the label pi draws must be `core` too.
    assert.equal(toModelName("core"), "core");
    assert.notEqual(toModelName("core"), CORE.id);
    assert.equal(toChatModel(CORE).name, CORE.id);
  });
});

describe("toProviderConfig", () => {
  it("points pi at the server's /v1 with one model", () => {
    assert.deepEqual(toProviderConfig("http://ymarch.taildec51.ts.net:3333/", CORE), {
      name: "flux3 core",
      baseUrl: "http://ymarch.taildec51.ts.net:3333/v1",
      apiKey: "flux3-local",
      api: "openai-completions",
      models: [toChatModel(CORE)],
    });
  });

  it("uses the provider id the command registers under", () => {
    assert.equal(CORE_PROVIDER_ID, "flux3-core");
  });
});

describe("loadedLine", () => {
  it("names the model, its context, and its inputs", () => {
    assert.equal(
      loadedLine(CORE_PROVIDER_ID, CORE),
      `flux3-core/${CORE.id} — 786k ctx, text+image`,
    );
  });
});

describe("residentRow", () => {
  const rows: StackRow[] = [
    { id: "other", role: "core", loaded: false },
    { id: "resident", role: "core", loaded: true },
    { id: "video", role: "on_demand", loaded: true },
  ];

  it("picks the resident core, not merely a loaded stack", () => {
    assert.equal(residentRow(rows, { core: "resident", active: "resident" })?.id, "resident");
    assert.equal(residentRow(rows, { active: "resident" })?.id, "resident");
  });

  it("accepts a resident stack that is not labelled core", () => {
    assert.equal(residentRow(rows, { core: "video" })?.id, "video");
  });

  it("reports nothing when no core is resident", () => {
    assert.equal(residentRow(rows, {}), undefined);
    assert.equal(residentRow(rows, { core: "", active: "" }), undefined);
  });
});