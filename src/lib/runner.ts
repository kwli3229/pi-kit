import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Config } from "./config.ts";

const execFileAsync = promisify(execFile);

export interface SpawnResult {
  stdout?: string;
  stderr?: string;
}

export type Spawn = (
  file: string,
  args: string[],
  options: { cwd: string; timeout: number; maxBuffer: number },
) => Promise<SpawnResult>;

const defaultSpawn: Spawn = (file, args, options) => execFileAsync(file, args, options);

export interface Runner {
  /** Run `uv <args>` in the configured repo. Never throws: errors come back as text. */
  run(args: string[]): Promise<string>;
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
        const { stdout } = await spawn("uv", ["run", "--no-sync", ...args], {
          cwd: config.repo,
          timeout: config.timeoutMs,
          maxBuffer,
        });
        return (stdout ?? "").trim();
      } catch (error) {
        const e = error as SpawnResult & { message?: string };
        const output = [e.stdout, e.stderr]
          .filter((part): part is string => Boolean(part && part.trim()))
          .join("\n")
          .trim();
        return output || `command failed: ${e.message ?? "unknown error"}`;
      }
    },
  };
}