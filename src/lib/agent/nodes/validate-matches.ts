/**
 * VALIDATE node — bounded revision loop controller.
 * Port of backend/app/agent/nodes/validate_matches.py.
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import type { ValidationInfo } from "@/lib/models/reconciliation";
import { getStep, needsReview } from "@/lib/models/workflow";
import { nowIso } from "@/lib/dates";

function pct(rate: number): string {
  // Python f"{x:.1%}" → "70.0%"
  return `${(rate * 100).toFixed(1)}%`;
}

export function makeValidateMatchesNode() {
  return (state: AgentState): AgentStateUpdate => {
    const workflow = state.workflow;
    if (workflow) {
      const step = getStep(workflow, "validate");
      if (step) step.status = "running";
    }

    const matchRate = state.match_rate ?? 0.0;
    const targetRate = state.target_match_rate ?? 0.9;
    const revisionCount = state.revision_count ?? 0;
    const maxRevisions = state.max_revisions ?? 3;
    const matchResults = state.match_results ?? [];

    const highConf = matchResults.filter((r) => r.confidence_level === "high").length;
    const mediumConf = matchResults.filter((r) => r.confidence_level === "medium").length;
    const lowConf = matchResults.filter((r) => r.confidence_level === "low").length;
    const noMatch = matchResults.filter((r) => r.confidence_level === "no_match").length;

    const validation: ValidationInfo = {
      match_rate: matchRate,
      target_rate: targetRate,
      high_confidence: highConf,
      medium_confidence: mediumConf,
      low_confidence: lowConf,
      no_match: noMatch,
      meets_target: matchRate >= targetRate,
      revision_count: revisionCount,
      max_revisions: maxRevisions,
      can_revise: revisionCount < maxRevisions && matchRate < targetRate,
    };

    let nextAction: "revise" | "complete";
    let reason: string;

    if (matchRate >= targetRate) {
      nextAction = "complete";
      reason = `Match rate ${pct(matchRate)} meets target ${pct(targetRate)}`;
    } else if (revisionCount >= maxRevisions) {
      nextAction = "complete";
      reason = `Max revisions (${maxRevisions}) reached. Match rate: ${pct(matchRate)}`;
      if (workflow) {
        needsReview(
          workflow,
          `Max revisions reached. Manual review needed for ${noMatch} unmatched items.`,
        );
      }
    } else {
      nextAction = "revise";
      reason = `Match rate ${pct(matchRate)} below target ${pct(targetRate)}. Revision ${revisionCount + 1}/${maxRevisions}.`;
    }

    if (workflow) {
      const step = getStep(workflow, "validate");
      if (step) {
        step.status = "completed";
        step.output_data = validation as unknown as Record<string, unknown>;
      }
    }

    console.log(
      `validation_completed next_action=${nextAction} match_rate=${matchRate} revision=${revisionCount}`,
    );

    return {
      validation,
      next_action: nextAction,
      validation_reason: reason,
      workflow,
      updated_at: nowIso(),
    };
  };
}
