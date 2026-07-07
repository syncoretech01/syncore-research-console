/**
 * Cross-project full-text search over C:\research. Matches the query against
 * each project's metadata fields and (read-bounded) the text of its raw/clean/
 * reports files. Read-only; reuses the Project History list + safety helpers.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { listProjects, type ProjectSummary } from "./projectHistory";
import { resolveProjectPath } from "./pathSafety";

const SEARCH_SUBFOLDERS = ["raw", "clean", "reports"];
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
const MAX_BYTES_PER_FILE = 200_000;
const MAX_HITS_PER_PROJECT = 8;

export interface SearchHit {
  relativePath: string;
  line: string;
}

export interface SearchResult {
  project: ProjectSummary;
  metaMatch: boolean;
  fileHits: SearchHit[];
}

function metaMatches(p: ProjectSummary, q: string): boolean {
  const hay = [
    p.projectName,
    p.baseTopic,
    p.market,
    p.icp,
    p.researchMode,
    ...p.tags,
    ...p.channels,
  ]
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

async function searchProjectFiles(projectRoot: string, q: string): Promise<SearchHit[]> {
  const hits: SearchHit[] = [];

  const walk = async (dir: string): Promise<void> => {
    if (hits.length >= MAX_HITS_PER_PROJECT) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (hits.length >= MAX_HITS_PER_PROJECT) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      if (!TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;

      let content: string;
      try {
        const buf = await fs.readFile(full);
        content = buf.subarray(0, MAX_BYTES_PER_FILE).toString("utf8");
      } catch {
        continue;
      }
      const rel = path.relative(projectRoot, full);
      for (const line of content.split(/\r?\n/)) {
        if (hits.length >= MAX_HITS_PER_PROJECT) break;
        if (line.toLowerCase().includes(q)) {
          hits.push({ relativePath: rel, line: line.trim().slice(0, 200) });
        }
      }
    }
  };

  for (const sub of SEARCH_SUBFOLDERS) await walk(path.join(projectRoot, sub));
  return hits;
}

/** Search all projects for `query`; returns matches (metadata and/or file hits). */
export async function searchProjects(query: string): Promise<SearchResult[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const projects = await listProjects();
  const results: SearchResult[] = [];
  for (const project of projects) {
    const root = resolveProjectPath(project.id);
    const fileHits = root ? await searchProjectFiles(root, q) : [];
    const metaMatch = metaMatches(project, q);
    if (metaMatch || fileHits.length > 0) {
      results.push({ project, metaMatch, fileHits });
    }
  }
  return results;
}
