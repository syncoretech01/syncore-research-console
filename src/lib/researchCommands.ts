/**
 * Whitelisted command builders.
 *
 * This is the ONLY place that decides which executables run and how their
 * arguments are shaped. The frontend can only pick a channel id and supply
 * values (query, urls, repo) — it can never choose the command itself. Every
 * builder returns a structured {@link CommandSpec} for {@link runCommand}.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import type { CommandSpec } from "./commandRunner";
import { getConfig } from "./appConfig";

/** All supported research channels. */
export const CHANNELS = [
  "exa",
  "reddit",
  "reddit_read",
  "reddit_subreddit",
  "twitter",
  "twitter_user",
  "twitter_thread",
  "linkedin_people",
  "linkedin_posts",
  "instagram_search",
  "instagram_user",
  "facebook_search",
  "hackernews",
  "news",
  "rss",
  "github_repos",
  "github_code",
  "webpage",
  "youtube",
  "youtube_search",
] as const;

export type Channel = (typeof CHANNELS)[number];

/** Recency / timeframe filter (applies to channels whose tools support a date filter). */
export const RECENCY_VALUES = ["any", "24h", "week", "month", "year"] as const;
export type Recency = (typeof RECENCY_VALUES)[number];

/** Human-friendly labels (single source lives in `labels.ts`). */
export { CHANNEL_LABELS } from "./labels";

/** Channels that cannot run without a query/topic. */
export const QUERY_CHANNELS: Channel[] = [
  "exa",
  "reddit",
  "twitter",
  "linkedin_people",
  "instagram_search",
  "facebook_search",
  "hackernews",
  "news",
  "github_repos",
  "github_code",
  "youtube_search",
];

/** Type guard for an untrusted channel id. */
export function isChannel(value: string): value is Channel {
  return (CHANNELS as readonly string[]).includes(value);
}

const YT_DLP_EXPLICIT_PATH = "C:\\ar\\venv\\Scripts\\yt-dlp.exe";

/**
 * Resolve yt-dlp: a configured `ytDlpPath` wins, then the known venv path, then
 * the bare `yt-dlp` from PATH.
 */
export function resolveYtDlp(): string {
  const configured = getConfig().ytDlpPath;
  if (configured && existsSync(configured)) return configured;
  return existsSync(YT_DLP_EXPLICIT_PATH) ? YT_DLP_EXPLICIT_PATH : "yt-dlp";
}

const OLLAMA_EXPLICIT_PATH = path.join(
  process.env.LOCALAPPDATA || "C:\\Users\\Default\\AppData\\Local",
  "Programs",
  "Ollama",
  "ollama.exe",
);

/** Resolve ollama: the per-user install path if present, else PATH. */
export function resolveOllama(): string {
  return existsSync(OLLAMA_EXPLICIT_PATH) ? OLLAMA_EXPLICIT_PATH : "ollama";
}

/** Local LLM analysis: `ollama run <model> --nowordwrap` with prompt via stdin. */
export function buildOllama(model: string): CommandSpec {
  return {
    command: resolveOllama(),
    args: ["run", model, "--nowordwrap"],
    label: "Ollama local analysis",
  };
}

/**
 * Send a message to Telegram via the Bot API using curl (no new binary, no SDK):
 * `curl.exe -sS -X POST https://api.telegram.org/bot<token>/sendMessage
 *   --data-urlencode chat_id=<id> --data-urlencode text=<text>`
 * The token/id/text are discrete args (spawned shell:false), so nothing is shell
 * interpreted. Telegram caps a message at 4096 chars, so long text is truncated.
 */
export function buildTelegramSend(token: string, chatId: string, text: string): CommandSpec {
  const body = text.length > 4000 ? `${text.slice(0, 3990)}\n…[truncated]` : text;
  return {
    command: "curl.exe",
    args: [
      "-sS",
      "-X",
      "POST",
      `https://api.telegram.org/bot${token}/sendMessage`,
      "--data-urlencode",
      `chat_id=${chatId}`,
      "--data-urlencode",
      `text=${body}`,
    ],
    label: "Telegram send",
  };
}

/**
 * Zip a project folder via PowerShell Compress-Archive (no extra dependency).
 * `folder` and `zipPath` are server-built from validated, contained paths.
 */
export function buildExportZip(folder: string, zipPath: string): CommandSpec {
  return {
    command: "powershell",
    args: [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `Compress-Archive -Path "${folder}\\*" -DestinationPath "${zipPath}" -Force`,
    ],
    label: "Export project zip",
  };
}

/** Open a folder in Windows Explorer: `explorer.exe "<folder>"`. */
export function buildOpenFolder(folder: string): CommandSpec {
  return { command: "explorer.exe", args: [folder], label: "Open folder" };
}

/**
 * Exa semantic web search via the MCP server.
 * `mcporter call exa.web_search_exa query="<query>" numResults=<limit>`
 */
export function buildExa(query: string, limit: number): CommandSpec {
  return {
    command: "mcporter",
    args: ["call", "exa.web_search_exa", `query=${query}`, `numResults=${limit}`],
    label: "Exa web search",
  };
}

/**
 * Exa page fetch via the MCP server (used only if the Exa server exposes it):
 * `mcporter call exa.web_fetch_exa url=<url>`
 * If unavailable, the step fails gracefully and the UI points to the Webpage
 * Reader instead.
 */
export function buildExaFetch(url: string): CommandSpec {
  return {
    command: "mcporter",
    args: ["call", "exa.web_fetch_exa", `url=${url}`],
    label: "Exa page fetch",
  };
}

/** Reddit search via OpenCLI: `opencli reddit search "<query>" -f yaml` */
export function buildReddit(query: string): CommandSpec {
  return {
    command: "opencli",
    args: ["reddit", "search", query, "-f", "yaml"],
    label: "Reddit search",
  };
}

/**
 * Reddit thread read via OpenCLI — the post plus its top comments (where the
 * real pain points / buyer language live): `opencli reddit read <id|url>
 * --limit <n> -f yaml`. Accepts a post id or full URL.
 */
export function buildRedditRead(postIdOrUrl: string, limit: number): CommandSpec {
  return {
    command: "opencli",
    args: ["reddit", "read", postIdOrUrl, "--limit", String(limit), "-f", "yaml"],
    label: "Reddit thread read",
  };
}

/**
 * Reddit subreddit browse via OpenCLI — the hot posts in a specific subreddit:
 * `opencli reddit subreddit <name> --limit <n> -f yaml`. `name` has no `r/`
 * prefix.
 */
export function buildRedditSubreddit(
  name: string,
  limit: number,
  recency: Recency = "any",
): CommandSpec {
  const clean = name.replace(/^\/?r\//i, "").trim();
  // A time window only applies to the "top" sort, so switch sort when one is set.
  const time: Record<Recency, string> = { any: "", "24h": "day", week: "week", month: "month", year: "year" };
  const args = ["reddit", "subreddit", clean, "--limit", String(limit)];
  if (time[recency]) args.push("--sort", "top", "--time", time[recency]);
  args.push("-f", "yaml");
  return { command: "opencli", args, label: "Reddit subreddit" };
}

/** Twitter/X search via OpenCLI: `opencli twitter search "<query>" -f yaml` */
export function buildTwitter(query: string): CommandSpec {
  return {
    command: "opencli",
    args: ["twitter", "search", query, "-f", "yaml"],
    label: "Twitter/X search",
  };
}

/**
 * Twitter/X user timeline via OpenCLI — a specific handle's recent tweets:
 * `opencli twitter tweets <username> --limit <n> -f yaml`. `username` may include
 * a leading `@`.
 */
export function buildTwitterUser(username: string, limit: number): CommandSpec {
  const handle = username.replace(/^@/, "").trim();
  return {
    command: "opencli",
    args: ["twitter", "tweets", handle, "--limit", String(limit), "-f", "yaml"],
    label: "Twitter/X user tweets",
  };
}

/**
 * Twitter/X thread read via OpenCLI — a full thread by tweet id or status URL:
 * `opencli twitter thread <id|url> --limit <n> -f yaml`.
 */
export function buildTwitterThread(tweetIdOrUrl: string, limit: number): CommandSpec {
  return {
    command: "opencli",
    args: ["twitter", "thread", tweetIdOrUrl, "--limit", String(limit), "-f", "yaml"],
    label: "Twitter/X thread",
  };
}

/**
 * LinkedIn people search via OpenCLI (browser-driven, uses your logged-in
 * session): `opencli linkedin people-search "<keywords>" --limit <n> -f yaml`.
 * Returns decision-makers / profiles matching the keywords — used for ICP /
 * prospecting research.
 */
export function buildLinkedInPeople(query: string, limit: number): CommandSpec {
  return {
    command: "opencli",
    args: ["linkedin", "people-search", query, "--limit", String(limit), "-f", "yaml"],
    label: "LinkedIn people search",
  };
}

/**
 * LinkedIn profile posts via OpenCLI (browser-driven, uses your logged-in
 * session): `opencli linkedin posts --profile-url "<url>" --limit <n> -f yaml`.
 * Exports a specific profile's recent posts + engagement — used for competitor /
 * operator content and hook mining. Takes a `/in/<handle>/` profile URL.
 */
export function buildLinkedInPosts(profileUrl: string, limit: number): CommandSpec {
  return {
    command: "opencli",
    args: ["linkedin", "posts", "--profile-url", profileUrl, "--limit", String(limit), "-f", "yaml"],
    label: "LinkedIn posts",
  };
}

/**
 * Instagram search via OpenCLI (browser-driven, logged-in session):
 * `opencli instagram search "<query>" --limit <n> -f yaml`. Finds users /
 * hashtags — used for local-business and creative research.
 */
export function buildInstagramSearch(query: string, limit: number): CommandSpec {
  return {
    command: "opencli",
    args: ["instagram", "search", query, "--limit", String(limit), "-f", "yaml"],
    label: "Instagram search",
  };
}

/**
 * Instagram user's recent posts via OpenCLI:
 * `opencli instagram user <username> --limit <n> -f yaml`. `username` may include
 * a leading `@`. Used to mine a competitor/prospect's content and creative.
 */
export function buildInstagramUser(username: string, limit: number): CommandSpec {
  const handle = username.replace(/^@/, "").trim();
  return {
    command: "opencli",
    args: ["instagram", "user", handle, "--limit", String(limit), "-f", "yaml"],
    label: "Instagram user posts",
  };
}

/**
 * Facebook search via OpenCLI (browser-driven, logged-in session):
 * `opencli facebook search "<query>" --limit <n> -f yaml`. Used for local
 * business / page discovery.
 */
export function buildFacebookSearch(query: string, limit: number): CommandSpec {
  return {
    command: "opencli",
    args: ["facebook", "search", query, "--limit", String(limit), "-f", "yaml"],
    label: "Facebook search",
  };
}

/** GitHub repo search: `gh search repos "<query>" --limit <limit>` */
export function buildGithubRepos(query: string, limit: number): CommandSpec {
  return {
    command: "gh",
    args: ["search", "repos", query, "--limit", String(limit)],
    label: "GitHub repo search",
  };
}

/** GitHub code search: `gh search code "<query>" --limit <limit>` */
export function buildGithubCode(query: string, limit: number): CommandSpec {
  return {
    command: "gh",
    args: ["search", "code", query, "--limit", String(limit)],
    label: "GitHub code search",
  };
}

/** GitHub repo overview: `gh repo view "<githubRepo>"` */
export function buildGithubRepoView(githubRepo: string): CommandSpec {
  return {
    command: "gh",
    args: ["repo", "view", githubRepo],
    label: "GitHub repo view",
  };
}

/** GitHub issues: `gh issue list -R "<githubRepo>" --limit 20` */
export function buildGithubIssues(githubRepo: string): CommandSpec {
  return {
    command: "gh",
    args: ["issue", "list", "-R", githubRepo, "--limit", "20"],
    label: "GitHub issues",
  };
}

/**
 * Webpage reader via the Jina Reader proxy (base configurable in Settings):
 * `curl.exe -L "<jinaBase><url>"`
 * The user URL keeps its own scheme, e.g. `https://r.jina.ai/https://example.com`.
 */
export function buildWebpage(url: string): CommandSpec {
  const base = getConfig().jinaBase; // normalised to end with "/"
  return {
    command: "curl.exe",
    args: ["-L", `${base}${url}`],
    label: "Webpage reader",
  };
}

/**
 * Hacker News search via the public Algolia API (no key required):
 * `curl.exe -sL "https://hn.algolia.com/api/v1/search?query=<q>&tags=story&hitsPerPage=<limit>&..."`
 * The whole URL is one literal arg (spawned with shell:false), so the query is
 * URL-encoded and the `&` separators are never shell-interpreted.
 */
export function buildHackerNews(query: string, limit: number): CommandSpec {
  const params = new URLSearchParams({
    query,
    tags: "story",
    hitsPerPage: String(limit),
    attributesToRetrieve: "title,url,points,num_comments,author,created_at,objectID",
  });
  return {
    command: "curl.exe",
    args: ["-sL", `https://hn.algolia.com/api/v1/search?${params.toString()}`],
    label: "Hacker News search",
  };
}

/**
 * News search via the Google News RSS feed (no key required):
 * `curl.exe -sL "https://news.google.com/rss/search?q=<q>&hl=en-US&gl=US&ceid=US:en"`
 */
export function buildNews(query: string, recency: Recency = "any"): CommandSpec {
  // Google News honors the `when:Xd` operator inside the query.
  const when: Record<Recency, string> = { any: "", "24h": "1d", week: "7d", month: "30d", year: "365d" };
  const q = when[recency] ? `${query} when:${when[recency]}` : query;
  const params = new URLSearchParams({
    q,
    hl: "en-US",
    gl: "US",
    ceid: "US:en",
  });
  return {
    command: "curl.exe",
    args: ["-sL", `https://news.google.com/rss/search?${params.toString()}`],
    label: "News search",
  };
}

/**
 * Generic RSS/Atom feed read via curl (no key). Works for any feed URL — the
 * whole URL is one literal arg (spawned shell:false), so query strings are safe.
 * Generalizes the News channel for watchlists (competitor blogs, brand mentions).
 */
export function buildRss(feedUrl: string): CommandSpec {
  return {
    command: "curl.exe",
    args: ["-sL", feedUrl],
    label: "RSS feed",
  };
}

/**
 * YouTube video search via OpenCLI (browser-driven) — discover relevant videos
 * by query instead of hand-picking URLs: `opencli youtube search "<query>"
 * --limit <n> -f yaml`. (Transcript extraction still uses yt-dlp per URL.)
 */
export function buildYoutubeSearch(query: string, limit: number, recency: Recency = "any"): CommandSpec {
  const upload: Record<Recency, string> = { any: "", "24h": "today", week: "week", month: "month", year: "year" };
  const args = ["youtube", "search", query, "--limit", String(limit)];
  if (upload[recency]) args.push("--upload", upload[recency]);
  args.push("-f", "yaml");
  return { command: "opencli", args, label: "YouTube search" };
}

/** Default transcript languages. */
export const DEFAULT_SUB_LANGS = "en-orig,en";

/**
 * YouTube transcript download (subtitles only, no video):
 * `yt-dlp --skip-download --write-sub --write-auto-sub --sub-langs "<langs>"
 *   --sub-format vtt -o "<rawFolder>\yt-%(id)s.%(ext)s" "<youtubeUrl>"`
 */
export function buildYoutube(
  youtubeUrl: string,
  rawFolder: string,
  subLangs: string = DEFAULT_SUB_LANGS,
): CommandSpec {
  const output = path.join(rawFolder, "yt-%(id)s.%(ext)s");
  return {
    command: resolveYtDlp(),
    args: [
      "--skip-download",
      "--write-sub",
      "--write-auto-sub",
      "--sub-langs",
      subLangs || DEFAULT_SUB_LANGS,
      "--sub-format",
      "vtt",
      "-o",
      output,
      youtubeUrl,
    ],
    label: "YouTube transcript",
  };
}
