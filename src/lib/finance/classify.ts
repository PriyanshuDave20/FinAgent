/**
 * Deterministic personal/business classification + deduction flagging.
 *
 * Pure rule engine (no LLM, no I/O): ordered keyword tables where the FIRST
 * keyword hit wins, in the same style as the PDF processor's
 * categorizeTransaction. Money is SIGNED per the finance contract:
 * positive = money in, negative = money out.
 *
 * Per-transaction verdicts written onto copies of the input rows:
 * - sort ("business" | "personal" | "unresolved"), sort_confidence (0..1),
 *   sort_reason (human string)
 * - deductible / deduction_category / deduction_note — deductions apply ONLY
 *   to business outflows (amount < 0); transfers and personal rows are never
 *   deductible.
 *
 * If `entity` is provided, rows whose description contains the entity name
 * get +0.1 sort_confidence (capped at 0.95).
 */
import type { FinanceTransaction } from "@/lib/models/finance";

type Sort = "business" | "personal" | "unresolved";

interface Verdict {
  sort: Sort;
  sort_confidence: number;
  sort_reason: string;
}

/**
 * One ordered keyword rule. A rule matches when any keyword is a substring of
 * the lowercased description AND (when present) the extra `require` predicate
 * also holds. The FIRST matching rule in a table wins.
 */
interface KeywordRule {
  keywords: readonly string[];
  require?: (descLower: string) => boolean;
  sort: Exclude<Sort, "unresolved">;
  confidence: number;
  /** "{kw}" is replaced with the matched keyword when present. */
  reasonTemplate: string;
}

const hasAny = (d: string, kws: readonly string[]): boolean =>
  kws.some((kw) => d.includes(kw));

// ---------------------------------------------------------------------------
// Income rules (amount > 0) — ordered, first hit wins
// ---------------------------------------------------------------------------

const INCOME_RULES: readonly KeywordRule[] = [
  {
    keywords: ["invoice", "client", "consulting", "payment for", "project", "retainer"],
    sort: "business",
    confidence: 0.9,
    reasonTemplate: 'Income matched business keyword "{kw}" — business income.',
  },
  {
    keywords: ["interest", "dividend", "refund", "rebate"],
    sort: "personal",
    confidence: 0.85,
    reasonTemplate:
      "Personal income (interest/dividend/refund/rebate) — not business income.",
  },
];

// ---------------------------------------------------------------------------
// Expense rules (amount < 0) — order matters, first hit wins
// ---------------------------------------------------------------------------

/**
 * CONFLICT RULE: "rent/lease" + "office" → business; bare "rent"/"lease" →
 * personal (home rent). The office rule must be ordered before bare rent.
 */
const isOfficeRent = (d: string): boolean =>
  d.includes("office") && (d.includes("rent") || d.includes("lease"));

const BUSINESS_EXPENSE_KEYWORDS: readonly string[] = [
  "invoice", "client", "payroll", "contractor", "vendor",
  "aws", "azure", "gcp", "google workspace", "microsoft 365",
  "adobe", "figma", "slack", "notion", "zoom", "linkedin premium",
  "shopify", "stripe", "godaddy", "namecheap",
  "legal", "attorney", "cpa", "accountant", "bookkeep", "consulting",
  "facebook ads", "instagram ads", "google ads", "linkedin ads", "mailchimp",
  "business insurance", "liability insurance",
  "conference", "udemy", "coursera",
];

const PERSONAL_EXPENSE_KEYWORDS: readonly string[] = [
  // groceries
  "kroger", "safeway", "whole foods", "trader joe", "aldi", "publix", "walmart",
  // netflix-style streaming / media
  "netflix", "spotify", "hulu", "disney+", "youtube premium",
  // dining
  "starbucks", "mcdonald", "chipotle", "restaurant", "pizza", "sushi",
  "cafe", "coffee shop",
  // personal care
  "gym", "salon", "barber",
  // health
  "pharmacy", "cvs", "walgreens",
  // utilities (personal)
  "electric", "water utility",
];

const EXPENSE_RULES: readonly KeywordRule[] = [
  // CONFLICT RULE (must precede bare rent/lease): office + rent/lease → business.
  {
    keywords: ["office", "rent", "lease"],
    require: isOfficeRent,
    sort: "business",
    confidence: 0.9,
    reasonTemplate: "Office rent/lease — business workspace, not home rent.",
  },
  {
    keywords: BUSINESS_EXPENSE_KEYWORDS,
    sort: "business",
    confidence: 0.9,
    reasonTemplate: 'Expense matched business keyword "{kw}" — business expense.',
  },
  {
    keywords: PERSONAL_EXPENSE_KEYWORDS,
    sort: "personal",
    confidence: 0.85,
    reasonTemplate: 'Expense matched personal keyword "{kw}" — personal expense.',
  },
  // Bare rent/lease — after the office rule so "office rent" wins the conflict.
  {
    keywords: ["rent", "lease"],
    sort: "personal",
    confidence: 0.85,
    reasonTemplate: "Rent/lease without an office signal — treated as home rent.",
  },
];

// ---------------------------------------------------------------------------
// Fallback verdicts
// ---------------------------------------------------------------------------

const TRANSFER_VERDICT: Verdict = {
  sort: "unresolved",
  sort_confidence: 0.9,
  sort_reason: "internal transfer — excluded from income/expense analysis",
};

const NO_SIGNAL_VERDICT: Verdict = {
  sort: "unresolved",
  sort_confidence: 0.2,
  sort_reason: "no signal — review manually",
};

const INCOME_NO_SIGNAL_VERDICT: Verdict = {
  sort: "unresolved",
  sort_confidence: 0.2,
  sort_reason: "positive deposit with no business income signal — review manually",
};

// ---------------------------------------------------------------------------
// Deduction categories — only reached by business-sorted outflows; first hit wins
// ---------------------------------------------------------------------------

/** CONFLICT RULE predicate reused: office + rent/lease → home_office category. */
const MEAL_KEYWORDS: readonly string[] = [
  "restaurant", "meal", "lunch", "dinner", "breakfast", "dining",
  "food", "cafe", "pizza", "sushi",
];

/** Meals must also carry a business context word. */
const MEAL_CONTEXT_KEYWORDS: readonly string[] = [
  "client", "business", "team", "lunch", "dinner",
];

interface DeductionRule {
  category: string;
  keywords?: readonly string[];
  require?: (descLower: string) => boolean;
  note: string;
}

const DEDUCTION_RULES: readonly DeductionRule[] = [
  {
    category: "software_saas",
    keywords: [
      "aws", "azure", "gcp", "digitalocean", "cloudflare", "datadog",
      "adobe", "figma", "slack", "notion", "zoom", "google workspace",
      "microsoft 365", "dropbox", "godaddy", "namecheap",
    ],
    note: "Ordinary and necessary business software/services.",
  },
  {
    category: "home_office",
    require: isOfficeRent,
    note: "Home office or workspace rent — keep the lease; may be deductible in full or part.",
  },
  {
    category: "professional_services",
    keywords: ["legal", "attorney", "cpa", "accountant", "bookkeep", "consulting"],
    note: "Professional services for the business.",
  },
  {
    category: "advertising_marketing",
    keywords: ["facebook ads", "instagram ads", "google ads", "linkedin ads", "mailchimp", "canva"],
    note: "Advertising and marketing expense.",
  },
  {
    category: "meals",
    keywords: MEAL_KEYWORDS,
    require: (d) => hasAny(d, MEAL_CONTEXT_KEYWORDS),
    note: "Meals are generally 50% deductible — confirm with your accountant.",
  },
  {
    category: "mileage_transport",
    keywords: [
      "uber", "lyft", "taxi",
      // gas stations
      "shell", "chevron", "exxon", "bp",
      // airlines
      "delta", "united", "american airlines",
      // hotels
      "marriott", "hilton", "airbnb",
    ],
    note: "Track business vs personal miles/use — only the business portion is deductible.",
  },
  {
    category: "phone_internet",
    keywords: ["verizon", "at&t", "t-mobile", "comcast", "spectrum", "xfinity"],
    note: "Business-use percentage of the bill is deductible — keep usage records.",
  },
  {
    category: "education",
    keywords: ["udemy", "coursera", "conference", "course"],
    note: "Education that maintains or improves skills for your current business.",
  },
  {
    category: "equipment",
    keywords: ["laptop", "monitor", "desk", "printer", "apple store", "best buy"],
    note: "May qualify for Section 179 expensing — confirm with your accountant.",
  },
  {
    category: "bank_fees",
    keywords: ["fee", "charge"],
    note: "Business account fees.",
  },
  {
    category: "insurance",
    keywords: ["business insurance", "liability", "malpractice"],
    note: "Business insurance premiums.",
  },
];

// ---------------------------------------------------------------------------
// Matchers
// ---------------------------------------------------------------------------

/** First keyword hit in the rule; null when the rule does not match. */
function matchKeywordRule(d: string, rule: KeywordRule): string | null {
  const kw = rule.keywords.find((k) => d.includes(k));
  if (kw === undefined) return null;
  if (rule.require && !rule.require(d)) return null;
  return kw;
}

function applyRules(d: string, rules: readonly KeywordRule[], fallback: Verdict): Verdict {
  for (const rule of rules) {
    const kw = matchKeywordRule(d, rule);
    if (kw !== null) {
      return {
        sort: rule.sort,
        sort_confidence: rule.confidence,
        sort_reason: rule.reasonTemplate.replace("{kw}", kw),
      };
    }
  }
  return fallback;
}

function matchDeduction(d: string): DeductionRule | null {
  for (const rule of DEDUCTION_RULES) {
    const kwHit = rule.keywords ? hasAny(d, rule.keywords) : true;
    if (!kwHit) continue;
    if (rule.require && !rule.require(d)) continue;
    return rule;
  }
  return null;
}

/** +delta confidence with 2-decimal rounding, capped (entity bonus). */
function bumpConfidence(confidence: number, delta = 0.1, cap = 0.95): number {
  return Math.min(cap, Math.round((confidence + delta) * 100) / 100);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Classify a batch of transactions. Returns copies (inputs are never
 * mutated) with sort / sort_confidence / sort_reason and the deduction
 * verdicts filled in. Fully deterministic: same input → same output.
 */
export function classifyTransactions(
  txns: FinanceTransaction[],
  entity?: string | null,
): FinanceTransaction[] {
  const entityLower = entity?.trim().toLowerCase() ?? "";

  return txns.map((txn) => {
    const descLower = txn.description.toLowerCase();

    const verdict = txn.is_transfer
      ? TRANSFER_VERDICT
      : txn.amount > 0
        ? applyRules(descLower, INCOME_RULES, INCOME_NO_SIGNAL_VERDICT)
        : applyRules(descLower, EXPENSE_RULES, NO_SIGNAL_VERDICT);

    // Entity-name bonus: +0.1 confidence, capped at 0.95.
    const sort_confidence =
      entityLower && descLower.includes(entityLower)
        ? bumpConfidence(verdict.sort_confidence)
        : verdict.sort_confidence;

    // Deductions: only business outflows. Transfers sort "unresolved" and
    // personal rows never reach this branch, so they are never deductible.
    let deductible = false;
    let deduction_category: string | null = null;
    let deduction_note: string | null = null;
    if (verdict.sort === "business" && txn.amount < 0) {
      const hit = matchDeduction(descLower);
      if (hit) {
        deductible = true;
        deduction_category = hit.category;
        deduction_note = hit.note;
      }
    }

    return {
      ...txn,
      sort: verdict.sort,
      sort_confidence,
      sort_reason: verdict.sort_reason,
      deductible,
      deduction_category,
      deduction_note,
    };
  });
}
