import { NextResponse } from "next/server";
import { listDigests } from "@/lib/watchlist";

// fs access requires the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const digests = await listDigests();
    return NextResponse.json({ success: true, digests });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
