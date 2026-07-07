import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidProjectId, updateProjectTags } from "@/lib/projectHistory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TagsSchema = z.object({ tags: z.array(z.string()).default([]) });

export async function POST(request: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  if (!isValidProjectId(projectId)) {
    return NextResponse.json({ success: false, error: "Invalid project id." }, { status: 400 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = TagsSchema.safeParse(body ?? {});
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
    const tags = await updateProjectTags(projectId, parsed.data.tags);
    if (tags === null) {
      return NextResponse.json({ success: false, error: "Project not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, tags });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Failed to update tags: ${message}` },
      { status: 500 },
    );
  }
}
