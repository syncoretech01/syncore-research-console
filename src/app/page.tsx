"use client";

import { useCallback, useEffect, useState } from "react";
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
  modeLabel,
  serviceLabel,
  type Preset,
} from "@/lib/researchModes";

type CardId = "exa" | "reddit" | "twitter" | "youtube" | "github" | "webpage";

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

const inputClass =
  "w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500";
const labelClass = "block text-sm font-medium text-zinc-300";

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

function CopyablePrompt({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        <button
          type="button"
          onClick={copy}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <textarea readOnly value={text} className={`${inputClass} min-h-[200px] resize-y font-mono text-xs`} />
    </div>
  );
}

// ---- Project History ----

interface ProjectSummary {
  id: string;
  folderName: string;
  fullPath: string;
  createdAt: string | null;
  projectName: string;
  researchMode: string;
  baseTopic: string;
  market: string;
  icp: string;
  serviceFocus: string[];
  channels: string[];
  filesCount: number;
  hasMetadata: boolean;
}

interface FileInfo {
  name: string;
  relativePath: string;
  size: number;
  modified: string;
}

interface ProjectPrompts {
  master: string | null;
  strategy: string | null;
  coldEmail: string | null;
  creativeHooks: string | null;
}

interface ProjectsResponse {
  success: boolean;
  projects?: ProjectSummary[];
  error?: string;
}

interface ProjectDetailResponse {
  success: boolean;
  project?: ProjectSummary;
  metadata?: Record<string, unknown> | null;
  rawFiles?: FileInfo[];
  cleanFiles?: FileInfo[];
  reportFiles?: FileInfo[];
  prompts?: ProjectPrompts;
  error?: string;
}

const CHANNEL_LABEL_MAP: Record<string, string> = {
  exa: "Exa Web Search",
  reddit: "Reddit Search",
  twitter: "Twitter/X Search",
  github_repos: "GitHub Repo Search",
  github_code: "GitHub Code Search",
  webpage: "Webpage Reader",
  youtube: "YouTube Transcript",
};
const channelLabel = (id: string) => CHANNEL_LABEL_MAP[id] ?? id;

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className="text-sm text-zinc-200">{value}</p>
    </div>
  );
}

function FileList({ title, files }: { title: string; files: FileInfo[] }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-zinc-300">
        {title} ({files.length})
      </p>
      {files.length === 0 ? (
        <p className="text-xs text-zinc-600">none</p>
      ) : (
        <ul className="space-y-1 font-mono text-xs text-zinc-400">
          {files.map((f) => (
            <li key={f.relativePath} className="flex justify-between gap-3">
              <span className="break-all">{f.relativePath}</span>
              <span className="shrink-0 text-zinc-600">{formatBytes(f.size)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type PromptType = "strategy" | "cold-email" | "creative-hooks" | "master";

const PROMPT_TYPE_OPTIONS: { id: PromptType; label: string }[] = [
  { id: "strategy", label: "Strategy Analysis" },
  { id: "cold-email", label: "Cold Email" },
  { id: "creative-hooks", label: "Creative Hooks" },
  { id: "master", label: "Master Analysis" },
];

interface SourcePackResponse {
  success: boolean;
  sourcePack?: string;
  sourcePackPath?: string;
  filesIncluded?: string[];
  truncatedFiles?: string[];
  error?: string;
  details?: string[];
}

type OutputType = PromptType | "custom";

const OUTPUT_TYPE_OPTIONS: { id: OutputType; label: string }[] = [
  { id: "strategy", label: "Strategy" },
  { id: "cold-email", label: "Cold Email" },
  { id: "creative-hooks", label: "Creative Hooks" },
  { id: "master", label: "Master" },
  { id: "custom", label: "Custom" },
];

interface AnalysisOutputMeta {
  id: string;
  outputType: string;
  title: string;
  filename: string;
  relativePath: string;
  createdAt: string;
  size: number;
}

interface AnalysisOutputsResponse {
  success: boolean;
  outputs?: AnalysisOutputMeta[];
  error?: string;
}

interface SaveOutputResponse {
  success: boolean;
  output?: AnalysisOutputMeta;
  savedPath?: string;
  error?: string;
  details?: string[];
}

interface OutputContentResponse {
  success: boolean;
  output?: AnalysisOutputMeta;
  content?: string;
  error?: string;
}

interface FinalReportResponse {
  success: boolean;
  finalReportPath?: string;
  finalReportContent?: string;
  includedOutputs?: AnalysisOutputMeta[];
  error?: string;
  details?: string[];
}

type ReportStyle = "internal" | "client";

const REPORT_STYLE_OPTIONS: { id: ReportStyle; label: string }[] = [
  { id: "internal", label: "Internal" },
  { id: "client", label: "Client" },
];

interface ReportMeta {
  id: string;
  filename: string;
  relativePath: string;
  type: string;
  title: string;
  size: number;
  modifiedAt: string;
}

interface ReportsResponse {
  success: boolean;
  reports?: ReportMeta[];
  error?: string;
}

interface ReportContentResponse {
  success: boolean;
  report?: ReportMeta;
  content?: string;
  error?: string;
}

interface PrintHtmlResponse {
  success: boolean;
  htmlPath?: string;
  htmlContent?: string;
  error?: string;
  details?: string[];
}

function ProjectHistory() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  // Starts true because the list auto-loads on mount.
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // AI Source Pack controls + result (for the currently open project).
  const [spPromptType, setSpPromptType] = useState<PromptType>("strategy");
  const [spIncludeRaw, setSpIncludeRaw] = useState(true);
  const [spIncludeClean, setSpIncludeClean] = useState(true);
  const [spIncludeReports, setSpIncludeReports] = useState(true);
  const [spMaxChars, setSpMaxChars] = useState("12000");
  const [spLoading, setSpLoading] = useState(false);
  const [spError, setSpError] = useState<string | null>(null);
  const [spResult, setSpResult] = useState<SourcePackResponse | null>(null);

  // Analysis Output Manager
  const [aoType, setAoType] = useState<OutputType>("strategy");
  const [aoTitle, setAoTitle] = useState("");
  const [aoContent, setAoContent] = useState("");
  const [aoSaving, setAoSaving] = useState(false);
  const [aoError, setAoError] = useState<string | null>(null);
  const [aoSavedPath, setAoSavedPath] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<AnalysisOutputMeta[]>([]);
  const [outputsError, setOutputsError] = useState<string | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [viewContent, setViewContent] = useState<string | null>(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Final Report Builder
  const [frTitle, setFrTitle] = useState("");
  const [frNotes, setFrNotes] = useState("");
  const [frSelected, setFrSelected] = useState<Record<string, boolean>>({});
  const [frLoading, setFrLoading] = useState(false);
  const [frError, setFrError] = useState<string | null>(null);
  const [frResult, setFrResult] = useState<FinalReportResponse | null>(null);

  // Report Library
  const [rlReports, setRlReports] = useState<ReportMeta[]>([]);
  const [rlLoading, setRlLoading] = useState(false);
  const [rlError, setRlError] = useState<string | null>(null);
  const [rlViewId, setRlViewId] = useState<string | null>(null);
  const [rlViewContent, setRlViewContent] = useState<string | null>(null);
  const [rlViewMeta, setRlViewMeta] = useState<ReportMeta | null>(null);
  const [rlViewLoading, setRlViewLoading] = useState(false);

  // Print-friendly export (for the currently viewed report)
  const [prStyle, setPrStyle] = useState<ReportStyle>("internal");
  const [prIncludeMeta, setPrIncludeMeta] = useState(true);
  const [prLoading, setPrLoading] = useState(false);
  const [prError, setPrError] = useState<string | null>(null);
  const [prResult, setPrResult] = useState<PrintHtmlResponse | null>(null);

  // setState only runs after `await`, so this is safe to call from an effect.
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/projects");
      const data: ProjectsResponse = await res.json();
      if (data.success) setProjects(data.projects ?? []);
      else setError(data.error ?? "Failed to load projects.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load projects.");
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, []);

  function refresh() {
    setLoading(true);
    setError(null);
    void load();
  }

  useEffect(() => {
    // Intentional one-time data fetch on mount (setState runs only after the
    // request resolves). This is the documented exception to set-state-in-effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function resetProjectScopedState() {
    setSpResult(null);
    setSpError(null);
    setOutputs([]);
    setOutputsError(null);
    setAoSavedPath(null);
    setAoError(null);
    setAoTitle("");
    setAoContent("");
    setViewId(null);
    setViewContent(null);
    setFrResult(null);
    setFrError(null);
    setFrSelected({});
    setFrTitle("");
    setFrNotes("");
    setRlReports([]);
    setRlError(null);
    setRlViewId(null);
    setRlViewContent(null);
    setRlViewMeta(null);
    setPrResult(null);
    setPrError(null);
  }

  async function loadReports(id: string) {
    setRlLoading(true);
    setRlError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}/reports`);
      const data: ReportsResponse = await res.json();
      if (data.success) setRlReports(data.reports ?? []);
      else setRlError(data.error ?? "Failed to load reports.");
    } catch (e) {
      setRlError(e instanceof Error ? e.message : "Failed to load reports.");
    } finally {
      setRlLoading(false);
    }
  }

  async function loadOutputs(id: string) {
    setOutputsError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}/analysis-outputs`);
      const data: AnalysisOutputsResponse = await res.json();
      if (data.success) setOutputs(data.outputs ?? []);
      else setOutputsError(data.error ?? "Failed to load analysis outputs.");
    } catch (e) {
      setOutputsError(e instanceof Error ? e.message : "Failed to load analysis outputs.");
    }
  }

  async function openProject(id: string) {
    setOpenId(id);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    resetProjectScopedState();
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}`);
      const data: ProjectDetailResponse = await res.json();
      if (data.success) setDetail(data);
      else setDetailError(data.error ?? "Failed to open project.");
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : "Failed to open project.");
    } finally {
      setDetailLoading(false);
    }
    void loadOutputs(id);
    void loadReports(id);
  }

  function closeDetail() {
    setOpenId(null);
    setDetail(null);
    setDetailError(null);
    resetProjectScopedState();
  }

  async function generateSourcePack() {
    if (!openId) return;
    setSpLoading(true);
    setSpError(null);
    setSpResult(null);
    const maxChars = Math.min(30000, Math.max(1000, Number(spMaxChars) || 12000));
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(openId)}/source-pack`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          promptType: spPromptType,
          includeRaw: spIncludeRaw,
          includeClean: spIncludeClean,
          includeReports: spIncludeReports,
          maxCharsPerFile: maxChars,
        }),
      });
      const data: SourcePackResponse = await res.json();
      if (data.success) setSpResult(data);
      else setSpError(data.error ?? "Failed to generate source pack.");
    } catch (e) {
      setSpError(e instanceof Error ? e.message : "Failed to generate source pack.");
    } finally {
      setSpLoading(false);
    }
  }

  async function saveOutput() {
    if (!openId) return;
    if (!aoTitle.trim()) {
      setAoError("Title is required.");
      return;
    }
    if (!aoContent.trim()) {
      setAoError("Paste the AI response before saving.");
      return;
    }
    setAoSaving(true);
    setAoError(null);
    setAoSavedPath(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(openId)}/analysis-output`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outputType: aoType, title: aoTitle.trim(), content: aoContent }),
      });
      const data: SaveOutputResponse = await res.json();
      if (data.success) {
        setAoSavedPath(data.savedPath ?? null);
        setAoTitle("");
        setAoContent("");
        await loadOutputs(openId);
      } else {
        setAoError(data.error ?? data.details?.join(", ") ?? "Failed to save output.");
      }
    } catch (e) {
      setAoError(e instanceof Error ? e.message : "Failed to save output.");
    } finally {
      setAoSaving(false);
    }
  }

  async function viewOutput(id: string) {
    if (!openId) return;
    if (viewId === id) {
      setViewId(null);
      setViewContent(null);
      return;
    }
    setViewId(id);
    setViewContent(null);
    setViewLoading(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(openId)}/analysis-outputs/${encodeURIComponent(id)}`,
      );
      const data: OutputContentResponse = await res.json();
      if (data.success) setViewContent(data.content ?? "");
      else setAoError(data.error ?? "Failed to load output.");
    } catch (e) {
      setAoError(e instanceof Error ? e.message : "Failed to load output.");
    } finally {
      setViewLoading(false);
    }
  }

  async function copyOutput(id: string) {
    if (!openId) return;
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(openId)}/analysis-outputs/${encodeURIComponent(id)}`,
      );
      const data: OutputContentResponse = await res.json();
      if (data.success && data.content != null) {
        await navigator.clipboard.writeText(data.content);
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2000);
      }
    } catch {
      // ignore clipboard/fetch errors
    }
  }

  function toggleReportSelect(id: string) {
    setFrSelected((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function generateFinalReport() {
    if (!openId) return;
    const includeOutputs = outputs.filter((o) => frSelected[o.id]).map((o) => o.id);
    if (!frTitle.trim()) {
      setFrError("Final report title is required.");
      return;
    }
    if (includeOutputs.length === 0) {
      setFrError("Select at least one analysis output to include.");
      return;
    }
    setFrLoading(true);
    setFrError(null);
    setFrResult(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(openId)}/final-report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: frTitle.trim(),
          includeOutputs,
          extraNotes: frNotes.trim(),
        }),
      });
      const data: FinalReportResponse = await res.json();
      if (data.success) setFrResult(data);
      else setFrError(data.error ?? data.details?.join(", ") ?? "Failed to generate final report.");
    } catch (e) {
      setFrError(e instanceof Error ? e.message : "Failed to generate final report.");
    } finally {
      setFrLoading(false);
    }
  }

  function refreshReports() {
    if (openId) void loadReports(openId);
  }

  async function viewReport(id: string) {
    if (!openId) return;
    if (rlViewId === id) {
      setRlViewId(null);
      setRlViewContent(null);
      setRlViewMeta(null);
      setPrResult(null);
      setPrError(null);
      return;
    }
    setRlViewId(id);
    setRlViewContent(null);
    setRlViewMeta(null);
    setPrResult(null);
    setPrError(null);
    setRlViewLoading(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(openId)}/reports/${encodeURIComponent(id)}`,
      );
      const data: ReportContentResponse = await res.json();
      if (data.success) {
        setRlViewContent(data.content ?? "");
        setRlViewMeta(data.report ?? null);
      } else {
        setRlError(data.error ?? "Failed to load report.");
      }
    } catch (e) {
      setRlError(e instanceof Error ? e.message : "Failed to load report.");
    } finally {
      setRlViewLoading(false);
    }
  }

  async function generatePrintHtml() {
    if (!openId || !rlViewId) return;
    setPrLoading(true);
    setPrError(null);
    setPrResult(null);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(openId)}/reports/${encodeURIComponent(rlViewId)}/print-html`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reportStyle: prStyle, includeMetadata: prIncludeMeta }),
        },
      );
      const data: PrintHtmlResponse = await res.json();
      if (data.success) setPrResult(data);
      else setPrError(data.error ?? data.details?.join(", ") ?? "Failed to generate print HTML.");
    } catch (e) {
      setPrError(e instanceof Error ? e.message : "Failed to generate print HTML.");
    } finally {
      setPrLoading(false);
    }
  }

  const detailProject = detail?.project;

  return (
    <section className="mt-10 border-t border-zinc-800 pt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Project History</h2>
          <p className="text-sm text-zinc-400">
            Reopen previous research runs saved in C:\research.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700 disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh Projects"}
        </button>
      </div>

      {error && (
        <p className="mb-3 rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>
      )}

      {loaded && !loading && !error && projects.length === 0 && (
        <p className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm text-zinc-400">
          No research projects found yet. Run your first research project to see it here.
        </p>
      )}

      {projects.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {projects.map((p) => (
            <div
              key={p.id}
              className="flex flex-col rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-semibold">{p.projectName}</span>
                <span className="shrink-0 rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300">
                  {p.filesCount} files
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                {p.researchMode ? modeLabel(p.researchMode) : "—"}
                {p.baseTopic ? ` · ${p.baseTopic}` : ""}
                {p.market ? ` · ${p.market}` : ""}
              </p>
              {p.channels.length > 0 && (
                <p className="mt-1 text-xs text-zinc-500">
                  {p.channels.map(channelLabel).join(", ")}
                </p>
              )}
              <p className="mt-1 break-all font-mono text-xs text-zinc-600">{p.fullPath}</p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-500">
                  {p.createdAt ? formatDate(p.createdAt) : "unknown date"}
                </span>
                <button
                  type="button"
                  onClick={() => void openProject(p.id)}
                  className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold transition hover:bg-indigo-500"
                >
                  View Project
                </button>
              </div>
              {!p.hasMetadata && (
                <p className="mt-2 text-xs text-amber-400">
                  This folder does not include metadata, but files may still be available.
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {openId && (
        <div className="mt-5 rounded-xl border border-indigo-500/40 bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold">{detailProject?.projectName ?? openId}</h3>
            <button
              type="button"
              onClick={closeDetail}
              className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700"
            >
              Close
            </button>
          </div>

          {detailLoading && <p className="text-sm text-zinc-400">Opening project...</p>}
          {detailError && (
            <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{detailError}</p>
          )}

          {detail && detailProject && (
            <div className="space-y-4">
              <p className="break-all font-mono text-xs text-emerald-400">{detailProject.fullPath}</p>

              {!detailProject.hasMetadata && (
                <p className="text-xs text-amber-400">
                  This folder does not include metadata, but files may still be available.
                </p>
              )}

              <div className="grid gap-2 sm:grid-cols-3">
                <MetaItem
                  label="Research mode"
                  value={detailProject.researchMode ? modeLabel(detailProject.researchMode) : "—"}
                />
                <MetaItem label="Base topic" value={detailProject.baseTopic || "—"} />
                <MetaItem label="Market" value={detailProject.market || "—"} />
                <MetaItem label="ICP" value={detailProject.icp || "—"} />
                <MetaItem
                  label="Created"
                  value={detailProject.createdAt ? formatDate(detailProject.createdAt) : "—"}
                />
                <MetaItem label="Files" value={String(detailProject.filesCount)} />
              </div>

              <div>
                <p className="text-xs font-medium text-zinc-500">Channels</p>
                <p className="text-sm text-zinc-300">
                  {detailProject.channels.length
                    ? detailProject.channels.map(channelLabel).join(", ")
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-zinc-500">Service focus</p>
                <p className="text-sm text-zinc-300">
                  {detailProject.serviceFocus.length
                    ? detailProject.serviceFocus.map(serviceLabel).join(", ")
                    : "—"}
                </p>
              </div>

              <FileList title="Raw files" files={detail.rawFiles ?? []} />
              <FileList title="Clean files" files={detail.cleanFiles ?? []} />
              <FileList title="Report files" files={detail.reportFiles ?? []} />

              {detail.prompts &&
                (detail.prompts.strategy ||
                  detail.prompts.coldEmail ||
                  detail.prompts.creativeHooks ||
                  detail.prompts.master) && (
                  <div className="space-y-3">
                    <p className="text-sm font-semibold">Prompt previews</p>
                    {detail.prompts.strategy && (
                      <CopyablePrompt title="Strategy Analysis Prompt" text={detail.prompts.strategy} />
                    )}
                    {detail.prompts.coldEmail && (
                      <CopyablePrompt title="Cold Email Prompt" text={detail.prompts.coldEmail} />
                    )}
                    {detail.prompts.creativeHooks && (
                      <CopyablePrompt
                        title="Creative Hooks Prompt"
                        text={detail.prompts.creativeHooks}
                      />
                    )}
                    {detail.prompts.master && (
                      <CopyablePrompt title="Master Analysis Prompt" text={detail.prompts.master} />
                    )}
                  </div>
                )}

              {/* AI Source Pack */}
              <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
                <div>
                  <h4 className="text-sm font-semibold">AI Source Pack</h4>
                  <p className="text-xs text-zinc-400">
                    Generate one AI-ready markdown packet to paste into ChatGPT or Claude.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className={labelClass}>Prompt type</span>
                    <select
                      className={inputClass}
                      value={spPromptType}
                      onChange={(e) => setSpPromptType(e.target.value as PromptType)}
                    >
                      {PROMPT_TYPE_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className={labelClass}>Max chars per file (1000-30000)</span>
                    <input
                      type="number"
                      min={1000}
                      max={30000}
                      className={inputClass}
                      value={spMaxChars}
                      onChange={(e) => setSpMaxChars(e.target.value)}
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-4 text-sm text-zinc-300">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={spIncludeRaw}
                      onChange={() => setSpIncludeRaw((v) => !v)}
                      className="h-4 w-4 accent-indigo-500"
                    />
                    Include raw files
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={spIncludeClean}
                      onChange={() => setSpIncludeClean((v) => !v)}
                      className="h-4 w-4 accent-indigo-500"
                    />
                    Include clean files
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={spIncludeReports}
                      onChange={() => setSpIncludeReports((v) => !v)}
                      className="h-4 w-4 accent-indigo-500"
                    />
                    Include report files
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => void generateSourcePack()}
                  disabled={spLoading}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  {spLoading ? "Generating..." : "Generate Source Pack"}
                </button>

                {spError && (
                  <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{spError}</p>
                )}

                {spResult?.success && (
                  <div className="space-y-3">
                    {spResult.sourcePackPath && (
                      <p className="break-all font-mono text-xs text-emerald-400">
                        saved: {spResult.sourcePackPath}
                      </p>
                    )}
                    {spResult.filesIncluded && spResult.filesIncluded.length === 0 ? (
                      <p className="text-xs text-amber-400">
                        No readable files were included. Enable more folders, or this project may
                        only contain binary or empty files. The prompt and context are still
                        included below.
                      </p>
                    ) : (
                      <p className="text-xs text-zinc-400">
                        Files included ({spResult.filesIncluded?.length ?? 0}):{" "}
                        <span className="font-mono text-zinc-500">
                          {(spResult.filesIncluded ?? []).join(", ")}
                        </span>
                      </p>
                    )}
                    {spResult.truncatedFiles && spResult.truncatedFiles.length > 0 && (
                      <p className="text-xs text-amber-400">
                        Truncated ({spResult.truncatedFiles.length}):{" "}
                        <span className="font-mono">{spResult.truncatedFiles.join(", ")}</span>
                      </p>
                    )}
                    {spResult.sourcePack && (
                      <CopyablePrompt title="Source Pack" text={spResult.sourcePack} />
                    )}
                  </div>
                )}
              </div>

              {/* Analysis Outputs */}
              <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
                <div>
                  <h4 className="text-sm font-semibold">Analysis Outputs</h4>
                  <p className="text-xs text-zinc-400">
                    Paste the ChatGPT/Claude response and save it back into this project.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className={labelClass}>Output type</span>
                    <select
                      className={inputClass}
                      value={aoType}
                      onChange={(e) => setAoType(e.target.value as OutputType)}
                    >
                      {OUTPUT_TYPE_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className={labelClass}>Title</span>
                    <input
                      className={inputClass}
                      value={aoTitle}
                      onChange={(e) => setAoTitle(e.target.value)}
                      maxLength={120}
                      placeholder="e.g. Strategy v1"
                    />
                  </label>
                </div>

                <label className="space-y-1">
                  <span className={labelClass}>Paste ChatGPT/Claude response here</span>
                  <textarea
                    className={`${inputClass} min-h-[160px] resize-y font-mono`}
                    value={aoContent}
                    onChange={(e) => setAoContent(e.target.value)}
                    placeholder="Paste the AI analysis response..."
                  />
                </label>

                <button
                  type="button"
                  onClick={() => void saveOutput()}
                  disabled={aoSaving}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  {aoSaving ? "Saving..." : "Save Analysis Output"}
                </button>

                {aoError && (
                  <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{aoError}</p>
                )}
                {aoSavedPath && (
                  <p className="break-all font-mono text-xs text-emerald-400">saved: {aoSavedPath}</p>
                )}

                {outputsError && <p className="text-sm text-red-300">{outputsError}</p>}

                {outputs.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    No analysis outputs saved yet. Paste an AI response above to save your first
                    output.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-zinc-300">Saved outputs ({outputs.length})</p>
                    {outputs.map((o) => (
                      <div key={o.id} className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-medium">{o.title}</span>
                            <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
                              {o.outputType}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-zinc-500">
                              {formatDate(o.createdAt)} · {formatBytes(o.size)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void viewOutput(o.id)}
                              className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs transition hover:bg-zinc-700"
                            >
                              {viewId === o.id ? "Hide" : "View"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void copyOutput(o.id)}
                              className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs transition hover:bg-zinc-700"
                            >
                              {copiedId === o.id ? "Copied!" : "Copy"}
                            </button>
                          </div>
                        </div>
                        {viewId === o.id && (
                          <div className="mt-2">
                            {viewLoading ? (
                              <p className="text-xs text-zinc-400">Loading...</p>
                            ) : (
                              viewContent !== null && (
                                <CopyablePrompt title={o.title} text={viewContent} />
                              )
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Final Report Builder */}
              <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
                <div>
                  <h4 className="text-sm font-semibold">Final Report Builder</h4>
                  <p className="text-xs text-zinc-400">
                    Combine selected analysis outputs into one final markdown report.
                  </p>
                </div>

                <label className="space-y-1">
                  <span className={labelClass}>Final report title</span>
                  <input
                    className={inputClass}
                    value={frTitle}
                    onChange={(e) => setFrTitle(e.target.value)}
                    maxLength={120}
                    placeholder="e.g. Auto Detailing - Final Strategy"
                  />
                </label>

                <div className="space-y-1">
                  <span className={labelClass}>Include analysis outputs</span>
                  {outputs.length === 0 ? (
                    <p className="text-xs text-zinc-500">No saved outputs to include yet.</p>
                  ) : (
                    <div className="space-y-1 rounded-lg border border-zinc-800 bg-zinc-900/40 p-2">
                      {outputs.map((o) => (
                        <label key={o.id} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={!!frSelected[o.id]}
                            onChange={() => toggleReportSelect(o.id)}
                            className="h-4 w-4 accent-indigo-500"
                          />
                          <span>{o.title}</span>
                          <span className="text-xs text-zinc-500">({o.outputType})</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <label className="space-y-1">
                  <span className={labelClass}>Extra notes (optional)</span>
                  <textarea
                    className={`${inputClass} min-h-[80px] resize-y`}
                    value={frNotes}
                    onChange={(e) => setFrNotes(e.target.value)}
                    placeholder="Anything to append to the report"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => void generateFinalReport()}
                  disabled={frLoading}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  {frLoading ? "Generating..." : "Generate Final Report"}
                </button>

                {frError && (
                  <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{frError}</p>
                )}

                {frResult?.success && (
                  <div className="space-y-3">
                    {frResult.finalReportPath && (
                      <p className="break-all font-mono text-xs text-emerald-400">
                        saved: {frResult.finalReportPath}
                      </p>
                    )}
                    {frResult.includedOutputs && (
                      <p className="text-xs text-zinc-400">
                        Included {frResult.includedOutputs.length} output(s).
                      </p>
                    )}
                    {frResult.finalReportContent && (
                      <CopyablePrompt title="Final Report" text={frResult.finalReportContent} />
                    )}
                  </div>
                )}
              </div>

              {/* Report Library */}
              <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold">Report Library</h4>
                    <p className="text-xs text-zinc-400">
                      Reopen saved reports, copy them, or export print-friendly HTML.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={refreshReports}
                    disabled={rlLoading}
                    className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700 disabled:opacity-50"
                  >
                    {rlLoading ? "Refreshing..." : "Refresh Reports"}
                  </button>
                </div>

                {rlError && (
                  <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{rlError}</p>
                )}

                {!rlLoading && !rlError && rlReports.length === 0 && (
                  <p className="text-xs text-zinc-500">
                    No reports found yet. Generate a final report first.
                  </p>
                )}

                {rlReports.length > 0 && (
                  <div className="space-y-2">
                    {rlReports.map((r) => (
                      <div key={r.id} className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-sm">
                            <span className="font-medium">{r.title}</span>
                            <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
                              {r.type}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-zinc-500">
                              {formatDate(r.modifiedAt)} · {formatBytes(r.size)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void viewReport(r.id)}
                              className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs transition hover:bg-zinc-700"
                            >
                              {rlViewId === r.id ? "Hide" : "View"}
                            </button>
                          </div>
                        </div>
                        <p className="mt-1 break-all font-mono text-xs text-zinc-600">{r.filename}</p>

                        {rlViewId === r.id && (
                          <div className="mt-3 space-y-3">
                            {rlViewLoading ? (
                              <p className="text-xs text-zinc-400">Loading...</p>
                            ) : (
                              <>
                                {rlViewMeta && (
                                  <p className="text-xs text-zinc-500">
                                    {rlViewMeta.type} · {rlViewMeta.filename} ·{" "}
                                    {formatBytes(rlViewMeta.size)} · {formatDate(rlViewMeta.modifiedAt)}
                                  </p>
                                )}
                                {rlViewContent !== null && (
                                  <CopyablePrompt title={`${r.title} (Markdown)`} text={rlViewContent} />
                                )}

                                {/* Print-Friendly Export */}
                                <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
                                  <p className="text-xs font-semibold">Print-Friendly Export</p>
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    <label className="space-y-1">
                                      <span className={labelClass}>Report style</span>
                                      <select
                                        className={inputClass}
                                        value={prStyle}
                                        onChange={(e) => setPrStyle(e.target.value as ReportStyle)}
                                      >
                                        {REPORT_STYLE_OPTIONS.map((o) => (
                                          <option key={o.id} value={o.id}>
                                            {o.label}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                    <label className="flex items-center gap-2 text-sm sm:pt-6">
                                      <input
                                        type="checkbox"
                                        checked={prIncludeMeta}
                                        onChange={() => setPrIncludeMeta((v) => !v)}
                                        className="h-4 w-4 accent-indigo-500"
                                      />
                                      Include metadata
                                    </label>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => void generatePrintHtml()}
                                    disabled={prLoading}
                                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
                                  >
                                    {prLoading ? "Generating..." : "Generate Print HTML"}
                                  </button>
                                  {prError && (
                                    <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">
                                      {prError}
                                    </p>
                                  )}
                                  {prResult?.success && (
                                    <div className="space-y-2">
                                      {prResult.htmlPath && (
                                        <p className="break-all font-mono text-xs text-emerald-400">
                                          saved: {prResult.htmlPath}
                                        </p>
                                      )}
                                      <p className="text-xs text-amber-400">
                                        Open the generated HTML file in your browser and use Ctrl+P →
                                        Save as PDF.
                                      </p>
                                      {prResult.htmlContent && (
                                        <CopyablePrompt title="Print HTML" text={prResult.htmlContent} />
                                      )}
                                    </div>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function Home() {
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
  const [selected, setSelected] = useState<Record<CardId, boolean>>({
    exa: true,
    reddit: false,
    twitter: false,
    youtube: false,
    github: false,
    webpage: false,
  });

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
    try {
      const res = await fetch("/api/research/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data: RunResponse = await res.json();
      setRun(data);
      if (!data.success) setFormError(data.error ?? "Research run failed.");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Research run failed.");
    } finally {
      setRunLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-5xl px-6 py-10">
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

        <ProjectHistory />
      </div>
    </div>
  );
}
