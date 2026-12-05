/**
 * Year-end export package — pure string builders consumed by an accountant
 * or tax software. No I/O, no LLM, no Date.now: every byte derives from the
 * passed-in job/transactions/payloads plus the explicit `generatedAt` param,
 * so output is deterministic and byte-reproducible for identical input.
 *
 * Files (names from PackageFileNames in models/finance.ts):
 * - transactions.csv: one row per transaction, sorted by date then
 *   description (then id as a final tiebreak), amounts as plain 2dp numbers
 *   (signed: negative = out, positive = in), booleans as true/false.
 * - deductions.csv: only rows with deductible=true (any sort — defensive;
 *   the accountant decides what to accept), sorted by date. Data rows only,
 *   no trailing summary row.
 * - summary.json: pretty-printed (2-space) recomputed totals snapshot.
 *
 * CSV escaping follows RFC 4180: a field containing a comma, double quote,
 * or newline is wrapped in double quotes and embedded quotes are doubled.
 * Row separator is "\n".
 */
import {
  PackageFileNames,
  type CashFlowSummary,
  type DetectionReport,
  type FinanceJob,
  type FinanceTransaction,
  type PackageFileKind,
  type TaxPlan,
} from "@/lib/models/finance";

/** Input shared by buildSummaryJson and buildPackageFiles. */
export interface PackageInput {
  job: FinanceJob;
  txns: FinanceTransaction[];
  detection: DetectionReport;
  cashflow: CashFlowSummary;
  taxPlan: TaxPlan | null;
  generatedAt: string;
}

/** The three export files keyed by their PackageFileNames literal. */
export type PackageFileMap = {
  [K in PackageFileKind as (typeof PackageFileNames)[K]]: string;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Round to 2 decimals (money) — kills float dust from summing 2dp origins. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Amount as a plain 2dp string ("-125.50", "0.00"); sign convention holds. */
function formatAmount(amount: number): string {
  return amount.toFixed(2);
}

/** RFC 4180 field escaping: quote when needed, double embedded quotes. */
function csvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Deterministic ordering: date, then description, then id. */
function byDateThenDescription(
  a: FinanceTransaction,
  b: FinanceTransaction,
): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.description !== b.description) {
    return a.description < b.description ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Merchant key for top_merchants: raw description up to the first 3
 * whitespace tokens, lowercased ("AMAZON MKTPLACE AWS amzn" → "amazon
 * mktplace aws"). Empty description maps to "".
 */
function merchantKey(description: string): string {
  return description.trim().split(/\s+/).slice(0, 3).join(" ").toLowerCase();
}

// ---------------------------------------------------------------------------
// transactions.csv
// ---------------------------------------------------------------------------

const TRANSACTIONS_HEADER =
  "date,amount,description,category,sort,statement_kind,deductible,deduction_category,is_transfer";

export function buildTransactionsCsv(txns: FinanceTransaction[]): string {
  const rows: string[] = [TRANSACTIONS_HEADER];
  const sorted = [...txns].sort(byDateThenDescription);
  for (const t of sorted) {
    rows.push(
      [
        csvField(t.date),
        csvField(formatAmount(t.amount)),
        csvField(t.description),
        csvField(t.category),
        csvField(t.sort),
        csvField(t.statement_kind),
        csvField(String(t.deductible)),
        csvField(t.deduction_category ?? ""),
        csvField(String(t.is_transfer)),
      ].join(","),
    );
  }
  return rows.join("\n");
}

// ---------------------------------------------------------------------------
// deductions.csv
// ---------------------------------------------------------------------------

const DEDUCTIONS_HEADER =
  "date,amount,description,deduction_category,deduction_note";

export function buildDeductionsCsv(txns: FinanceTransaction[]): string {
  const rows: string[] = [DEDUCTIONS_HEADER];
  const deductible = txns
    .filter((t) => t.deductible)
    .sort(byDateThenDescription);
  for (const t of deductible) {
    rows.push(
      [
        csvField(t.date),
        csvField(formatAmount(t.amount)),
        csvField(t.description),
        csvField(t.deduction_category ?? ""),
        csvField(t.deduction_note ?? ""),
      ].join(","),
    );
  }
  return rows.join("\n");
}

// ---------------------------------------------------------------------------
// summary.json
// ---------------------------------------------------------------------------

export function buildSummaryJson(input: PackageInput): string {
  const { job, txns, detection, cashflow, taxPlan, generatedAt } = input;

  // Counts by sort; transfers counted independently (they overlap the sorts).
  const counts = { business: 0, personal: 0, unresolved: 0, transfers: 0 };
  let businessIncome = 0;
  let deductibleTotal = 0;
  for (const t of txns) {
    counts[t.sort] += 1;
    if (t.is_transfer) counts.transfers += 1;
    if (t.sort === "business" && !t.is_transfer) {
      if (t.amount > 0) businessIncome += t.amount;
      if (t.deductible && t.amount < 0) deductibleTotal += Math.abs(t.amount);
    }
  }

  // Top merchants by total spend: charges only, transfers excluded.
  const merchants = new Map<string, { count: number; total: number }>();
  for (const t of txns) {
    if (t.is_transfer || t.amount >= 0) continue;
    const key = merchantKey(t.description);
    const acc = merchants.get(key) ?? { count: 0, total: 0 };
    acc.count += 1;
    acc.total += Math.abs(t.amount);
    merchants.set(key, acc);
  }
  const topMerchants = [...merchants.entries()]
    .map(([merchant, { count, total }]) => ({
      merchant,
      count,
      total: round2(total),
    }))
    .sort((a, b) => {
      if (a.total !== b.total) return b.total - a.total;
      if (a.count !== b.count) return b.count - a.count;
      return a.merchant < b.merchant ? -1 : a.merchant > b.merchant ? 1 : 0;
    })
    .slice(0, 5);

  // Next upcoming quarterly payment (earliest by due date) or null.
  let nextQuarterly: { label: string; due_date: string } | null = null;
  if (taxPlan) {
    for (const q of taxPlan.quarterly) {
      if (q.status !== "upcoming") continue;
      if (
        nextQuarterly === null ||
        q.due_date < nextQuarterly.due_date ||
        (q.due_date === nextQuarterly.due_date && q.label < nextQuarterly.label)
      ) {
        nextQuarterly = { label: q.label, due_date: q.due_date };
      }
    }
  }

  const summary = {
    job: {
      name: job.name,
      tax_year: job.tax_year,
      statement_kind: job.statement_kind,
    },
    generated_at: generatedAt,
    txn_counts: counts,
    business_income: round2(businessIncome),
    deductible_total: round2(deductibleTotal),
    subscription_count: detection.subscriptions.length,
    monthly_subscription_total: detection.monthly_subscription_total,
    duplicate_count: detection.duplicates.length,
    unusual_count: detection.unusual.length,
    cashflow: {
      total_in: cashflow.total_inflow,
      total_out: cashflow.total_outflow,
      net: cashflow.total_net,
      avg_monthly_net: cashflow.avg_monthly_net,
    },
    tax_plan: taxPlan
      ? {
          suggested_rate: taxPlan.suggested_rate,
          set_aside_amount: taxPlan.set_aside_amount,
          next_quarterly_payment: nextQuarterly,
        }
      : null,
    top_merchants: topMerchants,
  };

  return JSON.stringify(summary, null, 2);
}

// ---------------------------------------------------------------------------
// Package assembly
// ---------------------------------------------------------------------------

/** Build all three export files, keyed by their PackageFileNames values. */
export function buildPackageFiles(input: PackageInput): PackageFileMap {
  return {
    [PackageFileNames.transactions]: buildTransactionsCsv(input.txns),
    [PackageFileNames.deductions]: buildDeductionsCsv(input.txns),
    [PackageFileNames.summary]: buildSummaryJson(input),
  };
}
