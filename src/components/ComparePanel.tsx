"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { inputClass, labelClass } from "./ui";
import { useToast } from "./Toaster";
import { channelLabel, modeLabel } from "@/lib/labels";
import { BrandMark } from "@/components/Brand";
import type {
  ProjectSummary,
  ProjectsResponse,
  ProjectDetailResponse,
  ReportMeta,
  ReportsResponse,
  ReportContentResponse,
} from "@/lib/apiTypes";

interface CompareSide {
  project: ProjectSummary | null;
  reports: ReportMeta[];
  reportId: string;
  setReportId: (id: string) => void;
  content: string | null;
  loading: boolean;
  error: string | null;
}

/** Load one project's summary + reports + the selected report's content. */
function useCompareSide(id: string): CompareSide {
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [reports, setReports] = useState<ReportMeta[]>([]);
  const [reportId, setReportId] = useState("");
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Project detail + report list (re-runs when the chosen project changes).
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!id) {
        setProject(null);
        setReports([]);
        setReportId("");
        setContent(null);
        setError(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      setContent(null);
      try {
        const [dRes, rRes] = await Promise.all([
          fetch(`/api/projects/${encodeURIComponent(id)}`),
          fetch(`/api/projects/${encodeURIComponent(id)}/reports`),
        ]);
        const detail: ProjectDetailResponse = await dRes.json();
        const reportsData: ReportsResponse = await rRes.json();
        if (cancelled) return;
        if (detail.success) setProject(detail.project ?? null);
        else setError(detail.error ?? "Failed to load project.");
        const list = reportsData.success ? reportsData.reports ?? [] : [];
        setReports(list);
        setReportId(list[0]?.id ?? "");
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load project.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Selected report content (re-runs when the project or chosen report changes).
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!id || !reportId) {
        setContent(null);
        return;
      }
      try {
        const res = await fetch(
          `/api/projects/${encodeURIComponent(id)}/reports/${encodeURIComponent(reportId)}`,
        );
        const data: ReportContentResponse = await res.json();
        if (cancelled) return;
        setContent(data.success ? data.content ?? "" : null);
      } catch {
        if (!cancelled) setContent(null);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [id, reportId]);

  return { project, reports, reportId, setReportId, content, loading, error };
}

/** Assemble a markdown block for one side (metadata + selected report). */
function buildSideMarkdown(side: CompareSide): string {
  const p = side.project;
  if (!p) return "_No project selected._";
  const report = side.reports.find((r) => r.id === side.reportId) ?? null;
  const lines = [
    `**${p.projectName}**`,
    "",
    `- Research mode: ${p.researchMode ? modeLabel(p.researchMode) : "—"}`,
    `- Base topic: ${p.baseTopic || "—"}`,
    `- Market: ${p.market || "—"}`,
    `- ICP: ${p.icp || "—"}`,
    `- Channels: ${p.channels.length ? p.channels.map(channelLabel).join(", ") : "—"}`,
    `- Tags: ${p.tags.length ? p.tags.map((t) => `#${t}`).join(", ") : "—"}`,
  ];
  if (report) {
    lines.push("", `### Report: ${report.title}`, "", side.content ?? "_(report content unavailable)_");
  } else {
    lines.push("", "_No report available for this project._");
  }
  return lines.join("\n");
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-sm">
      <span className="w-28 shrink-0 text-zinc-500">{label}</span>
      <span className="text-zinc-200">{value}</span>
    </div>
  );
}

function Column({ side, projectId }: { side: CompareSide; projectId: string }) {
  const p = side.project;
  if (!projectId) {
    return (
      <p className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-5 text-sm text-zinc-500">
        Select a project to compare.
      </p>
    );
  }
  if (side.loading) {
    return (
      <p className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 text-sm text-zinc-400">
        Loading…
      </p>
    );
  }
  if (side.error) {
    return (
      <p className="rounded-xl border border-red-900/60 bg-red-950/10 p-5 text-sm text-red-300">
        {side.error}
      </p>
    );
  }
  if (!p) return null;

  return (
    <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-base font-semibold">{p.projectName}</h3>
        <Link
          href={`/projects/${encodeURIComponent(p.id)}`}
          className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700"
        >
          Open →
        </Link>
      </div>

      <div className="space-y-1">
        <MetaRow label="Research mode" value={p.researchMode ? modeLabel(p.researchMode) : "—"} />
        <MetaRow label="Base topic" value={p.baseTopic || "—"} />
        <MetaRow label="Market" value={p.market || "—"} />
        <MetaRow label="ICP" value={p.icp || "—"} />
        <MetaRow
          label="Channels"
          value={p.channels.length ? p.channels.map(channelLabel).join(", ") : "—"}
        />
        <MetaRow label="Files" value={String(p.filesCount)} />
      </div>

      {p.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {p.tags.map((t) => (
            <span key={t} className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">
              #{t}
            </span>
          ))}
        </div>
      )}

      <div className="space-y-2 border-t border-zinc-800 pt-3">
        {side.reports.length === 0 ? (
          <p className="text-sm text-zinc-500">No reports in this project yet.</p>
        ) : (
          <>
            <label className="space-y-1">
              <span className={labelClass}>Report</span>
              <select
                className={inputClass}
                value={side.reportId}
                onChange={(e) => side.setReportId(e.target.value)}
              >
                {side.reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.type})
                  </option>
                ))}
              </select>
            </label>
            {side.content === null ? (
              <p className="text-sm text-zinc-500">Loading report…</p>
            ) : (
              <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-950 p-3 text-xs text-zinc-300">
                {side.content || "_(empty report)_"}
              </pre>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function ComparePanel() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [aId, setAId] = useState("");
  const [bId, setBId] = useState("");
  const toast = useToast();

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/projects");
        const data: ProjectsResponse = await res.json();
        if (data.success) setProjects(data.projects ?? []);
        else setListError(data.error ?? "Failed to load projects.");
      } catch (e) {
        setListError(e instanceof Error ? e.message : "Failed to load projects.");
      }
    };
    void load();
  }, []);

  const a = useCompareSide(aId);
  const b = useCompareSide(bId);

  async function copyCombined() {
    const md = [
      "# Project Comparison",
      "",
      "## A",
      "",
      buildSideMarkdown(a),
      "",
      "---",
      "",
      "## B",
      "",
      buildSideMarkdown(b),
      "",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(md);
      toast("Combined comparison copied", "success");
    } catch {
      toast("Could not copy to clipboard", "error");
    }
  }

  const picker = (label: string, value: string, onChange: (v: string) => void, other: string) => (
    <label className="flex-1 space-y-1">
      <span className={labelClass}>{label}</span>
      <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">— select a project —</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.projectName}
            {p.id === other ? " (already selected)" : ""}
          </option>
        ))}
      </select>
    </label>
  );

  const bothSelected = Boolean(aId && bId);

  return (
    <>
      <header className="mb-6 border-b border-zinc-800 pb-6">
        <div className="flex items-center gap-3">
          <BrandMark className="h-9 w-9" />
          <h1 className="text-2xl font-semibold tracking-tight">Compare Projects</h1>
        </div>
        <p className="mt-2 text-sm text-zinc-400">
          Put two niches or competitors side by side — metadata and a chosen report — then copy a
          combined comparison.
        </p>
      </header>

      <section className="mb-6 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        {listError && (
          <p className="mb-3 rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{listError}</p>
        )}
        {projects.length < 2 ? (
          <div className="text-sm text-zinc-400">
            <p>You need at least two projects to compare.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href="/research"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
              >
                New Research →
              </Link>
              <Link
                href="/projects"
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700"
              >
                View projects
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3 sm:flex-row">
              {picker("Project A", aId, setAId, bId)}
              {picker("Project B", bId, setBId, aId)}
            </div>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => void copyCombined()}
                disabled={!bothSelected}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
              >
                Copy combined comparison
              </button>
            </div>
          </>
        )}
      </section>

      {projects.length >= 2 && (
        <div className="grid gap-4 md:grid-cols-2">
          <Column side={a} projectId={aId} />
          <Column side={b} projectId={bId} />
        </div>
      )}
    </>
  );
}
