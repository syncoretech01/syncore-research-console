/**
 * Full-site brief → 3-touch Syncore email sequence, as a READ → MATCH → WRITE
 * pipeline (each stage simple and independently testable):
 *
 *   READ  — discover the site's pages (sitemap → homepage links → common paths),
 *           read each through the Jina reader, clean + dedupe boilerplate,
 *           consolidate into one clean file, and extract a structured
 *           BusinessProfile (industry, local?, store?, services, location…).
 *   MATCH — choose the single Syncore service to offer (operator-pinned, else a
 *           profile-informed default; gap-based signals plug in here later).
 *   WRITE — pipe the profile + a short site slice + the chosen offer into local
 *           Ollama to generate the 3-touch sequence FROM Syncore TO the prospect.
 *
 * Reuses only existing whitelisted command builders (buildRss for raw sitemap
 * fetches, buildWebpage for the Jina reader, buildOllama for generation) — no new
 * command surface. All output stays in the project's folder under RESEARCH_ROOT.
 * No delete.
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
import { extractBusinessProfile, type BusinessProfile } from "./businessProfile";
import { collectSiteSignals, type SiteSignals } from "./siteSignals";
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
/** Below this many discovered pages, also try common paths so thin sites read properly. */
const THIN_DISCOVERY = 6;
/** Common page paths to try when a site has no/thin sitemap (404s fail gracefully). */
const COMMON_PATHS = [
  "about",
  "about-us",
  "services",
  "our-services",
  "what-we-do",
  "products",
  "shop",
  "pricing",
  "industries",
  "solutions",
  "work",
  "portfolio",
  "contact",
  "contact-us",
];
/** Cap the consolidated file (the saved deliverable) — kept fairly complete. */
const MAX_CONSOLIDATED_CHARS = 45_000;
/** Per-page cap inside the consolidated file. */
const MAX_PAGE_CHARS = 6_000;
/**
 * Cap the slice actually fed to the local model. Small models have a modest
 * context window and lose track of instructions (even inverting sender/recipient)
 * when buried under a large blob — so we front-load the highest-signal pages
 * (homepage/about/services come first) and keep it small. The full clean file is
 * still saved to disk; the model only needs enough to personalize one detail.
 */
const MAX_PROMPT_CHARS = 6_000;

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

  // Thin discovery (no sitemap, JS site, few links) → also try common paths.
  // Non-existent ones are read as empty and filtered out downstream.
  if (found.length < THIN_DISCOVERY) {
    found = found.concat(COMMON_PATHS.map((p) => `${baseUrl}/${p}`));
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

export interface ServiceMatch {
  /** The single Syncore offer to pitch, phrased for an email. */
  serviceToOffer: string;
  /** Why this offer was chosen (shown to the operator; not sent). */
  rationale: string;
  /**
   * A real, specific gap the email may cite as its hook (true facts only, e.g. a
   * measured PageSpeed score or a missing ad pixel). "" when nothing concrete.
   */
  gapHook: string;
}

const SLOW_MOBILE = 45; // PageSpeed mobile score below this = a real speed gap
const TEMPLATE_BUILDERS = ["Wix", "Squarespace", "GoDaddy Website Builder", "Duda"];

/**
 * MATCH stage — choose the Syncore service to offer, gap-first.
 *
 * Priority: an operator-pinned "Service to sell" always wins. Otherwise pick the
 * service that fills the biggest measured DIGITAL GAP (slow site, not running
 * ads, template builder, thin site, sells online, local) and hand the writer a
 * concrete, true hook. Pure + testable.
 */
export function selectService(
  profile: BusinessProfile,
  signals: SiteSignals,
  opts: ProspectOptions = {},
): ServiceMatch {
  if (opts.service) {
    return {
      serviceToOffer: serviceLabel(opts.service),
      rationale: "operator-selected service",
      gapHook: gapHookFor(profile, signals),
    };
  }

  // Slow mobile site — a measured, undeniable gap.
  if (signals.mobilePerfScore !== null && signals.mobilePerfScore < SLOW_MOBILE) {
    return {
      serviceToOffer: "a faster, higher-converting website (plus conversion optimization)",
      rationale: `slow mobile site (PageSpeed ${signals.mobilePerfScore}/100)`,
      gapHook: `Their homepage scores ${signals.mobilePerfScore}/100 for mobile speed on Google PageSpeed — a slow site loses visitors and wastes ad clicks.`,
    };
  }
  // No/thin website → the website itself is the gap.
  if (profile.pageCount <= 1 && !profile.hasBlog && profile.services.length === 0) {
    return {
      serviceToOffer: "a professional, lead-generating website",
      rationale: "thin or single-page web presence",
      gapHook: "They have very little web presence to convert visitors into enquiries.",
    };
  }
  // On a template builder → offer a custom, faster build.
  const builder = signals.techStack.find((t) => TEMPLATE_BUILDERS.includes(t));
  if (builder) {
    return {
      serviceToOffer: "a custom, faster, higher-converting website",
      rationale: `template builder (${builder})`,
      gapHook: `Their site is built on ${builder}, which is often slower and harder to optimize for conversions than a custom build.`,
    };
  }
  // Sells online → e-commerce growth.
  if (profile.hasOnlineStore || profile.industryKey === "ecommerce") {
    return {
      serviceToOffer: "Google Shopping and Meta ads (plus store conversion improvements) to drive more online sales",
      rationale: "sells online — e-commerce growth",
      gapHook: gapHookFor(profile, signals),
    };
  }
  // Not running ads → paid acquisition is the opportunity.
  if (signals.runningAds === false) {
    const local = profile.isLocal ? " and Local SEO" : "";
    return {
      serviceToOffer: `Google Ads${local} to bring in more customers`,
      rationale: "no ad/retargeting pixels found — not advertising yet",
      gapHook: "We couldn't find a Meta Pixel or Google Ads tag on their site, so they likely aren't running (or tracking) paid ads yet.",
    };
  }
  if (profile.isLocal) {
    return {
      serviceToOffer: "Google Ads and Local SEO to bring in more local customers",
      rationale: "local service business",
      gapHook: gapHookFor(profile, signals),
    };
  }
  return {
    serviceToOffer: "Google Ads and a higher-converting website with lead tracking",
    rationale: "default growth offer",
    gapHook: gapHookFor(profile, signals),
  };
}

/** Best available true hook when the chosen service wasn't itself gap-driven. */
function gapHookFor(profile: BusinessProfile, signals: SiteSignals): string {
  if (signals.mobilePerfScore !== null && signals.mobilePerfScore < 60) {
    return `Their site scores ${signals.mobilePerfScore}/100 for mobile speed on Google PageSpeed.`;
  }
  if (signals.runningAds === false) {
    return "We couldn't find an ad/retargeting pixel on their site.";
  }
  if (profile.location) {
    return `They serve the ${profile.location} area.`;
  }
  return "";
}

/**
 * Build the Ollama prompt that turns the structured profile + a short site slice
 * into a 3-touch Syncore cold-email sequence.
 *
 * `serviceToOffer` is the single Syncore service to pitch (from the MATCH stage).
 * Pinning ONE offer — rather than letting a small model pick from a long menu —
 * is what keeps the emails on-offer and stops it pitching the prospect's own
 * trade. The `profile` gives the model clean facts to personalize from instead of
 * only raw scraped text. Touch 1 is link-free. Pure.
 */
export function buildEmailSequencePrompt(
  profile: BusinessProfile,
  siteContent: string,
  serviceToOffer: string,
  gapHook: string,
  signature: string,
  opts: ProspectOptions = {},
): string {
  const business = profile.business;
  const market = (opts.market ?? "").trim();
  const marketLine = market ? ` (they operate in ${market})` : "";
  const hookLine = gapHook
    ? `\nA REAL, specific hook you may open with (it is TRUE — state it plainly, don't exaggerate): ${gapHook}`
    : "";

  // Structured facts (from the READ stage) — a clean, reliable grounding for the
  // model, far better than only raw scraped text.
  const facts = [
    `- Industry: ${profile.industry || "unknown"}`,
    profile.location ? `- Location: ${profile.location}` : "",
    `- What they do: ${profile.summary}`,
    profile.services.length ? `- Their own services: ${profile.services.slice(0, 6).join("; ")}` : "",
    profile.keyPhrases.length ? `- Notable wording on their site: ${profile.keyPhrases.slice(0, 4).join(" | ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  // Deliberately LEAN. A 7B model given a huge multi-section prompt drops rules
  // and even inverts the sender/recipient. So: one clear role, ONE pinned offer,
  // clean structured facts + a short site slice to personalize from, one example.
  return `You are Alex, a growth consultant at Syncore Tech (syncoretech.com), a digital marketing & growth agency. You write cold outreach emails FROM Syncore TO prospect businesses, to win them as marketing clients.

You are emailing this prospect: ${business}${marketLine}.

ABOUT THE PROSPECT (facts extracted from their site — use these to personalize; they are the PROSPECT'S business, not Syncore's):
${facts}${hookLine}

THE OFFER — in every email, offer Syncore's ${serviceToOffer} to help ${business} get MORE CUSTOMERS. Offer nothing else. Never offer to help them run their own business (their trade/operations) — you sell marketing, they run their business.

Below is more content from the PROSPECT'S OWN website. Use it ONLY to personalize:
"""
${siteContent}
"""

Write a professional 3-touch cold email sequence. Rules:
- Every email is FROM you (Alex at Syncore) TO ${business}. Never write from the prospect's side, and never ask ${business} to do work for you.
- Greeting is exactly "Hi {{first_name|there}}," — a mail-merge tag. NEVER greet with a name from their website; those are their staff/customers, not the recipient.
- Ground each email in ONE specific detail from their website. Do not invent facts about them. Consultative and honest — no hype, no fake numbers, no "guaranteed results".
- Touch 1 (no link): a sharp question about their business, then one line on how ${serviceToOffer} gets them more customers, then a soft qualifying question.
- Touch 2: a short follow-up, then 3-4 bullet points (each on its own line starting with "- ") of what Syncore would do, then one honest line and a soft call to action.
- Touch 3: a brief, friendly breakup that leaves the door open.
- End EVERY email with exactly this signature (do not change it):
${signature}

VOICE EXAMPLE (adapt to the real prospect — do NOT copy the words):
---
Touch 1
Subject: More jobs for your team

Hi {{first_name|there}},

Are new enquiries coming in steadily, or are there quiet stretches you'd like to fill?

We help businesses like yours get in front of people already searching for what you do — usually with Google Ads and a higher-converting website — so more of them reach out.

Are you running any ads to bring in new work right now?

${signature}
---

Now write the 3 emails FROM Alex at Syncore TO ${business}, offering ${serviceToOffer}. Output ONLY the three emails (each with its "Touch N" header, a Subject line, the body, and the signature). No commentary.`;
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
      profile: BusinessProfile;
      signals: SiteSignals;
      serviceToOffer: string;
      serviceRationale: string;
      gapHook: string;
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

  // ===== READ: discover → crawl → clean → structured profile =====
  const pageUrls = await discoverSitePages(host, baseUrl, opts.maxPages ?? DEFAULT_MAX_PAGES);
  if (pageUrls.length === 0) {
    return {
      ok: false,
      status: 502,
      error: `Could not read ${host}. The site may be unreachable or blocking the reader.`,
    };
  }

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
  const profile = extractBusinessProfile(business, host, pages);
  // External signals (ad pixels, tech stack, PageSpeed) — best-effort, non-fatal.
  const signals = await collectSiteSignals(baseUrl);

  // ===== MATCH: choose the Syncore service to offer (gap-first) =====
  const { serviceToOffer, rationale: serviceRationale, gapHook } = selectService(
    profile,
    signals,
    opts,
  );

  // Create the project folder and save the READ + MATCH artifacts.
  const folders = await createProjectFolder(`Prospect Email: ${host}`);
  const projectId = path.basename(folders.root);
  const files: string[] = [];
  const siteFileAbs = path.join(folders.clean, "site-content.md");
  await writeTextFile(siteFileAbs, consolidated);
  const siteFileRel = path.relative(folders.root, siteFileAbs);
  files.push(siteFileRel);

  await writeJsonFile(path.join(folders.root, "profile.json"), {
    ...profile,
    signals,
    serviceToOffer,
    serviceRationale,
    gapHook,
  });
  files.push("profile.json");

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
    industry: profile.industry,
    serviceToOffer,
    serviceRationale,
    pagesCrawled: pages.length,
    pageUrls,
    channels: ["webpage"],
    folder: folders.root,
    createdAt: new Date().toISOString(),
  });
  files.push("metadata.json");

  // ===== WRITE: generate the 3-touch email sequence with local Ollama =====
  // Read config fresh: getConfig() is process-cached, so a model or services
  // change saved in Settings must be reloaded to take effect here.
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
      profile,
      promptContent,
      serviceToOffer,
      gapHook,
      config.emailSignature,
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
      const md = `# 3-Touch Cold Email Sequence — ${business}\n\n> Syncore Tech outreach · generated by local Ollama (${model}) from ${pages.length} crawled page(s).\n> Offer: ${serviceToOffer} · Industry: ${profile.industry || "n/a"} (${serviceRationale}).\n\n${output}\n`;
      await writeTextFile(emailAbs, md);
      emailFileRel = path.relative(folders.root, emailAbs);
      files.push(emailFileRel);
      // Also register it as a cold-email analysis output for the workspace.
      await saveAnalysisOutput(projectId, "cold-email", `3-Touch Email Sequence (${model})`, output);
    } else {
      emailWarning = res.notFound
        ? "Ollama was not found. Install it from https://ollama.com. The clean site file was still saved."
        : res.timedOut
          ? `Ollama timed out after ${OLLAMA_TIMEOUT_MS / 1000}s. Try a smaller model. The clean site file was saved.`
          : `Ollama could not generate the sequence: ${res.stderr.trim() || res.error || "no output"}. The clean site file was saved.`;
    }
  }

  // Tag for filtering (best effort).
  try {
    await updateProjectTags(projectId, [
      "cold-email",
      "email-sequence",
      ...(brand ? [`client-${brand}`] : []),
    ]);
  } catch {
    // tagging is non-critical
  }

  return {
    ok: true,
    projectId,
    folder: folders.root,
    pagesCrawled: pages.length,
    pageUrls,
    siteFileRel,
    files,
    profile,
    signals,
    serviceToOffer,
    serviceRationale,
    gapHook,
    emailSequence,
    emailFileRel,
    emailWarning,
  };
}
