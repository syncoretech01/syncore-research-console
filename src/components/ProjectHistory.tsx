"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { modeLabel, serviceLabel } from "@/lib/researchModes";
import { channelLabel } from "@/lib/labels";
import { inputClass, labelClass } from "@/components/ui";
import CopyablePrompt from "@/components/CopyablePrompt";
import WorkflowStepper from "@/components/WorkflowStepper";
import { useToast } from "@/components/Toaster";
import { useRouter } from "next/navigation";
import { FORM_KEY, metadataToForm } from "@/lib/researchForm";

// ---- Project History ----

type WorkspaceTab = "overview" | "sourcepack" | "analysis" | "reports";

const WORKSPACE_TABS: { id: WorkspaceTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "sourcepack", label: "Source Pack" },
  { id: "analysis", label: "Analysis" },
  { id: "reports", label: "Reports" },
];

const STEP_FOR_TAB: Record<WorkspaceTab, number> = {
  overview: 0,
  sourcepack: 1,
  analysis: 3,
  reports: 4,
};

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

export default function ProjectHistory({
  mode = "list",
  projectId,
}: {
  mode?: "list" | "single";
  projectId?: string;
}) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  // Starts true because the list auto-loads on mount.
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const toast = useToast();
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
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
  const [spRawMode, setSpRawMode] = useState(false);
  const [spMaxChars, setSpMaxChars] = useState("12000");
  const [spLoading, setSpLoading] = useState(false);
  const [spError, setSpError] = useState<string | null>(null);
  const [spResult, setSpResult] = useState<SourcePackResponse | null>(null);

  // Local LLM (Ollama) analysis
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localResult, setLocalResult] = useState<{
    success: boolean;
    model?: string;
    savedPath?: string;
  } | null>(null);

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
    if (mode !== "list") return;
    // Intentional one-time data fetch on mount (setState runs only after the
    // request resolves). This is the documented exception to set-state-in-effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, mode]);

  function resetProjectScopedState() {
    setSpResult(null);
    setSpError(null);
    setLocalResult(null);
    setLocalError(null);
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

  // In single-project mode, open the given project once on mount / id change.
  useEffect(() => {
    if (mode === "single" && projectId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void openProject(projectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, projectId]);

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
          rawMode: spRawMode,
        }),
      });
      const data: SourcePackResponse = await res.json();
      if (data.success) {
        setSpResult(data);
        toast("Source pack generated", "success");
      } else {
        setSpError(data.error ?? "Failed to generate source pack.");
      }
    } catch (e) {
      setSpError(e instanceof Error ? e.message : "Failed to generate source pack.");
    } finally {
      setSpLoading(false);
    }
  }

  async function generateLocalAnalysis() {
    if (!openId) return;
    setLocalLoading(true);
    setLocalError(null);
    setLocalResult(null);
    const maxChars = Math.min(30000, Math.max(1000, Number(spMaxChars) || 12000));
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(openId)}/local-analysis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          promptType: spPromptType,
          includeRaw: spIncludeRaw,
          includeClean: spIncludeClean,
          includeReports: spIncludeReports,
          maxCharsPerFile: maxChars,
          rawMode: spRawMode,
        }),
      });
      const data: {
        success: boolean;
        model?: string;
        savedPath?: string;
        error?: string;
        details?: string[];
      } = await res.json();
      if (data.success) {
        setLocalResult({ success: true, model: data.model, savedPath: data.savedPath });
        await loadOutputs(openId);
        toast("Local analysis saved", "success");
      } else {
        setLocalError(data.error ?? data.details?.join(", ") ?? "Local analysis failed.");
      }
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "Local analysis failed.");
    } finally {
      setLocalLoading(false);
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
        toast("Analysis output saved", "success");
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
      if (data.success) {
        setFrResult(data);
        toast("Final report generated", "success");
      } else {
        setFrError(data.error ?? data.details?.join(", ") ?? "Failed to generate final report.");
      }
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

  function runAgain() {
    if (!detail?.metadata) return;
    try {
      localStorage.setItem(FORM_KEY, JSON.stringify(metadataToForm(detail.metadata)));
    } catch {
      // ignore storage errors
    }
    router.push("/");
  }

  async function exportZip() {
    if (!openId) return;
    setExporting(true);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(openId)}/export`, {
        method: "POST",
      });
      const data: { success: boolean; zipPath?: string; error?: string } = await res.json();
      if (data.success) toast(`Exported: ${data.zipPath}`, "success");
      else toast(data.error ?? "Export failed", "error");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Export failed", "error");
    } finally {
      setExporting(false);
    }
  }

  async function openFolder() {
    if (!openId) return;
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(openId)}/open`, {
        method: "POST",
      });
      const data: { success: boolean; error?: string } = await res.json();
      if (data.success) toast("Opened folder in Explorer", "info");
      else toast(data.error ?? "Could not open folder", "error");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not open folder", "error");
    }
  }

  const detailProject = detail?.project;

  return (
    <section className={mode === "single" ? "space-y-6" : "space-y-4"}>
      {mode === "list" && (
        <>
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
                <Link
                  href={`/projects/${encodeURIComponent(p.id)}`}
                  className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold transition hover:bg-indigo-500"
                >
                  View Project
                </Link>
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
        </>
      )}

      {openId && (
        <div className="rounded-xl border border-indigo-500/40 bg-zinc-900/60 p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold">{detailProject?.projectName ?? openId}</h3>
            <Link
              href="/"
              className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700"
            >
              ← Back
            </Link>
          </div>

          {detailLoading && <p className="text-sm text-zinc-400">Opening project...</p>}
          {detailError && (
            <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{detailError}</p>
          )}

          {detail && detailProject && (
            <div className="space-y-4">
              <WorkflowStepper current={STEP_FOR_TAB[activeTab]} />
              <div className="flex flex-wrap gap-2 border-b border-zinc-800 pb-2">
                {WORKSPACE_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      activeTab === t.id
                        ? "bg-indigo-600 text-white"
                        : "border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {activeTab === "overview" && (
                <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={runAgain}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold transition hover:bg-indigo-500"
                >
                  Run again
                </button>
                <button
                  type="button"
                  onClick={() => void exportZip()}
                  disabled={exporting}
                  className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700 disabled:opacity-50"
                >
                  {exporting ? "Exporting…" : "Export (.zip)"}
                </button>
                <button
                  type="button"
                  onClick={() => void openFolder()}
                  className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700"
                >
                  Open folder
                </button>
              </div>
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

                </>
              )}

              {activeTab === "sourcepack" && (
                <>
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
                  <label className="flex items-center gap-2" title="Include full raw output (debug header + stderr) instead of the distilled stdout">
                    <input
                      type="checkbox"
                      checked={spRawMode}
                      onChange={() => setSpRawMode((v) => !v)}
                      className="h-4 w-4 accent-indigo-500"
                    />
                    Raw mode (full output)
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void generateSourcePack()}
                    disabled={spLoading}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold transition hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {spLoading ? "Generating..." : "Generate Source Pack"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void generateLocalAnalysis()}
                    disabled={localLoading}
                    title="Run the source pack through your local Ollama model and save it to Analysis Outputs"
                    className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold transition hover:bg-violet-500 disabled:opacity-50"
                  >
                    {localLoading ? "Analyzing locally…" : "Analyze locally (Ollama)"}
                  </button>
                </div>

                {localError && (
                  <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{localError}</p>
                )}
                {localResult?.success && (
                  <p className="text-sm text-emerald-400">
                    Local analysis saved{localResult.model ? ` (${localResult.model})` : ""} — see
                    Analysis Outputs below.
                    {localResult.savedPath ? (
                      <span className="block break-all font-mono text-xs text-zinc-500">
                        {localResult.savedPath}
                      </span>
                    ) : null}
                  </p>
                )}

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

                </>
              )}

              {activeTab === "analysis" && (
                <>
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

                </>
              )}

              {activeTab === "reports" && (
                <>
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
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

