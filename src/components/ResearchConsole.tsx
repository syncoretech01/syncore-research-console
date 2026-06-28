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
  GITHUB_PRESETS,
  CHANNEL_GUIDE,
  interpolate,
  generateChannelInputs,
  type Preset,
} from "@/lib/researchModes";
import { inputClass, labelClass } from "@/components/ui";
import CopyablePrompt from "@/components/CopyablePrompt";
import { useToast } from "@/components/Toaster";
import { FORM_KEY } from "@/lib/researchForm";

type CardId = "exa" | "reddit" | "twitter" | "youtube" | "github" | "webpage";

const DEFAULT_SELECTED: Record<CardId, boolean> = {
  exa: true,
  reddit: false,
  twitter: false,
  youtube: false,
  github: false,
  webpage: false,
};

interface ToolStatus {
  available: boolean;
  command: string;
  output: string;
  warning?: string;
}

interface HealthResponse {
  success: boolean;
  tools: Record<string, ToolStatus>;
}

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

function ChannelCard({
  cardId,
  selected,
  onToggle,
  children,
}: {
  cardId: CardId;
  selected: boolean;
  onToggle: () => void;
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
            <span className="text-sm font-semibold">{guide.title}</span>
            <span className="text-xs text-zinc-500">{selected ? "expanded" : "click to enable"}</span>
          </span>
          <span className="mt-1 block text-xs text-zinc-400">{guide.purpose}</span>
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
  const [serviceFocus, setServiceFocus] = useState<Record<string, boolean>>({});

  // Channel selection (card-level)
  const [selected, setSelected] = useState<Record<CardId, boolean>>(DEFAULT_SELECTED);

  // Channel inputs
  const [exaQueriesText, setExaQueriesText] = useState("");
  const [exaFetchUrlsText, setExaFetchUrlsText] = useState("");
  const [redditQueriesText, setRedditQueriesText] = useState("");
  const [redditSubreddit, setRedditSubreddit] = useState("");
  const [twitterQueriesText, setTwitterQueriesText] = useState("");
  const [twitterAccountsText, setTwitterAccountsText] = useState("");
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

  const [genHints, setGenHints] = useState<{ webpage?: string; youtube?: string }>({});

  // Health + run
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [run, setRun] = useState<RunResponse | null>(null);
  const [runLoading, setRunLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Live progress while a run streams (Server-Sent Events).
  const [liveResults, setLiveResults] = useState<StepResult[]>([]);
  const [liveFolder, setLiveFolder] = useState<string | null>(null);

  const toast = useToast();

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
    serviceFocus,
    selected,
    exaQueriesText,
    exaFetchUrlsText,
    redditQueriesText,
    redditSubreddit,
    twitterQueriesText,
    twitterAccountsText,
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
    str("twitterQueriesText", setTwitterQueriesText);
    str("twitterAccountsText", setTwitterAccountsText);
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
    setExaQueriesText("");
    setExaFetchUrlsText("");
    setRedditQueriesText("");
    setRedditSubreddit("");
    setTwitterQueriesText("");
    setTwitterAccountsText("");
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

  function generateInputs() {
    if (!baseTopic.trim()) {
      setFormError("Enter a base topic / client / niche before generating suggestions.");
      return;
    }
    setFormError(null);
    const services = SERVICE_FOCUS.filter((s) => serviceFocus[s.id]).map((s) => s.id);
    const g = generateChannelInputs(researchMode, {
      topic: baseTopic.trim(),
      market: market.trim(),
      icp: icp.trim(),
      services,
      exclusions: exclusions.trim(),
    });

    setExaQueriesText(g.exaQueries.join("\n"));
    setRedditQueriesText(g.redditQueries.join("\n"));
    setTwitterQueriesText(g.twitterQueries.join("\n"));
    setGithubRepoQueriesText(g.githubRepoQueries.join("\n"));
    setGithubCodeQueriesText(g.githubCodeQueries.join("\n"));
    setGenHints({ webpage: g.webpageHint, youtube: g.youtubeHint });

    setSelected((prev) => {
      const next = { ...prev };
      for (const c of g.channels) {
        if (c === "github_repos" || c === "github_code") next.github = true;
        else next[c as CardId] = true;
      }
      return next;
    });
  }

  function selectedChannels(): string[] {
    const ch: string[] = [];
    if (selected.exa) ch.push("exa");
    if (selected.reddit) ch.push("reddit");
    if (selected.twitter) ch.push("twitter");
    if (selected.youtube) ch.push("youtube");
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

  async function runHealthCheck() {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const res = await fetch("/api/health/tools");
      const data: HealthResponse = await res.json();
      setHealth(data);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : "Health check failed.");
    } finally {
      setHealthLoading(false);
    }
  }

  async function runResearch() {
    setFormError(null);
    setRun(null);

    const channels = selectedChannels();
    if (!projectName.trim()) {
      setFormError("Project name is required.");
      return;
    }
    if (channels.length === 0) {
      setFormError("Enable at least one research channel.");
      return;
    }
    const needsTopic =
      selected.exa || selected.reddit || selected.twitter || selected.github;
    const hasChannelQueries =
      splitLines(exaQueriesText).length +
        splitLines(redditQueriesText).length +
        splitLines(twitterQueriesText).length +
        splitLines(githubRepoQueriesText).length +
        splitLines(githubCodeQueriesText).length >
      0;
    if (needsTopic && !baseTopic.trim() && !hasChannelQueries) {
      setFormError(
        "Enter a base topic, or add per-channel queries, for the selected research channels.",
      );
      return;
    }

    const placeholderValues = [
      baseTopic,
      market,
      icp,
      exclusions,
      exaQueriesText,
      exaFetchUrlsText,
      redditQueriesText,
      twitterQueriesText,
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
      return;
    }

    const payload = {
      projectName: projectName.trim(),
      researchMode,
      baseTopic: baseTopic.trim(),
      query: baseTopic.trim(),
      market: market.trim(),
      icp: icp.trim(),
      serviceFocus: SERVICE_FOCUS.filter((s) => serviceFocus[s.id]).map((s) => s.id),
      exclusions: exclusions.trim(),
      notes: notes.trim(),
      limit: Number(limit) || 8,
      channels,
      exaQueries: splitLines(exaQueriesText),
      exaFetchUrls: splitLines(exaFetchUrlsText),
      redditQueries: splitLines(redditQueriesText),
      redditSubreddit: redditSubreddit.trim(),
      twitterQueries: splitLines(twitterQueriesText),
      twitterAccounts: splitLines(twitterAccountsText),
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

  return (
    <>
        {/* Header */}
        <header className="mb-6 border-b border-zinc-800 pb-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold">
              SY
            </span>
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

        {/* Health check */}
        <section className="mb-6 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Tool Health Check</h2>
              <p className="text-sm text-zinc-400">Verify the CLI tools this console depends on.</p>
            </div>
            <button
              type="button"
              onClick={runHealthCheck}
              disabled={healthLoading}
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700 disabled:opacity-50"
            >
              {healthLoading ? "Checking..." : "Run Health Check"}
            </button>
          </div>
          {healthError && (
            <p className="mt-3 rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{healthError}</p>
          )}
          {health && (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {Object.entries(health.tools).map(([name, status]) => (
                <div key={name} className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm">{name}</span>
                    <span
                      className={
                        status.available
                          ? "rounded-full bg-emerald-950 px-2 py-0.5 text-xs font-medium text-emerald-300"
                          : "rounded-full bg-red-950 px-2 py-0.5 text-xs font-medium text-red-300"
                      }
                    >
                      {status.available ? "available" : "missing"}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-xs text-zinc-500">
                    {status.output || status.command}
                  </p>
                  {status.warning && <p className="mt-1 text-xs text-amber-400">{status.warning}</p>}
                </div>
              ))}
            </div>
          )}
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
              onClick={generateInputs}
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
          <h2 className="text-base font-semibold">Research Channels</h2>

          {/* Exa */}
          <ChannelCard cardId="exa" selected={selected.exa} onToggle={() => toggleCard("exa")}>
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
          <ChannelCard cardId="reddit" selected={selected.reddit} onToggle={() => toggleCard("reddit")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.reddit.whatToEnter}</p>
            <PresetChips
              presets={REDDIT_PRESETS}
              onPick={(t) => appendQuery(redditQueriesText, setRedditQueriesText, t)}
            />
            <textarea
              className={`${inputClass} min-h-[110px] resize-y font-mono`}
              value={redditQueriesText}
              onChange={(e) => setRedditQueriesText(e.target.value)}
              placeholder={"<topic> problems\n<topic> complaints"}
            />
            <label className="space-y-1">
              <span className={labelClass}>Subreddit (saved as a note only)</span>
              <input
                className={`${inputClass} font-mono`}
                value={redditSubreddit}
                onChange={(e) => setRedditSubreddit(e.target.value)}
                placeholder="e.g. r/PPC"
              />
            </label>
          </ChannelCard>

          {/* Twitter */}
          <ChannelCard cardId="twitter" selected={selected.twitter} onToggle={() => toggleCard("twitter")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.twitter.whatToEnter}</p>
            <PresetChips
              presets={TWITTER_PRESETS}
              onPick={(t) => appendQuery(twitterQueriesText, setTwitterQueriesText, t)}
            />
            <textarea
              className={`${inputClass} min-h-[110px] resize-y font-mono`}
              value={twitterQueriesText}
              onChange={(e) => setTwitterQueriesText(e.target.value)}
              placeholder={"<topic> Google Ads mistakes\n<topic> ROAS"}
            />
            <label className="space-y-1">
              <span className={labelClass}>Accounts / handles (saved as a note only)</span>
              <textarea
                className={`${inputClass} min-h-[60px] resize-y font-mono`}
                value={twitterAccountsText}
                onChange={(e) => setTwitterAccountsText(e.target.value)}
                placeholder={"@handle1\n@handle2"}
              />
            </label>
          </ChannelCard>

          {/* YouTube */}
          <ChannelCard cardId="youtube" selected={selected.youtube} onToggle={() => toggleCard("youtube")}>
            <p className="text-xs text-zinc-400">{CHANNEL_GUIDE.youtube.whatToEnter}</p>
            {genHints.youtube && <p className="text-xs text-amber-400">{genHints.youtube}</p>}
            <label className="space-y-1">
              <span className={labelClass}>YouTube URLs (one per line)</span>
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
          <ChannelCard cardId="github" selected={selected.github} onToggle={() => toggleCard("github")}>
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
          <ChannelCard cardId="webpage" selected={selected.webpage} onToggle={() => toggleCard("webpage")}>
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
        </section>

        {formError && (
          <p className="mb-4 rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{formError}</p>
        )}

        <div className="mb-10">
          <button
            type="button"
            onClick={runResearch}
            disabled={runLoading}
            className="rounded-lg bg-indigo-600 px-6 py-3 text-sm font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {runLoading ? "Running research..." : "Run Research"}
          </button>
        </div>

        {/* Live progress (streams while the run is in flight) */}
        {runLoading && (
          <section className="mb-6 rounded-xl border border-indigo-500/40 bg-zinc-900/40 p-5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-400" />
              <h2 className="text-base font-semibold">Running research…</h2>
            </div>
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

        {/* Results */}
        {run?.success && (
          <section className="space-y-6">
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

