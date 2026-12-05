import Link from "next/link";
import { notFound } from "next/navigation";
import { getJobStatus } from "@/lib/status";
import type {
  ExceptionItem,
  ReconciliationReport,
  Recommendation,
} from "@/lib/models/reconciliation";
import { PrintButton } from "@/components/print-button";

export const dynamic = "force-dynamic";

const SEVERITY_ORDER = ["critical", "high", "medium", "low"] as const;

/**
 * Printable report — the one light page in the system (theme.md): white
 * background, dark text, clean document layout. Controls carry .no-print.
 */
export default async function ReportPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  const status = await getJobStatus(jobId);
  if (!status) notFound();

  const report = status.report as ReconciliationReport | null;
  const exceptions = (report?.exceptions ?? []) as ExceptionItem[];
  const recommendations = (status.recommendations ?? []) as Recommendation[];
  const summary = (report?.summary ?? {}) as Record<string, unknown>;

  return (
    <div className="min-h-screen bg-white font-display text-[#1d1d1f]">
      <div className="mx-auto max-w-3xl px-6 py-12 sm:py-16">
        {/* Controls (hidden when printing) */}
        <div className="no-print mb-10 flex items-center justify-between">
          <Link
            href={`/jobs/${jobId}`}
            className="text-sm text-[#6e6e73] transition-colors hover:text-[#1d1d1f]"
          >
            ← Back to workspace
          </Link>
          <PrintButton />
        </div>

        {/* Title block */}
        <header className="border-b-2 border-[#1d1d1f] pb-6">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.25em] text-[#0066cc]">
            Oracl — Reconciliation Report
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            {status.job_id.slice(0, 8)}
          </h1>
          <p className="mt-2 font-mono text-xs text-[#86868b]">
            {typeof summary.period === "string" ? summary.period : "—"}
            {typeof summary.account === "string" ? ` · ${summary.account}` : ""}
            {" · "}
            {new Date().toISOString().slice(0, 10)}
          </p>
          <p className="mt-4 text-sm">
            Status: <span className="font-semibold">{status.status.replace("_", " ")}</span>
            {" · "}Match rate:{" "}
            <span className="font-semibold tabular-nums">
              {(status.match_rate * 100).toFixed(1)}%
            </span>
            {" · "}Exceptions:{" "}
            <span className="font-semibold tabular-nums">{status.exceptions_count}</span>
          </p>
          {status.review_reason && (
            <p className="mt-3 rounded-lg bg-[#fffbeb] px-3 py-2 text-sm text-[#92400e] ring-1 ring-inset ring-[#fde68a]">
              <span className="font-semibold">Agent handed off to you: </span>
              {status.review_reason}
            </p>
          )}
        </header>

        {/* Summary */}
        {Object.keys(summary).length > 0 && (
          <section className="mt-10">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
              Summary
            </h2>
            <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
              {Object.entries(summary).map(([key, value]) => (
                <div key={key} className="border-t border-[#f0f0f0] pt-3">
                  <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#86868b]">
                    {key.replace(/_/g, " ")}
                  </dt>
                  <dd className="mt-1 font-medium tabular-nums">{String(value)}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {/* Exceptions */}
        <section className="mt-10">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Exceptions ({exceptions.length})
          </h2>
          {exceptions.length === 0 ? (
            <p className="mt-4 text-sm text-[#6e6e73]">
              No exceptions — everything matched.
            </p>
          ) : (
            <div className="mt-4 space-y-6">
              {SEVERITY_ORDER.map((severity) => {
                const group = exceptions.filter((e) => e.severity === severity);
                if (group.length === 0) return null;
                return (
                  <div key={severity}>
                    <h3 className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
                      {severity} ({group.length})
                    </h3>
                    <ul className="mt-2 space-y-2">
                      {group.map((exc) => (
                        <li
                          key={exc.id}
                          className="rounded-lg border border-[#e0e0e0] p-3 text-sm"
                        >
                          <p className="font-medium">{exc.reason}</p>
                          {exc.bank_txn && (
                            <p className="mt-1 font-mono text-xs text-[#6e6e73]">
                              Bank: {exc.bank_txn.description} —{" "}
                              {exc.bank_txn.amount.toFixed(2)} {exc.bank_txn.currency} on{" "}
                              {exc.bank_txn.date}
                            </p>
                          )}
                          {exc.erp_entries.length > 0 && (
                            <p className="mt-1 font-mono text-xs text-[#6e6e73]">
                              ERP: {exc.erp_entries[0].description} —{" "}
                              {exc.erp_entries[0].amount.toFixed(2)} on{" "}
                              {exc.erp_entries[0].date}
                            </p>
                          )}
                          <p className="mt-1 font-mono text-[10px] uppercase tracking-wide text-[#a1a1a6]">
                            status: {exc.status}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recommendations */}
        {recommendations.length > 0 && (
          <section className="mt-10">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
              Recommendations
            </h2>
            <ol className="mt-4 space-y-2 text-sm">
              {recommendations.map((rec) => (
                <li
                  key={rec.exception_id}
                  className="flex items-baseline gap-3 border-t border-[#f0f0f0] py-2.5"
                >
                  <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#0066cc]">
                    {rec.priority}
                  </span>
                  <span className="flex-1">{rec.action}</span>
                  <span className="font-mono text-xs tabular-nums text-[#86868b]">
                    {rec.amount}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Audit trail */}
        <section className="mt-10">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#86868b]">
            Audit trail
          </h2>
          <ol className="mt-4 space-y-2 text-sm">
            {status.workflow_steps.map((step) => (
              <li
                key={step.name}
                className="flex items-baseline gap-3 border-t border-[#f0f0f0] py-2"
              >
                <span className="font-mono text-xs">{step.name}</span>
                <span className="ml-auto font-mono text-xs uppercase tracking-wide text-[#86868b]">
                  {step.status}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <footer className="mt-12 border-t border-[#e0e0e0] pt-4 font-mono text-[10px] uppercase tracking-[0.2em] text-[#a1a1a6]">
          Generated deterministically by Oracl · No LLM involved
        </footer>
      </div>
    </div>
  );
}
