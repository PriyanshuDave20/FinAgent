import Link from "next/link";
import { notFound } from "next/navigation";
import { getMemory } from "@/lib/memory";
import {
  CONTEXT_KEYS,
  FinanceJobDetailSchema,
  FinanceJobSchema,
  FINANCE_JOB_STATUSES,
  type FinanceJobDetail,
} from "@/lib/models/finance";
import { AppShell } from "@/components/app-shell";
import { StatusBadge } from "@/components/status-badge";
import { WorkflowTimeline } from "@/components/workflow-timeline";
import { FinanceDetailPoller } from "@/components/finance-detail-poller";
import { FinanceTabs } from "@/components/finance-tabs";

export const dynamic = "force-dynamic";

type CtxRecord = Record<string, unknown>;

function asArray(v: unknown): CtxRecord[] {
  return Array.isArray(v) ? (v as CtxRecord[]) : [];
}

/**
 * Finance job workspace. Reads the workflow directly from memory (no
 * self-fetch) and maps context through the Zod contract in
 * models/finance.ts. While running: live agent card + 3s poller; when done:
 * the tabbed Overview / Cash flow / Transactions / Findings / Tax workspace.
 */
export default async function FinanceJobPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  const wf = await getMemory().getWorkflow(jobId);
  if (!wf) notFound();

  const ctx = wf.context;
  const rawJob = (ctx[CONTEXT_KEYS.job] ?? {}) as CtxRecord;
  const txns = asArray(ctx[CONTEXT_KEYS.transactions]);
  const validWfStatus = (FINANCE_JOB_STATUSES as readonly string[]).includes(
    wf.status,
  )
    ? wf.status
    : "pending";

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
    detection: {
      subscriptions: ctx[CONTEXT_KEYS.subscriptions] ?? [],
      duplicates: ctx[CONTEXT_KEYS.duplicates] ?? [],
      unusual: ctx[CONTEXT_KEYS.unusual] ?? [],
    },
    cashflow: ctx[CONTEXT_KEYS.cashflow] ?? {},
    tax_plan: ctx[CONTEXT_KEYS.tax] ?? null,
    summary: ctx[CONTEXT_KEYS.summary] ?? {},
    error:
      typeof ctx["error"] === "string" ? (ctx["error"] as string) : null,
  });

  // Resilience: a partially-persisted context still renders the workspace.
  // Explicit payloads everywhere — never rely on `.default({})` short-circuit
  // defaults, which Zod returns unparsed.
  const detail: FinanceJobDetail = detailParse.success
    ? detailParse.data
    : FinanceJobDetailSchema.parse({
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

  const active = detail.status === "running" || detail.status === "pending";
  const error =
    detail.error ?? (typeof rawJob["error"] === "string" ? (rawJob["error"] as string) : null);

  // Statement window: cash-flow months when present, else txn date range.
  const windowLabel = (() => {
    const months = detail.cashflow.months;
    if (months.length > 0) return `${months[0].month} → ${months[months.length - 1].month}`;
    const dates = txns
      .map((t) => (typeof t["date"] === "string" ? (t["date"] as string) : ""))
      .filter(Boolean)
      .sort();
    if (dates.length > 0) return `${dates[0]} → ${dates[dates.length - 1]}`;
    return null;
  })();

  const kindLabel = detail.job.statement_kind === "bank" ? "BANK" : "CREDIT CARD";

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <header className="space-y-3">
          <Link
            href="/finance"
            className="inline-block text-sm text-dim transition-colors hover:text-fg"
          >
            ← Finance
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="max-w-full truncate text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
              {detail.job.name}
            </h1>
            <span className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.15em] text-dim">
              {kindLabel}
            </span>
            <span className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.15em] text-dim">
              FY {detail.job.tax_year}
            </span>
            <StatusBadge status={detail.status} />
          </div>
          <p className="font-mono text-[11px] text-faint">
            {[
              `${detail.transactions.length} transaction${detail.transactions.length === 1 ? "" : "s"}`,
              windowLabel,
              detail.job.entity ?? null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </header>

        {error && (
          <div className="rounded-xl border border-bad/30 bg-bad/[0.07] px-4 py-3 text-sm">
            <span className="font-semibold text-bad">Run failed: </span>
            <span className="text-dim">{error}</span>
          </div>
        )}

        {active && (
          <>
            <div className="glow-border glass rounded-2xl p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-soft-brand">
                  Agent working
                </p>
                <span className="ml-auto font-mono text-[11px] text-faint">
                  polling every 3s
                </span>
              </div>
              <div className="mt-4">
                <WorkflowTimeline
                  steps={detail.workflow_steps.map((s) => ({
                    name: s.name,
                    status: s.status,
                    output: s.output_data,
                  }))}
                />
              </div>
            </div>
            <FinanceDetailPoller jobId={detail.job_id} active={active} />
          </>
        )}

        {!active && <FinanceTabs detail={detail} />}
      </div>
    </AppShell>
  );
}
