/**
 * GET /api/finance/jobs/{jobId}
 * Full finance job detail — assembles workflow.context into the
 * FinanceJobDetail contract (models/finance.ts). The mapping mirrors the RSC
 * detail page (src/app/finance/[jobId]/page.tsx) so API and page agree;
 * partially-persisted contexts degrade to schema defaults instead of 500s.
 */
import { getMemory } from "@/lib/memory";
import {
  CONTEXT_KEYS,
  CashFlowSummarySchema,
  DetectionReportSchema,
  DuplicateFindingSchema,
  FinanceJobDetailSchema,
  FinanceJobSchema,
  FINANCE_JOB_STATUSES,
  SubscriptionFindingSchema,
  TaxPlanSchema,
  UnusualFindingSchema,
  type FinanceJobDetail,
} from "@/lib/models/finance";
import { z } from "zod";
import type { WorkflowState } from "@/lib/models/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CtxRecord = Record<string, unknown>;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const wf = await getMemory().getWorkflow(jobId);
  if (!wf) {
    return Response.json({ detail: "Job not found" }, { status: 404 });
  }
  return Response.json(buildDetail(jobId, wf));
}

function buildDetail(jobId: string, wf: WorkflowState): FinanceJobDetail {
  const ctx = wf.context;
  const rawJob = (ctx[CONTEXT_KEYS.job] ?? {}) as CtxRecord;
  const validWfStatus = (FINANCE_JOB_STATUSES as readonly string[]).includes(
    wf.status,
  )
    ? wf.status
    : "pending";

  // Detection lives under three separate context keys; monthly_subscription_
  // total is not persisted, so recompute it like the copilot route does.
  const subs = z
    .array(SubscriptionFindingSchema)
    .safeParse(ctx[CONTEXT_KEYS.subscriptions]);
  const subscriptions = subs.success ? subs.data : [];
  const dups = z
    .array(DuplicateFindingSchema)
    .safeParse(ctx[CONTEXT_KEYS.duplicates]);
  const duplicates = dups.success ? dups.data : [];
  const unusual = z
    .array(UnusualFindingSchema)
    .safeParse(ctx[CONTEXT_KEYS.unusual]);
  const unusualList = unusual.success ? unusual.data : [];

  const detailParse = FinanceJobDetailSchema.safeParse({
    job_id: jobId,
    job: FinanceJobSchema.parse({
      ...rawJob,
      // fallbacks win only where the persisted payload is missing/invalid
      id: typeof rawJob["id"] === "string" ? rawJob["id"] : jobId,
      name: typeof rawJob["name"] === "string" ? rawJob["name"] : wf.name,
      tax_year:
        typeof rawJob["tax_year"] === "number"
          ? rawJob["tax_year"]
          : new Date().getFullYear(),
      status: (FINANCE_JOB_STATUSES as readonly string[]).includes(
        String(rawJob["status"]),
      )
        ? rawJob["status"]
        : validWfStatus,
      created_at:
        typeof rawJob["created_at"] === "string"
          ? rawJob["created_at"]
          : wf.created_at,
    }),
    status: validWfStatus,
    workflow_steps: wf.steps.map((s) => ({
      name: s.name,
      status: s.status,
      output_data: s.output_data,
      error: s.error,
    })),
    transactions: ctx[CONTEXT_KEYS.transactions] ?? [],
    detection: DetectionReportSchema.parse({
      subscriptions,
      duplicates,
      unusual: unusualList,
      monthly_subscription_total: subscriptions.reduce(
        (s, f) => s + f.monthly_amount,
        0,
      ),
    }),
    cashflow: (() => {
      const cf = CashFlowSummarySchema.safeParse(ctx[CONTEXT_KEYS.cashflow]);
      return cf.success ? cf.data : CashFlowSummarySchema.parse({});
    })(),
    tax_plan: ctx[CONTEXT_KEYS.tax] ?? null,
    summary: ctx[CONTEXT_KEYS.summary] ?? {},
    error: typeof ctx["error"] === "string" ? (ctx["error"] as string) : null,
  });

  // Resilience: a partially-persisted context still returns a valid payload.
  if (detailParse.success) return detailParse.data;
  return FinanceJobDetailSchema.parse({
    job_id: jobId,
    job: { id: jobId, name: wf.name, tax_year: new Date().getFullYear() },
    status: validWfStatus,
    workflow_steps: wf.steps.map((s) => ({
      name: s.name,
      status: s.status,
      output_data: s.output_data,
      error: s.error,
    })),
    transactions: [],
    detection: { subscriptions: [], duplicates: [], unusual: [] },
    cashflow: { months: [] },
    tax_plan: null,
    summary: {},
    error: null,
  });
}
