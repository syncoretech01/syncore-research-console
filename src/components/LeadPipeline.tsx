"use client";

import { useState } from "react";
import Link from "next/link";
import { inputClass, labelClass } from "@/components/ui";
import { useToast } from "@/components/Toaster";
import { readSse } from "@/lib/sse";
import { SERVICE_FOCUS } from "@/lib/researchModes";

interface ProspectOutcome {
  host: string;
  ok: boolean;
  projectId?: string;
  error?: string;
}

export default function LeadPipeline() {
  const toast = useToast();
  const [niche, setNiche] = useState("");
  const [market, setMarket] = useState("");
  const [service, setService] = useState("");
  const [maxProspects, setMaxProspects] = useState("5");
  const [extraExa, setExtraExa] = useState("");

  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [prospects, setProspects] = useState<ProspectOutcome[]>([]);
  const [digest, setDigest] = useState<string | null>(null);
  const [discoveryId, setDiscoveryId] = useState<string | null>(null);

  function pipelinePayload() {
    return {
      niche: niche.trim(),
      market: market.trim(),
      service: service.trim(),
      maxProspects: Number(maxProspects) || 5,
      extraExaQueries: extraExa
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean),
    };
  }

  async function saveToWatchlist() {
    if (!niche.trim()) {
      toast("Enter a niche / topic first.", "error");
      return;
    }
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: `Lead pipeline: ${niche.trim()}${market.trim() ? ` (${market.trim()})` : ""}`,
          kind: "lead-pipeline",
          payload: pipelinePayload(),
        }),
      });
      const data = await res.json();
      if (data?.success) toast("Saved to watchlist — runs with your nightly batch", "success");
      else toast(data?.error ?? "Could not save to watchlist", "error");
    } catch {
      toast("Could not save to watchlist", "error");
    }
  }

  async function run() {
    if (!niche.trim()) {
      toast("Enter a niche / topic first.", "error");
      return;
    }
    setRunning(true);
    setLog([]);
    setProspects([]);
    setDigest(null);
    setDiscoveryId(null);
    try {
      const res = await fetch("/api/research/lead-pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pipelinePayload()),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        toast(data?.error ?? "Lead pipeline failed to start", "error");
        return;
      }
      await readSse(res, (event) => {
        const type = event.type as string;
        if (type === "stage") {
          setLog((l) => [...l, `• ${event.message as string}`]);
        } else if (type === "discovered") {
          const domains = (event.domains as string[]) ?? [];
          const skipped = (event.skipped as string[]) ?? [];
          const overCap = (event.overCap as string[]) ?? [];
          setLog((l) => [
            ...l,
            `Found ${domains.length} to prospect · ${skipped.length} already prospected · ${overCap.length} over cap`,
          ]);
        } else if (type === "prospect-start") {
          setLog((l) => [
            ...l,
            `▶ ${event.host as string} (${(event.index as number) + 1}/${event.total as number})`,
          ]);
        } else if (type === "prospect-done") {
          const o = event.outcome as ProspectOutcome;
          setProspects((p) => [...p, o]);
          setLog((l) => [...l, o.ok ? `  ✓ ${o.host} → ${o.projectId}` : `  ✗ ${o.host} — ${o.error ?? "failed"}`]);
        } else if (type === "done") {
          setDigest((event.digestContent as string) ?? null);
          setDiscoveryId((event.discoveryProjectId as string) ?? null);
          toast("Lead pipeline complete", "success");
        } else if (type === "error") {
          toast((event.error as string) ?? "Lead pipeline failed", "error");
        }
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Lead pipeline failed", "error");
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <header className="mb-6 border-b border-zinc-800 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Lead Pipeline</h1>
        <p className="mt-2 text-sm text-zinc-400">
          One run, end to end: discover businesses in a niche, extract their domains, skip anyone
          you&apos;ve already prospected, and auto-build a cold-email brief for each new lead — then a
          digest. Discovery uses Exa (no login needed); each brief also reads the prospect&apos;s site.
        </p>
        <p className="mt-2 text-xs text-zinc-500">
          The digest is saved with your other{" "}
          <Link href="/watchlist" className="text-indigo-300 hover:underline">
            Watchlist digests
          </Link>
          . Keep the max modest — each lead is a full research run.
        </p>
      </header>

      <section className="mb-6 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1">
            <span className={labelClass}>Niche / topic</span>
            <input
              className={inputClass}
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              placeholder="e.g. dental clinics"
            />
          </label>
          <label className="space-y-1">
            <span className={labelClass}>Market / location</span>
            <input
              className={inputClass}
              value={market}
              onChange={(e) => setMarket(e.target.value)}
              placeholder="e.g. Dubai"
            />
          </label>
          <label className="space-y-1">
            <span className={labelClass}>Service to sell</span>
            <select className={inputClass} value={service} onChange={(e) => setService(e.target.value)}>
              <option value="">— none —</option>
              {SERVICE_FOCUS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className={labelClass}>Max prospects this run (1-15)</span>
            <input
              type="number"
              min={1}
              max={15}
              className={inputClass}
              value={maxProspects}
              onChange={(e) => setMaxProspects(e.target.value)}
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className={labelClass}>Extra discovery queries (optional, one per line)</span>
            <textarea
              className={`${inputClass} min-h-[60px] resize-y font-mono`}
              value={extraExa}
              onChange={(e) => setExtraExa(e.target.value)}
              placeholder={"affordable dental clinics Dubai\ndental implant specialists Dubai"}
            />
          </label>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={run}
            disabled={running}
            className="rounded-lg bg-violet-600 px-6 py-2.5 text-sm font-semibold transition hover:bg-violet-500 disabled:opacity-50"
          >
            {running ? "Running pipeline…" : "Run Lead Pipeline ✨"}
          </button>
          <button
            type="button"
            onClick={() => void saveToWatchlist()}
            disabled={running}
            title="Save this pipeline to the Watchlist so it runs with your nightly batch."
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium transition hover:bg-zinc-700 disabled:opacity-50"
          >
            Save to watchlist
          </button>
          <span className="text-xs text-zinc-500">
            Discover → dedup → brief each new lead → digest
          </span>
        </div>
      </section>

      {log.length > 0 && (
        <section className="mb-6 rounded-xl border border-violet-500/40 bg-zinc-900/40 p-5">
          <h2 className="mb-2 text-base font-semibold">Progress</h2>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-mono text-xs text-zinc-300">
            {log.join("\n")}
          </pre>
        </section>
      )}

      {prospects.length > 0 && (
        <section className="mb-6 space-y-2">
          <h2 className="text-base font-semibold">Prospect briefs</h2>
          {prospects.map((p) => (
            <div
              key={p.host}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                p.ok ? "border-emerald-900/60 bg-emerald-950/10" : "border-red-900/60 bg-red-950/10"
              }`}
            >
              <span className="text-sm font-semibold">{p.host}</span>
              {p.ok && p.projectId ? (
                <Link
                  href={`/projects/${encodeURIComponent(p.projectId)}?tab=sourcepack`}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold transition hover:bg-indigo-500"
                >
                  Open brief →
                </Link>
              ) : (
                <span className="text-xs text-red-300">{p.error ?? "failed"}</span>
              )}
            </div>
          ))}
        </section>
      )}

      {digest && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Digest</h2>
            {discoveryId && (
              <Link
                href={`/projects/${encodeURIComponent(discoveryId)}`}
                className="text-xs text-indigo-300 hover:underline"
              >
                Open discovery project →
              </Link>
            )}
          </div>
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-950 p-4 text-xs text-zinc-300">
            {digest}
          </pre>
        </section>
      )}
    </>
  );
}
