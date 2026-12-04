/**
 * REPORT node — reconciliation report generation.
 * Port of backend/app/agent/nodes/generate_report.py.
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import { ReconciliationReportSchema } from "@/lib/models/reconciliation";
import { getStep } from "@/lib/models/workflow";
import { nowIso } from "@/lib/dates";

function pct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

export function makeGenerateReportNode() {
  return (state: AgentState): AgentStateUpdate => {
    const workflow = state.workflow;
    if (workflow) {
      const step = getStep(workflow, "report");
      if (step) step.status = "running";
    }

    const jobId = state.job_id ?? "";
    const matchResults = state.match_results ?? [];
    const exceptions = state.exceptions ?? [];
    const bankTxns = state.bank_transactions ?? [];
    const erpEntries = state.erp_entries ?? [];
    const matchRules = state.match_rules ?? [];
    const reconciliationJob = state.reconciliation_job;
    const validation = state.validation;
    const learnedPatterns = state.learned_patterns ?? [];

    const totalBank = bankTxns.length;
    const totalErp = erpEntries.length;
    const matched = matchResults.filter(
      (r) => r.bank_txn_id && r.erp_entry_ids.length > 0,
    ).length;
    const matchRate = totalBank > 0 ? matched / totalBank : 0.0;

    const highConf = matchResults.filter((r) => r.confidence_level === "high").length;
    const mediumConf = matchResults.filter((r) => r.confidence_level === "medium").length;
    const lowConf = matchResults.filter((r) => r.confidence_level === "low").length;
    const noMatch = matchResults.filter((r) => r.confidence_level === "no_match").length;

    const rulePerformance: Record<string, Record<string, unknown>> = {};
    for (const rule of matchRules) {
      const ruleMatches = matchResults.filter((r) => r.rule_id === rule.id);
      rulePerformance[rule.name] = {
        matches: ruleMatches.length,
        avg_confidence: ruleMatches.length
          ? ruleMatches.reduce((sum, r) => sum + r.confidence, 0) / ruleMatches.length
          : 0,
        threshold: rule.threshold,
      };
    }

    const recommendations: string[] = [];
    if (matchRate < 0.9) {
      recommendations.push(
        `Match rate (${pct(matchRate)}) below 90% target. Review ${noMatch} unmatched items.`,
      );
    }
    if (noMatch > totalBank * 0.1) {
      recommendations.push(
        `High unmatched rate (${noMatch}/${totalBank}). Consider adding more ERP data sources.`,
      );
    }
    if (learnedPatterns.length > 0) {
      recommendations.push(
        `Learned ${learnedPatterns.length} new matching patterns: ${learnedPatterns.join(", ")}`,
      );
    }
    if (exceptions.length > 20) {
      recommendations.push(
        `Large exception queue (${exceptions.length}). Consider batch review workflow.`,
      );
    }

    const summary: Record<string, unknown> = {
      period: reconciliationJob
        ? `${reconciliationJob.period_start} to ${reconciliationJob.period_end}`
        : "N/A",
      account: reconciliationJob ? reconciliationJob.account_id : "N/A",
      entity: reconciliationJob ? reconciliationJob.entity : "N/A",
      total_bank_transactions: totalBank,
      total_erp_entries: totalErp,
      auto_matched: matched,
      match_rate: pct(matchRate),
      high_confidence: highConf,
      medium_confidence: mediumConf,
      low_confidence: lowConf,
      exceptions: exceptions.length,
      revision_loops: validation ? validation.revision_count : 0,
    };

    const report = ReconciliationReportSchema.parse({
      job_id: jobId,
      period_start: reconciliationJob ? reconciliationJob.period_start : null,
      period_end: reconciliationJob ? reconciliationJob.period_end : null,
      account_id: reconciliationJob ? reconciliationJob.account_id : "",
      entity: reconciliationJob ? reconciliationJob.entity : null,
      summary,
      match_rate: matchRate,
      exceptions,
      rule_performance: rulePerformance,
      recommendations,
      audit_trail: workflow
        ? workflow.steps.map((s) => ({
            step: s.name,
            status: s.status,
            output: s.output_data,
          }))
        : [],
      generated_at: nowIso(),
    });

    if (workflow) {
      const step = getStep(workflow, "report");
      if (step) {
        step.status = "completed";
        step.output_data = { report_generated: true, match_rate: matchRate };
      }
    }

    console.log(
      `report_generated job_id=${jobId} match_rate=${matchRate} exceptions=${exceptions.length}`,
    );

    return {
      report,
      workflow,
      updated_at: nowIso(),
    };
  };
}
