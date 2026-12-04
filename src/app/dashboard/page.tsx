import Link from "next/link";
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
    <div className="min-h-screen bg-white font-display text-[#1d1d1f]">
      <header className="border-b border-[#f0f0f0]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-mono text-sm font-semibold tracking-[0.2em] text-[#1d1d1f]">
            ORACL<span className="text-[#0066cc]">_</span>
          </Link>
          <div className="flex items-center gap-6 font-mono text-xs tracking-widest text-[#6e6e73]">
            <Link href="/about" className="transition-colors hover:text-[#1d1d1f]">
              ABOUT
            </Link>
            <span className="font-semibold text-[#0066cc]">DASHBOARD</span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="space-y-8">
          <section>
            <h1 className="text-xl font-bold tracking-tight text-[#1d1d1f]">
              Bank statement reconciliation
            </h1>
            <p className="mt-1 text-sm font-normal text-[#6e6e73]">
              Upload bank statement PDFs; the agent extracts transactions, matches
              them against ERP entries with a bounded revision loop, and produces an
              auditable report with exceptions for human review.
            </p>
          </section>

          <UploadForm />

          <section className="space-y-3">
            <h2 className="font-mono text-xs font-semibold tracking-[0.2em] text-[#86868b]">
              JOBS
            </h2>
            <JobList initialJobs={jobs} />
          </section>
        </div>
      </main>
    </div>
  );
}
