/**
 * Safe command runner for Windows.
 *
 * This module NEVER accepts a raw shell string from the frontend. Backend code
 * builds a structured {@link CommandSpec} (an executable + an array of literal
 * argument values) and passes it here. Argument VALUES may contain user input
 * (a search query, a URL, a repo name), so they are passed as discrete,
 * pre-tokenised arguments — never concatenated into a shell command line.
 *
 * - Plain executables (`.exe`) are spawned directly with `shell: false`, which is
 *   injection-proof: Node hands each argument to the process verbatim.
 * - Batch shims (`.cmd` / `.bat`, e.g. npm-installed CLIs like `mcporter`,
 *   `opencli`, `npm`) cannot be launched by CreateProcess directly, so they go
 *   through `cmd.exe /d /s /c` with each argument quoted for argv parsing AND
 *   escaped for cmd metacharacters (the well-tested cross-spawn algorithm).
 */
import { spawn, execFileSync, type SpawnOptions } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { getConfig } from "./appConfig";

/** A whitelisted command produced by backend builders only. */
export interface CommandSpec {
  /** Executable name (resolved via PATH/PATHEXT) or an absolute path. */
  command: string;
  /** Literal argument values. Each becomes exactly one argv entry. */
  args: string[];
  /** Optional human-readable label for logging / UI. */
  label?: string;
}

export interface RunOptions {
  /** Hard timeout in milliseconds. Defaults to {@link DEFAULT_TIMEOUT_MS}. */
  timeoutMs?: number;
  /** Working directory for the child process. */
  cwd?: string;
  /** If set, written to the child's stdin (then closed). Used for large prompts. */
  input?: string;
}

export interface CommandResult {
  success: boolean;
  /** Cosmetic display of what ran (safe to show in the UI). */
  command: string;
  /** Absolute path of the executable that actually ran ("" if not found). */
  resolvedPath: string;
  /** The logical argument values passed to the tool. */
  args: string[];
  /** Working directory the command ran in. */
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  /** True when the executable could not be located on this machine. */
  notFound: boolean;
  /** Populated on spawn error / timeout / missing executable. */
  error?: string;
}

export const DEFAULT_TIMEOUT_MS = 60_000;

/** Cap captured output per stream to keep memory bounded (5 MB). */
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024;

interface ResolvedExecutable {
  file: string;
  isBatch: boolean;
}

const isBatchFile = (file: string) => /\.(cmd|bat)$/i.test(file);

/** Cache of resolved executables (paths are stable during a process run). */
const resolveCache = new Map<string, ResolvedExecutable>();

/** Ask Windows `where.exe` to locate a bare command name (as PowerShell does). */
function whichViaWhere(command: string): string[] {
  try {
    const out = execFileSync("where.exe", [command], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 5_000,
    });
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    // where.exe exits non-zero when nothing is found.
    return [];
  }
}

/**
 * From candidate paths pick the one Windows can actually launch, preferring a
 * real `.exe`, then a `.cmd`/`.bat` shim. (npm installs an extensionless shell
 * shim alongside its `.cmd`; the extensionless one cannot be run directly.)
 */
function pickRunnable(candidates: string[]): ResolvedExecutable | null {
  for (const ext of [".exe", ".com", ".cmd", ".bat"]) {
    const hit = candidates.find((c) => c.toLowerCase().endsWith(ext) && existsSync(c));
    if (hit) return { file: hit, isBatch: isBatchFile(hit) };
  }
  const any = candidates.find((c) => existsSync(c));
  return any ? { file: any, isBatch: isBatchFile(any) } : null;
}

/** PATH + PATHEXT fallback scan (used only if where.exe finds nothing). */
function scanPath(command: string): ResolvedExecutable | null {
  const pathExt = (process.env.PATHEXT || ".COM;.EXE;.BAT;.CMD")
    .split(";")
    .filter(Boolean);
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  const hasExtension = path.extname(command) !== "";

  for (const dir of dirs) {
    if (hasExtension) {
      const full = path.join(dir, command);
      if (existsSync(full)) return { file: full, isBatch: isBatchFile(full) };
      continue;
    }
    for (const ext of pathExt) {
      const full = path.join(dir, command + ext);
      if (existsSync(full)) return { file: full, isBatch: isBatchFile(full) };
    }
  }
  return null;
}

/**
 * Resolve a command to an explicit, launchable executable path.
 *
 * 1. Absolute / relative paths are used as-is (trying common extensions).
 * 2. Bare names are resolved with `where.exe` first (matching how the tools
 *    resolve in PowerShell), preferring a runnable `.exe`/`.cmd`/`.bat`.
 * 3. Falls back to a manual PATH + PATHEXT scan.
 *
 * Successful resolutions are cached for the life of the process.
 */
function resolveExecutable(command: string): ResolvedExecutable | null {
  // A configured explicit path for this tool wins (not cached, so Settings
  // changes take effect without a restart).
  const override = getConfig().toolOverrides[command];
  if (override && existsSync(override)) {
    return { file: override, isBatch: isBatchFile(override) };
  }

  const cached = resolveCache.get(command);
  if (cached) return cached;

  const looksLikePath =
    command.includes("/") || command.includes("\\") || path.isAbsolute(command);

  let resolved: ResolvedExecutable | null;
  if (looksLikePath) {
    const candidates = [command, `${command}.exe`, `${command}.cmd`, `${command}.bat`];
    const hit = candidates.find((c) => existsSync(c));
    resolved = hit ? { file: hit, isBatch: isBatchFile(hit) } : null;
  } else {
    resolved = pickRunnable(whichViaWhere(command)) ?? scanPath(command);
  }

  if (resolved) resolveCache.set(command, resolved);
  return resolved;
}

/** Resolution info for the debug/env endpoint. */
export function resolveExecutableInfo(command: string): {
  command: string;
  resolvedPath: string | null;
  exists: boolean;
  isBatch: boolean;
} {
  const resolved = resolveExecutable(command);
  return {
    command,
    resolvedPath: resolved?.file ?? null,
    exists: resolved !== null,
    isBatch: resolved?.isBatch ?? false,
  };
}

/**
 * Escape an executable path for cmd.exe. Unlike an argument it is NOT wrapped in
 * quotes — spaces and metacharacters (including the parens in `Program Files
 * (x86)`) are caret-escaped so cmd keeps the whole path as one command token.
 * Mirrors the cross-spawn `escapeCommand` algorithm.
 */
function escapeCommandPath(command: string): string {
  return command.replace(/([()\][%!^"`<>&|;, *?])/g, "^$1");
}

/**
 * Quote a single argument for cmd.exe. First applies CommandLineToArgvW quoting
 * (backslash/quote rules), then escapes cmd metacharacters with `^`.
 * `doubleEscape` is used for the arguments of a batch file, which cmd parses an
 * extra time. Mirrors the cross-spawn `escapeArgument` algorithm.
 */
function escapeArgument(arg: string, doubleEscape: boolean): string {
  let value = String(arg);
  // Double up backslashes that precede a quote, then escape the quote.
  value = value.replace(/(\\*)"/g, '$1$1\\"');
  // Double up a trailing run of backslashes (they will precede the closing quote).
  value = value.replace(/(\\*)$/, "$1$1");
  value = `"${value}"`;
  value = value.replace(/([()%!^"<>&|])/g, "^$1");
  if (doubleEscape) value = value.replace(/([()%!^"<>&|])/g, "^$1");
  return value;
}

/** Cosmetic, never executed — used for logging and the UI. */
function displayCommand(spec: CommandSpec): string {
  const parts = [spec.command, ...spec.args].map((part) =>
    /\s/.test(part) ? `"${part}"` : part,
  );
  return parts.join(" ");
}

function collect(maxBytes: number) {
  const chunks: Buffer[] = [];
  let total = 0;
  let truncated = false;
  return {
    push(chunk: Buffer) {
      if (total >= maxBytes) {
        truncated = true;
        return;
      }
      chunks.push(chunk);
      total += chunk.length;
    },
    toString() {
      const text = Buffer.concat(chunks).toString("utf8");
      return truncated ? `${text}\n...[output truncated]` : text;
    },
  };
}

/**
 * Run a whitelisted command with timeout protection. Always resolves (never
 * rejects); inspect {@link CommandResult.success} and `error`.
 */
export function runCommand(spec: CommandSpec, options: RunOptions = {}): Promise<CommandResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const startedAt = Date.now();
  const command = displayCommand(spec);
  const cwd = options.cwd ?? process.cwd();

  const resolved = resolveExecutable(spec.command);
  if (!resolved) {
    return Promise.resolve({
      success: false,
      command,
      resolvedPath: "",
      args: spec.args,
      cwd,
      stdout: "",
      stderr: "",
      exitCode: null,
      timedOut: false,
      durationMs: 0,
      notFound: true,
      error: `CLI tool not found: "${spec.command}". Make sure it is installed and available on PATH (check GET /api/health/env).`,
    });
  }

  return new Promise<CommandResult>((resolve) => {
    let file: string;
    let args: string[];
    const spawnOptions: SpawnOptions = {
      cwd,
      windowsHide: true,
    };

    if (resolved.isBatch) {
      const line = [
        escapeCommandPath(resolved.file),
        ...spec.args.map((arg) => escapeArgument(arg, true)),
      ].join(" ");
      file = process.env.ComSpec || "cmd.exe";
      args = ["/d", "/s", "/c", `"${line}"`];
      spawnOptions.windowsVerbatimArguments = true;
    } else {
      file = resolved.file;
      args = spec.args;
    }

    const child = spawn(file, args, spawnOptions);

    // Feed stdin when provided (e.g. a large prompt for `ollama run`), then close
    // it so the tool knows input is complete.
    if (typeof options.input === "string") {
      child.stdin?.on("error", () => {});
      child.stdin?.write(options.input);
      child.stdin?.end();
    }

    const stdout = collect(MAX_OUTPUT_BYTES);
    const stderr = collect(MAX_OUTPUT_BYTES);
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
      // Best-effort tree kill for batch shims that spawn their own children.
      if (resolved.isBatch && typeof child.pid === "number") {
        const killer = spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
          windowsHide: true,
        });
        // Swallow errors (e.g. taskkill missing) — child.kill() is the primary stop.
        killer.on("error", () => {});
      }
    }, timeoutMs);

    child.stdout?.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr?.on("data", (chunk: Buffer) => stderr.push(chunk));

    const finish = (exitCode: number | null, errorMessage?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const error = timedOut
        ? `Command timed out after ${timeoutMs}ms`
        : errorMessage;
      resolve({
        success: !timedOut && !errorMessage && exitCode === 0,
        command,
        resolvedPath: resolved.file,
        args: spec.args,
        cwd,
        stdout: stdout.toString(),
        stderr: stderr.toString(),
        exitCode,
        timedOut,
        durationMs: Date.now() - startedAt,
        notFound: false,
        error,
      });
    };

    child.on("error", (err: Error) => finish(null, err.message));
    child.on("close", (code) => finish(code));
  });
}
