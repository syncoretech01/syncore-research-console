/**
 * Watchlist — saved research requests that can be run in a batch (e.g. nightly)
 * to produce a digest. Stored as a single JSON file inside the app-config dir
 * (`C:\research\.syncore\watchlist.json`), and digests are written to
 * `C:\research\.syncore\digests\` — both under RESEARCH_ROOT and hidden from the
 * project list (dot-folder).
 *
 * Running an entry reuses the existing Autopilot chain (research → source pack →
 * local analysis → final report). No new command surface.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { RESEARCH_ROOT } from "./fileUtils";
import { parseRunRequest } from "./researchRunner";
import { runAutopilot, type AutopilotEvent } from "./autopilot";
import { runLeadPipeline, type LeadPipelineInput } from "./leadPipeline";

const DIR = path.join(RESEARCH_ROOT, ".syncore");
const FILE = path.join(DIR, "watchlist.json");
const DIGEST_DIR = path.join(DIR, "digests");

export interface WatchlistEntry {
  id: string;
  label: string;
  /**
   * For an "autopilot" entry: a run request body (same shape POSTed to
   * /api/research/run). For a "lead-pipeline" entry: a {@link LeadPipelineInput}.
   */
  payload: Record<string, unknown>;
  /** What to run this entry as. Defaults to "autopilot" for older entries. */
  kind?: "autopilot" | "lead-pipeline";
  createdAt: string;
}

export interface DigestEntrySummary {
  label: string;
  ok: boolean;
  kind?: "autopilot" | "lead-pipeline";
  projectId?: string;
  analysisSaved?: boolean;
  channelsOk?: number;
  channelsTotal?: number;
  finalReportPath?: string;
  /** Freeform one-liner (used by lead-pipeline entries). */
  note?: string;
  error?: string;
}

export interface WatchlistRunResult {
  digestPath: string;
  digestContent: string;
  summaries: DigestEntrySummary[];
}

export type WatchlistRunEvent =
  | { type: "entry-start"; index: number; total: number; label: string }
  | AutopilotEvent
  | { type: "entry-done"; index: number; summary: DigestEntrySummary }
  | { type: "done"; digestPath: string; digestContent: string; summaries: DigestEntrySummary[] };

async function readAll(): Promise<WatchlistEntry[]> {
  try {
    const parsed = JSON.parse(await fs.readFile(FILE, "utf8")) as { entries?: unknown };
    return Array.isArray(parsed.entries) ? (parsed.entries as WatchlistEntry[]) : [];
  } catch {
    return [];
  }
}

async function writeAll(entries: WatchlistEntry[]): Promise<void> {
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(FILE, `${JSON.stringify({ entries }, null, 2)}\n`, "utf8");
}

/** List saved watchlist entries. */
export async function listWatchlist(): Promise<WatchlistEntry[]> {
  return readAll();
}

/** Add a watchlist entry from a label + a payload (+ kind). */
export async function addWatchlist(
  label: string,
  payload: Record<string, unknown>,
  kind: "autopilot" | "lead-pipeline" = "autopilot",
): Promise<WatchlistEntry> {
  const entries = await readAll();
  const entry: WatchlistEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: label.trim() || "Untitled watch",
    payload,
    kind,
    createdAt: new Date().toISOString(),
  };
  entries.push(entry);
  await writeAll(entries);
  return entry;
}

/** Remove a watchlist entry by id. */
export async function removeWatchlist(id: string): Promise<void> {
  await writeAll((await readAll()).filter((e) => e.id !== id));
}

const pad = (n: number) => String(n).padStart(2, "0");
function digestStamp(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(
    d.getMinutes(),
  )}${pad(d.getSeconds())}`;
}

function buildDigest(summaries: DigestEntrySummary[], when: Date): string {
  const lines: string[] = [
    `# Syncore Watchlist Digest — ${when.toLocaleString()}`,
    "",
    `Ran ${summaries.length} watch${summaries.length === 1 ? "" : "es"}. ` +
      `${summaries.filter((s) => s.ok).length} succeeded, ${summaries.filter((s) => !s.ok).length} failed.`,
    "",
  ];
  for (const s of summaries) {
    lines.push(`## ${s.label}`);
    if (!s.ok) {
      lines.push(`- ❌ Failed: ${s.error ?? "unknown error"}`);
      lines.push("");
      continue;
    }
    if (s.kind === "lead-pipeline") {
      lines.push(`- ✅ Lead pipeline${s.note ? ` — ${s.note}` : ""}`);
      if (s.projectId) lines.push(`- Discovery project: \`${s.projectId}\` (/projects/${s.projectId})`);
      lines.push("");
      continue;
    }
    lines.push(`- ✅ Project: \`${s.projectId}\``);
    if (typeof s.channelsOk === "number")
      lines.push(`- Channels: ${s.channelsOk}/${s.channelsTotal} produced results`);
    lines.push(`- AI analysis: ${s.analysisSaved ? "saved" : "skipped (no local model)"}`);
    if (s.finalReportPath) lines.push(`- Final report: \`${s.finalReportPath}\``);
    lines.push(`- Open: /projects/${s.projectId}`);
    lines.push("");
  }
  return lines.join("\n");
}

/**
 * Run every watchlist entry through Autopilot and write a digest markdown file.
 * Progress is reported via `onEvent` (per-entry + Autopilot pipeline events).
 */
export async function runWatchlist(
  onEvent?: (event: WatchlistRunEvent) => void,
): Promise<WatchlistRunResult> {
  const entries = await readAll();
  const summaries: DigestEntrySummary[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    onEvent?.({ type: "entry-start", index: i, total: entries.length, label: entry.label });

    // Lead-pipeline entries run the discover → dedup → brief chain.
    if (entry.kind === "lead-pipeline") {
      try {
        const r = await runLeadPipeline(entry.payload as unknown as LeadPipelineInput);
        const done = r.prospects.filter((p) => p.ok).length;
        const summary: DigestEntrySummary = {
          label: entry.label,
          ok: true,
          kind: "lead-pipeline",
          projectId: r.discoveryProjectId,
          note: `${done}/${r.prospects.length} new briefs · ${r.skipped.length} already prospected`,
        };
        summaries.push(summary);
        onEvent?.({ type: "entry-done", index: i, summary });
      } catch (err) {
        const summary: DigestEntrySummary = {
          label: entry.label,
          ok: false,
          kind: "lead-pipeline",
          error: err instanceof Error ? err.message : String(err),
        };
        summaries.push(summary);
        onEvent?.({ type: "entry-done", index: i, summary });
      }
      continue;
    }

    const parsed = parseRunRequest(entry.payload);
    if (!parsed.ok) {
      const summary: DigestEntrySummary = { label: entry.label, ok: false, error: parsed.error };
      summaries.push(summary);
      onEvent?.({ type: "entry-done", index: i, summary });
      continue;
    }

    try {
      const result = await runAutopilot(parsed.input, {}, (e) => onEvent?.(e));
      const summary: DigestEntrySummary = {
        label: entry.label,
        ok: true,
        projectId: result.projectId,
        analysisSaved: result.analysisSaved,
        channelsOk: result.results.filter((r) => r.success).length,
        channelsTotal: result.results.length,
        finalReportPath: result.finalReportPath,
      };
      summaries.push(summary);
      onEvent?.({ type: "entry-done", index: i, summary });
    } catch (err) {
      const summary: DigestEntrySummary = {
        label: entry.label,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      summaries.push(summary);
      onEvent?.({ type: "entry-done", index: i, summary });
    }
  }

  const now = new Date();
  const digestContent = buildDigest(summaries, now);
  await fs.mkdir(DIGEST_DIR, { recursive: true });
  const digestPath = path.join(DIGEST_DIR, `digest-${digestStamp(now)}.md`);
  await fs.writeFile(digestPath, digestContent, "utf8");

  onEvent?.({ type: "done", digestPath, digestContent, summaries });
  return { digestPath, digestContent, summaries };
}

/** List saved digests (newest first) with their content. */
export async function listDigests(): Promise<{ name: string; content: string; modified: string }[]> {
  try {
    const names = (await fs.readdir(DIGEST_DIR))
      .filter((n) => n.startsWith("digest-") && n.endsWith(".md"))
      .sort()
      .reverse();
    const out: { name: string; content: string; modified: string }[] = [];
    for (const name of names.slice(0, 30)) {
      const abs = path.join(DIGEST_DIR, name);
      const [content, stat] = await Promise.all([fs.readFile(abs, "utf8"), fs.stat(abs)]);
      out.push({ name, content, modified: stat.mtime.toISOString() });
    }
    return out;
  } catch {
    return [];
  }
}
