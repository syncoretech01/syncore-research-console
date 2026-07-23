/**
 * External site signals (Read → Match → Write pipeline, step 3).
 *
 * Beyond the copy on a prospect's site, the strongest relevancy signals for a
 * marketing agency are the DIGITAL GAPS you can measure:
 *   - Are they running / tracking paid ads?  (ad + analytics pixels in the HTML)
 *   - What is their site built on?            (tech-stack fingerprints)
 *   - Is the site fast on mobile?             (Google PageSpeed Insights)
 *
 * These come from the RAW HTML (curl, not the Jina reader — Jina strips scripts)
 * and the keyless PageSpeed API. Detection is pure/testable; the collector wraps
 * it with the (best-effort, non-fatal) fetches. Reuses buildRss (curl -sL) — no
 * new command surface.
 */
import { runCommand } from "./commandRunner";
import { buildRss } from "./researchCommands";

const HTML_TIMEOUT_MS = 20_000;
const PAGESPEED_TIMEOUT_MS = 30_000;

export interface SiteSignals {
  /** CMS / builder fingerprints, e.g. ["WordPress"] or ["Wix"]. */
  techStack: string[];
  /** Ad/retargeting pixels found (indicates they run paid ads). */
  adPlatforms: string[];
  /** Analytics tools found (GA, GTM) — not necessarily ads. */
  analytics: string[];
  /** true = ad pixels found, false = none found, null = HTML unavailable. */
  runningAds: boolean | null;
  /** Google PageSpeed mobile performance score 0-100 (null if unavailable). */
  mobilePerfScore: number | null;
  /** Whether the raw HTML could be read at all. */
  htmlReadable: boolean;
}

// --- Pure detectors (exported for tests) ---

const TECH_FINGERPRINTS: { name: string; re: RegExp }[] = [
  { name: "WordPress", re: /wp-content\/|wp-json|wp-includes\//i },
  { name: "Shopify", re: /cdn\.shopify\.com|myshopify\.com|Shopify\.theme/i },
  { name: "Wix", re: /static\.wixstatic\.com|_wixCssStates|wix\.com\//i },
  { name: "Squarespace", re: /squarespace\.com|static1\.squarespace/i },
  { name: "Webflow", re: /assets\.website-files\.com|webflow\.(js|com)/i },
  { name: "GoDaddy Website Builder", re: /websitebuilder\.godaddy|img1\.wsimg\.com/i },
  { name: "Duda", re: /dudamobile|dudaone|irp\.cdn-website\.com/i },
  { name: "HubSpot CMS", re: /hs-scripts\.com|hubspotusercontent/i },
  { name: "Next.js / React", re: /__NEXT_DATA__|\/_next\/static/i },
];

const AD_FINGERPRINTS: { name: string; re: RegExp }[] = [
  { name: "Google Ads", re: /AW-\d{9,}|googleadservices\.com|google_conversion|gtag\('config',\s*'AW-/i },
  { name: "Meta Pixel", re: /connect\.facebook\.net\/[^"']*fbevents\.js|fbq\(\s*['"]init['"]|facebook\.com\/tr\?/i },
  { name: "TikTok Pixel", re: /analytics\.tiktok\.com|ttq\.load\(/i },
  { name: "LinkedIn Insight", re: /snap\.licdn\.com|_linkedin_partner_id/i },
  { name: "Microsoft/Bing UET", re: /bat\.bing\.com|uetq/i },
  { name: "Pinterest Tag", re: /pintrk\(|s\.pinimg\.com\/ct/i },
];

const ANALYTICS_FINGERPRINTS: { name: string; re: RegExp }[] = [
  { name: "Google Analytics", re: /gtag\('config',\s*'G-|UA-\d{4,}-\d+|google-analytics\.com\/analytics\.js|gtag\/js\?id=G-/i },
  { name: "Google Tag Manager", re: /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{4,}/i },
];

function matchNames(html: string, defs: { name: string; re: RegExp }[]): string[] {
  return defs.filter((d) => d.re.test(html)).map((d) => d.name);
}

export function detectTechStack(html: string): string[] {
  return matchNames(html, TECH_FINGERPRINTS);
}

export function detectAdSignals(html: string): { adPlatforms: string[]; analytics: string[] } {
  return {
    adPlatforms: matchNames(html, AD_FINGERPRINTS),
    analytics: matchNames(html, ANALYTICS_FINGERPRINTS),
  };
}

/** Extract the mobile performance score (0-100) from a PageSpeed API response. */
export function parsePageSpeedScore(json: string): number | null {
  try {
    const data = JSON.parse(json);
    const score = data?.lighthouseResult?.categories?.performance?.score;
    if (typeof score === "number") return Math.round(score * 100);
    return null;
  } catch {
    return null;
  }
}

// --- Collector (best-effort, non-fatal fetches) ---

/**
 * Fetch the raw homepage HTML + PageSpeed and derive the signals. Any failure
 * (blocked curl, rate-limited PageSpeed) degrades gracefully to nulls/empties.
 * A PageSpeed API key (from Settings) lifts the keyless rate limit — pass it to
 * make the mobile-speed signal dependable.
 */
export async function collectSiteSignals(
  baseUrl: string,
  pageSpeedApiKey = "",
): Promise<SiteSignals> {
  const empty: SiteSignals = {
    techStack: [],
    adPlatforms: [],
    analytics: [],
    runningAds: null,
    mobilePerfScore: null,
    htmlReadable: false,
  };

  // Fetch raw HTML (curl -sL) and PageSpeed concurrently; both best-effort.
  const keyParam = pageSpeedApiKey ? `&key=${encodeURIComponent(pageSpeedApiKey)}` : "";
  const pageSpeedUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(
    baseUrl,
  )}&strategy=mobile&category=performance${keyParam}`;

  const [htmlRes, psRes] = await Promise.all([
    runCommand(buildRss(baseUrl), { timeoutMs: HTML_TIMEOUT_MS }),
    runCommand(buildRss(pageSpeedUrl), { timeoutMs: PAGESPEED_TIMEOUT_MS }),
  ]);

  const html = htmlRes.success ? htmlRes.stdout : "";
  const htmlReadable = Boolean(html && html.length > 200);
  const { adPlatforms, analytics } = htmlReadable
    ? detectAdSignals(html)
    : { adPlatforms: [], analytics: [] };

  return {
    ...empty,
    htmlReadable,
    techStack: htmlReadable ? detectTechStack(html) : [],
    adPlatforms,
    analytics,
    runningAds: htmlReadable ? adPlatforms.length > 0 : null,
    mobilePerfScore: psRes.success ? parsePageSpeedScore(psRes.stdout) : null,
  };
}
