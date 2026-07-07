import { NextResponse } from "next/server";
import { searchProjects } from "@/lib/projectSearch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  if (q.trim().length < 2) {
    return NextResponse.json({ success: true, results: [], query: q });
  }
  try {
    const results = await searchProjects(q.slice(0, 200));
    return NextResponse.json({ success: true, results, query: q });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Search failed: ${message}`, results: [] },
      { status: 500 },
    );
  }
}
