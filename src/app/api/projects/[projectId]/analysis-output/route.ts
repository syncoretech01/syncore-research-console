import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidProjectId } from "@/lib/projectHistory";
import { saveAnalysisOutput } from "@/lib/analysisOutputs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SaveSchema = z.object({
  outputType: z.enum(["strategy", "cold-email", "creative-hooks", "master", "custom"]),
  title: z.string().trim().min(1, "title is required").max(120, "title too long (max 120)"),
  content: z.string().min(1, "content is required").max(250000, "content too long (max 250000)"),
});

export async function POST(request: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = SaveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: "Invalid request.",
        details: parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "body"}: ${issue.message}`,
        ),
      },
      { status: 400 },
    );
  }

  try {
    const result = await saveAnalysisOutput(
      projectId,
      parsed.data.outputType,
      parsed.data.title,
      parsed.data.content,
    );
    if (!result) {
      return NextResponse.json({ success: false, error: "Project not found." }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      output: result.output,
      savedPath: result.savedPath,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to save analysis output: ${message}` },
      { status: 500 },
    );
  }
}
