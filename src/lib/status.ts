/**
 * Shared job-status shape used by both the API route and the dashboard page.
 * Port of the Python JobStatusResponse mapping.
 */
import { getMemory } from "@/lib/memory";
import type {
  BankTransaction,
  ERPEntry,
  MatchResult,
  Recommendation,
  ReconciliationReport,
} from "@/lib/models/reconciliation";

export interface JobStepStatus {
  name: string;
  status: string;
  output: Record<string, unknown>;
}

export interface JobStatusPayload {
  job_id: string;
  status: string;
  match_rate: number;
  exceptions_count: number;
  report: ReconciliationReport | Record<string, unknown> | null;
  recommendations: Recommendation[];
  /** Per-bank-transaction match outcomes, for the matched-ledger view. */
  matches: MatchResult[];
  /** Extracted sides, for resolving ledger rows to descriptions/amounts. */
  bank_transactions: BankTransaction[];
  erp_entries: ERPEntry[];
  workflow_steps: JobStepStatus[];
  /** Present when the run failed before results were persisted. */
  error?: string;
  review_reason?: string;
}

export async function getJobStatus(
  jobId: string,
): Promise<JobStatusPayload | null> {
  const workflow = await getMemory().getWorkflow(jobId);
  if (!workflow) return null;

  const exceptions = workflow.context["exceptions"];
  const matchRate =
    typeof workflow.context["match_rate"] === "number"
      ? (workflow.context["match_rate"] as number)
      : 0.0;

  return {
    job_id: jobId,
    status: workflow.status,
    match_rate: matchRate,
    exceptions_count: Array.isArray(exceptions) ? exceptions.length : 0,
    report: (workflow.context["report"] as ReconciliationReport) ?? null,
    recommendations: (workflow.context["recommendations"] as Recommendation[]) ?? [],
    matches: Array.isArray(workflow.context["match_results"])
      ? (workflow.context["match_results"] as MatchResult[])
      : [],
    bank_transactions: Array.isArray(workflow.context["bank_transactions"])
      ? (workflow.context["bank_transactions"] as BankTransaction[])
      : [],
    erp_entries: Array.isArray(workflow.context["erp_entries"])
      ? (workflow.context["erp_entries"] as ERPEntry[])
      : [],
    workflow_steps: workflow.steps.map((s) => ({
      name: s.name,
      status: s.status,
      output: s.output_data,
    })),
    error:
      typeof workflow.context["error"] === "string"
        ? (workflow.context["error"] as string)
        : undefined,
    review_reason:
      typeof workflow.context["review_reason"] === "string"
        ? (workflow.context["review_reason"] as string)
        : undefined,
  };
}
