import { NextResponse } from "next/server";
import { runCommand } from "@/lib/commandRunner";

// child_process requires the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DOCTOR_TIMEOUT_MS = 30_000;

/**
 * Runs `opencli doctor` — the browser-bridge connectivity check that the social
 * channels (Reddit, Twitter/X, LinkedIn, Instagram, Facebook, YouTube search)
 * depend on. Read-only diagnostic; also surfaces available toolchain updates.
 */
export async function GET() {
  const result = await runCommand(
    { command: "opencli", args: ["doctor"], label: "OpenCLI doctor" },
    { timeoutMs: DOCTOR_TIMEOUT_MS },
  );
  const output = (result.stdout || result.stderr || result.error || "").trim();
  return NextResponse.json({
    success: result.success,
    available: !result.notFound,
    output: output || "(no output)",
  });
}
