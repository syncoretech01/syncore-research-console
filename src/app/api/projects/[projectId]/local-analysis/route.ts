import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidProjectId } from "@/lib/projectHistory";
import { buildSourcePack } from "@/lib/sourcePack";
import { saveAnalysisOutput } from "@/lib/analysisOutputs";
import { runCommand } from "@/lib/commandRunner";
import { buildOllama } from "@/lib/researchCommands";
import { getConfig } from "@/lib/appConfig";
import { stripAnsi } from "@/lib/text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;

// Local generation can be slow on CPU; give it generous headroom.
const OLLAMA_TIMEOUT_MS = 600_000;

const LocalAnalysisSchema = z.object({
  promptType: z.enum(["strategy", "cold-email", "creative-hooks", "master"]).default("strategy"),
  model: z.string().trim().max(100).optional(),
  includeRaw: z.boolean().default(true),
  includeClean: z.boolean().default(true),
  includeReports: z.boolean().default(true),
  maxCharsPerFile: z.coerce.number().int().min(1000).max(30000).default(12000),
  rawMode: z.boolean().default(false),
});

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

  const parsed = LocalAnalysisSchema.safeParse(body ?? {});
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

  const model = (parsed.data.model || getConfig().ollamaModel).trim();
  if (!model) {
    return NextResponse.json(
      {
        success: false,
        error:
          "No Ollama model configured. Set one in Settings (e.g. llama3.1:8b) or pull a model with `ollama pull`.",
      },
      { status: 400 },
    );
  }

  try {
    // 1. Build the source pack (also saves reports/ai-source-pack-<type>.md).
    const pack = await buildSourcePack(projectId, {
      promptType: parsed.data.promptType,
      includeRaw: parsed.data.includeRaw,
      includeClean: parsed.data.includeClean,
      includeReports: parsed.data.includeReports,
      maxCharsPerFile: parsed.data.maxCharsPerFile,
      rawMode: parsed.data.rawMode,
    });
    if (!pack) {
      return NextResponse.json({ success: false, error: "Project not found." }, { status: 404 });
    }

    // 2. Pipe the source pack into `ollama run <model>` via stdin.
    const res = await runCommand(buildOllama(model), {
      input: pack.sourcePack,
      timeoutMs: OLLAMA_TIMEOUT_MS,
    });

    const analysis = stripAnsi(res.stdout).trim();
    if (!res.success || !analysis) {
      const hint = res.notFound
        ? "Ollama was not found. Install it from https://ollama.com and ensure a model is pulled."
        : res.timedOut
          ? `Ollama timed out after ${OLLAMA_TIMEOUT_MS / 1000}s. Try a smaller model or fewer files.`
          : res.stderr.trim() || res.error || "Ollama produced no output.";
      return NextResponse.json(
        { success: false, error: `Local analysis failed: ${hint}`, model },
        { status: 502 },
      );
    }

    // 3. Save the response straight into Analysis Outputs.
    const saved = await saveAnalysisOutput(
      projectId,
      parsed.data.promptType,
      `Local Ollama (${model}) — ${parsed.data.promptType}`,
      analysis,
    );
    if (!saved) {
      return NextResponse.json(
        { success: false, error: "Failed to save the analysis output." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      model,
      output: saved.output,
      savedPath: saved.savedPath,
      sourcePackPath: pack.sourcePackPath,
      durationMs: res.durationMs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Local analysis failed: ${message}`, model },
      { status: 500 },
    );
  }
}
