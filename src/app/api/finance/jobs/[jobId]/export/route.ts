/**
 * GET /api/finance/jobs/{jobId}/export?file=transactions|deductions|summary
 * Year-end package download. The package is rebuilt per-request from the
 * persisted workflow context via buildPackageFiles (lib/finance/package.ts)
 * — deterministic and cheap, since every builder is pure.
 *
 * Responses:
 *   200 — the requested file (text/csv for transactions/deductions with
 *         Content-Disposition attachment; application/json for summary)
 *   400 — unknown file param
 *   404 — unknown job id
 *   409 — job not completed, or no transactions persisted
 */
import { z } from "zod";
import { buildPackageFiles } from "@/lib/finance/package";
import { getMemory } from "@/lib/memory";
import { nowIso } from "@/lib/dates";
import {
  CONTEXT_KEYS,
  CashFlowSummarySchema,
  DetectionReportSchema,
  DuplicateFindingSchema,
  FinanceJobSchema,
  FinanceTransactionSchema,
  PackageFileNames,
  SubscriptionFindingSchema,
  TaxPlanSchema,
  UnusualFindingSchema,
  type PackageFileKind,
} from "@/lib/models/finance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FileKindSchema = z
  .enum(["transactions", "deductions", "summary"], "file must be one of: transactions, deductions, summary")
  .default("transactions");

export async function GET(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;

  const kindResult = FileKindSchema.safeParse(
    new URL(req.url).searchParams.get("file") ?? undefined,
  );
  if (!kindResult.success) {
    return Response.json(
      { detail: kindResult.error.issues[0]?.message ?? "Invalid file param" },
      { status: 400 },
    );
  }
  const kind: PackageFileKind = kindResult.data;

  const wf = await getMemory().getWorkflow(jobId);
  if (!wf) {
    return Response.json({ detail: "Job not found" }, { status: 404 });
  }

  const ctx = wf.context;
  const txnResult = z
    .array(FinanceTransactionSchema)
    .safeParse(ctx[CONTEXT_KEYS.transactions]);
  const txns = txnResult.success ? txnResult.data : [];
  if (wf.status !== "completed" || txns.length === 0) {
    return Response.json(
      { detail: "Export is available once the job completes with transactions" },
      { status: 409 },
    );
  }

  // --- reassemble PackageInput from the persisted context ------------------
  const rawJob = (ctx[CONTEXT_KEYS.job] ?? {}) as Record<string, unknown>;
  const jobResult = FinanceJobSchema.safeParse(rawJob);
  const job = jobResult.success
    ? jobResult.data
    : FinanceJobSchema.parse({
        ...rawJob,
        id: jobId,
        name: typeof rawJob["name"] === "string" ? rawJob["name"] : wf.name,
        tax_year:
          typeof rawJob["tax_year"] === "number"
            ? rawJob["tax_year"]
            : new Date().getFullYear(),
        status: "completed",
      });

  // Detection lives under three separate context keys; monthly_subscription_
  // total is not persisted, so recompute it like the copilot route does.
  const subs = z
    .array(SubscriptionFindingSchema)
    .safeParse(ctx[CONTEXT_KEYS.subscriptions]);
  const subscriptions = subs.success ? subs.data : [];
  const dups = z
    .array(DuplicateFindingSchema)
    .safeParse(ctx[CONTEXT_KEYS.duplicates]);
  const duplicates = dups.success ? dups.data : [];
  const unusual = z
    .array(UnusualFindingSchema)
    .safeParse(ctx[CONTEXT_KEYS.unusual]);
  const unusualList = unusual.success ? unusual.data : [];
  const detection = DetectionReportSchema.parse({
    subscriptions,
    duplicates,
    unusual: unusualList,
    monthly_subscription_total: subscriptions.reduce(
      (s, f) => s + f.monthly_amount,
      0,
    ),
  });

  const cf = CashFlowSummarySchema.safeParse(ctx[CONTEXT_KEYS.cashflow]);
  const cashflow = cf.success ? cf.data : CashFlowSummarySchema.parse({});

  let taxPlan = null;
  if (ctx[CONTEXT_KEYS.tax] != null) {
    const tp = TaxPlanSchema.safeParse(ctx[CONTEXT_KEYS.tax]);
    if (tp.success) taxPlan = tp.data;
  }

  const files = buildPackageFiles({
    job,
    txns,
    detection,
    cashflow,
    taxPlan,
    generatedAt: nowIso(),
  });

  const filename = PackageFileNames[kind];
  const contentType =
    kind === "summary" ? "application/json" : "text/csv; charset=utf-8";
  return new Response(files[filename], {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
