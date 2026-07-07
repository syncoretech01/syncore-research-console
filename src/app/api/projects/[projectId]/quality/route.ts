import { NextResponse } from "next/server";
import { isValidProjectId } from "@/lib/projectHistory";
import { computeResearchQuality } from "@/lib/researchQuality";

// fs access requires the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }
  try {
    const quality = await computeResearchQuality(projectId);
    if (!quality) {
      return NextResponse.json({ success: false, error: "Project not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, quality });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to compute research quality: ${message}` },
      { status: 500 },
    );
  }
}
