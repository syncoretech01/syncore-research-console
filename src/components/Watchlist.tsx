"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/Toaster";
import { readSse } from "@/lib/sse";

interface WatchlistEntry {
  id: string;
  label: string;
  payload: Record<string, unknown>;
  kind?: "autopilot" | "lead-pipeline";
  createdAt: string;
}

interface Digest {
  name: string;
  content: string;
  modified: string;
}

function entrySummary(entry: WatchlistEntry): string {
  const payload = entry.payload;
  const str = (k: string) => (typeof payload[k] === "string" ? (payload[k] as string) : "");
  const market = str("market") ? ` · ${str("market")}` : "";
  if (entry.kind === "lead-pipeline") {
    const niche = str("niche") || "—";
    const max = payload.maxProspects != null ? ` · max ${payload.maxProspects}` : "";
    return `Lead pipeline · ${niche}${market}${max}`;
  }
  const topic = str("baseTopic") || "—";
  const channels = Array.isArray(payload.channels) ? (payload.channels as string[]).length : 0;
  return `${topic}${market} · ${channels} channel${channels === 1 ? "" : "s"}`;
}

export default function Watchlist() {
  const toast = useToast();
  const [entries, setEntries] = useState<WatchlistEntry[]>([]);
  const [digests, setDigests] = useState<Digest[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string[]>([]);
  const [openDigest, setOpenDigest] = useState<string | null>(null);

  // Note: no synchronous setState here — `loading` starts true on mount, and the
  // manual Refresh button just re-fetches (it doesn't need to flip loading again).
  const load = useCallback(async () => {
    try {
      const [w, d] = await Promise.all([
        fetch("/api/watchlist").then((r) => r.json()),
        fetch("/api/watchlist/digests").then((r) => r.json()),
      ]);
      setEntries(w?.entries ?? []);
      setDigests(d?.digests ?? []);
    } catch {
      // ignore — surfaced by the empty state
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load: inline async so no setState runs synchronously in the effect.
  useEffect(() => {
    void (async () => {
      try {
        const [w, d] = await Promise.all([
          fetch("/api/watchlist").then((r) => r.json()),
          fetch("/api/watchlist/digests").then((r) => r.json()),
        ]);
        setEntries(w?.entries ?? []);
        setDigests(d?.digests ?? []);
      } catch {
        // ignore — surfaced by the empty state
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function remove(id: string) {
    try {
      await fetch(`/api/watchlist?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setEntries((prev) => prev.filter((e) => e.id !== id));
      toast("Removed from watchlist", "info");
    } catch {
      toast("Could not remove", "error");
    }
  }

  async function sendToTelegram(content: string) {
    try {
      const res = await fetch("/api/notify/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: content }),
      });
      const data = await res.json();
      if (data?.success) toast("Sent to Telegram", "success");
      else toast(data?.error ?? "Could not send", "error");
    } catch {
      toast("Could not send to Telegram", "error");
    }
  }

  async function runAll() {
    if (entries.length === 0) return;
    setRunning(true);
    setProgress([]);
    try {
      const res = await fetch("/api/watchlist/run", { method: "POST" });
      if (!res.ok || !res.body) {
        toast("Watchlist run failed to start", "error");
        return;
      }
      await readSse(res, (event) => {
        const type = event.type as string;
        if (type === "entry-start") {
          setProgress((p) => [...p, `▶ ${event.label as string} (${(event.index as number) + 1}/${event.total})`]);
        } else if (type === "entry-done") {
          const s = event.summary as { ok: boolean; label: string; projectId?: string; error?: string };
          setProgress((p) => [
            ...p,
            s.ok ? `  ✓ ${s.label} → ${s.projectId}` : `  ✗ ${s.label} — ${s.error ?? "failed"}`,
          ]);
        } else if (type === "done") {
          toast("Watchlist digest ready", "success");
          void load();
        } else if (type === "error") {
          toast((event.error as string) ?? "Watchlist run failed", "error");
        }
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Watchlist run failed", "error");
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <header className="mb-6 border-b border-zinc-800 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Watchlist</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Saved research requests you can re-run in one batch (manually or on a schedule). Each run
          uses Autopilot — research → source pack → local analysis → final report — and writes a
          digest summarizing every watch.
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          Add a watch from{" "}
          <Link href="/research" className="text-indigo-300 hover:underline">
            New Research
          </Link>{" "}
          (fill the form, then &ldquo;Save to watchlist&rdquo;). To run nightly, schedule{" "}
          <code className="rounded bg-zinc-800 px-1">scripts/run-watchlist.ps1</code> with Windows
          Task Scheduler while the app is running.
        </p>
      </header>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={runAll}
          disabled={running || entries.length === 0}
          className="rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold transition hover:bg-violet-500 disabled:opacity-50"
        >
          {running ? "Running watchlist…" : "Run all now ✨"}
        </button>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium transition hover:bg-zinc-700"
        >
          Refresh
        </button>
        <span className="text-xs text-zinc-500">
          {entries.length} watch{entries.length === 1 ? "" : "es"} saved
        </span>
      </div>

      {progress.length > 0 && (
        <section className="mb-6 rounded-xl border border-violet-500/40 bg-zinc-900/40 p-5">
          <h2 className="mb-2 text-base font-semibold">Run progress</h2>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs text-zinc-300">
            {progress.join("\n")}
          </pre>
        </section>
      )}

      {/* Saved watches */}
      <section className="mb-8 space-y-3">
        <h2 className="text-base font-semibold">Saved watches</h2>
        {loading ? (
          <p className="text-sm text-zinc-500">Loading…</p>
        ) : entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-6 text-sm text-zinc-400">
            No watches yet. Configure a run on{" "}
            <Link href="/research" className="text-indigo-300 hover:underline">
              New Research
            </Link>{" "}
            and click &ldquo;Save to watchlist&rdquo;.
          </div>
        ) : (
          entries.map((e) => (
            <div
              key={e.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
            >
              <div>
                <p className="text-sm font-semibold">{e.label}</p>
                <p className="mt-0.5 text-xs text-zinc-500">{entrySummary(e)}</p>
              </div>
              <button
                type="button"
                onClick={() => void remove(e.id)}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-red-900/40 hover:text-red-300"
              >
                Remove
              </button>
            </div>
          ))
        )}
      </section>

      {/* Digests */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Digests</h2>
        {digests.length === 0 ? (
          <p className="text-sm text-zinc-500">No digests yet — run the watchlist to produce one.</p>
        ) : (
          digests.map((d) => (
            <div key={d.name} className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setOpenDigest((cur) => (cur === d.name ? null : d.name))}
                  className="flex flex-1 items-center justify-between gap-2 text-left"
                >
                  <span className="font-mono text-sm text-zinc-300">{d.name}</span>
                  <span className="text-xs text-zinc-500">
                    {new Date(d.modified).toLocaleString()} · {openDigest === d.name ? "hide" : "view"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void sendToTelegram(d.content)}
                  title="Send this digest to your configured Telegram chat"
                  className="shrink-0 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:bg-zinc-700"
                >
                  Send to Telegram
                </button>
              </div>
              {openDigest === d.name && (
                <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-950 p-4 text-xs text-zinc-300">
                  {d.content}
                </pre>
              )}
            </div>
          ))
        )}
      </section>
    </>
  );
}
