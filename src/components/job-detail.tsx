"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { JobStatusPayload } from "@/lib/status";
import type { ExceptionItem, ReconciliationReport } from "@/lib/models/reconciliation";
import { StatusBadge } from "./status-badge";
import { MatchRateGauge } from "./match-rate-gauge";
import { ExceptionList } from "./exception-list";
import { WorkflowTimeline } from "./workflow-timeline";

/**
 * Job detail view. Starts with server-rendered data and polls the status API
 * while the job is still running.
 */
export function JobDetail({ initial }: { initial: JobStatusPayload }) {
  const [status, setStatus] = useState(initial);

  const active = status.status === "running" || status.status === "pending";

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/reconciliation/jobs/${status.job_id}`);
        if (res.ok) setStatus((await res.json()) as JobStatusPayload);
      } catch {
        // keep polling; transient network errors are fine
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [active, status.job_id]);

  const report = status.report as ReconciliationReport | null;
  const exceptions = (report?.exceptions ?? []) as ExceptionItem[];
  const summary = (report?.summary ?? {}) as Record<string, unknown>;

  return (
    <div className="min-h-screen bg-white font-display text-[#1d1d1f]">
      <header className="border-b border-[#f0f0f0]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-mono text-sm font-semibold tracking-[0.2em] text-[#1d1d1f]">
            ORACL<span className="text-[#0066cc]">_</span>
          </Link>
          <div className="flex items-center gap-6 font-mono text-xs tracking-widest text-[#6e6e73]">
            <Link href="/dashboard" className="transition-colors hover:text-[#1d1d1f]">
              ← ALL JOBS
            </Link>
            <span className="font-semibold text-[#0066cc]">DASHBOARD</span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between">
          <h1 className="font-mono text-lg font-semibold tracking-tight text-[#1d1d1f]">
            JOB {status.job_id.slice(0, 8)}
          </h1>
          <StatusBadge status={status.status} />
        </div>

        {status.error && (
          <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {status.error}
          </p>
        )}
        {status.review_reason && !status.error && (
          <p className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
            {status.review_reason}
          </p>
        )}

        {active && (
          <p className="font-mono text-xs tracking-wider text-[#86868b]">
            RUNNING… (POLLING EVERY 3S)
          </p>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-4 rounded-2xl border border-[#e0e0e0] bg-white p-6">
            <h2 className="text-base font-semibold text-[#1d1d1f]">Summary</h2>
            <MatchRateGauge rate={status.match_rate} />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {Object.entries(summary).map(([key, value]) => (
                <div key={key}>
                  <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#86868b]">
                    {key.replace(/_/g, " ")}
                  </dt>
                  <dd className="font-semibold text-[#1d1d1f]">{String(value)}</dd>
                </div>
              ))}
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#86868b]">
                  exceptions
                </dt>
                <dd className="font-semibold text-[#1d1d1f]">
                  {status.exceptions_count}
                </dd>
              </div>
            </dl>
          </section>

          <section className="space-y-4 rounded-2xl border border-[#e0e0e0] bg-white p-6">
            <h2 className="text-base font-semibold text-[#1d1d1f]">Workflow steps</h2>
            <WorkflowTimeline steps={status.workflow_steps} />
          </section>

          <section className="space-y-4 rounded-2xl border border-[#e0e0e0] bg-white p-6">
            <h2 className="text-base font-semibold text-[#1d1d1f]">
              Exceptions ({exceptions.length})
            </h2>
            <ExceptionList exceptions={exceptions} />
          </section>

          <section className="space-y-4 rounded-2xl border border-[#e0e0e0] bg-white p-6">
            <h2 className="text-base font-semibold text-[#1d1d1f]">Recommendations</h2>
            {status.recommendations.length === 0 ? (
              <p className="text-sm text-[#6e6e73]">No recommendations yet.</p>
            ) : (
              <ul className="space-y-2">
                {status.recommendations.map((rec) => (
                  <li
                    key={rec.exception_id}
                    className="rounded-xl border border-[#f0f0f0] bg-[#fafafa] p-3 text-sm"
                  >
                    <p className="font-semibold text-[#1d1d1f]">{rec.action}</p>
                    <p className="mt-1 font-mono text-xs text-[#86868b]">
                      priority: {rec.priority} · severity: {rec.severity} · amount:{" "}
                      {rec.amount}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
