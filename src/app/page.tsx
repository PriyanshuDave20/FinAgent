import { getMemory } from "@/lib/memory";
import { UploadForm } from "@/components/upload-form";
import { JobList, type JobListItem } from "@/components/job-list";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const workflows = await getMemory().listWorkflows();
  const jobs: JobListItem[] = workflows.map((w) => ({
    job_id: w.job_id,
    name: w.name,
    status: w.status,
    created_at: w.created_at,
    match_rate:
      typeof w.context["match_rate"] === "number"
        ? (w.context["match_rate"] as number)
        : 0.0,
  }));

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-xl font-semibold tracking-tight">
          Bank statement reconciliation
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload bank statement PDFs; the agent extracts transactions, matches
          them against ERP entries with a bounded revision loop, and produces an
          auditable report with exceptions for human review.
        </p>
      </section>

      <UploadForm />

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Jobs</h2>
        <JobList initialJobs={jobs} />
      </section>
    </div>
  );
}
