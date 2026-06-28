import { existsSync } from "node:fs";
import { NextResponse } from "next/server";
import { isValidProjectId, resolveProjectPath } from "@/lib/projectHistory";
import { runCommand } from "@/lib/commandRunner";
import { buildOpenFolder } from "@/lib/researchCommands";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Open the project folder in Windows Explorer (the one action that touches the OS shell). */
export async function POST(_request: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }
  const root = resolveProjectPath(projectId);
  if (!root || !existsSync(root)) {
    return NextResponse.json({ success: false, error: "Project not found." }, { status: 404 });
  }

  try {
    const res = await runCommand(buildOpenFolder(root), { timeoutMs: 10_000 });
    // explorer.exe frequently returns a non-zero exit code even on success;
    // only a missing executable is a real failure here.
    if (res.notFound) {
      return NextResponse.json({ success: false, error: res.error }, { status: 500 });
    }
    return NextResponse.json({ success: true, opened: root });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Could not open folder: ${message}` },
      { status: 500 },
    );
  }
}
