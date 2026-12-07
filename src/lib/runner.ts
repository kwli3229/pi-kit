import { execFile } from "node:child_process";
import { existsSync, accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Config } from "./config.ts";

const execFileAsync = promisify(execFile);

export interface SpawnResult {
  stdout?: string;
  stderr?: string;
}

export interface SpawnOptions {
  cwd: string;
  timeout: number;
  maxBuffer: number;
  env: NodeJS.ProcessEnv;
}

export type Spawn = (
  file: string,
  args: string[],
  options: SpawnOptions,
) => Promise<SpawnResult>;

const defaultSpawn: Spawn = (file, args, options) => execFileAsync(file, args, options);

export interface Runner {
  /** Run `uv <args>` in the configured repo. Never throws: errors come back as text. */
  run(args: string[]): Promise<string>;
}

/**
 * Directories a user-installed `uv` commonly lives in. pi may be launched from a GUI or a
 * minimal shell whose PATH omits them, which otherwise surfaces as `spawn uv ENOENT`.
 */
export function extraPathDirs(): string[] {
  const home = homedir();
  return [
    join(home, ".local", "bin"),
    join(home, ".cargo", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
  ];
}

function executable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve the uv binary: explicit override first, then a bare `uv` on PATH, then the usual
 * install locations. Returns the name to spawn plus a PATH that covers those locations.
 */
export function resolveUv(config: Config, env: NodeJS.ProcessEnv = process.env): {
  file: string;
  env: NodeJS.ProcessEnv;
} {
  const override = config.uvBin || env.PI_KIT_UV?.trim();
  const dirs = extraPathDirs();
  const path = [env.PATH ?? "", ...dirs].filter(Boolean).join(":");
  if (override) return { file: override, env: { ...env, PATH: path } };
  for (const dir of dirs) {
    const candidate = join(dir, "uv");
    if (existsSync(candidate) && executable(candidate)) {
      return { file: candidate, env: { ...env, PATH: path } };
    }
  }
  return { file: "uv", env: { ...env, PATH: path } };
}


export interface RunnerOptions {
  spawn?: Spawn;
  maxBuffer?: number;
}

/**
 * Thin wrapper over `uv run --no-sync <tool>`. Command handlers want a string to print,
 * so both streams are joined and a failure degrades to a message instead of an exception.
 */
export function createRunner(config: Config, options: RunnerOptions = {}): Runner {
  const spawn = options.spawn ?? defaultSpawn;
  const maxBuffer = options.maxBuffer ?? 4 * 1024 * 1024;
  return {
    async run(args: string[]): Promise<string> {
      try {
        const { file, env } = resolveUv(config);
        const { stdout } = await spawn(file, ["run", "--no-sync", ...args], {
          cwd: config.repo,
          timeout: config.timeoutMs,
          maxBuffer,
          env,
        });
        return (stdout ?? "").trim();
      } catch (error) {
        const e = error as SpawnResult & { message?: string };
        const output = [e.stdout, e.stderr]
          .filter((part): part is string => Boolean(part && part.trim()))
          .join("\n")
          .trim();
        const detail = (error as Error).message ?? "unknown error";
        if (!output) {
          // A spawn that never started is the one failure worth explaining.
          return /ENOENT/.test(detail)
            ? "uv not found on PATH; set PI_KIT_UV to its full path"
            : `command failed: ${detail}`;
        }
        return output;
      }
    },
  };
}