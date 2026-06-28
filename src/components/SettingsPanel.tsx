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

/** Collapsible Settings card — edits the app-level config file. */
export default function SettingsPanel({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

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

  useEffect(() => {
    if (!open || config) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [open, config, load]);

  function update<K extends keyof AppConfig>(key: K, value: AppConfig[K]) {
    setConfig((prev) => (prev ? { ...prev, [key]: value } : prev));
    setSaved(false);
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
        }),
      });
      const data: SettingsResponse = await res.json();
      if (data.success && data.config) {
        setConfig(data.config);
        setSaved(true);
        toast("Settings saved", "success");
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
                  <span className={labelClass}>Ollama model (local analysis, optional)</span>
                  <input
                    className={`${inputClass} font-mono`}
                    value={config.ollamaModel}
                    onChange={(e) => update("ollamaModel", e.target.value)}
                    placeholder="llama3.1:8b"
                  />
                </label>
              </div>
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
