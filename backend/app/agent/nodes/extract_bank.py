from typing import Dict, Any, List
from decimal import Decimal
from datetime import date
from app.agent.state import AgentState
from app.models.reconciliation import BankTransaction, TransactionSource
from app.rag.document_processor import BankStatementProcessor
from app.models.workflow import StepStatus
import structlog

log = structlog.get_logger()


def extract_bank_transactions_node(
    state: AgentState,
    statement_files: List[str],
    processor: BankStatementProcessor,
) -> AgentState:
    """Extract transactions from uploaded bank statement PDFs."""

    workflow = state.get("workflow")
    if workflow:
        step = workflow.get_step("extract_bank")
        if step:
            step.status = StepStatus.RUNNING

    bank_transactions = []

    for file_path in statement_files:
        statement_id = file_path.split("/")[-1].replace(".pdf", "")
        try:
            raw_transactions = processor.parse_transactions(file_path, statement_id)

            for raw in raw_transactions:
                # Categorize
                category, confidence = processor.categorize_transaction(
                    raw["description"], Decimal(raw["amount"])
                )

                txn = BankTransaction(
                    id=raw["id"],
                    source=TransactionSource.BANK_STATEMENT,
                    date=date.fromisoformat(raw["date"]),
                    amount=Decimal(raw["amount"]),
                    currency="USD",  # TODO: detect from statement
                    description=raw["description"],
                    reference=raw.get("reference"),
                    category=category,
                    category_confidence=confidence,
                    raw_data=raw.get("raw", {}),
                    statement_id=statement_id,
                    statement_page=raw.get("statement_page"),
                )
                bank_transactions.append(txn)

        except Exception as e:
            log.error("bank_extraction_failed", file=file_path, error=str(e))
            state.setdefault("errors", []).append(f"Failed to extract {file_path}: {e}")

    # Update workflow step
    if workflow:
        step = workflow.get_step("extract_bank")
        if step:
            step.status = StepStatus.COMPLETED
            step.output_data = {"count": len(bank_transactions)}

    log.info("bank_transactions_extracted", count=len(bank_transactions))

    return {
        "bank_transactions": bank_transactions,
        "workflow": workflow,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

# Need imports at top
from datetime import datetime, timezone
