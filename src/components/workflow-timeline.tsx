import type { JobStepStatus } from "@/lib/status";

const STEP_ICONS: Record<string, string> = {
  pending: "○",
  running: "◐",
  completed: "●",
  failed: "✗",
  skipped: "—",
  needs_review: "?",
};

const STEP_COLORS: Record<string, string> = {
  pending: "text-slate-400",
  running: "text-amber-600",
  completed: "text-emerald-600",
  failed: "text-red-600",
  skipped: "text-slate-400",
  needs_review: "text-purple-600",
};

export function WorkflowTimeline({ steps }: { steps: JobStepStatus[] }) {
  return (
    <ol className="space-y-2">
      {steps.map((step) => (
        <li key={step.name} className="flex items-start gap-3 text-sm">
          <span className={`mt-0.5 ${STEP_COLORS[step.status] ?? "text-slate-400"}`}>
            {STEP_ICONS[step.status] ?? "○"}
          </span>
          <div className="min-w-0">
            <p className="font-medium text-slate-800">
              {step.name}{" "}
              <span className="font-normal text-xs text-slate-500">
                ({step.status})
              </span>
            </p>
            {Object.keys(step.output).length > 0 && (
              <pre className="mt-1 overflow-x-auto rounded bg-slate-50 px-2 py-1 text-xs text-slate-600">
                {JSON.stringify(step.output)}
              </pre>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
