import { NextResponse } from "next/server";
import { isValidProjectId } from "@/lib/projectHistory";
import { listReports } from "@/lib/reportLibrary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }

  try {
    const reports = await listReports(projectId);
    if (reports === null) {
      return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
    }
    return NextResponse.json({ success: true, reports });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to read reports: ${message}` },
      { status: 500 },
    );
  }
}
