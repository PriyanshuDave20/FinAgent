/**
 * RECOMMEND node — per-exception actionable recommendations.
 * Port of backend/app/agent/nodes/recommend_actions.py.
 *
 * Fix vs Python: the Python version dereferenced `exc.bank_txn.amount` for
 * every severity before the null guards, crashing on ERP-only exceptions;
 * here the amount is guarded ("N/A").
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import { formatAmount, type Recommendation } from "@/lib/models/reconciliation";
import { getStep } from "@/lib/models/workflow";
import { nowIso } from "@/lib/dates";

export function makeRecommendActionsNode() {
  return (state: AgentState): AgentStateUpdate => {
    const workflow = state.workflow;
    if (workflow) {
      const step = getStep(workflow, "recommend");
      if (step) step.status = "running";
    }

    const exceptions = state.exceptions ?? [];
    const recommendations: Recommendation[] = [];

    for (const exc of exceptions) {
      // Python crashed here when bank_txn was null (ERP-only exceptions);
      // use "N/A" to keep the templates intact.
      const amount = exc.bank_txn ? formatAmount(exc.bank_txn.amount) : "N/A";

      let action: string;
      let priority: string;
      if (exc.severity === "critical") {
        action = `URGENT: Review $${amount} transaction immediately - ${exc.reason}`;
        priority = "immediate";
      } else if (exc.severity === "high") {
        action = `Review $${amount} transaction today - ${exc.reason}`;
        priority = "today";
      } else if (exc.severity === "medium") {
        action = `Review $${amount} transaction this week - ${exc.reason}`;
        priority = "this_week";
      } else {
        action = `Review $${amount} transaction - ${exc.reason}`;
        priority = "next_week";
      }

      if (exc.bank_txn && exc.erp_entries.length === 0) {
        action += ". Likely missing ERP entry - check AP/AR for this vendor.";
      } else if (!exc.bank_txn && exc.erp_entries.length > 0) {
        action += ". Likely missing bank transaction - check if payment cleared.";
      }

      if (exc.match_results.length > 0) {
        const mr = exc.match_results[0];
        if (mr.suggested_action === "investigate") {
          action +=
            " Suggested: Pull bank statement and ERP record for side-by-side comparison.";
        }
      }

      recommendations.push({
        exception_id: exc.id,
        action,
        priority,
        severity: exc.severity,
        amount,
        counterparty: exc.bank_txn?.counterparty ?? "N/A",
      });
    }

    if (workflow) {
      const step = getStep(workflow, "recommend");
      if (step) {
        step.status = "completed";
        step.output_data = { recommendations_count: recommendations.length };
      }
    }

    console.log(`recommendations_generated count=${recommendations.length}`);

    return {
      recommendations,
      workflow,
      updated_at: nowIso(),
    };
  };
}
