from typing import Protocol, Optional, Any
from app.models.workflow import WorkflowState


class MemoryInterface(Protocol):
    """Protocol for workflow memory backends."""

    def save_workflow(self, workflow: WorkflowState) -> None:
        ...

    def get_workflow(self, workflow_id: str) -> Optional[WorkflowState]:
        ...

    def list_workflows(self) -> list[WorkflowState]:
        ...

    def set_long_term(self, key: str, value: Any) -> None:
        """Store long-term memory (learned patterns, rules)."""
        ...

    def get_long_term(self, key: str) -> Optional[Any]:
        """Retrieve long-term memory."""
        ...

    def append_long_term_list(self, key: str, value: Any) -> None:
        """Append to a list in long-term memory."""
        ...

    def get_long_term_list(self, key: str) -> list[Any]:
        """Get a list from long-term memory."""
        ...
