from typing import Dict, Any, List
from uuid import uuid4
from app.agent.state import AgentState
from app.models.reconciliation import ExceptionItem, MatchResult
from app.models.workflow import StepStatus
import structlog

log = structlog.get_logger()


def detect_exceptions_node(state: AgentState) -> AgentState:
    workflow = state.get("workflow")
    if workflow:
        step = workflow.get_step("exceptions")
        if step:
            step.status = StepStatus.RUNNING

    match_results = state.get("match_results", [])
    job_id = state.get("job_id", "")
    bank_txns = {txn.id: txn for txn in state.get("bank_transactions", [])}
    erp_entries = {erp.id: erp for erp in state.get("erp_entries", [])}

    exceptions = []

    for result in match_results:
        if result.confidence_level.value in ("no_match", "low"):
            bank_txn = bank_txns.get(result.bank_txn_id) if result.bank_txn_id else None
            erp_list = [erp_entries[eid] for eid in result.erp_entry_ids if eid in erp_entries]

            severity = "high" if result.confidence_level.value == "no_match" else "medium"
            if bank_txn and abs(bank_txn.amount) > 10000:
                severity = "critical"
            elif bank_txn and abs(bank_txn.amount) > 5000:
                severity = "high"

            reason = result.explanation
            if result.confidence_level.value == "no_match":
                if result.bank_txn_id and not result.erp_entry_ids:
                    reason = f"Bank transaction has no ERP match: {bank_txn.description} (${bank_txn.amount})"
                elif not result.bank_txn_id and result.erp_entry_ids:
                    reason = f"ERP entry has no bank match: {erp_list[0].description} (${erp_list[0].amount})"

            exception = ExceptionItem(
                id=str(uuid4()),
                job_id=job_id,
                bank_txn=bank_txn,
                erp_entries=erp_list,
                match_results=[result],
                reason=reason,
                severity=severity,
                status="open",
            )
            exceptions.append(exception)

    severity_order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    exceptions.sort(key=lambda e: (severity_order.get(e.severity, 99), -abs(e.bank_txn.amount) if e.bank_txn else 0))

    if workflow:
        step = workflow.get_step("exceptions")
        if step:
            step.status = StepStatus.COMPLETED
            step.output_data = {
                "total_exceptions": len(exceptions),
                "critical": sum(1 for e in exceptions if e.severity == "critical"),
                "high": sum(1 for e in exceptions if e.severity == "high"),
                "medium": sum(1 for e in exceptions if e.severity == "medium"),
                "low": sum(1 for e in exceptions if e.severity == "low"),
            }

    log.info("exceptions_detected", count=len(exceptions))

    return {
        "exceptions": exceptions,
        "workflow": workflow,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

from datetime import datetime, timezone
