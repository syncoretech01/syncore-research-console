"use client";

/**
 * Niche Board — surfaces campaign post-mortems the CRM exports back into
 * `C:\research\.syncore\postmortems\` so the next niche decision learns from the
 * last campaign. Read-only: it lists what's on disk and clearly flags any file
 * that could not be parsed. No writes, no delete.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface PostMortem {
  file: string;
  campaignId?: string;
  campaignName?: string;
  niche?: string;
  geography?: string;
  consoleProjectId?: string;
  decision?: string;
  outcome?: string;
  metrics?: Record<string, string>;
  whatWorked?: string[];
  whatDidntWork?: string[];
  nextNiche?: string;
  recommendations?: string[];
  generatedAt?: string;
  modified: string;
}

interface FlaggedFile {
  file: string;
  reason: string;
}

interface Response {
  success: boolean;
  error?: string;
  imported?: PostMortem[];
  flagged?: FlaggedFile[];
}

function decisionClass(decision?: string): string {
  const d = (decision ?? "").toUpperCase();
  if (d === "SCALE") return "bg-emerald-950/60 text-emerald-300 border-emerald-900/60";
  if (d === "STOP" || d === "SKIP") return "bg-red-950/40 text-red-300 border-red-900/60";
  if (d === "REVISE" || d === "HOLD") return "bg-amber-950/40 text-amber-300 border-amber-900/60";
  return "bg-zinc-800 text-zinc-300 border-zinc-700";
}

function List({ label, items, tone }: { label: string; items?: string[]; tone: string }) {
  if (!items || items.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <ul className={`mt-1 list-disc pl-5 text-sm ${tone}`}>
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}

export default function NicheBoard() {
  const [imported, setImported] = useState<PostMortem[]>([]);
  const [flagged, setFlagged] = useState<FlaggedFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/postmortems");
      const data: Response = await res.json();
      if (data.success) {
        setImported(data.imported ?? []);
        setFlagged(data.flagged ?? []);
        setError(null);
      } else {
        setError(data.error ?? "Failed to load post-mortems.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load post-mortems.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Intentional one-time data fetch on mount (setState runs only after the
    // request resolves). Documented exception to set-state-in-effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Niche Board</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            Campaign post-mortems the CRM has exported back to{" "}
            <span className="font-mono text-zinc-300">C:\research\.syncore\postmortems</span>. Use
            what the last campaign learned to inform the next niche you test. Read-only.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void load();
          }}
          disabled={loading}
          className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700 disabled:opacity-50"
        >
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>

      {error && (
        <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>
      )}

      {!loading && !error && imported.length === 0 && flagged.length === 0 && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-6 text-center">
          <p className="text-sm text-zinc-400">No campaign post-mortems yet.</p>
          <p className="mt-1 text-xs text-zinc-500">
            When the CRM finishes a campaign, drop its post-mortem JSON into{" "}
            <span className="font-mono">.syncore\postmortems</span> and it will appear here.
          </p>
        </div>
      )}

      {imported.map((p) => (
        <article
          key={p.file}
          className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                {p.niche || p.campaignName || p.file}
                {p.geography && <span className="text-zinc-400"> · {p.geography}</span>}
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                {p.file}
                {p.generatedAt ? ` · ${p.generatedAt}` : ` · ${p.modified}`}
              </p>
            </div>
            {p.decision && (
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${decisionClass(
                  p.decision,
                )}`}
              >
                {p.decision}
              </span>
            )}
          </div>

          {p.outcome && <p className="text-sm text-zinc-300">{p.outcome}</p>}

          {p.metrics && Object.keys(p.metrics).length > 0 && (
            <div className="flex flex-wrap gap-2">
              {Object.entries(p.metrics).map(([k, v]) => (
                <span
                  key={k}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs"
                >
                  <span className="text-zinc-500">{k}: </span>
                  <span className="font-semibold text-zinc-200">{v}</span>
                </span>
              ))}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <List label="What worked" items={p.whatWorked} tone="text-emerald-300" />
            <List label="What didn't work" items={p.whatDidntWork} tone="text-amber-300" />
          </div>
          <List label="Recommendations" items={p.recommendations} tone="text-zinc-300" />

          {(p.nextNiche || p.consoleProjectId) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-zinc-800 pt-3 text-xs">
              {p.nextNiche && (
                <span className="text-zinc-400">
                  Next niche to test:{" "}
                  <span className="font-semibold text-indigo-300">{p.nextNiche}</span>
                </span>
              )}
              {p.consoleProjectId && (
                <Link
                  href={`/projects/${encodeURIComponent(p.consoleProjectId)}`}
                  className="font-medium text-indigo-400 transition hover:text-indigo-300"
                >
                  Open originating project →
                </Link>
              )}
            </div>
          )}
        </article>
      ))}

      {flagged.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-900/50 bg-amber-950/10 p-4">
          <h3 className="text-sm font-semibold text-amber-300">
            {flagged.length} file{flagged.length === 1 ? "" : "s"} could not be read
          </h3>
          <p className="text-xs text-zinc-400">
            These are left untouched — fix or re-export them from the CRM. They don&apos;t affect the
            post-mortems above.
          </p>
          <ul className="mt-1 space-y-1">
            {flagged.map((f) => (
              <li key={f.file} className="text-xs">
                <span className="font-mono text-amber-200">{f.file}</span>
                <span className="text-zinc-500"> — {f.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
