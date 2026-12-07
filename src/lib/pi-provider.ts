/**
 * The provider pi publishes `core` under, and the shape of the live catalog it publishes.
 *
 * `models.json` describes that provider statically. A provider registered from an extension takes
 * over its model list, which is how `/core use` makes `core` mean whatever stack is resident
 * without editing any file — including on a machine that has no `models.json` entry to begin with.
 * `refreshModels` keeps the list current afterwards, so a later `/core <model>` switch is visible
 * to pi the next time it refreshes models.
 */

import type { ProviderConfig } from "@earendil-works/pi-coding-agent";
import type { ChatModelConfig } from "./pi-model.ts";
import { toChatModel, toModelName, toProviderConfig, type ModelOptions } from "./pi-model.ts";
import type { StackRow } from "./stacks.ts";

/** Provider pi is configured with for `core`; the one a registration replaces. */
export const PI_PROVIDER_ID = "flux3-maya";

/**
 * The model id pi sends. The server treats `core` as a proxy for whatever stack is resident, so
 * neither `/core use` nor a later switch has to republish a different id: pi keeps sending this
 * one and the server routes it. Verified — a completion asked for `core` comes back labelled with
 * the resident stack's own id.
 */
export const PI_MODEL_ID = "core";

export interface PiProviderBinding {
  /** Model id pi will publish for this provider. */
  modelId: string;
  /** One model, so pi's `/model` keeps reading `core` while the endpoint moves. */
  model: ChatModelConfig;
  provider: ProviderConfig;
}

/**
 * The registration behind pi's model id. `row` supplies the resident stack's context window and
 * modalities, which is all pi needs to size a request; the id stays `core` because the server
 * proxies it. `baseUrl` is the base that answered, so pi talks to the server the kit reached.
 */
export function buildPiProvider(baseUrl: string, row: StackRow, options: ModelOptions = {}): PiProviderBinding {
  // Both id and display name are pi's proxy name, not the stack's: the server routes `core` to
  // whatever is resident, and pi shows `core` while it does.
  // Both id and display name are pi's proxy name, not the stack's: the server routes `core` to
  // whatever is resident, and pi shows `core` while it does.
  const model: ChatModelConfig = {
    ...toChatModel(row, options),
    id: PI_MODEL_ID,
    name: toModelName(PI_MODEL_ID, options),
  };
  return {
    modelId: PI_MODEL_ID,
    model,
    provider: { ...toProviderConfig(baseUrl, row, options), models: [model] },
  };
}

/**
 * What `refreshModels` publishes: the binding in force, or nothing before one is installed.
 * Nothing is persisted, so `models.json` — when there is one — keeps describing the provider.
 */
export function catalog(): ChatModelConfig[] {
  return current ? [current.model] : [];
}

/** The binding in force, once `/core use` or a startup publish has installed one. */
export function currentBinding(): PiProviderBinding | undefined {
  return current;
}

/** Remember the binding so a model refresh republishes it. */
export function adoptBinding(binding: PiProviderBinding): PiProviderBinding {
  current = binding;
  return current;
}

let current: PiProviderBinding | undefined;

/** Test hook: forget the binding in force. */
export function clearCurrent(): void {
  current = undefined;
}