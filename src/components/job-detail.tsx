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
    <div className="min-h-screen bg-[#0a0c0a] font-display text-zinc-200">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-mono text-sm tracking-[0.2em] text-zinc-50">
            ORACL<span className="text-emerald-400">_</span>
          </Link>
          <div className="flex items-center gap-6 font-mono text-xs tracking-widest text-zinc-400">
            <Link href="/dashboard" className="transition-colors hover:text-zinc-50">
              ← ALL JOBS
            </Link>
            <span className="text-emerald-400">DASHBOARD</span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between">
          <h1 className="font-mono text-lg tracking-tight text-zinc-50">
            JOB {status.job_id.slice(0, 8)}
          </h1>
          <StatusBadge status={status.status} />
        </div>

        {status.error && (
          <p className="rounded-md border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">
            {status.error}
          </p>
        )}
        {status.review_reason && !status.error && (
          <p className="rounded-md border border-purple-400/30 bg-purple-400/10 px-4 py-3 text-sm text-purple-300">
            {status.review_reason}
          </p>
        )}

        {active && (
          <p className="font-mono text-xs tracking-wider text-zinc-500">
            RUNNING… (POLLING EVERY 3s)
          </p>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-4 rounded-lg border border-white/10 bg-[#0d100d] p-6">
            <h2 className="text-base font-medium text-zinc-50">Summary</h2>
            <MatchRateGauge rate={status.match_rate} />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {Object.entries(summary).map(([key, value]) => (
                <div key={key}>
                  <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
                    {key.replace(/_/g, " ")}
                  </dt>
                  <dd className="font-medium text-zinc-100">{String(value)}</dd>
                </div>
              ))}
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
                  exceptions
                </dt>
                <dd className="font-medium text-zinc-100">
                  {status.exceptions_count}
                </dd>
              </div>
            </dl>
          </section>

          <section className="space-y-4 rounded-lg border border-white/10 bg-[#0d100d] p-6">
            <h2 className="text-base font-medium text-zinc-50">Workflow steps</h2>
            <WorkflowTimeline steps={status.workflow_steps} />
          </section>

          <section className="space-y-4 rounded-lg border border-white/10 bg-[#0d100d] p-6">
            <h2 className="text-base font-medium text-zinc-50">
              Exceptions ({exceptions.length})
            </h2>
            <ExceptionList exceptions={exceptions} />
          </section>

          <section className="space-y-4 rounded-lg border border-white/10 bg-[#0d100d] p-6">
            <h2 className="text-base font-medium text-zinc-50">Recommendations</h2>
            {status.recommendations.length === 0 ? (
              <p className="text-sm text-zinc-500">No recommendations yet.</p>
            ) : (
              <ul className="space-y-2">
                {status.recommendations.map((rec) => (
                  <li
                    key={rec.exception_id}
                    className="rounded-md border border-white/10 bg-white/[0.02] p-3 text-sm"
                  >
                    <p className="font-medium text-zinc-100">{rec.action}</p>
                    <p className="mt-1 font-mono text-xs text-zinc-500">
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
