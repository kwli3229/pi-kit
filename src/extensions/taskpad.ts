import fs from "node:fs/promises";
import path from "node:path";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";

interface Task {
  id: number;
  text: string;
  done: boolean;
  createdAt: number;
  doneAt?: number;
}

const STORE_PATH = path.join(process.env.HOME ?? ".", ".pi", "agent", "taskpad.org");
const LEGACY_JSON_PATH = path.join(process.env.HOME ?? ".", ".pi", "agent", "taskpad.json");
const STORE_DIR = path.dirname(STORE_PATH);

const TaskPadParams = Type.Object({
  action: StringEnum(["list", "add", "done", "clear"] as const),
  text: Type.Optional(Type.String({ description: "Task text (for add)" })),
  id: Type.Optional(Type.Number({ description: "Task ID (for done)" })),
});

let tasks: Task[] = [];
let nextId = 1;
let loaded = false;
let loadPromise: Promise<void> | undefined;

function normalizeTasks(value: unknown): Task[] {
  if (!Array.isArray(value)) return [];
  const out: Task[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const t = item as Partial<Task>;
    if (typeof t.id !== "number" || typeof t.text !== "string" || typeof t.done !== "boolean") continue;
    out.push({
      id: t.id,
      text: t.text,
      done: t.done,
      createdAt: typeof t.createdAt === "number" ? t.createdAt : Date.now(),
      doneAt: typeof t.doneAt === "number" ? t.doneAt : undefined,
    });
  }
  return out.sort((a, b) => a.id - b.id);
}

function parseOrgDate(value: string): number | undefined {
  const parsed = Date.parse(value.trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseOrgTasks(text: string): Task[] {
  const tasks: Task[] = [];
  const lines = text.split(/\r?\n/);
  let current: Partial<Task> | undefined;
  let inProps = false;

  const finishCurrent = () => {
    if (!current) return;
    if (typeof current.id === "number" && typeof current.text === "string" && typeof current.done === "boolean") {
      tasks.push({
        id: current.id,
        text: current.text,
        done: current.done,
        createdAt: typeof current.createdAt === "number" ? current.createdAt : Date.now(),
        doneAt: typeof current.doneAt === "number" ? current.doneAt : undefined,
      });
    }
    current = undefined;
    inProps = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const heading = line.match(/^\*\s+(TODO|DONE)\s+\[#(\d+)\]\s+(.*)$/);
    if (heading) {
      finishCurrent();
      current = {
        done: heading[1] === "DONE",
        id: Number.parseInt(heading[2] ?? "", 10),
        text: (heading[3] ?? "").trim(),
      };
      continue;
    }

    if (!current) continue;

    if (line === ":PROPERTIES:") {
      inProps = true;
      continue;
    }
    if (line === ":END:") {
      inProps = false;
      continue;
    }

    if (!inProps) continue;

    const prop = line.match(/^:(ID|CREATED|DONE):\s*(.*)$/);
    if (!prop) continue;

    if (prop[1] === "ID") {
      const id = Number.parseInt(prop[2] ?? "", 10);
      if (Number.isFinite(id)) current.id = id;
      continue;
    }
    if (prop[1] === "CREATED") {
      const created = parseOrgDate(prop[2] ?? "");
      if (created !== undefined) current.createdAt = created;
      continue;
    }
    if (prop[1] === "DONE") {
      const doneAt = parseOrgDate(prop[2] ?? "");
      if (doneAt !== undefined) current.doneAt = doneAt;
    }
  }

  finishCurrent();
  return tasks.sort((a, b) => a.id - b.id);
}

function formatOrgDate(ms: number): string {
  return new Date(ms).toISOString();
}

function toOrgText(): string {
  const header = [
    "#+title: Pi Task Pad",
    "#+description: Upcoming tasks managed from Pi",
    "",
  ];

  if (tasks.length === 0) {
    return [...header, "# No tasks yet.", ""].join("\n");
  }

  const body: string[] = [];
  for (const task of tasks) {
    body.push(`* ${task.done ? "DONE" : "TODO"} [#${task.id}] ${task.text}`);
    body.push(":PROPERTIES:");
    body.push(`:ID: ${task.id}`);
    body.push(`:CREATED: ${formatOrgDate(task.createdAt)}`);
    if (task.doneAt !== undefined) {
      body.push(`:DONE: ${formatOrgDate(task.doneAt)}`);
    }
    body.push(":END:");
    body.push("");
  }

  return [...header, ...body].join("\n");
}

function formatTasks(): string {
  if (tasks.length === 0) {
    return "No tasks yet.";
  }
  const lines = tasks.map((task) => {
    const mark = task.done ? "x" : " ";
    return `[${mark}] #${task.id} ${task.text}`;
  });
  const open = tasks.filter((task) => !task.done).length;
  return [`Tasks: ${open} open / ${tasks.length} total`, "", ...lines].join("\n");
}

async function writeStore(): Promise<void> {
  await fs.mkdir(STORE_DIR, { recursive: true });
  const tmp = `${STORE_PATH}.tmp`;
  await fs.writeFile(tmp, toOrgText(), "utf8");
  await fs.rename(tmp, STORE_PATH);
}

async function loadTasks(): Promise<void> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    tasks = parseOrgTasks(raw);
  } catch (error: any) {
    if (error?.code === "ENOENT") {
      try {
        const legacy = await fs.readFile(LEGACY_JSON_PATH, "utf8");
        const parsed = JSON.parse(legacy) as { tasks?: unknown; nextId?: unknown };
        tasks = normalizeTasks(parsed.tasks);
        const maxId = tasks.reduce((m, task) => Math.max(m, task.id), 0);
        nextId = typeof parsed.nextId === "number" && parsed.nextId > maxId ? parsed.nextId : maxId + 1;
        await writeStore();
        loaded = true;
        return;
      } catch (legacyError: any) {
        if (legacyError?.code !== "ENOENT") {
          throw legacyError;
        }
        tasks = [];
        nextId = 1;
        loaded = true;
        return;
      }
    }
    throw error;
  }

  const maxId = tasks.reduce((m, task) => Math.max(m, task.id), 0);
  nextId = maxId + 1;
  loaded = true;
}

async function ensureLoaded(): Promise<void> {
  if (loaded) return;
  if (!loadPromise) {
    loadPromise = loadTasks().finally(() => {
      loadPromise = undefined;
    });
  }
  await loadPromise;
}

async function addTask(text: string): Promise<Task> {
  const task: Task = { id: nextId++, text: text.trim().replace(/\s+/g, " "), done: false, createdAt: Date.now() };
  tasks.push(task);
  await writeStore();
  return task;
}

async function markTaskDone(id: number): Promise<Task | undefined> {
  const task = tasks.find((t) => t.id === id);
  if (!task) return undefined;
  task.done = true;
  task.doneAt = Date.now();
  await writeStore();
  return task;
}

async function clearTasks(): Promise<number> {
  const count = tasks.length;
  tasks = [];
  nextId = 1;
  await writeStore();
  return count;
}

async function showTasks(ctx: ExtensionCommandContext): Promise<void> {
  await ensureLoaded();
  ctx.ui.notify(formatTasks(), tasks.length ? "info" : "warning");
}

export default function (pi: ExtensionAPI) {
  pi.on("session_start", async () => {
    await ensureLoaded();
  });

  pi.registerTool({
    name: "taskpad",
    label: "Taskpad",
    description: "Manage a small upcoming-task list. Actions: list, add, done, clear",
    parameters: TaskPadParams,
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      await ensureLoaded();

      switch (params.action) {
        case "list":
          return {
            content: [{ type: "text", text: formatTasks() }],
            details: { tasks: [...tasks], nextId },
          };
        case "add": {
          if (!params.text?.trim()) {
            return {
              content: [{ type: "text", text: "Error: text required for add" }],
              details: { tasks: [...tasks], nextId, error: "text required" },
            };
          }
          const task = await addTask(params.text);
          if (ctx.hasUI) ctx.ui.notify(`Added task #${task.id}: ${task.text}`, "info");
          return {
            content: [{ type: "text", text: `Added task #${task.id}: ${task.text}` }],
            details: { tasks: [...tasks], nextId },
          };
        }
        case "done": {
          if (typeof params.id !== "number") {
            return {
              content: [{ type: "text", text: "Error: id required for done" }],
              details: { tasks: [...tasks], nextId, error: "id required" },
            };
          }
          const task = await markTaskDone(params.id);
          if (!task) {
            return {
              content: [{ type: "text", text: `Task #${params.id} not found` }],
              details: { tasks: [...tasks], nextId, error: `#${params.id} not found` },
            };
          }
          if (ctx.hasUI) ctx.ui.notify(`Completed task #${task.id}: ${task.text}`, "info");
          return {
            content: [{ type: "text", text: `Completed task #${task.id}: ${task.text}` }],
            details: { tasks: [...tasks], nextId },
          };
        }
        case "clear": {
          const count = await clearTasks();
          if (ctx.hasUI) ctx.ui.notify(`Cleared ${count} tasks`, "info");
          return {
            content: [{ type: "text", text: `Cleared ${count} tasks` }],
            details: { tasks: [], nextId },
          };
        }
      }
      // Exhaustive above; the tool signature still demands a result for anything else.
      return {
        content: [{ type: "text", text: `Unknown action: ${String(params.action)}` }],
        details: { tasks: [...tasks], nextId, error: "unknown action" },
      };
    },
  });

  pi.registerCommand("tasks", {
    description: "Show the task pad",
    handler: async (_args, ctx) => {
      await showTasks(ctx);
    },
  });

  pi.registerCommand("task-add", {
    description: "Add a task: /task-add buy batteries",
    handler: async (args, ctx) => {
      await ensureLoaded();
      const text = args.trim();
      if (!text) {
        ctx.ui.notify("Usage: /task-add <task text>", "warning");
        return;
      }
      const task = await addTask(text);
      ctx.ui.notify(`Added task #${task.id}: ${task.text}`, "info");
    },
  });

  pi.registerCommand("task-done", {
    description: "Mark a task done: /task-done 3",
    handler: async (args, ctx) => {
      await ensureLoaded();
      const id = Number.parseInt(args.trim(), 10);
      if (!Number.isFinite(id)) {
        ctx.ui.notify("Usage: /task-done <task id>", "warning");
        return;
      }
      const task = await markTaskDone(id);
      if (!task) {
        ctx.ui.notify(`Task #${id} not found`, "warning");
        return;
      }
      ctx.ui.notify(`Completed task #${task.id}: ${task.text}`, "info");
    },
  });

  pi.registerCommand("task-clear", {
    description: "Clear all tasks",
    handler: async (_args, ctx) => {
      await ensureLoaded();
      if (ctx.hasUI) {
        const ok = await ctx.ui.confirm("Clear task pad?", "Delete all tasks?");
        if (!ok) return;
      }
      const count = await clearTasks();
      ctx.ui.notify(`Cleared ${count} tasks`, "info");
    },
  });
}
