"use client";

import { useState } from "react";
import Link from "next/link";
import { inputClass, labelClass } from "./ui";
import CopyablePrompt from "./CopyablePrompt";
import { useToast } from "./Toaster";
import { readSse } from "@/lib/sse";
import { SERVICE_FOCUS } from "@/lib/researchModes";
import { BrandMark } from "@/components/Brand";
import type { ProspectResponse } from "@/lib/apiTypes";

type Mode = "single" | "batch";

interface BatchItem {
  domain: string;
  status: "queued" | "running" | "done" | "failed";
  projectId?: string;
  finalReportPath?: string;
  error?: string;
  pagesCrawled?: number;
  emailGenerated?: boolean;
  warning?: string;
}

/** Trim, drop empties, dedupe (preserving order) — matches the server's batch cleanup. */
function cleanDomains(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/\r?\n/)
        .map((d) => d.trim())
        .filter(Boolean),
    ),
  );
}

export default function ProspectMode() {
  const [mode, setMode] = useState<Mode>("single");
  const toast = useToast();

  // SDR targeting (shared by single + batch).
  const [service, setService] = useState("");
  const [market, setMarket] = useState("");
  // Full-site crawl → one clean file → 3-touch Syncore email sequence (Ollama).
  const [emailSequence, setEmailSequence] = useState(false);

  // Single
  const [domain, setDomain] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProspectResponse | null>(null);

  // Batch
  const [domainsText, setDomainsText] = useState("");
  const [batchAutopilot, setBatchAutopilot] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);

  async function runSingle() {
    const value = domain.trim();
    if (!value) {
      setError("Enter a prospect domain, e.g. example.com.");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/prospect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: value,
          service: service || undefined,
          market: market.trim() || undefined,
          emailSequence,
        }),
      });
      const data: ProspectResponse = await res.json();
      if (data.success) {
        setResult(data);
        if (data.mode === "prospect-email-sequence") {
          toast(
            data.emailSequence
              ? `Email sequence ready (${data.pagesCrawled} pages)`
              : data.emailWarning ?? "Site file saved",
            data.emailSequence ? "success" : "info",
          );
        } else {
          const failed = data.results?.filter((r) => !r.success).length ?? 0;
          toast(
            failed > 0 ? `Prospect brief ready (${failed} channel(s) had issues)` : "Prospect brief ready",
            failed > 0 ? "info" : "success",
          );
        }
      } else {
        setError(data.error ?? "Prospect run failed.");
        toast("Prospect run failed", "error");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Prospect run failed.");
      toast("Prospect run failed", "error");
    } finally {
      setLoading(false);
    }
  }

  async function runBatch() {
    const domains = cleanDomains(domainsText);
    if (domains.length === 0) {
      setBatchError("Enter at least one domain (one per line).");
      return;
    }
    setBatchError(null);
    setBatchRunning(true);
    setBatchItems(domains.map((d) => ({ domain: d, status: "queued" })));
    const update = (index: number, patch: Partial<BatchItem>) =>
      setBatchItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
    try {
      const res = await fetch("/api/prospect/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domains,
          autopilot: batchAutopilot,
          emailSequence,
          service: service || undefined,
          market: market.trim() || undefined,
        }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        setBatchError(data?.error ?? "Batch run failed.");
        return;
      }
      await readSse(res, (event) => {
        const type = event.type as string;
        if (type === "domain-start") {
          update(event.index as number, { status: "running" });
        } else if (type === "domain-done") {
          const ok = Boolean(event.ok);
          update(event.index as number, {
            status: ok ? "done" : "failed",
            projectId: event.projectId as string | undefined,
            finalReportPath: event.finalReportPath as string | undefined,
            error: event.error as string | undefined,
            pagesCrawled: event.pagesCrawled as number | undefined,
            emailGenerated: event.emailGenerated as boolean | undefined,
            warning: event.warning as string | undefined,
          });
        } else if (type === "done") {
          toast(`Batch complete — ${event.succeeded}/${event.total} succeeded`, "success");
        } else if (type === "error") {
          setBatchError((event.error as string) ?? "Batch run failed.");
          toast("Batch run failed", "error");
        }
      });
    } catch (e) {
      setBatchError(e instanceof Error ? e.message : "Batch run failed.");
      toast("Batch run failed", "error");
    } finally {
      setBatchRunning(false);
    }
  }

  const statusChip = (s: BatchItem["status"]) =>
    s === "done"
      ? "bg-emerald-950 text-emerald-300"
      : s === "failed"
        ? "bg-red-950 text-red-300"
        : s === "running"
          ? "bg-indigo-950 text-indigo-300"
          : "bg-zinc-800 text-zinc-400";

  return (
    <>
      <header className="mb-6 border-b border-zinc-800 pb-6">
        <div className="flex items-center gap-3">
          <BrandMark className="h-9 w-9" />
          <h1 className="text-2xl font-semibold tracking-tight">Prospect Mode</h1>
        </div>
        <p className="mt-2 text-sm text-zinc-400">
          Turn prospect domains into client briefs — their key pages, company news &amp; competitors,
          plus Reddit/Twitter mentions — each saved as a new project with a ready-to-paste source pack.
        </p>
        <div className="mt-4 inline-flex rounded-lg border border-zinc-800 bg-zinc-900/40 p-1">
          {(["single", "batch"] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                mode === m ? "bg-indigo-600 text-white" : "text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              {m === "single" ? "Single" : "Batch"}
            </button>
          ))}
        </div>
      </header>

      {/* SDR targeting (optional) — feeds the cold-email brief */}
      <section className="mb-6 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5 sm:grid-cols-2">
        <label className="space-y-1">
          <span className={labelClass}>Service to sell (optional)</span>
          <select className={inputClass} value={service} onChange={(e) => setService(e.target.value)}>
            <option value="">— any / not specified —</option>
            {SERVICE_FOCUS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className={labelClass}>Market / location (optional)</span>
          <input
            className={inputClass}
            value={market}
            onChange={(e) => setMarket(e.target.value)}
            placeholder="e.g. UAE, Dubai"
          />
        </label>
        <label className="flex items-start gap-2 rounded-lg border border-violet-900/50 bg-violet-950/20 p-3 sm:col-span-2">
          <input
            type="checkbox"
            checked={emailSequence}
            onChange={() => setEmailSequence((v) => !v)}
            className="mt-0.5 h-4 w-4 accent-violet-500"
          />
          <span className="text-sm text-zinc-200">
            Full-site crawl → 3-touch Syncore email sequence
            <span className="mt-0.5 block text-xs text-zinc-400">
              Crawls the whole website into one clean file, then local Ollama writes a personalized
              3-touch cold-email sequence for syncoretech.com outreach. Slower.
            </span>
          </span>
        </label>
      </section>

      {mode === "single" ? (
        <>
          <section className="mb-6 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
            <h2 className="mb-2 text-base font-semibold">Prospect domain</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runSingle();
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                className={`${inputClass} flex-1 font-mono`}
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="example.com"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <button
                type="submit"
                disabled={loading}
                className="shrink-0 rounded-lg bg-indigo-600 px-6 py-2 text-sm font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {loading ? "Building brief…" : "Build brief"}
              </button>
            </form>
            <p className="mt-2 text-xs text-zinc-500">
              {emailSequence
                ? "Crawls the whole site → one clean file → 3-touch Syncore email sequence via Ollama."
                : "Reads home, about, services, pricing & contact pages. Missing pages fail gracefully."}
            </p>
            {error && (
              <p className="mt-3 rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>
            )}
          </section>

          {loading && (
            <section className="mb-6 rounded-xl border border-indigo-500/40 bg-zinc-900/40 p-5">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-400" />
                <h2 className="text-base font-semibold">Building prospect brief…</h2>
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                Reading pages and scanning the web — this can take a minute.
              </p>
            </section>
          )}

          {result?.success && (
            <section className="space-y-6">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Brief ready</h2>
                  {result.projectId && (
                    <Link
                      href={`/projects/${encodeURIComponent(result.projectId)}`}
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold transition hover:bg-indigo-500"
                    >
                      Open project →
                    </Link>
                  )}
                </div>
                {result.folder && (
                  <p className="mt-1 break-all font-mono text-sm text-emerald-400">{result.folder}</p>
                )}
                {result.mode === "prospect-email-sequence" && (
                  <p className="mt-2 text-xs text-zinc-400">
                    Crawled <span className="font-semibold text-zinc-200">{result.pagesCrawled}</span>{" "}
                    page(s) → <span className="font-mono">{result.siteFileRel}</span>
                  </p>
                )}
                {result.results && result.results.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {result.results.map((r) => (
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
                )}
              </div>

              {result.mode === "prospect-email-sequence" && result.profile && (
                <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
                  <h2 className="text-base font-semibold">Prospect intelligence</h2>
                  <div className="flex flex-wrap gap-2">
                    {result.profile.industry && <Chip>{result.profile.industry}</Chip>}
                    {result.profile.location && <Chip>{result.profile.location}</Chip>}
                    {result.profile.isLocal && <Chip>Local business</Chip>}
                    {result.profile.hasOnlineStore && <Chip>Online store</Chip>}
                    {result.signals?.techStack?.map((t) => (
                      <Chip key={t}>{t}</Chip>
                    ))}
                    {result.signals?.runningAds === false && <Chip tone="amber">No ad pixels</Chip>}
                    {result.signals?.runningAds === true && (
                      <Chip tone="emerald">Ads: {result.signals.adPlatforms.join(", ")}</Chip>
                    )}
                    {typeof result.signals?.mobilePerfScore === "number" && (
                      <Chip tone={result.signals.mobilePerfScore < 50 ? "amber" : "emerald"}>
                        Mobile speed {result.signals.mobilePerfScore}/100
                      </Chip>
                    )}
                  </div>
                  {result.serviceToOffer && (
                    <div className="rounded-lg border border-indigo-900/50 bg-indigo-950/20 p-3">
                      <p className="text-xs font-medium text-zinc-400">Chosen offer</p>
                      <p className="text-sm font-semibold text-indigo-200">{result.serviceToOffer}</p>
                      {result.serviceRationale && (
                        <p className="mt-0.5 text-xs text-zinc-400">Why: {result.serviceRationale}</p>
                      )}
                    </div>
                  )}
                  {result.gapHook && (
                    <p className="text-xs text-zinc-400">
                      <span className="font-medium text-zinc-300">Hook:</span> {result.gapHook}
                    </p>
                  )}
                </div>
              )}

              {result.sourcePack && (
                <CopyablePrompt title="AI Source Pack (paste into ChatGPT / Claude)" text={result.sourcePack} />
              )}

              {result.emailSequence && (
                <CopyablePrompt
                  title="3-Touch Cold Email Sequence (Syncore outreach)"
                  text={result.emailSequence}
                />
              )}
              {result.mode === "prospect-email-sequence" && result.emailWarning && (
                <p className="rounded-lg bg-amber-950/40 px-3 py-2 text-sm text-amber-300">
                  {result.emailWarning}
                </p>
              )}

              {result.files && result.files.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
                  <h2 className="mb-2 text-base font-semibold">Files Created ({result.files.length})</h2>
                  <ul className="space-y-1 font-mono text-xs text-zinc-400">
                    {result.files.map((file) => (
                      <li key={file}>{file}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </>
      ) : (
        <>
          <section className="mb-6 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
            <h2 className="mb-2 text-base font-semibold">Prospect domains (one per line)</h2>
            <textarea
              className={`${inputClass} min-h-[140px] resize-y font-mono`}
              value={domainsText}
              onChange={(e) => setDomainsText(e.target.value)}
              placeholder={"acme.com\nexample.io\nclientsite.co"}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
            />
            {emailSequence ? (
              <p className="mt-3 rounded-lg border border-violet-900/50 bg-violet-950/20 px-3 py-2 text-sm text-violet-200">
                Email-sequence mode is on — each domain is crawled into one clean file and gets a
                3-touch Syncore sequence via Ollama.
              </p>
            ) : (
              <label className="mt-3 flex items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={batchAutopilot}
                  onChange={() => setBatchAutopilot((v) => !v)}
                  className="h-4 w-4 accent-violet-500"
                />
                Auto-analyze each with the local model (Ollama) and build a final report — slower
              </label>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void runBatch()}
                disabled={batchRunning}
                className="rounded-lg bg-indigo-600 px-6 py-2 text-sm font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {batchRunning ? "Running batch…" : "Build briefs"}
              </button>
              <span className="text-xs text-zinc-500">
                Up to 100 domains, processed one at a time. Failures are skipped, not fatal.
              </span>
            </div>
            {batchError && (
              <p className="mt-3 rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{batchError}</p>
            )}
          </section>

          {batchItems.length > 0 && (
            <section className="space-y-2">
              <p className="text-xs text-zinc-500">
                {batchItems.filter((i) => i.status === "done").length} done ·{" "}
                {batchItems.filter((i) => i.status === "failed").length} failed ·{" "}
                {batchItems.length} total
              </p>
              {batchItems.map((it, i) => (
                <div
                  key={`${it.domain}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${statusChip(it.status)}`}>
                      {it.status}
                    </span>
                    <span className="font-mono text-sm text-zinc-200">{it.domain}</span>
                    {typeof it.pagesCrawled === "number" && (
                      <span className="text-xs text-zinc-500">
                        {it.pagesCrawled}p{" "}
                        {it.emailGenerated ? (
                          <span className="text-emerald-400">· email ✓</span>
                        ) : (
                          <span className="text-amber-400">· no email</span>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {it.warning && !it.error && (
                      <span className="max-w-xs truncate text-xs text-amber-300" title={it.warning}>
                        {it.warning}
                      </span>
                    )}
                    {it.error && <span className="text-xs text-red-300">{it.error}</span>}
                    {it.projectId && (
                      <Link
                        href={`/projects/${encodeURIComponent(it.projectId)}`}
                        className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-medium transition hover:bg-zinc-700"
                      >
                        Open →
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </>
  );
}

function Chip({
  children,
  tone = "zinc",
}: {
  children: React.ReactNode;
  tone?: "zinc" | "amber" | "emerald";
}) {
  const cls =
    tone === "amber"
      ? "bg-amber-950/50 text-amber-300"
      : tone === "emerald"
        ? "bg-emerald-950/60 text-emerald-300"
        : "bg-zinc-800 text-zinc-300";
  return <span className={`rounded-full px-2.5 py-1 text-xs ${cls}`}>{children}</span>;
}
