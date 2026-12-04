from typing import Dict, Any, List
from decimal import Decimal
from datetime import date, timedelta
from uuid import uuid4
from app.agent.state import AgentState
from app.models.reconciliation import ERPEntry, TransactionSource
from app.models.workflow import StepStatus
import structlog

log = structlog.get_logger()


def extract_erp_entries_node(
    state: AgentState,
    erp_config: Dict[str, Any],
    period_start: date,
    period_end: date,
) -> AgentState:
    """Fetch entries from ERP system (mock implementation)."""

    workflow = state.get("workflow")
    if workflow:
        step = workflow.get_step("extract_erp")
        if step:
            step.status = StepStatus.RUNNING

    # In production, this would call actual ERP APIs:
    # - NetSuite: SuiteTalk REST API
    # - QuickBooks: QuickBooks Online API
    # - Xero: Xero API
    # - Sage: Sage API
    #
    # For now, generate mock entries that correspond to bank transactions
    # to enable testing the matching logic.

    erp_entries = []
    bank_txns = state.get("bank_transactions", [])

    # Generate mock ERP entries - some matching, some not
    for i, txn in enumerate(bank_txns):
        # 70% chance of having a matching ERP entry
        if i % 10 < 7:
            # Create matching entry (with slight variations for realistic matching)
            entry = ERPEntry(
                id=str(uuid4()),
                source=TransactionSource.ERP,
                date=txn.date + timedelta(days=0 if i % 3 != 0 else 1),  # Sometimes 1 day off
                amount=txn.amount * (1 if i % 5 != 0 else Decimal("-1.00")),  # Sometimes slightly different
                currency=txn.currency,
                description=txn.description[:80] + (" - ERP" if i % 4 == 0 else ""),
                reference=txn.reference,
                counterparty=txn.counterparty,
                account_code="6000" if txn.amount < 0 else "4000",
                entity=erp_config.get("entity", "MAIN"),
                invoice_id=f"INV-{txn.id[:8]}" if txn.amount > 0 else None,
                po_number=f"PO-{txn.id[:6]}" if txn.amount < 0 else None,
            )
            erp_entries.append(entry)

    # Add some extra ERP entries with no bank match (unreconciled ERP side)
    for i in range(3):
        entry = ERPEntry(
            id=str(uuid4()),
            source=TransactionSource.ERP,
            date=period_start + timedelta(days=i * 10),
            amount=Decimal("500.00"),
            currency="USD",
            description=f"Missing bank transaction {i+1}",
            reference=f"REF-MISSING-{i}",
            account_code="6000",
            entity=erp_config.get("entity", "MAIN"),
        )
        erp_entries.append(entry)

    # Update workflow step
    if workflow:
        step = workflow.get_step("extract_erp")
        if step:
            step.status = StepStatus.COMPLETED
            step.output_data = {"count": len(erp_entries)}

    log.info("erp_entries_extracted", count=len(erp_entries))

    return {
        "erp_entries": erp_entries,
        "workflow": workflow,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

from datetime import datetime, timezone
