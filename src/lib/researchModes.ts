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
import type { PromptType } from "./sourcePack";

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
  { id: "lead_list", label: "Lead List / Prospecting" },
  { id: "ad_creative_hook_mining", label: "Ad Creative / Hook Mining" },
  { id: "social_ad_teardown", label: "Competitor Ad & Creative Teardown" },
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
  { id: "social", label: "Organic / Social Media" },
  { id: "content", label: "Content Marketing" },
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

/**
 * The prompt / source-pack type that best fits a research mode. Used by "Copy best
 * prompt" and the Easy Mode presets so the user doesn't have to choose.
 */
export function recommendedPrompt(mode: string): PromptType {
  switch (mode) {
    case "cold_email_personalization":
      return "cold-email";
    case "ad_creative_hook_mining":
    case "social_ad_teardown":
      return "creative-hooks";
    case "competitor_deep_dive":
    case "client_meeting_prep":
    case "lead_list":
      return "strategy";
    default:
      return "master";
  }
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

export const LINKEDIN_PRESETS: Preset[] = [
  { label: "Founders / owners", template: "<topic> founder owner <market>" },
  { label: "Marketing leaders", template: "<topic> head of marketing <market>" },
  { label: "Decision-makers", template: "<topic> director <market>" },
  { label: "Agency owners", template: "<topic> agency owner <market>" },
  { label: "Ops / growth", template: "<topic> head of growth <market>" },
];

export const INSTAGRAM_PRESETS: Preset[] = [
  { label: "Niche + market", template: "<topic> <market>" },
  { label: "Best-of", template: "best <topic> <market>" },
  { label: "Hashtag", template: "#<topic>" },
  { label: "Local business", template: "<topic> near me" },
];

export const FACEBOOK_PRESETS: Preset[] = [
  { label: "Niche + market", template: "<topic> <market>" },
  { label: "Local pages", template: "<topic> <market>" },
  { label: "Groups", template: "<topic> group" },
];

export const YOUTUBE_SEARCH_PRESETS: Preset[] = [
  { label: "Tutorial", template: "<topic> tutorial" },
  { label: "Strategy", template: "<topic> strategy" },
  { label: "Case study", template: "<topic> case study" },
  { label: "Interview", template: "<topic> founder interview" },
  { label: "Ad breakdown", template: "<topic> ad breakdown" },
];

export const HACKERNEWS_PRESETS: Preset[] = [
  { label: "General", template: "<topic>" },
  { label: "Alternatives", template: "<topic> alternative" },
  { label: "Show HN launches", template: "<topic> show hn" },
  { label: "Is it worth it?", template: "<topic> worth it" },
  { label: "Self-hosted / open source", template: "<topic> open source" },
];

export const NEWS_PRESETS: Preset[] = [
  { label: "General", template: "<topic>" },
  { label: "Funding", template: "<topic> funding" },
  { label: "Launch", template: "<topic> launch <market>" },
  { label: "Acquisition", template: "<topic> acquisition" },
  { label: "Market trends", template: "<topic> market <market>" },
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
    title: "Reddit",
    purpose:
      "Best for real customer complaints, pain points, objections, honest reviews, niche problems, and buyer language. Search, read full threads (post + comments), and browse specific subreddits.",
    whatToEnter:
      "Search queries (one per line). Optionally post URLs to read in full, and subreddits to browse.",
    examples: ["<topic> problems", "<topic> complaints", "<topic> worth it"],
  },
  twitter: {
    title: "Twitter/X",
    purpose:
      "Best for current operator opinions, expert takes, market shifts, tactical ad advice, founder complaints, and fast-moving trends. Search, read specific handles' tweets, or read a whole thread.",
    whatToEnter:
      "Search queries (one per line). Optionally handles to read, and thread URLs to expand.",
    examples: ["<topic> Google Ads mistakes", "<topic> creative fatigue", "<topic> ROAS"],
  },
  instagram: {
    title: "Instagram",
    purpose:
      "Best for local-business discovery and creative/ad inspiration — find accounts & hashtags, and mine a specific account's recent posts. Runs through your logged-in session in Chrome.",
    whatToEnter: "Search queries (one per line) and/or usernames to pull recent posts from.",
    examples: ["<topic> <market>", "best <topic> <market>", "competitor_handle"],
  },
  facebook: {
    title: "Facebook",
    purpose:
      "Best for discovering local businesses, pages, and groups in the niche. Runs through your logged-in session in Chrome.",
    whatToEnter: "Search queries (one per line).",
    examples: ["<topic> <market>", "<topic> group"],
  },
  rss: {
    title: "RSS / Feeds",
    purpose:
      "Best for monitoring specific sources over time — competitor blogs, brand-mention feeds, industry news. Reads any RSS/Atom feed (no key).",
    whatToEnter: "One feed URL per line.",
    examples: ["https://competitor.com/blog/rss.xml", "https://news.google.com/rss/search?q=<topic>"],
  },
  linkedin: {
    title: "LinkedIn",
    purpose:
      "Best for finding decision-makers / ICP profiles (people search) and mining a competitor or operator's posts + engagement for positioning and hooks. Runs through your logged-in LinkedIn session in Chrome.",
    whatToEnter:
      "People-search keywords (one per line) and/or profile URLs to pull posts from (one /in/<handle>/ URL per line).",
    examples: ["<topic> founder <market>", "https://www.linkedin.com/in/some-handle/"],
  },
  hackernews: {
    title: "Hacker News",
    purpose:
      "Best for technical and founder discussion, Show HN launches, tooling debates, and candid engineering opinions (via the public Algolia API — no key).",
    whatToEnter: "One search query per line.",
    examples: ["<topic>", "<topic> alternative", "<topic> show hn"],
  },
  news: {
    title: "News (Google News)",
    purpose:
      "Best for recent press, product announcements, funding rounds, and market-moving headlines (via the Google News RSS feed — no key).",
    whatToEnter: "One search query per line.",
    examples: ["<topic>", "<topic> funding", "<topic> launch <market>"],
  },
  youtube: {
    title: "YouTube",
    purpose:
      "Best for extracting long-form tutorials, founder interviews, webinars, strategy videos, and competitor education content. Search to discover videos, then transcribe specific URLs.",
    whatToEnter:
      "Search queries to discover videos, and/or paste video URLs to extract transcripts.",
    examples: ["<topic> tutorial", "https://www.youtube.com/watch?v=VIDEO_ID"],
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
  linkedinPeople?: string[];
  instagramSearch?: string[];
  facebookSearch?: string[];
  youtubeSearch?: string[];
  hackerNews?: string[];
  news?: string[];
  githubRepo: string[];
  githubCode: string[];
  webpageHint?: string;
  youtubeHint?: string;
  linkedinPostsHint?: string;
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
    news: ["<topic> <market>", "<topic> market trends"],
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
    linkedinPostsHint:
      "Paste the client's and key competitors' LinkedIn /in/<handle>/ profile URLs to review their recent posts.",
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
    hackerNews: ["<topic> alternative", "<topic>"],
    news: ["<topic> <market>", "<topic> funding"],
    githubRepo: [],
    githubCode: [],
    webpageHint: "Paste competitor website, pricing, and landing page URLs — one per line.",
    linkedinPostsHint:
      "Paste competitor founders'/brands' LinkedIn /in/<handle>/ profile URLs to mine their posts and positioning.",
  },
  cold_email_personalization: {
    channels: ["exa", "reddit", "twitter", "linkedin_people", "webpage"],
    exa: ["<topic> company news", "<topic> competitors"],
    reddit: ["<topic> problems", "<topic> complaints"],
    twitter: ["<topic> pain points", "<topic> founder"],
    linkedinPeople: ["<topic> founder <market>", "<topic> owner <market>", "<topic> head of marketing <market>"],
    news: ["<topic>", "<topic> funding"],
    githubRepo: [],
    githubCode: [],
    webpageHint: "Paste the prospect's website (home, about, services, pricing) — one per line.",
    linkedinPostsHint:
      "Paste the prospect's LinkedIn /in/<handle>/ profile URL to pull their recent posts for personalization.",
  },
  lead_list: {
    channels: ["linkedin_people", "instagram_search", "facebook_search", "exa"],
    exa: ["best <topic> companies <market>", "top <topic> <market>"],
    reddit: [],
    twitter: [],
    linkedinPeople: [
      "<topic> founder <market>",
      "<topic> owner <market>",
      "<topic> head of marketing <market>",
    ],
    instagramSearch: ["<topic> <market>", "best <topic> <market>"],
    facebookSearch: ["<topic> <market>"],
    githubRepo: [],
    githubCode: [],
    webpageHint: "Paste any known prospect websites to enrich each lead.",
    linkedinPostsHint: "Paste specific prospect LinkedIn /in/<handle>/ URLs to pull their posts.",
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
  social_ad_teardown: {
    channels: ["instagram_search", "facebook_search", "youtube_search", "twitter", "exa"],
    exa: ["<topic> ads examples", "<topic> marketing campaign <market>"],
    reddit: [],
    twitter: ["<topic> ad", "<topic> creative"],
    instagramSearch: ["<topic> <market>", "best <topic> <market>"],
    facebookSearch: ["<topic> <market>"],
    youtubeSearch: ["<topic> ad breakdown", "<topic> commercial"],
    githubRepo: [],
    githubCode: [],
    youtubeHint: "Optionally paste specific competitor ad / UGC video URLs to transcribe.",
    linkedinPostsHint: "Paste competitor brand/founder LinkedIn profile URLs to mine their posts.",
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
    youtubeSearch: ["<topic> tutorial", "<topic> guide", "<topic> explained"],
    githubRepo: [],
    githubCode: [],
  },
  technical_github_research: {
    channels: ["github_repos", "github_code", "exa"],
    exa: ["<topic> open source tools", "<topic> API"],
    reddit: [],
    twitter: [],
    hackerNews: ["<topic>", "<topic> alternative", "<topic> open source"],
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
  linkedinPeopleQueries: string[];
  instagramSearchQueries: string[];
  facebookSearchQueries: string[];
  youtubeSearchQueries: string[];
  hackerNewsQueries: string[];
  newsQueries: string[];
  githubRepoQueries: string[];
  githubCodeQueries: string[];
  webpageHint?: string;
  youtubeHint?: string;
  linkedinPostsHint?: string;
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
  const linkedinPeople = [...(base.linkedinPeople ?? [])];
  const instagramSearch = [...(base.instagramSearch ?? [])];
  const facebookSearch = [...(base.facebookSearch ?? [])];
  const youtubeSearch = [...(base.youtubeSearch ?? [])];
  const hackerNews = [...(base.hackerNews ?? [])];
  const news = [...(base.news ?? [])];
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
  // Lead-gen also benefits from finding decision-makers on LinkedIn.
  if (has("lead_gen")) {
    linkedinPeople.push("<topic> founder owner <market>", "<topic> head of marketing <market>");
  }
  // Organic / social media management → discover accounts & creative on IG/FB.
  if (has("social")) {
    instagramSearch.push("<topic> <market>", "best <topic> <market>");
    facebookSearch.push("<topic> <market>");
    twitter.push("<topic> social media");
  }
  // Content marketing → discover videos and content angles.
  if (has("content")) {
    youtubeSearch.push("<topic> tutorial", "<topic> guide", "<topic> explained");
    exa.push("<topic> content ideas", "<topic> blog topics");
    reddit.push("<topic> questions");
  }

  const finalize = (arr: string[]) =>
    dedupe(arr.map((t) => interpolate(t, ctx.topic, ctx.market)).filter(Boolean));

  const hackerNewsQueries = finalize(hackerNews);
  const newsQueries = finalize(news);
  const linkedinPeopleQueries = finalize(linkedinPeople);
  const instagramSearchQueries = finalize(instagramSearch);
  const facebookSearchQueries = finalize(facebookSearch);
  const youtubeSearchQueries = finalize(youtubeSearch);
  // Auto-enable the channel when the mode/services supply suggestions for it.
  if (hackerNewsQueries.length) channels.add("hackernews");
  if (newsQueries.length) channels.add("news");
  if (linkedinPeopleQueries.length) channels.add("linkedin_people");
  if (instagramSearchQueries.length) channels.add("instagram_search");
  if (facebookSearchQueries.length) channels.add("facebook_search");
  if (youtubeSearchQueries.length) channels.add("youtube_search");

  return {
    channels: [...channels],
    exaQueries: finalize(exa),
    redditQueries: finalize(reddit),
    twitterQueries: finalize(twitter),
    linkedinPeopleQueries,
    instagramSearchQueries,
    facebookSearchQueries,
    youtubeSearchQueries,
    hackerNewsQueries,
    newsQueries,
    githubRepoQueries: finalize(githubRepo),
    githubCodeQueries: finalize(githubCode),
    webpageHint: base.webpageHint,
    youtubeHint: base.youtubeHint,
    linkedinPostsHint: base.linkedinPostsHint,
  };
}
