const BADGE_STYLES: Record<string, string> = {
  pending: "bg-zinc-800 text-zinc-300 ring-zinc-700",
  running: "bg-amber-400/10 text-amber-300 ring-amber-400/30",
  completed: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/30",
  failed: "bg-red-400/10 text-red-300 ring-red-400/30",
  needs_review: "bg-purple-400/10 text-purple-300 ring-purple-400/30",
};

export function StatusBadge({ status }: { status: string }) {
  const style = BADGE_STYLES[status] ?? BADGE_STYLES.pending;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-medium ring-1 ring-inset ${style}`}
    >
      {status.replace("_", " ")}
    </span>
  );
}
