"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FinanceJobListItem } from "@/lib/models/finance";
import { StatusBadge } from "./status-badge";
import { fmtCompactUsd, fmtMoney, relativeTime } from "./finance/format";

/**
 * Glass table of finance imports. Polls GET /api/finance/jobs every 3s while
 * any job is pending/running (same pattern as job-list.tsx).
 */
export function FinanceJobList({ initialJobs }: { initialJobs: FinanceJobListItem[] }) {
  const router = useRouter();
  const [jobs, setJobs] = useState(initialJobs);

  const hasActive = jobs.some(
    (j) => j.status === "running" || j.status === "pending",
  );

  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/finance/jobs");
        if (res.ok) setJobs((await res.json()) as FinanceJobListItem[]);
      } catch {
        // keep polling; transient network errors are fine
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [hasActive]);

  if (jobs.length === 0) {
    return (
      <div className="glass rounded-2xl p-8 text-center text-sm text-dim">
        No imports yet — upload a bank or credit card statement to get started.
      </div>
    );
  }

  return (
    <div className="glass overflow-x-auto rounded-2xl">
      <table className="w-full min-w-[46rem] text-sm">
        <thead>
          <tr className="border-b border-line font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
            <th className="px-4 py-3 text-left font-medium">Import</th>
            <th className="px-4 py-3 text-left font-medium">Kind</th>
            <th className="hidden px-4 py-3 text-right font-medium md:table-cell">
              Tax year
            </th>
            <th className="px-4 py-3 text-left font-medium">Status</th>
            <th className="hidden px-4 py-3 text-right font-medium sm:table-cell">
              Txns
            </th>
            <th className="hidden px-4 py-3 text-right font-medium md:table-cell">
              Deductible
            </th>
            <th className="hidden px-4 py-3 text-right font-medium md:table-cell">
              Net/mo
            </th>
            <th className="hidden px-4 py-3 text-right font-medium sm:table-cell">
              Findings
            </th>
            <th className="px-4 py-3 text-right font-medium">Created</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr
              key={job.job_id}
              onClick={() => router.push(`/finance/${job.job_id}`)}
              className="row-in cursor-pointer border-b border-white/[0.04] transition-colors last:border-b-0 hover:bg-white/[0.03]"
            >
              <td className="max-w-[16rem] px-4 py-3.5">
                <Link
                  href={`/finance/${job.job_id}`}
                  className="block truncate font-medium text-fg transition-colors hover:text-soft-brand"
                >
                  {job.name}
                </Link>
              </td>
              <td className="px-4 py-3.5">
                <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-dim">
                  {job.statement_kind === "bank" ? "BANK" : "CC"}
                </span>
              </td>
              <td className="hidden px-4 py-3.5 text-right font-mono text-xs tabular-nums text-dim md:table-cell">
                {job.tax_year}
              </td>
              <td className="px-4 py-3.5">
                <StatusBadge status={job.status} />
              </td>
              <td className="hidden px-4 py-3.5 text-right font-mono text-xs tabular-nums text-dim sm:table-cell">
                {job.status === "completed" || job.status === "needs_review" ? (
                  job.txn_count
                ) : (
                  <span className="text-faint">—</span>
                )}
              </td>
              <td className="hidden px-4 py-3.5 text-right font-mono text-xs tabular-nums text-dim md:table-cell">
                {job.deductible_total > 0 ? (
                  fmtMoney(job.deductible_total)
                ) : (
                  <span className="text-faint">—</span>
                )}
              </td>
              <td
                className={`hidden px-4 py-3.5 text-right font-mono text-xs tabular-nums md:table-cell ${
                  job.net_monthly > 0
                    ? "text-ok"
                    : job.net_monthly < 0
                      ? "text-bad"
                      : "text-faint"
                }`}
              >
                {job.net_monthly !== 0 ? fmtCompactUsd(job.net_monthly) : "—"}
              </td>
              <td
                className={`hidden px-4 py-3.5 text-right font-mono text-xs tabular-nums sm:table-cell ${
                  job.findings_count > 0 ? "text-warn" : "text-faint"
                }`}
              >
                {job.findings_count}
              </td>
              <td className="px-4 py-3.5 text-right font-mono text-xs text-faint">
                {relativeTime(job.created_at)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
