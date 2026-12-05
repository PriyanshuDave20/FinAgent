/**
 * /api/finance/jobs
 *   POST — create a finance import job (multipart: statements + form fields)
 *   GET  — list finance jobs (newest first)
 *
 * Mirrors /api/reconciliation/jobs: `after()` from next/server keeps the same
 * function invocation alive after the response (Vercel waitUntil); when
 * config.inlineRun is "1" the runner is awaited inline for tests and
 * deterministic local runs.
 */
import { after } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { runFinanceWorkflow } from "@/lib/finance/runner";
import { getMemory } from "@/lib/memory";
import { safeBaseName, uploadStatement } from "@/lib/storage";
import { config } from "@/lib/config";
import { nowIso } from "@/lib/dates";
import {
  CONTEXT_KEYS,
  FinanceJobListItemSchema,
  FinanceJobSchema,
  FINANCE_JOB_STATUSES,
  STATEMENT_KINDS,
  type FinanceJobListItem,
} from "@/lib/models/finance";
import { WorkflowStateSchema } from "@/lib/models/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Vercel Hobby cap; raise on Pro (up to 800) if statements are heavy
export const maxDuration = 300;

/** Vercel Hobby per-request body cap (matches the reconciliation upload). */
const MAX_FILE_BYTES = 4.5 * 1024 * 1024;

const ALLOWED_EXTENSIONS = [".pdf", ".csv", ".ofx", ".qfx", ".qif"] as const;

interface CreatedJobResponse {
  job_id: string;
  workflow_id: string;
  status: string;
  message: string;
}

const FormFieldsSchema = z.object({
  job_name: z.string().trim().min(1, "job_name is required"),
  statement_kind: z
    .enum(STATEMENT_KINDS, 'statement_kind must be "bank" or "credit_card"')
    .default("bank"),
  tax_year: z.coerce
    .number()
    .int("tax_year must be an integer")
    .min(2000, "tax_year must be between 2000 and 2100")
    .max(2100, "tax_year must be between 2000 and 2100")
    .default(new Date().getFullYear()),
});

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
    return Response.json({ detail: "No statement files provided" }, { status: 400 });
  }
  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      return Response.json(
        { detail: "Only PDF, CSV, OFX, QFX or QIF files supported" },
        { status: 400 },
      );
    }
    if (file.size > MAX_FILE_BYTES) {
      return Response.json(
        { detail: `File too large: ${file.name} (limit 4.5 MB per file)` },
        { status: 413 },
      );
    }
  }

  const fieldsResult = FormFieldsSchema.safeParse({
    job_name: String(form.get("job_name") ?? ""),
    statement_kind:
      form.get("statement_kind") == null
        ? undefined
        : String(form.get("statement_kind")),
    tax_year:
      form.get("tax_year") == null ? undefined : String(form.get("tax_year")),
  });
  if (!fieldsResult.success) {
    return Response.json(
      { detail: fieldsResult.error.issues[0]?.message ?? "Invalid form fields" },
      { status: 400 },
    );
  }
  const { job_name: jobName, statement_kind: statementKind, tax_year: taxYear } =
    fieldsResult.data;

  // Optional entity, handled like the reconciliation route (empty → null).
  const rawEntity = form.get("entity");
  const entity =
    rawEntity && String(rawEntity).trim().length > 0
      ? String(rawEntity).trim()
      : null;

  const jobId = crypto.randomUUID();

  // Persist the statements (Vercel Blob in production, local fs in dev)
  const prepared = await Promise.all(files.map((f) => uploadStatement(jobId, f)));

  const job = FinanceJobSchema.parse({
    id: jobId,
    name: jobName,
    statement_kind: statementKind,
    entity,
    tax_year: taxYear,
    status: "pending",
    // One statement id per uploaded file; the runner stores the same ids on
    // each normalized transaction's statement_id.
    statement_ids: files.map((_, i) => `stmt_${i + 1}`),
    txn_count: 0,
    created_at: nowIso(),
  });

  // Save an initial snapshot so the dashboard can show the job immediately
  // while it runs (same as the reconciliation route).
  const memory = getMemory();
  await memory.saveWorkflow(
    WorkflowStateSchema.parse({
      job_id: jobId,
      name: jobName,
      goal: `Import, classify and analyze statements for tax year ${taxYear}`,
      status: "pending",
      context: { [CONTEXT_KEYS.job]: job },
    }),
  );

  const run = () =>
    runFinanceWorkflow({
      jobId,
      statementKind,
      entity,
      taxYear,
      files: prepared.map((p, i) => ({
        filename: safeBaseName(files[i].name),
        content: p.bytes,
      })),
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
    message:
      "Finance import started. Check status with GET /api/finance/jobs/{job_id}",
  };
  return Response.json(body);
}

type CtxRecord = Record<string, unknown>;

function asArray(v: unknown): CtxRecord[] {
  return Array.isArray(v) ? (v as CtxRecord[]) : [];
}

function num(v: unknown): number {
  return typeof v === "number" ? v : 0;
}

export async function GET() {
  const memory = getMemory();
  const workflows = await memory.listWorkflows(); // newest first
  const rows: FinanceJobListItem[] = [];

  for (const w of workflows) {
    const rawJob = (w.context[CONTEXT_KEYS.job] ?? {}) as CtxRecord;
    const kind = rawJob["statement_kind"];
    // Only finance workflows (reconciliation jobs live on /dashboard) — the
    // same filter the finance RSC landing page applies.
    if (kind !== "bank" && kind !== "credit_card") continue;

    const txns = asArray(w.context[CONTEXT_KEYS.transactions]);
    const cashflow = (w.context[CONTEXT_KEYS.cashflow] ?? {}) as CtxRecord;

    const parsed = FinanceJobListItemSchema.safeParse({
      job_id: w.job_id,
      name: typeof rawJob["name"] === "string" ? rawJob["name"] : w.name,
      statement_kind: kind,
      tax_year:
        typeof rawJob["tax_year"] === "number"
          ? rawJob["tax_year"]
          : new Date().getFullYear(),
      status: (FINANCE_JOB_STATUSES as readonly string[]).includes(w.status)
        ? w.status
        : "pending",
      created_at: w.created_at,
      txn_count:
        typeof rawJob["txn_count"] === "number"
          ? rawJob["txn_count"]
          : txns.length,
      business_count: txns.filter((t) => t["sort"] === "business").length,
      personal_count: txns.filter((t) => t["sort"] === "personal").length,
      deductible_total: txns.reduce(
        (s, t) =>
          s +
          (t["deductible"] === true && t["is_transfer"] !== true
            ? Math.abs(num(t["amount"]))
            : 0),
        0,
      ),
      net_monthly: num(cashflow["avg_monthly_net"]),
      findings_count:
        asArray(w.context[CONTEXT_KEYS.subscriptions]).length +
        asArray(w.context[CONTEXT_KEYS.duplicates]).length +
        asArray(w.context[CONTEXT_KEYS.unusual]).length,
    });
    // Skip corrupt entries rather than failing the whole list.
    if (parsed.success) rows.push(parsed.data);
  }

  return Response.json(rows);
}
