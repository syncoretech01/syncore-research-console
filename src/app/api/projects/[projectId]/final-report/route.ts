import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidProjectId } from "@/lib/projectHistory";
import { buildFinalReport } from "@/lib/analysisOutputs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FinalReportSchema = z.object({
  title: z.string().trim().min(1, "title is required").max(120, "title too long (max 120)"),
  includeOutputs: z.array(z.string()).default([]),
  extraNotes: z.string().max(250000, "extraNotes too long (max 250000)").default(""),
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

  const parsed = FinalReportSchema.safeParse(body);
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
    const result = await buildFinalReport(
      projectId,
      parsed.data.title,
      parsed.data.includeOutputs,
      parsed.data.extraNotes,
    );
    if (!result) {
      return NextResponse.json({ success: false, error: "Project not found." }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      finalReportPath: result.finalReportPath,
      finalReportContent: result.finalReportContent,
      includedOutputs: result.includedOutputs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to build final report: ${message}` },
      { status: 500 },
    );
  }
}
