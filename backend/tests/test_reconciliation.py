import pytest
from decimal import Decimal
from datetime import date
from pathlib import Path
import tempfile

from fastapi.testclient import TestClient

from app.agent.graph import build_graph
from app.main import app
from app.models.reconciliation import (
   BankTransaction,
   ERPEntry,
   MatchRule,
   MatchResult,
   ConfidenceLevel,
   TransactionSource,
)
from app.rag.document_processor import BankStatementProcessor
from app.memory.local import LocalMemory
from app.models.workflow import WorkflowState, WorkflowStep, StepStatus


def test_bank_transaction_creation():
   txn = BankTransaction(
       date=date(2024, 1, 15),
       amount=Decimal("100.50"),
       description="AWS Cloud Services",
       counterparty="Amazon Web Services",
   )
   assert txn.amount == Decimal("100.50")
   assert txn.description == "AWS Cloud Services"
   assert txn.source == TransactionSource.BANK_STATEMENT


def test_erp_entry_creation():
   entry = ERPEntry(
       date=date(2024, 1, 15),
       amount=Decimal("100.50"),
       description="AWS Cloud Services - Invoice",
       account_code="6000",
       entity="MAIN",
   )
   assert entry.amount == Decimal("100.50")
   assert entry.account_code == "6000"
   assert entry.source == TransactionSource.ERP


def test_match_rule():
   rule = MatchRule(
       name="test_rule",
       description="Test matching rule",
       field_weights={"amount": 0.5, "date": 0.5},
       threshold=0.85,
   )
   assert rule.threshold == 0.85
   assert rule.field_weights["amount"] == 0.5


def test_confidence_levels():
   assert ConfidenceLevel.HIGH.value == "high"
   assert ConfidenceLevel.MEDIUM.value == "medium"
   assert ConfidenceLevel.LOW.value == "low"
   assert ConfidenceLevel.NO_MATCH.value == "no_match"


def test_bank_statement_processor_categorize():
   processor = BankStatementProcessor()
   cat, conf = processor.categorize_transaction("AWS Cloud Services", Decimal("100.00"))
   assert cat == "Cloud/Hosting"
   assert conf >= 0.85

   cat2, conf2 = processor.categorize_transaction("Random vendor XYZ", Decimal("50.00"))
   assert cat2 == "Uncategorized"
   assert conf2 == 0.3


def test_workflow_state():
   wf = WorkflowState(
       job_id="test-job",
       name="Test Reconciliation",
       goal="Test goal",
   )
   step = wf.add_step("test_step", "Test step description")
   assert len(wf.steps) == 1
   assert step.name == "test_step"

   wf.advance()
   assert wf.steps[0].status == StepStatus.RUNNING

   wf.complete_step({"result": "ok"})
   assert wf.steps[0].status == StepStatus.COMPLETED
   assert wf.current_step == 1


def test_local_memory():
    with tempfile.TemporaryDirectory() as tmpdir:
        memory = LocalMemory(Path(tmpdir))
        wf = WorkflowState(job_id="test-1", name="Test", goal="Test")
        memory.save_workflow(wf)

        loaded = memory.get_workflow(wf.id)
        assert loaded is not None
        assert loaded.job_id == "test-1"

        memory.set_long_term("test_key", "test_value")
        assert memory.get_long_term("test_key") == "test_value"

        memory.append_long_term_list("test_list", "item1")
        memory.append_long_term_list("test_list", "item2")
        assert memory.get_long_term_list("test_list") == ["item1", "item2"]


def test_reconciliation_graph_compiles():
    with tempfile.TemporaryDirectory() as tmpdir:
        graph = build_graph(
            memory=LocalMemory(Path(tmpdir)),
            processor=BankStatementProcessor(),
            statement_files=[],
            erp_config={},
            period_start=date(2024, 1, 1),
            period_end=date(2024, 1, 31),
        )

        node_ids = {node["id"] for node in graph.get_graph().to_json()["nodes"]}
        assert {
            "initialize",
            "extract_bank",
            "extract_erp",
            "match",
            "validate",
            "revise",
            "exceptions",
            "report",
            "recommend",
            "update_memory",
        } <= node_ids


def test_health_endpoint():
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "service": "finops-reconciliation-agent",
    }


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
