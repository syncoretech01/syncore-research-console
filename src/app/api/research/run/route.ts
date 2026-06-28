import { NextResponse } from "next/server";
import { parseRunRequest, runResearchProject } from "@/lib/researchRunner";

// child_process requires the Node.js runtime; this route is never cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = parseRunRequest(body);
  if (!parsed.ok) {
    return NextResponse.json(
      { success: false, error: parsed.error, details: parsed.details },
      { status: parsed.status },
    );
  }

  try {
    const payload = await runResearchProject(parsed.input);
    return NextResponse.json({ success: true, ...payload });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Research run failed: ${message}` },
      { status: 500 },
    );
  }
}
