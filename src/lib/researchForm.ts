/**
 * Shared research-form storage key + a mapper from a saved project's
 * `metadata.json` back into the New Research form (used by "Run again").
 * Pure / client-safe.
 */
import { WEBPAGE_PURPOSES, YOUTUBE_PURPOSES } from "./researchModes";

export const FORM_KEY = "syncore.research.form.v1";

/** Convert a project's metadata into the localStorage form blob the New Research page restores. */
export function metadataToForm(m: Record<string, unknown>): Record<string, unknown> {
  const str = (k: string) => (typeof m[k] === "string" ? (m[k] as string) : "");
  const arr = (k: string) =>
    Array.isArray(m[k]) ? (m[k] as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const lines = (k: string) => arr(k).join("\n");

  const channels = arr("channels");
  const serviceFocus: Record<string, boolean> = {};
  for (const s of arr("serviceFocus")) serviceFocus[s] = true;

  return {
    projectName: str("projectName"),
    researchMode: str("researchMode") || "custom",
    baseTopic: str("baseTopic") || str("topic") || str("query"),
    market: str("market"),
    icp: str("icp"),
    exclusions: str("exclusions"),
    notes: str("notes"),
    recency: str("recency") || "any",
    limit: m.limit != null ? String(m.limit) : "8",
    serviceFocus,
    selected: {
      exa: channels.includes("exa"),
      reddit:
        channels.includes("reddit") ||
        channels.includes("reddit_read") ||
        channels.includes("reddit_subreddit"),
      twitter:
        channels.includes("twitter") ||
        channels.includes("twitter_user") ||
        channels.includes("twitter_thread"),
      linkedin: channels.includes("linkedin_people") || channels.includes("linkedin_posts"),
      instagram: channels.includes("instagram_search") || channels.includes("instagram_user"),
      facebook: channels.includes("facebook_search"),
      hackernews: channels.includes("hackernews"),
      news: channels.includes("news"),
      rss: channels.includes("rss"),
      youtube: channels.includes("youtube") || channels.includes("youtube_search"),
      github: channels.includes("github_repos") || channels.includes("github_code"),
      webpage: channels.includes("webpage"),
    },
    exaQueriesText: lines("exaQueries"),
    exaFetchUrlsText: lines("exaFetchUrls"),
    redditQueriesText: lines("redditQueries"),
    redditSubreddit: str("redditSubreddit"),
    redditPostUrlsText: lines("redditPostUrls"),
    redditSubredditsText: lines("redditSubreddits"),
    twitterQueriesText: lines("twitterQueries"),
    twitterAccountsText: lines("twitterAccounts"),
    twitterThreadUrlsText: lines("twitterThreadUrls"),
    instagramSearchQueriesText: lines("instagramSearchQueries"),
    instagramUsernamesText: lines("instagramUsernames"),
    facebookSearchQueriesText: lines("facebookSearchQueries"),
    rssUrlsText: lines("rssUrls"),
    youtubeSearchQueriesText: lines("youtubeSearchQueries"),
    linkedinPeopleQueriesText: lines("linkedinPeopleQueries"),
    linkedinPostUrlsText: lines("linkedinPostUrls"),
    hackerNewsQueriesText: lines("hackerNewsQueries"),
    newsQueriesText: lines("newsQueries"),
    githubRepoQueriesText: lines("githubRepoQueries"),
    githubCodeQueriesText: lines("githubCodeQueries"),
    githubRepo: str("githubRepo"),
    githubIssueKeyword: str("githubIssueKeyword"),
    webpageUrlsText: lines("webpageUrls"),
    webpagePurpose: str("webpagePurpose") || WEBPAGE_PURPOSES[0],
    webpageLabelsText: lines("webpageLabels"),
    youtubeUrlsText: lines("youtubeUrls"),
    youtubeLanguage: str("youtubeLanguage") || "en-orig,en",
    youtubePurpose: str("youtubePurpose") || YOUTUBE_PURPOSES[0],
    youtubeNotes: str("youtubeNotes"),
  };
}
