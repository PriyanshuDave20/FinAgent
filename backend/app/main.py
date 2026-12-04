from contextlib import asynccontextmanager
from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from datetime import date
from uuid import uuid4
import structlog
import os

from app.config import settings
from app.memory.local import LocalMemory
from app.rag.document_processor import BankStatementProcessor
from app.agent.graph import build_graph
from app.agent.state import AgentState
from app.models.reconciliation import ReconciliationJob, ReconciliationReport

structlog.configure(
    processors=[
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.JSONRenderer(),
    ]
)
log = structlog.get_logger()

memory = None
processor = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global memory, processor
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    memory = LocalMemory(settings.data_dir)
    processor = BankStatementProcessor()
    log.info("startup_complete", data_dir=str(settings.data_dir))
    yield
    log.info("shutdown")


app = FastAPI(
    title="FinOps Reconciliation Agent",
    description="AI Agent for Bank Statement Reconciliation & Exception Management",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ReconciliationRequest(BaseModel):
    job_name: str
    account_id: str
    entity: Optional[str] = None
    period_start: date
    period_end: date
    erp_source: str = "netsuite"
    erp_config: dict = {}
    goal: str = "Reconcile bank statements to ERP entries with 90%+ match rate"


class ReconciliationResponse(BaseModel):
    job_id: str
    workflow_id: str
    status: str
    message: str


class JobStatusResponse(BaseModel):
    job_id: str
    status: str
    match_rate: float
    exceptions_count: int
    report: Optional[dict] = None
    recommendations: List[dict] = []
    workflow_steps: List[dict] = []


@app.get("/health")
async def health():
    return {"status": "healthy", "service": "finops-reconciliation-agent"}


@app.post("/reconciliation/jobs", response_model=ReconciliationResponse)
async def create_reconciliation_job(
    request: ReconciliationRequest,
    background_tasks: BackgroundTasks,
    files: List[UploadFile] = File(...),
):
    job_id = str(uuid4())
    workflow_id = str(uuid4())

    saved_files = []
    for file in files:
        if not file.filename.endswith(".pdf"):
            raise HTTPException(400, "Only PDF files supported")
        file_path = settings.data_dir / "uploads" / f"{job_id}_{file.filename}"
        file_path.parent.mkdir(parents=True, exist_ok=True)
        content = await file.read()
        file_path.write_bytes(content)
        saved_files.append(str(file_path))

    job = ReconciliationJob(
        id=job_id,
        name=request.job_name,
        account_id=request.account_id,
        entity=request.entity,
        period_start=request.period_start,
        period_end=request.period_end,
        erp_source=request.erp_source,
        bank_statement_ids=[f.filename for f in files],
        status="running",
    )

    async def run_reconciliation():
        try:
            graph = build_graph(
                memory=memory,
                processor=processor,
                statement_files=saved_files,
                erp_config=request.erp_config,
                period_start=request.period_start,
                period_end=request.period_end,
            )

            initial_state = AgentState(
                job_id=job_id,
                goal=request.goal,
                reconciliation_job=job,
                workflow=None,
                bank_transactions=[],
                erp_entries=[],
                match_rules=[],
                match_results=[],
                exceptions=[],
                report=None,
                revision_count=0,
                max_revisions=settings.max_revision_loops,
                match_rate=0.0,
                target_match_rate=settings.min_match_confidence,
                context={},
                memory={},
                long_term_memory={},
                errors=[],
                needs_human_review=False,
                review_reason="",
                created_at="",
                updated_at="",
            )

            await graph.ainvoke(initial_state)
            job.status = "completed"
            memory.save_workflow(initial_state.get("workflow"))

        except Exception as e:
            log.error("reconciliation_failed", job_id=job_id, error=str(e))
            job.status = "failed"
            job.error = str(e)

    background_tasks.add_task(run_reconciliation)

    return ReconciliationResponse(
        job_id=job_id,
        workflow_id=workflow_id,
        status="started",
        message="Reconciliation job started. Check status with GET /reconciliation/jobs/{job_id}",
    )


@app.get("/reconciliation/jobs/{job_id}", response_model=JobStatusResponse)
async def get_job_status(job_id: str):
    workflow = memory.get_workflow(job_id)
    if not workflow:
        raise HTTPException(404, "Job not found")

    report = None
    if workflow.context.get("report"):
        report = workflow.context["report"].model_dump() if hasattr(workflow.context["report"], "model_dump") else workflow.context["report"]

    return JobStatusResponse(
        job_id=job_id,
        status=workflow.status.value,
        match_rate=workflow.context.get("match_rate", 0.0),
        exceptions_count=len(workflow.context.get("exceptions", [])),
        report=report,
        recommendations=workflow.context.get("recommendations", []),
        workflow_steps=[{"name": s.name, "status": s.status.value, "output": s.output_data} for s in workflow.steps],
    )


@app.get("/reconciliation/jobs")
async def list_jobs():
    workflows = memory.list_workflows()
    return [
        {
            "job_id": w.job_id,
            "name": w.name,
            "status": w.status.value,
            "created_at": w.created_at.isoformat(),
            "match_rate": w.context.get("match_rate", 0.0),
        }
        for w in workflows
    ]


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
