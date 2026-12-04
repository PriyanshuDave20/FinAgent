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
      <p className="rounded-2xl border border-dashed border-[#d2d2d7] bg-[#fafafa] p-8 text-center text-sm text-[#86868b]">
        No jobs yet — upload a bank statement to get started.
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#e0e0e0] bg-white">
      <table className="w-full text-sm">
        <thead className="bg-[#fafafa] text-left font-mono text-[11px] uppercase tracking-[0.15em] text-[#86868b]">
          <tr>
            <th className="px-4 py-3 font-semibold">Job</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 font-semibold">Match rate</th>
            <th className="px-4 py-3 font-semibold">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f0f0f0]">
          {jobs.map((job) => (
            <tr key={job.job_id} className="transition-colors hover:bg-[#fafafa]">
              <td className="px-4 py-3">
                <Link
                  href={`/jobs/${job.job_id}`}
                  className="font-semibold text-[#1d1d1f] transition-colors hover:text-[#0066cc]"
                >
                  {job.name}
                </Link>
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={job.status} />
              </td>
              <td className="px-4 py-3 font-mono tabular-nums text-[#1d1d1f]">
                {job.status === "completed" || job.status === "needs_review"
                  ? `${(job.match_rate * 100).toFixed(1)}%`
                  : "—"}
              </td>
              <td className="px-4 py-3 font-mono text-xs text-[#86868b]">
                {new Date(job.created_at).toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
