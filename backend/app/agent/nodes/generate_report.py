from typing import Dict, Any, List
from app.agent.state import AgentState
from app.models.reconciliation import ReconciliationReport, ReconciliationJob, MatchResult, MatchRule
from app.models.workflow import StepStatus
import structlog

log = structlog.get_logger()


def generate_report_node(state: AgentState) -> AgentState:
    workflow = state.get("workflow")
    if workflow:
        step = workflow.get_step("report")
        if step:
            step.status = StepStatus.RUNNING

    job_id = state.get("job_id", "")
    match_results = state.get("match_results", [])
    exceptions = state.get("exceptions", [])
    bank_txns = state.get("bank_transactions", [])
    erp_entries = state.get("erp_entries", [])
    match_rules = state.get("match_rules", [])
    reconciliation_job = state.get("reconciliation_job")
    validation = state.get("validation", {})
    learned_patterns = state.get("learned_patterns", [])

    total_bank = len(bank_txns)
    total_erp = len(erp_entries)
    matched = sum(1 for r in match_results if r.bank_txn_id and r.erp_entry_ids)
    match_rate = matched / total_bank if total_bank > 0 else 0.0

    high_conf = sum(1 for r in match_results if r.confidence_level.value == "high")
    medium_conf = sum(1 for r in match_results if r.confidence_level.value == "medium")
    low_conf = sum(1 for r in match_results if r.confidence_level.value == "low")
    no_match = sum(1 for r in match_results if r.confidence_level.value == "no_match")

    rule_performance = {}
    for rule in match_rules:
        rule_matches = [r for r in match_results if r.rule_id == rule.id]
        rule_performance[rule.name] = {
            "matches": len(rule_matches),
            "avg_confidence": sum(r.confidence for r in rule_matches) / len(rule_matches) if rule_matches else 0,
            "threshold": rule.threshold,
        }

    recommendations = []
    if match_rate < 0.90:
        recommendations.append(f"Match rate ({match_rate:.1%}) below 90% target. Review {no_match} unmatched items.")
    if no_match > total_bank * 0.1:
        recommendations.append(f"High unmatched rate ({no_match}/{total_bank}). Consider adding more ERP data sources.")
    if learned_patterns:
        recommendations.append(f"Learned {len(learned_patterns)} new matching patterns: {', '.join(learned_patterns)}")
    if len(exceptions) > 20:
        recommendations.append(f"Large exception queue ({len(exceptions)}). Consider batch review workflow.")

    summary = {
        "period": f"{reconciliation_job.period_start} to {reconciliation_job.period_end}" if reconciliation_job else "N/A",
        "account": reconciliation_job.account_id if reconciliation_job else "N/A",
        "entity": reconciliation_job.entity if reconciliation_job else "N/A",
        "total_bank_transactions": total_bank,
        "total_erp_entries": total_erp,
        "auto_matched": matched,
        "match_rate": f"{match_rate:.1%}",
        "high_confidence": high_conf,
        "medium_confidence": medium_conf,
        "low_confidence": low_conf,
        "exceptions": len(exceptions),
        "revision_loops": validation.get("revision_count", 0),
    }

    report = ReconciliationReport(
        job_id=job_id,
        period_start=reconciliation_job.period_start if reconciliation_job else None,
        period_end=reconciliation_job.period_end if reconciliation_job else None,
        account_id=reconciliation_job.account_id if reconciliation_job else "",
        entity=reconciliation_job.entity if reconciliation_job else None,
        summary=summary,
        match_rate=match_rate,
        exceptions=exceptions,
        rule_performance=rule_performance,
        recommendations=recommendations,
        audit_trail=[{"step": s.name, "status": s.status.value, "output": s.output_data} for s in workflow.steps] if workflow else [],
    )

    if workflow:
        step = workflow.get_step("report")
        if step:
            step.status = StepStatus.COMPLETED
            step.output_data = {"report_generated": True, "match_rate": match_rate}

    log.info("report_generated", job_id=job_id, match_rate=match_rate, exceptions=len(exceptions))

    return {
        "report": report,
        "workflow": workflow,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

from datetime import datetime, timezone
