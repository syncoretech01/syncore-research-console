/**
 * AI Source Pack builder.
 *
 * Produces one AI-ready markdown packet for a single research project:
 * project context + a paste-ready analysis prompt + trimmed text contents of
 * the selected folders. Read-only, scoped to the project's own folder under
 * C:\research (reuses the Project History safety helpers); the only write is the
 * source pack itself into the project's `reports` folder.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { getProjectDetail, resolveProjectPath, type FileInfo } from "./projectHistory";
import { metaString } from "./text";
import { extractForPack } from "./extractors";
import { modeLabel, serviceLabel } from "./researchModes";
import { CHANNEL_LABELS, type Channel } from "./researchCommands";

export type PromptType = "strategy" | "cold-email" | "creative-hooks" | "master";

export interface SourcePackOptions {
  promptType: PromptType;
  includeRaw: boolean;
  includeClean: boolean;
  includeReports: boolean;
  maxCharsPerFile: number;
  /** When true, include full raw file contents (debug header + stderr). Default false. */
  rawMode?: boolean;
  /** Override the instruction block (e.g. a Syncore report template). */
  customInstructions?: string;
}

export interface SourcePackResult {
  sourcePack: string;
  sourcePackPath: string;
  filesIncluded: string[];
  truncatedFiles: string[];
}

/** Extensions we treat as readable text (everything else is skipped). */
const TEXT_EXTENSIONS = new Set([
  ".md",
  ".txt",
  ".yaml",
  ".yml",
  ".json",
  ".log",
  ".csv",
  ".html",
  ".htm",
  ".xml",
  ".vtt",
  ".srt",
]);

function isTextFile(name: string): boolean {
  return TEXT_EXTENSIONS.has(path.extname(name).toLowerCase());
}

/** Choose a backtick fence longer than any run inside the content. */
function fenceFor(content: string): string {
  let max = 0;
  const runs = content.match(/`+/g);
  if (runs) for (const run of runs) max = Math.max(max, run.length);
  return "`".repeat(Math.max(3, max + 1));
}

const LEAD = "Use the research below to produce a practical strategy for Syncore Tech.";

const PROMPT_INSTRUCTIONS: Record<PromptType, string> = {
  strategy: `${LEAD}

Analyze:

1. Main customer pain points
2. Buying intent signals
3. Competitor weaknesses
4. Saturation level
5. Google Ads / Meta Ads / GBP / Website / SEO opportunity
6. Best Syncore offer angle
7. Whether this niche is worth targeting
8. Recommended next actions`,
  "cold-email": `${LEAD}

Create:

1. 3 cold email angles
2. 3 subject lines
3. One short 3-email sequence
4. Personalization ideas from the research
5. A non-generic Syncore offer`,
  "creative-hooks": `${LEAD}

Create:

1. Ad hooks
2. Social post ideas
3. Reel ideas
4. Carousel topics
5. Pain-point-based creative angles`,
  master: `${LEAD}

Analyze everything and produce:

1. Executive summary
2. Pain points
3. Market opportunity
4. Competitor weaknesses
5. Offer angle
6. Cold email direction
7. Creative direction
8. Recommended next steps`,
};

/**
 * Build (and save) an AI source pack for a project. Returns null when the
 * project id is invalid or the project folder does not exist.
 */
export async function buildSourcePack(
  projectId: string,
  options: SourcePackOptions,
): Promise<SourcePackResult | null> {
  const projectRoot = resolveProjectPath(projectId);
  if (!projectRoot) return null;

  const detail = await getProjectDetail(projectId);
  if (!detail) return null;

  const { project, metadata } = detail;
  const rootPrefix = projectRoot.toLowerCase() + path.sep;

  const selected: FileInfo[] = [];
  if (options.includeRaw) selected.push(...detail.rawFiles);
  if (options.includeClean) selected.push(...detail.cleanFiles);
  if (options.includeReports) selected.push(...detail.reportFiles);

  const filesIncluded: string[] = [];
  const truncatedFiles: string[] = [];
  const outputs: string[] = [];

  for (const file of selected) {
    // Skip non-text files and previously generated source packs (avoid nesting).
    if (!isTextFile(file.name)) continue;
    if (file.name.startsWith("ai-source-pack-")) continue;

    const abs = path.resolve(projectRoot, file.relativePath);
    if (!abs.toLowerCase().startsWith(rootPrefix)) continue; // defensive containment check

    let content: string;
    try {
      content = await fs.readFile(abs, "utf8");
    } catch {
      continue; // unreadable / binary
    }

    // Distil to the STDOUT body unless raw mode is requested.
    let body = options.rawMode ? content : extractForPack(content);
    if (body.trim() === "") continue; // skip files with no usable content
    if (body.length > options.maxCharsPerFile) {
      body = `${body.slice(0, options.maxCharsPerFile)}\n\n[TRUNCATED AFTER ${options.maxCharsPerFile} CHARACTERS]`;
      truncatedFiles.push(file.relativePath);
    }

    const fence = fenceFor(body);
    filesIncluded.push(file.relativePath);
    outputs.push(`### ${file.relativePath}\n\n${fence}text\n${body}\n${fence}\n`);
  }

  const services = project.serviceFocus.length
    ? project.serviceFocus.map(serviceLabel).join(", ")
    : "—";
  const channels = project.channels.length
    ? project.channels.map((c) => CHANNEL_LABELS[c as Channel] ?? c).join(", ")
    : "—";
  const exclusions = metaString(metadata, "exclusions");

  const context = [
    "## Project Context",
    "",
    `- Project name: ${project.projectName || "—"}`,
    `- Research mode: ${project.researchMode ? modeLabel(project.researchMode) : "—"}`,
    `- Base topic: ${project.baseTopic || "—"}`,
    `- Market: ${project.market || "—"}`,
    `- ICP: ${project.icp || "—"}`,
    `- Service focus: ${services}`,
    `- Exclusions: ${exclusions || "—"}`,
    `- Selected channels: ${channels}`,
    `- Project folder: ${project.fullPath}`,
  ].join("\n");

  const analyze = `## How to Analyze This\n\n${
    options.customInstructions?.trim() || PROMPT_INSTRUCTIONS[options.promptType]
  }`;

  const filesSection = `## Files Included\n\n${
    filesIncluded.length
      ? filesIncluded.map((f) => `- ${f}`).join("\n")
      : "_No readable files were included._"
  }`;

  const research = `## Research Outputs\n\n${
    outputs.length ? outputs.join("\n") : "_No research outputs were included._"
  }`;

  const sourcePack = `# Syncore Research Console - AI Source Pack

${context}

${analyze}

${filesSection}

${research}
`;

  const outName = `ai-source-pack-${options.promptType}.md`;
  const reportsDir = path.join(projectRoot, "reports");
  const sourcePackPath = path.join(reportsDir, outName);
  await fs.mkdir(reportsDir, { recursive: true });
  await fs.writeFile(sourcePackPath, sourcePack, "utf8");

  return { sourcePack, sourcePackPath, filesIncluded, truncatedFiles };
}
