import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidProjectId } from "@/lib/projectHistory";
import { buildPrintHtml, isValidReportId } from "@/lib/reportLibrary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PrintSchema = z.object({
  title: z.string().trim().max(160, "title too long (max 160)").optional(),
  reportStyle: z.enum(["internal", "client"]).default("internal"),
  includeMetadata: z.boolean().default(false),
});

export async function POST(
  request: Request,
  ctx: { params: Promise<{ projectId: string; reportId: string }> },
) {
  const { projectId, reportId } = await ctx.params;
  if (!isValidProjectId(projectId) || !isValidReportId(reportId)) {
    return NextResponse.json({ success: false, error: "Invalid id." }, { status: 400 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = PrintSchema.safeParse(body ?? {});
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
    const result = await buildPrintHtml(projectId, reportId, {
      title: parsed.data.title,
      reportStyle: parsed.data.reportStyle,
      includeMetadata: parsed.data.includeMetadata,
    });
    if (!result) {
      return NextResponse.json({ success: false, error: "Report not found." }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      htmlPath: result.htmlPath,
      htmlContent: result.htmlContent,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to build print HTML: ${message}` },
      { status: 500 },
    );
  }
}
