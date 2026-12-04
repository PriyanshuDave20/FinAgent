const BADGE_STYLES: Record<string, string> = {
  pending: "bg-slate-100 text-slate-700 ring-slate-200",
  running: "bg-amber-100 text-amber-800 ring-amber-200",
  completed: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  failed: "bg-red-100 text-red-800 ring-red-200",
  needs_review: "bg-purple-100 text-purple-800 ring-purple-200",
};

export function StatusBadge({ status }: { status: string }) {
  const style = BADGE_STYLES[status] ?? BADGE_STYLES.pending;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${style}`}
    >
      {status.replace("_", " ")}
    </span>
  );
}
