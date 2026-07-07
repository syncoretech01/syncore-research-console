"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/Brand";
import { modeLabel } from "@/lib/researchModes";

interface ProjectSummary {
  id: string;
  projectName: string;
  researchMode: string;
  baseTopic: string;
  market: string;
  createdAt: string | null;
  tags: string[];
}

interface Digest {
  name: string;
  content: string;
  modified: string;
}

const QUICK_ACTIONS: { href: string; label: string; sub: string }[] = [
  { href: "/research", label: "New Research", sub: "Configure a run from scratch" },
  { href: "/pipeline", label: "Lead Pipeline ✨", sub: "Discover → brief each new lead" },
  { href: "/prospect", label: "New Prospect", sub: "One domain → cold-email brief" },
  { href: "/watchlist", label: "Run Watchlist", sub: "Batch + nightly digests" },
];

function StatTile({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
      <p className="text-2xl font-semibold text-zinc-100">{value}</p>
      <p className="mt-1 text-xs text-zinc-400">{label}</p>
    </div>
  );
}

export default function Dashboard() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [digests, setDigests] = useState<Digest[]>([]);
  const [watchCount, setWatchCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const [p, d, w] = await Promise.all([
          fetch("/api/projects").then((r) => r.json()),
          fetch("/api/watchlist/digests").then((r) => r.json()),
          fetch("/api/watchlist").then((r) => r.json()),
        ]);
        setProjects(Array.isArray(p?.projects) ? p.projects : []);
        setDigests(Array.isArray(d?.digests) ? d.digests : []);
        setWatchCount(Array.isArray(w?.entries) ? w.entries.length : 0);
      } catch {
        // ignore — empty states cover it
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const leadCount = projects.filter((p) => p.tags?.includes("cold-email")).length;
  const latest = digests[0];
  const digestPreview = latest ? latest.content.split(/\r?\n/).slice(0, 16).join("\n") : "";

  return (
    <>
      <header className="mb-6 border-b border-zinc-800 pb-6">
        <div className="flex items-center gap-3">
          <BrandMark className="h-9 w-9" />
          <h1 className="text-2xl font-semibold tracking-tight">Syncore Research — Home</h1>
        </div>
        <p className="mt-2 text-sm text-zinc-400">
          Your lead-gen &amp; research cockpit. Start a run, work your pipeline, or check what came in
          overnight.
        </p>
      </header>

      {/* Quick actions */}
      <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_ACTIONS.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 transition hover:border-indigo-500/60 hover:bg-indigo-950/10"
          >
            <span className="block text-sm font-semibold">{a.label}</span>
            <span className="mt-1 block text-xs text-zinc-400">{a.sub}</span>
          </Link>
        ))}
      </section>

      {/* Stats */}
      <section className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Projects" value={loading ? "—" : projects.length} />
        <StatTile label="Leads (cold-email)" value={loading ? "—" : leadCount} />
        <StatTile label="Watches saved" value={loading ? "—" : watchCount} />
        <StatTile label="Digests" value={loading ? "—" : digests.length} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Latest digest */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-base font-semibold">Latest digest</h2>
            <Link href="/watchlist" className="text-xs text-indigo-300 hover:underline">
              All digests →
            </Link>
          </div>
          {latest ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
              <p className="mb-2 font-mono text-xs text-zinc-500">
                {latest.name} · {new Date(latest.modified).toLocaleString()}
              </p>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-xs text-zinc-300">
                {digestPreview}
                {latest.content.split(/\r?\n/).length > 16 ? "\n…" : ""}
              </pre>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-6 text-sm text-zinc-400">
              No digests yet. Run the{" "}
              <Link href="/pipeline" className="text-indigo-300 hover:underline">
                Lead Pipeline
              </Link>{" "}
              or your{" "}
              <Link href="/watchlist" className="text-indigo-300 hover:underline">
                Watchlist
              </Link>{" "}
              to produce one.
            </div>
          )}
        </section>

        {/* Recent projects */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-base font-semibold">Recent projects</h2>
            <Link href="/projects" className="text-xs text-indigo-300 hover:underline">
              All projects →
            </Link>
          </div>
          {loading ? (
            <p className="text-sm text-zinc-500">Loading…</p>
          ) : projects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-6 text-sm text-zinc-400">
              No projects yet. Start with{" "}
              <Link href="/research" className="text-indigo-300 hover:underline">
                New Research
              </Link>
              .
            </div>
          ) : (
            <div className="space-y-2">
              {projects.slice(0, 6).map((p) => (
                <Link
                  key={p.id}
                  href={`/projects/${encodeURIComponent(p.id)}`}
                  className="block rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 transition hover:border-indigo-500/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{p.projectName || p.id}</span>
                    <span className="shrink-0 text-xs text-zinc-500">
                      {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : ""}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-zinc-500">
                    {modeLabel(p.researchMode)}
                    {p.baseTopic ? ` · ${p.baseTopic}` : ""}
                    {p.market ? ` · ${p.market}` : ""}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
