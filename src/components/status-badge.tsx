/**
 * Status badge (theme.md): pill, ring-1 ring-inset, text-xs font-medium.
 * Machine statuses map to human words: Queued, Reconciling, Reconciled,
 * Needs review, Failed. "Reconciling" carries a pulsing blue dot.
 */
const BADGE_STYLES: Record<string, { label: string; className: string }> = {
  pending: { label: "Queued", className: "bg-white/5 text-dim ring-white/10" },
  running: {
    label: "Reconciling",
    className: "bg-brand/10 text-soft-brand ring-brand/25",
  },
  completed: { label: "Reconciled", className: "bg-ok/10 text-ok ring-ok/25" },
  needs_review: { label: "Needs review", className: "bg-warn/10 text-warn ring-warn/25" },
  failed: { label: "Failed", className: "bg-bad/10 text-bad ring-bad/25" },
};

export function StatusBadge({ status }: { status: string }) {
  const style = BADGE_STYLES[status] ?? BADGE_STYLES.pending;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${style.className}`}
    >
      {status === "running" && (
        <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
      )}
      {style.label}
    </span>
  );
}
