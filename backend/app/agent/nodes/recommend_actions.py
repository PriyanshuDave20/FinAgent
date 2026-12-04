from typing import Dict, Any, List
from app.agent.state import AgentState
from app.models.reconciliation import ExceptionItem
from app.models.workflow import StepStatus
import structlog

log = structlog.get_logger()


def recommend_actions_node(state: AgentState) -> AgentState:
    workflow = state.get("workflow")
    if workflow:
        step = workflow.get_step("recommend")
        if step:
            step.status = StepStatus.RUNNING

    exceptions = state.get("exceptions", [])
    recommendations = []

    for exc in exceptions:
        if exc.severity == "critical":
            action = f"URGENT: Review ${exc.bank_txn.amount} transaction immediately - {exc.reason}"
            priority = "immediate"
        elif exc.severity == "high":
            action = f"Review ${exc.bank_txn.amount} transaction today - {exc.reason}"
            priority = "today"
        elif exc.severity == "medium":
            action = f"Review ${exc.bank_txn.amount} transaction this week - {exc.reason}"
            priority = "this_week"
        else:
            action = f"Review ${exc.bank_txn.amount} transaction - {exc.reason}"
            priority = "next_week"

        if exc.bank_txn and not exc.erp_entries:
            action += ". Likely missing ERP entry - check AP/AR for this vendor."
        elif not exc.bank_txn and exc.erp_entries:
            action += ". Likely missing bank transaction - check if payment cleared."

        if exc.match_results:
            mr = exc.match_results[0]
            if mr.suggested_action == "investigate":
                action += " Suggested: Pull bank statement and ERP record for side-by-side comparison."

        recommendations.append({
            "exception_id": exc.id,
            "action": action,
            "priority": priority,
            "severity": exc.severity,
            "amount": str(exc.bank_txn.amount) if exc.bank_txn else "N/A",
            "counterparty": exc.bank_txn.counterparty if exc.bank_txn else "N/A",
        })

    if workflow:
        step = workflow.get_step("recommend")
        if step:
            step.status = StepStatus.COMPLETED
            step.output_data = {"recommendations_count": len(recommendations)}

    log.info("recommendations_generated", count=len(recommendations))

    return {
        "recommendations": recommendations,
        "workflow": workflow,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

from datetime import datetime, timezone
