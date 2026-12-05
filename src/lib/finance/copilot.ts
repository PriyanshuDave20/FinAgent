/**
 * Deterministic copilot engine — rule-based Q&A over a finished finance job's
 * payloads (transactions, detection report, cash-flow summary, tax plan).
 *
 * Pure function, no I/O, no network: every answer is computed from the
 * structured context by keyword matching over the (lowercased) question, so
 * the same input always yields the same answer. Intents, first match wins:
 *
 *   1. category/merchant spend   6. top merchants      11. help/fallback
 *   2. income                    7. taxes
 *   3. subscriptions             8. cash flow/forecast
 *   4. duplicates                9. deductions
 *   5. unusual charges          10. transaction summary
 *
 * The route (api/finance/jobs/[jobId]/copilot) may optionally upgrade the
 * fallback/help answer to a Claude call (source "claude"); everything
 * produced here is source "deterministic".
 */
import { normalizeMerchant } from "@/lib/finance/detect";
import type {
  CashFlowSummary,
  CopilotAnswer,
  DetectionReport,
  FinanceTransaction,
  TaxPlan,
} from "@/lib/models/finance";

/** Every fallback/help answer starts with this sentence (the route keys the
 *  optional Claude fallback off it). */
export const COPILOT_FALLBACK_PREFIX = "I can answer questions about this job's data.";

const HELP_TEXT =
  COPILOT_FALLBACK_PREFIX +
  " Try: 'How much did I spend on software?', 'What are my subscriptions?', " +
  "'Show duplicates', 'How much should I set aside for taxes?', " +
  "'What's my cash flow forecast?', 'What can I deduct?'";

/** True when an answer is the deterministic fallback/help menu. */
export function isFallbackAnswer(answer: string): boolean {
  return answer.startsWith(COPILOT_FALLBACK_PREFIX);
}

/** One prior question/answer exchange from the chat. The deterministic
 *  engine stays stateless (see answerCopilotQuestion) — turns exist for the
 *  route's optional Claude fallback, which replays them as message history. */
export interface CopilotTurn {
  question: string;
  answer: string;
}

// ---------------------------------------------------------------------------
// Small deterministic helpers
// ---------------------------------------------------------------------------

/** Bank-descriptor / filler words that carry no category or merchant identity. */
const NOISE_WORDS = new Set([
  "pos", "debit", "credit", "purchase", "card", "ach", "check", "chk",
  "payment", "pmt", "pymt", "withdrawal", "deposit", "autopay", "recurring",
  "transfer", "online", "pending", "sq", "tst", "xx", "xxx", "the", "and",
  "for", "with", "from", "inc", "llc", "corp", "ltd", "com", "net", "org",
  "usd", "charge", "charges",
]);

/** Categories that mean "money in" — never valid spend keywords. */
const INFLOW_CATEGORIES = /^(income|revenue|deposits?|payments? received|credits?)$/;

/** Lowercase word tokens of a string. */
function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/** "$1,234.56" (negative values render as "-$1,234.56"). */
function money(n: number): string {
  const abs = Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${n < 0 ? "-" : ""}$${abs}`;
}

/** "12.3%" */
function pct(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

/** "transaction" | "transactions" (also works for day/payment/charge/txn). */
function plural(n: number, word: string): string {
  return `${word}${n === 1 ? "" : "s"}`;
}

interface Draft {
  answer: string;
  cites: string[];
}

// ---------------------------------------------------------------------------
// Intent 1 — category / merchant spend
// ---------------------------------------------------------------------------

/** Find the category or merchant keyword the question names, if it is present
 *  in the data. Tier order (each tier longest-candidate-first): full category
 *  names, category tokens ("cloud" out of "Cloud/Hosting"), then merchant
 *  words extracted from descriptions. Returns null when the question names
 *  nothing in the data — the engine never half-matches. */
function findSpendKeyword(
  transactions: FinanceTransaction[],
  q: string,
): string | null {
  const fullNames = new Set<string>();
  const categoryTokens = new Set<string>();
  const merchantWords = new Set<string>();

  for (const t of transactions) {
    const cat = (t.category ?? "").trim().toLowerCase();
    if (cat && cat !== "uncategorized" && !INFLOW_CATEGORIES.test(cat)) {
      fullNames.add(cat);
      for (const w of words(cat)) if (w.length >= 4) categoryTokens.add(w);
    }
    if (t.is_transfer) continue;
    for (const w of words(t.description)) {
      if (w.length >= 4 && /[a-z]/.test(w) && !NOISE_WORDS.has(w)) {
        merchantWords.add(w);
      }
    }
  }

  const longestMatch = (candidates: Set<string>): string | null => {
    const hit = [...candidates]
      .sort((a, b) => b.length - a.length)
      .find((c) => q.includes(c));
    return hit ?? null;
  };
  return (
    longestMatch(fullNames) ?? longestMatch(categoryTokens) ?? longestMatch(merchantWords)
  );
}

function answerCategorySpend(
  transactions: FinanceTransaction[],
  q: string,
): Draft | null {
  if (!/(how much|spend|spent|spending|paid|cost|expense)/.test(q)) return null;
  const keyword = findSpendKeyword(transactions, q);
  if (!keyword) return null;

  const matches = transactions.filter(
    (t) =>
      t.category.toLowerCase().includes(keyword) ||
      t.description.toLowerCase().includes(keyword),
  );
  // Transfers between own accounts are never spend.
  const spends = matches.filter((t) => !t.is_transfer && t.amount < 0);
  if (spends.length === 0) {
    return {
      answer: `No spending found for "${keyword}" in this job's data.`,
      cites: [],
    };
  }

  const total = spends.reduce((s, t) => s + Math.abs(t.amount), 0);
  const ranked = [...spends].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  const biggest = ranked[0];
  return {
    answer:
      `Spent ${money(total)} on "${keyword}" across ${spends.length} ${plural(spends.length, "transaction")}.\n` +
      `• Biggest single charge: ${money(Math.abs(biggest.amount))} — ` +
      `${normalizeMerchant(biggest.description)} on ${biggest.date}`,
    cites: ranked.slice(0, 3).map((t) => t.id),
  };
}

// ---------------------------------------------------------------------------
// Intent 2 — income
// ---------------------------------------------------------------------------

function answerIncome(
  transactions: FinanceTransaction[],
  cashflow: CashFlowSummary,
): Draft {
  const inflow = transactions.filter((t) => !t.is_transfer && t.amount > 0);
  const business = inflow.filter((t) => t.sort === "business");
  const personal = inflow.filter((t) => t.sort === "personal");
  const bizTotal = business.reduce((s, t) => s + t.amount, 0);
  const personalTotal = personal.reduce((s, t) => s + t.amount, 0);
  const totalIn = inflow.reduce((s, t) => s + t.amount, 0);

  const lines = [
    "Income summary (transfers excluded):",
    `• Business income: ${money(bizTotal)} across ${business.length} ${plural(business.length, "payment")}`,
    `• Personal inflow: ${money(personalTotal)}`,
    `• Total inflow: ${money(totalIn)}`,
  ];
  if (cashflow.months.length > 0) {
    const best = cashflow.months.reduce((a, b) => (b.inflow > a.inflow ? b : a));
    lines.push(`• Best month: ${best.month} with ${money(best.inflow)} in`);
  }
  return { answer: lines.join("\n"), cites: [] };
}

// ---------------------------------------------------------------------------
// Intent 3 — subscriptions
// ---------------------------------------------------------------------------

function answerSubscriptions(detection: DetectionReport): Draft {
  const subs = detection.subscriptions;
  if (subs.length === 0) {
    return { answer: "No subscriptions detected in this job's data.", cites: [] };
  }
  const lines = [`Subscriptions (${subs.length} found):`];
  for (const s of subs) {
    lines.push(
      `• ${s.merchant} — ${money(s.monthly_amount)}/month, every ${s.cadence_days} days, ` +
        `${s.occurrences} ${plural(s.occurrences, "charge")}`,
    );
  }
  const monthly = subs.reduce((s, f) => s + f.monthly_amount, 0);
  lines.push(`Monthly subscription total: ${money(monthly)}`);
  return {
    answer: lines.join("\n"),
    cites: subs.flatMap((f) => f.txn_ids).slice(0, 12),
  };
}

// ---------------------------------------------------------------------------
// Intent 4 — duplicates
// ---------------------------------------------------------------------------

function answerDuplicates(detection: DetectionReport): Draft {
  const dups = detection.duplicates;
  if (dups.length === 0) {
    return { answer: "No duplicate charges found.", cites: [] };
  }
  const lines = [`Duplicate charges (${dups.length} found):`];
  for (const d of dups) {
    lines.push(
      `• ${d.merchant} — ${money(d.amount)} charged twice, ` +
        `${d.days_apart} ${plural(d.days_apart, "day")} apart`,
    );
  }
  const risk = dups.reduce((s, d) => s + d.amount, 0);
  lines.push(`Total at risk: ${money(risk)}`);
  return {
    answer: lines.join("\n"),
    cites: dups.flatMap((d) => d.txn_ids).slice(0, 12),
  };
}

// ---------------------------------------------------------------------------
// Intent 5 — unusual charges
// ---------------------------------------------------------------------------

function answerUnusual(detection: DetectionReport): Draft {
  const items = [...detection.unusual].sort((a, b) => b.amount - a.amount);
  if (items.length === 0) {
    return { answer: "No unusual charges found.", cites: [] };
  }
  const lines = [`Unusual charges (${items.length} found, largest first):`];
  for (const u of items) {
    lines.push(
      `• ${u.merchant} — ${money(u.amount)} vs typical ${money(u.typical_amount)} ` +
        `(${u.ratio.toFixed(1)}x)`,
    );
  }
  return { answer: lines.join("\n"), cites: items.map((u) => u.txn_id) };
}

// ---------------------------------------------------------------------------
// Intent 6 — top merchants / where the money goes
// ---------------------------------------------------------------------------

function answerTopMerchants(transactions: FinanceTransaction[]): Draft {
  const outflow = transactions.filter((t) => !t.is_transfer && t.amount < 0);
  if (outflow.length === 0) {
    return { answer: "No spending recorded in this job's data.", cites: [] };
  }
  const totalOut = outflow.reduce((s, t) => s + Math.abs(t.amount), 0);
  const groups = new Map<string, { total: number; count: number }>();
  for (const t of outflow) {
    const merchant = normalizeMerchant(t.description);
    const g = groups.get(merchant) ?? { total: 0, count: 0 };
    g.total += Math.abs(t.amount);
    g.count += 1;
    groups.set(merchant, g);
  }
  const top = [...groups.entries()]
    .map(([merchant, g]) => ({ merchant, ...g }))
    .sort((a, b) => b.total - a.total || a.merchant.localeCompare(b.merchant))
    .slice(0, 5);
  const lines = [`Top merchants by spend (share of ${money(totalOut)} total outflow):`];
  for (const g of top) {
    lines.push(`• ${g.merchant} — ${money(g.total)} (${pct(g.total / totalOut)})`);
  }
  return { answer: lines.join("\n"), cites: [] };
}

// ---------------------------------------------------------------------------
// Intent 7 — taxes
// ---------------------------------------------------------------------------

function answerTaxes(taxPlan: TaxPlan | null): Draft {
  if (!taxPlan) {
    return { answer: "Run the tax step — no plan stored yet.", cites: [] };
  }
  const lines = [
    `Tax plan for ${taxPlan.tax_year}: set aside ` +
      `${Math.round(taxPlan.suggested_rate * 100)}% of net business income ` +
      `(${money(taxPlan.estimated_net_business_income)}) → ${money(taxPlan.set_aside_amount)}.`,
  ];
  const next = taxPlan.quarterly.find((p) => p.status === "upcoming");
  if (next) {
    lines.push(
      `• Next quarterly: ${next.label} — due ${next.due_date} (${next.days_away} days away)`,
    );
  } else {
    lines.push("• No upcoming quarterly payments in the plan.");
  }
  if (taxPlan.note) lines.push(`Note: ${taxPlan.note}`);
  return { answer: lines.join("\n"), cites: [] };
}

// ---------------------------------------------------------------------------
// Intent 8 — cash flow / forecast
// ---------------------------------------------------------------------------

function answerCashFlow(cashflow: CashFlowSummary): Draft {
  if (cashflow.months.length === 0 && cashflow.forecast.length === 0) {
    return { answer: "No cash flow data available for this job yet.", cites: [] };
  }
  const lines = ["Cash flow (transfers excluded):"];
  for (const m of cashflow.months.slice(-3)) {
    lines.push(
      `• ${m.month}: net ${money(m.net)} (in ${money(m.inflow)} / out ${money(m.outflow)})`,
    );
  }
  const next = cashflow.forecast[0];
  if (next) {
    lines.push(`• Projected next month (${next.month}): net ${money(next.projected_net)}`);
  }
  lines.push(`Method: ${cashflow.method || "trend-based projection from recent months"}`);
  return { answer: lines.join("\n"), cites: [] };
}

// ---------------------------------------------------------------------------
// Intent 9 — deductions
// ---------------------------------------------------------------------------

function answerDeductions(transactions: FinanceTransaction[]): Draft {
  const ded = transactions.filter((t) => t.deductible && !t.is_transfer && t.amount < 0);
  if (ded.length === 0) {
    return { answer: "No deductions found in this job's data.", cites: [] };
  }
  const total = ded.reduce((s, t) => s + Math.abs(t.amount), 0);
  const byCategory = new Map<string, { total: number; count: number }>();
  for (const t of ded) {
    const cat = t.deduction_category ?? "uncategorized";
    const g = byCategory.get(cat) ?? { total: 0, count: 0 };
    g.total += Math.abs(t.amount);
    g.count += 1;
    byCategory.set(cat, g);
  }
  const lines = [
    `Deductions: ${money(total)} across ${ded.length} ${plural(ded.length, "transaction")}.`,
  ];
  const top = [...byCategory.entries()]
    .map(([category, g]) => ({ category, ...g }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category))
    .slice(0, 5);
  for (const c of top) {
    lines.push(`• ${c.category}: ${money(c.total)} (${c.count} ${plural(c.count, "txn")})`);
  }
  const cites = [...ded]
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
    .slice(0, 3)
    .map((t) => t.id);
  return { answer: lines.join("\n"), cites };
}

// ---------------------------------------------------------------------------
// Intent 10 — transaction count / summary
// ---------------------------------------------------------------------------

function answerSummary(transactions: FinanceTransaction[]): Draft {
  if (transactions.length === 0) {
    return { answer: "No transactions in this job yet.", cites: [] };
  }
  const counts = { business: 0, personal: 0, unresolved: 0 };
  for (const t of transactions) counts[t.sort] += 1;
  const dates = transactions.map((t) => t.date).sort();
  const net = transactions.filter((t) => !t.is_transfer).reduce((s, t) => s + t.amount, 0);
  const lines = [
    "Overview:",
    `• ${transactions.length} ${plural(transactions.length, "transaction")} ` +
      `(${counts.business} business, ${counts.personal} personal, ${counts.unresolved} unresolved)`,
    `• Window: ${dates[0]} to ${dates[dates.length - 1]}`,
    `• Net (transfers excluded): ${money(net)}`,
  ];
  return { answer: lines.join("\n"), cites: [] };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function answerCopilotQuestion(
  input: {
    transactions: FinanceTransaction[];
    detection: DetectionReport;
    cashflow: CashFlowSummary;
    taxPlan: TaxPlan | null;
  },
  question: string,
  // Prior chat turns. The deterministic engine ignores history on purpose —
  // it is stateless keyword matching over the current question only. The
  // parameter exists so callers can pass one shape to both engines; the
  // route's Claude fallback is what actually consumes the turns.
  history?: CopilotTurn[],
): CopilotAnswer {
  void history;
  const q = question.toLowerCase().trim();
  const answer = (draft: Draft): CopilotAnswer => ({
    question,
    answer: draft.answer,
    source: "deterministic",
    cited_txn_ids: draft.cites,
  });

  // 1. category / merchant spend — "How much did I spend on software?"
  const spend = answerCategorySpend(input.transactions, q);
  if (spend) return answer(spend);

  // 2. income — "How much did I make?", "revenue", "money in"
  if (/(income|revenue|money in|how much (did|do) i (make|earn))/.test(q)) {
    return answer(answerIncome(input.transactions, input.cashflow));
  }

  // 3. subscriptions — "What are my subscriptions?", recurring charges
  if (q.includes("subscription") || q.includes("recurring")) {
    return answer(answerSubscriptions(input.detection));
  }

  // 4. duplicates — "Show duplicates", "charged twice", "double charge"
  if (q.includes("duplicate") || q.includes("charged twice") || q.includes("double charge")) {
    return answer(answerDuplicates(input.detection));
  }

  // 5. unusual charges — "Any unusual spending?", "outliers", "suspicious"
  if (q.includes("unusual") || q.includes("outlier") || q.includes("suspicious")) {
    return answer(answerUnusual(input.detection));
  }

  // 6. top merchants — "Where does my money go?", "top merchant", "biggest"
  if (q.includes("biggest") || q.includes("top merchant") || q.includes("money go")) {
    return answer(answerTopMerchants(input.transactions));
  }

  // 7. taxes — "How much should I set aside for taxes?", "quarterly", "IRS"
  if (q.includes("tax") || q.includes("set aside") || q.includes("quarterly") || q.includes("irs")) {
    return answer(answerTaxes(input.taxPlan));
  }

  // 8. cash flow / forecast — "What's my cash flow forecast?", "next month"
  if (
    q.includes("cash flow") ||
    q.includes("cashflow") ||
    q.includes("forecast") ||
    q.includes("next month") ||
    q.includes("trend")
  ) {
    return answer(answerCashFlow(input.cashflow));
  }

  // 9. deductions — "What can I deduct?", "write-offs"
  if (q.includes("deduct") || q.includes("write-off") || q.includes("write off")) {
    return answer(answerDeductions(input.transactions));
  }

  // 10. transaction count / summary — "How many transactions?", "overview"
  if (q.includes("how many transactions") || q.includes("summary") || q.includes("overview")) {
    return answer(answerSummary(input.transactions));
  }

  // 11. help / fallback — everything else
  return answer({ answer: HELP_TEXT, cites: [] });
}
