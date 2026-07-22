/**
 * Full-site brief → 3-touch Syncore email sequence.
 *
 * For one prospect domain this:
 *   1. Discovers the site's pages (sitemap.xml first, homepage-link fallback).
 *   2. Reads every page through the Jina reader, cleans + dedupes boilerplate,
 *      and consolidates everything into ONE clean file the local model can read.
 *   3. Pipes that file into local Ollama to generate a 3-touch cold-email
 *      sequence FROM Syncore Tech (syncoretech.com) TO the prospect.
 *
 * Reuses only existing whitelisted command builders (buildRss for raw
 * sitemap/robots fetches, buildWebpage for the Jina reader, buildOllama for
 * generation) — no new command surface. All output stays in the project's folder
 * under RESEARCH_ROOT. No delete.
 */
import path from "node:path";
import { runCommand } from "./commandRunner";
import { buildRss, buildWebpage, buildOllama } from "./researchCommands";
import { createProjectFolder, writeTextFile, writeJsonFile } from "./fileUtils";
import { tidyText } from "./extractors";
import { mapWithConcurrency } from "./concurrency";
import { saveAnalysisOutput } from "./analysisOutputs";
import { updateProjectTags } from "./projectHistory";
import { getConfig, reloadConfig } from "./appConfig";
import { stripAnsi } from "./text";
import { normalizeProspectDomain } from "./prospectMode";
import { serviceLabel } from "./researchModes";
import type { ProspectOptions } from "./prospectMode";

const SITEMAP_TIMEOUT_MS = 20_000;
const PAGE_TIMEOUT_MS = 60_000;
// Local CPU generation of a full email prompt can be slow, especially while a
// large model is cold-loading under memory pressure — give it real headroom.
const OLLAMA_TIMEOUT_MS = 900_000;
const PAGE_CONCURRENCY = 4;

/** Default page cap for a crawl (kept modest so the consolidated file fits a local model). */
export const DEFAULT_MAX_PAGES = 20;
/** How many nested sitemaps (from a sitemap index) we'll follow. */
const MAX_NESTED_SITEMAPS = 3;
/** Cap the consolidated file (the saved deliverable) — kept fairly complete. */
const MAX_CONSOLIDATED_CHARS = 45_000;
/** Per-page cap inside the consolidated file. */
const MAX_PAGE_CHARS = 6_000;
/**
 * Cap the slice actually fed to the local model. Small models have a modest
 * context window (Ollama defaults to a few-thousand tokens), so the full clean
 * file can overflow it and truncate the instructions. We front-load the prompt
 * with the highest-signal pages (homepage/about/services come first) and keep it
 * small enough that the bookended instructions always survive.
 */
const MAX_PROMPT_CHARS = 12_000;

// File extensions that are assets, not readable pages.
const ASSET_RE =
  /\.(jpe?g|png|gif|svg|webp|ico|css|js|mjs|json|xml|pdf|zip|gz|rar|mp4|mp3|mov|avi|webm|woff2?|ttf|eot|dmg|exe|csv|xlsx?|docx?|pptx?)(\?|#|$)/i;

/** Strip scheme + `www.` + trailing slash for host/url comparison. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** True when `url` is an http(s) page on `host` that is worth reading. */
export function isCrawlablePageUrl(url: string, host: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  if (ASSET_RE.test(url)) return false;
  return hostOf(url) === host.replace(/^www\./, "").toLowerCase();
}

/** Normalize a URL for dedupe: drop hash, trailing slash, and default query noise. */
function canonicalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    let s = u.toString();
    s = s.replace(/\/$/, "");
    return s;
  } catch {
    return url.replace(/#.*$/, "").replace(/\/$/, "");
  }
}

/**
 * Parse a sitemap (urlset or sitemapindex) into page URLs and nested sitemap
 * URLs. Pure — just extracts `<loc>` values and splits by whether they look like
 * nested sitemaps. Exported for tests.
 */
export function parseSitemap(xml: string, host: string): { pages: string[]; sitemaps: string[] } {
  const locs = Array.from(xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)).map((m) =>
    m[1].trim().replace(/&amp;/g, "&"),
  );
  const pages: string[] = [];
  const sitemaps: string[] = [];
  const isIndex = /<sitemapindex[\s>]/i.test(xml);
  for (const loc of locs) {
    if (/\.xml(\?|$)/i.test(loc) || isIndex) {
      if (hostOf(loc) === host.replace(/^www\./, "").toLowerCase()) sitemaps.push(loc);
    } else if (isCrawlablePageUrl(loc, host)) {
      pages.push(loc);
    }
  }
  return { pages, sitemaps };
}

/**
 * Extract same-host page links from Jina markdown (used when there is no
 * sitemap). Handles both `[text](url)` and bare `<url>` / `href="url"`. Pure.
 */
export function extractLinksFromMarkdown(markdown: string, host: string): string[] {
  const urls = new Set<string>();
  const patterns = [
    /\]\((https?:\/\/[^)\s]+)\)/gi, // markdown links
    /href=["'](https?:\/\/[^"']+)["']/gi, // raw hrefs
  ];
  for (const re of patterns) {
    for (const m of markdown.matchAll(re)) {
      if (isCrawlablePageUrl(m[1], host)) urls.add(canonicalizeUrl(m[1]));
    }
  }
  return [...urls];
}

// Keywords that mark high-signal pages for outreach research.
const PRIORITY_WORDS = [
  "about",
  "service",
  "product",
  "solution",
  "pricing",
  "price",
  "plan",
  "work",
  "case",
  "portfolio",
  "industr",
  "contact",
  "team",
];

/**
 * Order + cap discovered URLs: homepage first, then high-signal pages (about,
 * services, pricing…), then the rest by shallowest path. Pure. Exported for tests.
 */
export function prioritizePages(urls: string[], baseUrl: string, limit: number): string[] {
  const base = canonicalizeUrl(baseUrl);
  const uniq = Array.from(new Set([base, ...urls.map(canonicalizeUrl)]));

  const score = (u: string): number => {
    if (u === base) return -1000; // homepage always first
    const lower = u.toLowerCase();
    const idx = PRIORITY_WORDS.findIndex((w) => lower.includes(w));
    const priority = idx === -1 ? 500 : idx; // known keyword → earlier
    const depth = (u.replace(/^https?:\/\//, "").match(/\//g) || []).length;
    return priority + depth;
  };

  return uniq.sort((a, b) => score(a) - score(b)).slice(0, Math.max(1, limit));
}

/** Fetch + parse a sitemap URL. Returns [] on any failure. */
async function fetchSitemapPages(sitemapUrl: string, host: string): Promise<string[]> {
  const res = await runCommand(buildRss(sitemapUrl), { timeoutMs: SITEMAP_TIMEOUT_MS });
  if (!res.success || !res.stdout.includes("<loc>")) return [];
  const { pages, sitemaps } = parseSitemap(res.stdout, host);
  const collected = [...pages];
  // Follow a bounded number of nested sitemaps (sitemap index files).
  for (const nested of sitemaps.slice(0, MAX_NESTED_SITEMAPS)) {
    if (canonicalizeUrl(nested) === canonicalizeUrl(sitemapUrl)) continue;
    const sub = await runCommand(buildRss(nested), { timeoutMs: SITEMAP_TIMEOUT_MS });
    if (sub.success && sub.stdout.includes("<loc>")) {
      collected.push(...parseSitemap(sub.stdout, host).pages);
    }
  }
  return collected;
}

export interface PageDoc {
  url: string;
  content: string;
}

/**
 * Discover the site's pages. Tries sitemap.xml and sitemap_index.xml first; if
 * those yield nothing, reads the homepage and follows its internal links.
 */
export async function discoverSitePages(
  host: string,
  baseUrl: string,
  limit: number,
): Promise<string[]> {
  let found: string[] = [];
  for (const name of ["sitemap.xml", "sitemap_index.xml"]) {
    const pages = await fetchSitemapPages(`${baseUrl}/${name}`, host);
    if (pages.length) {
      found = pages;
      break;
    }
  }

  if (found.length === 0) {
    // Fallback: read the homepage via Jina and follow internal links.
    const home = await runCommand(buildWebpage(baseUrl), { timeoutMs: PAGE_TIMEOUT_MS });
    if (home.success) found = extractLinksFromMarkdown(home.stdout, host);
  }

  return prioritizePages(found, baseUrl, limit);
}

/**
 * Clean one Jina reader response: strip its `Title:/URL Source:/Markdown
 * Content:` preamble and tidy whitespace. Pure. Exported for tests.
 */
export function cleanJinaContent(raw: string): string {
  let body = stripAnsi(raw);
  const marker = body.indexOf("Markdown Content:");
  if (marker !== -1) body = body.slice(marker + "Markdown Content:".length);
  return tidyText(body);
}

/**
 * Remove boilerplate lines (nav / footer / cookie banners) that repeat across
 * most pages, so the consolidated file is mostly unique content. Conservative:
 * only drops a line when it appears on a clear majority of multi-page crawls.
 * Pure. Exported for tests.
 */
export function dedupeBoilerplate(pages: PageDoc[]): PageDoc[] {
  if (pages.length < 3) return pages;
  const freq = new Map<string, number>();
  for (const p of pages) {
    const seen = new Set<string>();
    for (const line of p.content.split("\n")) {
      const key = line.trim();
      if (key.length < 8) continue; // keep short lines (headings, prices)
      if (seen.has(key)) continue;
      seen.add(key);
      freq.set(key, (freq.get(key) ?? 0) + 1);
    }
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.6));
  const boilerplate = new Set(
    [...freq.entries()].filter(([, n]) => n >= threshold).map(([k]) => k),
  );
  if (boilerplate.size === 0) return pages;
  return pages.map((p) => ({
    url: p.url,
    content: tidyText(
      p.content
        .split("\n")
        .filter((line) => !boilerplate.has(line.trim()))
        .join("\n"),
    ),
  }));
}

/**
 * Assemble the single consolidated file. Homepage/priority pages first (they
 * arrive pre-sorted), each as its own section, capped per page and overall so it
 * fits a local model. Pure. Exported for tests.
 */
export function buildConsolidatedFile(business: string, host: string, pages: PageDoc[]): string {
  const header = [
    `# Website content — ${business} (${host})`,
    `# ${pages.length} page(s) crawled and cleaned for Syncore outreach research.`,
    "# Each section is one page of the prospect's own website.",
    "",
  ].join("\n");

  const sections: string[] = [];
  let total = header.length;
  for (const p of pages) {
    const body = p.content.length > MAX_PAGE_CHARS
      ? `${p.content.slice(0, MAX_PAGE_CHARS)}\n…[page truncated]`
      : p.content;
    if (!body.trim()) continue;
    const pathLabel = p.url.replace(/^https?:\/\/[^/]+/i, "") || "/";
    const section = `\n## ${pathLabel}  (${p.url})\n\n${body}\n`;
    if (total + section.length > MAX_CONSOLIDATED_CHARS) {
      sections.push("\n…[remaining pages omitted to fit the local model's context]");
      break;
    }
    sections.push(section);
    total += section.length;
  }

  return `${header}${sections.join("\n---")}\n`;
}

/**
 * Build the Ollama prompt that turns the consolidated site file into a 3-touch
 * Syncore cold-email sequence.
 *
 * `syncoreServices` is the authoritative list of what Syncore can actually sell
 * (from Settings). The model may ONLY offer services from that list — this is
 * what stops a small model inventing things Syncore can't deliver (a TMS,
 * inventory software, etc.). Touch 1 is link-free (Growth OS guardrail). Pure.
 */
export function buildEmailSequencePrompt(
  business: string,
  siteContent: string,
  syncoreServices: string,
  opts: ProspectOptions = {},
): string {
  const service = (opts.service ?? "").trim();
  const market = (opts.market ?? "").trim();
  const serviceLine = service
    ? `Lead with this specific Syncore service: **${serviceLabel(service)}** (only if it genuinely fits — otherwise pick the closest fit from the list above).`
    : `Pick the 1-2 services from the Syncore list above that best fit this prospect, and pitch only those.`;
  const marketLine = market ? ` They operate in: ${market}.` : "";

  // The instructions are BOOKENDED — stated before the content and, crucially,
  // restated with an explicit output skeleton AFTER it. Small local models attend
  // most strongly to the end of the context, so a task buried above a large blob
  // gets ignored (the model just summarizes the content). The closing block is
  // what actually steers generation.
  return `You are an expert B2B cold-email copywriter writing on behalf of **Syncore Tech** (syncoretech.com), a done-for-you digital marketing & web agency.

===== WHAT SYNCORE TECH SELLS (you may ONLY offer services from this list) =====
${syncoreServices}
===== END OF SYNCORE SERVICES =====

CRITICAL OFFER RULES:
- Offer ONLY services from the Syncore list above. ${serviceLine}
- NEVER invent, imply, or offer any product, software, platform, tool, or system that is not in that list. Specifically do NOT offer a TMS, inventory system, logistics software, app, or anything the prospect's own industry builds or sells.
- Syncore is a marketing SERVICE provider, not a software vendor. Frame every pitch as a marketing service Syncore delivers FOR the prospect to win more customers.

Your task: read the PROSPECT website content below (for ${business})${marketLine} and write a personalized, professional **3-touch cold email sequence** FROM Syncore Tech TO this business.

Writing rules:
- Ground EVERY email in a SPECIFIC detail from their website (their real service, niche, location, or wording). No generic filler.
- Do NOT invent facts, numbers, awards, or claims about the prospect. Phrase inferences as observations, not facts.
- Professional and human: a proper greeting, one clear idea, a concrete benefit tied to a real Syncore service, one clear CTA, and sign off as "— Alex, Syncore Tech".
- Touch 1 (day 0): NO link. One specific observation about their business + a soft question as the CTA.
- Touch 2 (day 2-3): a concrete, tailored quick win Syncore could deliver (from the services list).
- Touch 3 (day 5-6): a brief, low-pressure breakup email.
- Bodies ~70-110 words, plain text, first-person.

===== PROSPECT WEBSITE CONTENT (${business}) =====
${siteContent}
===== END OF WEBSITE CONTENT =====

Now write the 3-touch cold email sequence FROM Syncore Tech TO ${business}. Offer ONLY services from the Syncore list at the top — never a product or software Syncore doesn't sell. Use ONLY real specifics from the website above; do NOT summarize or review the website — write the emails.

Output ONLY the sequence, in EXACTLY this format:

Touch 1 (day 0 — no link)
Subject: <subject line>
Body: <70-110 words, ends with "— Alex, Syncore Tech">
Why this works: <one line: the website detail used + which Syncore service is offered>

Touch 2 (day 2-3)
Subject: <subject line>
Body: <70-110 words, ends with "— Alex, Syncore Tech">
Why this works: <one line>

Touch 3 (day 5-6 — breakup)
Subject: <subject line>
Body: <70-110 words, ends with "— Alex, Syncore Tech">
Why this works: <one line>`;
}

export type SiteEmailResult =
  | {
      ok: true;
      projectId: string;
      folder: string;
      pagesCrawled: number;
      pageUrls: string[];
      siteFileRel: string;
      files: string[];
      emailSequence: string | null;
      emailFileRel?: string;
      emailWarning?: string;
    }
  | { ok: false; status: number; error: string };

/**
 * Full pipeline for one domain: crawl → consolidate → Ollama email sequence.
 * Always saves the consolidated file; the email step degrades gracefully (a
 * warning is returned, the file is still produced) if Ollama is unavailable.
 */
export async function runSiteEmailSequence(
  input: string,
  opts: ProspectOptions = {},
): Promise<SiteEmailResult> {
  const domain = normalizeProspectDomain(input);
  if (!domain) {
    return { ok: false, status: 400, error: "Enter a valid domain, e.g. example.com." };
  }
  const { host, baseUrl, brand } = domain;
  const business = brand.charAt(0).toUpperCase() + brand.slice(1);

  // 1. Discover pages.
  const pageUrls = await discoverSitePages(host, baseUrl, opts.maxPages ?? DEFAULT_MAX_PAGES);
  if (pageUrls.length === 0) {
    return {
      ok: false,
      status: 502,
      error: `Could not read ${host}. The site may be unreachable or blocking the reader.`,
    };
  }

  // 2. Fetch every page through the Jina reader (bounded concurrency).
  const fetched = await mapWithConcurrency(pageUrls, PAGE_CONCURRENCY, async (url) => {
    const res = await runCommand(buildWebpage(url), { timeoutMs: PAGE_TIMEOUT_MS });
    return { url, content: res.success ? cleanJinaContent(res.stdout) : "" };
  });
  const pages = dedupeBoilerplate(fetched.filter((p) => p.content.trim().length > 0));
  if (pages.length === 0) {
    return {
      ok: false,
      status: 502,
      error: `Read ${pageUrls.length} URL(s) for ${host} but got no usable content.`,
    };
  }

  const consolidated = buildConsolidatedFile(business, host, pages);

  // 3. Create the project folder and save the single clean file.
  const folders = await createProjectFolder(`Prospect Email: ${host}`);
  const files: string[] = [];
  const siteFileAbs = path.join(folders.clean, "site-content.md");
  await writeTextFile(siteFileAbs, consolidated);
  const siteFileRel = path.relative(folders.root, siteFileAbs);
  files.push(siteFileRel);

  await writeJsonFile(path.join(folders.root, "metadata.json"), {
    projectName: `Prospect Email: ${host}`,
    slug: folders.slug,
    researchMode: "cold_email_personalization",
    mode: "prospect-email-sequence",
    baseTopic: business,
    query: brand,
    host,
    baseUrl,
    market: (opts.market ?? "").trim(),
    serviceFocus: opts.service ? [opts.service] : [],
    pagesCrawled: pages.length,
    pageUrls,
    channels: ["webpage"],
    folder: folders.root,
    createdAt: new Date().toISOString(),
  });
  files.push("metadata.json");

  // 4. Generate the 3-touch email sequence with local Ollama.
  // Read config fresh: getConfig() is process-cached, so a model or
  // services change saved in Settings must be reloaded to take effect here
  // (otherwise a running server keeps using the previously cached values).
  reloadConfig();
  const config = getConfig();
  const model = config.ollamaModel.trim();
  let emailSequence: string | null = null;
  let emailFileRel: string | undefined;
  let emailWarning: string | undefined;

  if (!model) {
    emailWarning =
      "No Ollama model configured (Settings → Ollama model). The clean site file was saved — set a model and re-run to generate the email sequence.";
  } else {
    // Feed the model a bounded, front-loaded slice so the whole prompt fits its
    // context window (the full clean file is still saved to disk above).
    const promptContent =
      consolidated.length > MAX_PROMPT_CHARS
        ? `${consolidated.slice(0, MAX_PROMPT_CHARS)}\n…[truncated — see the full site-content.md]`
        : consolidated;
    const prompt = buildEmailSequencePrompt(
      business,
      promptContent,
      config.syncoreServices,
      opts,
    );
    const res = await runCommand(buildOllama(model), {
      input: prompt,
      timeoutMs: OLLAMA_TIMEOUT_MS,
    });
    const output = stripAnsi(res.stdout).trim();
    if (res.success && output) {
      emailSequence = output;
      const emailAbs = path.join(folders.reports, "email-sequence.md");
      const md = `# 3-Touch Cold Email Sequence — ${business}\n\n> Syncore Tech outreach · generated by local Ollama (${model}) from ${pages.length} crawled page(s).\n\n${output}\n`;
      await writeTextFile(emailAbs, md);
      emailFileRel = path.relative(folders.root, emailAbs);
      files.push(emailFileRel);
      // Also register it as a cold-email analysis output for the workspace.
      await saveAnalysisOutput(
        path.basename(folders.root),
        "cold-email",
        `3-Touch Email Sequence (${model})`,
        output,
      );
    } else {
      emailWarning = res.notFound
        ? "Ollama was not found. Install it from https://ollama.com. The clean site file was still saved."
        : res.timedOut
          ? `Ollama timed out after ${OLLAMA_TIMEOUT_MS / 1000}s. Try a smaller model. The clean site file was saved.`
          : `Ollama could not generate the sequence: ${res.stderr.trim() || res.error || "no output"}. The clean site file was saved.`;
    }
  }

  // 5. Tag for filtering (best effort).
  try {
    await updateProjectTags(path.basename(folders.root), [
      "cold-email",
      "email-sequence",
      ...(brand ? [`client-${brand}`] : []),
    ]);
  } catch {
    // tagging is non-critical
  }

  return {
    ok: true,
    projectId: path.basename(folders.root),
    folder: folders.root,
    pagesCrawled: pages.length,
    pageUrls,
    siteFileRel,
    files,
    emailSequence,
    emailFileRel,
    emailWarning,
  };
}
