/**
 * Lead Pipeline — the end-to-end automation: discover businesses in a niche,
 * extract their domains, skip anyone already prospected, and auto-run a Prospect
 * cold-email brief for each — then write one digest.
 *
 * Chains existing local pieces only (no new command surface):
 *   1. runResearchProject  — an Exa-only discovery run (no login needed)
 *   2. domain extraction   — pull company domains from the Exa results
 *   3. auto-dedup          — skip domains already covered by a Prospect project
 *   4. runProspect (xN)    — a full cold-email brief per new domain
 *   5. digest              — a markdown summary saved to .syncore/digests
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { RESEARCH_ROOT } from "./fileUtils";
import { parseRunRequest, runResearchProject } from "./researchRunner";
import { runProspect, normalizeProspectDomain } from "./prospectMode";
import { extractStdout } from "./extractors";
import { listProjects } from "./projectHistory";

const DIGEST_DIR = path.join(RESEARCH_ROOT, ".syncore", "digests");

export interface LeadPipelineInput {
  niche: string;
  market: string;
  service: string;
  maxProspects: number;
  extraExaQueries?: string[];
}

export interface ProspectOutcome {
  host: string;
  ok: boolean;
  projectId?: string;
  sourcePackPath?: string;
  error?: string;
}

export interface LeadPipelineResult {
  discoveryProjectId: string;
  discovered: string[];
  skipped: string[];
  overCap: string[];
  prospects: ProspectOutcome[];
  digestPath: string;
  digestContent: string;
}

export type LeadPipelineEvent =
  | { type: "stage"; stage: string; message: string }
  | { type: "discovered"; domains: string[]; skipped: string[]; overCap: string[] }
  | { type: "prospect-start"; index: number; total: number; host: string }
  | { type: "prospect-done"; index: number; outcome: ProspectOutcome }
  | ({ type: "done" } & LeadPipelineResult);

// Aggregators / social / search that show up in Exa results but are not prospects.
const BLOCKED_HOSTS = new Set([
  "reddit.com", "twitter.com", "x.com", "youtube.com", "youtu.be", "linkedin.com",
  "facebook.com", "instagram.com", "tiktok.com", "pinterest.com", "quora.com",
  "wikipedia.org", "google.com", "bing.com", "duckduckgo.com", "medium.com",
  "substack.com", "github.com", "yelp.com", "tripadvisor.com", "trustpilot.com",
  "amazon.com", "apple.com", "play.google.com", "exa.ai", "news.google.com",
  "glassdoor.com", "indeed.com", "crunchbase.com", "clutch.co", "g2.com",
]);

function isBlocked(host: string): boolean {
  for (const b of BLOCKED_HOSTS) {
    if (host === b || host.endsWith(`.${b}`)) return true;
  }
  return false;
}

const URL_RE = /https?:\/\/[^\s"'<>)\]}]+/gi;

/** Pull unique, non-blocked company hosts out of raw Exa result text. */
function extractDomains(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const url of text.match(URL_RE) ?? []) {
    const norm = normalizeProspectDomain(url);
    if (!norm || isBlocked(norm.host) || seen.has(norm.host)) continue;
    seen.add(norm.host);
    out.push(norm.host);
  }
  return out;
}

function buildDiscoveryBody(input: LeadPipelineInput): Record<string, unknown> {
  const { niche, market } = input;
  const q = (s: string) => s.replace(/\s+/g, " ").trim();
  const exaQueries = [
    q(`best ${niche} companies ${market}`),
    q(`top ${niche} ${market}`),
    q(`${niche} companies ${market}`),
    ...(input.extraExaQueries ?? []),
  ].filter(Boolean);
  return {
    projectName: `Lead discovery: ${niche}${market ? ` (${market})` : ""}`,
    researchMode: "lead_list",
    baseTopic: niche,
    query: niche,
    market,
    // Ask for more URLs than we need so dedup + blocking still leave enough.
    limit: Math.min(20, Math.max(10, input.maxProspects * 3)),
    channels: ["exa"],
    exaQueries,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
function stamp(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(
    d.getMinutes(),
  )}${pad(d.getSeconds())}`;
}

function buildDigest(input: LeadPipelineInput, r: Omit<LeadPipelineResult, "digestPath" | "digestContent">, when: Date): string {
  const done = r.prospects.filter((p) => p.ok);
  const lines: string[] = [
    `# Lead Pipeline Digest — ${input.niche}${input.market ? ` · ${input.market}` : ""}`,
    "",
    `Run ${when.toLocaleString()}${input.service ? ` · selling: ${input.service}` : ""}.`,
    "",
    `Discovered ${r.discovered.length} domains · ${r.skipped.length} already prospected (skipped) · ` +
      `${done.length}/${r.prospects.length} new briefs built.`,
    "",
    `Discovery project: \`${r.discoveryProjectId}\` (/projects/${r.discoveryProjectId})`,
    "",
    "## New prospect briefs",
  ];
  if (r.prospects.length === 0) {
    lines.push("- (none — no new domains to prospect)");
  }
  for (const p of r.prospects) {
    if (p.ok) {
      lines.push(`- ✅ **${p.host}** → \`${p.projectId}\` · /projects/${p.projectId}`);
    } else {
      lines.push(`- ❌ **${p.host}** — ${p.error ?? "failed"}`);
    }
  }
  if (r.skipped.length) {
    lines.push("", "## Skipped (already prospected)", ...r.skipped.map((h) => `- ${h}`));
  }
  if (r.overCap.length) {
    lines.push(
      "",
      `## Not run this pass (over the cap of ${input.maxProspects})`,
      ...r.overCap.map((h) => `- ${h}`),
    );
  }
  return lines.join("\n");
}

/**
 * Run the full lead pipeline. Progress is reported via `onEvent`; the final
 * digest is also returned and written to disk.
 */
export async function runLeadPipeline(
  input: LeadPipelineInput,
  onEvent?: (event: LeadPipelineEvent) => void,
): Promise<LeadPipelineResult> {
  const maxProspects = Math.min(15, Math.max(1, Math.round(input.maxProspects) || 5));

  // 1. Discover (Exa only — no login required).
  onEvent?.({ type: "stage", stage: "discover", message: "Discovering businesses in the niche…" });
  const parsed = parseRunRequest(buildDiscoveryBody({ ...input, maxProspects }));
  if (!parsed.ok) {
    throw new Error(`Discovery request invalid: ${parsed.error}`);
  }
  const discovery = await runResearchProject(parsed.input);
  const discoveryProjectId = path.basename(discovery.folder);

  // 2. Extract domains from the Exa result files.
  onEvent?.({ type: "stage", stage: "extract", message: "Extracting and de-duplicating domains…" });
  let extracted: string[] = [];
  for (const rel of discovery.files) {
    const baseName = path.basename(rel).toLowerCase();
    if (!baseName.startsWith("exa") || !baseName.endsWith(".txt")) continue;
    try {
      const text = await fs.readFile(path.join(discovery.folder, rel), "utf8");
      extracted = extracted.concat(extractDomains(extractStdout(text)));
    } catch {
      // skip unreadable files
    }
  }
  // Unique, order-preserving.
  const discovered = [...new Set(extracted)];

  // 3. Auto-dedup against domains already covered by a Prospect project.
  const priorHosts = new Set<string>();
  try {
    for (const p of await listProjects()) {
      const m = p.projectName.match(/^Prospect:\s*(\S+)/i);
      if (m) {
        const n = normalizeProspectDomain(m[1]);
        if (n) priorHosts.add(n.host);
      }
    }
  } catch {
    // dedup is best-effort
  }
  const fresh = discovered.filter((h) => !priorHosts.has(h));
  const skipped = discovered.filter((h) => priorHosts.has(h));
  const toRun = fresh.slice(0, maxProspects);
  const overCap = fresh.slice(maxProspects);
  onEvent?.({ type: "discovered", domains: toRun, skipped, overCap });

  // 4. Prospect each fresh domain (sequential — gentler on the tools).
  const prospects: ProspectOutcome[] = [];
  for (let i = 0; i < toRun.length; i++) {
    const host = toRun[i];
    onEvent?.({ type: "prospect-start", index: i, total: toRun.length, host });
    try {
      const res = await runProspect(host, { service: input.service, market: input.market });
      const outcome: ProspectOutcome = res.ok
        ? { host, ok: true, projectId: res.projectId, sourcePackPath: res.sourcePackPath }
        : { host, ok: false, error: res.error };
      prospects.push(outcome);
      onEvent?.({ type: "prospect-done", index: i, outcome });
    } catch (err) {
      const outcome: ProspectOutcome = { host, ok: false, error: err instanceof Error ? err.message : String(err) };
      prospects.push(outcome);
      onEvent?.({ type: "prospect-done", index: i, outcome });
    }
  }

  // 5. Digest (saved alongside watchlist digests so it also shows on /watchlist).
  onEvent?.({ type: "stage", stage: "digest", message: "Writing digest…" });
  const partial = { discoveryProjectId, discovered, skipped, overCap, prospects };
  const now = new Date();
  const digestContent = buildDigest({ ...input, maxProspects }, partial, now);
  await fs.mkdir(DIGEST_DIR, { recursive: true });
  const digestPath = path.join(DIGEST_DIR, `digest-leadpipeline-${stamp(now)}.md`);
  await fs.writeFile(digestPath, digestContent, "utf8");

  const result: LeadPipelineResult = { ...partial, digestPath, digestContent };
  onEvent?.({ type: "done", ...result });
  return result;
}
