/**
 * Shared display formatting for the finance suite (theme.md §5: numbers are
 * always formatted, tabular-nums, "−$47,218.40" style minus for negatives).
 */

const usd = (abs: number): string =>
  abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** "$1,234.56" — thousands separators, 2dp, "−" prefix for negatives. */
export function fmtMoney(n: number): string {
  return n < 0 ? `−$${usd(Math.abs(n))}` : `$${usd(n)}`;
}

/** Signed variant: "+$1,234.56" / "−$1,234.56". */
export function fmtSignedMoney(n: number): string {
  return n < 0 ? `−$${usd(Math.abs(n))}` : `+$${usd(n)}`;
}

/** "$91.8K" / "−$912.40" — compact KPI style. */
export function fmtCompactUsd(n: number): string {
  const sign = n < 0 ? "−" : "";
  const abs = Math.abs(n);
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

/** "4m ago" style relative time, matching job-list.tsx. */
export function relativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** "2025-03" → "Mar 2025"; falls back to the raw string when unparsable. */
export function monthLabel(ym: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(ym);
  if (!m) return ym;
  const idx = Number(m[2]) - 1;
  if (idx < 0 || idx > 11) return ym;
  return `${MONTHS[idx]} ${m[1]}`;
}

/** "2025-03-14" → "Mar 14" (deterministic, no locale); raw fallback. */
export function shortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const idx = Number(m[2]) - 1;
  if (idx < 0 || idx > 11) return iso;
  return `${MONTHS[idx]} ${Number(m[3])}`;
}
