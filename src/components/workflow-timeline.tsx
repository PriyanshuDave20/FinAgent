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
  pending: "text-gray-400",
  running: "text-amber-600",
  completed: "text-green-600",
  failed: "text-red-600",
  skipped: "text-gray-400",
  needs_review: "text-[#0066cc]",
};

export function WorkflowTimeline({ steps }: { steps: JobStepStatus[] }) {
  return (
    <ol className="space-y-2">
      {steps.map((step) => (
        <li key={step.name} className="flex items-start gap-3 font-mono text-sm">
          <span className={`mt-0.5 ${STEP_COLORS[step.status] ?? "text-gray-400"}`}>
            {STEP_ICONS[step.status] ?? "○"}
          </span>
          <div className="min-w-0">
            <p className="text-[#1d1d1f]">
              {step.name}{" "}
              <span className={`text-xs ${STEP_COLORS[step.status] ?? "text-[#86868b]"}`}>
                ({step.status})
              </span>
            </p>
            {Object.keys(step.output).length > 0 && (
              <pre className="mt-1 overflow-x-auto rounded-xl border border-[#f0f0f0] bg-[#fafafa] px-2 py-1 text-xs text-[#6e6e73]">
                {JSON.stringify(step.output)}
              </pre>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
