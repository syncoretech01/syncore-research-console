/**
 * Autopilot — one shot from research inputs to a finished brief.
 *
 * Chains the existing pieces with no new command surface:
 *   1. runResearchProject   — create the project, run the channels
 *   2. generateLocalAnalysis — source pack + local Ollama analysis (best effort)
 *   3. buildFinalReport     — assemble the analysis into a final markdown report
 *
 * If the local model is unavailable the run still completes: the research and
 * source pack are produced and a (thinner) final report is written, with a
 * warning explaining the AI step was skipped.
 */
import path from "node:path";
import {
  runResearchProject,
  type ResolvedRunInput,
  type RunEvent,
} from "./researchRunner";
import { generateLocalAnalysis } from "./localAnalysis";
import { buildFinalReport } from "./analysisOutputs";
import type { PromptType } from "./sourcePack";
import type { StepResult } from "./apiTypes";

export type AutopilotStage =
  | "research"
  | "analysis"
  | "final-report"
  | "done";

export type AutopilotEvent =
  | RunEvent
  | { type: "stage"; stage: AutopilotStage; message: string };

export interface AutopilotOptions {
  /** Which analysis prompt to run (default "master"). */
  promptType?: PromptType;
  /** Override the Ollama model (falls back to appConfig). */
  model?: string;
  /** Final report title (default "<projectName> — Autopilot Brief"). */
  reportTitle?: string;
}

export interface AutopilotResult {
  folder: string;
  projectId: string;
  results: StepResult[];
  warnings: string[];
  analysisSaved: boolean;
  model?: string;
  analysisOutputId?: string;
  sourcePackPath?: string;
  finalReportPath?: string;
  finalReportContent?: string;
}

/** Run the full research → analysis → report chain for a validated run input. */
export async function runAutopilot(
  input: ResolvedRunInput,
  options: AutopilotOptions = {},
  onEvent?: (event: AutopilotEvent) => void,
): Promise<AutopilotResult> {
  const promptType = options.promptType ?? "master";
  const warnings: string[] = [];

  // 1. Research.
  onEvent?.({ type: "stage", stage: "research", message: "Running research channels…" });
  const payload = await runResearchProject(input, (e) => onEvent?.(e));
  const projectId = path.basename(payload.folder);

  // 2. Source pack + local analysis (best effort — degrade gracefully).
  onEvent?.({
    type: "stage",
    stage: "analysis",
    message: "Building source pack and running local analysis…",
  });
  const analysis = await generateLocalAnalysis(projectId, {
    promptType,
    model: options.model,
    includeRaw: true,
    includeClean: true,
    includeReports: false,
    maxCharsPerFile: 12000,
    rawMode: false,
  });

  let analysisSaved = false;
  let analysisOutputId: string | undefined;
  let model: string | undefined;
  let sourcePackPath: string | undefined;
  if (analysis.ok) {
    analysisSaved = true;
    analysisOutputId = analysis.output.id;
    model = analysis.model;
    sourcePackPath = analysis.sourcePackPath;
  } else {
    model = analysis.model;
    sourcePackPath = analysis.sourcePackPath;
    warnings.push(analysis.error);
  }

  // 3. Final report (includes the analysis output when one was produced).
  onEvent?.({ type: "stage", stage: "final-report", message: "Assembling final report…" });
  const title = options.reportTitle?.trim() || `${input.data.projectName} — Autopilot Brief`;
  const includeOutputs = analysisOutputId ? [analysisOutputId] : [];
  const report = await buildFinalReport(projectId, title, includeOutputs, "");

  onEvent?.({ type: "stage", stage: "done", message: "Autopilot complete." });
  return {
    folder: payload.folder,
    projectId,
    results: payload.results,
    warnings,
    analysisSaved,
    model,
    analysisOutputId,
    sourcePackPath,
    finalReportPath: report?.finalReportPath,
    finalReportContent: report?.finalReportContent,
  };
}
