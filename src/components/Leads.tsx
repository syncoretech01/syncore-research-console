"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { inputClass } from "@/components/ui";
import { useToast } from "@/components/Toaster";

interface ProjectSummary {
  id: string;
  projectName: string;
  createdAt: string | null;
  tags: string[];
}

const STATUS_TAGS = ["contacted", "won", "lost"] as const;
type Status = "new" | (typeof STATUS_TAGS)[number];

const FILTERS: { key: "all" | Status; label: string }[] = [
  { key: "all", label: "All" },
  { key: "new", label: "New" },
  { key: "contacted", label: "Contacted" },
  { key: "won", label: "Won" },
  { key: "lost", label: "Lost" },
];

function statusOf(tags: string[]): Status {
  return (STATUS_TAGS.find((s) => tags.includes(s)) as Status) ?? "new";
}

function hostOf(projectName: string): string {
  const m = projectName.match(/^Prospect:\s*(.+)$/i);
  return (m ? m[1] : projectName).trim();
}

const STATUS_STYLE: Record<Status, string> = {
  new: "bg-zinc-800 text-zinc-300",
  contacted: "bg-amber-950 text-amber-300",
  won: "bg-emerald-950 text-emerald-300",
  lost: "bg-red-950 text-red-300",
};

export default function Leads() {
  const toast = useToast();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | Status>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const data = await fetch("/api/projects").then((r) => r.json());
        setProjects(Array.isArray(data?.projects) ? data.projects : []);
      } catch {
        // empty state covers it
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Leads = prospect projects (auto-tagged "cold-email").
  const leads = useMemo(
    () => projects.filter((p) => p.tags?.includes("cold-email")),
    [projects],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter((p) => {
      if (filter !== "all" && statusOf(p.tags) !== filter) return false;
      if (q && !hostOf(p.projectName).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [leads, filter, query]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: leads.length, new: 0, contacted: 0, won: 0, lost: 0 };
    for (const p of leads) c[statusOf(p.tags)] += 1;
    return c;
  }, [leads]);

  async function setStatus(p: ProjectSummary, status: Status) {
    const base = p.tags.filter((t) => !(STATUS_TAGS as readonly string[]).includes(t));
    const nextTags = status === "new" ? base : [...base, status];
    // Optimistic update.
    setProjects((prev) => prev.map((x) => (x.id === p.id ? { ...x, tags: nextTags } : x)));
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(p.id)}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tags: nextTags }),
      });
      const data = await res.json();
      if (!data?.success) throw new Error(data?.error ?? "failed");
    } catch {
      toast("Could not update status", "error");
      // Revert.
      setProjects((prev) => prev.map((x) => (x.id === p.id ? p : x)));
    }
  }

  return (
    <>
      <header className="mb-6 border-b border-zinc-800 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Leads</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Your prospect pipeline — every cold-email brief, with a status you can move as you work it.
          Leads come from{" "}
          <Link href="/prospect" className="text-indigo-300 hover:underline">
            Prospect
          </Link>{" "}
          and the{" "}
          <Link href="/pipeline" className="text-indigo-300 hover:underline">
            Lead Pipeline
          </Link>
          .
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap rounded-lg border border-zinc-800 bg-zinc-900/40 p-1 text-xs">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded-md px-3 py-1 font-medium transition ${
                filter === f.key ? "bg-indigo-600 text-white" : "text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              {f.label} <span className="text-zinc-500">({counts[f.key] ?? 0})</span>
            </button>
          ))}
        </div>
        <input
          className={`${inputClass} max-w-xs`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by domain…"
        />
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : leads.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-6 text-sm text-zinc-400">
          No leads yet. Build some with the{" "}
          <Link href="/pipeline" className="text-indigo-300 hover:underline">
            Lead Pipeline
          </Link>{" "}
          or{" "}
          <Link href="/prospect" className="text-indigo-300 hover:underline">
            Prospect mode
          </Link>
          .
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((p) => {
            const status = statusOf(p.tags);
            return (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{hostOf(p.projectName)}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[status]}`}>
                      {status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : ""}
                    {p.tags.filter((t) => t !== "cold-email" && !(STATUS_TAGS as readonly string[]).includes(t)).length
                      ? ` · ${p.tags.filter((t) => t !== "cold-email" && !(STATUS_TAGS as readonly string[]).includes(t)).join(", ")}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["new", "contacted", "won"] as Status[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void setStatus(p, s)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        status === s ? "bg-indigo-600 text-white" : "border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                  <Link
                    href={`/projects/${encodeURIComponent(p.id)}?tab=sourcepack`}
                    className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold transition hover:bg-indigo-500"
                  >
                    Brief →
                  </Link>
                </div>
              </div>
            );
          })}
          {visible.length === 0 && (
            <p className="text-sm text-zinc-500">No leads match this filter.</p>
          )}
        </div>
      )}
    </>
  );
}
