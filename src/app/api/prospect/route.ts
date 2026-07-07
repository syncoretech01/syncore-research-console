import { NextResponse } from "next/server";
import { z } from "zod";
import { runProspect } from "@/lib/prospectMode";

// child_process requires the Node.js runtime; this route is never cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const ProspectSchema = z.object({
  domain: z.string().trim().min(1, "domain is required"),
  service: z.string().trim().max(40).optional(),
  market: z.string().trim().max(120).optional(),
});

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

  const parsed = ProspectSchema.safeParse(body);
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
    const result = await runProspect(parsed.data.domain, {
      service: parsed.data.service,
      market: parsed.data.market,
    });
    if (!result.ok) {
      return NextResponse.json(
        { success: false, error: result.error, details: result.details },
        { status: result.status },
      );
    }
    const { ok: _ok, ...payload } = result;
    void _ok;
    return NextResponse.json({ success: true, ...payload });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Prospect run failed: ${message}` },
      { status: 500 },
    );
  }
}
