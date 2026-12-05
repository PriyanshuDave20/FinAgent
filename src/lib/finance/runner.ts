/**
 * Finance import runner — the orchestration layer for the finance suite.
 * Port of the run_finance() background task pattern: the API route creates a
 * pending WorkflowState, then calls this runner (inline when
 * config.inlineRun, else via after() from next/server).
 *
 * Pipeline (one WorkflowStep each, persisted after EVERY stage so the 3s
 * pollers show progress):
 *   parse_statements → classify → detect_patterns → cashflow → tax_plan → package
 *
 * All results land in workflow.context under the keys fixed by CONTEXT_KEYS
 * (models/finance.ts): job, transactions, subscriptions, duplicates, unusual,
 * cashflow, tax_plan, summary. Any error mirrors runReconciliation's failure
 * path: status "failed", context.error = message, failStep on the running
 * step, completed_at set — a job is never left stuck in "running".
 */
import { classifyTransactions } from "./classify";
import { computeCashFlow } from "./cashflow";
import { detectPatterns } from "./detect";
import { normalizeTransactions, statementIdFor, type ParsedFile } from "./normalize";
import { buildSummaryJson } from "./package";
import { parseStatementTransactions } from "./import";
import { computeTaxPlan } from "./tax";
import { BankStatementProcessor } from "@/lib/pdf/bank-statement-processor";
import { getMemory } from "@/lib/memory";
import { config } from "@/lib/config";
import { nowIso } from "@/lib/dates";
import {
  CONTEXT_KEYS,
  CashFlowSummarySchema,
  DetectionReportSchema,
  FinanceJobSchema,
  type CashFlowSummary,
  type DetectionReport,
  type FinanceJob,
  type FinanceTransaction,
  type StatementKind,
  type TaxPlan,
} from "@/lib/models/finance";
import {
  addStep,
  advance,
  completeStep,
  failStep,
  getStep,
  type WorkflowState,
} from "@/lib/models/workflow";

/** The fixed pipeline, in execution order (steps are planned upfront). */
const STEPS = [
  {
    name: "parse_statements",
    description: "Parse uploaded statements into normalized transactions",
  },
  {
    name: "classify",
    description: "Categorize rows, sort business vs personal, flag deductions",
  },
  {
    name: "detect_patterns",
    description: "Find subscriptions, duplicate charges and unusual spend",
  },
  {
    name: "cashflow",
    description: "Compute monthly cash flow and the trend forecast",
  },
  {
    name: "tax_plan",
    description: "Estimate the tax set-aside and quarterly payments",
  },
  {
    name: "package",
    description: "Build the year-end summary payload",
  },
] as const;

export interface RunFinanceWorkflowInput {
  jobId: string;
  statementKind: StatementKind;
  entity?: string | null;
  taxYear: number;
  files: { filename: string; content: Uint8Array }[];
}

export async function runFinanceWorkflow(
  input: RunFinanceWorkflowInput,
): Promise<void> {
  const memory = getMemory();
  try {
    const wf = await memory.getWorkflow(input.jobId);
    if (!wf) throw new Error(`Workflow ${input.jobId} not found`);

    // Plan every step upfront so the timeline shows the full pipeline; then
    // advance/complete them one by one. Mutators operate on current_step.
    for (const s of STEPS) {
      if (!getStep(wf, s.name)) addStep(wf, s.name, s.description);
    }
    wf.status = "running";
    wf.updated_at = nowIso();

    const job = readJobPayload(wf, input);
    let txns: FinanceTransaction[] = [];
    let detection: DetectionReport = DetectionReportSchema.parse({});
    let cashflow: CashFlowSummary = CashFlowSummarySchema.parse({});
    let taxPlan: TaxPlan | null = null;
    let summary: Record<string, unknown> = {};

    const save = async () => {
      wf.context = {
        ...wf.context,
        [CONTEXT_KEYS.job]: { ...job },
        [CONTEXT_KEYS.transactions]: txns,
        [CONTEXT_KEYS.subscriptions]: detection.subscriptions,
        [CONTEXT_KEYS.duplicates]: detection.duplicates,
        [CONTEXT_KEYS.unusual]: detection.unusual,
        [CONTEXT_KEYS.cashflow]: cashflow,
        [CONTEXT_KEYS.tax]: taxPlan,
        [CONTEXT_KEYS.summary]: summary,
      };
      wf.updated_at = nowIso();
      await memory.saveWorkflow(wf);
    };

    // --- Stage A: parse + normalize --------------------------------------
    advance(wf);
    await save();

    const parsedFiles: ParsedFile[] = [];
    const warnings: string[] = [];
    for (let i = 0; i < input.files.length; i++) {
      const f = input.files[i];
      const statementId = job.statement_ids[i] ?? statementIdFor(i);
      const parsed = await parseStatementTransactions(
        input.statementKind,
        f.filename,
        f.content,
      );
      parsedFiles.push({ filename: f.filename, statementId, parsed });
      for (const w of parsed.warnings) warnings.push(`${f.filename}: ${w}`);
    }
    txns = normalizeTransactions(parsedFiles, input.statementKind);
    job.txn_count = txns.length;

    completeStep(wf, {
      files: parsedFiles.map((pf) => ({
        filename: pf.filename,
        statement_id: pf.statementId,
        txn_count: pf.parsed.transactions.length,
      })),
      warnings: [...warnings],
      txn_count: txns.length,
    });
    await save();

    // --- Stage C: classify (category + sort + deductions) ----------------
    advance(wf);
    await save();

    const processor = new BankStatementProcessor();
    txns = classifyTransactions(txns, input.entity ?? null).map((t) => {
      // classifyTransactions never touches category — fill it from the PDF
      // processor's rule engine ("Cloud/Hosting", "Rent", "Transfer", …).
      const [category, categoryConfidence] = processor.categorizeTransaction(
        t.description,
      );
      return { ...t, category, category_confidence: categoryConfidence };
    });

    completeStep(wf, {
      txn_count: txns.length,
      business_count: txns.filter((t) => t.sort === "business").length,
      personal_count: txns.filter((t) => t.sort === "personal").length,
      unresolved_count: txns.filter((t) => t.sort === "unresolved").length,
      deductible_total: round2(
        txns.reduce(
          (s, t) => s + (t.deductible && t.amount < 0 ? -t.amount : 0),
          0,
        ),
      ),
    });
    await save();

    // --- Stage D: detect patterns -----------------------------------------
    advance(wf);
    await save();

    detection = detectPatterns(txns, {
      duplicateWindowDays: config.duplicateWindowDays,
      subscriptionMinOccurrences: config.subscriptionMinOccurrences,
      unusualRatio: config.unusualRatio,
    });

    completeStep(wf, {
      subscriptions: detection.subscriptions.length,
      duplicates: detection.duplicates.length,
      unusual: detection.unusual.length,
      monthly_subscription_total: detection.monthly_subscription_total,
    });
    await save();

    // --- Stage E: cash flow + forecast ------------------------------------
    advance(wf);
    await save();

    cashflow = computeCashFlow(txns, { forecastMonths: config.forecastMonths });

    completeStep(wf, {
      months: cashflow.months.length,
      total_inflow: cashflow.total_inflow,
      total_outflow: cashflow.total_outflow,
      total_net: cashflow.total_net,
      forecast_months: cashflow.forecast.length,
    });
    await save();

    // --- Stage F: tax plan -------------------------------------------------
    advance(wf);
    await save();

    taxPlan = computeTaxPlan(txns, {
      taxYear: input.taxYear,
      rate: config.taxSetAsideRate,
    });

    completeStep(wf, {
      business_income: taxPlan.business_income,
      deductible_total: taxPlan.deductible_total,
      set_aside_amount: taxPlan.set_aside_amount,
      quarterly: taxPlan.quarterly.length,
    });
    await save();

    // --- Stage G: package ---------------------------------------------------
    advance(wf);
    await save();

    const finishedAt = nowIso();
    job.status = "completed";
    job.completed_at = finishedAt;
    job.error = null;
    job.txn_count = txns.length;
    summary = JSON.parse(
      buildSummaryJson({
        job,
        txns,
        detection,
        cashflow,
        taxPlan,
        generatedAt: finishedAt,
      }),
    ) as Record<string, unknown>;

    completeStep(wf, {
      files: ["transactions.csv", "deductions.csv", "summary.json"],
      business_income: taxPlan.business_income,
      deductible_total: taxPlan.deductible_total,
    });
    wf.status = "completed";
    wf.completed_at = finishedAt;
    await save();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`finance_run_failed job_id=${input.jobId} error=${message}`);
    // Persist the failure so the dashboard shows it instead of a stuck
    // "running" state (same pattern as runReconciliation).
    try {
      const wf = await memory.getWorkflow(input.jobId);
      if (wf) {
        failStep(wf, message); // marks the running step failed + wf.status
        wf.status = "failed";
        wf.context["error"] = message;
        const rawJob = (wf.context[CONTEXT_KEYS.job] ?? {}) as Record<
          string,
          unknown
        >;
        const jobParse = FinanceJobSchema.safeParse({
          ...rawJob,
          status: "failed",
          error: message,
        });
        wf.context[CONTEXT_KEYS.job] = jobParse.success
          ? jobParse.data
          : { ...rawJob, status: "failed", error: message };
        wf.completed_at = nowIso();
        await memory.saveWorkflow(wf);
      }
    } catch (persistErr) {
      console.error(
        `failure_persist_failed job_id=${input.jobId} error=${String(persistErr)}`,
      );
    }
  }
}

/**
 * Rehydrate (or synthesize) the FinanceJob payload from the workflow context
 * the route created. Input fields win — they are the authoritative request.
 */
function readJobPayload(
  wf: WorkflowState,
  input: RunFinanceWorkflowInput,
): FinanceJob {
  const raw = (wf.context[CONTEXT_KEYS.job] ?? {}) as Record<string, unknown>;
  return FinanceJobSchema.parse({
    ...raw,
    id: typeof raw["id"] === "string" ? raw["id"] : input.jobId,
    name:
      typeof raw["name"] === "string"
        ? raw["name"]
        : `Finance import ${input.jobId.slice(0, 8)}`,
    statement_kind: input.statementKind,
    entity:
      input.entity ??
      (typeof raw["entity"] === "string" ? raw["entity"] : null),
    tax_year: input.taxYear,
    status: "running",
    statement_ids: Array.isArray(raw["statement_ids"])
      ? (raw["statement_ids"] as unknown[]).map(String)
      : input.files.map((_, i) => statementIdFor(i)),
    created_at:
      typeof raw["created_at"] === "string" ? raw["created_at"] : nowIso(),
  });
}

/** Round to 2 decimals (money). */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
