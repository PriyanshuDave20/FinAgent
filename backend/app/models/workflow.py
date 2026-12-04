from datetime import datetime
from enum import Enum
from typing import Any, Optional
from pydantic import BaseModel, Field
from uuid import uuid4


class StepStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    SKIPPED = "skipped"
    NEEDS_REVIEW = "needs_review"


class WorkflowStep(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    name: str
    description: str
    status: StepStatus = StepStatus.PENDING
    input_data: dict = Field(default_factory=dict)
    output_data: dict = Field(default_factory=dict)
    error: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    retry_count: int = 0
    max_retries: int = 3


class WorkflowState(BaseModel):
    """Overall state of a reconciliation workflow."""
    id: str = Field(default_factory=lambda: str(uuid4()))
    job_id: str
    name: str
    goal: str
    steps: list[WorkflowStep] = Field(default_factory=list)
    current_step: int = 0
    status: StepStatus = StepStatus.PENDING
    context: dict = Field(default_factory=dict)
    memory: dict = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    completed_at: Optional[datetime] = None

    def get_step(self, name: str) -> Optional[WorkflowStep]:
        for step in self.steps:
            if step.name == name:
                return step
        return None

    def add_step(self, name: str, description: str) -> WorkflowStep:
        step = WorkflowStep(name=name, description=description)
        self.steps.append(step)
        return step

    def advance(self) -> Optional[WorkflowStep]:
        if self.current_step < len(self.steps):
            step = self.steps[self.current_step]
            step.status = StepStatus.RUNNING
            step.started_at = datetime.utcnow()
            return step
        return None

    def complete_step(self, output: dict = None):
        if self.current_step < len(self.steps):
            step = self.steps[self.current_step]
            step.status = StepStatus.COMPLETED
            step.completed_at = datetime.utcnow()
            if output:
                step.output_data = output
            self.current_step += 1
            self.updated_at = datetime.utcnow()

    def fail_step(self, error: str):
        if self.current_step < len(self.steps):
            step = self.steps[self.current_step]
            step.status = StepStatus.FAILED
            step.error = error
            step.completed_at = datetime.utcnow()
            self.status = StepStatus.FAILED
            self.updated_at = datetime.utcnow()

    def needs_review(self, reason: str):
        self.status = StepStatus.NEEDS_REVIEW
        self.context["review_reason"] = reason
        self.updated_at = datetime.utcnow()

    def is_complete(self) -> bool:
        return self.current_step >= len(self.steps)
