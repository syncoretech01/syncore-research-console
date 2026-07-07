import { NextResponse } from "next/server";
import { listWatchlist, addWatchlist, removeWatchlist } from "@/lib/watchlist";

// fs access requires the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const entries = await listWatchlist();
    return NextResponse.json({ success: true, entries });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Body must be valid JSON." }, { status: 400 });
  }
  const { label, payload, kind } = (body ?? {}) as {
    label?: unknown;
    payload?: unknown;
    kind?: unknown;
  };
  if (typeof payload !== "object" || payload === null) {
    return NextResponse.json({ success: false, error: "A run payload is required." }, { status: 400 });
  }
  const entryKind = kind === "lead-pipeline" ? "lead-pipeline" : "autopilot";
  try {
    const entry = await addWatchlist(
      typeof label === "string" ? label : "",
      payload as Record<string, unknown>,
      entryKind,
    );
    return NextResponse.json({ success: true, entry });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ success: false, error: "An entry id is required." }, { status: 400 });
  }
  try {
    await removeWatchlist(id);
    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
