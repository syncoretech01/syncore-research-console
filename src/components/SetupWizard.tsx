"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useHealth } from "@/hooks/useHealth";

const DISMISS_KEY = "syncore.setup.dismissed.v1";

// Core tools (channels won't work without these) + optional ones.
const WIZARD_TOOLS: { tool: string; label: string; optional?: boolean }[] = [
  { tool: "mcporter", label: "Web research (Exa)" },
  { tool: "opencli", label: "Reddit & Twitter/X" },
  { tool: "gh", label: "GitHub" },
  { tool: "curl.exe", label: "Webpages, Hacker News, News" },
  { tool: "yt-dlp", label: "YouTube transcripts", optional: true },
];
const CORE_TOOLS = ["mcporter", "opencli", "gh", "curl.exe"];

function Dot({ ready }: { ready: boolean | null }) {
  const cls = ready === null ? "bg-zinc-600" : ready ? "bg-emerald-400" : "bg-amber-400";
  return <span className={`h-2 w-2 shrink-0 rounded-full ${cls}`} />;
}

/**
 * First-run setup helper. Shows only until dismissed, and only when something
 * needs attention: no projects yet, a core tool missing, or no Ollama model set.
 */
export default function SetupWizard() {
  const { toolStatus, loading, refresh } = useHealth();
  const [dismissed, setDismissed] = useState(true); // assume dismissed until we read storage
  const [projectCount, setProjectCount] = useState<number | null>(null);
  const [ollamaModel, setOllamaModel] = useState<string | null>(null);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      // ignore
    }
    const load = async () => {
      try {
        const [p, s] = await Promise.all([
          fetch("/api/projects").then((r) => r.json()),
          fetch("/api/settings").then((r) => r.json()),
        ]);
        setProjectCount(Array.isArray(p?.projects) ? p.projects.length : 0);
        setOllamaModel(typeof s?.config?.ollamaModel === "string" ? s.config.ollamaModel : "");
      } catch {
        setProjectCount(0);
        setOllamaModel("");
      }
    };
    void load();
  }, []);

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
    setDismissed(true);
  }

  if (dismissed || loading || projectCount === null || ollamaModel === null) return null;

  const coreMissing = CORE_TOOLS.some((t) => {
    const s = toolStatus(t);
    return s ? !s.available : false;
  });
  const noModel = ollamaModel === "";
  const noProjects = projectCount === 0;
  if (!coreMissing && !noModel && !noProjects) return null;

  return (
    <section className="mb-6 rounded-xl border border-indigo-500/40 bg-indigo-950/10 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Getting started</h2>
          <p className="text-sm text-zinc-400">A couple of things to set up for the best experience.</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700"
        >
          Dismiss
        </button>
      </div>

      {/* Step 1 — tools */}
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-zinc-200">1. Research tools</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-medium transition hover:bg-zinc-700"
          >
            Test again
          </button>
        </div>
        <ul className="mt-2 space-y-1.5">
          {WIZARD_TOOLS.map(({ tool, label, optional }) => {
            const s = toolStatus(tool);
            const ready = s ? s.available : null;
            return (
              <li key={tool} className="text-sm">
                <span className="flex items-center gap-2">
                  <Dot ready={ready} />
                  <span className="text-zinc-200">{label}</span>
                  {optional && <span className="text-xs text-zinc-500">(optional)</span>}
                </span>
                {ready === false && s?.warning && (
                  <span className="ml-4 block text-xs text-amber-400">{s.warning}</span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-1 text-xs text-zinc-500">
          Full detail on <Link href="/diagnostics" className="text-indigo-300 hover:underline">Diagnostics</Link>.
        </p>
      </div>

      {/* Step 2 — local AI */}
      <div className="mt-4">
        <p className="text-sm font-medium text-zinc-200">2. Local AI (for Autopilot)</p>
        {noModel ? (
          <p className="mt-1 text-sm text-amber-400">
            No Ollama model set — Autopilot will skip the AI step.{" "}
            <Link href="/settings" className="text-indigo-300 hover:underline">
              Set one in Settings
            </Link>
            .
          </p>
        ) : (
          <p className="mt-1 text-sm text-emerald-400">Model set: {ollamaModel}</p>
        )}
      </div>

      {/* Step 3 — try it */}
      <div className="mt-4">
        <p className="text-sm font-medium text-zinc-200">3. Try it</p>
        <p className="mt-1 text-sm text-zinc-400">
          Pick a job below, paste a domain in{" "}
          <Link href="/prospect" className="text-indigo-300 hover:underline">
            Prospect mode
          </Link>
          , or read the{" "}
          <Link href="/guide" className="text-indigo-300 hover:underline">
            guide
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
