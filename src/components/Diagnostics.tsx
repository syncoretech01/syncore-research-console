"use client";

import { useCallback, useEffect, useState } from "react";
import type { HealthResponse } from "@/lib/apiTypes";

interface EnvResolved {
  command: string;
  resolvedPath: string | null;
  exists: boolean;
  isBatch: boolean;
}

interface EnvResponse {
  success: boolean;
  cwd?: string;
  path?: string;
  resolved?: Record<string, EnvResolved>;
  checks?: {
    configFile?: string;
    configExists?: boolean;
    researchRoot?: string;
    researchRootExists?: boolean;
  };
  config?: { ollamaModel?: string; jinaBase?: string; defaultLimit?: number };
}

export default function Diagnostics() {
  const [env, setEnv] = useState<EnvResponse | null>(null);
  const [tools, setTools] = useState<HealthResponse | null>(null);
  const [envLoading, setEnvLoading] = useState(true);
  const [toolsLoading, setToolsLoading] = useState(true);
  const [showPath, setShowPath] = useState(false);
  const [doctor, setDoctor] = useState<string | null>(null);
  const [doctorLoading, setDoctorLoading] = useState(false);

  const loadDoctor = useCallback(async () => {
    setDoctorLoading(true);
    try {
      const res = await fetch("/api/health/doctor");
      const data: { output?: string; available?: boolean } = await res.json();
      setDoctor(
        data.available === false
          ? "opencli not found on PATH — install it (npm i -g @jackwener/opencli)."
          : data.output ?? "(no output)",
      );
    } catch {
      setDoctor("Could not run opencli doctor.");
    } finally {
      setDoctorLoading(false);
    }
  }, []);

  const loadEnv = useCallback(async () => {
    try {
      const res = await fetch("/api/health/env");
      setEnv(await res.json());
    } catch {
      setEnv({ success: false });
    } finally {
      setEnvLoading(false);
    }
  }, []);

  const loadTools = useCallback(async () => {
    try {
      const res = await fetch("/api/health/tools");
      setTools(await res.json());
    } catch {
      setTools({ success: false, tools: {} });
    } finally {
      setToolsLoading(false);
    }
  }, []);

  useEffect(() => {
    // Auto-load on mount; setState only runs after the requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadEnv();
    void loadTools();
  }, [loadEnv, loadTools]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Diagnostics</h1>
          <p className="text-sm text-zinc-400">
            Tool availability, resolved paths, and the environment the backend runs in.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setToolsLoading(true);
            void loadTools();
          }}
          disabled={toolsLoading}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700 disabled:opacity-50"
        >
          {toolsLoading ? "Checking..." : "Re-check tools"}
        </button>
      </div>

      {/* Tools */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-3 text-base font-semibold">CLI tools</h2>
        {toolsLoading && (
          <p className="text-sm text-zinc-400">Checking tools (yt-dlp can take ~30s)…</p>
        )}
        {tools && (
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(tools.tools).map(([name, status]) => (
              <div key={name} className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm">{name}</span>
                  <span
                    className={
                      status.available
                        ? "rounded-full bg-emerald-950 px-2 py-0.5 text-xs font-medium text-emerald-300"
                        : "rounded-full bg-red-950 px-2 py-0.5 text-xs font-medium text-red-300"
                    }
                  >
                    {status.available ? "available" : "missing"}
                  </span>
                </div>
                <p className="mt-1 truncate font-mono text-xs text-zinc-500">
                  {status.output || status.command}
                </p>
                {status.warning && <p className="mt-1 text-xs text-amber-400">{status.warning}</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Browser bridge (OpenCLI doctor) */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Browser bridge (OpenCLI)</h2>
            <p className="text-sm text-zinc-400">
              Connectivity for the social channels — Reddit, Twitter/X, LinkedIn, Instagram, Facebook,
              YouTube search. Runs <code className="rounded bg-zinc-800 px-1">opencli doctor</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDoctor()}
            disabled={doctorLoading}
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700 disabled:opacity-50"
          >
            {doctorLoading ? "Running…" : "Run doctor"}
          </button>
        </div>
        {doctor && (
          <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-950 p-3 text-xs text-zinc-300">
            {doctor}
          </pre>
        )}
      </section>

      {/* Toolchain updates */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-2 text-base font-semibold">Keeping the toolchain current</h2>
        <p className="text-sm text-zinc-400">
          The channels run on the Agent-Reach toolchain (OpenCLI, mcporter, yt-dlp). Platforms change
          their anti-bot defenses often; keeping these updated is what keeps the social channels
          working. Update occasionally:
        </p>
        <ul className="mt-2 space-y-1 font-mono text-xs text-zinc-400">
          <li>npm install -g @jackwener/opencli</li>
          <li>Update the OpenCLI Chrome extension from its releases page</li>
          <li>pip install -U yt-dlp</li>
        </ul>
        <p className="mt-2 text-xs text-zinc-500">
          &ldquo;Run doctor&rdquo; above reports the installed versions and flags when updates are
          available.
        </p>
      </section>

      {/* Environment */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
        <h2 className="mb-3 text-base font-semibold">Environment</h2>
        {envLoading && <p className="text-sm text-zinc-400">Loading…</p>}
        {env && (
          <div className="space-y-3 text-sm">
            <p className="font-mono text-xs text-zinc-400">cwd: {env.cwd ?? "—"}</p>
            <div className="grid gap-2 sm:grid-cols-2 text-xs">
              <p className="text-zinc-400">
                config file:{" "}
                <span className={env.checks?.configExists ? "text-emerald-400" : "text-zinc-500"}>
                  {env.checks?.configFile ?? "—"} {env.checks?.configExists ? "(exists)" : "(default)"}
                </span>
              </p>
              <p className="text-zinc-400">
                research root:{" "}
                <span className={env.checks?.researchRootExists ? "text-emerald-400" : "text-red-400"}>
                  {env.checks?.researchRoot ?? "—"}
                </span>
              </p>
              <p className="text-zinc-400">Ollama model: {env.config?.ollamaModel || "—"}</p>
              <p className="text-zinc-400">Jina base: {env.config?.jinaBase || "—"}</p>
            </div>

            <div>
              <p className="mb-1 text-xs font-medium text-zinc-300">Resolved tool paths</p>
              <ul className="space-y-1 font-mono text-xs">
                {Object.entries(env.resolved ?? {}).map(([name, info]) => (
                  <li key={name} className="flex flex-wrap justify-between gap-2">
                    <span className={info.exists ? "text-emerald-400" : "text-red-400"}>
                      {name}
                    </span>
                    <span className="break-all text-zinc-500">{info.resolvedPath ?? "(not found)"}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowPath((v) => !v)}
                className="text-xs text-zinc-400 underline"
              >
                {showPath ? "Hide PATH" : "Show PATH"}
              </button>
              {showPath && (
                <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-zinc-950 p-3 text-xs text-zinc-400">
                  {(env.path ?? "").split(";").join("\n")}
                </pre>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
