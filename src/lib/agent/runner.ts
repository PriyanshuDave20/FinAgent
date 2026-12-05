/**
 * Reconciliation runner. Port of the run_reconciliation() closure in
 * backend/app/main.py, with a fix: the final graph state is persisted into
 * workflow.context so GET /jobs/{id} returns real data (in Python, nodes
 * never populated context and the status endpoint always returned zeros).
 */
import { buildReconciliationGraph } from "./graph";
import type { StatementFile } from "./nodes/extract-bank";
import { getMemory } from "@/lib/memory";
import { config } from "@/lib/config";
import { BankStatementProcessor } from "@/lib/pdf/bank-statement-processor";
import type { ReconciliationJob } from "@/lib/models/reconciliation";
import type { IsoDate } from "@/lib/dates";

export interface RunReconciliationInput {
  jobId: string;
  job: ReconciliationJob;
  goal: string;
  files: StatementFile[];
  erpConfig: Record<string, unknown>;
  periodStart: IsoDate;
  periodEnd: IsoDate;
}

export async function runReconciliation(input: RunReconciliationInput): Promise<void> {
  const memory = getMemory();
  try {
    const graph = buildReconciliationGraph({
      memory,
      processor: new BankStatementProcessor(),
      statementFiles: input.files,
      erpConfig: input.erpConfig,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      maxRevisions: config.maxRevisionLoops,
      targetMatchRate: config.targetMatchRate,
    });

    const final = await graph.invoke(
      {
        job_id: input.jobId,
        goal: input.goal,
        reconciliation_job: input.job,
        bank_transactions: [],
        erp_entries: [],
        match_rules: [],
        match_results: [],
        exceptions: [],
        revision_count: 0,
        max_revisions: config.maxRevisionLoops,
        match_rate: 0.0,
        target_match_rate: config.targetMatchRate,
        context: {},
        memory: {},
        long_term_memory: {},
        errors: [],
        needs_human_review: false,
        review_reason: "",
      },
      { recursionLimit: 60 },
    );

    const workflow = final.workflow;
    if (!workflow) throw new Error("Workflow state missing after graph run");

    // Persist results into the workflow snapshot (Python never did this,
    // which left the status endpoint permanently empty).
    workflow.context = {
      ...workflow.context,
      job: input.job,
      match_rate: final.match_rate,
      match_results: final.match_results ?? [],
      bank_transactions: final.bank_transactions ?? [],
      erp_entries: final.erp_entries ?? [],
      exceptions: final.exceptions,
      report: final.report,
      recommendations: final.recommendations ?? [],
      errors: final.errors,
      needs_human_review: final.needs_human_review,
      review_reason: final.review_reason,
    };
    // Preserve needs_review (set by the validate node at max revisions);
    // otherwise mark completed (Python left successful jobs stuck "pending").
    workflow.status =
      workflow.status === "needs_review" ? "needs_review" : "completed";
    workflow.completed_at = new Date().toISOString();
    await memory.saveWorkflow(workflow);
  } catch (e) {
    console.error(`reconciliation_failed job_id=${input.jobId} error=${String(e)}`);
    // Persist the failure so the dashboard shows it instead of a stuck "running"
    try {
      const wf = await memory.getWorkflow(input.jobId);
      if (wf) {
        wf.status = "failed";
        wf.context["error"] = String(e);
        wf.completed_at = new Date().toISOString();
        await memory.saveWorkflow(wf);
      }
    } catch (persistErr) {
      console.error(`failure_persist_failed job_id=${input.jobId} error=${String(persistErr)}`);
    }
  }
}
