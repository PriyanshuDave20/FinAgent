from datetime import datetime, timezone
from typing import Dict, Any
from app.agent.state import AgentState
from app.models.workflow import WorkflowState, WorkflowStep, StepStatus
from app.memory.interface import MemoryInterface
import structlog

log = structlog.get_logger()


def initialize_node(
    state: AgentState,
    memory: MemoryInterface,
    job_id: str,
    goal: str,
) -> AgentState:
    """Initialize the reconciliation workflow."""

    # Create workflow state
    workflow = WorkflowState(
        job_id=job_id,
        name=f"Reconciliation: {job_id[:8]}",
        goal=goal,
        steps=[
            WorkflowStep(name="extract_bank", description="Extract transactions from bank statements"),
            WorkflowStep(name="extract_erp", description="Fetch entries from ERP system"),
            WorkflowStep(name="match", description="Match bank transactions to ERP entries"),
            WorkflowStep(name="validate", description="Validate match quality and completeness"),
            WorkflowStep(name="revise", description="Revise matching rules if needed (bounded)"),
            WorkflowStep(name="exceptions", description="Detect and categorize exceptions"),
            WorkflowStep(name="report", description="Generate reconciliation report"),
            WorkflowStep(name="recommend", description="Recommend actions for exceptions"),
        ],
        context={"job_id": job_id, "goal": goal},
    )

    # Load long-term memory (learned patterns)
    long_term = {
        "learned_rules": memory.get_long_term_list("learned_match_rules"),
        "merchant_categories": memory.get_long_term("merchant_categories") or {},
        "entity_patterns": memory.get_long_term("entity_patterns") or {},
    }

    log.info("workflow_initialized", job_id=job_id, goal=goal)

    return {
        "workflow": workflow,
        "revision_count": 0,
        "max_revisions": 3,
        "target_match_rate": 0.90,
        "match_rate": 0.0,
        "context": {"job_id": job_id, "goal": goal},
        "memory": {},
        "long_term_memory": long_term,
        "errors": [],
        "needs_human_review": False,
        "review_reason": "",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
