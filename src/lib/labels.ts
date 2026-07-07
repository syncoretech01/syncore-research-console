/**
 * Single source of truth for human-readable labels and UI option lists.
 *
 * Pure and client-safe: the only runtime import is `researchModes` (also pure).
 * Type-only imports of `Channel`/`PromptType`/`OutputType`/`ReportStyle` are
 * erased at build time, so importing this module into a client component never
 * pulls in the Node-dependent server libs.
 */
import type { Channel } from "./researchCommands";
import type { PromptType } from "./sourcePack";
import type { OutputType } from "./analysisOutputs";
import type { ReportStyle } from "./reportLibrary";
import { modeLabel, serviceLabel } from "./researchModes";

export { modeLabel, serviceLabel };
export type { PromptType, OutputType, ReportStyle };

/** Channel id → label. Re-exported by researchCommands for server use. */
export const CHANNEL_LABELS: Record<Channel, string> = {
  exa: "Exa Web Search",
  reddit: "Reddit Search",
  reddit_read: "Reddit Thread Read",
  reddit_subreddit: "Reddit Subreddit",
  twitter: "Twitter/X Search",
  twitter_user: "Twitter/X User Tweets",
  twitter_thread: "Twitter/X Thread",
  linkedin_people: "LinkedIn People Search",
  linkedin_posts: "LinkedIn Posts",
  instagram_search: "Instagram Search",
  instagram_user: "Instagram User Posts",
  facebook_search: "Facebook Search",
  hackernews: "Hacker News",
  news: "News (Google News)",
  rss: "RSS Feed",
  github_repos: "GitHub Repo Search",
  github_code: "GitHub Code Search",
  webpage: "Webpage Reader",
  youtube: "YouTube Transcript",
  youtube_search: "YouTube Search",
};

/** Label for any channel id (falls back to the id itself). */
export function channelLabel(id: string): string {
  return (CHANNEL_LABELS as Record<string, string>)[id] ?? id;
}

/**
 * Plain-language channel labels for "Easy Mode" — describe the *job* each source
 * does, not the tool behind it. The technical name stays available via
 * `CHANNEL_LABELS` (shown as a secondary hint).
 */
export const CHANNEL_PLAIN: Record<Channel, string> = {
  exa: "Web research",
  reddit: "Customer complaints",
  reddit_read: "Reddit thread + comments",
  reddit_subreddit: "Subreddit deep-dive",
  twitter: "Operator opinions",
  twitter_user: "Specific X accounts",
  twitter_thread: "Read an X thread",
  linkedin_people: "Decision-makers (LinkedIn)",
  linkedin_posts: "LinkedIn posts & content",
  instagram_search: "Instagram discovery",
  instagram_user: "Instagram accounts",
  facebook_search: "Facebook discovery",
  hackernews: "Founder & technical discussion",
  news: "Recent market & news",
  rss: "Monitor feeds (RSS)",
  github_repos: "Technical / open-source",
  github_code: "Technical / open-source",
  webpage: "Read exact websites",
  youtube: "Learn from videos",
  youtube_search: "Find videos",
};

/** Plain-language label for any channel id (falls back to `channelLabel`). */
export function channelPlain(id: string): string {
  return (CHANNEL_PLAIN as Record<string, string>)[id] ?? channelLabel(id);
}

/**
 * The CLI tool each channel depends on (the health-check key). Lets the UI warn,
 * before a run, that a channel can't work yet. Keyed by the health/tools names.
 */
export const CHANNEL_TOOL: Record<Channel, string> = {
  exa: "mcporter",
  reddit: "opencli",
  reddit_read: "opencli",
  reddit_subreddit: "opencli",
  twitter: "opencli",
  twitter_user: "opencli",
  twitter_thread: "opencli",
  linkedin_people: "opencli",
  linkedin_posts: "opencli",
  instagram_search: "opencli",
  instagram_user: "opencli",
  facebook_search: "opencli",
  hackernews: "curl.exe",
  news: "curl.exe",
  rss: "curl.exe",
  github_repos: "gh",
  github_code: "gh",
  webpage: "curl.exe",
  youtube: "yt-dlp",
  youtube_search: "opencli",
};

export const PROMPT_TYPE_OPTIONS: { id: PromptType; label: string }[] = [
  { id: "strategy", label: "Strategy Analysis" },
  { id: "cold-email", label: "Cold Email" },
  { id: "creative-hooks", label: "Creative Hooks" },
  { id: "master", label: "Master Analysis" },
];

export const OUTPUT_TYPE_OPTIONS: { id: OutputType; label: string }[] = [
  { id: "strategy", label: "Strategy" },
  { id: "cold-email", label: "Cold Email" },
  { id: "creative-hooks", label: "Creative Hooks" },
  { id: "master", label: "Master" },
  { id: "custom", label: "Custom" },
];

export const REPORT_STYLE_OPTIONS: { id: ReportStyle; label: string }[] = [
  { id: "internal", label: "Internal" },
  { id: "client", label: "Client" },
];
