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
import { PrintButton } from "@/components/print-button";
import { fmtMoney } from "@/components/finance/format";

export const dynamic = "force-dynamic";

type CtxRecord = Record<string, unknown>;

function asArray(v: unknown): CtxRecord[] {
  return Array.isArray(v) ? (v as CtxRecord[]) : [];
}

/**
 * Printable year-end report — the finance mirror of /jobs/[jobId]/report
 * (theme.md: the one light page, white background, dark text, clean document
 * layout, controls carry .no-print). Reads the workflow directly from memory
 * and maps context through the Zod contract like the finance detail page, so
 * a partially-persisted job still renders a readable document.
 */
export default async function FinanceReportPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  const wf = await getMemory().getWorkflow(jobId);
  if (!wf) notFound();

  const ctx = wf.context;
  const rawJob = (ctx[CONTEXT_KEYS.job] ?? {}) as CtxRecord;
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
    error: typeof ctx["error"] === "string" ? (ctx["error"] as string) : null,
  });

  // Resilience: a partially-persisted context still renders the report.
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

  const { job, cashflow, taxPlan, detection, transactions } = {
    job: detail.job,
    cashflow: detail.cashflow,
    taxPlan: detail.tax_plan ?? null,
    detection: detail.detection,
    transactions: detail.transactions,
  };

  // --- headline figures (tax plan first, computed fallbacks) ---------------
  const businessIncome =
    taxPlan?.business_income ??
    transactions
      .filter((t) => !t.is_transfer && t.amount > 0 && t.sort === "business")
      .reduce((s, t) => s + t.amount, 0);
  const deductibleTotal =
    taxPlan?.deductible_total ??
    transactions
      .filter((t) => t.deductible && !t.is_transfer && t.amount < 0)
      .reduce((s, t) => s + Math.abs(t.amount), 0);
  const netCash = cashflow.total_net;

  // --- deductions grouped by category --------------------------------------
  const deductionGroups = (() => {
    const groups = new Map<string, { total: number; count: number }>();
    for (const t of transactions) {
      if (!t.deductible || t.is_transfer || t.amount >= 0) continue;
      const cat = t.deduction_category ?? "uncategorized";
      const g = groups.get(cat) ?? { total: 0, count: 0 };
      g.total += Math.abs(t.amount);
      g.count += 1;
      groups.set(cat, g);
    }
    return [...groups.entries()]
      .map(([category, g]) => ({ category, ...g }))
      .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
  })();

  // --- duplicate dates resolved from the transaction ledger ----------------
  const dateById = new Map(transactions.map((t) => [t.id, t.date] as const));

  // Recomputed from the findings (like the copilot route) — the persisted
  // monthly_subscription_total can be a Zod default-0 on partial context.
  const monthlySubTotal = detection.subscriptions.reduce(
    (s, f) => s + f.monthly_amount,
    0,
  );

  // --- window label: cash-flow months, else txn date range -----------------
  const windowLabel = (() => {
    const months = cashflow.months;
    if (months.length > 0) return `${months[0].month} → ${months[months.length - 1].month}`;
    const dates = transactions.map((t) => t.date).filter(Boolean).sort();
    if (dates.length > 0) return `${dates[0]} → ${dates[dates.length - 1]}`;
    return null;
  })();

  const statementLabel = job.statement_kind === "bank" ? "Bank statement" : "Credit card statement";
  const incomplete = detail.status !== "completed";
  const incompleteNote: string | null =
    detail.status === "failed"
      ? "This run failed — the figures below may be incomplete."
      : detail.status === "pending" || detail.status === "running"
        ? "This run is still in progress — the figures below are partial."
        : detail.status === "needs_review"
          ? "The agent handed this job off to you — review before filing."
          : null;

  const th =
    "border-b border-[#e0e0e0] px-3 py-2 text-left font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-[#86868b]";
  const thNum = `${th} text-right`;
  const td = "border-b border-[#f0f0f0] px-3 py-2.5 text-sm";
  const tdNum = `${td} text-right tabular-nums`;

  return (
    <div className="min-h-screen bg-white font-display text-[#1d1d1f]">
      <div className="mx-auto max-w-3xl px-6 py-12 sm:py-16">
        {/* Controls (hidden when printing) */}
        <div className="no-print mb-10 flex items-center justify-between">
          <Link
            href={`/finance/${jobId}`}
            className="text-sm text-[#6e6e73] transition-colors hover:text-[#1d1d1f]"
          >
            ← Back to workspace
          </Link>
          <PrintButton />
        </div>

        {/* Header */}
        <header className="border-b-2 border-[#1d1d1f] pb-6">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.25em] text-[#0066cc]">
            Oracl — Year-End Finance Report
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">{job.name}</h1>
          <p className="mt-2 font-mono text-xs text-[#86868b]">
            {[
              windowLabel,
              job.entity ?? null,
              statementLabel,
              `FY ${job.tax_year}`,
              `generated ${new Date().toISOString().slice(0, 10)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="mt-4 text-sm">
            Status: <span className="font-semibold">{detail.status.replace("_", " ")}</span>
            {" · "}
            {transactions.length} transaction{transactions.length === 1 ? "" : "s"}
          </p>
          {incompleteNote && (
            <p className="mt-3 rounded-lg bg-[#fffbeb] px-3 py-2 text-sm text-[#92400e] ring-1 ring-inset ring-[#fde68a]">
              <span className="font-semibold">Incomplete data: </span>
              {incompleteNote}
            </p>
          )}
        </header>

        {/* Summary */}
        <section className="mt-10">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Summary
          </h2>
          <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-4">
            {[
              { label: "Business income", value: fmtMoney(businessIncome) },
              { label: "Deductible total", value: fmtMoney(deductibleTotal) },
              {
                label: "Suggested set-aside",
                value: taxPlan ? fmtMoney(taxPlan.set_aside_amount) : "—",
              },
              { label: "Net cash flow", value: fmtMoney(netCash) },
            ].map((kpi) => (
              <div key={kpi.label} className="border-t border-[#f0f0f0] pt-3">
                <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#86868b]">
                  {kpi.label}
                </dt>
                <dd className="mt-1 font-medium tabular-nums">{kpi.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Cash flow */}
        <section className="mt-10">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Cash flow
          </h2>
          {cashflow.months.length === 0 ? (
            <p className="mt-4 text-sm text-[#6e6e73]">
              No cash-flow summary was computed for this import.
            </p>
          ) : (
            <>
              <table className="mt-4 w-full border-collapse">
                <thead>
                  <tr>
                    <th className={th}>Month</th>
                    <th className={thNum}>In</th>
                    <th className={thNum}>Out</th>
                    <th className={thNum}>Net</th>
                  </tr>
                </thead>
                <tbody>
                  {cashflow.months.map((m) => (
                    <tr key={m.month}>
                      <td className={`${td} font-mono text-xs`}>{m.month}</td>
                      <td className={tdNum}>{fmtMoney(m.inflow)}</td>
                      <td className={tdNum}>{fmtMoney(m.outflow)}</td>
                      <td className={`${tdNum} font-medium`}>{fmtMoney(m.net)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className={`${td} font-semibold`}>Total</td>
                    <td className={`${tdNum} font-semibold`}>{fmtMoney(cashflow.total_inflow)}</td>
                    <td className={`${tdNum} font-semibold`}>{fmtMoney(cashflow.total_outflow)}</td>
                    <td className={`${tdNum} font-semibold`}>{fmtMoney(cashflow.total_net)}</td>
                  </tr>
                </tbody>
              </table>
              {cashflow.forecast.length > 0 && (
                <>
                  <h3 className="mt-6 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
                    Forecast
                  </h3>
                  <table className="mt-2 w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={th}>Month</th>
                        <th className={thNum}>Projected in</th>
                        <th className={thNum}>Projected out</th>
                        <th className={thNum}>Projected net</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cashflow.forecast.map((f) => (
                        <tr key={f.month}>
                          <td className={`${td} font-mono text-xs`}>
                            {f.month}{" "}
                            <span className="ml-1 rounded bg-[#eff6ff] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-[#0066cc]">
                              projected
                            </span>
                          </td>
                          <td className={tdNum}>{fmtMoney(f.projected_inflow)}</td>
                          <td className={tdNum}>{fmtMoney(f.projected_outflow)}</td>
                          <td className={`${tdNum} font-medium`}>{fmtMoney(f.projected_net)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
              {cashflow.method && (
                <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#a1a1a6]">
                  Method: {cashflow.method}
                </p>
              )}
            </>
          )}
        </section>

        {/* Tax plan */}
        <section className="mt-10">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Tax plan · FY {job.tax_year}
          </h2>
          {!taxPlan ? (
            <p className="mt-4 text-sm text-[#6e6e73]">
              No tax plan stored for this job yet.
            </p>
          ) : (
            <>
              <p className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">
                {fmtMoney(taxPlan.set_aside_amount)}
              </p>
              <p className="mt-1 text-sm text-[#6e6e73]">
                Suggested set-aside · {Math.round(taxPlan.suggested_rate * 100)}% of net
                business income ({fmtMoney(taxPlan.estimated_net_business_income)}) · band{" "}
                {Math.round(taxPlan.rate_band_low * 100)}–
                {Math.round(taxPlan.rate_band_high * 100)}%
              </p>
              {taxPlan.quarterly.length > 0 && (
                <table className="mt-5 w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={th}>Quarterly payment</th>
                      <th className={thNum}>Due date</th>
                      <th className={thNum}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {taxPlan.quarterly.map((q) => {
                      const past = q.status === "past";
                      const soon = !past && q.days_away < 30;
                      const chip = past
                        ? "bg-[#f5f5f7] text-[#a1a1a6] line-through"
                        : soon
                          ? "bg-[#fffbeb] text-[#92400e]"
                          : "bg-[#eff6ff] text-[#0066cc]";
                      const label = past
                        ? "past"
                        : `${q.days_away} day${q.days_away === 1 ? "" : "s"} away`;
                      return (
                        <tr key={q.label} className={past ? "opacity-60" : ""}>
                          <td className={td}>{q.label}</td>
                          <td className={`${tdNum} font-mono text-xs`}>{q.due_date}</td>
                          <td className={tdNum}>
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${chip}`}
                            >
                              {label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {taxPlan.note && (
                <p className="mt-3 text-xs text-[#6e6e73]">{taxPlan.note}</p>
              )}
            </>
          )}
        </section>

        {/* Deductions */}
        <section className="mt-10">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Deductions ({fmtMoney(deductibleTotal)})
          </h2>
          {deductionGroups.length === 0 ? (
            <p className="mt-4 text-sm text-[#6e6e73]">
              No deductible transactions found in this job&apos;s data.
            </p>
          ) : (
            <table className="mt-4 w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Category</th>
                  <th className={thNum}>Transactions</th>
                  <th className={thNum}>Total</th>
                </tr>
              </thead>
              <tbody>
                {deductionGroups.map((g) => (
                  <tr key={g.category}>
                    <td className={`${td} capitalize`}>{g.category.replace(/_/g, " ")}</td>
                    <td className={tdNum}>{g.count}</td>
                    <td className={`${tdNum} font-medium`}>{fmtMoney(g.total)}</td>
                  </tr>
                ))}
                <tr>
                  <td className={`${td} font-semibold`}>Total deductible</td>
                  <td className={tdNum}>
                    {deductionGroups.reduce((s, g) => s + g.count, 0)}
                  </td>
                  <td className={`${tdNum} font-semibold`}>{fmtMoney(deductibleTotal)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </section>

        {/* Findings */}
        <section className="mt-10">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Findings
          </h2>

          <h3 className="mt-4 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Subscriptions ({detection.subscriptions.length})
          </h3>
          {detection.subscriptions.length === 0 ? (
            <p className="mt-2 text-sm text-[#6e6e73]">
              No subscriptions detected — nothing recurring in this window.
            </p>
          ) : (
            <table className="mt-2 w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Merchant</th>
                  <th className={thNum}>Monthly</th>
                  <th className={thNum}>Charges</th>
                  <th className={thNum}>Total spent</th>
                </tr>
              </thead>
              <tbody>
                {detection.subscriptions.map((s) => (
                  <tr key={s.id}>
                    <td className={td}>{s.merchant}</td>
                    <td className={tdNum}>{fmtMoney(s.monthly_amount)}</td>
                    <td className={tdNum}>×{s.occurrences}</td>
                    <td className={`${tdNum} font-medium`}>{fmtMoney(s.total_spent)}</td>
                  </tr>
                ))}
                <tr>
                  <td className={`${td} font-semibold`}>Monthly subscription total</td>
                  <td className={`${tdNum} font-semibold`} colSpan={3}>
                    {fmtMoney(monthlySubTotal)}
                  </td>
                </tr>
              </tbody>
            </table>
          )}

          <h3 className="mt-6 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Duplicates ({detection.duplicates.length})
          </h3>
          {detection.duplicates.length === 0 ? (
            <p className="mt-2 text-sm text-[#6e6e73]">
              No duplicate charges found — nothing to dispute.
            </p>
          ) : (
            <table className="mt-2 w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Merchant</th>
                  <th className={thNum}>Amount</th>
                  <th className={thNum}>Dates</th>
                  <th className={thNum}>Days apart</th>
                </tr>
              </thead>
              <tbody>
                {detection.duplicates.map((d) => {
                  const dates = d.txn_ids
                    .map((id) => dateById.get(id))
                    .filter((d2): d2 is string => typeof d2 === "string")
                    .sort();
                  return (
                    <tr key={d.id}>
                      <td className={td}>{d.merchant}</td>
                      <td className={`${tdNum} font-medium`}>{fmtMoney(d.amount)}</td>
                      <td className={`${tdNum} font-mono text-xs`}>
                        {dates.length > 0
                          ? dates.join(" → ")
                          : `${d.days_apart} day${d.days_apart === 1 ? "" : "s"} apart`}
                      </td>
                      <td className={tdNum}>{d.days_apart}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <h3 className="mt-6 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Unusual charges ({detection.unusual.length})
          </h3>
          {detection.unusual.length === 0 ? (
            <p className="mt-2 text-sm text-[#6e6e73]">
              Nothing unusual — spending matches your normal patterns.
            </p>
          ) : (
            <table className="mt-2 w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Merchant</th>
                  <th className={thNum}>Amount</th>
                  <th className={thNum}>Typical</th>
                  <th className={thNum}>Ratio</th>
                </tr>
              </thead>
              <tbody>
                {detection.unusual.map((u) => (
                  <tr key={u.id}>
                    <td className={td}>{u.merchant}</td>
                    <td className={`${tdNum} font-medium`}>{fmtMoney(u.amount)}</td>
                    <td className={tdNum}>{fmtMoney(u.typical_amount)}</td>
                    <td className={tdNum}>{u.ratio.toFixed(1)}×</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Export note for the accountant */}
        <footer className="mt-12 border-t border-[#e0e0e0] pt-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#a1a1a6]">
            Machine-readable exports for your accountant or tax software:
          </p>
          <p className="mt-2 break-all font-mono text-xs text-[#6e6e73]">
            /api/finance/jobs/{jobId}/export?file=transactions.csv ·{" "}
            /api/finance/jobs/{jobId}/export?file=deductions.csv ·{" "}
            /api/finance/jobs/{jobId}/export?file=summary.json
          </p>
          <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.2em] text-[#a1a1a6]">
            Generated deterministically by Oracl · Estimates only, not tax advice
          </p>
        </footer>
      </div>
    </div>
  );
}
