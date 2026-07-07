"use client";

import { useState } from "react";
import Link from "next/link";
import { inputClass } from "./ui";
import { channelLabel } from "@/lib/labels";
import type { SearchResponse, SearchResult } from "@/lib/apiTypes";

export default function ProjectSearch() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    const query = q.trim();
    if (query.length < 2) {
      setError("Enter at least 2 characters.");
      setResults(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const data: SearchResponse = await res.json();
      if (data.success) setResults(data.results ?? []);
      else setError(data.error ?? "Search failed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mb-6 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
      <h2 className="mb-2 text-base font-semibold">Search projects</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
        className="flex gap-2"
      >
        <input
          className={inputClass}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search names, topics, tags, and file contents…"
        />
        <button
          type="submit"
          disabled={loading}
          className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
        >
          {loading ? "Searching…" : "Search"}
        </button>
      </form>

      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}

      {results && (
        <div className="mt-4 space-y-2">
          {results.length === 0 ? (
            <p className="text-sm text-zinc-500">No matches.</p>
          ) : (
            <>
              <p className="text-xs text-zinc-500">{results.length} project(s) matched</p>
              {results.map((r) => (
                <div key={r.project.id} className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/projects/${encodeURIComponent(r.project.id)}`}
                      className="text-sm font-medium text-indigo-300 hover:underline"
                    >
                      {r.project.projectName}
                      {r.metaMatch && (
                        <span className="ml-2 rounded-full bg-indigo-950 px-2 py-0.5 text-xs text-indigo-300">
                          name/topic/tag
                        </span>
                      )}
                    </Link>
                    <span className="text-xs text-zinc-500">
                      {r.project.channels.map(channelLabel).join(", ")}
                    </span>
                  </div>
                  {r.project.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {r.project.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                  {r.fileHits.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {r.fileHits.map((h, i) => (
                        <li key={`${h.relativePath}-${i}`} className="font-mono text-xs text-zinc-500">
                          <span className="text-zinc-400">{h.relativePath}:</span> {h.line}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </section>
  );
}
