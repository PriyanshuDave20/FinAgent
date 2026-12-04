/**
 * Date helpers for ISO date strings ("YYYY-MM-DD").
 * All computations use Date.UTC so there is no timezone drift.
 * Dates parsed from statements follow the Python version's format order
 * (m/d before d/m) for behavioral parity.
 */

export type IsoDate = string; // "YYYY-MM-DD"

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/** ISO date string for a UTC date at midnight. */
export function toIsoDate(y: number, m: number, d: number): IsoDate {
  return (
    `${String(y).padStart(4, "0")}-` +
    `${String(m + 1).padStart(2, "0")}-` +
    `${String(d).padStart(2, "0")}`
  );
}

/** Today's date as an ISO string (UTC). */
export function todayIso(): IsoDate {
  const now = new Date();
  return toIsoDate(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/** Parse "YYYY-MM-DD" to a UTC-midnight Date, or null when invalid. */
export function fromIsoDate(s: IsoDate): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

/** Parse a statement date in the Python version's format order. Returns ISO or null. */
export function parseStatementDate(input: string): IsoDate | null {
  const s = input.trim();

  // m/d/Y, m/d/y, d/m/Y, d/m/y, Y-m-d (m/d tried before d/m — order matters)
  const mdy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(s);
  if (mdy) {
    let a = Number(mdy[1]);
    let b = Number(mdy[2]);
    let year = Number(mdy[3]);
    if (year < 100) year = year < 69 ? 2000 + year : 1900 + year; // Python %y rule
    // try m/d first
    if (a >= 1 && a <= 12 && b >= 1 && b <= 31) return toIsoDate(year, a - 1, b);
    // then d/m
    if (b >= 1 && b <= 12 && a >= 1 && a <= 31) return toIsoDate(year, b - 1, a);
    return null;
  }

  const ymd = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(s);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return toIsoDate(y, m - 1, d);
    return null;
  }

  // "Mon D, Y" / "Mon D Y" / "D Mon Y"
  const monFirst = /^([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (monFirst) {
    const m = MONTHS[monFirst[1].toLowerCase()];
    if (m !== undefined) return toIsoDate(Number(monFirst[3]), m, Number(monFirst[2]));
    return null;
  }
  const dayFirst = /^(\d{1,2})\s+([A-Za-z]{3}),?\s+(\d{4})$/.exec(s);
  if (dayFirst) {
    const m = MONTHS[dayFirst[2].toLowerCase()];
    if (m !== undefined) return toIsoDate(Number(dayFirst[3]), m, Number(dayFirst[1]));
    return null;
  }

  return null;
}

/** Whole-day difference between two ISO dates. */
export function diffDays(a: IsoDate, b: IsoDate): number {
  const da = fromIsoDate(a);
  const db = fromIsoDate(b);
  if (!da || !db) return Number.NaN;
  return Math.round((da.getTime() - db.getTime()) / 86_400_000);
}

/** Add n days to an ISO date. */
export function addDays(date: IsoDate, n: number): IsoDate {
  const d = fromIsoDate(date);
  if (!d) return date;
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Current UTC timestamp as an ISO-8601 string. */
export function nowIso(): string {
  return new Date().toISOString();
}
