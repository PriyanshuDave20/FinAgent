from typing import Any, Dict, List, Optional, TypedDict
from app.models.reconciliation import (
    BankTransaction,
    ERPEntry,
    MatchResult,
    ReconciliationJob,
    ReconciliationReport,
    ExceptionItem,
    MatchRule,
)
from app.models.workflow import WorkflowState


class AgentState(TypedDict):
    """State passed through the reconciliation agent graph."""

    # Input
    job_id: str
    goal: str

    # Workflow tracking
    workflow: Optional[WorkflowState]

    # Reconciliation job
    reconciliation_job: Optional[ReconciliationJob]

    # Extracted data
    bank_transactions: List[BankTransaction]
    erp_entries: List[ERPEntry]

    # Matching
    match_rules: List[MatchRule]
    match_results: List[MatchResult]

    # Results
    exceptions: List[ExceptionItem]
    report: Optional[ReconciliationReport]

    # Iteration control (bounded revision)
    revision_count: int
    max_revisions: int
    match_rate: float
    target_match_rate: float

    # Context & memory
    context: Dict[str, Any]
    memory: Dict[str, Any]
    long_term_memory: Dict[str, Any]

    # Error handling
    errors: List[str]
    needs_human_review: bool
    review_reason: str

    # Metadata
    created_at: str
    updated_at: str
