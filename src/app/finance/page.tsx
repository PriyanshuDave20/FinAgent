import { getMemory } from "@/lib/memory";
import {
  CONTEXT_KEYS,
  FinanceJobListItemSchema,
  FINANCE_JOB_STATUSES,
  type FinanceJobListItem,
} from "@/lib/models/finance";
import { AppShell } from "@/components/app-shell";
import { FinanceUploadForm } from "@/components/finance-upload-form";
import { FinanceJobList } from "@/components/finance-job-list";
import { fmtCompactUsd } from "@/components/finance/format";

export const dynamic = "force-dynamic";

/** Row shape stored inside workflow.context for loose field reads. */
type CtxRecord = Record<string, unknown>;

function asArray(v: unknown): CtxRecord[] {
  return Array.isArray(v) ? (v as CtxRecord[]) : [];
}

function num(v: unknown): number {
  return typeof v === "number" ? v : 0;
}

/**
 * Finance copilot landing page: KPIs across all imports, the upload form and
 * the polling job list. Only workflows whose context job carries a
 * statement_kind are finance jobs — reconciliation jobs live on /dashboard.
 */
export default async function FinancePage() {
  const workflows = await getMemory().listWorkflows();
  const jobs: FinanceJobListItem[] = [];

  for (const w of workflows) {
    const rawJob = (w.context[CONTEXT_KEYS.job] ?? {}) as CtxRecord;
    const kind = rawJob["statement_kind"];
    if (kind !== "bank" && kind !== "credit_card") continue;

    const txns = asArray(w.context[CONTEXT_KEYS.transactions]);
    const deductibleTotal = txns.reduce(
      (s, t) =>
        s +
        (t["deductible"] === true && t["is_transfer"] !== true
          ? Math.abs(num(t["amount"]))
          : 0),
      0,
    );
    const cashflow = (w.context[CONTEXT_KEYS.cashflow] ?? {}) as CtxRecord;

    const parsed = FinanceJobListItemSchema.safeParse({
      job_id: w.job_id,
      name: typeof rawJob["name"] === "string" ? rawJob["name"] : w.name,
      statement_kind: kind,
      tax_year:
        typeof rawJob["tax_year"] === "number"
          ? rawJob["tax_year"]
          : new Date().getFullYear(),
      status: (FINANCE_JOB_STATUSES as readonly string[]).includes(w.status)
        ? w.status
        : "pending",
      created_at: w.created_at,
      txn_count:
        typeof rawJob["txn_count"] === "number"
          ? rawJob["txn_count"]
          : txns.length,
      business_count: txns.filter((t) => t["sort"] === "business").length,
      personal_count: txns.filter((t) => t["sort"] === "personal").length,
      deductible_total: deductibleTotal,
      net_monthly: num(cashflow["avg_monthly_net"]),
      findings_count:
        asArray(w.context[CONTEXT_KEYS.subscriptions]).length +
        asArray(w.context[CONTEXT_KEYS.duplicates]).length +
        asArray(w.context[CONTEXT_KEYS.unusual]).length,
    });
    if (parsed.success) jobs.push(parsed.data);
  }

  const totalTxns = jobs.reduce((s, j) => s + j.txn_count, 0);
  const totalDeductible = jobs.reduce((s, j) => s + j.deductible_total, 0);
  const totalNetMonthly = jobs.reduce((s, j) => s + j.net_monthly, 0);
  const totalFindings = jobs.reduce((s, j) => s + j.findings_count, 0);

  const kpis: Array<{ label: string; value: string; color: string; caption: string }> = [
    {
      label: "Transactions",
      value: String(totalTxns),
      color: "text-fg",
      caption: `across ${jobs.length} import${jobs.length === 1 ? "" : "s"}`,
    },
    {
      label: "Deductible",
      value: fmtCompactUsd(totalDeductible),
      color: totalDeductible > 0 ? "text-ok" : "text-fg",
      caption: "flagged business expenses",
    },
    {
      label: "Monthly net",
      value: totalNetMonthly !== 0 ? fmtCompactUsd(totalNetMonthly) : "—",
      color:
        totalNetMonthly > 0 ? "text-ok" : totalNetMonthly < 0 ? "text-bad" : "text-fg",
      caption: "average run rate",
    },
    {
      label: "Findings",
      value: String(totalFindings),
      color: totalFindings > 0 ? "text-warn" : "text-fg",
      caption: "subscriptions · duplicates · unusual",
    },
  ];

  return (
    <AppShell>
      <div className="space-y-8">
        {/* Header */}
        <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-brand">
              Finance
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">
              <span className="text-gradient">Finance copilot</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-dim">
              Import bank or credit card statements. Oracl sorts business from
              personal, flags deductions, spots waste, and projects cash flow.
            </p>
          </div>
          <p className="hidden shrink-0 font-mono text-[11px] text-faint lg:block">
            Press <kbd>⌘K</kbd> to jump anywhere
          </p>
        </header>

        {/* KPI row */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.label} className="glass rounded-2xl p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
                {k.label}
              </p>
              <p
                className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${k.color}`}
              >
                {k.value}
              </p>
              <p className="mt-1 text-xs text-dim">{k.caption}</p>
            </div>
          ))}
        </section>

        <FinanceUploadForm />

        <section className="space-y-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-faint">
            Imports
          </p>
          <FinanceJobList initialJobs={jobs} />
        </section>
      </div>
    </AppShell>
  );
}
