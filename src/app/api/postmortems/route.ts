import { NextResponse } from "next/server";
import { listPostMortems } from "@/lib/postMortem";

// fs access requires the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET — list imported campaign post-mortems (+ any flagged files). Read-only. */
export async function GET() {
  try {
    const { imported, flagged } = await listPostMortems();
    return NextResponse.json({ success: true, imported, flagged });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
