"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StatusBadge } from "./status-badge";

export interface JobListItem {
  job_id: string;
  name: string;
  status: string;
  created_at: string;
  match_rate: number;
  exceptions_count?: number;
  unreconciled_usd?: number;
  period?: { start: string; end: string } | null;
}

function relativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function JobList({ initialJobs }: { initialJobs: JobListItem[] }) {
  const [jobs, setJobs] = useState(initialJobs);

  const hasActive = jobs.some(
    (j) => j.status === "running" || j.status === "pending",
  );

  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/reconciliation/jobs");
        if (res.ok) setJobs((await res.json()) as JobListItem[]);
      } catch {
        // keep polling; transient network errors are fine
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [hasActive]);

  if (jobs.length === 0) {
    return (
      <div className="glass rounded-2xl p-8 text-center text-sm text-dim">
        No jobs yet — upload a bank statement to get started.
      </div>
    );
  }

  return (
    <div className="glass overflow-hidden rounded-2xl">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
            <th className="px-4 py-3 text-left font-medium">Job</th>
            <th className="px-4 py-3 text-left font-medium">Status</th>
            <th className="hidden px-4 py-3 text-right font-medium sm:table-cell">
              Match rate
            </th>
            <th className="hidden px-4 py-3 text-right font-medium md:table-cell">
              Open exceptions
            </th>
            <th className="px-4 py-3 text-right font-medium">Created</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => {
            const settled =
              job.status === "completed" || job.status === "needs_review";
            const openExc = job.exceptions_count ?? 0;
            return (
              <tr
                key={job.job_id}
                className="row-in border-b border-white/[0.04] transition-colors last:border-b-0 hover:bg-white/[0.03]"
              >
                <td className="max-w-[16rem] px-4 py-3.5">
                  <Link
                    href={`/jobs/${job.job_id}`}
                    className="block truncate font-medium text-fg transition-colors hover:text-soft-brand"
                  >
                    {job.name}
                  </Link>
                  {job.period && (
                    <span className="mt-0.5 block font-mono text-[11px] text-faint">
                      {job.period.start} → {job.period.end}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3.5">
                  <StatusBadge status={job.status} />
                </td>
                <td className="hidden px-4 py-3.5 text-right font-mono tabular-nums sm:table-cell">
                  {settled ? (
                    <span className={job.match_rate >= 0.9 ? "text-ok" : "text-warn"}>
                      {(job.match_rate * 100).toFixed(1)}%
                    </span>
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </td>
                <td className="hidden px-4 py-3.5 text-right font-mono tabular-nums md:table-cell">
                  {openExc > 0 ? (
                    <span className="text-warn">{openExc}</span>
                  ) : (
                    <span className="text-faint">0</span>
                  )}
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-xs text-faint">
                  {relativeTime(job.created_at)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
