/**
 * Prospect mode — one-click client brief from a single domain.
 *
 * Given a prospect's domain we assemble a normal research run (reusing the
 * existing channel builders + {@link runResearchProject}): read the prospect's
 * key pages, pull Exa "company news" / "competitors" / reviews, and scan
 * Reddit/Twitter for brand mentions. The run lands in a new project under
 * C:\research, then we build an AI source pack so the brief is ready to paste.
 *
 * No new command surface: everything routes through the whitelisted run pipeline.
 */
import path from "node:path";
import { getConfig } from "./appConfig";
import { parseRunRequest, runResearchProject } from "./researchRunner";
import { buildSourcePack } from "./sourcePack";
import { reportTemplate } from "./reportTemplates";
import { updateProjectTags } from "./projectHistory";
import type { StepResult, RunPrompts } from "./apiTypes";

/** Optional SDR context: the Syncore service being sold and the prospect's market. */
export interface ProspectOptions {
  service?: string;
  market?: string;
  /** Max pages to crawl in the full-site email-sequence flow (see siteBrief). */
  maxPages?: number;
}

export interface NormalizedDomain {
  /** Canonical host with scheme/path/`www.` stripped, e.g. `example.com`. */
  host: string;
  /** Canonical base URL, e.g. `https://example.com`. */
  baseUrl: string;
  /** Short brand label (first host label), e.g. `example`. */
  brand: string;
}

// A plausible hostname: dot-separated labels of [a-z0-9-], TLD of >= 2 letters.
const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

/**
 * Normalize arbitrary user input ("example.com", "https://www.Example.com/about?x=1")
 * into a canonical host / base URL / brand. Returns null when it is not a
 * plausible domain.
 */
export function normalizeProspectDomain(input: string): NormalizedDomain | null {
  let value = (input || "").trim().toLowerCase();
  if (!value) return null;

  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, ""); // strip scheme
  value = value.split(/[/?#]/)[0]; // drop path / query / hash
  value = value.replace(/^www\./, "").replace(/\.+$/, ""); // drop www + trailing dots

  if (!HOST_RE.test(value)) return null;

  const host = value;
  const brand = host.split(".")[0];
  return { host, baseUrl: `https://${host}`, brand };
}

/** The pages we attempt to read for every prospect (missing ones fail gracefully). */
const PROSPECT_PAGES = ["home", "about", "services", "pricing", "contact"] as const;

/**
 * Build the research-run request body for a prospect domain. Returns null when
 * the domain is invalid. Reuses the standard run schema, so the result flows
 * through the same validation + execution path as a manual run.
 */
export function buildProspectRequest(
  input: string,
  opts: ProspectOptions = {},
): Record<string, unknown> | null {
  const domain = normalizeProspectDomain(input);
  if (!domain) return null;
  const { host, baseUrl, brand } = domain;

  const webpageUrls = PROSPECT_PAGES.map((p) => (p === "home" ? `${baseUrl}/` : `${baseUrl}/${p}`));
  const webpageLabels = PROSPECT_PAGES.map((p) => `prospect-${p}`);
  const market = (opts.market ?? "").trim();
  const service = (opts.service ?? "").trim();

  return {
    projectName: `Prospect: ${host}`,
    researchMode: "cold_email_personalization",
    baseTopic: brand,
    query: brand,
    market,
    serviceFocus: service ? [service] : [],
    notes: `Auto-generated prospect brief for ${host}${service ? ` (selling: ${service})` : ""}.`,
    limit: getConfig().defaultLimit,
    channels: ["webpage", "exa", "reddit", "twitter"],
    exaQueries: [`${host} company news`, `${host} competitors`, `${host} reviews`],
    redditQueries: [`${brand}`, `${brand} reviews`],
    twitterQueries: [`${brand}`],
    webpageUrls,
    webpagePurpose: "Client website review",
    webpageLabels,
  };
}

export type ProspectResult =
  | {
      ok: true;
      projectId: string;
      folder: string;
      results: StepResult[];
      files: string[];
      prompts: RunPrompts;
      sourcePack: string;
      sourcePackPath: string;
      filesIncluded: string[];
      truncatedFiles: string[];
    }
  | { ok: false; status: number; error: string; details?: string[] };

/**
 * Run a full prospect brief: build the request, execute the research run, then
 * build an AI source pack for the new project. Returns a discriminated result so
 * the route can map failures to the right status code.
 */
export async function runProspect(input: string, opts: ProspectOptions = {}): Promise<ProspectResult> {
  const body = buildProspectRequest(input, opts);
  if (!body) {
    return { ok: false, status: 400, error: "Enter a valid domain, e.g. example.com." };
  }

  const parsed = parseRunRequest(body);
  if (!parsed.ok) {
    return { ok: false, status: parsed.status, error: parsed.error, details: parsed.details };
  }

  const payload = await runResearchProject(parsed.input);
  const projectId = path.basename(payload.folder);

  // Source pack as a ready Prospect Cold Email Brief (the SDR deliverable).
  const template = reportTemplate("prospect-cold-email");
  const pack = await buildSourcePack(projectId, {
    promptType: "cold-email",
    includeRaw: true,
    includeClean: true,
    includeReports: false,
    maxCharsPerFile: 12000,
    rawMode: false,
    customInstructions: template?.instructions,
  });

  // Auto-tag for easy filtering later (best effort).
  const brand = normalizeProspectDomain(input)?.brand ?? "";
  try {
    await updateProjectTags(projectId, ["cold-email", ...(brand ? [`client-${brand}`] : [])]);
  } catch {
    // tagging is non-critical
  }

  return {
    ok: true,
    projectId,
    folder: payload.folder,
    results: payload.results,
    files: payload.files,
    prompts: payload.prompts,
    sourcePack: pack?.sourcePack ?? "",
    sourcePackPath: pack?.sourcePackPath ?? "",
    filesIncluded: pack?.filesIncluded ?? [],
    truncatedFiles: pack?.truncatedFiles ?? [],
  };
}
