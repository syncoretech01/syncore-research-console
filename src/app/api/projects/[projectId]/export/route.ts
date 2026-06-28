import { existsSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { isValidProjectId, resolveProjectPath } from "@/lib/projectHistory";
import { RESEARCH_ROOT } from "@/lib/fileUtils";
import { runCommand } from "@/lib/commandRunner";
import { buildExportZip } from "@/lib/researchCommands";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Zip the project folder into C:\research\<id>.zip (sibling, so we never zip into ourselves). */
export async function POST(_request: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }
  const root = resolveProjectPath(projectId);
  if (!root || !existsSync(root)) {
    return NextResponse.json({ success: false, error: "Project not found." }, { status: 404 });
  }

  const zipPath = path.join(RESEARCH_ROOT, `${projectId}.zip`);
  try {
    const res = await runCommand(buildExportZip(root, zipPath), { timeoutMs: 120_000 });
    if (!res.success && !existsSync(zipPath)) {
      return NextResponse.json(
        {
          success: false,
          error: `Export failed: ${res.stderr.trim() || res.error || "Compress-Archive error"}`,
        },
        { status: 500 },
      );
    }
    return NextResponse.json({ success: true, zipPath });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Export failed: ${message}` },
      { status: 500 },
    );
  }
}
