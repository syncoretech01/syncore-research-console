"use client";

/**
 * Niche Brief panel — review + export the CRM `niche-brief.json` contract.
 *
 * Loads a derived draft (deterministic fields from metadata; soft fields
 * best-effort from saved Ollama analysis), lets the operator review/adjust every
 * field, then writes a schema-valid brief into the project folder. Judgment
 * fields (priority, decision) are the operator's — never auto-derived. The
 * server validates and stamps version/consoleProjectId/generatedAt on write.
 */
import { useCallback, useEffect, useState } from "react";
import { inputClass, labelClass } from "@/components/ui";
import { useToast } from "@/components/Toaster";
import { DECISIONS, NICHE_BRIEF_VERSION, type Decision } from "@/lib/nicheBriefShared";

interface FormState {
  niche: string;
  geography: string;
  buyerRole: string;
  serviceFit: string;
  auditType: string;
  recommendedOffer: string;
  mainPains: string; // one per line
  outreachAngles: string; // one per line
  sources: string; // one per line
  priorityScore: string;
  decision: Decision;
  recommendedTestSize: string;
  estimatedCostUsd: string;
}

interface DraftPayload {
  niche: string;
  geography: string;
  buyerRole: string;
  serviceFit: string;
  auditType: string;
  recommendedOffer: string;
  mainPains: string[];
  outreachAngles: string[];
  sources: string[];
  priorityScore: number;
  decision: Decision;
  recommendedTestSize: number;
  estimatedCostUsd: number;
}

interface WrittenBrief extends DraftPayload {
  version: string;
  consoleProjectId: string;
  generatedAt: string;
}

interface DraftResponse {
  success: boolean;
  error?: string;
  draft?: DraftPayload;
  derivedFields?: string[];
  analysisAvailable?: boolean;
  existing?: WrittenBrief | null;
}

const linesToArray = (s: string): string[] =>
  s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const arrayToLines = (a: string[] | undefined): string => (a ?? []).join("\n");

function toForm(d: DraftPayload): FormState {
  return {
    niche: d.niche,
    geography: d.geography,
    buyerRole: d.buyerRole,
    serviceFit: d.serviceFit,
    auditType: d.auditType,
    recommendedOffer: d.recommendedOffer,
    mainPains: arrayToLines(d.mainPains),
    outreachAngles: arrayToLines(d.outreachAngles),
    sources: arrayToLines(d.sources),
    priorityScore: String(d.priorityScore),
    decision: d.decision,
    recommendedTestSize: String(d.recommendedTestSize),
    estimatedCostUsd: String(d.estimatedCostUsd),
  };
}

/** Drop the server-owned fields, leaving the editable draft shape. */
function existingToDraft(b: WrittenBrief): DraftPayload {
  const { version, consoleProjectId, generatedAt, ...editable } = b;
  void version;
  void consoleProjectId;
  void generatedAt;
  return editable;
}

function toPayload(f: FormState): DraftPayload {
  return {
    niche: f.niche.trim(),
    geography: f.geography.trim(),
    buyerRole: f.buyerRole.trim(),
    serviceFit: f.serviceFit.trim(),
    auditType: f.auditType.trim(),
    recommendedOffer: f.recommendedOffer.trim(),
    mainPains: linesToArray(f.mainPains),
    outreachAngles: linesToArray(f.outreachAngles),
    sources: linesToArray(f.sources),
    priorityScore: Number(f.priorityScore),
    decision: f.decision,
    recommendedTestSize: Number(f.recommendedTestSize),
    estimatedCostUsd: Number(f.estimatedCostUsd),
  };
}

const EMPTY_FORM: FormState = {
  niche: "",
  geography: "",
  buyerRole: "",
  serviceFit: "",
  auditType: "",
  recommendedOffer: "",
  mainPains: "",
  outreachAngles: "",
  sources: "",
  priorityScore: "50",
  decision: "HOLD",
  recommendedTestSize: "300",
  estimatedCostUsd: "85",
};

export default function NicheBriefPanel({ projectId }: { projectId: string }) {
  const toast = useToast();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [derivedFields, setDerivedFields] = useState<string[]>([]);
  const [analysisAvailable, setAnalysisAvailable] = useState(false);
  const [existing, setExisting] = useState<WrittenBrief | null>(null);
  const [written, setWritten] = useState<WrittenBrief | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  // No setState runs before the first `await`, so this is safe to call from an
  // effect (matches the repo's loader convention — cascading-render lint rule).
  const loadDraft = useCallback(
    async (opts: { fromExisting: boolean }) => {
      try {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/niche-brief`);
        const data: DraftResponse = await res.json();
        setLoadError(null);
        setErrors([]);
        if (!data.success || !data.draft) {
          setLoadError(data.error ?? "Failed to load the draft.");
          return;
        }
        setDerivedFields(data.derivedFields ?? []);
        setAnalysisAvailable(Boolean(data.analysisAvailable));
        setExisting(data.existing ?? null);
        // Prefer an already-written brief so the operator edits from the last
        // export; otherwise start from the freshly derived draft.
        if (opts.fromExisting && data.existing) {
          setForm(toForm(existingToDraft(data.existing)));
        } else {
          setForm(toForm(data.draft));
        }
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Failed to load the draft.");
      } finally {
        setLoading(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    // Intentional one-time data fetch on mount (setState runs only after the
    // request resolves). Documented exception to set-state-in-effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDraft({ fromExisting: true });
  }, [loadDraft]);

  async function write() {
    setSaving(true);
    setErrors([]);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/niche-brief`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toPayload(form)),
      });
      const data: { success: boolean; brief?: WrittenBrief; path?: string; error?: string; errors?: string[] } =
        await res.json();
      if (data.success && data.brief) {
        setWritten(data.brief);
        setExisting(data.brief);
        toast(`Wrote niche-brief.json`, "success");
      } else {
        setErrors(data.errors ?? []);
        toast(data.error ?? "Could not write the brief", "error");
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not write the brief", "error");
    } finally {
      setSaving(false);
    }
  }

  async function copyJson() {
    // Copy the exact written brief when available; otherwise a preview (the
    // server stamps generatedAt/consoleProjectId authoritatively on write).
    const preview: WrittenBrief = written ?? {
      version: NICHE_BRIEF_VERSION,
      consoleProjectId: projectId,
      generatedAt: "(stamped on write)",
      ...toPayload(form),
    };
    try {
      await navigator.clipboard.writeText(`${JSON.stringify(preview, null, 2)}\n`);
      toast("Copied brief JSON", "success");
    } catch {
      toast("Copy failed", "error");
    }
  }

  async function openFolder() {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/open`, {
        method: "POST",
      });
      const data: { success: boolean; error?: string } = await res.json();
      toast(data.success ? "Opened folder in Explorer" : data.error ?? "Could not open folder", data.success ? "info" : "error");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not open folder", "error");
    }
  }

  const badge = (field: string) =>
    derivedFields.includes(field) ? (
      <span className="ml-2 rounded-full bg-emerald-950/60 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
        derived
      </span>
    ) : (
      <span className="ml-2 rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
        you set this
      </span>
    );

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Niche brief (CRM export)</h3>
            <p className="mt-1 max-w-2xl text-xs text-zinc-400">
              Review and export <span className="font-mono">niche-brief.json</span> — the structured
              brief the Lead Engine CRM ingests to open a NICHE_TEST approval. Derived fields come
              from this project&apos;s research; judgment fields (priority, decision) are yours.
              Nothing is fabricated — review before exporting.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadDraft({ fromExisting: false });
            }}
            disabled={loading}
            className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-700 disabled:opacity-50"
          >
            {loading ? "Loading…" : "Reload derived draft"}
          </button>
        </div>
        {!analysisAvailable && (
          <p className="mt-2 text-xs text-amber-400">
            No saved AI analysis found for this project — pains, offer, and angles start empty. Run
            local analysis first (Analysis tab) to prefill them, or fill them in below.
          </p>
        )}
        {existing && (
          <p className="mt-2 text-xs text-emerald-400">
            A brief already exists (generated {existing.generatedAt}). Editing below and writing will
            overwrite it.
          </p>
        )}
        {loadError && <p className="mt-2 text-xs text-red-400">{loadError}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Niche" required badge={badge("niche")}>
          <input className={inputClass} value={form.niche} onChange={(e) => set("niche", e.target.value)} />
        </Field>
        <Field label="Geography" badge={badge("geography")}>
          <input className={inputClass} value={form.geography} onChange={(e) => set("geography", e.target.value)} />
        </Field>
        <Field label="Buyer role" badge={badge("buyerRole")}>
          <input className={inputClass} value={form.buyerRole} onChange={(e) => set("buyerRole", e.target.value)} />
        </Field>
        <Field label="Service fit" badge={badge("serviceFit")}>
          <input className={inputClass} value={form.serviceFit} onChange={(e) => set("serviceFit", e.target.value)} />
        </Field>
        <Field label="Audit type" badge={badge("auditType")}>
          <input className={inputClass} value={form.auditType} onChange={(e) => set("auditType", e.target.value)} />
        </Field>
        <Field label="Recommended offer" badge={badge("recommendedOffer")}>
          <input
            className={inputClass}
            value={form.recommendedOffer}
            onChange={(e) => set("recommendedOffer", e.target.value)}
          />
        </Field>
      </div>

      <Field label="Main pains (one per line)" badge={badge("mainPains")}>
        <textarea
          className={`${inputClass} min-h-[90px] font-mono`}
          value={form.mainPains}
          onChange={(e) => set("mainPains", e.target.value)}
          placeholder="One pain point per line"
        />
      </Field>
      <Field label="Outreach angles (one per line)" badge={badge("outreachAngles")}>
        <textarea
          className={`${inputClass} min-h-[80px] font-mono`}
          value={form.outreachAngles}
          onChange={(e) => set("outreachAngles", e.target.value)}
          placeholder="One angle per line"
        />
      </Field>
      <Field label="Sources (one per line, optional)">
        <textarea
          className={`${inputClass} min-h-[70px] font-mono`}
          value={form.sources}
          onChange={(e) => set("sources", e.target.value)}
          placeholder="URLs or references — may be left empty"
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Priority (0-100)" badge={badge("priorityScore")}>
          <input
            type="number"
            min={0}
            max={100}
            className={inputClass}
            value={form.priorityScore}
            onChange={(e) => set("priorityScore", e.target.value)}
          />
        </Field>
        <Field label="Decision" badge={badge("decision")}>
          <select
            className={inputClass}
            value={form.decision}
            onChange={(e) => set("decision", e.target.value as Decision)}
          >
            {DECISIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Test size">
          <input
            type="number"
            min={1}
            className={inputClass}
            value={form.recommendedTestSize}
            onChange={(e) => set("recommendedTestSize", e.target.value)}
          />
        </Field>
        <Field label="Est. cost (USD)">
          <input
            type="number"
            min={0}
            className={inputClass}
            value={form.estimatedCostUsd}
            onChange={(e) => set("estimatedCostUsd", e.target.value)}
          />
        </Field>
      </div>

      {errors.length > 0 && (
        <div className="rounded-lg border border-red-900/60 bg-red-950/20 p-3">
          <p className="text-xs font-semibold text-red-300">Fix these before exporting:</p>
          <ul className="mt-1 list-disc pl-5 text-xs text-red-300">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void write()}
          disabled={saving}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold transition hover:bg-indigo-500 disabled:opacity-50"
        >
          {saving ? "Writing…" : "Write niche-brief.json"}
        </button>
        <button
          type="button"
          onClick={() => void copyJson()}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium transition hover:bg-zinc-700"
        >
          Copy JSON
        </button>
        <button
          type="button"
          onClick={() => void openFolder()}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium transition hover:bg-zinc-700"
        >
          Open folder
        </button>
      </div>

      {written && (
        <div className="rounded-lg border border-emerald-900/50 bg-emerald-950/20 p-3">
          <p className="text-xs font-semibold text-emerald-300">
            Wrote niche-brief.json — ready to upload into the CRM.
          </p>
          <p className="mt-1 font-mono text-[11px] text-emerald-400">
            generatedAt {written.generatedAt} · consoleProjectId {written.consoleProjectId}
          </p>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  required,
  badge,
  children,
}: {
  label: string;
  required?: boolean;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className={`${labelClass} mb-1 flex items-center`}>
        {label}
        {required && <span className="ml-1 text-red-400">*</span>}
        {badge}
      </span>
      {children}
    </label>
  );
}
