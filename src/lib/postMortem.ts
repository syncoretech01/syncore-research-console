/**
 * Campaign post-mortem import (Growth OS master G6, repo plan RC2).
 *
 * The CRM drops campaign post-mortems into `C:\research\.syncore\postmortems\`.
 * The console reads them (READ-ONLY) and surfaces them on the Niche Board so the
 * next niche decision can learn from the last campaign.
 *
 * Guarantees:
 *   - Read-only. No writes, no delete, no new command surface.
 *   - Path-safe: only files directly inside the fixed postmortems dir (which is
 *     inside RESEARCH_ROOT) are ever read.
 *   - Tolerant: a malformed / unrecognized file is flagged, never fatal — one
 *     bad file must not hide the good ones or crash the board.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { RESEARCH_ROOT } from "./fileUtils";
import { isInside } from "./pathSafety";

/** Where the CRM writes post-mortems (mirrors the digests dir convention). */
const POSTMORTEM_DIR = path.join(RESEARCH_ROOT, ".syncore", "postmortems");

export interface PostMortem {
  /** Source filename (never a path — display/key only). */
  file: string;
  campaignId?: string;
  campaignName?: string;
  niche?: string;
  geography?: string;
  /** Link back to the originating console project, when the CRM includes it. */
  consoleProjectId?: string;
  /** Outcome decision, e.g. SCALE / STOP / REVISE (free-form; CRM-owned). */
  decision?: string;
  /** One-line outcome summary. */
  outcome?: string;
  /** Unit economics / results as label→value pairs. */
  metrics?: Record<string, string>;
  whatWorked?: string[];
  whatDidntWork?: string[];
  /** Recommended next niche to test. */
  nextNiche?: string;
  recommendations?: string[];
  /** ISO-8601 from the CRM, if present. */
  generatedAt?: string;
  /** File mtime (always available). */
  modified: string;
}

export interface FlaggedFile {
  file: string;
  reason: string;
}

export interface PostMortemList {
  imported: PostMortem[];
  flagged: FlaggedFile[];
}

// ---- Tolerant coercion helpers (never throw) ------------------------------

function asString(v: unknown): string | undefined {
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return undefined;
}

function asStringArray(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.map(asString).filter((s): s is string => Boolean(s));
  return out.length ? out : undefined;
}

/** Flatten a metrics object into label→string pairs (skips nested objects). */
function asMetrics(v: unknown): Record<string, string> | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    const s = asString(val);
    if (s !== undefined) out[k] = s;
  }
  return Object.keys(out).length ? out : undefined;
}

const KNOWN_FIELDS = [
  "campaignId",
  "campaignName",
  "niche",
  "geography",
  "consoleProjectId",
  "decision",
  "outcome",
  "metrics",
  "whatWorked",
  "whatDidntWork",
  "nextNiche",
  "recommendations",
  "generatedAt",
];

type ParseOutcome =
  | { ok: true; data: Omit<PostMortem, "file" | "modified"> }
  | { ok: false; reason: string };

/**
 * Parse one already-read file body into a normalized post-mortem. Tolerant:
 * returns a flag reason instead of throwing on bad JSON or an unrecognized
 * shape. Exported for tests.
 */
export function parsePostMortem(raw: string): ParseOutcome {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, reason: `Invalid JSON: ${msg}` };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "Not a JSON object." };
  }
  const obj = parsed as Record<string, unknown>;

  // Recognize the file only if it carries at least one known post-mortem field.
  if (!KNOWN_FIELDS.some((f) => f in obj)) {
    return { ok: false, reason: "Unrecognized post-mortem format (no known fields)." };
  }

  return {
    ok: true,
    data: {
      campaignId: asString(obj.campaignId),
      campaignName: asString(obj.campaignName),
      niche: asString(obj.niche),
      geography: asString(obj.geography),
      consoleProjectId: asString(obj.consoleProjectId),
      decision: asString(obj.decision),
      outcome: asString(obj.outcome),
      metrics: asMetrics(obj.metrics),
      whatWorked: asStringArray(obj.whatWorked),
      whatDidntWork: asStringArray(obj.whatDidntWork),
      nextNiche: asString(obj.nextNiche),
      recommendations: asStringArray(obj.recommendations),
      generatedAt: asString(obj.generatedAt),
    },
  };
}

/** Sort key: prefer generatedAt, fall back to file mtime; newest first. */
function sortKey(p: PostMortem): number {
  const g = p.generatedAt ? Date.parse(p.generatedAt) : NaN;
  if (!Number.isNaN(g)) return g;
  const m = Date.parse(p.modified);
  return Number.isNaN(m) ? 0 : m;
}

/**
 * List all imported post-mortems (newest first) plus any flagged files. Returns
 * empty lists when the directory does not exist yet. Never throws.
 */
export async function listPostMortems(): Promise<PostMortemList> {
  let entries;
  try {
    entries = await fs.readdir(POSTMORTEM_DIR, { withFileTypes: true });
  } catch {
    return { imported: [], flagged: [] };
  }

  const imported: PostMortem[] = [];
  const flagged: FlaggedFile[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.toLowerCase().endsWith(".json")) continue;

    const abs = path.join(POSTMORTEM_DIR, entry.name);
    // Defensive containment check even though the dir is a fixed constant.
    if (!isInside(POSTMORTEM_DIR, abs)) continue;

    let raw = "";
    let modified = "";
    try {
      const [content, stat] = await Promise.all([fs.readFile(abs, "utf8"), fs.stat(abs)]);
      raw = content;
      modified = stat.mtime.toISOString();
    } catch (e) {
      flagged.push({ file: entry.name, reason: e instanceof Error ? e.message : "Unreadable file." });
      continue;
    }

    const outcome = parsePostMortem(raw);
    if (outcome.ok) {
      imported.push({ file: entry.name, modified, ...outcome.data });
    } else {
      flagged.push({ file: entry.name, reason: outcome.reason });
    }
  }

  imported.sort((a, b) => sortKey(b) - sortKey(a));
  flagged.sort((a, b) => a.file.localeCompare(b.file));
  return { imported, flagged };
}
