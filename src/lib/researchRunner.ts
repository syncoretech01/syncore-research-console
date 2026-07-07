/**
 * Research run orchestration, shared by the JSON route (`/api/research/run`) and
 * the streaming route (`/api/research/run/stream`).
 *
 * `parseRunRequest` validates + resolves inputs; `runResearchProject` creates the
 * project folder, runs the selected channels with bounded concurrency, cleans
 * YouTube transcripts, and writes the four analysis prompts. Per-step progress is
 * reported via an optional `onEvent` callback so the stream route can emit SSE.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  runCommand,
  DEFAULT_TIMEOUT_MS,
  type CommandResult,
  type CommandSpec,
} from "./commandRunner";
import { createProjectFolder, writeTextFile, writeJsonFile, slugify } from "./fileUtils";
import {
  CHANNEL_LABELS,
  QUERY_CHANNELS,
  isChannel,
  buildExa,
  buildExaFetch,
  buildReddit,
  buildRedditRead,
  buildRedditSubreddit,
  buildTwitter,
  buildTwitterUser,
  buildTwitterThread,
  buildLinkedInPeople,
  buildLinkedInPosts,
  buildInstagramSearch,
  buildInstagramUser,
  buildFacebookSearch,
  buildHackerNews,
  buildNews,
  buildRss,
  buildYoutubeSearch,
  buildGithubRepos,
  buildGithubCode,
  buildGithubRepoView,
  buildGithubIssues,
  buildWebpage,
  buildYoutube,
  DEFAULT_SUB_LANGS,
  RECENCY_VALUES,
  type Channel,
  type Recency,
} from "./researchCommands";
import { cleanYoutubeTranscripts } from "./youtubeTranscript";
import { modeLabel, serviceLabel } from "./researchModes";
import { mapWithConcurrency } from "./concurrency";
import type { StepResult } from "./apiTypes";

const PREVIEW_LIMIT = 4000;
const WEBPAGE_TIMEOUT_MS = 60_000;
// yt-dlp's PyInstaller binary can take ~25s just to start, so allow headroom.
const YOUTUBE_TIMEOUT_MS = 180_000;
// How many channel commands run at once. Tuned conservatively for a laptop.
const CONCURRENCY = 4;

export const RunSchema = z.object({
  projectName: z.string().trim().min(1, "projectName is required"),
  researchMode: z.string().trim().default("custom"),
  baseTopic: z.string().trim().default(""),
  // `query` kept for backwards compatibility with the original single-query API.
  query: z.string().trim().default(""),
  market: z.string().trim().default(""),
  icp: z.string().trim().default(""),
  serviceFocus: z.array(z.string()).default([]),
  exclusions: z.string().trim().default(""),
  notes: z.string().trim().default(""),
  recency: z.enum(RECENCY_VALUES).default("any"),
  limit: z.coerce.number().int().min(1).max(20).default(8),
  channels: z.array(z.string()).min(1, "Select at least one channel"),

  exaQueries: z.array(z.string()).default([]),
  exaFetchUrls: z.array(z.string()).default([]),
  redditQueries: z.array(z.string()).default([]),
  redditSubreddit: z.string().trim().default(""),
  redditPostUrls: z.array(z.string()).default([]),
  redditSubreddits: z.array(z.string()).default([]),
  twitterQueries: z.array(z.string()).default([]),
  twitterAccounts: z.array(z.string()).default([]),
  twitterThreadUrls: z.array(z.string()).default([]),
  linkedinPeopleQueries: z.array(z.string()).default([]),
  linkedinPostUrls: z.array(z.string()).default([]),
  instagramSearchQueries: z.array(z.string()).default([]),
  instagramUsernames: z.array(z.string()).default([]),
  facebookSearchQueries: z.array(z.string()).default([]),
  hackerNewsQueries: z.array(z.string()).default([]),
  newsQueries: z.array(z.string()).default([]),
  rssUrls: z.array(z.string()).default([]),
  youtubeSearchQueries: z.array(z.string()).default([]),
  githubRepoQueries: z.array(z.string()).default([]),
  githubCodeQueries: z.array(z.string()).default([]),
  githubRepo: z.string().trim().default(""),
  githubIssueKeyword: z.string().trim().default(""),
  webpageUrls: z.array(z.string()).default([]),
  webpagePurpose: z.string().trim().default(""),
  webpageLabels: z.array(z.string()).default([]),
  youtubeUrls: z.array(z.string()).default([]),
  youtubeLanguage: z.string().trim().default(DEFAULT_SUB_LANGS),
  youtubePurpose: z.string().trim().default(""),
  youtubeNotes: z.string().trim().default(""),
});

export type RunData = z.infer<typeof RunSchema>;

export interface ResolvedRunInput {
  data: RunData;
  channels: Channel[];
  topic: string;
  exaQueries: string[];
  exaFetchUrls: string[];
  redditQueries: string[];
  redditPostUrls: string[];
  redditSubreddits: string[];
  twitterQueries: string[];
  twitterThreadUrls: string[];
  linkedinPeopleQueries: string[];
  linkedinPostUrls: string[];
  instagramSearchQueries: string[];
  instagramUsernames: string[];
  facebookSearchQueries: string[];
  hackerNewsQueries: string[];
  newsQueries: string[];
  rssUrls: string[];
  youtubeSearchQueries: string[];
  githubRepoQueries: string[];
  githubCodeQueries: string[];
  githubRepo: string;
  webpageUrls: string[];
  youtubeUrls: string[];
  twitterAccounts: string[];
  subLangs: string;
  recency: Recency;
}

export type ParseResult =
  | { ok: true; input: ResolvedRunInput }
  | { ok: false; status: number; error: string; details?: string[] };

export type RunEvent =
  | { type: "folder"; folder: string }
  | { type: "step"; result: StepResult };

export interface RunResultPayload {
  folder: string;
  results: StepResult[];
  files: string[];
  generatedAnalysisPrompt: string;
  prompts: { master: string; strategy: string; coldEmail: string; creativeHooks: string };
}

const pad = (n: number) => String(n).padStart(2, "0");
const clean = (arr: string[]) => arr.map((s) => s.trim()).filter(Boolean);
const withFallback = (arr: string[], single: string): string[] => {
  const cleaned = clean(arr);
  if (cleaned.length > 0) return cleaned;
  return single ? [single] : [];
};

function preview(text: string): string {
  return text.length > PREVIEW_LIMIT
    ? `${text.slice(0, PREVIEW_LIMIT)}\n...[preview truncated — full output saved to file]`
    : text;
}

/** Debug header (resolved path, args, cwd, exit code) + full stdout/stderr. */
function formatRawFile(res: CommandResult): string {
  const header = [
    "# === Syncore command execution ===",
    `# resolved command: ${res.resolvedPath || "(not resolved)"}`,
    `# args: ${res.args.join(" ")}`,
    `# working directory: ${res.cwd}`,
    `# exit code: ${res.exitCode}`,
    `# success: ${res.success}`,
  ];
  if (res.error) header.push(`# error: ${res.error}`);
  header.push("# ==================================");

  return [
    header.join("\n"),
    "",
    "# ----- STDOUT -----",
    res.stdout.replace(/\s+$/, ""),
    "",
    "# ----- STDERR -----",
    res.stderr.replace(/\s+$/, ""),
    "",
  ].join("\n");
}

const PLACEHOLDER_RE = /<(topic|market|icp|service|location)>/gi;
function detectPlaceholders(values: string[]): string[] {
  const found = new Set<string>();
  for (const value of values) {
    const matches = value.match(PLACEHOLDER_RE);
    if (matches) for (const m of matches) found.add(m.toLowerCase());
  }
  return [...found];
}

/** Validate the request body and resolve per-channel inputs. */
export function parseRunRequest(body: unknown): ParseResult {
  const parsed = RunSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: "Invalid request.",
      details: parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "body"}: ${issue.message}`,
      ),
    };
  }
  const data = parsed.data;

  const unknownChannels = data.channels.filter((c) => !isChannel(c));
  if (unknownChannels.length > 0) {
    return { ok: false, status: 400, error: `Unknown channel(s): ${unknownChannels.join(", ")}` };
  }
  const channels = data.channels.filter(isChannel);

  const topic = data.baseTopic || data.query;

  const queryChannelSelected = channels.some((c) => QUERY_CHANNELS.includes(c));
  const anyChannelQueries =
    clean(data.exaQueries).length +
      clean(data.redditQueries).length +
      clean(data.twitterQueries).length +
      clean(data.linkedinPeopleQueries).length +
      clean(data.instagramSearchQueries).length +
      clean(data.facebookSearchQueries).length +
      clean(data.youtubeSearchQueries).length +
      clean(data.hackerNewsQueries).length +
      clean(data.newsQueries).length +
      clean(data.githubRepoQueries).length +
      clean(data.githubCodeQueries).length >
    0;
  if (queryChannelSelected && !topic && !anyChannelQueries) {
    return {
      ok: false,
      status: 400,
      error:
        "Provide a base topic (or per-channel queries) for the selected research channels. Webpage Reader and YouTube Transcript can run without one.",
    };
  }

  const exaQueries = withFallback(data.exaQueries, topic);
  const exaFetchUrls = clean(data.exaFetchUrls);
  const redditQueries = withFallback(data.redditQueries, topic);
  const redditPostUrls = clean(data.redditPostUrls);
  const redditSubreddits = clean(data.redditSubreddits);
  const twitterQueries = withFallback(data.twitterQueries, topic);
  const twitterThreadUrls = clean(data.twitterThreadUrls);
  const linkedinPeopleQueries = withFallback(data.linkedinPeopleQueries, topic);
  const linkedinPostUrls = clean(data.linkedinPostUrls);
  const instagramSearchQueries = withFallback(data.instagramSearchQueries, topic);
  const instagramUsernames = clean(data.instagramUsernames);
  const facebookSearchQueries = withFallback(data.facebookSearchQueries, topic);
  const hackerNewsQueries = withFallback(data.hackerNewsQueries, topic);
  const newsQueries = withFallback(data.newsQueries, topic);
  const rssUrls = clean(data.rssUrls);
  const youtubeSearchQueries = withFallback(data.youtubeSearchQueries, topic);
  const githubRepoQueries = withFallback(data.githubRepoQueries, topic);
  const githubCodeQueries = withFallback(data.githubCodeQueries, topic);
  const githubRepo = data.githubRepo;
  const webpageUrls = clean(data.webpageUrls);
  const youtubeUrls = clean(data.youtubeUrls);
  const twitterAccounts = clean(data.twitterAccounts);
  const subLangs = data.youtubeLanguage || DEFAULT_SUB_LANGS;

  const placeholders = detectPlaceholders([
    data.baseTopic,
    data.query,
    data.market,
    data.icp,
    data.exclusions,
    githubRepo,
    ...exaQueries,
    ...exaFetchUrls,
    ...redditQueries,
    ...redditPostUrls,
    ...redditSubreddits,
    ...twitterQueries,
    ...twitterThreadUrls,
    ...linkedinPeopleQueries,
    ...linkedinPostUrls,
    ...instagramSearchQueries,
    ...instagramUsernames,
    ...facebookSearchQueries,
    ...hackerNewsQueries,
    ...newsQueries,
    ...rssUrls,
    ...youtubeSearchQueries,
    ...githubRepoQueries,
    ...githubCodeQueries,
    ...webpageUrls,
    ...youtubeUrls,
  ]);
  if (placeholders.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Unsubstituted placeholders detected: ${placeholders.join(
        ", ",
      )}. Fill in the Base topic / Market / ICP fields (or edit the queries) so no <...> placeholders remain.`,
    };
  }

  return {
    ok: true,
    input: {
      data,
      channels,
      topic,
      exaQueries,
      exaFetchUrls,
      redditQueries,
      redditPostUrls,
      redditSubreddits,
      twitterQueries,
      twitterThreadUrls,
      linkedinPeopleQueries,
      linkedinPostUrls,
      instagramSearchQueries,
      instagramUsernames,
      facebookSearchQueries,
      hackerNewsQueries,
      newsQueries,
      rssUrls,
      youtubeSearchQueries,
      githubRepoQueries,
      githubCodeQueries,
      githubRepo,
      webpageUrls,
      youtubeUrls,
      twitterAccounts,
      subLangs,
      recency: data.recency,
    },
  };
}

// ---- Prompt builders ----

interface PromptMeta {
  folder: string;
  mode: string;
  topic: string;
  market: string;
  icp: string;
  services: string[];
  exclusions: string;
  channels: Channel[];
  redditSubreddit: string;
  twitterAccounts: string[];
  githubRepo: string;
  githubIssueKeyword: string;
  webpagePurpose: string;
  youtubePurpose: string;
  youtubeNotes: string;
}

const CHANNEL_OBJECTIVES: Record<Channel, string> = {
  exa: "Pull broad web facts, benchmarks, competitor and market information.",
  reddit: "Surface real customer complaints, objections, and buyer language.",
  reddit_read: "Read a specific Reddit thread in full — the post and its comments — for deep pain-point and buyer language.",
  reddit_subreddit: "Browse a target subreddit's active posts to map the community's recurring problems and topics.",
  twitter: "Capture current operator opinions, expert takes, and fast-moving trends.",
  twitter_user: "Read specific operators'/competitors' recent tweets for positioning and takes.",
  twitter_thread: "Read a specific X thread in full for a detailed argument or breakdown.",
  linkedin_people: "Identify decision-makers and ICP profiles for prospecting and outreach.",
  linkedin_posts: "Mine a competitor/operator's LinkedIn posts and engagement for positioning and hooks.",
  instagram_search: "Discover Instagram accounts, hashtags, and creative in the niche (local businesses live here).",
  instagram_user: "Mine a competitor/prospect's Instagram posts for creative angles and offers.",
  facebook_search: "Discover Facebook pages, groups, and local businesses in the niche.",
  hackernews: "Find technical/founder discussion, Show HN launches, and tooling debates.",
  news: "Track recent press, announcements, funding, and market-moving headlines.",
  rss: "Monitor specific feeds (competitor blogs, brand mentions, industry news) for fresh signal.",
  github_repos: "Discover open-source tools, products, and technical alternatives.",
  github_code: "Find code examples and implementation patterns.",
  webpage: "Read exact client/competitor pages (sites, pricing, landing pages).",
  youtube: "Extract long-form tutorials, interviews, and competitor education content.",
  youtube_search: "Discover relevant videos by query (interviews, tutorials, competitor content) to then transcribe.",
};

function contextLines(meta: PromptMeta): string[] {
  const lines = [
    `- Research mode: ${modeLabel(meta.mode)}`,
    `- Base topic: ${meta.topic || "—"}`,
    `- Market / location: ${meta.market || "—"}`,
    `- Target customer / ICP: ${meta.icp || "—"}`,
    `- Syncore service focus: ${
      meta.services.length ? meta.services.map(serviceLabel).join(", ") : "—"
    }`,
    `- Exclusions: ${meta.exclusions || "—"}`,
    `- Selected channels: ${meta.channels.map((c) => CHANNEL_LABELS[c]).join(", ")}`,
  ];
  if (meta.redditSubreddit) lines.push(`- Reddit subreddit focus (note): ${meta.redditSubreddit}`);
  if (meta.twitterAccounts.length)
    lines.push(`- Twitter/X handles (note): ${meta.twitterAccounts.join(", ")}`);
  if (meta.githubRepo) lines.push(`- GitHub repo: ${meta.githubRepo}`);
  if (meta.githubIssueKeyword)
    lines.push(`- GitHub issue keyword (note): ${meta.githubIssueKeyword}`);
  if (meta.webpagePurpose) lines.push(`- Webpage purpose: ${meta.webpagePurpose}`);
  if (meta.youtubePurpose) lines.push(`- YouTube purpose: ${meta.youtubePurpose}`);
  if (meta.youtubeNotes) lines.push(`- YouTube notes: ${meta.youtubeNotes}`);
  return lines;
}

function buildMasterPrompt(meta: PromptMeta, files: string[]): string {
  const objectives = meta.channels
    .map((c) => `- ${CHANNEL_LABELS[c]}: ${CHANNEL_OBJECTIVES[c]}`)
    .join("\n");
  const fileList = files.map((f) => `- ${f}`).join("\n");
  return `# Syncore Tech Research — Analysis Brief

Analyze this Syncore Tech research project. Use the files in this folder: ${meta.folder}.

## Context
${contextLines(meta).join("\n")}

## Channel objectives
${objectives}

## Files created
${fileList}

## Analysis instructions
Read every file in this folder. Respect the exclusions above. Then produce:

1. Main customer pain points
2. Buying intent signals
3. Competitor weaknesses
4. Google Ads / Meta Ads / GBP / Website / SEO opportunity
5. Best Syncore offer angle
6. Cold email angle
7. Ad creative hooks
8. Whether this niche is worth targeting
9. Recommended next actions
`;
}

function buildStrategyPrompt(meta: PromptMeta): string {
  return `Analyze this Syncore Tech research project. Use the files in this folder: ${meta.folder}.

## Context
${contextLines(meta).join("\n")}

Produce a strategy analysis covering:

1. Main customer pain points
2. Buying intent signals
3. Competitor weaknesses
4. Saturation level
5. Google Ads / Meta Ads / GBP / Website / SEO opportunity
6. Best Syncore offer angle
7. Whether the niche is worth targeting
8. Recommended next actions

Respect the exclusions above.
`;
}

function buildColdEmailPrompt(meta: PromptMeta): string {
  return `Analyze this Syncore Tech research project. Use the files in this folder: ${meta.folder}.

## Context
${contextLines(meta).join("\n")}

Using the research above, create:

1. 3 cold email angles
2. 3 subject lines
3. One short 3-email sequence
4. Personalization ideas drawn from the web, Reddit, and Twitter/X findings
5. A specific, non-generic offer for Syncore Tech

Respect the exclusions above.
`;
}

function buildCreativeHooksPrompt(meta: PromptMeta): string {
  return `Analyze this Syncore Tech research project. Use the files in this folder: ${meta.folder}.

## Context
${contextLines(meta).join("\n")}

Using the research above, create:

1. Ad hooks
2. Social post ideas
3. Reel ideas
4. Creative angles
5. Pain-point based copy
6. Carousel topics

Ground every idea in the real pain points and buyer language found in the files. Respect the exclusions above.
`;
}

/**
 * Run a validated research project: create folders, run channels concurrently,
 * clean YouTube transcripts, write the prompts. Returns the full payload and
 * reports per-step progress through `onEvent`.
 */
export async function runResearchProject(
  input: ResolvedRunInput,
  onEvent?: (event: RunEvent) => void,
): Promise<RunResultPayload> {
  const {
    data,
    channels,
    topic,
    exaQueries,
    exaFetchUrls,
    redditQueries,
    redditPostUrls,
    redditSubreddits,
    twitterQueries,
    twitterThreadUrls,
    linkedinPeopleQueries,
    linkedinPostUrls,
    instagramSearchQueries,
    instagramUsernames,
    facebookSearchQueries,
    hackerNewsQueries,
    newsQueries,
    rssUrls,
    youtubeSearchQueries,
    githubRepoQueries,
    githubCodeQueries,
    githubRepo,
    webpageUrls,
    youtubeUrls,
    twitterAccounts,
    subLangs,
    recency,
  } = input;

  const folders = await createProjectFolder(data.projectName);
  onEvent?.({ type: "folder", folder: folders.root });

  const files: string[] = [];
  const addFile = (absPath: string) => {
    const rel = path.relative(folders.root, absPath);
    if (!files.includes(rel)) files.push(rel);
  };
  const saveRaw = async (name: string, content: string): Promise<string> => {
    const abs = path.join(folders.raw, name);
    await writeTextFile(abs, content);
    addFile(abs);
    return abs;
  };

  // Save metadata.
  const metadata = {
    projectName: data.projectName,
    slug: folders.slug,
    researchMode: data.researchMode,
    baseTopic: data.baseTopic,
    query: data.query,
    topic,
    market: data.market,
    icp: data.icp,
    serviceFocus: data.serviceFocus,
    exclusions: data.exclusions,
    notes: data.notes,
    recency,
    limit: data.limit,
    channels,
    exaQueries,
    exaFetchUrls,
    redditQueries,
    redditSubreddit: data.redditSubreddit,
    redditPostUrls,
    redditSubreddits,
    twitterQueries,
    twitterAccounts,
    twitterThreadUrls,
    linkedinPeopleQueries,
    linkedinPostUrls,
    instagramSearchQueries,
    instagramUsernames,
    facebookSearchQueries,
    hackerNewsQueries,
    newsQueries,
    rssUrls,
    youtubeSearchQueries,
    githubRepoQueries,
    githubCodeQueries,
    githubRepo,
    githubIssueKeyword: data.githubIssueKeyword,
    webpageUrls,
    webpagePurpose: data.webpagePurpose,
    webpageLabels: data.webpageLabels,
    youtubeUrls,
    youtubeLanguage: subLangs,
    youtubePurpose: data.youtubePurpose,
    youtubeNotes: data.youtubeNotes,
    folder: folders.root,
    createdAt: new Date().toISOString(),
  };
  const metadataPath = path.join(folders.root, "metadata.json");
  await writeJsonFile(metadataPath, metadata);
  addFile(metadataPath);

  const emptyStep = (channel: string, label: string, error: string): StepResult => ({
    channel,
    label,
    command: "",
    success: false,
    exitCode: null,
    durationMs: 0,
    stdoutPreview: "",
    stderrPreview: "",
    error,
  });

  // Run one command, save its output, emit + return a step result.
  const executeStep = async (params: {
    channel: string;
    label: string;
    spec: CommandSpec;
    rawFileName: string;
    timeoutMs?: number;
    failureHint?: (res: CommandResult) => string | undefined;
  }): Promise<StepResult> => {
    const res = await runCommand(params.spec, {
      timeoutMs: params.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    });
    const abs = await saveRaw(params.rawFileName, formatRawFile(res));
    const result: StepResult = {
      channel: params.channel,
      label: params.label,
      command: res.command,
      success: res.success,
      exitCode: res.exitCode,
      durationMs: res.durationMs,
      stdoutPreview: preview(res.stdout),
      stderrPreview: preview(res.stderr),
      file: path.relative(folders.root, abs),
      error: res.success ? undefined : res.error ?? `Exited with code ${res.exitCode}`,
      warning: res.success ? undefined : res.notFound ? res.error : params.failureHint?.(res),
    };
    onEvent?.({ type: "step", result });
    return result;
  };

  const openCliHint = (res: CommandResult) =>
    res.notFound
      ? res.error
      : "OpenCLI failed. Make sure Chrome is open, the OpenCLI extension is connected, and `opencli doctor` passes.";
  const linkedInHint = (res: CommandResult) =>
    res.notFound
      ? res.error
      : "LinkedIn via OpenCLI failed. Make sure Chrome is open, you are logged in to LinkedIn, and the OpenCLI extension is connected (`opencli doctor`). LinkedIn can also rate-limit automated browsing — try a smaller limit.";
  const githubHint = (res: CommandResult) =>
    res.notFound
      ? res.error
      : "GitHub CLI returned an error. Make sure you are authenticated (run `gh auth login`).";
  const exaHint = (res: CommandResult) =>
    res.notFound
      ? res.error
      : 'Exa/mcporter failed. Test manually with: mcporter call exa.web_search_exa query="test" numResults=3';
  const curlHint = (source: string) => (res: CommandResult) =>
    res.notFound ? res.error : `curl.exe failed or ${source} was unreachable. Check your connection.`;

  // Build the task list in a stable, canonical order. Each task returns the
  // step(s) it produced; mapWithConcurrency preserves this order in the output.
  type Task = () => Promise<StepResult[]>;
  const tasks: Task[] = [];
  const single = (params: Parameters<typeof executeStep>[0]): Task => () =>
    executeStep(params).then((s) => [s]);
  const emptyTask = (channel: string, label: string, error: string): Task => async () => {
    const result = emptyStep(channel, label, error);
    onEvent?.({ type: "step", result });
    return [result];
  };

  if (channels.includes("exa")) {
    if (exaQueries.length === 0) tasks.push(emptyTask("exa", CHANNEL_LABELS.exa, "No Exa queries provided."));
    exaQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `exa-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.exa} #${i + 1}: ${q}`,
          spec: buildExa(q, data.limit),
          rawFileName: `exa-${pad(i + 1)}.txt`,
          failureHint: exaHint,
        }),
      ),
    );
    exaFetchUrls.forEach((u, i) =>
      tasks.push(
        single({
          channel: `exa-fetch-${pad(i + 1)}`,
          label: `Exa Fetch #${i + 1}: ${u}`,
          spec: buildExaFetch(u),
          rawFileName: `exa-fetch-${pad(i + 1)}.txt`,
          failureHint: (res) =>
            res.notFound
              ? res.error
              : "Exa web_fetch_exa is not available — read these URLs with the Webpage Reader instead.",
        }),
      ),
    );
  }

  if (channels.includes("reddit")) {
    if (redditQueries.length === 0) tasks.push(emptyTask("reddit", CHANNEL_LABELS.reddit, "No Reddit queries provided."));
    redditQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `reddit-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.reddit} #${i + 1}: ${q}`,
          spec: buildReddit(q),
          rawFileName: `reddit-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("reddit_read")) {
    if (redditPostUrls.length === 0)
      tasks.push(
        emptyTask("reddit_read", CHANNEL_LABELS.reddit_read, "No Reddit post URLs/ids provided. Add one per line."),
      );
    redditPostUrls.forEach((p, i) =>
      tasks.push(
        single({
          channel: `reddit_read-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.reddit_read} #${i + 1}: ${p}`,
          spec: buildRedditRead(p, data.limit),
          rawFileName: `reddit-read-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("reddit_subreddit")) {
    if (redditSubreddits.length === 0)
      tasks.push(
        emptyTask("reddit_subreddit", CHANNEL_LABELS.reddit_subreddit, "No subreddits provided. Add one per line (no r/ prefix)."),
      );
    redditSubreddits.forEach((s, i) =>
      tasks.push(
        single({
          channel: `reddit_subreddit-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.reddit_subreddit} #${i + 1}: ${s}`,
          spec: buildRedditSubreddit(s, data.limit, recency),
          rawFileName: `reddit-subreddit-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("twitter")) {
    if (twitterQueries.length === 0) tasks.push(emptyTask("twitter", CHANNEL_LABELS.twitter, "No Twitter/X queries provided."));
    twitterQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `twitter-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.twitter} #${i + 1}: ${q}`,
          spec: buildTwitter(q),
          rawFileName: `twitter-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("twitter_user")) {
    if (twitterAccounts.length === 0)
      tasks.push(
        emptyTask("twitter_user", CHANNEL_LABELS.twitter_user, "No Twitter/X handles provided. Add one per line."),
      );
    twitterAccounts.forEach((u, i) =>
      tasks.push(
        single({
          channel: `twitter_user-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.twitter_user} #${i + 1}: ${u}`,
          spec: buildTwitterUser(u, data.limit),
          rawFileName: `twitter-user-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("twitter_thread")) {
    if (twitterThreadUrls.length === 0)
      tasks.push(
        emptyTask("twitter_thread", CHANNEL_LABELS.twitter_thread, "No Twitter/X thread URLs/ids provided. Add one per line."),
      );
    twitterThreadUrls.forEach((t, i) =>
      tasks.push(
        single({
          channel: `twitter_thread-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.twitter_thread} #${i + 1}: ${t}`,
          spec: buildTwitterThread(t, data.limit),
          rawFileName: `twitter-thread-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("linkedin_people")) {
    if (linkedinPeopleQueries.length === 0)
      tasks.push(
        emptyTask("linkedin_people", CHANNEL_LABELS.linkedin_people, "No LinkedIn people-search queries provided."),
      );
    linkedinPeopleQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `linkedin_people-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.linkedin_people} #${i + 1}: ${q}`,
          spec: buildLinkedInPeople(q, data.limit),
          rawFileName: `linkedin-people-${pad(i + 1)}.yaml`,
          failureHint: linkedInHint,
        }),
      ),
    );
  }

  if (channels.includes("linkedin_posts")) {
    if (linkedinPostUrls.length === 0)
      tasks.push(
        emptyTask(
          "linkedin_posts",
          CHANNEL_LABELS.linkedin_posts,
          "No LinkedIn profile URLs provided. Add one /in/<handle>/ URL per line.",
        ),
      );
    linkedinPostUrls.forEach((url, i) =>
      tasks.push(
        single({
          channel: `linkedin_posts-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.linkedin_posts} #${i + 1}: ${url}`,
          spec: buildLinkedInPosts(url, data.limit),
          rawFileName: `linkedin-posts-${pad(i + 1)}.yaml`,
          failureHint: linkedInHint,
        }),
      ),
    );
  }

  if (channels.includes("instagram_search")) {
    if (instagramSearchQueries.length === 0)
      tasks.push(
        emptyTask("instagram_search", CHANNEL_LABELS.instagram_search, "No Instagram search queries provided."),
      );
    instagramSearchQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `instagram_search-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.instagram_search} #${i + 1}: ${q}`,
          spec: buildInstagramSearch(q, data.limit),
          rawFileName: `instagram-search-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("instagram_user")) {
    if (instagramUsernames.length === 0)
      tasks.push(
        emptyTask("instagram_user", CHANNEL_LABELS.instagram_user, "No Instagram usernames provided. Add one per line."),
      );
    instagramUsernames.forEach((u, i) =>
      tasks.push(
        single({
          channel: `instagram_user-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.instagram_user} #${i + 1}: ${u}`,
          spec: buildInstagramUser(u, data.limit),
          rawFileName: `instagram-user-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("facebook_search")) {
    if (facebookSearchQueries.length === 0)
      tasks.push(
        emptyTask("facebook_search", CHANNEL_LABELS.facebook_search, "No Facebook search queries provided."),
      );
    facebookSearchQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `facebook_search-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.facebook_search} #${i + 1}: ${q}`,
          spec: buildFacebookSearch(q, data.limit),
          rawFileName: `facebook-search-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("hackernews")) {
    if (hackerNewsQueries.length === 0)
      tasks.push(emptyTask("hackernews", CHANNEL_LABELS.hackernews, "No Hacker News queries provided."));
    hackerNewsQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `hackernews-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.hackernews} #${i + 1}: ${q}`,
          spec: buildHackerNews(q, data.limit),
          rawFileName: `hackernews-${pad(i + 1)}.json`,
          failureHint: curlHint("the Hacker News API"),
        }),
      ),
    );
  }

  if (channels.includes("news")) {
    if (newsQueries.length === 0)
      tasks.push(emptyTask("news", CHANNEL_LABELS.news, "No news queries provided."));
    newsQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `news-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.news} #${i + 1}: ${q}`,
          spec: buildNews(q, recency),
          rawFileName: `news-${pad(i + 1)}.xml`,
          failureHint: curlHint("Google News"),
        }),
      ),
    );
  }

  if (channels.includes("rss")) {
    if (rssUrls.length === 0)
      tasks.push(emptyTask("rss", CHANNEL_LABELS.rss, "No RSS/Atom feed URLs provided. Add one per line."));
    rssUrls.forEach((url, i) =>
      tasks.push(
        single({
          channel: `rss-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.rss} #${i + 1}: ${url}`,
          spec: buildRss(url),
          rawFileName: `rss-${pad(i + 1)}.xml`,
          failureHint: curlHint("the RSS feed"),
        }),
      ),
    );
  }

  if (channels.includes("youtube_search")) {
    if (youtubeSearchQueries.length === 0)
      tasks.push(emptyTask("youtube_search", CHANNEL_LABELS.youtube_search, "No YouTube search queries provided."));
    youtubeSearchQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `youtube_search-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.youtube_search} #${i + 1}: ${q}`,
          spec: buildYoutubeSearch(q, data.limit, recency),
          rawFileName: `youtube-search-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        }),
      ),
    );
  }

  if (channels.includes("github_repos")) {
    if (githubRepoQueries.length === 0)
      tasks.push(emptyTask("github_repos", CHANNEL_LABELS.github_repos, "No GitHub repo queries provided."));
    githubRepoQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `github_repos-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.github_repos} #${i + 1}: ${q}`,
          spec: buildGithubRepos(q, data.limit),
          rawFileName: `github-repos-${pad(i + 1)}.txt`,
          failureHint: githubHint,
        }),
      ),
    );
  }

  if (channels.includes("github_code")) {
    if (githubCodeQueries.length === 0)
      tasks.push(emptyTask("github_code", CHANNEL_LABELS.github_code, "No GitHub code queries provided."));
    githubCodeQueries.forEach((q, i) =>
      tasks.push(
        single({
          channel: `github_code-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.github_code} #${i + 1}: ${q}`,
          spec: buildGithubCode(q, data.limit),
          rawFileName: `github-code-${pad(i + 1)}.txt`,
          failureHint: githubHint,
        }),
      ),
    );
  }

  if (githubRepo && (channels.includes("github_repos") || channels.includes("github_code"))) {
    tasks.push(
      single({
        channel: "github_repo_view",
        label: "GitHub Repo View",
        spec: buildGithubRepoView(githubRepo),
        rawFileName: "github-repo-view.txt",
        failureHint: githubHint,
      }),
    );
    tasks.push(
      single({
        channel: "github_issues",
        label: "GitHub Issues",
        spec: buildGithubIssues(githubRepo),
        rawFileName: "github-issues.txt",
        failureHint: githubHint,
      }),
    );
  }

  if (channels.includes("webpage")) {
    if (webpageUrls.length === 0)
      tasks.push(emptyTask("webpage", CHANNEL_LABELS.webpage, "No webpage URLs provided. Add one URL per line."));
    webpageUrls.forEach((url, i) => {
      const rawLabel = (data.webpageLabels[i] ?? "").trim() || data.webpagePurpose;
      const safe = rawLabel ? slugify(rawLabel) : "";
      const fileName = safe ? `webpage-${pad(i + 1)}-${safe}.md` : `webpage-${pad(i + 1)}.md`;
      tasks.push(
        single({
          channel: `webpage-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.webpage} #${i + 1}${rawLabel ? ` (${rawLabel})` : ""}: ${url}`,
          spec: buildWebpage(url),
          rawFileName: fileName,
          timeoutMs: WEBPAGE_TIMEOUT_MS,
          failureHint: (res) =>
            res.notFound
              ? res.error
              : "curl.exe failed or the Jina reader was unreachable.",
        }),
      );
    });
  }

  if (channels.includes("youtube")) {
    if (youtubeUrls.length === 0) {
      tasks.push(
        emptyTask("youtube", CHANNEL_LABELS.youtube, "No YouTube URLs provided. Add one URL per line."),
      );
    } else {
      // YouTube runs as one sequential task (the .vtt snapshot diff that
      // attributes new files to each URL must be serial). It still runs
      // concurrently with the other channels.
      tasks.push(async () => {
        const out: StepResult[] = [];
        const listVtts = async (): Promise<Set<string>> => {
          try {
            const entries = await fs.readdir(folders.raw);
            return new Set(entries.filter((f) => f.toLowerCase().endsWith(".vtt")));
          } catch {
            return new Set();
          }
        };

        let knownVtts = await listVtts();
        for (let i = 0; i < youtubeUrls.length; i++) {
          const url = youtubeUrls[i];
          const res = await runCommand(buildYoutube(url, folders.raw, subLangs), {
            timeoutMs: YOUTUBE_TIMEOUT_MS,
          });
          const logAbs = await saveRaw(`youtube-${pad(i + 1)}.log`, `# url: ${url}\n${formatRawFile(res)}`);

          const nowVtts = await listVtts();
          const created = [...nowVtts].filter((f) => !knownVtts.has(f));
          knownVtts = nowVtts;
          for (const vtt of created) addFile(path.join(folders.raw, vtt));

          const producedSubs = created.length > 0;
          const success = res.success || producedSubs;
          let warning: string | undefined;
          if (producedSubs && !res.success) {
            warning =
              "yt-dlp reported warnings (e.g. ffmpeg or JS player), but subtitle files were created — treating as usable.";
          } else if (!success) {
            warning = res.notFound
              ? res.error
              : "yt-dlp failed and no subtitles were downloaded. The video may have no captions, or check the URL.";
          }

          const result: StepResult = {
            channel: `youtube-${pad(i + 1)}`,
            label: `${CHANNEL_LABELS.youtube} #${i + 1}: ${url}`,
            command: res.command,
            success,
            exitCode: res.exitCode,
            durationMs: res.durationMs,
            stdoutPreview: preview(res.stdout),
            stderrPreview: preview(res.stderr),
            file: path.relative(folders.root, logAbs),
            error: success ? undefined : res.error ?? `Exited with code ${res.exitCode}`,
            warning,
          };
          onEvent?.({ type: "step", result });
          out.push(result);
        }

        const transcripts = await cleanYoutubeTranscripts(folders.raw, folders.clean);
        for (const t of transcripts) addFile(path.join(folders.clean, t.output));

        const cleanup: StepResult = {
          channel: "youtube_transcripts",
          label: "YouTube Transcript Cleanup",
          command: "(internal) clean .vtt -> .txt",
          success: transcripts.length > 0,
          exitCode: null,
          durationMs: 0,
          stdoutPreview:
            transcripts.length > 0
              ? transcripts.map((t) => `clean/${t.output} — ${t.lines} lines, ${t.chars} chars`).join("\n")
              : "",
          stderrPreview: "",
          error:
            transcripts.length > 0
              ? undefined
              : "No transcripts were produced. The videos may not have captions in the requested language(s).",
        };
        onEvent?.({ type: "step", result: cleanup });
        out.push(cleanup);
        return out;
      });
    }
  }

  const perTask = await mapWithConcurrency(tasks, CONCURRENCY, (t) => t());
  const results = perTask.flat();

  // Stable file ordering for the prompt + response (parallelism makes creation
  // order non-deterministic).
  files.sort((a, b) => a.localeCompare(b));

  const promptMeta: PromptMeta = {
    folder: folders.root,
    mode: data.researchMode,
    topic,
    market: data.market,
    icp: data.icp,
    services: data.serviceFocus,
    exclusions: data.exclusions,
    channels,
    redditSubreddit: data.redditSubreddit,
    twitterAccounts,
    githubRepo,
    githubIssueKeyword: data.githubIssueKeyword,
    webpagePurpose: data.webpagePurpose,
    youtubePurpose: data.youtubePurpose,
    youtubeNotes: data.youtubeNotes,
  };

  const masterPrompt = buildMasterPrompt(promptMeta, files);
  const strategyPrompt = buildStrategyPrompt(promptMeta);
  const coldEmailPrompt = buildColdEmailPrompt(promptMeta);
  const creativeHooksPrompt = buildCreativeHooksPrompt(promptMeta);

  await writeTextFile(path.join(folders.reports, "analysis-prompt.md"), masterPrompt);
  addFile(path.join(folders.reports, "analysis-prompt.md"));
  await writeTextFile(path.join(folders.reports, "strategy-analysis-prompt.md"), strategyPrompt);
  addFile(path.join(folders.reports, "strategy-analysis-prompt.md"));
  await writeTextFile(path.join(folders.reports, "cold-email-prompt.md"), coldEmailPrompt);
  addFile(path.join(folders.reports, "cold-email-prompt.md"));
  await writeTextFile(path.join(folders.reports, "creative-hooks-prompt.md"), creativeHooksPrompt);
  addFile(path.join(folders.reports, "creative-hooks-prompt.md"));

  return {
    folder: folders.root,
    results,
    files,
    generatedAnalysisPrompt: masterPrompt,
    prompts: {
      master: masterPrompt,
      strategy: strategyPrompt,
      coldEmail: coldEmailPrompt,
      creativeHooks: creativeHooksPrompt,
    },
  };
}
