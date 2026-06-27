import { NextResponse } from "next/server";
import { isValidProjectId } from "@/lib/projectHistory";
import { listAnalysisOutputs } from "@/lib/analysisOutputs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }

  try {
    const outputs = await listAnalysisOutputs(projectId);
    if (outputs === null) {
      return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
    }
    return NextResponse.json({ success: true, outputs });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to read analysis outputs: ${message}` },
      { status: 500 },
    );
  }
}
