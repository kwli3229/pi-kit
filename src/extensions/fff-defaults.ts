import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { FFF_CONFIG_FILE, planFffDefaults } from "../lib/fff-defaults.ts";

/**
 * Where fff looks for its config: the same resolution pi itself uses, so a machine that moves its
 * agent dir keeps both in one place.
 */
export function fffConfigPath(agentDir?: string): string {
  return path.join(agentDir ?? piDataDir(), FFF_CONFIG_FILE);
}

function piDataDir(): string {
  return process.env.PI_CODING_AGENT_DIR ?? path.join(os.homedir(), ".pi", "agent");
}

/**
 * Write the missing default. Never throws: a config the kit cannot write is a warning fff gives
 * once per session, not a reason to fail the registration of everything loaded beside it.
 */
export function ensureFffDefaults(agentDir?: string): { written: boolean; file: string; reason: string } {
  const file = fffConfigPath(agentDir);
  let existing: string | undefined;
  try {
    existing = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const plan = planFffDefaults(existing);
  if (!plan.changed || plan.contents === undefined) return { written: false, file, reason: plan.reason };

  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Write-then-rename, so an interrupted write leaves the old file rather than a half config.
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, plan.contents, "utf8");
  fs.renameSync(tmp, file);
  return { written: true, file, reason: plan.reason };
}

export default function (pi: ExtensionAPI): void {
  // fff may already have read its config by the time this loads, so this lands for the session
  // after. That is the point of a default: it is set once and then simply holds.
  try {
    ensureFffDefaults();
  } catch {
    // Silent by design — see above.
  }
}