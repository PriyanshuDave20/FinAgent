/**
 * Core reconciliation domain models.
 * Port of backend/app/models/reconciliation.py (Pydantic v2 → Zod).
 *
 * Parity notes:
 * - Python `Decimal` amounts → numbers. Parsed amounts originate from
 *   2-decimal strings, so equality compares are safe; tolerance checks use EPS.
 * - Python `datetime` → ISO-8601 UTC strings; Python `date` → "YYYY-MM-DD".
 * - ReconciliationReport.audit_trail is a list (the Python type annotation
 *   `dict` on that field was a bug; the code always built a list).
 */
import { z } from "zod";

/** Tolerance guard for float amount comparisons (Decimal → number port). */
export const EPS = 1e-9;

/** Format an amount like Python's f"${Decimal('100.50')}" → "100.50". */
export function formatAmount(n: number): string {
  return n.toFixed(2);
}

// ---------------------------------------------------------------------------
// Enums (string-literal unions, values identical to the Python Enums)
// ---------------------------------------------------------------------------

export const CONFIDENCE_LEVELS = ["high", "medium", "low", "no_match"] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

export const TRANSACTION_SOURCES = [
  "bank_statement",
  "erp",
  "processor",
  "manual",
] as const;
export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];

export const EXCEPTION_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type ExceptionSeverity = (typeof EXCEPTION_SEVERITIES)[number];

export const JOB_STATUSES = [
  "pending",
  "running",
  "completed",
  "failed",
  "needs_review",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export const BankTransactionSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  source: z.enum(TRANSACTION_SOURCES).default("bank_statement"),
  /** ISO date "YYYY-MM-DD" */
  date: z.string(),
  amount: z.number(),
  currency: z.string().default("USD"),
  description: z.string(),
  reference: z.string().nullish().default(null),
  counterparty: z.string().nullish().default(null),
  category: z.string().nullish().default(null),
  category_confidence: z.number().default(0.0),
  raw_data: z.record(z.string(), z.unknown()).default({}),
  statement_id: z.string().nullish().default(null),
  statement_page: z.number().int().nullish().default(null),
});
export type BankTransaction = z.infer<typeof BankTransactionSchema>;

export const ERPEntrySchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  source: z.enum(TRANSACTION_SOURCES).default("erp"),
  date: z.string(),
  amount: z.number(),
  currency: z.string().default("USD"),
  description: z.string(),
  reference: z.string().nullish().default(null),
  counterparty: z.string().nullish().default(null),
  account_code: z.string().nullish().default(null),
  entity: z.string().nullish().default(null),
  invoice_id: z.string().nullish().default(null),
  po_number: z.string().nullish().default(null),
  raw_data: z.record(z.string(), z.unknown()).default({}),
});
export type ERPEntry = z.infer<typeof ERPEntrySchema>;

export const MatchRuleSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  name: z.string(),
  description: z.string(),
  field_weights: z.record(z.string(), z.number()).default({}),
  threshold: z.number().default(0.85),
  enabled: z.boolean().default(true),
});
export type MatchRule = z.infer<typeof MatchRuleSchema>;

export const MatchResultSchema = z.object({
  bank_txn_id: z.string(),
  erp_entry_ids: z.array(z.string()).default([]),
  confidence: z.number().default(0.0),
  confidence_level: z.enum(CONFIDENCE_LEVELS).default("no_match"),
  matched_fields: z.array(z.string()).default([]),
  unmatched_fields: z.array(z.string()).default([]),
  rule_id: z.string().nullish().default(null),
  explanation: z.string().default(""),
  suggested_action: z.string().default("review"),
  created_at: z.string().default(() => new Date().toISOString()),
});
export type MatchResult = z.infer<typeof MatchResultSchema>;

export const ExceptionItemSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  job_id: z.string(),
  bank_txn: BankTransactionSchema.nullish().default(null),
  erp_entries: z.array(ERPEntrySchema).default([]),
  match_results: z.array(MatchResultSchema).default([]),
  reason: z.string(),
  severity: z.enum(EXCEPTION_SEVERITIES).default("medium"),
  status: z.string().default("open"),
  assigned_to: z.string().nullish().default(null),
  resolution: z.string().nullish().default(null),
  resolved_at: z.string().nullish().default(null),
  created_at: z.string().default(() => new Date().toISOString()),
});
export type ExceptionItem = z.infer<typeof ExceptionItemSchema>;

export const ReconciliationJobSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  name: z.string(),
  account_id: z.string(),
  entity: z.string().nullish().default(null),
  period_start: z.string(),
  period_end: z.string(),
  bank_statement_ids: z.array(z.string()).default([]),
  erp_source: z.string().default("netsuite"),
  status: z.enum(JOB_STATUSES).default("pending"),
  match_rules: z.array(MatchRuleSchema).default([]),
  total_bank_txns: z.number().int().default(0),
  total_erp_entries: z.number().int().default(0),
  auto_matched: z.number().int().default(0),
  exceptions_count: z.number().int().default(0),
  created_at: z.string().default(() => new Date().toISOString()),
  completed_at: z.string().nullish().default(null),
  error: z.string().nullish().default(null),
});
export type ReconciliationJob = z.infer<typeof ReconciliationJobSchema>;

export const ReconciliationReportSchema = z.object({
  job_id: z.string(),
  generated_at: z.string().default(() => new Date().toISOString()),
  period_start: z.string().nullish().default(null),
  period_end: z.string().nullish().default(null),
  account_id: z.string().default(""),
  entity: z.string().nullish().default(null),
  summary: z.record(z.string(), z.unknown()).default({}),
  match_rate: z.number().default(0.0),
  exceptions: z.array(ExceptionItemSchema).default([]),
  rule_performance: z
    .record(z.string(), z.record(z.string(), z.unknown()))
    .default({}),
  recommendations: z.array(z.string()).default([]),
  audit_trail: z.array(z.record(z.string(), z.unknown())).default([]),
});
export type ReconciliationReport = z.infer<typeof ReconciliationReportSchema>;

// ---------------------------------------------------------------------------
// Node-output shapes (declared explicitly — the Python version left these
// undeclared in AgentState, which is why they are first-class fields here)
// ---------------------------------------------------------------------------

export const ValidationInfoSchema = z.object({
  match_rate: z.number(),
  target_rate: z.number(),
  high_confidence: z.number(),
  medium_confidence: z.number(),
  low_confidence: z.number(),
  no_match: z.number(),
  meets_target: z.boolean(),
  revision_count: z.number(),
  max_revisions: z.number(),
  can_revise: z.boolean(),
});
export type ValidationInfo = z.infer<typeof ValidationInfoSchema>;

export const RecommendationSchema = z.object({
  exception_id: z.string(),
  action: z.string(),
  priority: z.string(),
  severity: z.string(),
  amount: z.string(),
  counterparty: z.string(),
});
export type Recommendation = z.infer<typeof RecommendationSchema>;
