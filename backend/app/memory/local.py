import json
from pathlib import Path
from typing import Any, Optional
from app.memory.interface import MemoryInterface
from app.models.workflow import WorkflowState
import structlog

log = structlog.get_logger()


class LocalMemory(MemoryInterface):
    """File-based local memory for development and single-instance deployment."""

    def __init__(self, data_dir: Path):
        self.data_dir = data_dir
        self.workflows_dir = data_dir / "workflows"
        self.long_term_file = data_dir / "long_term_memory.json"
        self.workflows_dir.mkdir(parents=True, exist_ok=True)
        if not self.long_term_file.exists():
            self.long_term_file.write_text("{}")

    def _load_long_term(self) -> dict:
        try:
            return json.loads(self.long_term_file.read_text())
        except Exception:
            return {}

    def _save_long_term(self, data: dict) -> None:
        self.long_term_file.write_text(json.dumps(data, indent=2, default=str))

    def save_workflow(self, workflow: WorkflowState) -> None:
        workflow.updated_at = workflow.updated_at  # keep as-is
        file_path = self.workflows_dir / f"{workflow.id}.json"
        file_path.write_text(workflow.model_dump_json(indent=2))
        log.debug("workflow_saved", workflow_id=workflow.id)

    def get_workflow(self, workflow_id: str) -> Optional[WorkflowState]:
        file_path = self.workflows_dir / f"{workflow_id}.json"
        if not file_path.exists():
            return None
        try:
            return WorkflowState.model_validate_json(file_path.read_text())
        except Exception as e:
            log.error("workflow_load_failed", workflow_id=workflow_id, error=str(e))
            return None

    def list_workflows(self) -> list[WorkflowState]:
        workflows = []
        for file_path in self.workflows_dir.glob("*.json"):
            try:
                wf = WorkflowState.model_validate_json(file_path.read_text())
                workflows.append(wf)
            except Exception as e:
                log.error("workflow_list_failed", file=str(file_path), error=str(e))
        return sorted(workflows, key=lambda w: w.created_at, reverse=True)

    def set_long_term(self, key: str, value: Any) -> None:
        data = self._load_long_term()
        data[key] = value
        self._save_long_term(data)
        log.debug("long_term_set", key=key)

    def get_long_term(self, key: str) -> Optional[Any]:
        data = self._load_long_term()
        return data.get(key)

    def append_long_term_list(self, key: str, value: Any) -> None:
        data = self._load_long_term()
        if key not in data:
            data[key] = []
        elif not isinstance(data[key], list):
            data[key] = [data[key]]
        data[key].append(value)
        self._save_long_term(data)
        log.debug("long_term_list_appended", key=key)

    def get_long_term_list(self, key: str) -> list[Any]:
        data = self._load_long_term()
        val = data.get(key, [])
        return val if isinstance(val, list) else [val]
