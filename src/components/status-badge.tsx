const BADGE_STYLES: Record<string, string> = {
  pending: "bg-gray-100 text-gray-700 ring-gray-200",
  running: "bg-amber-50 text-amber-800 ring-amber-200",
  completed: "bg-green-50 text-green-800 ring-green-200",
  failed: "bg-red-50 text-red-800 ring-red-200",
  needs_review: "bg-blue-50 text-blue-800 ring-blue-200",
};

export function StatusBadge({ status }: { status: string }) {
  const style = BADGE_STYLES[status] ?? BADGE_STYLES.pending;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold ring-1 ring-inset ${style}`}
    >
      {status.replace("_", " ")}
    </span>
  );
}
