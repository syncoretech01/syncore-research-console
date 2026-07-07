import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidProjectId } from "@/lib/projectHistory";
import { buildSourcePack } from "@/lib/sourcePack";

// fs access requires the Node.js runtime; never cache.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SourcePackSchema = z.object({
  promptType: z.enum(["strategy", "cold-email", "creative-hooks", "master"]).default("strategy"),
  includeRaw: z.boolean().default(true),
  includeClean: z.boolean().default(true),
  includeReports: z.boolean().default(true),
  maxCharsPerFile: z.coerce.number().int().min(1000).max(30000).default(12000),
  rawMode: z.boolean().default(false),
  customInstructions: z.string().max(20000).optional(),
});

export async function POST(
  request: Request,
  ctx: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await ctx.params;

  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }

  // Allow an empty body (defaults apply).
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = SourcePackSchema.safeParse(body ?? {});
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
    const result = await buildSourcePack(projectId, parsed.data);
    if (!result) {
      return NextResponse.json({ success: false, error: "Project not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to build source pack: ${message}` },
      { status: 500 },
    );
  }
}
