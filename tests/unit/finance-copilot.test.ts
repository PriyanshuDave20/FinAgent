/** Tests for the deterministic copilot engine (src/lib/finance/copilot.ts)
 *  and the copilot route's multi-turn Claude fallback. */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  answerCopilotQuestion,
  COPILOT_FALLBACK_PREFIX,
} from "@/lib/finance/copilot";
import { POST as copilotPOST } from "@/app/api/finance/jobs/[jobId]/copilot/route";
import {
  CashFlowSummarySchema,
  DetectionReportSchema,
  DuplicateFindingSchema,
  FinanceTransactionSchema,
  SubscriptionFindingSchema,
  TaxPlanSchema,
  UnusualFindingSchema,
  type CashFlowSummary,
  type DetectionReport,
  type FinanceTransaction,
  type TaxPlan,
} from "@/lib/models/finance";

// ---------------------------------------------------------------------------
// Route-level mocks — vi.mock is hoisted above every import by vitest. The
// config mock enables the Claude fallback; the memory mock returns a workflow
// with an empty context (the route degrades that to safe empty defaults).
// ---------------------------------------------------------------------------

vi.mock("@/lib/config", () => ({
  config: { anthropicApiKey: "test-key", anthropicModel: "test-model" },
}));

vi.mock("@/lib/memory", () => ({
  getMemory: () => ({
    getWorkflow: async () => ({
      id: "wf-1",
      job_id: "job-copilot-1",
      name: "Copilot route test",
      goal: "test",
      steps: [],
      current_step: 0,
      status: "completed",
      context: {},
      memory: {},
      created_at: "2025-01-01T00:00:00.000Z",
      updated_at: "2025-01-01T00:00:00.000Z",
      completed_at: null,
    }),
  }),
}));

// ---------------------------------------------------------------------------
// Fixtures — built through the Zod schemas, like the real pipeline would
// ---------------------------------------------------------------------------

function txn(
  overrides: Partial<FinanceTransaction> & {
    id: string;
    date: string;
    amount: number;
  },
): FinanceTransaction {
  return FinanceTransactionSchema.parse({ description: "test", ...overrides });
}

function baseTxns(): FinanceTransaction[] {
  return [
    txn({
      id: "txn-figma-1", date: "2025-10-02", amount: -49.99,
      description: "Figma subscription", category: "Software", sort: "business",
      deductible: true, deduction_category: "software",
    }),
    txn({
      id: "txn-figma-2", date: "2025-10-03", amount: -49.99,
      description: "Figma subscription", category: "Software", sort: "business",
      deductible: true, deduction_category: "software",
    }),
    txn({
      id: "txn-adobe", date: "2025-10-05", amount: -54.99,
      description: "Adobe subscription", category: "Software", sort: "business",
      deductible: true, deduction_category: "software",
    }),
    txn({
      id: "txn-grocery-1", date: "2025-10-08", amount: -120.75,
      description: "Whole Foods Market", category: "Groceries", sort: "personal",
    }),
    txn({
      id: "txn-grocery-2", date: "2025-10-12", amount: -85.4,
      description: "Trader Joes", category: "Groceries", sort: "personal",
    }),
    txn({
      id: "txn-acme", date: "2025-10-15", amount: 3500,
      description: "ACME Corp invoice payment", category: "Income", sort: "business",
    }),
    txn({
      id: "txn-transfer", date: "2025-10-16", amount: -500,
      description: "Transfer to savings", category: "Transfer", sort: "personal",
      is_transfer: true,
    }),
    txn({
      id: "txn-delta", date: "2025-10-20", amount: -850,
      description: "Delta Air Lines", category: "Travel", sort: "personal",
    }),
    txn({
      id: "txn-aws", date: "2025-11-01", amount: -220,
      description: "AWS cloud hosting", category: "Cloud/Hosting", sort: "business",
      deductible: true, deduction_category: "cloud",
    }),
  ];
}

function baseDetection(): DetectionReport {
  return DetectionReportSchema.parse({
    subscriptions: [
      SubscriptionFindingSchema.parse({
        id: "sub-figma",
        merchant: "Figma",
        monthly_amount: 49.99,
        occurrences: 2,
        first_date: "2025-10-02",
        last_date: "2025-11-02",
        cadence_days: 30,
        confidence: 0.9,
        txn_ids: ["txn-figma-1", "txn-figma-2"],
        total_spent: 99.98,
      }),
    ],
    duplicates: [
      DuplicateFindingSchema.parse({
        id: "dup-figma",
        txn_ids: ["txn-figma-1", "txn-figma-2"],
        merchant: "Figma",
        amount: 49.99,
        days_apart: 1,
        confidence: 0.95,
        reason: "Same merchant and amount 1 day apart",
      }),
    ],
    unusual: [
      UnusualFindingSchema.parse({
        id: "unusual-delta",
        txn_id: "txn-delta",
        merchant: "Delta Air Lines",
        amount: 850,
        typical_amount: 120,
        ratio: 7.08,
        reason: "Far above the merchant median",
      }),
    ],
    monthly_subscription_total: 49.99,
  });
}

function baseCashflow(): CashFlowSummary {
  return CashFlowSummarySchema.parse({
    months: [
      { month: "2025-09", inflow: 3000, outflow: 2500, net: 500, txn_count: 4 },
      { month: "2025-10", inflow: 3500, outflow: 2000, net: 1500, txn_count: 7 },
      { month: "2025-11", inflow: 3200, outflow: 2600, net: 600, txn_count: 2 },
    ],
    total_inflow: 9700,
    total_outflow: 7100,
    total_net: 2600,
    avg_monthly_net: 866.67,
    forecast: [
      { month: "2025-12", projected_inflow: 3300, projected_outflow: 2400, projected_net: 900 },
    ],
    method: "3-month trailing average with clamped trend",
  });
}

function baseTaxPlan(): TaxPlan {
  return TaxPlanSchema.parse({
    tax_year: 2025,
    suggested_rate: 0.25,
    rate_band_low: 0.2,
    rate_band_high: 0.3,
    business_income: 3500,
    deductible_total: 374.97,
    estimated_net_business_income: 3125.03,
    set_aside_amount: 781.26,
    quarterly: [
      { label: "Q3 2025 estimated tax payment", due_date: "2025-09-15", days_away: -80, status: "past" },
      { label: "Q1 2026 estimated tax payment", due_date: "2026-01-15", days_away: 42, status: "upcoming" },
    ],
    note: "Planning guide only — not tax advice.",
  });
}

function ctx(
  overrides: {
    transactions?: FinanceTransaction[];
    detection?: DetectionReport;
    cashflow?: CashFlowSummary;
    taxPlan?: TaxPlan | null;
  } = {},
) {
  return {
    transactions: overrides.transactions ?? baseTxns(),
    detection: overrides.detection ?? baseDetection(),
    cashflow: overrides.cashflow ?? baseCashflow(),
    taxPlan: overrides.taxPlan === undefined ? baseTaxPlan() : overrides.taxPlan,
  };
}

// ---------------------------------------------------------------------------
// Engine tests (pure — no network, no route)
// ---------------------------------------------------------------------------

describe("answerCopilotQuestion", () => {
  it("answers category spend with math, biggest charge, and top-3 cites", () => {
    const a = answerCopilotQuestion(ctx(), "How much did I spend on software?");
    expect(a.source).toBe("deterministic");
    expect(a.question).toBe("How much did I spend on software?");
    expect(a.answer).toContain("$154.97"); // 49.99 + 49.99 + 54.99
    expect(a.answer).toContain("3 transactions");
    expect(a.answer).toContain("Biggest single charge: $54.99");
    expect(a.cited_txn_ids).toHaveLength(3);
    expect(a.cited_txn_ids).toEqual(
      expect.arrayContaining(["txn-figma-1", "txn-figma-2", "txn-adobe"]),
    );
  });

  it("answers a second category and never counts transfers as spend", () => {
    const groceries = answerCopilotQuestion(ctx(), "how much did I spend on groceries?");
    expect(groceries.answer).toContain("$206.15"); // 120.75 + 85.40
    expect(groceries.answer).toContain("2 transactions");
    expect(groceries.cited_txn_ids).toEqual(["txn-grocery-1", "txn-grocery-2"]);

    // The transfer row's category matches, but transfers are excluded from
    // spend math — the answer says so instead of reporting $500.
    const transfer = answerCopilotQuestion(ctx(), "how much did I spend on transfers?");
    expect(transfer.answer).toContain('No spending found for "transfer"');
    expect(transfer.cited_txn_ids).toEqual([]);

    // Transfer-only description words are not mined as merchant keywords.
    const savings = answerCopilotQuestion(ctx(), "how much did I spend on savings?");
    expect(savings.answer.startsWith(COPILOT_FALLBACK_PREFIX)).toBe(true);
  });

  it("does not half-match unrecognized category words (falls through to help)", () => {
    const a = answerCopilotQuestion(ctx(), "How much did I spend on unicorns?");
    expect(a.answer.startsWith(COPILOT_FALLBACK_PREFIX)).toBe(true);
  });

  it("answers income with business/personal split and best month", () => {
    const a = answerCopilotQuestion(ctx(), "How much did I make?");
    expect(a.source).toBe("deterministic");
    expect(a.answer).toContain("$3,500.00"); // ACME invoice payment
    expect(a.answer).toContain("Business income");
    expect(a.answer).toContain("Personal inflow: $0.00");
    expect(a.answer).toContain("Total inflow: $3,500.00");
    expect(a.answer).toContain("Best month: 2025-10");
  });

  it("lists subscriptions with cadence, occurrences, and monthly total", () => {
    const a = answerCopilotQuestion(ctx(), "What are my subscriptions?");
    expect(a.answer).toContain("Figma");
    expect(a.answer).toContain("$49.99/month");
    expect(a.answer).toContain("every 30 days");
    expect(a.answer).toContain("2 charges");
    expect(a.answer).toContain("Monthly subscription total: $49.99");
    expect(a.cited_txn_ids).toContain("txn-figma-1");
  });

  it("says when no subscriptions were found", () => {
    const a = answerCopilotQuestion(
      ctx({ detection: DetectionReportSchema.parse({}) }),
      "What are my subscriptions?",
    );
    expect(a.answer).toContain("No subscriptions detected");
  });

  it("lists duplicate charges with amount, days apart, and total at risk", () => {
    const a = answerCopilotQuestion(ctx(), "Show duplicates");
    expect(a.answer).toContain("Figma");
    expect(a.answer).toContain("$49.99 charged twice");
    expect(a.answer).toContain("1 day apart");
    expect(a.answer).toContain("Total at risk: $49.99");
    expect(a.cited_txn_ids).toEqual(
      expect.arrayContaining(["txn-figma-1", "txn-figma-2"]),
    );
  });

  it("reports when there are no duplicates", () => {
    const a = answerCopilotQuestion(
      ctx({ detection: DetectionReportSchema.parse({}) }),
      "was I charged twice?",
    );
    expect(a.answer).toBe("No duplicate charges found.");
  });

  it("lists unusual charges sorted largest first", () => {
    const a = answerCopilotQuestion(ctx(), "Any unusual charges?");
    expect(a.answer).toContain("Delta Air Lines");
    expect(a.answer).toContain("$850.00 vs typical $120.00");
    expect(a.cited_txn_ids).toContain("txn-delta");
  });

  it("ranks top merchants by spend with share of outflow", () => {
    const a = answerCopilotQuestion(ctx(), "Where does my money go?");
    expect(a.answer).toContain("delta air lines"); // $850.00, the largest
    expect(a.answer).toContain("$850.00");
    expect(a.answer).toContain("$1,431.12"); // total outflow, transfers excluded
  });

  it("answers taxes with rate, set-aside, next due date, and the plan note", () => {
    const a = answerCopilotQuestion(ctx(), "How much should I set aside for taxes?");
    expect(a.source).toBe("deterministic");
    expect(a.answer).toContain("25%");
    expect(a.answer).toContain("$781.26");
    expect(a.answer).toContain("Q1 2026 estimated tax payment");
    expect(a.answer).toContain("due 2026-01-15");
    expect(a.answer).toContain("42 days away");
    expect(a.answer).toContain("Planning guide only");
  });

  it("points to the tax step when no plan is stored", () => {
    const a = answerCopilotQuestion(
      ctx({ taxPlan: null }),
      "How much should I set aside for taxes?",
    );
    expect(a.answer).toBe("Run the tax step — no plan stored yet.");
  });

  it("summarizes cash flow with last months, projection, and method", () => {
    const a = answerCopilotQuestion(ctx(), "What's my cash flow forecast?");
    expect(a.answer).toContain("2025-09: net $500.00");
    expect(a.answer).toContain("2025-10: net $1,500.00");
    expect(a.answer).toContain("2025-11: net $600.00");
    expect(a.answer).toContain("Projected next month (2025-12): net $900.00");
    expect(a.answer).toContain("Method: 3-month trailing average");
  });

  it("totals deductions with a per-category breakdown", () => {
    const a = answerCopilotQuestion(ctx(), "What can I deduct?");
    expect(a.answer).toContain("$374.97"); // 49.99*2 + 54.99 + 220
    expect(a.answer).toContain("4 transactions");
    expect(a.answer).toContain("cloud: $220.00");
    expect(a.answer).toContain("software: $154.97");
  });

  it("gives a transaction summary with counts, window, and net", () => {
    const a = answerCopilotQuestion(ctx(), "How many transactions?");
    expect(a.answer).toContain("9 transactions");
    expect(a.answer).toContain("5 business, 4 personal, 0 unresolved");
    expect(a.answer).toContain("2025-10-02 to 2025-11-01");
    expect(a.answer).toContain("$2,068.88"); // 3500 in - 1431.12 out
  });

  it("falls back to the help menu for unrecognized questions", () => {
    const a = answerCopilotQuestion(ctx(), "What's the weather tomorrow?");
    expect(a.source).toBe("deterministic");
    expect(a.answer.startsWith(COPILOT_FALLBACK_PREFIX)).toBe(true);
    expect(a.answer).toContain("How much did I spend on software?");
    expect(a.answer).toContain("What can I deduct?");
    expect(a.cited_txn_ids).toEqual([]);
  });

  it("treats arbitrary unknown questions as fallback too", () => {
    const a = answerCopilotQuestion(ctx(), "zzz qqq");
    expect(a.answer.startsWith(COPILOT_FALLBACK_PREFIX)).toBe(true);
  });

  it("accepts the optional history param without changing deterministic answers", () => {
    const history = [
      { question: "What are my subscriptions?", answer: "You have Figma." },
      { question: "Show duplicates", answer: "Figma charged twice." },
    ];
    const withHistory = answerCopilotQuestion(
      ctx(),
      "How much did I spend on software?",
      history,
    );
    const without = answerCopilotQuestion(ctx(), "How much did I spend on software?");
    // The engine is stateless keyword matching — history must not leak in.
    expect(withHistory).toEqual(without);
  });
});

// ---------------------------------------------------------------------------
// Route tests — history flows into the Claude fallback's message construction
// (fetch mocked; deterministic engine ignores history, Claude replays it)
// ---------------------------------------------------------------------------

interface ClaudeCallBody {
  model?: string;
  system?: string;
  messages?: Array<{ role: string; content: string }>;
}

/** Swap global fetch for a spy that records the Anthropic request body and
 *  answers like a healthy Messages API response. */
function stubClaudeFetch(captured: { body?: ClaudeCallBody }) {
  return vi.fn(async (_input: unknown, init?: RequestInit) => {
    captured.body = JSON.parse(String(init?.body ?? "{}")) as ClaudeCallBody;
    return new Response(
      JSON.stringify({ content: [{ type: "text", text: "Claude here" }] }),
      { status: 200 },
    );
  });
}

function copilotRequest(body: unknown): Request {
  return new Request("http://localhost/api/finance/jobs/job-copilot-1/copilot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("copilot route — multi-turn history", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("replays valid history turns as alternating user/assistant messages before the new question", async () => {
    const captured: { body?: ClaudeCallBody } = {};
    vi.stubGlobal("fetch", stubClaudeFetch(captured));

    // "zzz qqq" hits the help-menu fallback → Claude (key mocked on).
    const res = await copilotPOST(
      copilotRequest({
        question: "zzz qqq",
        history: [
          { question: "f".repeat(3000), answer: "x".repeat(900) }, // both truncated
          { question: "second?", answer: "second answer" },
          { nope: true }, // malformed → silently dropped
          { question: 42, answer: "nope" }, // malformed → silently dropped
        ],
      }),
      { params: Promise.resolve({ jobId: "job-copilot-1" }) },
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as { source: string; answer: string };
    expect(data.source).toBe("claude");
    expect(data.answer).toBe("Claude here");

    const messages = captured.body?.messages ?? [];
    expect(messages).toHaveLength(5); // 2 valid turns × 2 + the new question
    expect(messages[0]?.role).toBe("user");
    expect(messages[0]?.content).toHaveLength(2000); // question capped at 2000
    expect(messages[1]?.role).toBe("assistant");
    expect(messages[1]?.content).toHaveLength(500); // answer capped at ~500
    expect(messages[2]).toEqual({ role: "user", content: "second?" });
    expect(messages[3]).toEqual({ role: "assistant", content: "second answer" });
    expect(messages[4]?.role).toBe("user");
    expect(messages[4]?.content).toContain("zzz qqq");
  });

  it("caps history at 6 turns", async () => {
    const captured: { body?: ClaudeCallBody } = {};
    vi.stubGlobal("fetch", stubClaudeFetch(captured));

    const res = await copilotPOST(
      copilotRequest({
        question: "zzz qqq",
        history: Array.from({ length: 9 }, (_, i) => ({
          question: `q${i}?`,
          answer: `a${i}`,
        })),
      }),
      { params: Promise.resolve({ jobId: "job-copilot-1" }) },
    );

    expect(res.status).toBe(200);
    const messages = captured.body?.messages ?? [];
    expect(messages).toHaveLength(13); // 6 turns × 2 + the new question
    expect(messages[0]?.content).toBe("q0?");
    expect(messages[10]?.content).toBe("q5?"); // turns 6-8 dropped
    expect(messages[12]?.content).toContain("zzz qqq");
  });

  it("still answers with no history in the body (backward compatible)", async () => {
    const captured: { body?: ClaudeCallBody } = {};
    vi.stubGlobal("fetch", stubClaudeFetch(captured));

    const res = await copilotPOST(
      copilotRequest({ question: "zzz qqq" }),
      { params: Promise.resolve({ jobId: "job-copilot-1" }) },
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as { source: string };
    expect(data.source).toBe("claude");
    const messages = captured.body?.messages ?? [];
    expect(messages).toHaveLength(1); // just the context + new question
    expect(messages[0]?.role).toBe("user");
    expect(messages[0]?.content).toContain("zzz qqq");
  });
});
