import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidProjectId } from "@/lib/projectHistory";
import { generateLocalAnalysis } from "@/lib/localAnalysis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;

const LocalAnalysisSchema = z.object({
  promptType: z.enum(["strategy", "cold-email", "creative-hooks", "master"]).default("strategy"),
  model: z.string().trim().max(100).optional(),
  includeRaw: z.boolean().default(true),
  includeClean: z.boolean().default(true),
  includeReports: z.boolean().default(true),
  maxCharsPerFile: z.coerce.number().int().min(1000).max(30000).default(12000),
  rawMode: z.boolean().default(false),
});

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

  const parsed = LocalAnalysisSchema.safeParse(body ?? {});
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
    const result = await generateLocalAnalysis(projectId, parsed.data);
    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error, model: result.model },
        { status: result.status },
      );
    }
    return NextResponse.json({
      success: true,
      model: result.model,
      output: result.output,
      savedPath: result.savedPath,
      sourcePackPath: result.sourcePackPath,
      durationMs: result.durationMs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Local analysis failed: ${message}` },
      { status: 500 },
    );
  }
}
