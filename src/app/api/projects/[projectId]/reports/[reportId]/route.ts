import { NextResponse } from "next/server";
import { isValidProjectId } from "@/lib/projectHistory";
import { getReport, isValidReportId } from "@/lib/reportLibrary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ projectId: string; reportId: string }> },
) {
  const { projectId, reportId } = await ctx.params;
  if (!isValidProjectId(projectId) || !isValidReportId(reportId)) {
    return NextResponse.json({ success: false, error: "Invalid id." }, { status: 400 });
  }

  try {
    const result = await getReport(projectId, reportId);
    if (!result) {
      return NextResponse.json({ success: false, error: "Report not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, report: result.report, content: result.content });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to read report: ${message}` },
      { status: 500 },
    );
  }
}
