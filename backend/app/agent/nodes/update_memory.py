from typing import Dict, Any, List
from app.agent.state import AgentState
from app.memory.interface import MemoryInterface
from app.models.reconciliation import MatchRule
import structlog

log = structlog.get_logger()


def update_memory_node(state: AgentState, memory: MemoryInterface) -> AgentState:
    workflow = state.get("workflow")
    if workflow:
        memory.save_workflow(workflow)

    learned_patterns = state.get("learned_patterns", [])
    match_rules = state.get("match_rules", [])
    reconciliation_job = state.get("reconciliation_job")
    match_rate = state.get("match_rate", 0.0)

    if learned_patterns:
        existing = memory.get_long_term_list("learned_patterns")
        for pattern in learned_patterns:
            if pattern not in existing:
                memory.append_long_term_list("learned_patterns", pattern)
        log.info("learned_patterns_saved", patterns=learned_patterns)

    if match_rules:
        memory.set_long_term("learned_match_rules", [
            {"name": r.name, "description": r.description, "field_weights": r.field_weights, "threshold": r.threshold}
            for r in match_rules
        ])

    if reconciliation_job:
        entity = reconciliation_job.entity or "default"
        entity_patterns = memory.get_long_term("entity_patterns") or {}
        if entity not in entity_patterns:
            entity_patterns[entity] = {"match_rates": [], "rules_used": []}
        entity_patterns[entity]["match_rates"].append(match_rate)
        entity_patterns[entity]["rules_used"].append([r.name for r in match_rules])
        if len(entity_patterns[entity]["match_rates"]) > 10:
            entity_patterns[entity]["match_rates"] = entity_patterns[entity]["match_rates"][-10:]
        memory.set_long_term("entity_patterns", entity_patterns)

    log.info("memory_updated", workflow_id=workflow.id if workflow else None)

    return {
        "memory_updated": True,
        "workflow": workflow,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

from datetime import datetime, timezone
