/**
 * Analysis Output Manager + Final Report Builder.
 *
 * Lets the user save AI (ChatGPT/Claude) responses back into a project and then
 * combine selected outputs into one final report. All reads/writes are scoped to
 * the project's own folder under C:\research (reuses the Project History safety
 * helpers). Saved outputs live in `reports/analysis-outputs/`, tracked by an
 * `index.json`; the only writes are inside that project's `reports` tree.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { resolveProjectPath, getProjectDetail } from "./projectHistory";
import { slugify, timestamp } from "./fileUtils";
import { modeLabel, serviceLabel } from "./researchModes";
import { CHANNEL_LABELS, type Channel } from "./researchCommands";

export const OUTPUT_TYPES = [
  "strategy",
  "cold-email",
  "creative-hooks",
  "master",
  "custom",
] as const;
export type OutputType = (typeof OUTPUT_TYPES)[number];

export interface AnalysisOutputMeta {
  id: string;
  outputType: OutputType;
  title: string;
  filename: string;
  relativePath: string;
  createdAt: string;
  size: number;
}

/** An output id is only ever used as an index lookup — still reject path chars. */
export function isValidOutputId(id: string): boolean {
  if (!id || typeof id !== "string") return false;
  return !(id.includes("..") || id.includes("/") || id.includes("\\") || id.includes(":"));
}

function outputsDir(projectRoot: string): string {
  return path.join(projectRoot, "reports", "analysis-outputs");
}

/** True when `target` is inside (or equal to) `root`. */
function isInside(root: string, target: string): boolean {
  const r = path.resolve(root).toLowerCase();
  const t = path.resolve(target).toLowerCase();
  return t === r || t.startsWith(r + path.sep);
}

function metaString(meta: Record<string, unknown> | null, key: string): string {
  const value = meta?.[key];
  return typeof value === "string" ? value : "";
}

function isValidEntry(entry: unknown): entry is AnalysisOutputMeta {
  if (!entry || typeof entry !== "object") return false;
  const e = entry as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    typeof e.title === "string" &&
    typeof e.filename === "string" &&
    typeof e.relativePath === "string" &&
    typeof e.createdAt === "string"
  );
}

async function readIndex(dir: string): Promise<AnalysisOutputMeta[]> {
  try {
    const raw = await fs.readFile(path.join(dir, "index.json"), "utf8");
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { outputs?: unknown }).outputs)
        ? (parsed as { outputs: unknown[] }).outputs
        : [];
    return list.filter(isValidEntry);
  } catch {
    return [];
  }
}

async function writeIndex(dir: string, entries: AnalysisOutputMeta[]): Promise<void> {
  await fs.writeFile(path.join(dir, "index.json"), `${JSON.stringify(entries, null, 2)}\n`, "utf8");
}

async function projectExists(projectRoot: string): Promise<boolean> {
  try {
    const stat = await fs.stat(projectRoot);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

export interface SaveOutputResult {
  output: AnalysisOutputMeta;
  savedPath: string;
}

/** Save a pasted AI response into the project. Returns null if project invalid. */
export async function saveAnalysisOutput(
  projectId: string,
  outputType: OutputType,
  title: string,
  content: string,
): Promise<SaveOutputResult | null> {
  const projectRoot = resolveProjectPath(projectId);
  if (!projectRoot || !(await projectExists(projectRoot))) return null;

  const dir = outputsDir(projectRoot);
  await fs.mkdir(dir, { recursive: true });

  const safeTitle = slugify(title) || "output";
  const filename = `${outputType}-${safeTitle}-${timestamp()}.md`;
  const filePath = path.join(dir, filename);
  if (!isInside(dir, filePath)) return null; // defensive

  const body = content.endsWith("\n") ? content : `${content}\n`;
  await fs.writeFile(filePath, body, "utf8");
  const stat = await fs.stat(filePath);

  const entry: AnalysisOutputMeta = {
    id: randomUUID(),
    outputType,
    title,
    filename,
    relativePath: path.relative(projectRoot, filePath),
    createdAt: new Date().toISOString(),
    size: stat.size,
  };

  const index = await readIndex(dir);
  index.push(entry);
  await writeIndex(dir, index);

  return { output: entry, savedPath: filePath };
}

/** List saved outputs, newest first. Returns null only for an invalid project id. */
export async function listAnalysisOutputs(projectId: string): Promise<AnalysisOutputMeta[] | null> {
  const projectRoot = resolveProjectPath(projectId);
  if (!projectRoot) return null;
  const index = await readIndex(outputsDir(projectRoot));
  return [...index].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export interface OutputContent {
  output: AnalysisOutputMeta;
  content: string;
}

/** Read one saved output's content (only files listed in index.json). */
export async function getAnalysisOutput(
  projectId: string,
  outputId: string,
): Promise<OutputContent | null> {
  const projectRoot = resolveProjectPath(projectId);
  if (!projectRoot) return null;

  const dir = outputsDir(projectRoot);
  const index = await readIndex(dir);
  const entry = index.find((e) => e.id === outputId);
  if (!entry) return null;

  const filePath = path.resolve(projectRoot, entry.relativePath);
  if (!isInside(dir, filePath)) return null; // must stay inside analysis-outputs

  try {
    const content = await fs.readFile(filePath, "utf8");
    return { output: entry, content };
  } catch {
    return null;
  }
}

export interface FinalReportResult {
  finalReportPath: string;
  finalReportContent: string;
  includedOutputs: AnalysisOutputMeta[];
}

function buildFinalReportMarkdown(
  detail: Awaited<ReturnType<typeof getProjectDetail>>,
  title: string,
  sections: string[],
  extraNotes: string,
): string {
  const project = detail?.project ?? null;
  const meta = detail?.metadata ?? null;
  const services =
    project && project.serviceFocus.length ? project.serviceFocus.map(serviceLabel).join(", ") : "—";
  const channels =
    project && project.channels.length
      ? project.channels.map((c) => CHANNEL_LABELS[c as Channel] ?? c).join(", ")
      : "—";
  const exclusions = metaString(meta, "exclusions");

  const context = [
    "## Project Context",
    "",
    `- Project name: ${project?.projectName || "—"}`,
    `- Research mode: ${project?.researchMode ? modeLabel(project.researchMode) : "—"}`,
    `- Base topic: ${project?.baseTopic || "—"}`,
    `- Market: ${project?.market || "—"}`,
    `- ICP: ${project?.icp || "—"}`,
    `- Service focus: ${services}`,
    `- Exclusions: ${exclusions || "—"}`,
    `- Selected channels: ${channels}`,
    `- Project folder: ${project?.fullPath || "—"}`,
  ].join("\n");

  const outputsSection = sections.length
    ? sections.join("\n")
    : "_No analysis outputs were selected._";
  const notes = extraNotes.trim() ? extraNotes.trim() : "_No extra notes._";

  return `# ${title}

${context}

## Executive Summary

Use the sections below to create the executive summary.

## Included Analysis Outputs

${outputsSection}

## Extra Notes

${notes}
`;
}

/** Build + save a combined final report from selected analysis outputs. */
export async function buildFinalReport(
  projectId: string,
  title: string,
  includeOutputs: string[],
  extraNotes: string,
): Promise<FinalReportResult | null> {
  const projectRoot = resolveProjectPath(projectId);
  if (!projectRoot || !(await projectExists(projectRoot))) return null;

  const detail = await getProjectDetail(projectId);
  const dir = outputsDir(projectRoot);
  const index = await readIndex(dir);

  const selected = includeOutputs
    .map((id) => index.find((e) => e.id === id))
    .filter((e): e is AnalysisOutputMeta => Boolean(e));

  const sections: string[] = [];
  for (const entry of selected) {
    const filePath = path.resolve(projectRoot, entry.relativePath);
    if (!isInside(dir, filePath)) continue;
    let content = "";
    try {
      content = await fs.readFile(filePath, "utf8");
    } catch {
      continue;
    }
    sections.push(`### ${entry.title}\n\n${content.trim()}\n`);
  }

  const markdown = buildFinalReportMarkdown(detail, title, sections, extraNotes);

  const safeTitle = slugify(title) || "final-report";
  const reportsDir = path.join(projectRoot, "reports");
  await fs.mkdir(reportsDir, { recursive: true });
  const finalReportPath = path.join(reportsDir, `final-report-${safeTitle}-${timestamp()}.md`);
  await fs.writeFile(finalReportPath, markdown, "utf8");

  return { finalReportPath, finalReportContent: markdown, includedOutputs: selected };
}
