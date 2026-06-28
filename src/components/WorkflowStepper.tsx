/** Visual guide for the research → report workflow. */
const STAGES = ["Research", "Source Pack", "AI Analysis", "Final Report", "Export"];

export default function WorkflowStepper({ current }: { current?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {STAGES.map((stage, i) => (
        <span key={stage} className="flex items-center gap-1.5">
          <span
            className={`rounded-full px-2.5 py-1 ${
              current != null && i <= current
                ? "bg-indigo-600 text-white"
                : "bg-zinc-800 text-zinc-400"
            }`}
          >
            {i + 1}. {stage}
          </span>
          {i < STAGES.length - 1 && <span className="text-zinc-600">→</span>}
        </span>
      ))}
    </div>
  );
}
