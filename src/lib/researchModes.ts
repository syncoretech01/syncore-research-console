/**
 * Research mode system — pure, dependency-free template logic.
 *
 * This module is imported by BOTH the client form and the server (for labels in
 * the analysis prompts). It must stay free of Node-only imports. The `Channel`
 * import is type-only, so it is erased at compile time and never pulls the
 * Node-dependent `researchCommands` module into the client bundle.
 *
 * The "Generate Suggested Channel Inputs" feature uses ONLY the local templates
 * below — no AI API is ever called.
 */
import type { Channel } from "./researchCommands";

export interface Option {
  id: string;
  label: string;
}

/** The nine research modes. */
export const RESEARCH_MODES: Option[] = [
  { id: "niche_validation", label: "Niche Validation" },
  { id: "client_meeting_prep", label: "Client Meeting Prep" },
  { id: "competitor_deep_dive", label: "Competitor Deep Dive" },
  { id: "cold_email_personalization", label: "Cold Email Personalization" },
  { id: "ad_creative_hook_mining", label: "Ad Creative / Hook Mining" },
  { id: "seo_content_research", label: "SEO / Content Research" },
  { id: "technical_github_research", label: "Technical / GitHub Research" },
  { id: "youtube_learning", label: "YouTube Learning / Transcript Review" },
  { id: "custom", label: "Custom Research" },
];

/** Syncore service focus options. */
export const SERVICE_FOCUS: Option[] = [
  { id: "google_ads", label: "Google Ads" },
  { id: "meta_ads", label: "Meta Ads" },
  { id: "creatives", label: "Creatives / Reels" },
  { id: "website", label: "Website" },
  { id: "seo", label: "SEO" },
  { id: "gbp", label: "Google Business Profile" },
  { id: "lead_gen", label: "Lead Generation" },
  { id: "crm", label: "CRM / Automation" },
];

export const WEBPAGE_PURPOSES: string[] = [
  "Client website review",
  "Competitor review",
  "Pricing / offer review",
  "Landing page review",
  "Blog / content extraction",
  "Product page review",
];

export const YOUTUBE_PURPOSES: string[] = [
  "Summarize strategy",
  "Extract framework",
  "Extract ad ideas",
  "Extract competitor positioning",
  "Extract tutorial steps",
];

export function modeLabel(id: string): string {
  return RESEARCH_MODES.find((m) => m.id === id)?.label ?? id;
}

export function serviceLabel(id: string): string {
  return SERVICE_FOCUS.find((s) => s.id === id)?.label ?? id;
}

/** Replace `<topic>` / `<market>` and tidy whitespace. */
export function interpolate(template: string, topic: string, market: string): string {
  return template
    .split("<topic>")
    .join(topic)
    .split("<market>")
    .join(market)
    .replace(/\s+/g, " ")
    .trim();
}

export interface Preset {
  label: string;
  template: string;
}

export const EXA_PRESETS: Preset[] = [
  { label: "Market overview", template: "<topic> market overview <market>" },
  { label: "Competitor research", template: "<topic> competitors <market>" },
  {
    label: "Google Ads benchmarks",
    template: "<topic> Google Ads benchmarks CPC ROAS conversion rate",
  },
  { label: "Niche saturation", template: "<topic> market saturation <market>" },
  { label: "High-intent buyer keywords", template: "<topic> buying intent keywords" },
  { label: "Industry pain points", template: "<topic> industry pain points" },
];

export const REDDIT_PRESETS: Preset[] = [
  { label: "Problems", template: "<topic> problems" },
  { label: "Complaints", template: "<topic> complaints" },
  { label: "Recommendations", template: "<topic> recommendations" },
  { label: "Is it worth it?", template: "<topic> worth it" },
  { label: "Agency complaints", template: "<topic> marketing agency" },
  { label: "Google Ads not profitable", template: "<topic> Google Ads not profitable" },
  { label: "Competitor reviews", template: "<topic> reviews" },
];

export const TWITTER_PRESETS: Preset[] = [
  { label: "Expert takes", template: "<topic> expert take" },
  { label: "Google Ads mistakes", template: "<topic> Google Ads mistakes" },
  { label: "PMax problems", template: "<topic> Performance Max problems" },
  { label: "Shopify / ecommerce problems", template: "<topic> Shopify ecommerce problems" },
  { label: "Creative fatigue", template: "<topic> creative fatigue" },
  { label: "Tracking / attribution problems", template: "<topic> attribution" },
  { label: "Competitor mentions", template: "<topic> agency" },
];

export const GITHUB_PRESETS: Preset[] = [
  { label: "Open-source alternatives", template: "<topic> open source" },
  { label: "Lead enrichment tools", template: "lead enrichment" },
  { label: "CRM tools", template: "crm" },
  { label: "Automation workflows", template: "automation workflow" },
  { label: "MCP tools", template: "mcp server" },
  { label: "n8n workflows", template: "n8n" },
  { label: "Similar SaaS repos", template: "<topic> saas" },
];

export interface ChannelGuide {
  title: string;
  purpose: string;
  whatToEnter: string;
  examples: string[];
}

/** Guidance copy shown on each channel card. Keyed by UI card id. */
export const CHANNEL_GUIDE: Record<string, ChannelGuide> = {
  exa: {
    title: "Exa Web Search",
    purpose:
      "Best for broad web research, benchmarks, competitors, market pages, articles, statistics, and current public information.",
    whatToEnter: "One search query per line. Use presets to add proven angles.",
    examples: [
      "<topic> market trends <market>",
      "<topic> Google Ads benchmarks CPC ROAS conversion rate",
      "best <topic> companies <market>",
    ],
  },
  reddit: {
    title: "Reddit Search",
    purpose:
      "Best for real customer complaints, pain points, objections, honest reviews, niche problems, and buyer language.",
    whatToEnter: "One search query per line. Subreddit is saved as a note only.",
    examples: ["<topic> problems", "<topic> complaints", "<topic> worth it"],
  },
  twitter: {
    title: "Twitter/X Search",
    purpose:
      "Best for current operator opinions, expert takes, market shifts, tactical ad advice, founder complaints, and fast-moving trends.",
    whatToEnter: "One search query per line. Handles are saved as a note only.",
    examples: ["<topic> Google Ads mistakes", "<topic> creative fatigue", "<topic> ROAS"],
  },
  youtube: {
    title: "YouTube Transcript",
    purpose:
      "Best for extracting long-form tutorials, founder interviews, webinars, strategy videos, and competitor education content.",
    whatToEnter:
      "Search YouTube manually, paste URLs here, and the app will extract transcripts.",
    examples: ["https://www.youtube.com/watch?v=VIDEO_ID"],
  },
  github: {
    title: "GitHub Research",
    purpose:
      "Best for open-source tools, repo discovery, code examples, issues, technical architecture, and product research.",
    whatToEnter:
      "Repo search queries and code search queries (one per line). Optionally a specific owner/repo.",
    examples: ["<topic> open source", "lead enrichment", "crm automation"],
  },
  webpage: {
    title: "Webpage Reader",
    purpose:
      "Best for reading exact pages: client websites, competitor websites, pricing pages, service pages, landing pages, blogs, and product pages.",
    whatToEnter: "One URL per line. Optionally one label per line to name the saved files.",
    examples: ["https://example.com", "https://competitor.com/pricing"],
  },
};

interface ModeTemplate {
  channels: Channel[];
  exa: string[];
  reddit: string[];
  twitter: string[];
  githubRepo: string[];
  githubCode: string[];
  webpageHint?: string;
  youtubeHint?: string;
}

const MODE_TEMPLATES: Record<string, ModeTemplate> = {
  niche_validation: {
    channels: ["exa", "reddit", "twitter"],
    exa: [
      "<topic> market trends <market>",
      "<topic> Google Ads benchmarks",
      "<topic> competitors <market>",
      "<topic> industry pain points",
    ],
    reddit: ["<topic> problems", "<topic> complaints", "<topic> recommendations", "<topic> worth it"],
    twitter: ["<topic> Google Ads mistakes", "<topic> growth", "<topic> ROAS"],
    githubRepo: [],
    githubCode: [],
  },
  client_meeting_prep: {
    channels: ["exa", "reddit", "twitter", "webpage"],
    exa: ["<topic> competitors <market>", "<topic> marketing strategy", "<topic> customer reviews"],
    reddit: ["<topic> problems", "<topic> complaints"],
    twitter: ["<topic> marketing", "<topic> ads"],
    githubRepo: [],
    githubCode: [],
    webpageHint: "Paste the client and competitor URLs (home, services, pricing) — one per line.",
  },
  competitor_deep_dive: {
    channels: ["exa", "reddit", "twitter", "webpage"],
    exa: [
      "best <topic> companies <market>",
      "<topic> competitors <market>",
      "<topic> pricing",
      "<topic> reviews",
    ],
    reddit: ["<topic> reviews", "<topic> alternatives", "<topic> complaints"],
    twitter: ["<topic> agency", "<topic> not profitable"],
    githubRepo: [],
    githubCode: [],
    webpageHint: "Paste competitor website, pricing, and landing page URLs — one per line.",
  },
  cold_email_personalization: {
    channels: ["exa", "reddit", "twitter", "webpage"],
    exa: ["<topic> company news", "<topic> competitors"],
    reddit: ["<topic> problems", "<topic> complaints"],
    twitter: ["<topic> pain points", "<topic> founder"],
    githubRepo: [],
    githubCode: [],
    webpageHint: "Paste the prospect's website (home, about, services, pricing) — one per line.",
  },
  ad_creative_hook_mining: {
    channels: ["exa", "reddit", "twitter"],
    exa: ["<topic> industry pain points", "<topic> buying intent keywords"],
    reddit: ["<topic> problems", "<topic> complaints", "<topic> worth it"],
    twitter: ["<topic> creative fatigue", "<topic> Google Ads mistakes", "<topic> ROAS"],
    githubRepo: [],
    githubCode: [],
    youtubeHint: "Optionally paste competitor ad breakdowns or UGC examples to mine hooks.",
  },
  seo_content_research: {
    channels: ["exa", "reddit"],
    exa: [
      "<topic> buying intent keywords",
      "<topic> market trends <market>",
      "best <topic> companies <market>",
      "<topic> content ideas",
    ],
    reddit: ["<topic> problems", "<topic> recommendations"],
    twitter: ["<topic> growth"],
    githubRepo: [],
    githubCode: [],
  },
  technical_github_research: {
    channels: ["github_repos", "github_code", "exa"],
    exa: ["<topic> open source tools", "<topic> API"],
    reddit: [],
    twitter: [],
    githubRepo: ["<topic> open source", "<topic> automation", "<topic> CRM", "<topic> lead enrichment"],
    githubCode: ["<topic>", "lead enrichment", "crm automation"],
  },
  youtube_learning: {
    channels: ["youtube"],
    exa: ["<topic> strategy guide"],
    reddit: [],
    twitter: [],
    githubRepo: [],
    githubCode: [],
    youtubeHint:
      "Search YouTube manually, then paste tutorial, interview, or webinar URLs — one per line.",
  },
  custom: {
    channels: [],
    exa: [
      "<topic> market trends <market>",
      "<topic> competitors <market>",
      "<topic> buying intent keywords",
    ],
    reddit: ["<topic> problems", "<topic> complaints", "<topic> reviews"],
    twitter: ["<topic> mistakes", "<topic> growth"],
    githubRepo: ["<topic> open source"],
    githubCode: ["<topic>"],
  },
};

export interface GenContext {
  topic: string;
  market: string;
  icp: string;
  services: string[];
  exclusions: string;
}

export interface GenResult {
  channels: Channel[];
  exaQueries: string[];
  redditQueries: string[];
  twitterQueries: string[];
  githubRepoQueries: string[];
  githubCodeQueries: string[];
  webpageHint?: string;
  youtubeHint?: string;
}

function dedupe(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (item && !seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

/**
 * Build suggested per-channel inputs from the selected mode, base topic,
 * market, ICP, service focus, and exclusions. Pure local logic only.
 */
export function generateChannelInputs(mode: string, ctx: GenContext): GenResult {
  const base = MODE_TEMPLATES[mode] ?? MODE_TEMPLATES.custom;
  const channels = new Set<Channel>(base.channels);
  const exa = [...base.exa];
  const reddit = [...base.reddit];
  const twitter = [...base.twitter];
  const githubRepo = [...base.githubRepo];
  const githubCode = [...base.githubCode];

  const has = (id: string) => ctx.services.includes(id);

  if (has("google_ads")) {
    exa.push("<topic> Google Ads benchmarks CPC ROAS conversion rate");
    twitter.push("<topic> Performance Max problems");
  }
  if (has("meta_ads")) {
    exa.push("<topic> Meta Ads benchmarks");
    twitter.push("<topic> Meta Ads creative fatigue");
  }
  if (has("creatives")) {
    twitter.push("<topic> creative fatigue");
    reddit.push("<topic> ads");
  }
  if (has("website")) {
    exa.push("<topic> website conversion rate optimization");
  }
  if (has("seo")) {
    exa.push("<topic> SEO keywords <market>");
  }
  if (has("gbp")) {
    exa.push("<topic> Google Business Profile <market>");
    reddit.push("<topic> local SEO");
  }
  // GitHub queries are only populated when the focus is CRM/Automation or
  // Lead Generation — and those services switch the GitHub channels on.
  if (has("lead_gen") || has("crm")) {
    githubRepo.push("<topic> automation", "lead enrichment", "crm");
    githubCode.push("crm automation", "lead enrichment");
    channels.add("github_repos");
    channels.add("github_code");
  }

  const finalize = (arr: string[]) =>
    dedupe(arr.map((t) => interpolate(t, ctx.topic, ctx.market)).filter(Boolean));

  return {
    channels: [...channels],
    exaQueries: finalize(exa),
    redditQueries: finalize(reddit),
    twitterQueries: finalize(twitter),
    githubRepoQueries: finalize(githubRepo),
    githubCodeQueries: finalize(githubCode),
    webpageHint: base.webpageHint,
    youtubeHint: base.youtubeHint,
  };
}
