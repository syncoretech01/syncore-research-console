/** Visual, state-aware guide for the research → report workflow. */
export interface WorkflowStep {
  label: string;
  done: boolean;
}

export default function WorkflowStepper({
  steps,
  current,
  onStepClick,
}: {
  steps: WorkflowStep[];
  current?: number;
  onStepClick?: (index: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {steps.map((step, i) => {
        const isCurrent = current === i;
        const cls = isCurrent
          ? "bg-indigo-600 text-white ring-1 ring-indigo-300"
          : step.done
            ? "bg-emerald-950 text-emerald-300"
            : "bg-zinc-800 text-zinc-400";
        return (
          <span key={step.label} className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onStepClick?.(i)}
              disabled={!onStepClick}
              className={`rounded-full px-2.5 py-1 transition ${cls} ${
                onStepClick ? "cursor-pointer hover:opacity-90" : ""
              }`}
            >
              {step.done ? "✓" : `${i + 1}.`} {step.label}
            </button>
            {i < steps.length - 1 && <span className="text-zinc-600">→</span>}
          </span>
        );
      })}
    </div>
  );
}
