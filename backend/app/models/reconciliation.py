from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Optional
from pydantic import BaseModel, Field
from uuid import uuid4


class ConfidenceLevel(str, Enum):
    HIGH = "high"        # >= 0.95
    MEDIUM = "medium"    # 0.85 - 0.95
    LOW = "low"          # 0.70 - 0.85
    NO_MATCH = "no_match"  # < 0.70


class TransactionSource(str, Enum):
    BANK_STATEMENT = "bank_statement"
    ERP = "erp"
    PROCESSOR = "processor"
    MANUAL = "manual"


class BankTransaction(BaseModel):
    """A single transaction from a bank statement."""
    id: str = Field(default_factory=lambda: str(uuid4()))
    source: TransactionSource = TransactionSource.BANK_STATEMENT
    date: date
    amount: Decimal
    currency: str = "USD"
    description: str
    reference: Optional[str] = None
    counterparty: Optional[str] = None
    category: Optional[str] = None
    category_confidence: float = 0.0
    raw_data: dict = Field(default_factory=dict)
    statement_id: Optional[str] = None
    statement_page: Optional[int] = None


class ERPEntry(BaseModel):
    """A single entry from ERP (AP/AR/GL)."""
    id: str = Field(default_factory=lambda: str(uuid4()))
    source: TransactionSource = TransactionSource.ERP
    date: date
    amount: Decimal
    currency: str = "USD"
    description: str
    reference: Optional[str] = None
    counterparty: Optional[str] = None
    account_code: Optional[str] = None
    entity: Optional[str] = None
    invoice_id: Optional[str] = None
    po_number: Optional[str] = None
    raw_data: dict = Field(default_factory=dict)


class MatchRule(BaseModel):
    """A configurable matching rule."""
    id: str = Field(default_factory=lambda: str(uuid4()))
    name: str
    description: str
    field_weights: dict[str, float] = Field(default_factory=dict)
    threshold: float = 0.85
    enabled: bool = True
    # Example: {"amount": 0.4, "date": 0.2, "counterparty": 0.2, "reference": 0.2}


class MatchResult(BaseModel):
    """Result of matching a bank transaction to ERP entries."""
    bank_txn_id: str
    erp_entry_ids: list[str] = Field(default_factory=list)
    confidence: float = 0.0
    confidence_level: ConfidenceLevel = ConfidenceLevel.NO_MATCH
    matched_fields: list[str] = Field(default_factory=list)
    unmatched_fields: list[str] = Field(default_factory=list)
    rule_id: Optional[str] = None
    explanation: str = ""
    suggested_action: str = "review"
    created_at: datetime = Field(default_factory=datetime.utcnow)


class ExceptionItem(BaseModel):
    """An unreconciled item requiring human review."""
    id: str = Field(default_factory=lambda: str(uuid4()))
    job_id: str
    bank_txn: Optional[BankTransaction] = None
    erp_entries: list[ERPEntry] = Field(default_factory=list)
    match_results: list[MatchResult] = Field(default_factory=list)
    reason: str
    severity: str = "medium"  # low, medium, high, critical
    status: str = "open"  # open, investigating, resolved, ignored
    assigned_to: Optional[str] = None
    resolution: Optional[str] = None
    resolved_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)


class ReconciliationJob(BaseModel):
    """A reconciliation job covering a period for an account/entity."""
    id: str = Field(default_factory=lambda: str(uuid4()))
    name: str
    account_id: str
    entity: Optional[str] = None
    period_start: date
    period_end: date
    bank_statement_ids: list[str] = Field(default_factory=list)
    erp_source: str = "netsuite"  # netsuite, quickbooks, xero, sage
    status: str = "pending"  # pending, running, completed, failed, needs_review
    match_rules: list[MatchRule] = Field(default_factory=list)
    total_bank_txns: int = 0
    total_erp_entries: int = 0
    auto_matched: int = 0
    exceptions_count: int = 0
    created_at: datetime = Field(default_factory=datetime.utcnow)
    completed_at: Optional[datetime] = None
    error: Optional[str] = None


class ReconciliationReport(BaseModel):
    """Final reconciliation report with summary and exceptions."""
    job_id: str
    generated_at: datetime = Field(default_factory=datetime.utcnow)
    period_start: date
    period_end: date
    account_id: str
    entity: Optional[str] = None
    summary: dict = Field(default_factory=dict)
    match_rate: float = 0.0
    exceptions: list[ExceptionItem] = Field(default_factory=list)
    rule_performance: dict[str, dict] = Field(default_factory=dict)
    recommendations: list[str] = Field(default_factory=list)
    audit_trail: list[dict] = Field(default_factory=dict)
