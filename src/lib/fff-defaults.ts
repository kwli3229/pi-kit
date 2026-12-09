/**
 * The default the kit wants pi-fff to run with: no home-directory scan.
 *
 * fff indexes the directories it is pointed at. A session whose cwd is the home directory turns
 * that into an index of everything under `$HOME` — models, checkpoints, caches — which is why fff
 * warns about it and offers three ways to stop. The kit picks one, so the warning is not the
 * setup's answer.
 *
 * fff reads `pi-fff.json` from its data dir (`PI_CODING_AGENT_DIR`, else `~/.pi/agent`) and throws
 * on an unknown key, so the merge here only ever adds the one key and preserves whatever else is
 * there. An explicit `enableHomeDirScanning`, true or false, is the user's and is never rewritten.
 */

export const FFF_CONFIG_FILE = "pi-fff.json";

/** The key the kit defaults, and the value it defaults it to. */
export const HOME_SCAN_KEY = "enableHomeDirScanning";
export const HOME_SCAN_DEFAULT = false;

export interface FffDefaultsPlan {
  /** Whether the config has to be written. False means the file is already right, or is not ours to touch. */
  changed: boolean;
  /** Full new contents when `changed`; the file's own bytes otherwise. */
  contents?: string;
  /** Why: "created", "defaulted", "user-set", or "left-alone" with the reason after a dash. */
  reason: string;
}

/** Parse and merge. `existing` is the file's text, or undefined when there is no file. */
export function planFffDefaults(existing: string | undefined): FffDefaultsPlan {
  if (existing === undefined) {
    return { changed: true, contents: serialize({ [HOME_SCAN_KEY]: HOME_SCAN_DEFAULT }), reason: "created" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(existing);
  } catch {
    // fff refuses the file itself on bad JSON; rewriting it would hide that instead of fixing it.
    return { changed: false, reason: "left-alone — not valid JSON" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { changed: false, reason: "left-alone — not a JSON object" };
  }

  const config = parsed as Record<string, unknown>;
  if (HOME_SCAN_KEY in config) {
    return { changed: false, reason: `user-set — ${String(config[HOME_SCAN_KEY])}` };
  }

  return {
    changed: true,
    contents: serialize({ ...config, [HOME_SCAN_KEY]: HOME_SCAN_DEFAULT }),
    reason: "defaulted",
  };
}

/** Two-space JSON with a trailing newline, the shape a hand-written config already has. */
function serialize(value: Record<string, unknown>): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}