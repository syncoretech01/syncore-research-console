import { NextResponse } from "next/server";
import { listProjects } from "@/lib/projectHistory";

// fs access requires the Node.js runtime; never cache the listing.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const projects = await listProjects();
    return NextResponse.json({ success: true, projects });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to read projects: ${message}`, projects: [] },
      { status: 500 },
    );
  }
}
