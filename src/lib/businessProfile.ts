/**
 * Structured business profile extraction (Read → Match → Write pipeline, step 2).
 *
 * Turns the crawled/cleaned pages of a prospect's website into a small,
 * structured profile the rest of the pipeline reasons over: what industry they
 * are in, whether they're a local business, whether they sell online, what they
 * offer, where they are. Deterministic + pure (no network, no LLM) so it is fast,
 * reliable, and testable. The service matcher (step 3) and the email writer
 * (step 4) both consume this instead of raw scraped text.
 */

export interface BusinessProfile {
  business: string;
  host: string;
  /** Human label, e.g. "Logistics & Transportation" ("" if undetected). */
  industry: string;
  /** Machine key, e.g. "logistics" ("" if undetected). */
  industryKey: string;
  /** Serves a local area (address / service-area / local phrasing). */
  isLocal: boolean;
  /** Sells products online (cart / checkout / store platform). */
  hasOnlineStore: boolean;
  hasBlog: boolean;
  /** Has a booking / quote / estimate / appointment path. */
  hasBookingOrQuote: boolean;
  /** Key offerings extracted from the site (best-effort, capped). */
  services: string[];
  /** "City, ST" when found, else "". */
  location: string;
  /** Notable headings for personalization (capped). */
  keyPhrases: string[];
  pageCount: number;
  /** One-line deterministic summary of the business. */
  summary: string;
}

export interface ProfilePage {
  url: string;
  content: string;
}

interface IndustryDef {
  key: string;
  label: string;
  re: RegExp;
}

// Ordered specific→general. Scored by number of keyword hits; highest wins.
const INDUSTRIES: IndustryDef[] = [
  { key: "logistics", label: "Logistics & Transportation", re: /\b(dispatch(?:ing|er)?|freight|trucking|logistics|carrier|brokerage|broker|shipping|hauling|3pl|owner[- ]operator|load board|reefer|flatbed|drayage|intermodal)\b/gi },
  { key: "construction", label: "Construction & Home Services", re: /\b(contractor|roofing|roofer|paving|asphalt|concrete|excavation|excavating|hvac|plumbing|plumber|electrician|electrical|remodel(?:ing)?|renovation|landscap(?:e|ing)|fencing|masonry|drywall|junk removal|demolition)\b/gi },
  { key: "automotive", label: "Automotive", re: /\b(auto repair|auto shop|mechanic|dealership|collision|body shop|tire shop|oil change|car detailing|vehicle service|transmission)\b/gi },
  { key: "healthcare", label: "Healthcare & Clinics", re: /\b(clinic|dental|dentist|orthodont|medical|physician|patient|chiropract|physical therapy|wellness center|healthcare|veterinar|dermatolog|optometr)\b/gi },
  { key: "ecommerce", label: "E-commerce & Retail", re: /\b(add to cart|shopping cart|checkout|free shipping|shop now|online store|buy now|our products|add-to-cart|browse products)\b/gi },
  { key: "realestate", label: "Real Estate", re: /\b(real estate|realtor|property management|properties for|listings|for sale|mls|mortgage|home buyers|brokerage of record)\b/gi },
  { key: "food", label: "Restaurant & Food", re: /\b(restaurant|our menu|catering|reservation|fine dining|cuisine|cafe|bakery|coffee shop|food truck)\b/gi },
  { key: "fitness", label: "Fitness & Wellness", re: /\b(gym|fitness|personal train(?:er|ing)|workout|yoga studio|pilates|crossfit|bootcamp)\b/gi },
  { key: "sports", label: "Sports & Recreation", re: /\b(sports field|synthetic turf|artificial turf|athletic field|stadium|sports complex|playground|batting cage)\b/gi },
  { key: "professional", label: "Professional Services", re: /\b(law firm|attorney|lawyer|accounting|accountant|\bcpa\b|consulting|consultant|insurance agency|financial advisor|advisory|bookkeeping|tax prepar)\b/gi },
  { key: "beauty", label: "Beauty & Personal Care", re: /\b(hair salon|nail salon|\bspa\b|barber|massage|aesthetics|skincare|med spa|lash)\b/gi },
  { key: "saas", label: "Technology & SaaS", re: /\b(saas|our software|our platform|\bapi\b|dashboard|web app|cloud platform|integration|free trial|sign up free)\b/gi },
];

function detectIndustry(text: string): { key: string; label: string } {
  let best = { key: "", label: "", score: 0 };
  for (const ind of INDUSTRIES) {
    const hits = (text.match(ind.re) || []).length;
    if (hits > best.score) best = { key: ind.key, label: ind.label, score: hits };
  }
  return { key: best.key, label: best.label };
}

const ADDRESS_RE = /\b\d{1,6}\s+[A-Za-z0-9.\s]{2,40}\b(street|st\.?|avenue|ave\.?|road|rd\.?|boulevard|blvd\.?|drive|dr\.?|lane|ln\.?|way|court|ct\.?|suite|ste\.?|highway|hwy)\b/i;
const CITY_STATE_RE = /\b([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?),\s*([A-Z]{2})\b(?:\s+\d{5})?/;
const LOCAL_PHRASE_RE = /\b(service area|serving\s+[A-Z]|locally owned|family owned|near you|we come to you|proudly serving|areas we serve|licensed and insured|free estimate)\b/i;
const STORE_RE = /\b(add to cart|shopping cart|\bcheckout\b|add-to-cart|buy now|shop now|free shipping|my cart|shopify|woocommerce|our shop)\b/i;
const STORE_URL_RE = /\/(shop|store|products?|cart|checkout|collections)(\/|$|\?)/i;
const BLOG_RE = /\b(our blog|latest (news|articles)|recent posts|read more|read the article)\b/i;
const BLOG_URL_RE = /\/(blog|news|articles|insights)(\/|$|\?)/i;
const BOOKING_RE = /\b(book (now|online|an appointment|a call)|schedule (a|an|your)|request a (quote|demo|callback)|get a (quote|free quote)|free (estimate|consultation)|make an appointment|get started today|request service)\b/i;

/** Pull list/heading items under a "services / what we do" heading. */
function extractServices(content: string): string[] {
  const lines = content.split(/\r?\n/);
  const isHeading = (l: string) => /^#{1,6}\s+/.test(l) || /^\s*\*\*.+\*\*\s*$/.test(l);
  const headingText = (l: string) => l.replace(/^#{1,6}\s+/, "").replace(/^\s*\*\*(.+)\*\*\s*$/, "$1").trim();
  const servicesRe = /(our\s+)?(services|solutions|what we (do|offer)|capabilities|offerings|specialties)/i;
  const out: string[] = [];
  let capturing = false;
  for (const line of lines) {
    if (isHeading(line)) {
      if (capturing) break; // next section
      if (servicesRe.test(headingText(line))) capturing = true;
      continue;
    }
    if (!capturing) continue;
    const bullet = line.match(/^\s*(?:[-*•·]|\d+[.)])\s+(.{3,80}?)\s*$/);
    if (bullet) {
      const t = bullet[1].replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
      if (t && !out.includes(t)) out.push(t);
      if (out.length >= 8) break;
    }
  }
  return out;
}

/** Collect notable content headings for personalization. */
function extractKeyPhrases(content: string, cap = 6): string[] {
  const out: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^#{1,4}\s+(.{4,70}?)\s*$/);
    if (!m) continue;
    const t = m[1].replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
    // Skip our own consolidated-file section headers like "/about (https://…)".
    if (/^\/\S*\s+\(https?:/i.test(t) || /^https?:/i.test(t)) continue;
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= cap) break;
  }
  return out;
}

/**
 * Build a structured profile from the crawled pages. Pure — safe to unit test.
 */
export function extractBusinessProfile(
  business: string,
  host: string,
  pages: ProfilePage[],
): BusinessProfile {
  const content = pages.map((p) => p.content).join("\n");
  const urls = pages.map((p) => p.url).join(" ");

  const { key: industryKey, label: industry } = detectIndustry(content);
  const isLocal =
    ADDRESS_RE.test(content) || LOCAL_PHRASE_RE.test(content) || CITY_STATE_RE.test(content);
  const hasOnlineStore = STORE_RE.test(content) || STORE_URL_RE.test(urls);
  const hasBlog = BLOG_RE.test(content) || BLOG_URL_RE.test(urls);
  const hasBookingOrQuote = BOOKING_RE.test(content);
  const services = extractServices(content);
  const cityState = content.match(CITY_STATE_RE);
  const location = cityState ? `${cityState[1]}, ${cityState[2]}` : "";
  const keyPhrases = extractKeyPhrases(content);

  const parts: string[] = [`${business} is`];
  parts.push(industry ? `a ${industry.toLowerCase()} business` : "a business");
  if (location) parts.push(`based in ${location}`);
  const summaryBase = parts.join(" ");
  const summary = services.length
    ? `${summaryBase}, offering ${services.slice(0, 3).join(", ")}.`
    : `${summaryBase}.`;

  return {
    business,
    host,
    industry,
    industryKey,
    isLocal,
    hasOnlineStore,
    hasBlog,
    hasBookingOrQuote,
    services,
    location,
    keyPhrases,
    pageCount: pages.length,
    summary,
  };
}
