/**
 * Local LLM analysis (Ollama) as a reusable library.
 *
 * Builds an AI source pack for a project, pipes it into `ollama run <model>` via
 * stdin, and saves the response as an Analysis Output. Extracted from the
 * local-analysis route so both the route and Autopilot can share one code path.
 * Stays local-only and contained to the project's folder.
 */
import { buildSourcePack, type PromptType } from "./sourcePack";
import { saveAnalysisOutput, type AnalysisOutputMeta } from "./analysisOutputs";
import { runCommand } from "./commandRunner";
import { buildOllama } from "./researchCommands";
import { getConfig } from "./appConfig";
import { stripAnsi } from "./text";

// Local generation can be slow on CPU; give it generous headroom.
const OLLAMA_TIMEOUT_MS = 600_000;

export interface LocalAnalysisOptions {
  promptType: PromptType;
  /** Override the configured model (falls back to appConfig.ollamaModel). */
  model?: string;
  includeRaw: boolean;
  includeClean: boolean;
  includeReports: boolean;
  maxCharsPerFile: number;
  rawMode: boolean;
}

export type LocalAnalysisResult =
  | {
      ok: true;
      model: string;
      output: AnalysisOutputMeta;
      savedPath: string;
      sourcePackPath: string;
      durationMs: number;
    }
  | { ok: false; status: number; error: string; model?: string; sourcePackPath?: string };

/**
 * Build the source pack and run it through the local model, saving the result.
 * Returns a discriminated result; the source pack path is included even when the
 * model step fails (the pack was still produced).
 */
export async function generateLocalAnalysis(
  projectId: string,
  options: LocalAnalysisOptions,
): Promise<LocalAnalysisResult> {
  const model = (options.model || getConfig().ollamaModel).trim();
  if (!model) {
    return {
      ok: false,
      status: 400,
      error:
        "No Ollama model configured. Set one in Settings (e.g. llama3.1:8b) or pull a model with `ollama pull`.",
    };
  }

  // 1. Build the source pack (also saves reports/ai-source-pack-<type>.md).
  const pack = await buildSourcePack(projectId, {
    promptType: options.promptType,
    includeRaw: options.includeRaw,
    includeClean: options.includeClean,
    includeReports: options.includeReports,
    maxCharsPerFile: options.maxCharsPerFile,
    rawMode: options.rawMode,
  });
  if (!pack) return { ok: false, status: 404, error: "Project not found.", model };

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
    return {
      ok: false,
      status: 502,
      error: `Local analysis failed: ${hint}`,
      model,
      sourcePackPath: pack.sourcePackPath,
    };
  }

  // 3. Save the response straight into Analysis Outputs.
  const saved = await saveAnalysisOutput(
    projectId,
    options.promptType,
    `Local Ollama (${model}) — ${options.promptType}`,
    analysis,
  );
  if (!saved) {
    return {
      ok: false,
      status: 500,
      error: "Failed to save the analysis output.",
      model,
      sourcePackPath: pack.sourcePackPath,
    };
  }

  return {
    ok: true,
    model,
    output: saved.output,
    savedPath: saved.savedPath,
    sourcePackPath: pack.sourcePackPath,
    durationMs: res.durationMs,
  };
}
