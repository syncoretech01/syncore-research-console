"use client";

import { JOB_PRESETS, JOB_GROUP, type JobPreset } from "@/lib/jobPresets";

const GROUPS: { key: "leadgen" | "research"; label: string }[] = [
  { key: "leadgen", label: "Lead Generation" },
  { key: "research", label: "Research" },
];

function JobCard({
  p,
  active,
  onPick,
}: {
  p: JobPreset;
  active: boolean;
  onPick: (preset: JobPreset) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onPick(p)}
      className={`rounded-xl border p-4 text-left transition ${
        active
          ? "border-indigo-500 bg-indigo-950/20"
          : "border-zinc-800 bg-zinc-900/40 hover:border-indigo-500/60 hover:bg-indigo-950/10"
      }`}
    >
      <span className="block text-sm font-semibold">{p.title}</span>
      <span className="mt-1 block text-xs text-zinc-400">{p.description}</span>
      <span className="mt-2 block text-[11px] text-zinc-500">
        {p.suggestedPath === "autopilot" ? "Suggested: Autopilot ✨" : "Suggested: Manual + AI"}
        {p.route === "/prospect" ? " · opens Prospect" : p.route === "/pipeline" ? " · opens Lead Pipeline" : ""}
      </span>
    </button>
  );
}

/**
 * "What are you trying to do?" job cards, grouped into Lead Generation vs
 * Research. Picking one preselects mode, sources, prompt type, and defaults via
 * the parent's `onPick` (or routes to a dedicated flow).
 */
export default function EasyModeCards({
  selectedJob,
  onPick,
}: {
  selectedJob: string | null;
  onPick: (preset: JobPreset) => void;
}) {
  return (
    <section className="mb-6">
      <h2 className="text-base font-semibold">What are you trying to do?</h2>
      <p className="mb-3 text-sm text-zinc-400">
        Pick a job — we&apos;ll preselect the right sources, prompt, and defaults. You can fine-tune
        anything below.
      </p>
      <div className="space-y-4">
        {GROUPS.map((g) => {
          const cards = JOB_PRESETS.filter((p) => (JOB_GROUP[p.id] ?? "research") === g.key);
          if (cards.length === 0) return null;
          return (
            <div key={g.key}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                {g.label}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {cards.map((p) => (
                  <JobCard key={p.id} p={p} active={selectedJob === p.id} onPick={onPick} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
