/**
 * Tax engine — suggested set-aside plus US federal quarterly estimated-payment
 * reminders. Pure and deterministic: no LLM, no ambient time (the caller may
 * inject `now`; it defaults to `new Date()` at call time).
 *
 * Method (matches the contract in models/finance.ts):
 * - business_income: sum of POSITIVE amounts on non-transfer business rows.
 * - deductible_total: sum of |negative amounts| on non-transfer business rows
 *   flagged `deductible`. Personal rows and transfers never count.
 * - estimated_net_business_income = business_income − deductible_total.
 * - set_aside_amount = max(0, net) × rate, rounded 2dp. The rate arrives via
 *   opts (config.taxSetAsideRate default 0.25) so this engine stays
 *   config-free and testable.
 * - rate_band_low/high are fixed display constants (0.20–0.30) for the UI.
 *
 * Quarterly due dates (US federal, for tax year Y):
 *   Q1 Apr 15 Y · Q2 Jun 15 Y · Q3 Sep 15 Y · Q4 Jan 15 (Y+1).
 * A due date landing on a Saturday or Sunday moves to the following Monday;
 * federal holidays are NOT adjusted. All arithmetic is Date.UTC — no timezone
 * drift. days_away is whole calendar days from the UTC date of `now` to the
 * due date (negative when past); status is "upcoming" when days_away >= 0.
 */
import type {
  FinanceTransaction,
  QuarterlyPayment,
  TaxPlan,
} from "@/lib/models/finance";

/** Fixed display band for the suggested rate (UI hint, not a computation). */
const RATE_BAND_LOW = 0.2;
const RATE_BAND_HIGH = 0.3;

const MS_PER_DAY = 86_400_000;

/** Round to 2 decimals (money). */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** ISO "YYYY-MM-DD" for a UTC-midnight timestamp (no timezone drift). */
function isoFromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Move a UTC-midnight due date forward to the following Monday when it lands
 * on a weekend. Federal holidays are intentionally NOT adjusted.
 */
function shiftWeekendToMonday(ms: number): number {
  const day = new Date(ms).getUTCDay(); // 0 = Sunday, 6 = Saturday
  if (day === 6) return ms + 2 * MS_PER_DAY;
  if (day === 0) return ms + MS_PER_DAY;
  return ms;
}

export function computeTaxPlan(
  txns: FinanceTransaction[],
  opts: { taxYear: number; rate: number; now?: Date },
): TaxPlan {
  const now = opts.now ?? new Date();

  // 1. Income + deductions from non-transfer business rows only.
  let income = 0;
  let deductions = 0;
  for (const txn of txns) {
    if (txn.sort !== "business" || txn.is_transfer) continue;
    if (txn.amount > 0) {
      income += txn.amount;
    } else if (txn.amount < 0 && txn.deductible) {
      deductions += -txn.amount;
    }
  }
  const businessIncome = round2(income);
  const deductibleTotal = round2(deductions);
  const net = round2(businessIncome - deductibleTotal);
  const setAside = round2(Math.max(0, net) * opts.rate);

  // 2. The four estimated-payment due dates for the tax year, in due order.
  const nowMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const quarters = [
    { label: `Q1 ${opts.taxYear}`, ms: Date.UTC(opts.taxYear, 3, 15) }, // Apr 15
    { label: `Q2 ${opts.taxYear}`, ms: Date.UTC(opts.taxYear, 5, 15) }, // Jun 15
    { label: `Q3 ${opts.taxYear}`, ms: Date.UTC(opts.taxYear, 8, 15) }, // Sep 15
    { label: `Q4 ${opts.taxYear}`, ms: Date.UTC(opts.taxYear + 1, 0, 15) }, // Jan 15 next year
  ];
  const quarterly: QuarterlyPayment[] = quarters
    .map(({ label, ms }) => {
      const dueMs = shiftWeekendToMonday(ms);
      const daysAway = Math.round((dueMs - nowMs) / MS_PER_DAY);
      return {
        label,
        due_date: isoFromMs(dueMs),
        days_away: daysAway,
        status: daysAway >= 0 ? ("upcoming" as const) : ("past" as const),
      };
    })
    // Construction order is already chronological; sort keeps that explicit.
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  // 3. Plain-English note: the default explanation + the weekend/holiday caveat.
  const pct = round2(opts.rate * 100);
  const note =
    `Assumes a ${pct}% effective rate covering self-employment + income tax ` +
    "on net business income. Estimates only — confirm with your accountant. " +
    "Due dates landing on a weekend move to the next Monday; federal " +
    "holidays are not adjusted.";

  return {
    tax_year: opts.taxYear,
    suggested_rate: opts.rate,
    rate_band_low: RATE_BAND_LOW,
    rate_band_high: RATE_BAND_HIGH,
    business_income: businessIncome,
    deductible_total: deductibleTotal,
    estimated_net_business_income: net,
    set_aside_amount: setAside,
    quarterly,
    note,
  };
}
