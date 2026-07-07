import { NextResponse } from "next/server";
import { runCommand } from "@/lib/commandRunner";
import { resolveOllama } from "@/lib/researchCommands";

// child_process requires the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Read-only: list locally installed Ollama models (`ollama list`) so Settings can
 * offer a picker instead of making the user type the model string.
 */
export async function GET() {
  const res = await runCommand(
    { command: resolveOllama(), args: ["list"], label: "ollama list" },
    { timeoutMs: 15_000 },
  );

  if (!res.success) {
    return NextResponse.json({
      success: false,
      models: [],
      error: res.notFound
        ? "Ollama not found. Install it from https://ollama.com."
        : res.stderr.trim() || res.error || "`ollama list` failed.",
    });
  }

  // Output is a table; the first column of each non-header line is the model name.
  const models = res.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !/^NAME\b/i.test(line))
    .map((line) => line.split(/\s+/)[0])
    .filter(Boolean);

  return NextResponse.json({ success: true, models });
}
