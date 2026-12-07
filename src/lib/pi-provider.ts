/**
 * The provider pi publishes `core` under, and what it publishes.
 *
 * pi sends `model: "core"`; the flux3 server proxies that to whatever stack is resident, and it
 * lists a `core` row of its own. So the registration is static: no stack id, no residency check,
 * nothing to wait for. `/core use` installs it and pi can do inference at once.
 */

import type { ProviderConfig } from "@earendil-works/pi-coding-agent";
import { CORE_API_KEY, CORE_PROVIDER_NAME, FLUX3_COMPAT, toPiInput, type ModelOptions } from "./pi-model.ts";

/** Provider pi publishes `core` under; a registration replaces it for the process. */
export const PI_PROVIDER_ID = "flux3-maya";

/** The model id pi sends and displays. The server resolves it to the resident stack. */
export const PI_MODEL_ID = "core";

export interface PiProvider {
  /** Model id pi publishes; also the label, so pi shows `core` and not a stack id. */
  modelId: string;
  /** Registration for `pi.registerProvider()`, including the live catalog callback. */
  provider: ProviderConfig;
}

export interface PiProviderOptions extends ModelOptions {
  /** Context window. Defaults to what the kit verified against the server. */
  contextWindow?: number;
}

/**
 * The default context window: the resident core's advertised size when the kit could read one,
 * else a conservative floor. A wrong window only affects how much pi packs into a request, so it
 * is never worth blocking a load on discovering it.
 */
export const FALLBACK_CONTEXT_WINDOW = 131_072;

/** The registration behind pi's model id: one chat model, `core`, pointed at the server. */
export function buildPiProvider(baseUrl: string, options: PiProviderOptions = {}): PiProvider {
  const name = options.name?.trim() || PI_MODEL_ID;
  const model = {
    type: "chat" as const,
    id: PI_MODEL_ID,
    name,
    reasoning: true,
    input: toPiInput(options.inputModalities ?? ["text", "image"]),
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: options.contextWindow ?? FALLBACK_CONTEXT_WINDOW,
    maxTokens: options.maxTokens ?? 40_000,
    compat: FLUX3_COMPAT,
  };
  return {
    modelId: PI_MODEL_ID,
    provider: {
      name: CORE_PROVIDER_NAME,
      baseUrl: `${baseUrl.replace(/\/+$/, "")}/v1`,
      apiKey: CORE_API_KEY,
      api: "openai-completions",
      models: [model],
    },
  };
}

/**
 * Remember a provider so a model refresh republishes it. Nothing is persisted: `models.json`, when
 * there is one, keeps describing the provider.
 */
let installed: PiProvider | undefined;

export function installProvider(provider: PiProvider): PiProvider {
  installed = provider;
  return provider;
}

export function installedProvider(): PiProvider | undefined {
  return installed;
}

/** The catalog to publish on refresh: the installed model, or nothing before one is installed. */
export function publishedModels(): Array<NonNullable<ProviderConfig["models"]>[number]> {
  const model = installed?.provider.models?.[0];
  return model ? [model] : [];
}

/** Test hook: forget the installed provider. */
export function clearInstalled(): void {
  installed = undefined;
}