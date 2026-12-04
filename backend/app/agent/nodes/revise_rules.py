from typing import Dict, Any, List
from app.agent.state import AgentState
from app.models.reconciliation import MatchRule, MatchResult
from app.models.workflow import StepStatus
import structlog

log = structlog.get_logger()


def revise_rules_node(state: AgentState) -> AgentState:
    workflow = state.get("workflow")
    if workflow:
        step = workflow.get_step("revise")
        if step:
            step.status = StepStatus.RUNNING

    revision_count = state.get("revision_count", 0)
    match_results = state.get("match_results", [])
    current_rules = state.get("match_rules", [])
    long_term_memory = state.get("long_term_memory", {})

    no_match_results = [r for r in match_results if r.confidence_level.value == "no_match"]
    low_conf_results = [r for r in match_results if r.confidence_level.value == "low"]

    new_rules = []
    learned_patterns = []

    date_offsets = {}
    for r in low_conf_results:
        if "date_exact" in r.unmatched_fields and "date" in r.matched_fields:
            date_offsets["weekend_processing"] = date_offsets.get("weekend_processing", 0) + 1

    if date_offsets.get("weekend_processing", 0) >= 3:
        learned_patterns.append("weekend_date_offset")
        new_rules.append(MatchRule(
            name="weekend_offset_match",
            description="Match with 1-2 day date tolerance for weekend processing",
            field_weights={"amount": 0.6, "date": 0.2, "description": 0.15, "counterparty": 0.05},
            threshold=0.80,
        ))

    amount_diffs = {}
    for r in low_conf_results:
        if "amount_exact" in r.unmatched_fields and "amount" in r.matched_fields:
            amount_diffs["rounding"] = amount_diffs.get("rounding", 0) + 1

    if amount_diffs.get("rounding", 0) >= 3:
        learned_patterns.append("amount_rounding")
        new_rules.append(MatchRule(
            name="rounded_amount_match",
            description="Match allowing small amount differences (rounding/fees)",
            field_weights={"amount": 0.7, "date": 0.2, "counterparty": 0.1},
            threshold=0.75,
        ))

    revised_rules = current_rules + new_rules

    if workflow:
        step = workflow.get_step("revise")
        if step:
            step.status = StepStatus.COMPLETED
            step.output_data = {
                "new_rules_added": len(new_rules),
                "learned_patterns": learned_patterns,
                "total_rules": len(revised_rules),
            }

    log.info("rules_revised", revision=revision_count + 1, new_rules=len(new_rules), patterns=learned_patterns)

    return {
        "match_rules": revised_rules,
        "revision_count": revision_count + 1,
        "learned_patterns": learned_patterns,
        "workflow": workflow,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

from datetime import datetime, timezone
