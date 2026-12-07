/**
 * Pure mapping from a flux3 stack row to a pi provider registration, so a resident core can
 * become a model pi selects. No I/O and no pi runtime: every rule is a fixture test.
 */

import type { ProviderConfig, ProviderModelConfig } from "@earendil-works/pi-coding-agent";
import type { StackRow } from "./stacks.ts";

/** The chat member of pi's model config union; only it carries reasoning and a context window. */
export type ChatModelConfig = Extract<ProviderModelConfig, { reasoning: boolean }>;

/** Provider id pi lists the resident core under. Distinct from any models.json entry. */
export const CORE_PROVIDER_ID = "flux3-core";
export const CORE_PROVIDER_NAME = "flux3 core";
/** The server ignores the key; pi needs one to consider the provider configured. */
export const CORE_API_KEY = "flux3-local";

export const DEFAULT_CONTEXT_WINDOW = 131_072;
export const DEFAULT_MAX_TOKENS = 40_000;

/**
 * Verified against flux3's OpenAI-compatible endpoint, which is what `flux3-maya` in
 * models.json already relies on. Do not add flags speculatively: they change request shape.
 */
export const FLUX3_COMPAT: ChatModelConfig["compat"] = {
  supportsStore: false,
  supportsDeveloperRole: false,
  supportsStrictMode: false,
  requiresToolResultName: false,
  maxTokensField: "max_tokens",
};

export interface ModelOptions {
  /** Output ceiling. flux3 advertises no per-stack limit, so it stays configurable. */
  maxTokens?: number;
  /** Display name; defaults to the model id, so pi shows `core` rather than a stack id. */
  name?: string;
  /** Modalities to advertise. Defaults to what the stack serves. */
  inputModalities?: string[];
}

/** Pi models take text and image only, however many modalities the stack serves. */
export function toPiInput(served: string[] | undefined): ("text" | "image")[] {
  const input: ("text" | "image")[] = ["text"];
  if (served?.includes("image")) input.push("image");
  return input;
}

/** Context tokens: the advertised context_length, else the nested form's copy, else a floor. */
export function toContextWindow(row: StackRow): number {
  const advertised = row.context_length ?? row.form?.context_length;
  return typeof advertised === "number" && advertised > 0 ? advertised : DEFAULT_CONTEXT_WINDOW;
}

/**
 * The display name pi shows, for a model whose id is `id`. It follows the id rather than the stack:
 * pi's model is `core` whatever sits behind it, so the label is `core` too. `PI_KIT_CORE_MODEL_NAME`
 * overrides it when you want the stack's identity on screen instead. Used by `lib/pi-provider.ts`.
 */
export function toModelName(id: string, options: ModelOptions = {}): string {
  return options.name?.trim() || id;
}

export function toChatModel(row: StackRow, options: ModelOptions = {}): ChatModelConfig {
  return {
    type: "chat",
    id: row.id,
    // The display name follows the id, so pi reads `core` and not a stack id.
    name: toModelName(row.id, options),
    reasoning: true,
    input: toPiInput(row.input_modalities),
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: toContextWindow(row),
    maxTokens: options.maxTokens ?? DEFAULT_MAX_TOKENS,
    compat: FLUX3_COMPAT,
  };
}

/**
 * The registration that makes one stack selectable in pi. `baseUrl` is the resolved server
 * base, without the `/v1` the OpenAI-compatible API needs.
 */
export function toProviderConfig(baseUrl: string, row: StackRow, options: ModelOptions = {}): ProviderConfig {
  return {
    name: CORE_PROVIDER_NAME,
    baseUrl: `${baseUrl.replace(/\/+$/, "")}/v1`,
    apiKey: CORE_API_KEY,
    api: "openai-completions",
    models: [toChatModel(row, options)],
  };
}

/** `flux3-core/qwen4-…-basalt — 786k ctx, text+image` */
export function loadedLine(providerId: string, row: StackRow, options: ModelOptions = {}): string {
  const model = toChatModel(row, options);
  const ctx = `${Math.round(model.contextWindow / 1000)}k`;
  return `${providerId}/${model.id} — ${ctx} ctx, ${model.input.join("+")}`;
}

/** Which stack to register: the resident core row, preferring the server's own `core` row. */
export function residentRow(rows: StackRow[], runtime: { core?: string; active?: string }): StackRow | undefined {
  const resident = runtime.core || runtime.active;
  if (!resident) return undefined;
  return rows.find((row) => row.id === resident && row.role === "core") ?? rows.find((row) => row.id === resident);
}