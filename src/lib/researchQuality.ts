/**
 * Research Quality — a transparent coverage check for a project, shown before
 * building/exporting a report. It is deliberately NOT a score: it reports which
 * sources actually produced usable output, whether AI analysis was saved, and
 * lists concrete gaps in plain language so the user can judge if the brief is
 * strong or thin.
 *
 * Read-only; reuses the Project History detail, the analysis-output index, and
 * the STDOUT extractor (so a saved-but-failed channel reads as "no usable
 * results", not a false positive).
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { resolveProjectPath } from "./pathSafety";
import { getProjectDetail } from "./projectHistory";
import { listAnalysisOutputs } from "./analysisOutputs";
import { extractStdout } from "./extractors";

const MAX_BYTES = 200_000;
// Extracted STDOUT shorter than this is treated as "no usable result" (a failed
// command's saved file has an empty STDOUT section).
const MIN_USEFUL = 24;

export type QualityStatus = "ok" | "warn" | "missing";

export interface QualityCheck {
  id: string;
  label: string;
  status: QualityStatus;
  detail: string;
}

export interface ResearchQuality {
  checks: QualityCheck[];
  gaps: string[];
}

const CHANNEL_DEFS: {
  id: string;
  label: string;
  selected: (channels: string[]) => boolean;
  matchRaw: (name: string) => boolean;
  /** YouTube "produced" is judged by cleaned transcripts, not the raw log. */
  useClean?: boolean;
}[] = [
  { id: "exa", label: "Web research (Exa)", selected: (c) => c.includes("exa"), matchRaw: (n) => n.startsWith("exa-") },
  {
    id: "reddit",
    label: "Customer voice (Reddit)",
    selected: (c) => c.includes("reddit"),
    matchRaw: (n) => n.startsWith("reddit-") && !n.startsWith("reddit-read-") && !n.startsWith("reddit-subreddit-"),
  },
  { id: "reddit_read", label: "Reddit threads read", selected: (c) => c.includes("reddit_read"), matchRaw: (n) => n.startsWith("reddit-read-") },
  { id: "reddit_subreddit", label: "Subreddit deep-dive", selected: (c) => c.includes("reddit_subreddit"), matchRaw: (n) => n.startsWith("reddit-subreddit-") },
  {
    id: "twitter",
    label: "Operator opinions (Twitter/X)",
    selected: (c) => c.includes("twitter"),
    matchRaw: (n) => n.startsWith("twitter-") && !n.startsWith("twitter-user-") && !n.startsWith("twitter-thread-"),
  },
  { id: "twitter_user", label: "Specific X accounts", selected: (c) => c.includes("twitter_user"), matchRaw: (n) => n.startsWith("twitter-user-") },
  { id: "twitter_thread", label: "X threads read", selected: (c) => c.includes("twitter_thread"), matchRaw: (n) => n.startsWith("twitter-thread-") },
  { id: "linkedin_people", label: "Decision-makers (LinkedIn)", selected: (c) => c.includes("linkedin_people"), matchRaw: (n) => n.startsWith("linkedin-people-") },
  { id: "linkedin_posts", label: "LinkedIn posts", selected: (c) => c.includes("linkedin_posts"), matchRaw: (n) => n.startsWith("linkedin-posts-") },
  { id: "instagram_search", label: "Instagram discovery", selected: (c) => c.includes("instagram_search"), matchRaw: (n) => n.startsWith("instagram-search-") },
  { id: "instagram_user", label: "Instagram accounts", selected: (c) => c.includes("instagram_user"), matchRaw: (n) => n.startsWith("instagram-user-") },
  { id: "facebook_search", label: "Facebook discovery", selected: (c) => c.includes("facebook_search"), matchRaw: (n) => n.startsWith("facebook-search-") },
  { id: "rss", label: "Feeds (RSS)", selected: (c) => c.includes("rss"), matchRaw: (n) => n.startsWith("rss-") },
  { id: "youtube_search", label: "Video discovery (YouTube)", selected: (c) => c.includes("youtube_search"), matchRaw: (n) => n.startsWith("youtube-search-") },
  { id: "hackernews", label: "Founder & technical (Hacker News)", selected: (c) => c.includes("hackernews"), matchRaw: (n) => n.startsWith("hackernews-") },
  { id: "news", label: "Recent news", selected: (c) => c.includes("news"), matchRaw: (n) => n.startsWith("news-") },
  { id: "github", label: "Technical / open-source (GitHub)", selected: (c) => c.some((x) => x.startsWith("github")), matchRaw: (n) => n.startsWith("github-") },
  { id: "webpage", label: "Pages read (Webpage)", selected: (c) => c.includes("webpage"), matchRaw: (n) => n.startsWith("webpage-") },
  { id: "youtube", label: "Video transcripts (YouTube)", selected: (c) => c.includes("youtube"), matchRaw: () => false, useClean: true },
];

async function usefulOutput(abs: string): Promise<boolean> {
  try {
    const buf = await fs.readFile(abs);
    const text = buf.subarray(0, MAX_BYTES).toString("utf8");
    return extractStdout(text).trim().length >= MIN_USEFUL;
  } catch {
    return false;
  }
}

/** Build the coverage checklist + gaps for a project (or null if invalid/missing). */
export async function computeResearchQuality(projectId: string): Promise<ResearchQuality | null> {
  const root = resolveProjectPath(projectId);
  if (!root) return null;
  const detail = await getProjectDetail(projectId);
  if (!detail) return null;

  const channels = detail.project.channels;
  const reportNames = detail.reportFiles.map((f) => f.name.toLowerCase());
  const outputs = (await listAnalysisOutputs(projectId)) ?? [];

  const checks: QualityCheck[] = [];
  const gaps: string[] = [];
  let webpageProduced = 0;

  for (const def of CHANNEL_DEFS) {
    if (!def.selected(channels)) continue;

    let produced = 0;
    if (def.useClean) {
      produced = detail.cleanFiles.length;
    } else {
      const files = detail.rawFiles.filter((f) => def.matchRaw(f.name.toLowerCase()));
      for (const f of files) {
        if (await usefulOutput(path.resolve(root, f.relativePath))) produced += 1;
      }
    }
    if (def.id === "webpage") webpageProduced = produced;

    if (produced > 0) {
      checks.push({ id: def.id, label: def.label, status: "ok", detail: `${produced} result file(s)` });
    } else {
      checks.push({ id: def.id, label: def.label, status: "warn", detail: "selected, but no usable results" });
      gaps.push(`${def.label}: no usable results — the brief may miss this angle.`);
    }
  }

  if (channels.includes("webpage") && webpageProduced === 1) {
    gaps.push("Only 1 page was read — add more competitor/client pages for depth.");
  }

  if (outputs.length > 0) {
    checks.push({ id: "analysis", label: "AI analysis saved", status: "ok", detail: `${outputs.length} output(s)` });
  } else {
    checks.push({ id: "analysis", label: "AI analysis saved", status: "missing", detail: "none yet" });
    gaps.push("No AI analysis saved yet — the report will be thin.");
  }

  const hasFinal = reportNames.some((n) => n.startsWith("final-report-"));
  checks.push({
    id: "final",
    label: "Final report built",
    status: hasFinal ? "ok" : "missing",
    detail: hasFinal ? "ready" : "not yet",
  });
  if (!hasFinal) gaps.push("No final report built yet.");

  return { checks, gaps };
}
