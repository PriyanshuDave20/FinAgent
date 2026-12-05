/**
 * /api/reconciliation/jobs
 *   POST — create a reconciliation job (multipart: PDF files + form fields)
 *   GET  — list jobs (newest first)
 *
 * Port of the endpoints in backend/app/main.py. The FastAPI BackgroundTasks
 * equivalent is `after()` from next/server (stable since 15.1; on Vercel it
 * keeps the same function invocation alive via waitUntil).
 */
import { after } from "next/server";
import type { NextRequest } from "next/server";
import { runReconciliation } from "@/lib/agent/runner";
import { getMemory } from "@/lib/memory";
import { uploadStatement } from "@/lib/storage";
import { ReconciliationJobSchema, type ReconciliationJob } from "@/lib/models/reconciliation";
import { WorkflowStateSchema } from "@/lib/models/workflow";
import { config } from "@/lib/config";
import { nowIso } from "@/lib/dates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Vercel Hobby cap; raise on Pro (up to 800) if statements are heavy
export const maxDuration = 300;

interface CreatedJobResponse {
  job_id: string;
  workflow_id: string;
  status: string;
  message: string;
}

export async function POST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ detail: "Invalid multipart form data" }, { status: 400 });
  }

  const files = form
    .getAll("files")
    .filter((f): f is File => f instanceof File && f.size > 0);

  if (files.length === 0) {
    return Response.json({ detail: "No PDF files provided" }, { status: 400 });
  }
  for (const file of files) {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      return Response.json({ detail: "Only PDF files supported" }, { status: 400 });
    }
  }

  const jobName = String(form.get("job_name") ?? "");
  const accountId = String(form.get("account_id") ?? "");
  const entity = form.get("entity") ? String(form.get("entity")) : null;
  const periodStart = String(form.get("period_start") ?? "");
  const periodEnd = String(form.get("period_end") ?? "");
  const erpSource = form.get("erp_source") ? String(form.get("erp_source")) : "netsuite";
  let erpConfig: Record<string, unknown> = {};
  if (form.get("erp_config")) {
    try {
      erpConfig = JSON.parse(String(form.get("erp_config")));
    } catch {
      return Response.json({ detail: "erp_config must be valid JSON" }, { status: 400 });
    }
  }
  const goal = form.get("goal")
    ? String(form.get("goal"))
    : config.defaultGoal;

  if (!jobName || !accountId || !periodStart || !periodEnd) {
    return Response.json(
      { detail: "job_name, account_id, period_start and period_end are required" },
      { status: 400 },
    );
  }

  const jobId = crypto.randomUUID();

  // Persist the statements (Vercel Blob in production, local fs in dev)
  const prepared = await Promise.all(files.map((f) => uploadStatement(jobId, f)));

  const job: ReconciliationJob = ReconciliationJobSchema.parse({
    id: jobId,
    name: jobName,
    account_id: accountId,
    entity,
    period_start: periodStart,
    period_end: periodEnd,
    erp_source: erpSource,
    bank_statement_ids: files.map((f) => f.name),
    status: "running",
    created_at: nowIso(),
  });

  // Save an initial snapshot so the dashboard can show the job immediately
  // while it runs (the Python version 404'd until the run finished).
  const memory = getMemory();
  await memory.saveWorkflow(
    WorkflowStateSchema.parse({
      job_id: jobId,
      name: `Reconciliation: ${jobId.slice(0, 8)}`,
      goal,
      status: "running",
      context: { job_id: jobId, goal },
    }),
  );

  const run = () =>
    runReconciliation({
      jobId,
      job,
      goal,
      files: prepared,
      erpConfig,
      periodStart,
      periodEnd,
    });

  if (config.inlineRun) {
    await run();
  } else {
    after(run);
  }

  const body: CreatedJobResponse = {
    job_id: jobId,
    workflow_id: jobId,
    status: "started",
    message: "Reconciliation job started. Check status with GET /api/reconciliation/jobs/{job_id}",
  };
  return Response.json(body);
}

export async function GET() {
  const memory = getMemory();
  const workflows = await memory.listWorkflows();
  return Response.json(
    workflows.map((w) => {
      const job = w.context["job"] as
        | { name?: unknown; period_start?: unknown; period_end?: unknown }
        | undefined;
      const exceptions = Array.isArray(w.context["exceptions"])
        ? (w.context["exceptions"] as Array<{ amount?: unknown; status?: unknown }>)
        : [];
      const open = exceptions.filter((e) => (e.status ?? "open") === "open");
      const unreconciledUsd = open.reduce(
        (sum, e) => sum + Math.abs(Number(e.amount ?? 0) || 0),
        0,
      );

      return {
        job_id: w.job_id,
        name:
          typeof job?.name === "string" ? job.name : w.name,
        period:
          typeof job?.period_start === "string" && typeof job?.period_end === "string"
            ? { start: job.period_start, end: job.period_end }
            : null,
        status: w.status,
        created_at: w.created_at,
        match_rate:
          typeof w.context["match_rate"] === "number"
            ? (w.context["match_rate"] as number)
            : 0.0,
        exceptions_count: exceptions.length,
        unreconciled_usd: unreconciledUsd,
      };
    }),
  );
}
