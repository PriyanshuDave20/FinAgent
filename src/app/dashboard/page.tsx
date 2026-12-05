import Link from "next/link";
import { getMemory } from "@/lib/memory";
import { AppShell } from "@/components/app-shell";
import { UploadForm } from "@/components/upload-form";
import { JobList, type JobListItem } from "@/components/job-list";

export const dynamic = "force-dynamic";

/** $91.8K-style compact money formatting for KPI tiles. */
function formatCompactUsd(n: number): string {
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
}

export default async function DashboardPage() {
  const workflows = await getMemory().listWorkflows();
  const jobs: JobListItem[] = workflows.map((w) => {
    const job = w.context["job"] as { name?: unknown } | undefined;
    const exceptions = Array.isArray(w.context["exceptions"])
      ? (w.context["exceptions"] as Array<{ amount?: unknown; status?: unknown }>)
      : [];
    const open = exceptions.filter((e) => (e.status ?? "open") === "open");
    return {
      job_id: w.job_id,
      name: typeof job?.name === "string" ? job.name : w.name,
      status: w.status,
      created_at: w.created_at,
      match_rate:
        typeof w.context["match_rate"] === "number"
          ? (w.context["match_rate"] as number)
          : 0.0,
      exceptions_count: exceptions.length,
      unreconciled_usd: open.reduce(
        (sum, e) => sum + Math.abs(Number(e.amount ?? 0) || 0),
        0,
      ),
    };
  });

  const settled = jobs.filter((j) => j.status === "completed" || j.status === "needs_review");
  const avgMatchRate =
    settled.length > 0
      ? settled.reduce((s, j) => s + j.match_rate, 0) / settled.length
      : null;
  const openExceptions = jobs.reduce((s, j) => s + (j.exceptions_count ?? 0), 0);
  const unreconciledUsd = jobs.reduce((s, j) => s + (j.unreconciled_usd ?? 0), 0);

  const kpis: Array<{ label: string; value: string; color: string; caption: string }> = [
    {
      label: "Avg match rate",
      value: avgMatchRate === null ? "—" : `${(avgMatchRate * 100).toFixed(1)}%`,
      color:
        avgMatchRate === null ? "text-fg" : avgMatchRate >= 0.9 ? "text-ok" : "text-warn",
      caption: `${settled.length} job${settled.length === 1 ? "" : "s"} settled`,
    },
    {
      label: "Open exceptions",
      value: String(openExceptions),
      color: openExceptions > 0 ? "text-warn" : "text-fg",
      caption: "waiting for review",
    },
    {
      label: "Unreconciled $",
      value: formatCompactUsd(unreconciledUsd),
      color: unreconciledUsd > 0 ? "text-bad" : "text-fg",
      caption: "across all periods",
    },
    {
      label: "Jobs run",
      value: String(jobs.length),
      color: "text-fg",
      caption: "all time",
    },
  ];

  return (
    <AppShell>
      <div className="space-y-8">
        {/* Header */}
        <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-brand">
              Workspace
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-fg">
              Reconciliations
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-dim">
              Upload bank statement PDFs; the agent extracts transactions, matches
              them against ERP entries with a bounded revision loop, and produces an
              auditable report with exceptions for human review.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Link
              href="/finance"
              className="rounded-full border border-line-2 bg-white/[0.03] px-4 py-1.5 text-xs text-fg transition-colors hover:bg-white/[0.07]"
            >
              ✦ Finance copilot
            </Link>
            <p className="hidden font-mono text-[11px] text-faint lg:block">
              Press <kbd>⌘K</kbd> to jump anywhere
            </p>
          </div>
        </header>

        {/* KPI row */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.label} className="glass rounded-2xl p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
                {k.label}
              </p>
              <p
                className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${k.color}`}
              >
                {k.value}
              </p>
              <p className="mt-1 text-xs text-dim">{k.caption}</p>
            </div>
          ))}
        </section>

        <UploadForm />

        <section className="space-y-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-faint">
            History
          </p>
          <JobList initialJobs={jobs} />
        </section>
      </div>
    </AppShell>
  );
}
