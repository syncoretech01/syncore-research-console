"use client";

import { useCallback, useEffect, useState } from "react";
import { inputClass, labelClass } from "./ui";
import { useToast } from "./Toaster";
import type { AppConfig } from "@/lib/appConfig";

interface SettingsResponse {
  success: boolean;
  config?: AppConfig;
  error?: string;
  details?: string[];
}

interface EnvResponse {
  resolved?: Record<string, { resolvedPath: string | null; exists: boolean }>;
}

// Tools the user can pin an explicit path for.
const OVERRIDE_TOOLS = ["mcporter", "opencli", "gh", "yt-dlp", "curl.exe", "ollama"];

/** Collapsible Settings card — edits the app-level config file. */
export default function SettingsPanel({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [resolved, setResolved] = useState<EnvResponse["resolved"] | null>(null);
  const [models, setModels] = useState<string[] | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/settings");
      const data: SettingsResponse = await res.json();
      if (data.success && data.config) setConfig(data.config);
      else setError(data.error ?? "Failed to load settings.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadEnv = useCallback(async () => {
    try {
      const res = await fetch("/api/health/env");
      const data: EnvResponse = await res.json();
      setResolved(data?.resolved ?? null);
    } catch {
      setResolved(null);
    }
  }, []);

  useEffect(() => {
    if (!open || config) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    void loadEnv();
  }, [open, config, load, loadEnv]);

  function update<K extends keyof AppConfig>(key: K, value: AppConfig[K]) {
    setConfig((prev) => (prev ? { ...prev, [key]: value } : prev));
    setSaved(false);
  }

  function updateOverride(name: string, value: string) {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = { ...prev.toolOverrides };
      if (value.trim()) next[name] = value;
      else delete next[name];
      return { ...prev, toolOverrides: next };
    });
    setSaved(false);
  }

  async function detectModels() {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const res = await fetch("/api/health/ollama-models");
      const data: { success: boolean; models?: string[]; error?: string } = await res.json();
      if (data.success) setModels(data.models ?? []);
      else setModelsError(data.error ?? "Could not list models.");
    } catch (e) {
      setModelsError(e instanceof Error ? e.message : "Could not list models.");
    } finally {
      setModelsLoading(false);
    }
  }

  async function save() {
    if (!config) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ytDlpPath: config.ytDlpPath,
          jinaBase: config.jinaBase,
          defaultLimit: config.defaultLimit,
          defaultSubLangs: config.defaultSubLangs,
          ollamaModel: config.ollamaModel,
          syncoreServices: config.syncoreServices,
          emailSignature: config.emailSignature,
          pageSpeedApiKey: config.pageSpeedApiKey,
          toolOverrides: config.toolOverrides,
          telegramBotToken: config.telegramBotToken,
          telegramChatId: config.telegramChatId,
        }),
      });
      const data: SettingsResponse = await res.json();
      if (data.success && data.config) {
        setConfig(data.config);
        setSaved(true);
        toast("Settings saved", "success");
        void loadEnv(); // re-check resolved paths after a path change
      } else {
        setError(data.error ?? data.details?.join(", ") ?? "Failed to save settings.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mb-6 rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Settings</h2>
          <p className="text-sm text-zinc-400">
            Tool paths, Jina endpoint, and defaults (saved to C:\research\.syncore\config.json).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium transition hover:bg-zinc-700"
        >
          {open ? "Hide" : "Edit Settings"}
        </button>
      </div>

      {open && (
        <div className="mt-4 space-y-3">
          {loading && <p className="text-sm text-zinc-400">Loading...</p>}
          {error && (
            <p className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">{error}</p>
          )}
          {config && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 sm:col-span-2">
                  <span className={labelClass}>yt-dlp path (blank = auto-detect)</span>
                  <input
                    className={`${inputClass} font-mono`}
                    value={config.ytDlpPath}
                    onChange={(e) => update("ytDlpPath", e.target.value)}
                    placeholder="C:\ar\venv\Scripts\yt-dlp.exe"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className={labelClass}>Jina reader base (Webpage Reader)</span>
                  <input
                    className={`${inputClass} font-mono`}
                    value={config.jinaBase}
                    onChange={(e) => update("jinaBase", e.target.value)}
                    placeholder="https://r.jina.ai/"
                  />
                </label>
                <label className="space-y-1">
                  <span className={labelClass}>Default result limit (1-20)</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className={inputClass}
                    value={config.defaultLimit}
                    onChange={(e) => update("defaultLimit", Number(e.target.value) || 1)}
                  />
                </label>
                <label className="space-y-1">
                  <span className={labelClass}>Default transcript languages</span>
                  <input
                    className={`${inputClass} font-mono`}
                    value={config.defaultSubLangs}
                    onChange={(e) => update("defaultSubLangs", e.target.value)}
                    placeholder="en-orig,en"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className={labelClass}>Ollama model (local analysis + Autopilot, optional)</span>
                  <div className="flex flex-wrap gap-2">
                    <input
                      className={`${inputClass} font-mono`}
                      value={config.ollamaModel}
                      onChange={(e) => update("ollamaModel", e.target.value)}
                      placeholder="llama3.1:8b"
                      list="ollama-models"
                    />
                    {models && (
                      <datalist id="ollama-models">
                        {models.map((m) => (
                          <option key={m} value={m} />
                        ))}
                      </datalist>
                    )}
                    <button
                      type="button"
                      onClick={() => void detectModels()}
                      disabled={modelsLoading}
                      className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium transition hover:bg-zinc-700 disabled:opacity-50"
                    >
                      {modelsLoading ? "Detecting…" : "Detect models"}
                    </button>
                  </div>
                  {modelsError && <span className="text-xs text-amber-400">{modelsError}</span>}
                  {models && models.length > 0 && (
                    <span className="text-xs text-zinc-500">
                      Installed: {models.join(", ")} — pick one above.
                    </span>
                  )}
                  <span className={config.ollamaModel ? "text-xs text-emerald-400" : "text-xs text-amber-400"}>
                    {config.ollamaModel
                      ? `Model set: ${config.ollamaModel}`
                      : "Not set — Autopilot will skip the AI step."}
                  </span>
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className={labelClass}>What Syncore sells (used to write cold-email sequences)</span>
                  <textarea
                    className={`${inputClass} min-h-[160px] font-mono text-xs`}
                    value={config.syncoreServices}
                    onChange={(e) => update("syncoreServices", e.target.value)}
                    placeholder="List the exact services Syncore can deliver…"
                  />
                  <span className="text-xs text-zinc-500">
                    The email generator may ONLY offer services from this list — it will never invent
                    or pitch anything outside it. Edit this to match exactly what you can sell.
                  </span>
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className={labelClass}>Cold-email signature (name, title, company, contact)</span>
                  <textarea
                    className={`${inputClass} min-h-[90px] font-mono text-xs`}
                    value={config.emailSignature}
                    onChange={(e) => update("emailSignature", e.target.value)}
                    placeholder={"Best,\nYour Name\nTitle | Syncore Tech\nsyncoretech.com"}
                  />
                  <span className="text-xs text-zinc-500">
                    Appended to every generated cold email. Set your real rep name, title, phone, and
                    site so the emails are ready to send.
                  </span>
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className={labelClass}>PageSpeed Insights API key (optional)</span>
                  <input
                    className={`${inputClass} font-mono`}
                    value={config.pageSpeedApiKey}
                    onChange={(e) => update("pageSpeedApiKey", e.target.value)}
                    placeholder="AIza… (free key from Google Cloud → PageSpeed Insights API)"
                  />
                  <span className="text-xs text-zinc-500">
                    Makes the prospect mobile-speed signal dependable (the keyless tier is
                    rate-limited). Blank = best-effort. Get one free at console.cloud.google.com.
                  </span>
                </label>
                <label className="space-y-1">
                  <span className={labelClass}>Telegram bot token (digest push, optional)</span>
                  <input
                    className={`${inputClass} font-mono`}
                    value={config.telegramBotToken}
                    onChange={(e) => update("telegramBotToken", e.target.value)}
                    placeholder="123456:ABC-DEF…"
                  />
                </label>
                <label className="space-y-1">
                  <span className={labelClass}>Telegram chat id</span>
                  <input
                    className={`${inputClass} font-mono`}
                    value={config.telegramChatId}
                    onChange={(e) => update("telegramChatId", e.target.value)}
                    placeholder="e.g. 987654321"
                  />
                </label>
                <p className="text-xs text-zinc-500 sm:col-span-2">
                  Create a bot with @BotFather, then get your chat id (e.g. message @userinfobot). With
                  both set, digests get a &ldquo;Send to Telegram&rdquo; button.
                </p>
              </div>

              {/* Tool path overrides */}
              <details className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                <summary className="cursor-pointer text-sm font-medium text-zinc-300">
                  Tool paths (advanced)
                </summary>
                <p className="mt-2 text-xs text-zinc-500">
                  Pin an explicit path if a tool isn&apos;t found on PATH. Blank = auto-detect.
                </p>
                <div className="mt-3 space-y-2">
                  {OVERRIDE_TOOLS.map((name) => {
                    const info = resolved?.[name];
                    return (
                      <label key={name} className="block">
                        <span className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono text-zinc-300">{name}</span>
                          <span
                            className={info?.exists ? "text-emerald-400" : "text-zinc-500"}
                          >
                            {info ? info.resolvedPath ?? "(not found)" : ""}
                          </span>
                        </span>
                        <input
                          className={`${inputClass} mt-1 font-mono text-xs`}
                          value={config.toolOverrides[name] ?? ""}
                          onChange={(e) => updateOverride(name, e.target.value)}
                          placeholder={`path to ${name} (optional)`}
                        />
                      </label>
                    );
                  })}
                </div>
              </details>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Settings"}
                </button>
                {saved && <span className="text-sm text-emerald-400">Saved.</span>}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
