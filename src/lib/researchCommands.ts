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
  "twitter",
  "github_repos",
  "github_code",
  "webpage",
  "youtube",
] as const;

export type Channel = (typeof CHANNELS)[number];

/** Human-friendly labels (single source lives in `labels.ts`). */
export { CHANNEL_LABELS } from "./labels";

/** Channels that cannot run without a query/topic. */
export const QUERY_CHANNELS: Channel[] = [
  "exa",
  "reddit",
  "twitter",
  "github_repos",
  "github_code",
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

/** Twitter/X search via OpenCLI: `opencli twitter search "<query>" -f yaml` */
export function buildTwitter(query: string): CommandSpec {
  return {
    command: "opencli",
    args: ["twitter", "search", query, "-f", "yaml"],
    label: "Twitter/X search",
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
