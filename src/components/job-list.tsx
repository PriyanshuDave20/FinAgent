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
      <p className="rounded-lg border border-dashed border-white/15 bg-white/[0.02] p-8 text-center text-sm text-zinc-500">
        No jobs yet — upload a bank statement to get started.
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-white/10 bg-[#0d100d]">
      <table className="w-full text-sm">
        <thead className="bg-white/[0.03] text-left font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-500">
          <tr>
            <th className="px-4 py-3 font-medium">Job</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Match rate</th>
            <th className="px-4 py-3 font-medium">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {jobs.map((job) => (
            <tr key={job.job_id} className="transition-colors hover:bg-white/[0.03]">
              <td className="px-4 py-3">
                <Link
                  href={`/jobs/${job.job_id}`}
                  className="font-medium text-zinc-100 hover:text-emerald-300"
                >
                  {job.name}
                </Link>
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={job.status} />
              </td>
              <td className="px-4 py-3 font-mono tabular-nums text-zinc-300">
                {job.status === "completed" || job.status === "needs_review"
                  ? `${(job.match_rate * 100).toFixed(1)}%`
                  : "—"}
              </td>
              <td className="px-4 py-3 font-mono text-xs text-zinc-500">
                {new Date(job.created_at).toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
