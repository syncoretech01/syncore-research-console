/**
 * Project History — read-only access to previous research runs under
 * {@link RESEARCH_ROOT}. This module ONLY reads inside C:\research and never
 * accepts arbitrary paths: a project id is a single folder name, validated and
 * resolved safely to prevent path traversal.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { RESEARCH_ROOT, writeJsonFile } from "./fileUtils";
import { isValidSegment, resolveProjectPath, isInside } from "./pathSafety";
import { metaString, metaStringArray } from "./text";

/** Subfolders we summarise/list for each project. */
const SUBFOLDERS = ["raw", "clean", "reports"] as const;

const PROMPT_FILES = {
  master: "analysis-prompt.md",
  strategy: "strategy-analysis-prompt.md",
  coldEmail: "cold-email-prompt.md",
  creativeHooks: "creative-hooks-prompt.md",
} as const;

export interface ProjectSummary {
  id: string;
  folderName: string;
  fullPath: string;
  createdAt: string | null;
  projectName: string;
  researchMode: string;
  baseTopic: string;
  market: string;
  icp: string;
  serviceFocus: string[];
  channels: string[];
  tags: string[];
  filesCount: number;
  hasMetadata: boolean;
}

export interface FileInfo {
  name: string;
  relativePath: string;
  size: number;
  modified: string;
}

export interface ProjectPrompts {
  master: string | null;
  strategy: string | null;
  coldEmail: string | null;
  creativeHooks: string | null;
}

export interface ProjectDetail {
  project: ProjectSummary;
  metadata: Record<string, unknown> | null;
  fileTree: { raw: FileInfo[]; clean: FileInfo[]; reports: FileInfo[] };
  rawFiles: FileInfo[];
  cleanFiles: FileInfo[];
  reportFiles: FileInfo[];
  prompts: ProjectPrompts;
}

/** Back-compat re-exports — the shared logic now lives in `pathSafety`. */
export const isValidProjectId = isValidSegment;
export { resolveProjectPath };

async function readMetadata(projectDir: string): Promise<Record<string, unknown> | null> {
  try {
    const raw = await fs.readFile(path.join(projectDir, "metadata.json"), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/** Count files recursively within a directory (0 if it does not exist). */
async function countFilesIn(dir: string): Promise<number> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  let count = 0;
  for (const entry of entries) {
    if (entry.isDirectory()) count += await countFilesIn(path.join(dir, entry.name));
    else if (entry.isFile()) count += 1;
  }
  return count;
}

/** List files recursively within a directory, relative to the project root. */
async function listFilesIn(dir: string, projectRoot: string): Promise<FileInfo[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: FileInfo[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFilesIn(full, projectRoot)));
    } else if (entry.isFile()) {
      let size = 0;
      let modified = "";
      try {
        const stat = await fs.stat(full);
        size = stat.size;
        modified = stat.mtime.toISOString();
      } catch {
        // ignore unreadable file metadata
      }
      files.push({ name: entry.name, relativePath: path.relative(projectRoot, full), size, modified });
    }
  }
  return files;
}

async function readPromptFile(reportsDir: string, fileName: string): Promise<string | null> {
  try {
    return await fs.readFile(path.join(reportsDir, fileName), "utf8");
  } catch {
    return null;
  }
}

/** Build a summary (metadata + recursive file count) for one project folder. */
async function summarizeProject(
  id: string,
  fullPath: string,
): Promise<{ summary: ProjectSummary; sortMs: number }> {
  const meta = await readMetadata(fullPath);

  let counts = 0;
  for (const sub of SUBFOLDERS) counts += await countFilesIn(path.join(fullPath, sub));

  const createdAtMeta = metaString(meta, "createdAt");
  let createdAt: string | null = createdAtMeta || null;
  let sortMs = createdAtMeta ? Date.parse(createdAtMeta) : NaN;
  if (Number.isNaN(sortMs)) {
    try {
      const stat = await fs.stat(fullPath);
      sortMs = stat.mtimeMs;
      if (!createdAt) createdAt = stat.mtime.toISOString();
    } catch {
      sortMs = 0;
    }
  }

  const summary: ProjectSummary = {
    id,
    folderName: id,
    fullPath,
    createdAt,
    projectName: metaString(meta, "projectName") || id,
    researchMode: metaString(meta, "researchMode"),
    baseTopic: metaString(meta, "baseTopic") || metaString(meta, "topic") || metaString(meta, "query"),
    market: metaString(meta, "market"),
    icp: metaString(meta, "icp"),
    serviceFocus: metaStringArray(meta, "serviceFocus"),
    channels: metaStringArray(meta, "channels"),
    tags: metaStringArray(meta, "tags"),
    filesCount: counts,
    hasMetadata: meta !== null,
  };

  return { summary, sortMs };
}

/** List all research projects, newest first. */
export async function listProjects(): Promise<ProjectSummary[]> {
  let entries;
  try {
    entries = await fs.readdir(RESEARCH_ROOT, { withFileTypes: true });
  } catch {
    // C:\research does not exist yet.
    return [];
  }

  // Skip dot-folders such as the app-config dir `.syncore`.
  const dirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith("."));
  const summarized = await Promise.all(
    dirs.map((dir) => summarizeProject(dir.name, path.join(RESEARCH_ROOT, dir.name))),
  );

  return summarized
    .sort((a, b) => b.sortMs - a.sortMs)
    .map((s) => s.summary);
}

/** Read the full detail for one project (or null if invalid / missing). */
export async function getProjectDetail(id: string): Promise<ProjectDetail | null> {
  const fullPath = resolveProjectPath(id);
  if (!fullPath) return null;

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isDirectory()) return null;
  } catch {
    return null;
  }

  const { summary } = await summarizeProject(id, fullPath);
  const metadata = await readMetadata(fullPath);

  const rawFiles = await listFilesIn(path.join(fullPath, "raw"), fullPath);
  const cleanFiles = await listFilesIn(path.join(fullPath, "clean"), fullPath);
  const reportFiles = await listFilesIn(path.join(fullPath, "reports"), fullPath);

  const reportsDir = path.join(fullPath, "reports");
  const prompts: ProjectPrompts = {
    master: await readPromptFile(reportsDir, PROMPT_FILES.master),
    strategy: await readPromptFile(reportsDir, PROMPT_FILES.strategy),
    coldEmail: await readPromptFile(reportsDir, PROMPT_FILES.coldEmail),
    creativeHooks: await readPromptFile(reportsDir, PROMPT_FILES.creativeHooks),
  };

  return {
    project: summary,
    metadata,
    fileTree: { raw: rawFiles, clean: cleanFiles, reports: reportFiles },
    rawFiles,
    cleanFiles,
    reportFiles,
    prompts,
  };
}

/** Set a project's tags (dedup/trim/cap) in its metadata.json. Returns the saved tags. */
export async function updateProjectTags(
  projectId: string,
  tags: string[],
): Promise<string[] | null> {
  const projectRoot = resolveProjectPath(projectId);
  if (!projectRoot) return null;
  try {
    const stat = await fs.stat(projectRoot);
    if (!stat.isDirectory()) return null;
  } catch {
    return null;
  }

  const meta = (await readMetadata(projectRoot)) ?? {};
  const cleaned = Array.from(
    new Set(tags.map((t) => t.trim()).filter(Boolean).map((t) => t.slice(0, 40))),
  ).slice(0, 30);
  meta.tags = cleaned;
  await writeJsonFile(path.join(projectRoot, "metadata.json"), meta);
  return cleaned;
}

/**
 * Permanently delete a project folder. This is the ONE destructive operation in
 * the app, so it is guarded hard:
 *   - `resolveProjectPath` already rejects traversal, separators, drive markers,
 *     and dot-folders (so the `.syncore` config dir can never be a target);
 *   - we additionally require the resolved path to be strictly *inside*
 *     RESEARCH_ROOT and never equal to RESEARCH_ROOT itself;
 *   - the target must exist and be a directory.
 * Returns true if deleted, false if not found / invalid.
 */
export async function deleteProject(projectId: string): Promise<boolean> {
  const root = resolveProjectPath(projectId);
  if (!root) return false;

  const researchRoot = path.resolve(RESEARCH_ROOT);
  const target = path.resolve(root);
  // Belt-and-suspenders: must be a child of RESEARCH_ROOT, never the root.
  if (!isInside(researchRoot, target) || target.toLowerCase() === researchRoot.toLowerCase()) {
    return false;
  }

  try {
    const stat = await fs.stat(target);
    if (!stat.isDirectory()) return false;
  } catch {
    return false; // does not exist
  }

  await fs.rm(target, { recursive: true, force: true });
  return true;
}
