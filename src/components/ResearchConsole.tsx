"use client";

import { useEffect, useRef, useState } from "react";
import {
  RESEARCH_MODES,
  SERVICE_FOCUS,
  WEBPAGE_PURPOSES,
  YOUTUBE_PURPOSES,
  EXA_PRESETS,
  REDDIT_PRESETS,
  TWITTER_PRESETS,
  LINKEDIN_PRESETS,
  INSTAGRAM_PRESETS,
  FACEBOOK_PRESETS,
  YOUTUBE_SEARCH_PRESETS,
  HACKERNEWS_PRESETS,
  NEWS_PRESETS,
  GITHUB_PRESETS,
  CHANNEL_GUIDE,
  interpolate,
  generateChannelInputs,
  recommendedPrompt,
  type Preset,
} from "@/lib/researchModes";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { inputClass, labelClass } from "@/components/ui";
import CopyablePrompt from "@/components/CopyablePrompt";
import EasyModeCards from "@/components/EasyModeCards";
import SetupWizard from "@/components/SetupWizard";
import { BrandMark } from "@/components/Brand";
import { useToast } from "@/components/Toaster";
import { useHealth } from "@/hooks/useHealth";
import { FORM_KEY } from "@/lib/researchForm";
import { readSse } from "@/lib/sse";
import { suggestProjectName, type JobPreset } from "@/lib/jobPresets";
// (job card list lives in EasyModeCards; only the preset type + namer are used here)

type CardId =
  | "exa"
  | "reddit"
  | "twitter"
  | "linkedin"
  | "instagram"
  | "facebook"
  | "hackernews"
  | "news"
  | "rss"
  | "youtube"
  | "github"
  | "webpage";

const DEFAULT_SELECTED: Record<CardId, boolean> = {
  exa: true,
  reddit: false,
  twitter: false,
  linkedin: false,
  instagram: false,
  facebook: false,
  hackernews: false,
  news: false,
  rss: false,
  youtube: false,
  github: false,
  webpage: false,
};

/** Plain-language names per channel card (the "job", not the tool). */
const CARD_PLAIN: Record<CardId, string> = {
  exa: "Web research",
  reddit: "Customer complaints",
  twitter: "Operator opinions",
  linkedin: "Decision-makers & posts (LinkedIn)",
  instagram: "Instagram (local & creative)",
  facebook: "Facebook (local & pages)",
  hackernews: "Founder & technical discussion",
  news: "Recent market & news",
  rss: "Monitor feeds (RSS)",
  youtube: "Learn from videos",
  github: "Technical / open-source",
  webpage: "Read exact websites",
};

/** The CLI tool each card depends on (health-check key). */
const CARD_TOOL: Record<CardId, string> = {
  exa: "mcporter",
  reddit: "opencli",
  twitter: "opencli",
  linkedin: "opencli",
  instagram: "opencli",
  facebook: "opencli",
  hackernews: "curl.exe",
  news: "curl.exe",
  rss: "curl.exe",
  youtube: "yt-dlp",
  github: "gh",
  webpage: "curl.exe",
};

/** Channel card order (used by the Basic compact list). */
const CARD_ORDER: CardId[] = [
  "exa",
  "reddit",
  "twitter",
  "linkedin",
  "instagram",
  "facebook",
  "hackernews",
  "news",
  "rss",
  "github",
  "webpage",
  "youtube",
];

/** Tools shown in the compact status strip (plain labels). */
const HEALTH_STRIP: { tool: string; label: string }[] = [
  { tool: "mcporter", label: "Web research" },
  { tool: "opencli", label: "Reddit/X/LinkedIn" },
  { tool: "gh", label: "GitHub" },
  { tool: "curl.exe", label: "Web/News" },
  { tool: "yt-dlp", label: "YouTube" },
  { tool: "ollama", label: "Local AI" },
];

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

interface RunPrompts {
  master: string;
  strategy: string;
  coldEmail: string;
  creativeHooks: string;
}

interface RunResponse {
  success: boolean;
  folder?: string;
  results?: StepResult[];
  files?: string[];
  prompts?: RunPrompts;
  generatedAnalysisPrompt?: string;
  error?: string;
  details?: string[];
}

interface AutopilotResultUI {
  folder?: string;
  projectId?: string;
  results?: StepResult[];
  warnings?: string[];
  analysisSaved?: boolean;
  model?: string;
  finalReportPath?: string;
  finalReportContent?: string;
}

function splitLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

// Rejected before sending: leftover template placeholders.
const PLACEHOLDER_RE = /<(topic|market|icp|service|location)>/i;

function PresetChips({ presets, onPick }: { presets: Preset[]; onPick: (template: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {presets.map((p) => (
        <button
          key={p.label}
          type="button"
          onClick={() => onPick(p.template)}
          className="rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-300 transition hover:bg-zinc-700"
        >
          + {p.label}
        </button>
      ))}
    </div>
  );
}

function HealthDot({ ready }: { ready: boolean | null }) {
  const cls =
    ready === null ? "bg-zinc-600" : ready ? "bg-emerald-400" : "bg-amber-400";
  const title = ready === null ? "Checking tool…" : ready ? "Tool ready" : "Tool not detected";
  return <span title={title} className={`h-2 w-2 shrink-0 rounded-full ${cls}`} />;
}

function ChannelCard({
  cardId,
  selected,
  onToggle,
  health,
  children,
}: {
  cardId: CardId;
  selected: boolean;
  onToggle: () => void;
  health?: { ready: boolean | null; warning?: string };
  children: React.ReactNode;
}) {
  const guide = CHANNEL_GUIDE[cardId];
  return (
    <div
      className={`rounded-xl border ${
        selected ? "border-indigo-500/60 bg-indigo-950/10" : "border-zinc-800 bg-zinc-900/40"
      }`}
    >
      <label className="flex cursor-pointer items-start gap-3 p-4">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          className="mt-1 h-4 w-4 accent-indigo-500"
        />
        <span className="flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-semibold">
              {health && <HealthDot ready={health.ready} />}
              {CARD_PLAIN[cardId]}
              <span className="text-xs font-normal text-zinc-500">({guide.title})</span>
            </span>
            <span className="text-xs text-zinc-500">{selected ? "expanded" : "click to enable"}</span>
          </span>
          <span className="mt-1 block text-xs text-zinc-400">{guide.purpose}</span>
          {selected && health && health.ready === false && health.warning && (
            <span className="mt-1 block text-xs text-amber-400">{health.warning}</span>
          )}
        </span>
      </label>
      {selected && <div className="space-y-3 border-t border-zinc-800 p-4">{children}</div>}
    </div>
  );
}

export default function ResearchConsole() {
  // Research setup
  const [projectName, setProjectName] = useState("");
  const [researchMode, setResearchMode] = useState("niche_validation");
  const [baseTopic, setBaseTopic] = useState("");
  const [market, setMarket] = useState("");
  const [icp, setIcp] = useState("");
  const [exclusions, setExclusions] = useState("");
  const [notes, setNotes] = useState("");
  const [limit, setLimit] = useState("8");
  const [recency, setRecency] = useState("any");
  const [serviceFocus, setServiceFocus] = useState<Record<string, boolean>>({});

  // Channel selection (card-level)
  const [selected, setSelected] = useState<Record<CardId, boolean>>(DEFAULT_SELECTED);

  // Channel inputs
  const [exaQueriesText, setExaQueriesText] = useState("");
  const [exaFetchUrlsText, setExaFetchUrlsText] = useState("");
  const [redditQueriesText, setRedditQueriesText] = useState("");
  const [redditSubreddit, setRedditSubreddit] = useState("");
  const [redditPostUrlsText, setRedditPostUrlsText] = useState("");
  const [redditSubredditsText, setRedditSubredditsText] = useState("");
  const [twitterQueriesText, setTwitterQueriesText] = useState("");
  const [twitterAccountsText, setTwitterAccountsText] = useState("");
  const [twitterThreadUrlsText, setTwitterThreadUrlsText] = useState("");
  const [linkedinPeopleQueriesText, setLinkedinPeopleQueriesText] = useState("");
  const [linkedinPostUrlsText, setLinkedinPostUrlsText] = useState("");
  const [instagramSearchQueriesText, setInstagramSearchQueriesText] = useState("");
  const [instagramUsernamesText, setInstagramUsernamesText] = useState("");
  const [facebookSearchQueriesText, setFacebookSearchQueriesText] = useState("");
  const [hackerNewsQueriesText, setHackerNewsQueriesText] = useState("");
  const [newsQueriesText, setNewsQueriesText] = useState("");
  const [rssUrlsText, setRssUrlsText] = useState("");
  const [youtubeSearchQueriesText, setYoutubeSearchQueriesText] = useState("");
  const [githubRepoQueriesText, setGithubRepoQueriesText] = useState("");
  const [githubCodeQueriesText, setGithubCodeQueriesText] = useState("");
  const [githubRepo, setGithubRepo] = useState("");
  const [githubIssueKeyword, setGithubIssueKeyword] = useState("");
  const [webpageUrlsText, setWebpageUrlsText] = useState("");
  const [webpagePurpose, setWebpagePurpose] = useState(WEBPAGE_PURPOSES[0]);
  const [webpageLabelsText, setWebpageLabelsText] = useState("");
  const [youtubeUrlsText, setYoutubeUrlsText] = useState("");
  const [youtubeLanguage, setYoutubeLanguage] = useState("en-orig,en");
  const [youtubePurpose, setYoutubePurpose] = useState(YOUTUBE_PURPOSES[0]);
  const [youtubeNotes, setYoutubeNotes] = useState("");

  const [genHints, setGenHints] = useState<{ webpage?: string; youtube?: string; linkedin?: string }>({});

  // Easy Mode: selected job + Basic/Advanced channel view.
  const [selectedJob, setSelectedJob] = useState<string | null>(null);
  const [channelView, setChannelView] = useState<"basic" | "advanced">("basic");

  // Run
  const [run, setRun] = useState<RunResponse | null>(null);
  const [runLoading, setRunLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Live progress while a run streams (Server-Sent Events).
  const [liveResults, setLiveResults] = useState<StepResult[]>([]);
  const [liveFolder, setLiveFolder] = useState<string | null>(null);

  // Autopilot (research -> source pack + local analysis -> final report).
  const [autopilotLoading, setAutopilotLoading] = useState(false);
  const [autopilotStage, setAutopilotStage] = useState<string | null>(null);
  const [autopilotResult, setAutopilotResult] = useState<AutopilotResultUI | null>(null);
  const [copiedBest, setCopiedBest] = useState(false);

  const toast = useToast();
  const router = useRouter();
  const { toolStatus } = useHealth();

  // Health for a channel card (maps card -> CLI tool -> health status).
  const cardHealth = (cardId: CardId): { ready: boolean | null; warning?: string } => {
    const status = toolStatus(CARD_TOOL[cardId]);
    return { ready: status ? status.available : null, warning: status?.warning };
  };

  // ---- Form persistence (localStorage) ----
  const formJson = JSON.stringify({
    projectName,
    researchMode,
    baseTopic,
    market,
    icp,
    exclusions,
    notes,
    limit,
    recency,
    serviceFocus,
    selected,
    exaQueriesText,
    exaFetchUrlsText,
    redditQueriesText,
    redditSubreddit,
    redditPostUrlsText,
    redditSubredditsText,
    twitterQueriesText,
    twitterAccountsText,
    twitterThreadUrlsText,
    linkedinPeopleQueriesText,
    linkedinPostUrlsText,
    instagramSearchQueriesText,
    instagramUsernamesText,
    facebookSearchQueriesText,
    hackerNewsQueriesText,
    newsQueriesText,
    rssUrlsText,
    youtubeSearchQueriesText,
    githubRepoQueriesText,
    githubCodeQueriesText,
    githubRepo,
    githubIssueKeyword,
    webpageUrlsText,
    webpagePurpose,
    webpageLabelsText,
    youtubeUrlsText,
    youtubeLanguage,
    youtubePurpose,
    youtubeNotes,
  });
  const skipSave = useRef(true);
  useEffect(() => {
    // Skip the first commit (mount defaults) so we never clobber a saved form.
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    try {
      localStorage.setItem(FORM_KEY, formJson);
    } catch {
      // ignore storage errors (private mode / quota)
    }
  }, [formJson]);

  function applySavedForm(f: Record<string, unknown>) {
    const str = (k: string, set: (v: string) => void) => {
      if (typeof f[k] === "string") set(f[k] as string);
    };
    str("projectName", setProjectName);
    str("researchMode", setResearchMode);
    str("baseTopic", setBaseTopic);
    str("market", setMarket);
    str("icp", setIcp);
    str("exclusions", setExclusions);
    str("notes", setNotes);
    str("limit", setLimit);
    str("recency", setRecency);
    str("redditSubreddit", setRedditSubreddit);
    str("githubRepo", setGithubRepo);
    str("githubIssueKeyword", setGithubIssueKeyword);
    str("webpagePurpose", setWebpagePurpose);
    str("youtubeLanguage", setYoutubeLanguage);
    str("youtubePurpose", setYoutubePurpose);
    str("youtubeNotes", setYoutubeNotes);
    str("exaQueriesText", setExaQueriesText);
    str("exaFetchUrlsText", setExaFetchUrlsText);
    str("redditQueriesText", setRedditQueriesText);
    str("redditPostUrlsText", setRedditPostUrlsText);
    str("redditSubredditsText", setRedditSubredditsText);
    str("twitterQueriesText", setTwitterQueriesText);
    str("twitterAccountsText", setTwitterAccountsText);
    str("twitterThreadUrlsText", setTwitterThreadUrlsText);
    str("linkedinPeopleQueriesText", setLinkedinPeopleQueriesText);
    str("linkedinPostUrlsText", setLinkedinPostUrlsText);
    str("instagramSearchQueriesText", setInstagramSearchQueriesText);
    str("instagramUsernamesText", setInstagramUsernamesText);
    str("facebookSearchQueriesText", setFacebookSearchQueriesText);
    str("hackerNewsQueriesText", setHackerNewsQueriesText);
    str("newsQueriesText", setNewsQueriesText);
    str("rssUrlsText", setRssUrlsText);
    str("youtubeSearchQueriesText", setYoutubeSearchQueriesText);
    str("githubRepoQueriesText", setGithubRepoQueriesText);
    str("githubCodeQueriesText", setGithubCodeQueriesText);
    str("webpageUrlsText", setWebpageUrlsText);
    str("webpageLabelsText", setWebpageLabelsText);
    str("youtubeUrlsText", setYoutubeUrlsText);
    if (f.serviceFocus && typeof f.serviceFocus === "object") {
      setServiceFocus(f.serviceFocus as Record<string, boolean>);
    }
    if (f.selected && typeof f.selected === "object") {
      setSelected(f.selected as Record<CardId, boolean>);
    }
  }

  function clearForm() {
    try {
      localStorage.removeItem(FORM_KEY);
    } catch {
      // ignore
    }
    setProjectName("");
    setBaseTopic("");
    setMarket("");
    setIcp("");
    setExclusions("");
    setNotes("");
    setRecency("any");
    setExaQueriesText("");
    setExaFetchUrlsText("");
    setRedditQueriesText("");
    setRedditSubreddit("");
    setRedditPostUrlsText("");
    setRedditSubredditsText("");
    setTwitterQueriesText("");
    setTwitterAccountsText("");
    setTwitterThreadUrlsText("");
    setLinkedinPeopleQueriesText("");
    setLinkedinPostUrlsText("");
    setInstagramSearchQueriesText("");
    setInstagramUsernamesText("");
    setFacebookSearchQueriesText("");
    setHackerNewsQueriesText("");
    setNewsQueriesText("");
    setRssUrlsText("");
    setYoutubeSearchQueriesText("");
    setGithubRepoQueriesText("");
    setGithubCodeQueriesText("");
    setGithubRepo("");
    setGithubIssueKeyword("");
    setWebpageUrlsText("");
    setWebpageLabelsText("");
    setYoutubeUrlsText("");
    setYoutubeNotes("");
    setServiceFocus({});
    setSelected(DEFAULT_SELECTED);
    setGenHints({});
    setFormError(null);
    toast("Form cleared", "info");
  }

  // Restore the saved form, or seed defaults from settings on first use.
  useEffect(() => {
    const init = async () => {
      let saved: Record<string, unknown> | null = null;
      try {
        const raw = localStorage.getItem(FORM_KEY);
        if (raw) saved = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        saved = null;
      }
      if (saved) {
        applySavedForm(saved);
        return;
      }
      try {
        const res = await fetch("/api/settings");
        const data: { config?: { defaultLimit: number; defaultSubLangs: string } } =
          await res.json();
        if (data?.config) {
          setLimit(String(data.config.defaultLimit));
          setYoutubeLanguage(data.config.defaultSubLangs);
        }
      } catch {
        // ignore — keep built-in defaults
      }
    };
    void init();
  }, []);

  function toggleCard(id: CardId) {
    setSelected((prev) => ({ ...prev, [id]: !prev[id] }));
  }
  function toggleService(id: string) {
    setServiceFocus((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  // Append a preset query (interpolated with the current topic/market).
  function appendQuery(current: string, setter: (v: string) => void, template: string) {
    const line = interpolate(template, baseTopic.trim(), market.trim());
    if (!line) return;
    const lines = splitLines(current);
    if (lines.includes(line)) return;
    setter([...lines, line].join("\n"));
  }

  function generateInputs(modeOverride?: string, servicesOverride?: string[]) {
    if (!baseTopic.trim()) {
      setFormError("Enter a base topic / client / niche before generating suggestions.");
      return;
    }
    setFormError(null);
    const services =
      servicesOverride ?? SERVICE_FOCUS.filter((s) => serviceFocus[s.id]).map((s) => s.id);
    const g = generateChannelInputs(modeOverride ?? researchMode, {
      topic: baseTopic.trim(),
      market: market.trim(),
      icp: icp.trim(),
      services,
      exclusions: exclusions.trim(),
    });

    setExaQueriesText(g.exaQueries.join("\n"));
    setRedditQueriesText(g.redditQueries.join("\n"));
    setTwitterQueriesText(g.twitterQueries.join("\n"));
    setLinkedinPeopleQueriesText(g.linkedinPeopleQueries.join("\n"));
    setInstagramSearchQueriesText(g.instagramSearchQueries.join("\n"));
    setFacebookSearchQueriesText(g.facebookSearchQueries.join("\n"));
    setYoutubeSearchQueriesText(g.youtubeSearchQueries.join("\n"));
    setHackerNewsQueriesText(g.hackerNewsQueries.join("\n"));
    setNewsQueriesText(g.newsQueries.join("\n"));
    setGithubRepoQueriesText(g.githubRepoQueries.join("\n"));
    setGithubCodeQueriesText(g.githubCodeQueries.join("\n"));
    setGenHints({ webpage: g.webpageHint, youtube: g.youtubeHint, linkedin: g.linkedinPostsHint });

    // Map channel ids (some grouped under one card) to the card selection.
    const CHANNEL_TO_CARD: Record<string, CardId> = {
      exa: "exa",
      reddit: "reddit",
      reddit_read: "reddit",
      reddit_subreddit: "reddit",
      twitter: "twitter",
      twitter_user: "twitter",
      twitter_thread: "twitter",
      linkedin_people: "linkedin",
      linkedin_posts: "linkedin",
      instagram_search: "instagram",
      instagram_user: "instagram",
      facebook_search: "facebook",
      hackernews: "hackernews",
      news: "news",
      rss: "rss",
      youtube: "youtube",
      youtube_search: "youtube",
      github_repos: "github",
      github_code: "github",
      webpage: "webpage",
    };
    setSelected((prev) => {
      const next = { ...prev };
      for (const c of g.channels) {
        const card = CHANNEL_TO_CARD[c];
        if (card) next[card] = true;
      }
      return next;
    });
  }

  // Easy Mode: a job card preselects mode + services + limit + recommended defaults.
  function applyJob(preset: JobPreset) {
    if (preset.route) {
      router.push(preset.route);
      return;
    }
    setSelectedJob(preset.id);
    setResearchMode(preset.mode);
    setLimit(String(preset.limit));
    const sf: Record<string, boolean> = {};
    for (const s of preset.services) sf[s] = true;
    setServiceFocus(sf);
    if (!projectName.trim()) setProjectName(suggestProjectName(preset.id, baseTopic, market));
    setFormError(null);
    // If we already have a topic, fill the channels straight away.
    if (baseTopic.trim()) generateInputs(preset.mode, preset.services);
  }

  function selectedChannels(): string[] {
    const ch: string[] = [];
    if (selected.exa) ch.push("exa");
    if (selected.reddit) {
      const q = splitLines(redditQueriesText);
      const posts = splitLines(redditPostUrlsText);
      const subs = splitLines(redditSubredditsText);
      if (q.length) ch.push("reddit");
      if (posts.length) ch.push("reddit_read");
      if (subs.length) ch.push("reddit_subreddit");
      // Nothing specific — default to a topic search.
      if (q.length === 0 && posts.length === 0 && subs.length === 0) ch.push("reddit");
    }
    if (selected.twitter) {
      const q = splitLines(twitterQueriesText);
      const users = splitLines(twitterAccountsText);
      const threads = splitLines(twitterThreadUrlsText);
      if (q.length) ch.push("twitter");
      if (users.length) ch.push("twitter_user");
      if (threads.length) ch.push("twitter_thread");
      if (q.length === 0 && users.length === 0 && threads.length === 0) ch.push("twitter");
    }
    if (selected.linkedin) {
      const peopleQ = splitLines(linkedinPeopleQueriesText);
      const postUrls = splitLines(linkedinPostUrlsText);
      if (peopleQ.length === 0 && postUrls.length === 0) {
        // Nothing typed yet — default to people search (falls back to the topic).
        ch.push("linkedin_people");
      } else {
        if (peopleQ.length) ch.push("linkedin_people");
        if (postUrls.length) ch.push("linkedin_posts");
      }
    }
    if (selected.instagram) {
      const q = splitLines(instagramSearchQueriesText);
      const users = splitLines(instagramUsernamesText);
      if (users.length) ch.push("instagram_user");
      if (q.length) ch.push("instagram_search");
      // Default to a topic search when only the card is on.
      if (q.length === 0 && users.length === 0) ch.push("instagram_search");
    }
    if (selected.facebook) ch.push("facebook_search");
    if (selected.hackernews) ch.push("hackernews");
    if (selected.news) ch.push("news");
    if (selected.rss) ch.push("rss");
    if (selected.youtube) {
      const urls = splitLines(youtubeUrlsText);
      const searchQ = splitLines(youtubeSearchQueriesText);
      if (searchQ.length) ch.push("youtube_search");
      if (urls.length) ch.push("youtube");
      // Keep the transcript channel so it emits the "no URLs" hint if nothing given.
      if (urls.length === 0 && searchQ.length === 0) ch.push("youtube");
    }
    if (selected.webpage) ch.push("webpage");
    if (selected.github) {
      const repoQ = splitLines(githubRepoQueriesText);
      const codeQ = splitLines(githubCodeQueriesText);
      if (repoQ.length === 0 && codeQ.length === 0) {
        ch.push("github_repos");
      } else {
        if (repoQ.length) ch.push("github_repos");
        if (codeQ.length) ch.push("github_code");
      }
    }
    return ch;
  }

  // Validate the form and assemble the request body shared by Run + Autopilot.
  // Sets `formError` and returns null when invalid.
  function buildRunPayload(): Record<string, unknown> | null {
    const channels = selectedChannels();
    if (!projectName.trim()) {
      setFormError("Project name is required.");
      return null;
    }
    if (channels.length === 0) {
      setFormError("Enable at least one research channel.");
      return null;
    }
    // Channels that run a topic-fallback search (need a base topic if they have no
    // explicit query). URL/handle-driven sub-channels are intentionally excluded.
    const SEARCH_CHANNELS = [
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
    const needsTopic = channels.some((c) => SEARCH_CHANNELS.includes(c));
    const hasChannelQueries =
      splitLines(exaQueriesText).length +
        splitLines(redditQueriesText).length +
        splitLines(twitterQueriesText).length +
        splitLines(linkedinPeopleQueriesText).length +
        splitLines(instagramSearchQueriesText).length +
        splitLines(facebookSearchQueriesText).length +
        splitLines(youtubeSearchQueriesText).length +
        splitLines(hackerNewsQueriesText).length +
        splitLines(newsQueriesText).length +
        splitLines(githubRepoQueriesText).length +
        splitLines(githubCodeQueriesText).length >
      0;
    if (needsTopic && !baseTopic.trim() && !hasChannelQueries) {
      setFormError(
        "Enter a base topic, or add per-channel queries, for the selected research channels.",
      );
      return null;
    }

    const placeholderValues = [
      baseTopic,
      market,
      icp,
      exclusions,
      exaQueriesText,
      exaFetchUrlsText,
      redditQueriesText,
      redditPostUrlsText,
      redditSubredditsText,
      twitterQueriesText,
      twitterThreadUrlsText,
      linkedinPeopleQueriesText,
      linkedinPostUrlsText,
      instagramSearchQueriesText,
      instagramUsernamesText,
      facebookSearchQueriesText,
      hackerNewsQueriesText,
      newsQueriesText,
      rssUrlsText,
      youtubeSearchQueriesText,
      githubRepoQueriesText,
      githubCodeQueriesText,
      webpageUrlsText,
      youtubeUrlsText,
      githubRepo,
    ];
    if (placeholderValues.some((v) => PLACEHOLDER_RE.test(v))) {
      setFormError(
        "Unsubstituted placeholders like <topic> or <market> are still present. Replace them with real values before running.",
      );
      return null;
    }

    return {
      projectName: projectName.trim(),
      researchMode,
      baseTopic: baseTopic.trim(),
      query: baseTopic.trim(),
      market: market.trim(),
      icp: icp.trim(),
      serviceFocus: SERVICE_FOCUS.filter((s) => serviceFocus[s.id]).map((s) => s.id),
      exclusions: exclusions.trim(),
      notes: notes.trim(),
      recency,
      limit: Number(limit) || 8,
      channels,
      exaQueries: splitLines(exaQueriesText),
      exaFetchUrls: splitLines(exaFetchUrlsText),
      redditQueries: splitLines(redditQueriesText),
      redditSubreddit: redditSubreddit.trim(),
      redditPostUrls: splitLines(redditPostUrlsText),
      redditSubreddits: splitLines(redditSubredditsText),
      twitterQueries: splitLines(twitterQueriesText),
      twitterAccounts: splitLines(twitterAccountsText),
      twitterThreadUrls: splitLines(twitterThreadUrlsText),
      linkedinPeopleQueries: splitLines(linkedinPeopleQueriesText),
      linkedinPostUrls: splitLines(linkedinPostUrlsText),
      instagramSearchQueries: splitLines(instagramSearchQueriesText),
      instagramUsernames: splitLines(instagramUsernamesText),
      facebookSearchQueries: splitLines(facebookSearchQueriesText),
      hackerNewsQueries: splitLines(hackerNewsQueriesText),
      newsQueries: splitLines(newsQueriesText),
      rssUrls: splitLines(rssUrlsText),
      youtubeSearchQueries: splitLines(youtubeSearchQueriesText),
      githubRepoQueries: splitLines(githubRepoQueriesText),
      githubCodeQueries: splitLines(githubCodeQueriesText),
      githubRepo: githubRepo.trim(),
      githubIssueKeyword: githubIssueKeyword.trim(),
      webpageUrls: splitLines(webpageUrlsText),
      webpagePurpose,
      webpageLabels: splitLines(webpageLabelsText),
      youtubeUrls: splitLines(youtubeUrlsText),
      youtubeLanguage: youtubeLanguage.trim() || "en-orig,en",
      youtubePurpose,
      youtubeNotes: youtubeNotes.trim(),
    };
  }

  async function runResearch() {
    setFormError(null);
    setRun(null);
    setAutopilotResult(null);
    const payload = buildRunPayload();
    if (!payload) return;

    setRunLoading(true);
    setRun(null);
    setLiveResults([]);
    setLiveFolder(null);
    try {
      const res = await fetch("/api/research/run/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        setFormError(data?.error ?? "Research run failed.");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n\n")) >= 0) {
          const raw = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 2);
          if (!raw.startsWith("data:")) continue;
          const event = JSON.parse(raw.slice(5).trim()) as {
            type: string;
            folder?: string;
            result?: StepResult;
            results?: StepResult[];
            files?: string[];
            prompts?: RunResponse["prompts"];
            generatedAnalysisPrompt?: string;
            error?: string;
          };
          if (event.type === "folder") {
            setLiveFolder(event.folder ?? null);
          } else if (event.type === "step" && event.result) {
            const step = event.result;
            setLiveResults((prev) => [...prev, step]);
          } else if (event.type === "done") {
            setRun({
              success: true,
              folder: event.folder,
              results: event.results,
              files: event.files,
              prompts: event.prompts,
              generatedAnalysisPrompt: event.generatedAnalysisPrompt,
            });
            toast(`Research complete — ${event.results?.length ?? 0} steps`, "success");
          } else if (event.type === "error") {
            setFormError(event.error ?? "Research run failed.");
            toast("Research run failed", "error");
          }
        }
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Research run failed.");
      toast("Research run failed", "error");
    } finally {
      setRunLoading(false);
    }
  }

  // Autopilot: research -> source pack + local analysis -> final report, one shot.
  async function runAutopilot() {
    setFormError(null);
    setRun(null);
    setAutopilotResult(null);
    const payload = buildRunPayload();
    if (!payload) return;

    setAutopilotLoading(true);
    setAutopilotResult(null);
    setAutopilotStage(null);
    setLiveResults([]);
    setLiveFolder(null);
    try {
      const res = await fetch("/api/research/autopilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        setFormError(data?.error ?? "Autopilot failed.");
        return;
      }
      await readSse(res, (event) => {
        const type = event.type as string;
        if (type === "stage") {
          setAutopilotStage((event.message as string) ?? null);
        } else if (type === "folder") {
          setLiveFolder((event.folder as string) ?? null);
        } else if (type === "step" && event.result) {
          setLiveResults((prev) => [...prev, event.result as StepResult]);
        } else if (type === "done") {
          setAutopilotResult(event as AutopilotResultUI);
          setAutopilotStage(null);
          toast("Autopilot brief ready", "success");
        } else if (type === "error") {
          setFormError((event.error as string) ?? "Autopilot failed.");
          toast("Autopilot failed", "error");
        }
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Autopilot failed.");
      toast("Autopilot failed", "error");
    } finally {
      setAutopilotLoading(false);
    }
  }

  // Save the current form as a reusable watchlist entry (run later / on a schedule).
  async function saveToWatchlist() {
    const payload = buildRunPayload();
    if (!payload) return;
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: projectName.trim() || baseTopic.trim() || "Watch", payload }),
      });
      const data = await res.json();
      if (data?.success) toast("Saved to watchlist", "success");
      else toast(data?.error ?? "Could not save to watchlist", "error");
    } catch {
      toast("Could not save to watchlist", "error");
    }
  }

  // Copy the prompt that best fits the current research mode (no need to choose).
  async function copyBestPrompt() {
    if (!run?.prompts) return;
    const p = recommendedPrompt(researchMode);
    const key = p === "cold-email" ? "coldEmail" : p === "creative-hooks" ? "creativeHooks" : p;
    const text = run.prompts[key as keyof typeof run.prompts];
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBest(true);
      setTimeout(() => setCopiedBest(false), 2000);
      toast("Best prompt copied", "success");
    } catch {
      toast("Could not copy", "error");
    }
  }

  // Ctrl/Cmd+Enter runs research from anywhere on the page.
  const runRef = useRef(runResearch);
  useEffect(() => {
    runRef.current = runResearch;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void runRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Summary for the sticky run bar.
  const enabledCardCount = CARD_ORDER.filter((id) => selected[id]).length;
  const missingToolCount = [
    ...new Set(CARD_ORDER.filter((id) => selected[id]).map((id) => CARD_TOOL[id])),
  ].filter((t) => {
    const s = toolStatus(t);
    return s ? !s.available : false; // unknown (still loading) is not counted as missing
  }).length;

  // Project id of the just-finished run (for the Next Step deep links).
  const runProjectId = run?.folder ? run.folder.split(/[\\/]/).filter(Boolean).pop() ?? "" : "";

  return (
    <>
        {/* Header */}
        <header className="mb-6 border-b border-zinc-800 pb-6">
          <div className="flex items-center gap-3">
            <BrandMark className="h-9 w-9" />
            <h1 className="text-2xl font-semibold tracking-tight">Syncore Research Console</h1>
          </div>
          <p className="mt-2 text-sm text-zinc-400">
            Internal research command center for niche, client, and competitor intelligence.
            Local-only &middot; no login &middot; no database.
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            Use Exa for web facts, Reddit for pain points, Twitter/X for current operator takes,
            YouTube for long-form learning, GitHub for tools/code, and Webpage Reader for exact URLs.
          </p>
        </header>

        {/* First-run setup helper (shows only until dismissed / when something needs setup) */}
        <SetupWizard />

        {/* Easy Mode — pick a job */}
        <EasyModeCards selectedJob={selectedJob} onPick={applyJob} />

        {/* Compact tool status strip (auto-loads; full detail on Diagnostics) */}
        <section className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-3 text-xs">
          <span className="text-zinc-400">Tools:</span>
          {HEALTH_STRIP.map(({ tool, label }) => {
            const s = toolStatus(tool);
            return (
              <span key={tool} className="flex items-center gap-1.5 text-zinc-300">
                <HealthDot ready={s ? s.available : null} />
                {label}
              </span>
            );
          })}
          <Link href="/diagnostics" className="ml-auto text-indigo-300 hover:underline">
            Diagnostics →
          </Link>
        </section>

        {/* Research setup */}
        <section className="mb-6 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h2 className="mb-4 text-base font-semibold">Research Setup</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className={labelClass}>Project name</span>
              <input
                className={inputClass}
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. Dubai dental clinics"
              />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Research mode</span>
              <select
                className={inputClass}
                value={researchMode}
                onChange={(e) => setResearchMode(e.target.value)}
              >
                {RESEARCH_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Base topic / client / niche</span>
              <input
                className={inputClass}
                value={baseTopic}
                onChange={(e) => setBaseTopic(e.target.value)}
                placeholder="e.g. dental implants"
              />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Market / location</span>
              <input
                className={inputClass}
                value={market}
                onChange={(e) => setMarket(e.target.value)}
                placeholder="e.g. UAE, Dubai"
              />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Target customer / ICP</span>
              <input
                className={inputClass}
                value={icp}
                onChange={(e) => setIcp(e.target.value)}
                placeholder="e.g. clinic owners, 35-55"
              />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Result limit (1-20)</span>
              <input
                type="number"
                min={1}
                max={20}
                className={inputClass}
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
              />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Recency (News, Reddit subreddit, YouTube search)</span>
              <select className={inputClass} value={recency} onChange={(e) => setRecency(e.target.value)}>
                <option value="any">Any time</option>
                <option value="24h">Past 24 hours</option>
                <option value="week">Past week</option>
                <option value="month">Past month</option>
                <option value="year">Past year</option>
              </select>
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className={labelClass}>Exclusions</span>
              <input
                className={inputClass}
                value={exclusions}
                onChange={(e) => setExclusions(e.target.value)}
                placeholder="e.g. exclude local car wash services"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className={labelClass}>Notes</span>
              <textarea
                className={`${inputClass} min-h-[64px] resize-y`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional context for this research run"
              />
            </label>
          </div>

          {/* Service focus */}
          <div className="mt-5">
            <h3 className="mb-2 text-sm font-medium text-zinc-300">Syncore service focus</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {SERVICE_FOCUS.map((s) => (
                <label
                  key={s.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm transition ${
                    serviceFocus[s.id]
                      ? "border-indigo-500 bg-indigo-950/30"
                      : "border-zinc-800 bg-zinc-950 hover:border-zinc-700"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={!!serviceFocus[s.id]}
                    onChange={() => toggleService(s.id)}
                    className="h-4 w-4 accent-indigo-500"
                  />
                  {s.label}
                </label>
              ))}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => generateInputs()}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold transition hover:bg-emerald-500"
            >
              Generate Suggested Channel Inputs
            </button>
            <button
              type="button"
              onClick={clearForm}
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700"
            >
              Clear form
            </button>
            <span className="text-xs text-zinc-500">
              Fills each channel below from the selected mode &amp; focus (local templates, no AI).
            </span>
          </div>
        </section>

        {/* Channel cards */}
        <section className="mb-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Research Channels</h2>
            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900/40 p-1 text-xs">
              {(["basic", "advanced"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setChannelView(v)}
                  className={`rounded-md px-3 py-1 font-medium capitalize transition ${
                    channelView === v ? "bg-indigo-600 text-white" : "text-zinc-300 hover:bg-zinc-800"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          {channelView === "basic" && (
            <div className="space-y-2">
              <p className="text-xs text-zinc-400">
                Tick the sources to use (recommended ones are preselected by the job). Switch to
                Advanced to edit queries per source.
              </p>
              {CARD_ORDER.map((id) => {
                const h = cardHealth(id);
                return (
                  <label
                    key={id}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${
                      selected[id]
                        ? "border-indigo-500/60 bg-indigo-950/10"
                        : "border-zinc-800 bg-zinc-900/40"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected[id]}
                      onChange={() => toggleCard(id)}
                      className="h-4 w-4 accent-indigo-500"
                    />
                    <HealthDot ready={h.ready} />
                    <span className="flex-1">
                      <span className="text-sm font-medium">{CARD_PLAIN[id]}</span>
                      <span className="ml-2 text-xs text-zinc-500">({CHANNEL_GUIDE[id].title})</span>
                      {selected[id] && h.ready === false && h.warning && (
                        <span className="mt-0.5 block text-xs text-amber-400">{h.warning}</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {channelView === "advanced" && (
            <>
          {/* Exa */}
          <ChannelCard cardId="exa" selected={selected.exa} onToggle={() => toggleCard("exa")} health={cardHealth("exa")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.exa.whatToEnter}</p>
            <PresetChips
              presets={EXA_PRESETS}
              onPick={(t) => appendQuery(exaQueriesText, setExaQueriesText, t)}
            />
            <textarea
              className={`${inputClass} min-h-[110px] resize-y font-mono`}
              value={exaQueriesText}
              onChange={(e) => setExaQueriesText(e.target.value)}
              placeholder={"<topic> market trends <market>\n<topic> competitors <market>"}
            />
            <label className="space-y-1">
              <span className={labelClass}>
                Fetch URLs (read via Exa web_fetch_exa if available, else use Webpage Reader)
              </span>
              <textarea
                className={`${inputClass} min-h-[60px] resize-y font-mono`}
                value={exaFetchUrlsText}
                onChange={(e) => setExaFetchUrlsText(e.target.value)}
                placeholder={"https://example.com/article"}
              />
            </label>
          </ChannelCard>

          {/* Reddit */}
          <ChannelCard cardId="reddit" selected={selected.reddit} onToggle={() => toggleCard("reddit")} health={cardHealth("reddit")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.reddit.whatToEnter}</p>
            <PresetChips
              presets={REDDIT_PRESETS}
              onPick={(t) => appendQuery(redditQueriesText, setRedditQueriesText, t)}
            />
            <label className="space-y-1">
              <span className={labelClass}>Search queries (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[90px] resize-y font-mono`}
                value={redditQueriesText}
                onChange={(e) => setRedditQueriesText(e.target.value)}
                placeholder={"<topic> problems\n<topic> complaints"}
              />
            </label>
            <details className="text-xs">
              <summary className="cursor-pointer text-zinc-400">Go deeper — read threads & browse subreddits</summary>
              <div className="mt-2 space-y-3">
                <label className="space-y-1">
                  <span className={labelClass}>Post URLs / ids to read in full (thread + comments)</span>
                  <textarea
                    className={`${inputClass} min-h-[60px] resize-y font-mono`}
                    value={redditPostUrlsText}
                    onChange={(e) => setRedditPostUrlsText(e.target.value)}
                    placeholder={"https://www.reddit.com/r/PPC/comments/abc123/...\n1abc123"}
                  />
                </label>
                <label className="space-y-1">
                  <span className={labelClass}>Subreddits to browse — hot posts (one per line, no r/)</span>
                  <textarea
                    className={`${inputClass} min-h-[50px] resize-y font-mono`}
                    value={redditSubredditsText}
                    onChange={(e) => setRedditSubredditsText(e.target.value)}
                    placeholder={"PPC\nsmallbusiness"}
                  />
                </label>
              </div>
            </details>
          </ChannelCard>

          {/* Twitter */}
          <ChannelCard cardId="twitter" selected={selected.twitter} onToggle={() => toggleCard("twitter")} health={cardHealth("twitter")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.twitter.whatToEnter}</p>
            <PresetChips
              presets={TWITTER_PRESETS}
              onPick={(t) => appendQuery(twitterQueriesText, setTwitterQueriesText, t)}
            />
            <label className="space-y-1">
              <span className={labelClass}>Search queries (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[90px] resize-y font-mono`}
                value={twitterQueriesText}
                onChange={(e) => setTwitterQueriesText(e.target.value)}
                placeholder={"<topic> Google Ads mistakes\n<topic> ROAS"}
              />
            </label>
            <details className="text-xs">
              <summary className="cursor-pointer text-zinc-400">Go deeper — read specific accounts & threads</summary>
              <div className="mt-2 space-y-3">
                <label className="space-y-1">
                  <span className={labelClass}>Handles to read — their recent tweets (one per line)</span>
                  <textarea
                    className={`${inputClass} min-h-[60px] resize-y font-mono`}
                    value={twitterAccountsText}
                    onChange={(e) => setTwitterAccountsText(e.target.value)}
                    placeholder={"@handle1\n@handle2"}
                  />
                </label>
                <label className="space-y-1">
                  <span className={labelClass}>Thread URLs / tweet ids to read in full (one per line)</span>
                  <textarea
                    className={`${inputClass} min-h-[50px] resize-y font-mono`}
                    value={twitterThreadUrlsText}
                    onChange={(e) => setTwitterThreadUrlsText(e.target.value)}
                    placeholder={"https://x.com/user/status/1234567890"}
                  />
                </label>
              </div>
            </details>
          </ChannelCard>

          {/* Instagram */}
          <ChannelCard cardId="instagram" selected={selected.instagram} onToggle={() => toggleCard("instagram")} health={cardHealth("instagram")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.instagram.whatToEnter}</p>
            <p className="text-xs text-amber-400">
              Runs through your logged-in Instagram session in Chrome. Keep limits modest.
            </p>
            <PresetChips
              presets={INSTAGRAM_PRESETS}
              onPick={(t) => appendQuery(instagramSearchQueriesText, setInstagramSearchQueriesText, t)}
            />
            <label className="space-y-1">
              <span className={labelClass}>Search queries (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[70px] resize-y font-mono`}
                value={instagramSearchQueriesText}
                onChange={(e) => setInstagramSearchQueriesText(e.target.value)}
                placeholder={"<topic> <market>\nbest <topic> <market>"}
              />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Usernames to pull recent posts from (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[50px] resize-y font-mono`}
                value={instagramUsernamesText}
                onChange={(e) => setInstagramUsernamesText(e.target.value)}
                placeholder={"competitor_handle\nprospect_handle"}
              />
            </label>
          </ChannelCard>

          {/* Facebook */}
          <ChannelCard cardId="facebook" selected={selected.facebook} onToggle={() => toggleCard("facebook")} health={cardHealth("facebook")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.facebook.whatToEnter}</p>
            <p className="text-xs text-amber-400">
              Runs through your logged-in Facebook session in Chrome. Keep limits modest.
            </p>
            <PresetChips
              presets={FACEBOOK_PRESETS}
              onPick={(t) => appendQuery(facebookSearchQueriesText, setFacebookSearchQueriesText, t)}
            />
            <label className="space-y-1">
              <span className={labelClass}>Search queries (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[70px] resize-y font-mono`}
                value={facebookSearchQueriesText}
                onChange={(e) => setFacebookSearchQueriesText(e.target.value)}
                placeholder={"<topic> <market>\n<topic> group"}
              />
            </label>
          </ChannelCard>

          {/* LinkedIn */}
          <ChannelCard cardId="linkedin" selected={selected.linkedin} onToggle={() => toggleCard("linkedin")} health={cardHealth("linkedin")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.linkedin.whatToEnter}</p>
            <p className="text-xs text-amber-400">
              Runs through your logged-in LinkedIn session in Chrome. Keep limits modest — LinkedIn can
              rate-limit automated browsing.
            </p>
            {genHints.linkedin && <p className="text-xs text-amber-400">{genHints.linkedin}</p>}
            <PresetChips
              presets={LINKEDIN_PRESETS}
              onPick={(t) => appendQuery(linkedinPeopleQueriesText, setLinkedinPeopleQueriesText, t)}
            />
            <label className="space-y-1">
              <span className={labelClass}>People-search keywords (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[90px] resize-y font-mono`}
                value={linkedinPeopleQueriesText}
                onChange={(e) => setLinkedinPeopleQueriesText(e.target.value)}
                placeholder={"<topic> founder <market>\n<topic> head of marketing <market>"}
              />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Profile URLs to pull posts from (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[60px] resize-y font-mono`}
                value={linkedinPostUrlsText}
                onChange={(e) => setLinkedinPostUrlsText(e.target.value)}
                placeholder={"https://www.linkedin.com/in/some-handle/"}
              />
            </label>
          </ChannelCard>

          {/* Hacker News */}
          <ChannelCard
            cardId="hackernews"
            selected={selected.hackernews}
            onToggle={() => toggleCard("hackernews")}
            health={cardHealth("hackernews")}
          >
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.hackernews.whatToEnter}</p>
            <PresetChips
              presets={HACKERNEWS_PRESETS}
              onPick={(t) => appendQuery(hackerNewsQueriesText, setHackerNewsQueriesText, t)}
            />
            <textarea
              className={`${inputClass} min-h-[110px] resize-y font-mono`}
              value={hackerNewsQueriesText}
              onChange={(e) => setHackerNewsQueriesText(e.target.value)}
              placeholder={"<topic>\n<topic> alternative"}
            />
          </ChannelCard>

          {/* News */}
          <ChannelCard cardId="news" selected={selected.news} onToggle={() => toggleCard("news")} health={cardHealth("news")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.news.whatToEnter}</p>
            <PresetChips
              presets={NEWS_PRESETS}
              onPick={(t) => appendQuery(newsQueriesText, setNewsQueriesText, t)}
            />
            <textarea
              className={`${inputClass} min-h-[110px] resize-y font-mono`}
              value={newsQueriesText}
              onChange={(e) => setNewsQueriesText(e.target.value)}
              placeholder={"<topic>\n<topic> funding"}
            />
          </ChannelCard>

          {/* RSS */}
          <ChannelCard cardId="rss" selected={selected.rss} onToggle={() => toggleCard("rss")} health={cardHealth("rss")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.rss.whatToEnter}</p>
            <label className="space-y-1">
              <span className={labelClass}>Feed URLs (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[90px] resize-y font-mono`}
                value={rssUrlsText}
                onChange={(e) => setRssUrlsText(e.target.value)}
                placeholder={"https://competitor.com/blog/rss.xml\nhttps://news.google.com/rss/search?q=your+topic"}
              />
            </label>
          </ChannelCard>

          {/* YouTube */}
          <ChannelCard cardId="youtube" selected={selected.youtube} onToggle={() => toggleCard("youtube")} health={cardHealth("youtube")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.youtube.whatToEnter}</p>
            {genHints.youtube && <p className="text-xs text-amber-400">{genHints.youtube}</p>}
            <label className="space-y-1">
              <span className={labelClass}>Search queries — discover videos (one per line, uses OpenCLI)</span>
              <PresetChips
                presets={YOUTUBE_SEARCH_PRESETS}
                onPick={(t) => appendQuery(youtubeSearchQueriesText, setYoutubeSearchQueriesText, t)}
              />
              <textarea
                className={`${inputClass} min-h-[60px] resize-y font-mono`}
                value={youtubeSearchQueriesText}
                onChange={(e) => setYoutubeSearchQueriesText(e.target.value)}
                placeholder={"<topic> tutorial\n<topic> founder interview"}
              />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Video URLs — extract transcripts (one per line, uses yt-dlp)</span>
              <textarea
                className={`${inputClass} min-h-[90px] resize-y font-mono`}
                value={youtubeUrlsText}
                onChange={(e) => setYoutubeUrlsText(e.target.value)}
                placeholder={"https://www.youtube.com/watch?v=VIDEO_ID"}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className={labelClass}>Transcript language</span>
                <input
                  className={`${inputClass} font-mono`}
                  value={youtubeLanguage}
                  onChange={(e) => setYoutubeLanguage(e.target.value)}
                  placeholder="en-orig,en"
                />
              </label>
              <label className="space-y-1">
                <span className={labelClass}>Transcript purpose</span>
                <select
                  className={inputClass}
                  value={youtubePurpose}
                  onChange={(e) => setYoutubePurpose(e.target.value)}
                >
                  {YOUTUBE_PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="space-y-1">
              <span className={labelClass}>Video notes (optional)</span>
              <textarea
                className={`${inputClass} min-h-[60px] resize-y`}
                value={youtubeNotes}
                onChange={(e) => setYoutubeNotes(e.target.value)}
                placeholder="What to look for in these videos"
              />
            </label>
          </ChannelCard>

          {/* GitHub */}
          <ChannelCard cardId="github" selected={selected.github} onToggle={() => toggleCard("github")} health={cardHealth("github")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.github.whatToEnter}</p>
            <PresetChips
              presets={GITHUB_PRESETS}
              onPick={(t) => appendQuery(githubRepoQueriesText, setGithubRepoQueriesText, t)}
            />
            <label className="space-y-1">
              <span className={labelClass}>Repo search queries (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[80px] resize-y font-mono`}
                value={githubRepoQueriesText}
                onChange={(e) => setGithubRepoQueriesText(e.target.value)}
                placeholder={"<topic> open source\nautomation workflow"}
              />
            </label>
            <label className="space-y-1">
              <span className={labelClass}>Code search queries (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[80px] resize-y font-mono`}
                value={githubCodeQueriesText}
                onChange={(e) => setGithubCodeQueriesText(e.target.value)}
                placeholder={"crm automation\nlead enrichment"}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className={labelClass}>Specific repo (owner/repo)</span>
                <input
                  className={`${inputClass} font-mono`}
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                  placeholder="Panniantong/agent-reach"
                />
              </label>
              <label className="space-y-1">
                <span className={labelClass}>Issue keyword (saved as a note only)</span>
                <input
                  className={`${inputClass} font-mono`}
                  value={githubIssueKeyword}
                  onChange={(e) => setGithubIssueKeyword(e.target.value)}
                  placeholder="e.g. rate limit"
                />
              </label>
            </div>
          </ChannelCard>

          {/* Webpage */}
          <ChannelCard cardId="webpage" selected={selected.webpage} onToggle={() => toggleCard("webpage")} health={cardHealth("webpage")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.webpage.whatToEnter}</p>
            {genHints.webpage && <p className="text-xs text-amber-400">{genHints.webpage}</p>}
            <label className="space-y-1">
              <span className={labelClass}>URLs (one per line)</span>
              <textarea
                className={`${inputClass} min-h-[90px] resize-y font-mono`}
                value={webpageUrlsText}
                onChange={(e) => setWebpageUrlsText(e.target.value)}
                placeholder={"https://example.com\nhttps://competitor.com/pricing"}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className={labelClass}>Page purpose</span>
                <select
                  className={inputClass}
                  value={webpagePurpose}
                  onChange={(e) => setWebpagePurpose(e.target.value)}
                >
                  {WEBPAGE_PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className={labelClass}>Page labels (one per line, optional)</span>
                <textarea
                  className={`${inputClass} min-h-[40px] resize-y font-mono`}
                  value={webpageLabelsText}
                  onChange={(e) => setWebpageLabelsText(e.target.value)}
                  placeholder={"client-home\ncompetitor-pricing"}
                />
              </label>
            </div>
          </ChannelCard>
            </>
          )}
        </section>

        {formError && (
          <p className="mb-4 rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{formError}</p>
        )}

        {/* Sticky run bar — always within reach */}
        <div className="sticky bottom-0 z-10 -mx-6 mb-8 border-t border-zinc-800 bg-zinc-950/90 px-6 py-3 backdrop-blur">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={runResearch}
              disabled={runLoading || autopilotLoading}
              className="rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {runLoading ? "Running research..." : "Run Research"}
            </button>
            <button
              type="button"
              onClick={runAutopilot}
              disabled={runLoading || autopilotLoading}
              title="Run the channels, build the source pack, run the local Ollama analysis, and assemble a final report — all in one step."
              className="rounded-lg bg-violet-600 px-6 py-2.5 text-sm font-semibold transition hover:bg-violet-500 disabled:opacity-50"
            >
              {autopilotLoading ? "Autopilot running…" : "Run Autopilot ✨"}
            </button>
            <button
              type="button"
              onClick={() => void saveToWatchlist()}
              disabled={runLoading || autopilotLoading}
              title="Save this configured run to the Watchlist to re-run later or on a schedule."
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium transition hover:bg-zinc-700 disabled:opacity-50"
            >
              Save to watchlist
            </button>
            <button
              type="button"
              onClick={clearForm}
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium transition hover:bg-zinc-700"
            >
              Clear
            </button>
            <span className="text-xs text-zinc-500">
              {enabledCardCount} source{enabledCardCount === 1 ? "" : "s"} enabled
              {missingToolCount > 0 && (
                <span className="text-amber-400">
                  {" "}
                  · {missingToolCount} tool{missingToolCount === 1 ? "" : "s"} not ready
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Live progress (streams while a run or autopilot is in flight) */}
        {(runLoading || autopilotLoading) && (
          <section className="mb-6 rounded-xl border border-indigo-500/40 bg-zinc-900/40 p-5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-400" />
              <h2 className="text-base font-semibold">
                {autopilotLoading ? "Autopilot running…" : "Running research…"}
              </h2>
            </div>
            {autopilotLoading && autopilotStage && (
              <p className="mt-1 text-xs text-violet-300">{autopilotStage}</p>
            )}
            {liveFolder && (
              <p className="mt-1 break-all font-mono text-xs text-emerald-400">{liveFolder}</p>
            )}
            {liveResults.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {liveResults.map((r) => (
                  <span
                    key={r.channel}
                    className={`rounded-full px-2.5 py-1 text-xs ${
                      r.success ? "bg-emerald-950 text-emerald-300" : "bg-red-950 text-red-300"
                    }`}
                  >
                    {r.success ? "✓" : "✗"} {r.channel}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-zinc-500">Starting channels…</p>
            )}
          </section>
        )}

        {/* Autopilot result */}
        {autopilotResult && (
          <section className="mb-6 space-y-4">
            <div className="rounded-xl border border-violet-500/40 bg-zinc-900/40 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Autopilot brief ready ✨</h2>
                {autopilotResult.projectId && (
                  <Link
                    href={`/projects/${encodeURIComponent(autopilotResult.projectId)}`}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold transition hover:bg-indigo-500"
                  >
                    Open project →
                  </Link>
                )}
              </div>
              {autopilotResult.folder && (
                <p className="mt-1 break-all font-mono text-sm text-emerald-400">
                  {autopilotResult.folder}
                </p>
              )}
              <p className="mt-2 text-sm text-zinc-300">
                {autopilotResult.analysisSaved
                  ? `Local AI analysis${autopilotResult.model ? ` (${autopilotResult.model})` : ""} saved and folded into the final report.`
                  : "Research and source pack are ready; the AI analysis step was skipped."}
              </p>
              {autopilotResult.warnings && autopilotResult.warnings.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {autopilotResult.warnings.map((w, i) => (
                    <li key={i} className="text-xs text-amber-400">
                      {w}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {autopilotResult.finalReportContent && (
              <CopyablePrompt title="Final Report" text={autopilotResult.finalReportContent} />
            )}
          </section>
        )}

        {/* Results */}
        {run?.success && (
          <section className="space-y-6">
            {runProjectId && (
              <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/10 p-5">
                <h2 className="text-base font-semibold">Next steps</h2>
                <p className="mt-1 text-sm text-zinc-400">
                  Your research is saved. Continue in the project workspace:
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    href={`/projects/${encodeURIComponent(runProjectId)}`}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold transition hover:bg-indigo-500"
                  >
                    Open project →
                  </Link>
                  <Link
                    href={`/projects/${encodeURIComponent(runProjectId)}?tab=sourcepack`}
                    className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700"
                  >
                    Build Source Pack
                  </Link>
                  <Link
                    href={`/projects/${encodeURIComponent(runProjectId)}?tab=analysis`}
                    className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700"
                  >
                    Add AI analysis
                  </Link>
                  <Link
                    href={`/projects/${encodeURIComponent(runProjectId)}?tab=reports`}
                    className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700"
                  >
                    Reports &amp; export
                  </Link>
                  {run.prompts && (
                    <button
                      type="button"
                      onClick={() => void copyBestPrompt()}
                      className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700"
                    >
                      {copiedBest ? "Copied!" : "Copy best prompt"}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
              <h2 className="text-base font-semibold">Results</h2>
              {run.folder && (
                <p className="mt-1 break-all font-mono text-sm text-emerald-400">{run.folder}</p>
              )}
            </div>

            <div className="space-y-3">
              {run.results?.map((result) => (
                <div
                  key={result.channel}
                  className={`rounded-xl border p-4 ${
                    result.success
                      ? "border-emerald-900/60 bg-emerald-950/10"
                      : "border-red-900/60 bg-red-950/10"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{result.label}</span>
                    <span
                      className={
                        result.success
                          ? "rounded-full bg-emerald-950 px-2 py-0.5 text-xs font-medium text-emerald-300"
                          : "rounded-full bg-red-950 px-2 py-0.5 text-xs font-medium text-red-300"
                      }
                    >
                      {result.success ? "success" : "failed"}
                      {result.exitCode !== null ? ` (exit ${result.exitCode})` : ""}
                    </span>
                  </div>
                  {result.command && (
                    <p className="mt-2 break-all font-mono text-xs text-zinc-500">{result.command}</p>
                  )}
                  {result.file && (
                    <p className="mt-1 font-mono text-xs text-zinc-500">saved: {result.file}</p>
                  )}
                  {result.error && <p className="mt-2 text-sm text-red-300">{result.error}</p>}
                  {result.warning && <p className="mt-2 text-sm text-amber-400">{result.warning}</p>}
                  {(result.stdoutPreview || result.stderrPreview) && (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-xs text-zinc-400">Output preview</summary>
                      {result.stdoutPreview && (
                        <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-zinc-950 p-3 text-xs text-zinc-300">
                          {result.stdoutPreview}
                        </pre>
                      )}
                      {result.stderrPreview && (
                        <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-zinc-950 p-3 text-xs text-amber-300/80">
                          {result.stderrPreview}
                        </pre>
                      )}
                    </details>
                  )}
                </div>
              ))}
            </div>

            {run.prompts && (
              <div className="space-y-4">
                <h2 className="text-base font-semibold">Copy-ready Prompts</h2>
                <CopyablePrompt title="Strategy Analysis Prompt" text={run.prompts.strategy} />
                <CopyablePrompt title="Cold Email Prompt" text={run.prompts.coldEmail} />
                <CopyablePrompt title="Creative Hooks Prompt" text={run.prompts.creativeHooks} />
              </div>
            )}

            {run.files && run.files.length > 0 && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
                <h2 className="mb-2 text-base font-semibold">Files Created ({run.files.length})</h2>
                <ul className="space-y-1 font-mono text-xs text-zinc-400">
                  {run.files.map((file) => (
                    <li key={file}>{file}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {run && !run.success && run.details && (
          <section className="rounded-xl border border-red-900/60 bg-red-950/10 p-5">
            <h2 className="mb-2 text-base font-semibold text-red-300">Validation errors</h2>
            <ul className="space-y-1 text-sm text-red-300">
              {run.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          </section>
        )}
    </>
  );
}

