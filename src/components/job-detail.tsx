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
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/dashboard" className="text-sm text-slate-500 hover:underline">
            ← All jobs
          </Link>
          <h1 className="mt-1 text-xl font-semibold tracking-tight">
            Job {status.job_id.slice(0, 8)}
          </h1>
        </div>
        <StatusBadge status={status.status} />
      </div>

      {status.error && (
        <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
          {status.error}
        </p>
      )}
      {status.review_reason && !status.error && (
        <p className="rounded-md bg-purple-50 px-4 py-3 text-sm text-purple-700">
          {status.review_reason}
        </p>
      )}

      {active && (
        <p className="text-sm text-slate-500">Running… (polling every 3s)</p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold">Summary</h2>
          <MatchRateGauge rate={status.match_rate} />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {Object.entries(summary).map(([key, value]) => (
              <div key={key}>
                <dt className="text-xs uppercase tracking-wide text-slate-500">
                  {key.replace(/_/g, " ")}
                </dt>
                <dd className="font-medium text-slate-800">{String(value)}</dd>
              </div>
            ))}
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">
                exceptions
              </dt>
              <dd className="font-medium text-slate-800">
                {status.exceptions_count}
              </dd>
            </div>
          </dl>
        </section>

        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold">Workflow steps</h2>
          <WorkflowTimeline steps={status.workflow_steps} />
        </section>

        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold">
            Exceptions ({exceptions.length})
          </h2>
          <ExceptionList exceptions={exceptions} />
        </section>

        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold">Recommendations</h2>
          {status.recommendations.length === 0 ? (
            <p className="text-sm text-slate-500">No recommendations yet.</p>
          ) : (
            <ul className="space-y-2">
              {status.recommendations.map((rec) => (
                <li
                  key={rec.exception_id}
                  className="rounded-md border border-slate-200 p-3 text-sm"
                >
                  <p className="font-medium text-slate-800">{rec.action}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    priority: {rec.priority} · severity: {rec.severity} · amount:{" "}
                    {rec.amount}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
