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
      <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
        No jobs yet — upload a bank statement to get started.
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3 font-medium">Job</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Match rate</th>
            <th className="px-4 py-3 font-medium">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {jobs.map((job) => (
            <tr key={job.job_id} className="hover:bg-slate-50">
              <td className="px-4 py-3">
                <Link
                  href={`/jobs/${job.job_id}`}
                  className="font-medium text-slate-900 hover:underline"
                >
                  {job.name}
                </Link>
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={job.status} />
              </td>
              <td className="px-4 py-3 tabular-nums">
                {job.status === "completed" || job.status === "needs_review"
                  ? `${(job.match_rate * 100).toFixed(1)}%`
                  : "—"}
              </td>
              <td className="px-4 py-3 text-slate-500">
                {new Date(job.created_at).toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
