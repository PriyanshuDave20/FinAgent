"use client";

import Link from "next/link";
import { useState } from "react";
import type { FinanceJobDetail } from "@/lib/models/finance";
import { CashFlowChart } from "./finance/cashflow-chart";
import { FinanceTxnTable } from "./finance/txn-table";
import {
  DuplicateFindingsCard,
  SubscriptionFindingsCard,
  UnusualFindingsCard,
} from "./finance/findings-cards";
import { TaxCard } from "./finance/tax-card";
import { CopilotPanel } from "./finance/copilot-panel";
import { fmtMoney } from "./finance/format";

/**
 * Post-run tabbed workspace for a finance job (theme.md tabs: text buttons
 * over a border-b, active tab carries a 2px brand underline, count pills).
 * Tabs: Overview · Cash flow · Transactions · Findings · Tax.
 */

type Tab = "overview" | "cashflow" | "transactions" | "findings" | "tax";

function KpiTile({
  label,
  value,
  color,
  caption,
}: {
  label: string;
  value: string;
  color: string;
  caption: string;
}) {
  return (
    <div className="glass rounded-2xl p-5">
      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
        {label}
      </p>
      <p className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${color}`}>
        {value}
      </p>
      <p className="mt-1 text-xs text-dim">{caption}</p>
    </div>
  );
}

function ExportPill({ jobId, file, label }: { jobId: string; file: string; label: string }) {
  return (
    <a
      href={`/api/finance/jobs/${jobId}/export?file=${file}`}
      className="inline-flex items-center gap-2 rounded-full border border-line-2 bg-white/[0.03] px-4 py-1.5 font-mono text-xs text-fg transition-colors hover:bg-white/[0.07]"
    >
      <span aria-hidden className="text-dim">⭳</span>
      {label}
    </a>
  );
}

const netColor = (n: number): string => (n > 0 ? "text-ok" : n < 0 ? "text-bad" : "text-fg");

export function FinanceTabs({ detail }: { detail: FinanceJobDetail }) {
  const [tab, setTab] = useState<Tab>("overview");

  const cf = detail.cashflow;
  const findings =
    detail.detection.subscriptions.length +
    detail.detection.duplicates.length +
    detail.detection.unusual.length;

  const tabs: Array<{ id: Tab; label: string; count?: number; warn?: boolean }> = [
    { id: "overview", label: "Overview" },
    { id: "cashflow", label: "Cash flow" },
    { id: "transactions", label: "Transactions", count: detail.transactions.length },
    { id: "findings", label: "Findings", count: findings, warn: findings > 0 },
    { id: "tax", label: "Tax" },
  ];

  const summarySentence = (() => {
    const n = cf.months.length;
    const parts: string[] = [];
    if (n > 0) {
      parts.push(
        `Across ${n} month${n === 1 ? "" : "s"} of statements, ${fmtMoney(
          cf.total_inflow,
        )} came in and ${fmtMoney(cf.total_outflow)} went out — net ${fmtMoney(
          cf.total_net,
        )} (${fmtMoney(cf.avg_monthly_net)}/mo on average).`,
      );
    } else {
      parts.push("No cash-flow summary was computed for this import.");
    }
    parts.push(
      `${findings} finding${findings === 1 ? "" : "s"} flagged across ${detail.transactions.length} transaction${detail.transactions.length === 1 ? "" : "s"}${detail.detection.duplicates.length > 0 ? `, including ${detail.detection.duplicates.length} possible double-charge${detail.detection.duplicates.length === 1 ? "" : "s"}` : ""}.`,
    );
    return parts.join(" ");
  })();

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="border-b border-line">
        <div className="flex gap-6 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative whitespace-nowrap pb-3 text-sm transition-colors ${
                tab === t.id ? "text-fg" : "text-faint hover:text-dim"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {t.label}
                {typeof t.count === "number" && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                      t.warn ? "bg-warn/10 text-warn" : "bg-white/[0.06] text-dim"
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </span>
              {tab === t.id && (
                <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-brand" />
              )}
            </button>
          ))}
        </div>
      </div>

      {tab === "overview" && (
        <div className="space-y-6">
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile
              label="Money in"
              value={fmtMoney(cf.total_inflow)}
              color="text-ok"
              caption="deposits & credits"
            />
            <KpiTile
              label="Money out"
              value={fmtMoney(cf.total_outflow)}
              color="text-fg"
              caption="spend & fees"
            />
            <KpiTile
              label="Net"
              value={fmtMoney(cf.total_net)}
              color={netColor(cf.total_net)}
              caption="in − out"
            />
            <KpiTile
              label="Avg monthly net"
              value={fmtMoney(cf.avg_monthly_net)}
              color={netColor(cf.avg_monthly_net)}
              caption="run rate"
            />
          </section>

          <section className="glass rounded-2xl p-5 sm:p-6">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
              Cash flow
            </p>
            <div className="mt-4">
              <CashFlowChart months={cf.months} forecast={cf.forecast} />
            </div>
          </section>

          <p className="text-sm leading-relaxed text-dim">{summarySentence}</p>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/finance/${detail.job_id}/report`}
              className="inline-flex items-center gap-2 rounded-full border border-line-2 bg-white/[0.03] px-4 py-1.5 font-mono text-xs text-fg transition-colors hover:bg-white/[0.07]"
            >
              <span aria-hidden className="text-dim">⎙</span>
              Report
            </Link>
            <ExportPill jobId={detail.job_id} file="transactions" label="transactions.csv" />
            <ExportPill jobId={detail.job_id} file="deductions" label="deductions.csv" />
            <ExportPill jobId={detail.job_id} file="summary" label="summary.json" />
          </div>

          <CopilotPanel jobId={detail.job_id} />
        </div>
      )}

      {tab === "cashflow" && (
        <div className="space-y-6">
          <section className="glass rounded-2xl p-5 sm:p-6">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
              In vs out, monthly
            </p>
            <div className="mt-4">
              <CashFlowChart months={cf.months} forecast={cf.forecast} large />
            </div>
          </section>

          <section className="glass overflow-hidden rounded-2xl">
            <div className="grid grid-cols-[1fr_6.5rem_6.5rem_6.5rem_3.5rem] gap-x-3 border-b border-line px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
              <span className="font-medium">Month</span>
              <span className="text-right font-medium">In</span>
              <span className="text-right font-medium">Out</span>
              <span className="text-right font-medium">Net</span>
              <span className="text-right font-medium">Txns</span>
            </div>
            {cf.months.length === 0 ? (
              <p className="px-4 py-6 text-sm text-dim">No monthly data yet.</p>
            ) : (
              cf.months.map((m) => (
                <div
                  key={m.month}
                  className="grid grid-cols-[1fr_6.5rem_6.5rem_6.5rem_3.5rem] items-baseline gap-x-3 border-b border-white/[0.04] px-4 py-3 font-mono text-xs last:border-b-0"
                >
                  <span className="text-fg">{m.month}</span>
                  <span className="text-right tabular-nums text-ok">{fmtMoney(m.inflow)}</span>
                  <span className="text-right tabular-nums text-dim">{fmtMoney(m.outflow)}</span>
                  <span className={`text-right font-semibold tabular-nums ${netColor(m.net)}`}>
                    {fmtMoney(m.net)}
                  </span>
                  <span className="text-right tabular-nums text-faint">{m.txn_count}</span>
                </div>
              ))
            )}
          </section>

          {cf.forecast.length > 0 && (
            <section className="glass overflow-hidden rounded-2xl">
              <div className="border-b border-line px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
                Forecast
              </div>
              {cf.forecast.map((f) => (
                <div
                  key={f.month}
                  className="grid grid-cols-[1fr_6.5rem_6.5rem_6.5rem] items-baseline gap-x-3 border-b border-dashed border-white/[0.1] px-4 py-3 font-mono text-xs last:border-b-0"
                >
                  <span className="text-soft-brand">{f.month}</span>
                  <span className="text-right tabular-nums text-ok/80">
                    {fmtMoney(f.projected_inflow)}
                  </span>
                  <span className="text-right tabular-nums text-dim">
                    {fmtMoney(f.projected_outflow)}
                  </span>
                  <span className={`text-right font-semibold tabular-nums ${netColor(f.projected_net)}`}>
                    {fmtMoney(f.projected_net)}
                  </span>
                </div>
              ))}
            </section>
          )}

          {cf.method && (
            <p className="font-mono text-[11px] leading-relaxed text-faint">
              Method: {cf.method}
            </p>
          )}
        </div>
      )}

      {tab === "transactions" && <FinanceTxnTable transactions={detail.transactions} />}

      {tab === "findings" && (
        <div className="space-y-6">
          <SubscriptionFindingsCard items={detail.detection.subscriptions} />
          <DuplicateFindingsCard items={detail.detection.duplicates} />
          <UnusualFindingsCard items={detail.detection.unusual} />
        </div>
      )}

      {tab === "tax" && (
        <TaxCard plan={detail.tax_plan ?? null} taxYear={detail.job.tax_year} />
      )}
    </div>
  );
}
