/**
 * POST /api/finance/jobs/{jobId}/copilot
 *
 * Rule-based Q&A over a finished finance job's stored context. Answers come
 * from the deterministic engine (lib/finance/copilot.ts). When the engine
 * falls back to its help menu AND an Anthropic key is configured, the question
 * is re-answered by Claude using a compact JSON view of the same context —
 * any LLM failure (throw, timeout, non-200, empty text) silently degrades to
 * the deterministic answer so the copilot works with zero configuration.
 *
 * Multi-turn: the body may carry `history` (prior {question, answer} pairs,
 * max 6, strings truncated) which the deterministic engine ignores and the
 * Claude fallback replays as alternating user/assistant messages.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { config } from "@/lib/config";
import { getMemory } from "@/lib/memory";
import {
  answerCopilotQuestion,
  isFallbackAnswer,
  type CopilotTurn,
} from "@/lib/finance/copilot";
import {
  CONTEXT_KEYS,
  CashFlowSummarySchema,
  CopilotAnswerSchema,
  DetectionReportSchema,
  DuplicateFindingSchema,
  FinanceTransactionSchema,
  SubscriptionFindingSchema,
  TaxPlanSchema,
  UnusualFindingSchema,
  type CashFlowSummary,
  type CopilotAnswer,
  type DetectionReport,
  type FinanceTransaction,
  type TaxPlan,
} from "@/lib/models/finance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const ANTHROPIC_TIMEOUT_MS = 30_000;
/** Context cap: only the 200 most recent transactions go into the prompt. */
const MAX_CONTEXT_TXNS = 200;
/** Multi-turn cap: at most this many prior Q/A pairs reach Claude. */
const MAX_HISTORY_TURNS = 6;
/** Per-field cap on history strings (body validation bounds tokens). */
const HISTORY_CHAR_CAP = 2000;
/** Claude-side cap on replayed answers (questions are capped in the body). */
const HISTORY_ANSWER_CAP = 500;

const COPILOT_SYSTEM_PROMPT =
  "You are Oracl Copilot, a deterministic finance assistant. Answer ONLY from " +
  "the JSON context provided. Be concise (<= 150 words). Use bullet lines " +
  "starting with '• '. If the answer isn't in the data, say so plainly. " +
  "Never invent numbers.";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;

  // --- body: { question: string } ------------------------------------------
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const rawQuestion =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).question
      : undefined;
  const question = typeof rawQuestion === "string" ? rawQuestion.trim() : "";
  if (!question) {
    return NextResponse.json({ detail: "question is required" }, { status: 400 });
  }
  const history = parseHistory(
    body && typeof body === "object"
      ? (body as Record<string, unknown>).history
      : undefined,
  );

  // --- workflow -------------------------------------------------------------
  const workflow = await getMemory().getWorkflow(jobId);
  if (!workflow) {
    return NextResponse.json({ detail: "Job not found" }, { status: 404 });
  }

  const { transactions, detection, cashflow, taxPlan } = buildCopilotInput(
    workflow.context,
  );

  // --- deterministic answer first ------------------------------------------
  let answer: CopilotAnswer = answerCopilotQuestion(
    { transactions, detection, cashflow, taxPlan },
    question,
    history,
  );

  // --- optional Claude fallback (help menu only, key required) -------------
  if (isFallbackAnswer(answer.answer) && config.anthropicApiKey) {
    answer = await claudeFallback({
      jobId,
      question,
      history,
      transactions,
      detection,
      cashflow,
      taxPlan,
      fallback: answer,
    });
  }

  return NextResponse.json(CopilotAnswerSchema.parse(answer));
}

// ---------------------------------------------------------------------------
// History parsing
// ---------------------------------------------------------------------------

const HistoryTurnSchema = z.object({
  question: z.string(),
  answer: z.string(),
});
const HistoryArraySchema = z.array(z.unknown()).nullish().catch([]);

/**
 * Zod-parse the optional `history` body field into CopilotTurns for the
 * Claude fallback. Malformed entries are silently dropped, every string is
 * truncated to HISTORY_CHAR_CAP, and at most MAX_HISTORY_TURNS survive —
 * a hostile/oversized history can never blow up the prompt or the 400 path.
 */
function parseHistory(raw: unknown): CopilotTurn[] {
  const entries = HistoryArraySchema.safeParse(raw);
  if (!entries.success || !entries.data) return [];
  const turns: CopilotTurn[] = [];
  for (const entry of entries.data.slice(0, MAX_HISTORY_TURNS)) {
    const turn = HistoryTurnSchema.safeParse(entry);
    if (!turn.success) continue;
    turns.push({
      question: turn.data.question.slice(0, HISTORY_CHAR_CAP),
      answer: turn.data.answer.slice(0, HISTORY_CHAR_CAP),
    });
  }
  return turns;
}

// ---------------------------------------------------------------------------
// Context assembly
// ---------------------------------------------------------------------------

/**
 * Rebuild the copilot's input from the persisted workflow context. Steps that
 * haven't run yet (or stored malformed payloads) degrade to safe empty
 * defaults, so an in-progress job can still answer summary questions.
 */
function buildCopilotInput(context: Record<string, unknown>): {
  transactions: FinanceTransaction[];
  detection: DetectionReport;
  cashflow: CashFlowSummary;
  taxPlan: TaxPlan | null;
} {
  const txns = z
    .array(FinanceTransactionSchema)
    .safeParse(context[CONTEXT_KEYS.transactions]);
  const transactions: FinanceTransaction[] = txns.success ? txns.data : [];

  // The detect node persists each finding list under its own context key;
  // assemble them back into one DetectionReport here.
  const subs = z
    .array(SubscriptionFindingSchema)
    .safeParse(context[CONTEXT_KEYS.subscriptions]);
  const subscriptions = subs.success ? subs.data : [];
  const dups = z
    .array(DuplicateFindingSchema)
    .safeParse(context[CONTEXT_KEYS.duplicates]);
  const duplicates = dups.success ? dups.data : [];
  const unusual = z
    .array(UnusualFindingSchema)
    .safeParse(context[CONTEXT_KEYS.unusual]);
  const unusualList = unusual.success ? unusual.data : [];

  const detection: DetectionReport = DetectionReportSchema.parse({
    subscriptions,
    duplicates,
    unusual: unusualList,
    // Not persisted separately — recompute from the subscription findings.
    monthly_subscription_total: subscriptions.reduce(
      (s, f) => s + f.monthly_amount,
      0,
    ),
  });

  const cf = CashFlowSummarySchema.safeParse(context[CONTEXT_KEYS.cashflow]);
  const cashflow: CashFlowSummary = cf.success
    ? cf.data
    : CashFlowSummarySchema.parse({});

  let taxPlan: TaxPlan | null = null;
  if (context[CONTEXT_KEYS.tax] != null) {
    const tp = TaxPlanSchema.safeParse(context[CONTEXT_KEYS.tax]);
    if (tp.success) taxPlan = tp.data;
  }

  return { transactions, detection, cashflow, taxPlan };
}

// ---------------------------------------------------------------------------
// Optional Claude fallback
// ---------------------------------------------------------------------------

interface FallbackArgs {
  jobId: string;
  question: string;
  history: CopilotTurn[];
  transactions: FinanceTransaction[];
  detection: DetectionReport;
  cashflow: CashFlowSummary;
  taxPlan: TaxPlan | null;
  fallback: CopilotAnswer;
}

/** Call the Anthropic Messages API with raw fetch. Any failure (throw,
 *  timeout, non-200, empty text) logs and returns the deterministic answer
 *  (source stays "deterministic"). */
async function claudeFallback(args: FallbackArgs): Promise<CopilotAnswer> {
  const { jobId, question, detection, cashflow, taxPlan, fallback } = args;
  // Most recent 200 transactions keep the prompt bounded.
  const recent = [...args.transactions]
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .slice(0, MAX_CONTEXT_TXNS);
  const compactContext = {
    job_id: jobId,
    transactions: recent,
    detection,
    cashflow,
    tax_plan: taxPlan,
  };

  // Multi-turn: replay prior Q/A pairs as alternating user/assistant
  // messages before the new question (capped + truncated to bound tokens).
  const historyMessages = args.history.slice(0, MAX_HISTORY_TURNS).flatMap((t) => [
    { role: "user", content: t.question },
    { role: "assistant", content: t.answer.slice(0, HISTORY_ANSWER_CAP) },
  ]);

  try {
    const res = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "x-api-key": config.anthropicApiKey,
        "anthropic-version": ANTHROPIC_VERSION,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: config.anthropicModel,
        max_tokens: 4096,
        system: COPILOT_SYSTEM_PROMPT,
        messages: [
          ...historyMessages,
          {
            role: "user",
            content:
              "Context JSON:\n" +
              JSON.stringify(compactContext) +
              "\n\nQuestion: " +
              question,
          },
        ],
      }),
      signal: AbortSignal.timeout(ANTHROPIC_TIMEOUT_MS),
    });

    if (res.status !== 200) {
      console.error(
        `[copilot] Claude fallback got HTTP ${res.status}; using deterministic answer`,
      );
      return fallback;
    }

    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = (data.content ?? [])
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("")
      .trim();
    if (!text) {
      console.error(
        "[copilot] Claude fallback returned no text; using deterministic answer",
      );
      return fallback;
    }
    return { question, answer: text, source: "claude", cited_txn_ids: [] };
  } catch (err) {
    console.error("[copilot] Claude fallback failed; using deterministic answer:", err);
    return fallback;
  }
}
