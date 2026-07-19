import { NextResponse } from "next/server";
import { isValidProjectId } from "@/lib/projectHistory";
import {
  deriveNicheBriefDraft,
  readNicheBrief,
  writeNicheBrief,
} from "@/lib/nicheBrief";

// fs access requires the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET — return a derived draft brief plus any brief already written for the
 * project. Nothing is written; this only reads project metadata + analysis.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }

  try {
    const derived = await deriveNicheBriefDraft(projectId);
    if (!derived.ok) {
      return NextResponse.json({ success: false, error: derived.error }, { status: derived.status });
    }
    const existing = await readNicheBrief(projectId);
    return NextResponse.json({ success: true, ...derived.data, existing });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to build draft: ${message}` },
      { status: 500 },
    );
  }
}

/**
 * POST — validate and write niche-brief.json into the project folder. The body
 * carries only the editable fields; the server stamps version, consoleProjectId,
 * and generatedAt, then validates the whole object before writing.
 */
export async function POST(request: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  try {
    const result = await writeNicheBrief(projectId, body);
    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error, errors: result.errors },
        { status: result.status },
      );
    }
    return NextResponse.json({ success: true, brief: result.brief, path: result.path });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to write niche brief: ${message}` },
      { status: 500 },
    );
  }
}
