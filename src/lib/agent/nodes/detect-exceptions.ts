/**
 * EXCEPTIONS node — exception detection with severity classification.
 * Port of backend/app/agent/nodes/detect_exceptions.py.
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import {
  EPS,
  formatAmount,
  type ExceptionItem,
  type ExceptionSeverity,
} from "@/lib/models/reconciliation";
import { getStep } from "@/lib/models/workflow";
import { nowIso } from "@/lib/dates";

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function makeDetectExceptionsNode() {
  return (state: AgentState): AgentStateUpdate => {
    const workflow = state.workflow;
    if (workflow) {
      const step = getStep(workflow, "exceptions");
      if (step) step.status = "running";
    }

    const matchResults = state.match_results ?? [];
    const jobId = state.job_id ?? "";
    const bankTxns = new Map((state.bank_transactions ?? []).map((t) => [t.id, t]));
    const erpEntries = new Map((state.erp_entries ?? []).map((e) => [e.id, e]));

    const exceptions: ExceptionItem[] = [];

    for (const result of matchResults) {
      if (result.confidence_level !== "no_match" && result.confidence_level !== "low") {
        continue;
      }

      const bankTxn = result.bank_txn_id
        ? (bankTxns.get(result.bank_txn_id) ?? null)
        : null;
      const erpList = result.erp_entry_ids
        .map((id) => erpEntries.get(id))
        .filter((e): e is NonNullable<typeof e> => Boolean(e));

      let severity: ExceptionSeverity =
        result.confidence_level === "no_match" ? "high" : "medium";
      if (bankTxn && Math.abs(bankTxn.amount) > 10000 + EPS) {
        severity = "critical";
      } else if (bankTxn && Math.abs(bankTxn.amount) > 5000 + EPS) {
        severity = "high";
      }

      let reason = result.explanation;
      if (result.confidence_level === "no_match") {
        if (result.bank_txn_id && result.erp_entry_ids.length === 0 && bankTxn) {
          reason = `Bank transaction has no ERP match: ${bankTxn.description} ($${formatAmount(bankTxn.amount)})`;
        } else if (!result.bank_txn_id && result.erp_entry_ids.length > 0 && erpList.length > 0) {
          reason = `ERP entry has no bank match: ${erpList[0].description} ($${formatAmount(erpList[0].amount)})`;
        }
      }

      exceptions.push({
        id: crypto.randomUUID(),
        job_id: jobId,
        bank_txn: bankTxn,
        erp_entries: erpList,
        match_results: [result],
        reason,
        severity,
        status: "open",
        assigned_to: null,
        resolution: null,
        resolved_at: null,
        created_at: nowIso(),
      });
    }

    // Sort: severity order, then descending amount (bank-less exceptions → 0)
    exceptions.sort((a, b) => {
      const sevA = SEVERITY_ORDER[a.severity] ?? 99;
      const sevB = SEVERITY_ORDER[b.severity] ?? 99;
      if (sevA !== sevB) return sevA - sevB;
      const amtA = a.bank_txn ? -Math.abs(a.bank_txn.amount) : 0;
      const amtB = b.bank_txn ? -Math.abs(b.bank_txn.amount) : 0;
      return amtA - amtB;
    });

    if (workflow) {
      const step = getStep(workflow, "exceptions");
      if (step) {
        step.status = "completed";
        step.output_data = {
          total_exceptions: exceptions.length,
          critical: exceptions.filter((e) => e.severity === "critical").length,
          high: exceptions.filter((e) => e.severity === "high").length,
          medium: exceptions.filter((e) => e.severity === "medium").length,
          low: exceptions.filter((e) => e.severity === "low").length,
        };
      }
    }

    console.log(`exceptions_detected count=${exceptions.length}`);

    return {
      exceptions,
      workflow,
      updated_at: nowIso(),
    };
  };
}
