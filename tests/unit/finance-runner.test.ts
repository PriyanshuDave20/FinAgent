/**
 * Tests for the finance runner (src/lib/finance/runner.ts) and the pure
 * normalization helpers (src/lib/finance/normalize.ts).
 *
 * Hermetic by construction:
 * - DATA_DIR points at a fresh temp dir and is set BEFORE the config-dependent
 *   modules are (dynamically) imported, so memory writes never touch ./data.
 * - parseStatementTransactions (the parser module being implemented in
 *   parallel) is mocked, so these tests don't depend on parser progress.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const dataDir = mkdtempSync(path.join(tmpdir(), "finagent-runner-"));
process.env.DATA_DIR = dataDir;

vi.mock("@/lib/finance/import", () => ({
  parseStatementTransactions: vi.fn(
    async (_kind: unknown, filename: string, _content: Uint8Array) => {
      void _kind;
      void _content;
      if (filename.includes("fail")) {
        throw new Error(`boom: ${filename}`);
      }
      if (filename === "empty.csv") {
        return { transactions: [], warnings: ["no rows found"] };
      }
      if (filename === "dup.csv") {
        return {
          transactions: [
            { date: "2025-03-10", amount: -42.5, description: "SQ COFFEE SHOP" },
            { date: "2025-03-11", amount: -42.5, description: "SQ COFFEE SHOP" },
          ],
          warnings: [],
        };
      }
      if (filename === "subs.csv") {
        return {
          transactions: [
            { date: "2025-01-10", amount: -15.99, description: "NETFLIX.COM 866-579-7172 CA" },
            { date: "2025-02-10", amount: -15.99, description: "NETFLIX.COM 866-579-7172 CA" },
            { date: "2025-03-10", amount: -15.99, description: "NETFLIX.COM 866-579-7172 CA" },
          ],
          warnings: [],
        };
      }
      return {
        transactions: [
          { date: "2025-03-02", amount: -120, description: "AWS CLOUD SERVICES", balance: 1200.5, page: 2 },
          { date: "2025-03-01", amount: 2500, description: "INVOICE 1001 CLIENT PAYMENT", page: 2 },
          { date: "2025-03-04", amount: -300, description: "ZELLE TRANSFER TO SAVINGS", page: 3 },
          { date: "2025-03-05", amount: -18.99, description: "KROGER GROCERY", page: 3 },
        ],
        warnings: ["row 7 skipped"],
      };
    },
  ),
}));

// Dynamic imports: only after DATA_DIR is set (lib/config reads it at load).
const { runFinanceWorkflow } = await import("@/lib/finance/runner");
const { isTransferDescription, normalizeTransactions } = await import(
  "@/lib/finance/normalize"
);
const { getMemory } = await import("@/lib/memory");
const { WorkflowStateSchema } = await import("@/lib/models/workflow");
const { CONTEXT_KEYS, FinanceJobSchema } = await import("@/lib/models/finance");

/** Seed the workflow the way the POST route does (pending + job payload). */
async function seedWorkflow(jobId: string, statementIds: string[]) {
  const memory = getMemory();
  const job = FinanceJobSchema.parse({
    id: jobId,
    name: "Test import",
    statement_kind: "bank",
    entity: null,
    tax_year: 2025,
    status: "pending",
    statement_ids: statementIds,
    txn_count: 0,
    created_at: new Date().toISOString(),
  });
  await memory.saveWorkflow(
    WorkflowStateSchema.parse({
      job_id: jobId,
      name: "Test import",
      goal: "test",
      status: "pending",
      context: { [CONTEXT_KEYS.job]: job },
    }),
  );
}

type CtxRecord = Record<string, unknown>;

describe("normalize helpers", () => {
  it("flags own-account transfers by word-bounded keywords", () => {
    expect(isTransferDescription("ZELLE PAYMENT JOHN")).toBe(true);
    expect(isTransferDescription("WIRE OUT 1234")).toBe(true);
    expect(isTransferDescription("ACH DEPOSIT US TREASURY")).toBe(true);
    expect(isTransferDescription("VENMO CASHOUT")).toBe(true);
    expect(isTransferDescription("ONLINE TRANSFER TO CHK 1234")).toBe(true);
    expect(isTransferDescription("KROGER GROCERY")).toBe(false);
    // \b guards: no false positives from embedded substrings
    expect(isTransferDescription("ATTACHED DEVICE PURCHASE")).toBe(false);
    expect(isTransferDescription("WIRED BUILDING MAINTENANCE")).toBe(false);
  });

  it("merges files, sorts, and assigns deterministic ids + statement ids", () => {
    const txns = normalizeTransactions(
      [
        {
          filename: "b.csv",
          statementId: "stmt_1",
          parsed: {
            transactions: [
              { date: "2025-03-02", amount: -120, description: "AWS CLOUD SERVICES", balance: 1200.5, page: 2 },
              { date: "2025-03-01", amount: 2500, description: "INVOICE CLIENT", page: 1 },
            ],
            warnings: [],
          },
        },
        {
          filename: "a.csv",
          statementId: "stmt_2",
          parsed: {
            transactions: [
              { date: "2025-03-01", amount: 2500, description: "INVOICE CLIENT" },
            ],
            warnings: [],
          },
        },
      ],
      "bank",
    );

    expect(txns).toHaveLength(3);
    // date asc, then description, then amount — ids assigned after sorting
    expect(txns.map((t) => t.id)).toEqual(["txn_0001", "txn_0002", "txn_0003"]);
    expect(txns[0].date).toBe("2025-03-01");
    expect(txns[0].statement_id).toBe("stmt_1"); // stable tie → file order kept
    expect(txns[2].date).toBe("2025-03-02");
    // balance number → 2dp string; page default; explicit currency
    expect(txns[2].balance).toBe("1200.50");
    expect(txns[2].statement_page).toBe(2);
    expect(txns[1].statement_page).toBe(1);
    expect(txns[1].currency).toBe("USD");
    expect(txns[1].statement_kind).toBe("bank");
  });

  it("defaults statement_page to 1 when the parser omits it", () => {
    const txns = normalizeTransactions(
      [
        {
          filename: "a.csv",
          statementId: "stmt_1",
          parsed: {
            transactions: [{ date: "2025-01-05", amount: -9.99, description: "X" }],
            warnings: [],
          },
        },
      ],
      "credit_card",
    );
    expect(txns[0].statement_page).toBe(1);
    expect(txns[0].statement_kind).toBe("credit_card");
  });
});

describe("runFinanceWorkflow", () => {
  it("completes a happy-path import and persists every context key", async () => {
    const jobId = crypto.randomUUID();
    await seedWorkflow(jobId, ["stmt_1"]);
    await runFinanceWorkflow({
      jobId,
      statementKind: "bank",
      entity: null,
      taxYear: 2025,
      files: [{ filename: "march.csv", content: new Uint8Array([1]) }],
    });

    const wf = (await getMemory().getWorkflow(jobId))!;
    expect(wf).not.toBeNull();
    expect(wf.status).toBe("completed");
    expect(wf.completed_at).toBeTruthy();

    const stepNames = wf.steps.map((s) => s.name);
    expect(stepNames).toEqual([
      "parse_statements",
      "classify",
      "detect_patterns",
      "cashflow",
      "tax_plan",
      "package",
    ]);
    expect(wf.steps.every((s) => s.status === "completed")).toBe(true);

    // job payload
    const job = wf.context[CONTEXT_KEYS.job] as CtxRecord;
    expect(job["status"]).toBe("completed");
    expect(job["txn_count"]).toBe(4);
    expect(job["statement_ids"]).toEqual(["stmt_1"]);
    expect(job["completed_at"]).toBeTruthy();

    // transactions: sorted + deterministic ids + classification verdicts
    const txns = wf.context[CONTEXT_KEYS.transactions] as CtxRecord[];
    expect(txns.map((t) => t["id"])).toEqual([
      "txn_0001",
      "txn_0002",
      "txn_0003",
      "txn_0004",
    ]);
    const income = txns.find((t) => t["amount"] === 2500)!;
    expect(income["sort"]).toBe("business");
    expect(typeof income["sort_reason"]).toBe("string");
    const transfer = txns.find((t) =>
      String(t["description"]).includes("ZELLE"),
    )!;
    expect(transfer["is_transfer"]).toBe(true);
    expect(transfer["sort"]).toBe("unresolved");
    expect(transfer["deductible"]).toBe(false);
    const aws = txns.find((t) => String(t["description"]).includes("AWS"))!;
    expect(aws["sort"]).toBe("business");
    expect(aws["deductible"]).toBe(true);
    expect(aws["category"]).toBe("Cloud/Hosting");

    // detection keys are arrays
    expect(Array.isArray(wf.context[CONTEXT_KEYS.subscriptions])).toBe(true);
    expect(Array.isArray(wf.context[CONTEXT_KEYS.duplicates])).toBe(true);
    expect(Array.isArray(wf.context[CONTEXT_KEYS.unusual])).toBe(true);

    // cashflow excludes the transfer; tax + summary payloads present
    const cashflow = wf.context[CONTEXT_KEYS.cashflow] as CtxRecord;
    expect(Array.isArray(cashflow["months"])).toBe(true);
    const tax = wf.context[CONTEXT_KEYS.tax] as CtxRecord;
    expect(tax["tax_year"]).toBe(2025);
    expect(typeof tax["set_aside_amount"]).toBe("number");
    const summary = wf.context[CONTEXT_KEYS.summary] as CtxRecord;
    expect(summary["txn_counts"]).toBeTruthy();
    expect(summary["job"]).toBeTruthy();

    // parser warnings recorded on the parse step (prefixed with filename)
    const parseStep = wf.steps.find((s) => s.name === "parse_statements")!;
    expect(JSON.stringify(parseStep.output_data)).toContain("row 7 skipped");
  });

  it("flags duplicates and subscriptions from merged statements", async () => {
    const jobId = crypto.randomUUID();
    await seedWorkflow(jobId, ["stmt_1", "stmt_2"]);
    await runFinanceWorkflow({
      jobId,
      statementKind: "bank",
      entity: null,
      taxYear: 2025,
      files: [
        { filename: "dup.csv", content: new Uint8Array([1]) },
        { filename: "subs.csv", content: new Uint8Array([2]) },
      ],
    });

    const wf = (await getMemory().getWorkflow(jobId))!;
    expect(wf.status).toBe("completed");
    expect(wf.context[CONTEXT_KEYS.duplicates]).toHaveLength(1);
    const subs = wf.context[CONTEXT_KEYS.subscriptions] as CtxRecord[];
    expect(subs).toHaveLength(1);
    expect(subs[0]["merchant"]).toContain("netflix");
    expect(subs[0]["occurrences"]).toBe(3);
    // statement ids map per uploaded file
    const txns = wf.context[CONTEXT_KEYS.transactions] as CtxRecord[];
    expect(txns.filter((t) => t["statement_id"] === "stmt_1")).toHaveLength(2);
    expect(txns.filter((t) => t["statement_id"] === "stmt_2")).toHaveLength(3);
    expect(txns.map((t) => t["id"])).toEqual([
      "txn_0001",
      "txn_0002",
      "txn_0003",
      "txn_0004",
      "txn_0005",
    ]);
  });

  it("completes with txn_count 0 when a statement is empty", async () => {
    const jobId = crypto.randomUUID();
    await seedWorkflow(jobId, ["stmt_1"]);
    await runFinanceWorkflow({
      jobId,
      statementKind: "bank",
      entity: null,
      taxYear: 2025,
      files: [{ filename: "empty.csv", content: new Uint8Array([1]) }],
    });

    const wf = (await getMemory().getWorkflow(jobId))!;
    expect(wf.status).toBe("completed");
    const job = wf.context[CONTEXT_KEYS.job] as CtxRecord;
    expect(job["txn_count"]).toBe(0);
    expect(wf.context[CONTEXT_KEYS.transactions]).toEqual([]);
    // warning still recorded
    const parseStep = wf.steps.find((s) => s.name === "parse_statements")!;
    expect(JSON.stringify(parseStep.output_data)).toContain("no rows found");
  });

  it("marks the job failed when a parse throws", async () => {
    const jobId = crypto.randomUUID();
    await seedWorkflow(jobId, ["stmt_1"]);
    await runFinanceWorkflow({
      jobId,
      statementKind: "bank",
      entity: null,
      taxYear: 2025,
      files: [{ filename: "explode-fail.csv", content: new Uint8Array([1]) }],
    });

    const wf = (await getMemory().getWorkflow(jobId))!;
    expect(wf.status).toBe("failed");
    expect(wf.context["error"]).toContain("boom");
    expect(wf.completed_at).toBeTruthy();
    const parseStep = wf.steps.find((s) => s.name === "parse_statements")!;
    expect(parseStep.status).toBe("failed");
    expect(parseStep.error).toContain("boom");
    const job = wf.context[CONTEXT_KEYS.job] as CtxRecord;
    expect(job["status"]).toBe("failed");
    expect(job["error"]).toContain("boom");
  });
});
