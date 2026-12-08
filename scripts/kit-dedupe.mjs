#!/usr/bin/env node
/**
 * kit-dedupe — retire the installs pi-kit supersedes.
 *
 * Pi gives a tool name one owner and skips a second extension that registers a taken name, with
 * an error at startup. A machine that installed extensions one at a time and then installed the
 * kit ends up with both, and half of them are skipped. This finds those declarations and removes
 * them, leaving the kit as the single source.
 *
 *   node scripts/kit-dedupe.mjs              # show the plan, change nothing
 *   node scripts/kit-dedupe.mjs --apply      # pi remove each one
 *   node scripts/kit-dedupe.mjs --agent-dir ~/.config/pi
 *
 * The plan lives in src/lib/dedupe.ts, so it is tested; this file reads settings, resolves package
 * names off disk, and runs `pi remove`. It imports TypeScript, so it needs a node that strips
 * types (22.6+, 23.6+ unflagged).
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { conflictingCopies, planDedupe } from "../src/lib/dedupe.ts";

const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const kit = JSON.parse(readFileSync(join(kitRoot, "package.json"), "utf8"));
const bundled = Object.keys(kit.dependencies ?? {});

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const dirFlag = args.indexOf("--agent-dir");
const agentDir =
  dirFlag >= 0 && args[dirFlag + 1]
    ? resolve(args[dirFlag + 1])
    : process.env.PI_CODING_AGENT_DIR
      ? resolve(process.env.PI_CODING_AGENT_DIR)
      : firstExisting([join(homedir(), ".config", "pi"), join(homedir(), ".pi", "agent")]);

function firstExisting(candidates) {
  return candidates.find((candidate) => existsSync(join(candidate, "settings.json"))) ?? candidates[0];
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Resolve a declaration to the package name on disk. Pi lays an npm install out under
 * `<agent>/npm/node_modules/<name>` and a git clone under `<agent>/git/<host>/<owner>/<repo>`, so
 * the spec maps straight onto a path; a relative local path sits beside the settings file that
 * declared it.
 */
function makeNameOf(baseDir) {
  return (source) => {
    let path;
    if (source.startsWith("npm:")) path = join(agentDir, "npm", "node_modules", source.slice(4));
    else if (source.startsWith("git:")) path = join(agentDir, "git", source.slice("git:".length));
    else path = resolve(baseDir, source);
    return readJson(join(path, "package.json"))?.name ?? null;
  };
}

let exitCode = 0;

for (const target of [
  { label: "personal", file: join(agentDir, "settings.json") },
  { label: "project", file: join(process.cwd(), ".pi", "settings.json") },
]) {
  const settings = readJson(target.file);
  if (settings === null) continue;
  const packages = settings.packages ?? [];
  const baseDir = dirname(target.file);
  const { remove } = planDedupe(packages, bundled);

  // Installed one at a time, then superseded by the kit: the kit's copy owns the tool.
  if (remove.length > 0) {
    console.log(`${target.label} (${target.file}) — superseded by ${kit.name}:`);
    for (const source of remove) console.log(`  pi remove ${source}`);
    if (apply) {
      for (const source of remove) {
        // `pi remove` matches on the resolved path, so a relative declaration needs its absolute form.
        const spec = source.startsWith("npm:") ? source : resolve(baseDir, source);
        execFileSync("pi", ["remove", spec], { stdio: "inherit" });
      }
    }
  }

  // The same package declared twice through sources pi treats as distinct — a local kit beside a
  // git kit, for instance. Both load, and every tool they register collides.
  const copies = conflictingCopies(packages, makeNameOf(baseDir));
  if (copies.length > 0) {
    console.log(`${target.label} (${target.file}) — one package declared more than once:`);
    for (const { name, sources } of copies) {
      console.log(`  ${name}: ${sources.join("  +  ")}   ← pi loads both; keep one`);
      exitCode = 1;
    }
  }

  if (remove.length === 0 && copies.length === 0) console.log(`${target.label} (${target.file}) — nothing to retire`);
}

if (!apply) console.log("\nDry run. Re-run with --apply to retire what is listed.");
process.exit(exitCode);