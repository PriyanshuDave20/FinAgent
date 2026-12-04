from typing import Dict, Any, List
from decimal import Decimal
from datetime import timedelta
from uuid import uuid4
from app.agent.state import AgentState
from app.models.reconciliation import (
    BankTransaction,
    ERPEntry,
    MatchResult,
    MatchRule,
    ConfidenceLevel,
)
from app.models.workflow import StepStatus
import structlog

log = structlog.get_logger()


def match_transactions_node(
    state: AgentState,
    match_rules: List[MatchRule] = None,
) -> AgentState:
    workflow = state.get("workflow")
    if workflow:
        step = workflow.get_step("match")
        if step:
            step.status = StepStatus.RUNNING

    bank_txns = state.get("bank_transactions", [])
    erp_entries = state.get("erp_entries", [])
    rules = match_rules or state.get("match_rules", [])

    if not rules:
        rules = [
            MatchRule(
                name="exact_match",
                description="Exact match on amount, date, and reference",
                field_weights={"amount": 0.4, "date": 0.3, "reference": 0.2, "counterparty": 0.1},
                threshold=0.95,
            ),
            MatchRule(
                name="fuzzy_match",
                description="Fuzzy match allowing 1-day date diff and description similarity",
                field_weights={"amount": 0.5, "date": 0.2, "description": 0.2, "counterparty": 0.1},
                threshold=0.80,
            ),
            MatchRule(
                name="amount_only",
                description="Match by amount only for high-volume recurring",
                field_weights={"amount": 1.0},
                threshold=0.70,
            ),
        ]

    match_results = []
    erp_matched = set()

    for txn in bank_txns:
        best_match = None
        best_score = 0.0
        best_rule = None
        best_matched = []
        best_unmatched = []

        for rule in rules:
            if not rule.enabled:
                continue

            for erp in erp_entries:
                if erp.id in erp_matched:
                    continue

                score, matched, unmatched = _calculate_match_score(txn, erp, rule)

                if score > best_score and score >= rule.threshold:
                    best_score = score
                    best_match = erp
                    best_rule = rule
                    best_matched = matched
                    best_unmatched = unmatched

        if best_match:
            erp_matched.add(best_match.id)
            confidence_level = _score_to_confidence(best_score)
            explanation = _generate_explanation(txn, best_match, best_rule, best_matched, best_unmatched)

            result = MatchResult(
                bank_txn_id=txn.id,
                erp_entry_ids=[best_match.id],
                confidence=best_score,
                confidence_level=confidence_level,
                matched_fields=best_matched,
                unmatched_fields=best_unmatched,
                rule_id=best_rule.id if best_rule else None,
                explanation=explanation,
                suggested_action="auto_reconcile" if confidence_level == ConfidenceLevel.HIGH else "review",
            )
        else:
            result = MatchResult(
                bank_txn_id=txn.id,
                erp_entry_ids=[],
                confidence=0.0,
                confidence_level=ConfidenceLevel.NO_MATCH,
                matched_fields=[],
                unmatched_fields=["amount", "date", "description", "reference"],
                explanation=f"No matching ERP entry found for {txn.description} (${txn.amount})",
                suggested_action="investigate",
            )

        match_results.append(result)

    for erp in erp_entries:
        if erp.id not in erp_matched:
            result = MatchResult(
                bank_txn_id="",
                erp_entry_ids=[erp.id],
                confidence=0.0,
                confidence_level=ConfidenceLevel.NO_MATCH,
                matched_fields=[],
                unmatched_fields=["amount", "date", "description", "reference"],
                explanation=f"No matching bank transaction for ERP entry {erp.description} (${erp.amount})",
                suggested_action="investigate",
            )
            match_results.append(result)

    total_bank = len(bank_txns)
    matched_bank = sum(1 for r in match_results if r.bank_txn_id and r.erp_entry_ids)
    match_rate = matched_bank / total_bank if total_bank > 0 else 0.0

    if workflow:
        step = workflow.get_step("match")
        if step:
            step.status = StepStatus.COMPLETED
            step.output_data = {"match_rate": match_rate, "total_matches": matched_bank}

    log.info("matching_completed", match_rate=match_rate, total_bank=total_bank, matched=matched_bank)

    return {
        "match_rules": rules,
        "match_results": match_results,
        "match_rate": match_rate,
        "workflow": workflow,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

from datetime import datetime, timezone


def _calculate_match_score(
    txn: BankTransaction,
    erp: ERPEntry,
    rule: MatchRule,
) -> tuple[float, List[str], List[str]]:
    weights = rule.field_weights
    scores = {}
    matched = []
    unmatched = []

    if "amount" in weights:
        if txn.amount == erp.amount:
            scores["amount"] = 1.0
            matched.append("amount")
        elif abs(txn.amount - erp.amount) <= Decimal("0.01"):
            scores["amount"] = 0.95
            matched.append("amount")
        elif abs(txn.amount - erp.amount) <= Decimal("1.00"):
            scores["amount"] = 0.7
            matched.append("amount")
            unmatched.append("amount_exact")
        else:
            scores["amount"] = 0.0
            unmatched.append("amount")

    if "date" in weights:
        date_diff = abs((txn.date - erp.date).days)
        if date_diff == 0:
            scores["date"] = 1.0
            matched.append("date")
        elif date_diff <= 1:
            scores["date"] = 0.8
            matched.append("date")
            unmatched.append("date_exact")
        elif date_diff <= 3:
            scores["date"] = 0.5
            unmatched.append("date")
        else:
            scores["date"] = 0.0
            unmatched.append("date")

    if "reference" in weights and txn.reference and erp.reference:
        if txn.reference == erp.reference:
            scores["reference"] = 1.0
            matched.append("reference")
        elif txn.reference in erp.reference or erp.reference in txn.reference:
            scores["reference"] = 0.7
            matched.append("reference")
        else:
            scores["reference"] = 0.0
            unmatched.append("reference")
    elif "reference" in weights:
        scores["reference"] = 0.0
        unmatched.append("reference")

    if "counterparty" in weights and txn.counterparty and erp.counterparty:
        txn_cp = txn.counterparty.lower()
        erp_cp = erp.counterparty.lower()
        if txn_cp == erp_cp:
            scores["counterparty"] = 1.0
            matched.append("counterparty")
        elif txn_cp in erp_cp or erp_cp in txn_cp:
            scores["counterparty"] = 0.7
            matched.append("counterparty")
        else:
            scores["counterparty"] = 0.0
            unmatched.append("counterparty")
    elif "counterparty" in weights:
        scores["counterparty"] = 0.0
        unmatched.append("counterparty")

    if "description" in weights:
        txn_words = set(txn.description.lower().split())
        erp_words = set(erp.description.lower().split())
        if txn_words and erp_words:
            overlap = len(txn_words & erp_words) / len(txn_words | erp_words)
            scores["description"] = overlap
            if overlap > 0.5:
                matched.append("description")
            else:
                unmatched.append("description")
        else:
            scores["description"] = 0.0
            unmatched.append("description")

    total_weight = sum(weights.values())
    if total_weight == 0:
        return 0.0, matched, unmatched

    weighted_score = sum(scores.get(k, 0) * v for k, v in weights.items()) / total_weight
    return weighted_score, matched, unmatched


def _score_to_confidence(score: float) -> ConfidenceLevel:
    if score >= 0.95:
        return ConfidenceLevel.HIGH
    elif score >= 0.85:
        return ConfidenceLevel.MEDIUM
    elif score >= 0.70:
        return ConfidenceLevel.LOW
    return ConfidenceLevel.NO_MATCH


def _generate_explanation(
    txn: BankTransaction,
    erp: ERPEntry,
    rule: MatchRule,
    matched: List[str],
    unmatched: List[str],
) -> str:
    parts = [f"Matched via rule '{rule.name}'"]
    if matched:
        parts.append(f"Matched fields: {', '.join(matched)}")
    if unmatched:
        parts.append(f"Differences: {', '.join(unmatched)}")
    parts.append(f"Bank: {txn.description} (${txn.amount}) on {txn.date}")
    parts.append(f"ERP: {erp.description} (${erp.amount}) on {erp.date}")
    return "; ".join(parts)
