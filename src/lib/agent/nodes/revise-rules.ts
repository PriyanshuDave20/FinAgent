/**
 * REVISE node — rule learning from low-confidence failures.
 * Port of backend/app/agent/nodes/revise_rules.py.
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import { MatchRuleSchema, type MatchRule } from "@/lib/models/reconciliation";
import { getStep } from "@/lib/models/workflow";
import { nowIso } from "@/lib/dates";

export function makeReviseRulesNode() {
  return (state: AgentState): AgentStateUpdate => {
    const workflow = state.workflow;
    if (workflow) {
      const step = getStep(workflow, "revise");
      if (step) step.status = "running";
    }

    const revisionCount = state.revision_count ?? 0;
    const matchResults = state.match_results ?? [];
    const currentRules = state.match_rules ?? [];

    const lowConfResults = matchResults.filter((r) => r.confidence_level === "low");

    const newRules: MatchRule[] = [];
    const learnedPatterns: string[] = [];

    // Pattern 1: 1-day date offsets (weekend processing)
    let weekendProcessing = 0;
    for (const r of lowConfResults) {
      if (r.unmatched_fields.includes("date_exact") && r.matched_fields.includes("date")) {
        weekendProcessing++;
      }
    }
    if (weekendProcessing >= 3) {
      learnedPatterns.push("weekend_date_offset");
      newRules.push(
        MatchRuleSchema.parse({
          name: "weekend_offset_match",
          description: "Match with 1-2 day date tolerance for weekend processing",
          field_weights: { amount: 0.6, date: 0.2, description: 0.15, counterparty: 0.05 },
          threshold: 0.8,
        }),
      );
    }

    // Pattern 2: small amount differences (rounding/fees)
    let rounding = 0;
    for (const r of lowConfResults) {
      if (r.unmatched_fields.includes("amount_exact") && r.matched_fields.includes("amount")) {
        rounding++;
      }
    }
    if (rounding >= 3) {
      learnedPatterns.push("amount_rounding");
      newRules.push(
        MatchRuleSchema.parse({
          name: "rounded_amount_match",
          description: "Match allowing small amount differences (rounding/fees)",
          field_weights: { amount: 0.7, date: 0.2, counterparty: 0.1 },
          threshold: 0.75,
        }),
      );
    }

    const revisedRules = [...currentRules, ...newRules];

    if (workflow) {
      const step = getStep(workflow, "revise");
      if (step) {
        step.status = "completed";
        step.output_data = {
          new_rules_added: newRules.length,
          learned_patterns: learnedPatterns,
          total_rules: revisedRules.length,
        };
      }
    }

    console.log(
      `rules_revised revision=${revisionCount + 1} new_rules=${newRules.length} patterns=${JSON.stringify(learnedPatterns)}`,
    );

    return {
      match_rules: revisedRules,
      revision_count: revisionCount + 1,
      learned_patterns: learnedPatterns,
      workflow,
      updated_at: nowIso(),
    };
  };
}
