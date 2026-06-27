import { NextResponse } from "next/server";
import { isValidProjectId } from "@/lib/projectHistory";
import { getAnalysisOutput, isValidOutputId } from "@/lib/analysisOutputs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ projectId: string; outputId: string }> },
) {
  const { projectId, outputId } = await ctx.params;
  if (!isValidProjectId(projectId) || !isValidOutputId(outputId)) {
    return NextResponse.json({ success: false, error: "Invalid id." }, { status: 400 });
  }

  try {
    const result = await getAnalysisOutput(projectId, outputId);
    if (!result) {
      return NextResponse.json(
        { success: false, error: "Analysis output not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({
      success: true,
      output: result.output,
      content: result.content,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to read analysis output: ${message}` },
      { status: 500 },
    );
  }
}
