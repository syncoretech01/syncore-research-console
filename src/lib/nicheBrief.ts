/**
 * Niche Brief — the one structured export contract this console owns.
 *
 * Growth OS master plan §8.1: the console *writes and validates* a
 * `niche-brief.json`; the CRM *validates again and ingests* it, creating a
 * pending `NICHE_TEST` approval. This module is the schema + validation +
 * derivation + safe writer. Transport is a manual file upload into the CRM — the
 * console never calls the CRM API.
 *
 * Two hard rules from the plan drive the design:
 *   1. Only ever write a schema-valid file (validate before write).
 *   2. Never fabricate a field. Deterministic fields derive from the project's
 *      metadata.json; a few "soft" fields are best-effort prefilled from text the
 *      local Ollama model *actually wrote*; judgment fields (priorityScore,
 *      decision) are left for the operator and never guessed.
 *
 * All I/O stays inside RESEARCH_ROOT via the pathSafety guards. No delete.
 */
import path from "node:path";
import { existsSync } from "node:fs";
import { promises as fs } from "node:fs";
import { z } from "zod";
import { resolveProjectPath, isInside, isValidSegment } from "./pathSafety";
import { writeJsonFile } from "./fileUtils";
import { getProjectDetail } from "./projectHistory";
import { listAnalysisOutputs, getAnalysisOutput } from "./analysisOutputs";
import { serviceLabel } from "./researchModes";
import {
  NICHE_BRIEF_VERSION,
  NICHE_BRIEF_FILENAME,
  DECISIONS,
  type Decision,
} from "./nicheBriefShared";

// Re-export the client-safe constants/types so server callers can keep importing
// them from here; client components import from `./nicheBriefShared` directly.
export { NICHE_BRIEF_VERSION, NICHE_BRIEF_FILENAME, DECISIONS };
export type { Decision };

/** Pilot defaults (Growth OS §21). Starting points the operator confirms — not
 * claims about the niche. */
const DEFAULT_TEST_SIZE = 300;
const DEFAULT_COST_USD = 85;
const DEFAULT_PRIORITY = 50; // neutral midpoint; operator must review
const DEFAULT_DECISION: Decision = "HOLD"; // conservative default, never biases to TEST

/**
 * Exact schema from master §8.1. Strict: unknown keys are stripped, every typed
 * constraint is enforced, and only a valid object is ever written.
 */
export const NicheBriefSchema = z
  .object({
    version: z.literal(NICHE_BRIEF_VERSION),
    // A brief with no niche is meaningless — the one non-empty string we require.
    niche: z.string().trim().min(1, "niche is required"),
    geography: z.string().trim().default(""),
    buyerRole: z.string().trim().default(""),
    mainPains: z.array(z.string().trim().min(1)).default([]),
    serviceFit: z.string().trim().default(""),
    recommendedOffer: z.string().trim().default(""),
    outreachAngles: z.array(z.string().trim().min(1)).default([]),
    auditType: z.string().trim().default(""),
    priorityScore: z
      .number({ message: "priorityScore must be a number" })
      .int("priorityScore must be an integer")
      .min(0, "priorityScore must be 0-100")
      .max(100, "priorityScore must be 0-100"),
    decision: z.enum(DECISIONS),
    recommendedTestSize: z
      .number({ message: "recommendedTestSize must be a number" })
      .int("recommendedTestSize must be an integer")
      .positive("recommendedTestSize must be a positive integer"),
    estimatedCostUsd: z
      .number({ message: "estimatedCostUsd must be a number" })
      .min(0, "estimatedCostUsd cannot be negative"),
    sources: z.array(z.string().trim().min(1)).default([]),
    consoleProjectId: z
      .string()
      .refine(isValidSegment, "consoleProjectId must be a valid path segment"),
    generatedAt: z
      .string()
      .refine(
        (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) && !Number.isNaN(Date.parse(v)),
        "generatedAt must be an ISO-8601 timestamp",
      ),
  })
  .strict();

export type NicheBrief = z.infer<typeof NicheBriefSchema>;

/** The editable subset the operator submits; server owns version/id/timestamp. */
export type NicheBriefInput = Omit<
  NicheBrief,
  "version" | "consoleProjectId" | "generatedAt"
>;

export type ValidateResult =
  | { ok: true; brief: NicheBrief }
  | { ok: false; errors: string[] };

/** Validate an already-complete brief object. Never throws. */
export function validateNicheBrief(input: unknown): ValidateResult {
  const parsed = NicheBriefSchema.safeParse(input);
  if (parsed.success) return { ok: true, brief: parsed.data };
  return {
    ok: false,
    errors: parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
    ),
  };
}

// ---- Derivation -----------------------------------------------------------

/**
 * Best-effort extraction of list items from a heading section of an LLM
 * markdown output. Conservative: it only ever returns text the model actually
 * wrote, capped, and the operator reviews before export. Returns [] when the
 * heading is not found so nothing is fabricated.
 */
export function extractListSection(markdown: string, headingRe: RegExp, cap = 6): string[] {
  const lines = markdown.split(/\r?\n/);
  const isHeading = (line: string): string | null => {
    // `## Heading`, `**Heading**`, or `1. **Heading**`
    const hash = line.match(/^#{1,6}\s+(.*\S)\s*$/);
    if (hash) return hash[1];
    const bold = line.match(/^\s*(?:\d+[.)]\s+)?\*\*(.+?)\*\*:?\s*$/);
    if (bold) return bold[1];
    return null;
  };
  const items: string[] = [];
  let capturing = false;
  for (const line of lines) {
    const heading = isHeading(line);
    if (heading !== null) {
      if (capturing) break; // reached the next section
      if (headingRe.test(heading)) capturing = true;
      continue;
    }
    if (!capturing) continue;
    // Collect list items: -, *, •, or "1." / "1)".
    const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*\S)\s*$/);
    if (bullet) {
      const text = bullet[1].replace(/^\*\*(.+?)\*\*[:\s-]*/, "$1: ").trim();
      if (text) items.push(text);
      if (items.length >= cap) break;
    }
  }
  return items;
}

/** Pull the single line/phrase following a heading (for `recommendedOffer`). */
export function extractFirstLine(markdown: string, headingRe: RegExp): string {
  const section = extractListSection(markdown, headingRe, 1);
  return section[0] ?? "";
}

export interface NicheBriefDraft {
  draft: NicheBriefInput;
  /** Fields that were auto-filled from project data (for UI badging). */
  derivedFields: string[];
  /** Whether any saved Ollama analysis was available to derive soft fields. */
  analysisAvailable: boolean;
}

export type DraftResult =
  | { ok: true; data: NicheBriefDraft }
  | { ok: false; status: number; error: string };

/**
 * Assemble a draft brief from what the project already knows. Deterministic
 * fields come from metadata.json; mainPains / recommendedOffer / outreachAngles
 * are best-effort from saved analysis outputs. Judgment fields get neutral
 * defaults the operator must confirm. Nothing here is fabricated.
 */
export async function deriveNicheBriefDraft(projectId: string): Promise<DraftResult> {
  if (!isValidSegment(projectId)) {
    return { ok: false, status: 400, error: "Invalid project id." };
  }
  const detail = await getProjectDetail(projectId);
  if (!detail) return { ok: false, status: 404, error: "Project not found." };

  const project = detail.project;
  const derivedFields: string[] = [];

  const niche = project.baseTopic?.trim() ?? "";
  if (niche) derivedFields.push("niche");
  const geography = project.market?.trim() ?? "";
  if (geography) derivedFields.push("geography");
  const buyerRole = project.icp?.trim() ?? "";
  if (buyerRole) derivedFields.push("buyerRole");
  const serviceFit = project.serviceFocus.length
    ? project.serviceFocus.map(serviceLabel).join(" + ")
    : "";
  if (serviceFit) derivedFields.push("serviceFit");

  // Soft fields: only prefill from text the local model actually produced.
  let mainPains: string[] = [];
  let recommendedOffer = "";
  let outreachAngles: string[] = [];
  let analysisAvailable = false;

  const outputs = (await listAnalysisOutputs(projectId)) ?? [];
  if (outputs.length > 0) {
    analysisAvailable = true;
    const latestOf = (types: string[]) =>
      outputs.find((o) => types.includes(o.outputType));

    const strategy = latestOf(["strategy", "master", "custom"]);
    if (strategy) {
      const content = (await getAnalysisOutput(projectId, strategy.id))?.content ?? "";
      mainPains = extractListSection(content, /pain/i, 6);
      recommendedOffer = extractFirstLine(content, /(offer|angle|recommend)/i);
      if (mainPains.length) derivedFields.push("mainPains");
      if (recommendedOffer) derivedFields.push("recommendedOffer");
    }

    const coldEmail = latestOf(["cold-email"]);
    if (coldEmail) {
      const content = (await getAnalysisOutput(projectId, coldEmail.id))?.content ?? "";
      outreachAngles = extractListSection(content, /(angle|subject|hook)/i, 5);
      if (outreachAngles.length) derivedFields.push("outreachAngles");
    }
  }

  const draft: NicheBriefInput = {
    niche,
    geography,
    buyerRole,
    mainPains,
    serviceFit,
    recommendedOffer,
    outreachAngles,
    auditType: "",
    priorityScore: DEFAULT_PRIORITY,
    decision: DEFAULT_DECISION,
    recommendedTestSize: DEFAULT_TEST_SIZE,
    estimatedCostUsd: DEFAULT_COST_USD,
    sources: [],
  };

  return { ok: true, data: { draft, derivedFields, analysisAvailable } };
}

// ---- Read / Write ---------------------------------------------------------

/** Absolute path to a project's niche-brief.json, or null for an invalid id. */
function briefPath(projectId: string): string | null {
  const root = resolveProjectPath(projectId);
  if (!root) return null;
  const target = path.join(root, NICHE_BRIEF_FILENAME);
  // Defensive: the filename is a constant, but keep the containment guarantee.
  if (!isInside(root, target)) return null;
  return target;
}

/** Read an existing brief if one has been written. Returns null if absent. */
export async function readNicheBrief(projectId: string): Promise<NicheBrief | null> {
  const target = briefPath(projectId);
  if (!target || !existsSync(target)) return null;
  try {
    const raw = await fs.readFile(target, "utf8");
    const parsed = validateNicheBrief(JSON.parse(raw));
    return parsed.ok ? parsed.brief : null;
  } catch {
    return null;
  }
}

export type WriteResult =
  | { ok: true; brief: NicheBrief; path: string }
  | { ok: false; status: number; error: string; errors?: string[] };

/**
 * Validate and write a brief. The server owns `version`, `consoleProjectId`
 * (must match the real project), and `generatedAt` (real write time) — the
 * operator cannot spoof them. Only a schema-valid file is ever written.
 */
export async function writeNicheBrief(
  projectId: string,
  input: unknown,
): Promise<WriteResult> {
  const root = resolveProjectPath(projectId);
  if (!root) return { ok: false, status: 400, error: "Invalid project id." };
  if (!existsSync(root)) return { ok: false, status: 404, error: "Project not found." };

  const editable = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const candidate = {
    ...editable,
    version: NICHE_BRIEF_VERSION,
    consoleProjectId: projectId,
    generatedAt: new Date().toISOString(),
  };

  const validated = validateNicheBrief(candidate);
  if (!validated.ok) {
    return {
      ok: false,
      status: 400,
      error: "The brief is not valid. Fix the fields below and try again.",
      errors: validated.errors,
    };
  }

  const target = path.join(root, NICHE_BRIEF_FILENAME);
  if (!isInside(root, target)) {
    return { ok: false, status: 400, error: "Refusing to write outside the project folder." };
  }

  await writeJsonFile(target, validated.brief);
  return { ok: true, brief: validated.brief, path: target };
}
