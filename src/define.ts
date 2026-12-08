import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Pi's model catalogue, for commands that register a model and then select it. */
export interface ModelRegistryLike {
  find(provider: string, modelId: string): unknown;
  /** Reload the catalogue. A registration made moments ago may not be published yet. */
  refresh?(): Promise<unknown>;
}

/**
 * What a command handler gets. pi passes its full command context through; only the parts the
 * kit uses are named here, so the rest stays optional and a test can pass a stub.
 */
export interface CommandContext {
  ui: {
    notify(message: string, level?: "info" | "error" | "warning"): void;
    /**
     * Ask the user to pick one of `options`; resolves to the chosen option or undefined when
     * they cancel (Escape). Optional so commands that never ask can run under a stub.
     */
    select?(title: string, options: string[]): Promise<string | undefined>;
  };
  modelRegistry?: ModelRegistryLike;
  /** The model this session is selecting, for commands that put a stack behind its id. */
  model?: { id: string; provider?: string };
  /** The session branch, for commands that read the last assistant answer. */
  sessionManager?: { getBranch(): unknown[] };
}

export interface CommandSpec {
  name: string;
  description: string;
  /** Argument completions; return null for "no matches". */
  complete?: (prefix: string) => Promise<Array<{ value: string; label: string }> | null>;
  handler: (args: string, ctx: CommandContext) => Promise<void>;
}

type Registerable = Parameters<ExtensionAPI["registerCommand"]>[1];

/**
 * Register one command, normalising argument whitespace and turning a thrown error into a
 * notification. A command that explodes should report itself, not break registration of
 * the commands loaded beside it.
 */
export function defineCommand(pi: ExtensionAPI, spec: CommandSpec): void {
  const registration: Registerable = {
    description: spec.description,
    ...(spec.complete === undefined ? {} : { getArgumentCompletions: spec.complete }),
    handler: async (args: string, ctx: CommandContext) => {
      try {
        await spec.handler(args.trim(), ctx);
      } catch (error) {
        ctx.ui.notify(`${spec.name}: ${(error as Error).message ?? "unknown error"}`, "error");
      }
    },
  };
  pi.registerCommand(spec.name, registration);
}