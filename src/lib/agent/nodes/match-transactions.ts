/**
 * MATCH node — the core matching algorithm.
 * Port of backend/app/agent/nodes/match_transactions.py, verbatim including
 * the scoring tiers, confidence mapping, and explanation formats.
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import {
  EPS,
  formatAmount,
  type BankTransaction,
  type ConfidenceLevel,
  type ERPEntry,
  type MatchResult,
  type MatchRule,
} from "@/lib/models/reconciliation";
import { getStep } from "@/lib/models/workflow";
import { diffDays, nowIso } from "@/lib/dates";

const DEFAULT_RULES: Array<Pick<MatchRule, "name" | "description" | "field_weights" | "threshold">> = [
  {
    name: "exact_match",
    description: "Exact match on amount, date, and reference",
    field_weights: { amount: 0.4, date: 0.3, reference: 0.2, counterparty: 0.1 },
    threshold: 0.95,
  },
  {
    name: "fuzzy_match",
    description: "Fuzzy match allowing 1-day date diff and description similarity",
    field_weights: { amount: 0.5, date: 0.2, description: 0.2, counterparty: 0.1 },
    threshold: 0.8,
  },
  {
    name: "amount_only",
    description: "Match by amount only for high-volume recurring",
    field_weights: { amount: 1.0 },
    threshold: 0.7,
  },
];

export function makeMatchTransactionsNode() {
  return (state: AgentState): AgentStateUpdate => {
    const workflow = state.workflow;
    if (workflow) {
      const step = getStep(workflow, "match");
      if (step) step.status = "running";
    }

    const bankTxns = state.bank_transactions ?? [];
    const erpEntries = state.erp_entries ?? [];

    let rules: MatchRule[] = (state.match_rules ?? []).length
      ? (state.match_rules as MatchRule[])
      : DEFAULT_RULES.map((r) => ({
          id: crypto.randomUUID(),
          enabled: true,
          ...r,
        }));

    const matchResults: MatchResult[] = [];
    const erpMatched = new Set<string>();

    for (const txn of bankTxns) {
      let bestMatch: ERPEntry | null = null;
      let bestScore = 0.0;
      let bestRule: MatchRule | null = null;
      let bestMatched: string[] = [];
      let bestUnmatched: string[] = [];

      for (const rule of rules) {
        if (!rule.enabled) continue;

        for (const erp of erpEntries) {
          if (erpMatched.has(erp.id)) continue;

          const [score, matched, unmatched] = calculateMatchScore(txn, erp, rule);

          if (score > bestScore && score >= rule.threshold) {
            bestScore = score;
            bestMatch = erp;
            bestRule = rule;
            bestMatched = matched;
            bestUnmatched = unmatched;
          }
        }
      }

      if (bestMatch && bestRule) {
        erpMatched.add(bestMatch.id);
        const confidenceLevel = scoreToConfidence(bestScore);
        const explanation = generateExplanation(
          txn,
          bestMatch,
          bestRule,
          bestMatched,
          bestUnmatched,
        );
        matchResults.push({
          bank_txn_id: txn.id,
          erp_entry_ids: [bestMatch.id],
          confidence: bestScore,
          confidence_level: confidenceLevel,
          matched_fields: bestMatched,
          unmatched_fields: bestUnmatched,
          rule_id: bestRule.id,
          explanation,
          suggested_action:
            confidenceLevel === "high" ? "auto_reconcile" : "review",
          created_at: nowIso(),
        });
      } else {
        matchResults.push({
          bank_txn_id: txn.id,
          erp_entry_ids: [],
          confidence: 0.0,
          confidence_level: "no_match",
          matched_fields: [],
          unmatched_fields: ["amount", "date", "description", "reference"],
          rule_id: null,
          explanation: `No matching ERP entry found for ${txn.description} ($${formatAmount(txn.amount)})`,
          suggested_action: "investigate",
          created_at: nowIso(),
        });
      }
    }

    // Orphan ERP sweep: entries never matched to any bank transaction
    for (const erp of erpEntries) {
      if (!erpMatched.has(erp.id)) {
        matchResults.push({
          bank_txn_id: "",
          erp_entry_ids: [erp.id],
          confidence: 0.0,
          confidence_level: "no_match",
          matched_fields: [],
          unmatched_fields: ["amount", "date", "description", "reference"],
          rule_id: null,
          explanation: `No matching bank transaction for ERP entry ${erp.description} ($${formatAmount(erp.amount)})`,
          suggested_action: "investigate",
          created_at: nowIso(),
        });
      }
    }

    const totalBank = bankTxns.length;
    const matchedBank = matchResults.filter(
      (r) => r.bank_txn_id && r.erp_entry_ids.length > 0,
    ).length;
    const matchRate = totalBank > 0 ? matchedBank / totalBank : 0.0;

    if (workflow) {
      const step = getStep(workflow, "match");
      if (step) {
        step.status = "completed";
        step.output_data = { match_rate: matchRate, total_matches: matchedBank };
      }
    }

    console.log(
      `matching_completed match_rate=${matchRate} total_bank=${totalBank} matched=${matchedBank}`,
    );

    return {
      match_rules: rules,
      match_results: matchResults,
      match_rate: matchRate,
      workflow,
      updated_at: nowIso(),
    };
  };
}

/**
 * Weighted field scoring — ported 1:1 from Python `_calculate_match_score`.
 * Returns [score, matched_fields, unmatched_fields].
 */
export function calculateMatchScore(
  txn: BankTransaction,
  erp: ERPEntry,
  rule: Pick<MatchRule, "field_weights">,
): [number, string[], string[]] {
  const weights = rule.field_weights;
  const scores: Record<string, number> = {};
  const matched: string[] = [];
  const unmatched: string[] = [];

  if ("amount" in weights) {
    const diff = Math.abs(txn.amount - erp.amount);
    if (diff === 0) {
      scores["amount"] = 1.0;
      matched.push("amount");
    } else if (diff <= 0.01 + EPS) {
      scores["amount"] = 0.95;
      matched.push("amount");
    } else if (diff <= 1.0 + EPS) {
      scores["amount"] = 0.7;
      matched.push("amount");
      unmatched.push("amount_exact");
    } else {
      scores["amount"] = 0.0;
      unmatched.push("amount");
    }
  }

  if ("date" in weights) {
    const dateDiff = Math.abs(diffDays(txn.date, erp.date));
    if (dateDiff === 0) {
      scores["date"] = 1.0;
      matched.push("date");
    } else if (dateDiff <= 1) {
      scores["date"] = 0.8;
      matched.push("date");
      unmatched.push("date_exact");
    } else if (dateDiff <= 3) {
      scores["date"] = 0.5;
      unmatched.push("date");
    } else {
      scores["date"] = 0.0;
      unmatched.push("date");
    }
  }

  if ("reference" in weights && txn.reference && erp.reference) {
    if (txn.reference === erp.reference) {
      scores["reference"] = 1.0;
      matched.push("reference");
    } else if (
      txn.reference.includes(erp.reference) ||
      erp.reference.includes(txn.reference)
    ) {
      scores["reference"] = 0.7;
      matched.push("reference");
    } else {
      scores["reference"] = 0.0;
      unmatched.push("reference");
    }
  } else if ("reference" in weights) {
    scores["reference"] = 0.0;
    unmatched.push("reference");
  }

  if ("counterparty" in weights && txn.counterparty && erp.counterparty) {
    const txnCp = txn.counterparty.toLowerCase();
    const erpCp = erp.counterparty.toLowerCase();
    if (txnCp === erpCp) {
      scores["counterparty"] = 1.0;
      matched.push("counterparty");
    } else if (txnCp.includes(erpCp) || erpCp.includes(txnCp)) {
      scores["counterparty"] = 0.7;
      matched.push("counterparty");
    } else {
      scores["counterparty"] = 0.0;
      unmatched.push("counterparty");
    }
  } else if ("counterparty" in weights) {
    scores["counterparty"] = 0.0;
    unmatched.push("counterparty");
  }

  if ("description" in weights) {
    const txnWords = new Set(txn.description.toLowerCase().split(/\s+/).filter(Boolean));
    const erpWords = new Set(erp.description.toLowerCase().split(/\s+/).filter(Boolean));
    if (txnWords.size > 0 && erpWords.size > 0) {
      let intersection = 0;
      for (const w of txnWords) if (erpWords.has(w)) intersection++;
      const union = new Set([...txnWords, ...erpWords]).size;
      const overlap = intersection / union;
      scores["description"] = overlap;
      if (overlap > 0.5) matched.push("description");
      else unmatched.push("description");
    } else {
      scores["description"] = 0.0;
      unmatched.push("description");
    }
  }

  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
  if (totalWeight === 0) {
    return [0.0, matched, unmatched];
  }

  let weightedSum = 0;
  for (const [k, v] of Object.entries(weights)) {
    weightedSum += (scores[k] ?? 0) * v;
  }
  return [weightedSum / totalWeight, matched, unmatched];
}

export function scoreToConfidence(score: number): ConfidenceLevel {
  if (score >= 0.95) return "high";
  if (score >= 0.85) return "medium";
  if (score >= 0.7) return "low";
  return "no_match";
}

function generateExplanation(
  txn: BankTransaction,
  erp: ERPEntry,
  rule: Pick<MatchRule, "name">,
  matched: string[],
  unmatched: string[],
): string {
  const parts = [`Matched via rule '${rule.name}'`];
  if (matched.length) parts.push(`Matched fields: ${matched.join(", ")}`);
  if (unmatched.length) parts.push(`Differences: ${unmatched.join(", ")}`);
  parts.push(
    `Bank: ${txn.description} ($${formatAmount(txn.amount)}) on ${txn.date}`,
  );
  parts.push(
    `ERP: ${erp.description} ($${formatAmount(erp.amount)}) on ${erp.date}`,
  );
  return parts.join("; ");
}
