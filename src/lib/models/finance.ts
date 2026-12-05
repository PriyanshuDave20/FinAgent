/**
 * Finance-suite domain models — the single contract for the personal/business
 * finance features (import, classification, detection, cash flow, tax,
 * year-end package, copilot).
 *
 * Conventions (match models/reconciliation.ts):
 * - Amounts are numbers; 2-decimal origins make equality compares safe.
 * - Dates are ISO "YYYY-MM-DD"; datetimes are ISO-8601 UTC strings.
 * - SIGN CONVENTION for FinanceTransaction.amount: POSITIVE = money in
 *   (deposits, client payments, refunds, CC payments/credits), NEGATIVE =
 *   money out (purchases, fees, subscriptions). The PDF parser's printed
 *   amount is normalized to this convention at import time.
 * - Transfers between own accounts (CC payment from checking, ACH to savings)
 *   are flagged `is_transfer` and excluded from cash-flow and tax math.
 *
 * Finance jobs reuse the existing WorkflowState + Memory machinery: all
 * payloads below are persisted inside workflow.context under the keys noted
 * on each type (CONTEXT_KEY_*).
 */
import { z } from "zod";
import { JOB_STATUSES } from "@/lib/models/reconciliation";

/** Keys used inside WorkflowState.context for each persisted payload. */
export const CONTEXT_KEYS = {
  job: "job",
  transactions: "transactions",
  subscriptions: "subscriptions",
  duplicates: "duplicates",
  unusual: "unusual",
  cashflow: "cashflow",
  tax: "tax_plan",
  summary: "summary",
} as const;

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

export const STATEMENT_KINDS = ["bank", "credit_card"] as const;
export type StatementKind = (typeof STATEMENT_KINDS)[number];

/**
 * One imported transaction, normalized. Extends the parsed statement row with
 * the classification + deduction verdicts added by the classify node.
 */
export const FinanceTransactionSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  statement_id: z.string().default(""),
  statement_page: z.number().int().default(1),
  /** ISO "YYYY-MM-DD" */
  date: z.string(),
  /** Signed: positive = money in, negative = money out (see header). */
  amount: z.number(),
  currency: z.string().default("USD"),
  description: z.string(),
  /** Printed balance when the statement provides one. */
  balance: z.string().nullish().default(null),
  /** Which account the statement came from. */
  statement_kind: z.enum(STATEMENT_KINDS).default("bank"),
  /** Rule-based category from the PDF processor (Cloud/Hosting, Rent, …). */
  category: z.string().default("Uncategorized"),
  category_confidence: z.number().default(0.3),
  /** True when the row moves money between the user's own accounts. */
  is_transfer: z.boolean().default(false),
  // --- classification verdict (classify node) ---
  sort: z.enum(["business", "personal", "unresolved"]).default("unresolved"),
  sort_confidence: z.number().default(0),
  sort_reason: z.string().default(""),
  // --- deduction verdict (classify node) ---
  deductible: z.boolean().default(false),
  /** e.g. "software", "home_office", "meals", "mileage", "phone" */
  deduction_category: z.string().nullish().default(null),
  /** Human-readable justification / caution (e.g. meals 50% rule). */
  deduction_note: z.string().nullish().default(null),
});
export type FinanceTransaction = z.infer<typeof FinanceTransactionSchema>;

// ---------------------------------------------------------------------------
// Detection findings (detect node)
// ---------------------------------------------------------------------------

/** A recurring charge the agent believes is a subscription. */
export const SubscriptionFindingSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  merchant: z.string(),
  /** Typical charge amount (median of occurrences). */
  monthly_amount: z.number(),
  occurrences: z.number().int(),
  first_date: z.string(),
  last_date: z.string(),
  /** Median gap between charges, in days. */
  cadence_days: z.number(),
  confidence: z.number(),
  txn_ids: z.array(z.string()).default([]),
  /** Total spent on this subscription across the import window. */
  total_spent: z.number(),
});
export type SubscriptionFinding = z.infer<typeof SubscriptionFindingSchema>;

/** Two (or more) charges that look like an accidental double-charge. */
export const DuplicateFindingSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  txn_ids: z.array(z.string()).default([]),
  merchant: z.string(),
  amount: z.number(),
  /** Calendar days between the duplicated charges. */
  days_apart: z.number(),
  confidence: z.number(),
  reason: z.string().default(""),
});
export type DuplicateFinding = z.infer<typeof DuplicateFindingSchema>;

/** A charge that is far outside the user's normal pattern. */
export const UnusualFindingSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  txn_id: z.string(),
  merchant: z.string(),
  amount: z.number(),
  /** Median of the user's other charges for this merchant/category. */
  typical_amount: z.number(),
  /** amount / typical_amount (or absolute-vs-floor when no history). */
  ratio: z.number(),
  reason: z.string().default(""),
});
export type UnusualFinding = z.infer<typeof UnusualFindingSchema>;

/** Everything the detect node found, in one payload. */
export const DetectionReportSchema = z.object({
  subscriptions: z.array(SubscriptionFindingSchema).default([]),
  duplicates: z.array(DuplicateFindingSchema).default([]),
  unusual: z.array(UnusualFindingSchema).default([]),
  /** Wasted-money estimate: duplicate charges + monthly total of subs. */
  monthly_subscription_total: z.number().default(0),
});
export type DetectionReport = z.infer<typeof DetectionReportSchema>;

// ---------------------------------------------------------------------------
// Cash flow + forecast (cashflow node)
// ---------------------------------------------------------------------------

export const MonthlyFlowSchema = z.object({
  /** "YYYY-MM" */
  month: z.string(),
  /** Sum of signed positive amounts (transfers excluded). */
  inflow: z.number(),
  /** Absolute sum of signed negative amounts (transfers excluded). */
  outflow: z.number(),
  net: z.number(),
  txn_count: z.number().int().default(0),
});
export type MonthlyFlow = z.infer<typeof MonthlyFlowSchema>;

export const ForecastMonthSchema = z.object({
  month: z.string(),
  projected_inflow: z.number(),
  projected_outflow: z.number(),
  projected_net: z.number(),
});
export type ForecastMonth = z.infer<typeof ForecastMonthSchema>;

export const CashFlowSummarySchema = z.object({
  months: z.array(MonthlyFlowSchema).default([]),
  total_inflow: z.number().default(0),
  total_outflow: z.number().default(0),
  total_net: z.number().default(0),
  avg_monthly_net: z.number().default(0),
  /** Next N months, trend-based (see cashflow.ts for the exact method). */
  forecast: z.array(ForecastMonthSchema).default([]),
  /** One-line description of the projection method for the UI. */
  method: z.string().default(""),
});
export type CashFlowSummary = z.infer<typeof CashFlowSummarySchema>;

// ---------------------------------------------------------------------------
// Tax plan (tax node)
// ---------------------------------------------------------------------------

export const QuarterlyPaymentSchema = z.object({
  label: z.string(),
  /** ISO "YYYY-MM-DD", already shifted to the next business day when the
   *  due date lands on a weekend. */
  due_date: z.string(),
  days_away: z.number().int(),
  /** "past" when the date is before today. */
  status: z.enum(["upcoming", "past"]),
});
export type QuarterlyPayment = z.infer<typeof QuarterlyPaymentSchema>;

export const TaxPlanSchema = z.object({
  tax_year: z.number().int(),
  /** Suggested share of net business income to set aside (0.25 default). */
  suggested_rate: z.number(),
  /** Show a sensible band in the UI (e.g. 0.20–0.30). */
  rate_band_low: z.number(),
  rate_band_high: z.number(),
  business_income: z.number(),
  deductible_total: z.number(),
  estimated_net_business_income: z.number(),
  set_aside_amount: z.number(),
  quarterly: z.array(QuarterlyPaymentSchema).default([]),
  note: z.string().default(""),
});
export type TaxPlan = z.infer<typeof TaxPlanSchema>;

// ---------------------------------------------------------------------------
// Year-end package (export route; builders in lib/finance/package.ts)
// ---------------------------------------------------------------------------

export const PackageFileNames = {
  transactions: "transactions.csv",
  deductions: "deductions.csv",
  summary: "summary.json",
} as const;
export type PackageFileKind = keyof typeof PackageFileNames;

// ---------------------------------------------------------------------------
// Finance job + workflow-level payload
// ---------------------------------------------------------------------------

export const FINANCE_JOB_STATUSES = JOB_STATUSES;

export const FinanceJobSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  name: z.string(),
  /** bank | credit_card — applies to every uploaded statement in the job. */
  statement_kind: z.enum(STATEMENT_KINDS).default("bank"),
  entity: z.string().nullish().default(null),
  /** Calendar year the data is about (used for the year-end package). */
  tax_year: z.number().int(),
  status: z.enum(JOB_STATUSES).default("pending"),
  statement_ids: z.array(z.string()).default([]),
  txn_count: z.number().int().default(0),
  created_at: z.string().default(() => new Date().toISOString()),
  completed_at: z.string().nullish().default(null),
  error: z.string().nullish().default(null),
});
export type FinanceJob = z.infer<typeof FinanceJobSchema>;

/** Compact per-job row for list views. */
export const FinanceJobListItemSchema = z.object({
  job_id: z.string(),
  name: z.string(),
  statement_kind: z.enum(STATEMENT_KINDS),
  tax_year: z.number().int(),
  status: z.enum(JOB_STATUSES),
  created_at: z.string(),
  txn_count: z.number().int(),
  business_count: z.number().int(),
  personal_count: z.number().int(),
  deductible_total: z.number(),
  net_monthly: z.number(),
  findings_count: z.number().int(),
});
export type FinanceJobListItem = z.infer<typeof FinanceJobListItemSchema>;

/** Full detail payload returned by GET /api/finance/jobs/[jobId]. */
export const FinanceJobDetailSchema = z.object({
  job_id: z.string(),
  job: FinanceJobSchema,
  status: z.enum(JOB_STATUSES),
  workflow_steps: z
    .array(
      z.object({
        name: z.string(),
        status: z.string(),
        output_data: z.record(z.string(), z.unknown()).default({}),
        error: z.string().nullish().default(null),
      }),
    )
    .default([]),
  transactions: z.array(FinanceTransactionSchema).default([]),
  detection: DetectionReportSchema.default({
    subscriptions: [],
    duplicates: [],
    unusual: [],
    monthly_subscription_total: 0,
  }),
  cashflow: CashFlowSummarySchema.default({
    months: [],
    total_inflow: 0,
    total_outflow: 0,
    total_net: 0,
    avg_monthly_net: 0,
    forecast: [],
    method: "",
  }),
  tax_plan: TaxPlanSchema.nullish().default(null),
  summary: z.record(z.string(), z.unknown()).default({}),
  error: z.string().nullish().default(null),
});
export type FinanceJobDetail = z.infer<typeof FinanceJobDetailSchema>;

// ---------------------------------------------------------------------------
// Copilot
// ---------------------------------------------------------------------------

export const CopilotAnswerSchema = z.object({
  question: z.string(),
  answer: z.string(),
  /** "deterministic" (rule engine) or "claude" (LLM, when key configured). */
  source: z.enum(["deterministic", "claude"]),
  /** Optional transaction ids the answer draws from (UI deep-links). */
  cited_txn_ids: z.array(z.string()).default([]),
});
export type CopilotAnswer = z.infer<typeof CopilotAnswerSchema>;
