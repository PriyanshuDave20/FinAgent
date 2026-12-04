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
    <div className="min-h-screen bg-[#0a0c0a] font-display text-zinc-200">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-mono text-sm tracking-[0.2em] text-zinc-50">
            ORACL<span className="text-emerald-400">_</span>
          </Link>
          <div className="flex items-center gap-6 font-mono text-xs tracking-widest text-zinc-400">
            <Link href="/about" className="transition-colors hover:text-zinc-50">
              ABOUT
            </Link>
            <span className="text-emerald-400">DASHBOARD</span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="space-y-8">
          <section>
            <h1 className="text-xl font-medium tracking-tight text-zinc-50">
              Bank statement reconciliation
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Upload bank statement PDFs; the agent extracts transactions, matches
              them against ERP entries with a bounded revision loop, and produces an
              auditable report with exceptions for human review.
            </p>
          </section>

          <UploadForm />

          <section className="space-y-3">
            <h2 className="font-mono text-xs tracking-[0.2em] text-zinc-500">
              JOBS
            </h2>
            <JobList initialJobs={jobs} />
          </section>
        </div>
      </main>
    </div>
  );
}
