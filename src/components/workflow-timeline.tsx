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
  pending: "text-zinc-600",
  running: "text-amber-400",
  completed: "text-emerald-400",
  failed: "text-red-400",
  skipped: "text-zinc-600",
  needs_review: "text-purple-400",
};

export function WorkflowTimeline({ steps }: { steps: JobStepStatus[] }) {
  return (
    <ol className="space-y-2">
      {steps.map((step) => (
        <li key={step.name} className="flex items-start gap-3 font-mono text-sm">
          <span className={`mt-0.5 ${STEP_COLORS[step.status] ?? "text-zinc-600"}`}>
            {STEP_ICONS[step.status] ?? "○"}
          </span>
          <div className="min-w-0">
            <p className="text-zinc-100">
              {step.name}{" "}
              <span className={`text-xs ${STEP_COLORS[step.status] ?? "text-zinc-500"}`}>
                ({step.status})
              </span>
            </p>
            {Object.keys(step.output).length > 0 && (
              <pre className="mt-1 overflow-x-auto rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-zinc-400">
                {JSON.stringify(step.output)}
              </pre>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
