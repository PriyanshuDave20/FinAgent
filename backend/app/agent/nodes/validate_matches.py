from typing import Dict, Any
from app.agent.state import AgentState
from app.models.workflow import StepStatus
import structlog

log = structlog.get_logger()


def validate_matches_node(state: AgentState) -> AgentState:
    workflow = state.get("workflow")
    if workflow:
        step = workflow.get_step("validate")
        if step:
            step.status = StepStatus.RUNNING

    match_rate = state.get("match_rate", 0.0)
    target_rate = state.get("target_match_rate", 0.90)
    revision_count = state.get("revision_count", 0)
    max_revisions = state.get("max_revisions", 3)
    match_results = state.get("match_results", [])

    high_conf = sum(1 for r in match_results if r.confidence_level.value == "high")
    medium_conf = sum(1 for r in match_results if r.confidence_level.value == "medium")
    low_conf = sum(1 for r in match_results if r.confidence_level.value == "low")
    no_match = sum(1 for r in match_results if r.confidence_level.value == "no_match")

    validation = {
        "match_rate": match_rate,
        "target_rate": target_rate,
        "high_confidence": high_conf,
        "medium_confidence": medium_conf,
        "low_confidence": low_conf,
        "no_match": no_match,
        "meets_target": match_rate >= target_rate,
        "revision_count": revision_count,
        "max_revisions": max_revisions,
        "can_revise": revision_count < max_revisions and match_rate < target_rate,
    }

    if match_rate >= target_rate:
        next_action = "complete"
        reason = f"Match rate {match_rate:.1%} meets target {target_rate:.1%}"
    elif revision_count >= max_revisions:
        next_action = "complete"
        reason = f"Max revisions ({max_revisions}) reached. Match rate: {match_rate:.1%}"
        if workflow:
            workflow.needs_review(f"Max revisions reached. Manual review needed for {no_match} unmatched items.")
    else:
        next_action = "revise"
        reason = f"Match rate {match_rate:.1%} below target {target_rate:.1%}. Revision {revision_count + 1}/{max_revisions}."

    if workflow:
        step = workflow.get_step("validate")
        if step:
            step.status = StepStatus.COMPLETED
            step.output_data = validation

    log.info("validation_completed", next_action=next_action, match_rate=match_rate, revision=revision_count)

    return {
        "validation": validation,
        "next_action": next_action,
        "validation_reason": reason,
        "workflow": workflow,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

from datetime import datetime, timezone
