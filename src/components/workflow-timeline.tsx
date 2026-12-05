import type { JobStepStatus } from "@/lib/status";

/**
 * Vertical workflow timeline (theme.md audit-trail style): a hairline spine,
 * state-colored markers (✓ done, pulsing dot on the current step, ✕ failed),
 * mono step names and dim output payloads.
 */

const STATUS_TEXT: Record<string, string> = {
  pending: "text-faint",
  running: "text-soft-brand",
  completed: "text-ok",
  failed: "text-bad",
  skipped: "text-faint",
  needs_review: "text-warn",
};

function Marker({ status }: { status: string }) {
  if (status === "completed" || status === "skipped") {
    return <span className={`text-xs ${status === "skipped" ? "text-faint" : "text-ok"}`}>✓</span>;
  }
  if (status === "failed") {
    return <span className="text-xs text-bad">✕</span>;
  }
  if (status === "running") {
    return <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />;
  }
  return <span className="h-1.5 w-1.5 rounded-full border border-line-2" aria-hidden />;
}

export function WorkflowTimeline({ steps }: { steps: JobStepStatus[] }) {
  return (
    <ol className="relative space-y-4 border-l border-line pl-6">
      {steps.map((step, i) => (
        <li
          key={step.name}
          className="row-in relative"
          style={{ animationDelay: `${Math.min(i, 8) * 90}ms` }}
        >
          <span className="absolute -left-[27px] top-1 flex h-4 w-4 items-center justify-center">
            <Marker status={step.status} />
          </span>
          <p className="font-mono text-sm">
            <span className="text-fg">{step.name}</span>{" "}
            <span className={`text-xs ${STATUS_TEXT[step.status] ?? "text-faint"}`}>
              ({step.status})
            </span>
          </p>
          {Object.keys(step.output).length > 0 && (
            <pre className="mt-1.5 overflow-x-auto rounded-lg border border-line bg-white/[0.03] px-2.5 py-1.5 font-mono text-[11px] text-dim">
              {JSON.stringify(step.output)}
            </pre>
          )}
        </li>
      ))}
    </ol>
  );
}
