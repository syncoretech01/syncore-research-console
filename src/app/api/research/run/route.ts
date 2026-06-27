import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  runCommand,
  DEFAULT_TIMEOUT_MS,
  type CommandResult,
  type CommandSpec,
} from "@/lib/commandRunner";
import {
  createProjectFolder,
  writeTextFile,
  writeJsonFile,
  slugify,
} from "@/lib/fileUtils";
import {
  CHANNEL_LABELS,
  QUERY_CHANNELS,
  isChannel,
  buildExa,
  buildExaFetch,
  buildReddit,
  buildTwitter,
  buildGithubRepos,
  buildGithubCode,
  buildGithubRepoView,
  buildGithubIssues,
  buildWebpage,
  buildYoutube,
  DEFAULT_SUB_LANGS,
  type Channel,
} from "@/lib/researchCommands";
import { cleanYoutubeTranscripts } from "@/lib/youtubeTranscript";
import { modeLabel, serviceLabel } from "@/lib/researchModes";

// child_process requires the Node.js runtime; this route is never cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PREVIEW_LIMIT = 4000;
const WEBPAGE_TIMEOUT_MS = 60_000;
// yt-dlp's PyInstaller binary can take ~25s just to start on this machine, so
// allow generous headroom for startup plus the subtitle download.
const YOUTUBE_TIMEOUT_MS = 180_000;

const RunSchema = z.object({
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
  limit: z.coerce.number().int().min(1).max(20).default(8),
  channels: z.array(z.string()).min(1, "Select at least one channel"),

  exaQueries: z.array(z.string()).default([]),
  exaFetchUrls: z.array(z.string()).default([]),
  redditQueries: z.array(z.string()).default([]),
  redditSubreddit: z.string().trim().default(""),
  twitterQueries: z.array(z.string()).default([]),
  twitterAccounts: z.array(z.string()).default([]),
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

interface StepResult {
  channel: string;
  label: string;
  command: string;
  success: boolean;
  exitCode: number | null;
  durationMs: number;
  stdoutPreview: string;
  stderrPreview: string;
  file?: string;
  error?: string;
  warning?: string;
}

function preview(text: string): string {
  return text.length > PREVIEW_LIMIT
    ? `${text.slice(0, PREVIEW_LIMIT)}\n...[preview truncated — full output saved to file]`
    : text;
}

/**
 * Build the saved output file for a channel: a debug header (resolved path,
 * args, working directory, exit code) followed by full stdout and stderr.
 */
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

// Reject un-substituted template placeholders so we never search for literal
// "<topic>" text.
const PLACEHOLDER_RE = /<(topic|market|icp|service|location)>/gi;
function detectPlaceholders(values: string[]): string[] {
  const found = new Set<string>();
  for (const value of values) {
    const matches = value.match(PLACEHOLDER_RE);
    if (matches) for (const m of matches) found.add(m.toLowerCase());
  }
  return [...found];
}

const pad = (n: number) => String(n).padStart(2, "0");
const clean = (arr: string[]) => arr.map((s) => s.trim()).filter(Boolean);
const withFallback = (arr: string[], single: string): string[] => {
  const cleaned = clean(arr);
  if (cleaned.length > 0) return cleaned;
  return single ? [single] : [];
};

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
  twitter: "Capture current operator opinions, expert takes, and fast-moving trends.",
  github_repos: "Discover open-source tools, products, and technical alternatives.",
  github_code: "Find code examples and implementation patterns.",
  webpage: "Read exact client/competitor pages (sites, pricing, landing pages).",
  youtube: "Extract long-form tutorials, interviews, and competitor education content.",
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

export async function POST(request: Request) {
  // 1. Parse + validate the request body.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = RunSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: "Invalid request.",
        details: parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "body"}: ${issue.message}`,
        ),
      },
      { status: 400 },
    );
  }

  const data = parsed.data;

  // 2. Channels must be from the whitelist.
  const unknownChannels = data.channels.filter((c) => !isChannel(c));
  if (unknownChannels.length > 0) {
    return NextResponse.json(
      { success: false, error: `Unknown channel(s): ${unknownChannels.join(", ")}` },
      { status: 400 },
    );
  }
  const channels = data.channels.filter(isChannel);

  // The effective topic: prefer the new baseTopic, fall back to the legacy query.
  const topic = data.baseTopic || data.query;

  // 3. A topic (or per-channel queries) is required unless only Webpage/YouTube
  // channels were selected.
  const queryChannelSelected = channels.some((c) => QUERY_CHANNELS.includes(c));
  const anyChannelQueries =
    clean(data.exaQueries).length +
      clean(data.redditQueries).length +
      clean(data.twitterQueries).length +
      clean(data.githubRepoQueries).length +
      clean(data.githubCodeQueries).length >
    0;
  if (queryChannelSelected && !topic && !anyChannelQueries) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Provide a base topic (or per-channel queries) for the selected research channels. Webpage Reader and YouTube Transcript can run without one.",
      },
      { status: 400 },
    );
  }

  // Resolve per-channel inputs (with single-topic fallback for back-compat).
  const exaQueries = withFallback(data.exaQueries, topic);
  const exaFetchUrls = clean(data.exaFetchUrls);
  const redditQueries = withFallback(data.redditQueries, topic);
  const twitterQueries = withFallback(data.twitterQueries, topic);
  const githubRepoQueries = withFallback(data.githubRepoQueries, topic);
  const githubCodeQueries = withFallback(data.githubCodeQueries, topic);
  const githubRepo = data.githubRepo;
  const webpageUrls = clean(data.webpageUrls);
  const youtubeUrls = clean(data.youtubeUrls);
  const twitterAccounts = clean(data.twitterAccounts);
  const subLangs = data.youtubeLanguage || DEFAULT_SUB_LANGS;

  // Reject leftover template placeholders before running anything.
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
    ...twitterQueries,
    ...githubRepoQueries,
    ...githubCodeQueries,
    ...webpageUrls,
    ...youtubeUrls,
  ]);
  if (placeholders.length > 0) {
    return NextResponse.json(
      {
        success: false,
        error: `Unsubstituted placeholders detected: ${placeholders.join(
          ", ",
        )}. Fill in the Base topic / Market / ICP fields (or edit the queries) so no <...> placeholders remain.`,
      },
      { status: 400 },
    );
  }

  try {
    // 4. Create the project folder structure.
    const folders = await createProjectFolder(data.projectName);
    const results: StepResult[] = [];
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
    const pushEmpty = (channel: string, label: string, error: string) => {
      results.push({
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
    };

    // 5. Save metadata (all channel-specific inputs).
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
      limit: data.limit,
      channels,
      exaQueries,
      exaFetchUrls,
      redditQueries,
      redditSubreddit: data.redditSubreddit,
      twitterQueries,
      twitterAccounts,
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

    // Run one command, save its raw output, and record a step result.
    const executeStep = async (params: {
      channel: string;
      label: string;
      spec: CommandSpec;
      rawFileName: string;
      timeoutMs?: number;
      failureHint?: (res: CommandResult) => string | undefined;
    }): Promise<CommandResult> => {
      const res = await runCommand(params.spec, {
        timeoutMs: params.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });
      const abs = await saveRaw(params.rawFileName, formatRawFile(res));

      results.push({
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
        warning: res.success
          ? undefined
          : res.notFound
            ? res.error
            : params.failureHint?.(res),
      });
      return res;
    };

    const openCliHint = (res: CommandResult) =>
      res.notFound
        ? res.error
        : "OpenCLI failed. Make sure Chrome is open, the OpenCLI extension is connected, and `opencli doctor` passes.";
    const githubHint = (res: CommandResult) =>
      res.notFound
        ? res.error
        : "GitHub CLI returned an error. Make sure you are authenticated (run `gh auth login`).";
    const exaHint = (res: CommandResult) =>
      res.notFound
        ? res.error
        : 'Exa/mcporter failed. Test manually with: mcporter call exa.web_search_exa query="test" numResults=3';

    // 6. Run selected channels sequentially in a stable order.
    if (channels.includes("exa")) {
      if (exaQueries.length === 0) {
        pushEmpty("exa", CHANNEL_LABELS.exa, "No Exa queries provided.");
      }
      for (let i = 0; i < exaQueries.length; i++) {
        await executeStep({
          channel: `exa-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.exa} #${i + 1}: ${exaQueries[i]}`,
          spec: buildExa(exaQueries[i], data.limit),
          rawFileName: `exa-${pad(i + 1)}.txt`,
          failureHint: exaHint,
        });
      }
      for (let i = 0; i < exaFetchUrls.length; i++) {
        await executeStep({
          channel: `exa-fetch-${pad(i + 1)}`,
          label: `Exa Fetch #${i + 1}: ${exaFetchUrls[i]}`,
          spec: buildExaFetch(exaFetchUrls[i]),
          rawFileName: `exa-fetch-${pad(i + 1)}.txt`,
          failureHint: (res) =>
            res.notFound
              ? res.error
              : "Exa web_fetch_exa is not available — read these URLs with the Webpage Reader instead.",
        });
      }
    }

    if (channels.includes("reddit")) {
      if (redditQueries.length === 0) {
        pushEmpty("reddit", CHANNEL_LABELS.reddit, "No Reddit queries provided.");
      }
      for (let i = 0; i < redditQueries.length; i++) {
        await executeStep({
          channel: `reddit-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.reddit} #${i + 1}: ${redditQueries[i]}`,
          spec: buildReddit(redditQueries[i]),
          rawFileName: `reddit-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        });
      }
    }

    if (channels.includes("twitter")) {
      if (twitterQueries.length === 0) {
        pushEmpty("twitter", CHANNEL_LABELS.twitter, "No Twitter/X queries provided.");
      }
      for (let i = 0; i < twitterQueries.length; i++) {
        await executeStep({
          channel: `twitter-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.twitter} #${i + 1}: ${twitterQueries[i]}`,
          spec: buildTwitter(twitterQueries[i]),
          rawFileName: `twitter-${pad(i + 1)}.yaml`,
          failureHint: openCliHint,
        });
      }
    }

    if (channels.includes("github_repos")) {
      if (githubRepoQueries.length === 0) {
        pushEmpty("github_repos", CHANNEL_LABELS.github_repos, "No GitHub repo queries provided.");
      }
      for (let i = 0; i < githubRepoQueries.length; i++) {
        await executeStep({
          channel: `github_repos-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.github_repos} #${i + 1}: ${githubRepoQueries[i]}`,
          spec: buildGithubRepos(githubRepoQueries[i], data.limit),
          rawFileName: `github-repos-${pad(i + 1)}.txt`,
          failureHint: githubHint,
        });
      }
    }

    if (channels.includes("github_code")) {
      if (githubCodeQueries.length === 0) {
        pushEmpty("github_code", CHANNEL_LABELS.github_code, "No GitHub code queries provided.");
      }
      for (let i = 0; i < githubCodeQueries.length; i++) {
        await executeStep({
          channel: `github_code-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.github_code} #${i + 1}: ${githubCodeQueries[i]}`,
          spec: buildGithubCode(githubCodeQueries[i], data.limit),
          rawFileName: `github-code-${pad(i + 1)}.txt`,
          failureHint: githubHint,
        });
      }
    }

    // GitHub repo view + issues run when a repo is supplied and a GitHub
    // channel is active. (The issue keyword is saved to metadata + prompts only.)
    if (githubRepo && (channels.includes("github_repos") || channels.includes("github_code"))) {
      await executeStep({
        channel: "github_repo_view",
        label: "GitHub Repo View",
        spec: buildGithubRepoView(githubRepo),
        rawFileName: "github-repo-view.txt",
        failureHint: githubHint,
      });
      await executeStep({
        channel: "github_issues",
        label: "GitHub Issues",
        spec: buildGithubIssues(githubRepo),
        rawFileName: "github-issues.txt",
        failureHint: githubHint,
      });
    }

    if (channels.includes("webpage")) {
      if (webpageUrls.length === 0) {
        pushEmpty("webpage", CHANNEL_LABELS.webpage, "No webpage URLs provided. Add one URL per line.");
      }
      for (let i = 0; i < webpageUrls.length; i++) {
        const url = webpageUrls[i];
        const rawLabel = (data.webpageLabels[i] ?? "").trim() || data.webpagePurpose;
        const safe = rawLabel ? slugify(rawLabel) : "";
        const fileName = safe
          ? `webpage-${pad(i + 1)}-${safe}.md`
          : `webpage-${pad(i + 1)}.md`;
        await executeStep({
          channel: `webpage-${pad(i + 1)}`,
          label: `${CHANNEL_LABELS.webpage} #${i + 1}${rawLabel ? ` (${rawLabel})` : ""}: ${url}`,
          spec: buildWebpage(url),
          rawFileName: fileName,
          timeoutMs: WEBPAGE_TIMEOUT_MS,
          failureHint: (res) =>
            res.notFound
              ? res.error
              : "curl.exe failed or the Jina reader (r.jina.ai) was unreachable.",
        });
      }
    }

    if (channels.includes("youtube")) {
      if (youtubeUrls.length === 0) {
        pushEmpty("youtube", CHANNEL_LABELS.youtube, "No YouTube URLs provided. Add one URL per line.");
      } else {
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

          const logAbs = await saveRaw(
            `youtube-${pad(i + 1)}.log`,
            `# url: ${url}\n${formatRawFile(res)}`,
          );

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

          results.push({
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
          });
        }

        // Clean every downloaded .vtt into clean/*.txt.
        const transcripts = await cleanYoutubeTranscripts(folders.raw, folders.clean);
        for (const t of transcripts) addFile(path.join(folders.clean, t.output));

        results.push({
          channel: "youtube_transcripts",
          label: "YouTube Transcript Cleanup",
          command: "(internal) clean .vtt -> .txt",
          success: transcripts.length > 0,
          exitCode: null,
          durationMs: 0,
          stdoutPreview:
            transcripts.length > 0
              ? transcripts
                  .map((t) => `clean/${t.output} — ${t.lines} lines, ${t.chars} chars`)
                  .join("\n")
              : "",
          stderrPreview: "",
          error:
            transcripts.length > 0
              ? undefined
              : "No transcripts were produced. The videos may not have captions in the requested language(s).",
        });
      }
    }

    // 7. Generate the analysis prompts (master + 3 task-specific) and save them.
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

    return NextResponse.json({
      success: true,
      folder: folders.root,
      results,
      files,
      // `generatedAnalysisPrompt` kept for backwards compatibility.
      generatedAnalysisPrompt: masterPrompt,
      prompts: {
        master: masterPrompt,
        strategy: strategyPrompt,
        coldEmail: coldEmailPrompt,
        creativeHooks: creativeHooksPrompt,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        success: false,
        error: `Research run failed: ${message}`,
      },
      { status: 500 },
    );
  }
}
